import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient, type AdminClient } from "../_shared/supabaseAdmin.ts";
import { buildUserRoleAssignmentRow } from "../admin-users/roleAssignments.ts";

// `corsHeaders` is re-exported here in case any external utility expects it,
// but new code should prefer `jsonResponse` / `corsPreflight` from _shared/cors.ts.
void corsHeaders;

// FK-aware tier ordering for import (lower = import first)
const TIER_MAP: Record<string, number> = {
  permissions: 1,
  groups: 1,
  app_settings: 1,
  branding_settings: 1,
  branding_themes: 1,
  registration_settings: 1,
  smtp_settings: 1,
  email_templates: 1,
  auth_providers: 1,
  app_setup_config: 1,
  system_modules: 1,
  webhook_events: 1,
  profiles: 2,
  user_roles: 3,
  user_groups: 3,
  webhooks: 3,
  notifications: 3,
  webhook_logs: 4,
  audit_logs: 5,
  setting_history: 5,
};
const DEFAULT_TIER = 99;

const PK_MAP: Record<string, string> = {
  app_settings: "id",
  webhook_events: "code",
};

const SUPPORTED_BACKUP_FORMATS = new Set(["2", "2.0", "v2"]);

function getTier(table: string): number {
  return TIER_MAP[table] ?? DEFAULT_TIER;
}

function getPk(table: string): string {
  return PK_MAP[table] ?? "id";
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }
  return {};
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === "string");
}

function normalizeMajorMinor(version: string | null): string | null {
  if (!version) {
    return null;
  }

  const match = version.trim().match(/(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }

  return `${match[1]}.${match[2]}`;
}

function compareVersions(left: string | null, right: string | null): number {
  if (!left && !right) {
    return 0;
  }
  if (!left) {
    return -1;
  }
  if (!right) {
    return 1;
  }

  const leftParts = left.split(/[^0-9]+/).filter(Boolean).map((part) => Number(part));
  const rightParts = right.split(/[^0-9]+/).filter(Boolean).map((part) => Number(part));
  const maxLen = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < maxLen; index += 1) {
    const leftValue = leftParts[index] ?? 0;
    const rightValue = rightParts[index] ?? 0;
    if (leftValue > rightValue) {
      return 1;
    }
    if (leftValue < rightValue) {
      return -1;
    }
  }

  return 0;
}

function extractSchemaVersion(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }

  if (value && typeof value === "object" && "version" in value) {
    const candidate = (value as { version?: unknown }).version;
    if (typeof candidate === "string") {
      return candidate;
    }
  }

  return null;
}

function deriveManifestFromBackupData(backupData: Record<string, unknown>): Record<string, unknown> {
  const meta = asRecord(backupData._meta);
  const tables = asStringArray(meta.tables).length > 0
    ? asStringArray(meta.tables)
    : Object.keys(backupData).filter((table) => table !== "_meta");

  return {
    db_schema_version: typeof meta.db_schema_version === "string"
      ? meta.db_schema_version
      : typeof meta.schema_version === "string"
        ? meta.schema_version
        : null,
    min_schema_version: typeof meta.min_schema_version === "string" ? meta.min_schema_version : null,
    backup_format_version: typeof meta.backup_format_version === "string"
      ? meta.backup_format_version
      : meta.version,
    tables,
  };
}

const PAGE_SIZE = 5000;

async function fetchAllRows(supabase: AdminClient, table: string) {
  const allRows: unknown[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, from + PAGE_SIZE - 1);
    if (error) break;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return allRows;
}

async function runImportPreflight(input: {
  supabase: AdminClient;
  manifestJson: Record<string, unknown>;
  mode: string;
}) {
  const issues: string[] = [];
  const checks = {
    schema_version_ok: false,
    min_schema_version_ok: false,
    backup_format_ok: false,
    tables_present: false,
    issues,
  };

  if (input.mode !== "restore" && input.mode !== "seed") {
    issues.push("unsupported_mode");
  }

  const { data: schemaRow, error: schemaError } = await input.supabase
    .from("app_settings")
    .select("value")
    .eq("key", "platform.db_schema_version")
    .maybeSingle();

  if (schemaError) {
    issues.push("current_schema_version_read_failed");
  }

  const currentSchemaVersion = extractSchemaVersion(schemaRow?.value ?? null);
  const manifestSchemaVersion = typeof input.manifestJson.db_schema_version === "string"
    ? input.manifestJson.db_schema_version
    : null;

  const currentMajorMinor = normalizeMajorMinor(currentSchemaVersion);
  const manifestMajorMinor = normalizeMajorMinor(manifestSchemaVersion);
  checks.schema_version_ok = Boolean(currentMajorMinor && manifestMajorMinor && currentMajorMinor === manifestMajorMinor);
  if (!checks.schema_version_ok) {
    issues.push("schema_version_mismatch");
  }

  const minSchemaVersion = typeof input.manifestJson.min_schema_version === "string"
    ? input.manifestJson.min_schema_version
    : manifestSchemaVersion;

  checks.min_schema_version_ok = compareVersions(currentSchemaVersion, minSchemaVersion) >= 0;
  if (!checks.min_schema_version_ok) {
    issues.push("min_schema_version_not_met");
  }

  const formatRaw = input.manifestJson.backup_format_version;
  const formatNormalized = typeof formatRaw === "number" ? String(formatRaw) : String(formatRaw ?? "").toLowerCase();
  checks.backup_format_ok = SUPPORTED_BACKUP_FORMATS.has(formatNormalized);
  if (!checks.backup_format_ok) {
    issues.push("unsupported_backup_format");
  }

  const manifestTables = asStringArray(input.manifestJson.tables);
  if (manifestTables.length === 0) {
    checks.tables_present = false;
    issues.push("manifest_tables_missing");
  } else {
    const { data: tableList, error: tableError } = await input.supabase.rpc("get_public_tables");
    if (tableError || !tableList) {
      checks.tables_present = false;
      issues.push("public_tables_probe_failed");
    } else {
      const currentTables = new Set(
        (tableList as Array<{ table_name: string }>).map((entry) => entry.table_name),
      );
      const missingTables = manifestTables.filter((table) => !currentTables.has(table));
      checks.tables_present = missingTables.length === 0;
      if (missingTables.length > 0) {
        issues.push(`missing_tables:${missingTables.join(",")}`);
      }
    }
  }

  return {
    compatible: checks.schema_version_ok
      && checks.min_schema_version_ok
      && checks.backup_format_ok
      && checks.tables_present
      && issues.length === 0,
    checks,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return corsPreflight();
  }

  try {
    const supabase = createServiceClient();

    const body = await req.json();
    const { action } = body;

    // ---------------------------------------------------------------------
    // Authentication is required for every action. Previously the `status`
    // and `test-connection` branches ran before the auth check and leaked
    // the full app_setup_config row (supabase_url, host, port, db name)
    // to unauthenticated callers. All actions now require a valid JWT and
    // role-based authorization.
    // ---------------------------------------------------------------------
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Brak autoryzacji" }, 401);
    }

    const authClient = createCallerClient(authHeader);
    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();
    if (authError || !user) {
      return jsonResponse({ error: "Nieautoryzowany" }, 401);
    }

    const { data: roleData, error: roleError } = await authClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    if (roleError) return jsonResponse({ error: "Odmowa dostępu" }, 403);
    const roles = (roleData ?? []).map((entry: { role: string }) => entry.role);
    const isSuperAdmin = roles.includes("super_admin");
    const isAdmin = isSuperAdmin || roles.includes("admin");

    // status — admins get full config; other authenticated users get only
    // a boolean flag. Self-heal initialization is restricted to admins to
    // avoid arbitrary writes to app_setup_config.
    if (action === "status") {
      const { data, error } = await supabase
        .from("app_setup_config")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!error && data?.is_initialized) {
        return jsonResponse(
          isAdmin
            ? { initialized: true, config: data }
            : { initialized: true },
        );
      }

      if (!isAdmin) {
        return jsonResponse({ initialized: Boolean(data?.is_initialized) });
      }

      const { error: probeError } = await supabase
        .from("profiles")
        .select("id")
        .limit(1);

      if (!probeError) {
        const configPayload = {
          db_type: "current",
          is_initialized: true,
          initialized_at: new Date().toISOString(),
        };
        if (data) {
          await supabase.from("app_setup_config").update(configPayload).eq("id", data.id);
        } else {
          await supabase.from("app_setup_config").insert(configPayload);
        }
        return jsonResponse({ initialized: true, config: { ...data, ...configPayload } });
      }

      return jsonResponse({ initialized: false, config: data ?? null });
    }

    // test-connection — admin-only. Probing arbitrary Supabase URLs with a
    // service role key is a privileged operation only used by the admin
    // database settings UI.
    if (action === "test-connection") {
      if (!isAdmin) {
        return jsonResponse({ error: "Brak uprawnien" }, 403);
      }

      const { db_type, host, database, username, supabase_url, service_role_key } = body;

      if (db_type === "current") {
        return jsonResponse({ success: true, message: "Aktualna baza danych jest juz polaczona." });
      }

      if (db_type === "postgres") {
        if (!host || !database || !username) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pol: host, database, username" }, 400);
        }
        return jsonResponse({
          success: true,
          message: "Parametry PostgreSQL zweryfikowane. Pelne polaczenie nastapi podczas inicjalizacji.",
        });
      }

      if (db_type === "supabase") {
        if (!supabase_url || !service_role_key) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pol: URL i Service Role Key" }, 400);
        }
        try {
          const extClient = createClient(supabase_url, service_role_key);
          const { error: testError } = await extClient.from("_test_connection").select("*").limit(1);
          if (testError && !testError.message.includes("does not exist") && !testError.message.includes("permission denied")) {
            return jsonResponse({ success: false, error: testError.message }, 400);
          }
          return jsonResponse({ success: true, message: "Polaczenie z Supabase nawiazane pomyslnie." });
        } catch (error) {
          return jsonResponse({ success: false, error: `Nie mozna polaczyc: ${(error as Error).message}` }, 400);
        }
      }

      return jsonResponse({ error: "Nieznany typ bazy danych" }, 400);
    }

    if (action === "preflight-import") {
      if (!isSuperAdmin) {
        return jsonResponse({ error: "Brak uprawnien" }, 403);
      }

      const manifestJson = asRecord(body.manifest_json);
      const mode = body.mode === "seed" ? "seed" : "restore";
      const preflight = await runImportPreflight({
        supabase,
        manifestJson,
        mode,
      });

      return jsonResponse(preflight, preflight.compatible ? 200 : 409);
    }

    // seed
    if (action === "seed") {
      if (!isSuperAdmin) {
        // First-run bootstrap is only allowed when:
        //  (a) initialization has not completed yet, AND
        //  (b) no super_admin exists in the system.
        // This prevents privilege escalation if `app_setup_config` is ever wiped or
        // restored to is_initialized=false by an import/restore operation.
        const adminClient = createServiceClient();
        const [{ data: existingConfig }, { data: existingSuperAdmins, error: superAdminErr }] = await Promise.all([
          adminClient
            .from("app_setup_config")
            .select("is_initialized")
            .limit(1)
            .maybeSingle(),
          adminClient
            .from("user_roles")
            .select("user_id")
            .eq("role", "super_admin")
            .limit(1),
        ]);

        if (superAdminErr) {
          return jsonResponse({ error: "Nie mozna zweryfikowac stanu inicjalizacji" }, 500);
        }

        const alreadyInitialized = Boolean(existingConfig?.is_initialized);
        const hasSuperAdmin = (existingSuperAdmins?.length ?? 0) > 0;

        if (alreadyInitialized || hasSuperAdmin) {
          // Audit the rejected attempt for forensics.
          try {
            await adminClient.from("audit_logs").insert({
              user_id: user.id,
              action: "setup.seed.denied",
              entity_type: "app_setup_config",
              details: {
                reason: alreadyInitialized ? "already_initialized" : "super_admin_exists",
              },
            });
          } catch {
            // best-effort audit
          }
          return jsonResponse({ error: "Brak uprawnien" }, 403);
        }
      }

      const { db_type, company_name, supabase_url: extUrl } = body;
      const logs: string[] = [];

      logs.push("Zapisywanie konfiguracji...");
      const configPayload: Record<string, unknown> = {
        db_type: db_type || "supabase",
        is_initialized: true,
        initialized_at: new Date().toISOString(),
      };
      if (db_type === "postgres") {
        configPayload.external_host = body.host || null;
        configPayload.external_port = body.port || null;
        configPayload.external_db_name = body.database || null;
      }
      if (db_type === "supabase") {
        configPayload.supabase_url = extUrl || null;
      }

      const { data: existingConfigs } = await supabase.from("app_setup_config").select("id").limit(1);
      if (existingConfigs && existingConfigs.length > 0) {
        await supabase.from("app_setup_config").update(configPayload).eq("id", existingConfigs[0].id);
      } else {
        await supabase.from("app_setup_config").insert(configPayload);
      }
      logs.push("Konfiguracja zapisana.");

      if (company_name) {
        logs.push("Aktualizacja brandingu...");
        const { data: brandingRows } = await supabase.from("branding_settings").select("id").limit(1);
        if (brandingRows && brandingRows.length > 0) {
          await supabase.from("branding_settings").update({ app_name: company_name }).eq("id", brandingRows[0].id);
        } else {
          await supabase.from("branding_settings").insert({ app_name: company_name });
        }
        logs.push("Branding zaktualizowany.");
      }

      logs.push("Weryfikacja uprawnien domyslnych...");
      const defaultPermissions = [
        { code: "users.read", name: "Odczyt uzytkownikow", category: "Uzytkownicy" },
        { code: "users.manage", name: "Zarzadzanie uzytkownikami", category: "Uzytkownicy" },
        { code: "groups.read", name: "Odczyt grup", category: "Grupy" },
        { code: "roles.read", name: "Odczyt rol", category: "Role" },
        { code: "audit.read", name: "Odczyt logow", category: "Audyt" },
        { code: "settings.read", name: "Odczyt ustawien", category: "Ustawienia" },
        { code: "modules.read", name: "Odczyt modulow", category: "System" },
      ];
      for (const permission of defaultPermissions) {
        const { data: existing } = await supabase.from("permissions").select("id").eq("code", permission.code).limit(1);
        if (!existing || existing.length === 0) {
          await supabase.from("permissions").insert(permission);
          logs.push(`Dodano uprawnienie: ${permission.code}`);
        }
      }

      const { data: regSettings } = await supabase.from("registration_settings").select("id").limit(1);
      if (!regSettings || regSettings.length === 0) {
        await supabase.from("registration_settings").insert({});
        logs.push("Dodano domyslne ustawienia rejestracji.");
      }

      const { data: existingRole } = await supabase
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("role", "super_admin")
        .limit(1);
      if (!existingRole || existingRole.length === 0) {
        await supabase.from("user_roles").upsert(
          buildUserRoleAssignmentRow({
            userId: user.id,
            role: "super_admin",
            actorUserId: user.id,
          }),
          { onConflict: "user_id,role" },
        );
        logs.push("Przypisano role super_admin.");
      }

      logs.push("Inicjalizacja zakonczona pomyslnie.");
      return jsonResponse({ success: true, logs });
    }

    // export-data
    if (action === "export-data") {
      if (!isSuperAdmin) {
        return jsonResponse({ error: "Brak uprawnien" }, 403);
      }

      const { data: tableList, error: rpcError } = await supabase.rpc("get_public_tables");
      if (rpcError || !tableList) {
        return jsonResponse({ error: `Nie mozna pobrac listy tabel: ${rpcError?.message}` }, 500);
      }

      const tables: string[] = (tableList as Array<{ table_name: string }>).map((entry) => entry.table_name);
      const exportData: Record<string, unknown> = {};
      const rowCounts: Record<string, number> = {};

      for (const table of tables) {
        const rows = await fetchAllRows(supabase as ReturnType<typeof createClient>, table);
        exportData[table] = rows;
        rowCounts[table] = rows.length;
      }

      const totalRows = Object.values(rowCounts).reduce((sum, count) => sum + count, 0);

      exportData._meta = {
        version: 2,
        created_at: new Date().toISOString(),
        tables,
        row_counts: rowCounts,
        total_rows: totalRows,
      };

      const fileName = `backup_${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      const content = JSON.stringify(exportData, null, 2);

      const { error: uploadError } = await supabase.storage
        .from("backups")
        .upload(fileName, new Blob([content], { type: "application/json" }), {
          contentType: "application/json",
        });

      if (uploadError) {
        return jsonResponse({ error: `Upload failed: ${uploadError.message}` }, 500);
      }

      return jsonResponse({
        success: true,
        fileName,
        tablesExported: tables.length,
        totalRows,
        rowCounts,
      });
    }

    // import-data
    if (action === "import-data") {
      if (!isSuperAdmin) {
        return jsonResponse({ error: "Brak uprawnien" }, 403);
      }

      const backupData = asRecord(body.backup_data);
      if (Object.keys(backupData).length === 0) {
        return jsonResponse({ error: "Brak danych backupu" }, 400);
      }

      const force = body.force === true;
      if (force && !isSuperAdmin) {
        return jsonResponse({ error: "Brak uprawnien do force import" }, 403);
      }

      const manifestJson = asRecord(body.manifest_json);
      const derivedManifest = Object.keys(manifestJson).length > 0
        ? manifestJson
        : deriveManifestFromBackupData(backupData);

      const mode = body.mode === "seed" ? "seed" : "restore";
      const preflight = await runImportPreflight({
        supabase,
        manifestJson: derivedManifest,
        mode,
      });

      if (!preflight.compatible && !force) {
        return jsonResponse({
          error: "preflight_failed",
          code: "preflight_failed",
          issues: preflight.checks.issues,
          preflight,
        }, 409);
      }

      if (!preflight.compatible && force) {
        await supabase.from("audit_logs").insert({
          user_id: user.id,
          action: "db.import_forced",
          entity_type: "db_management",
          details: {
            mode,
            issues: preflight.checks.issues,
          },
        });
      }

      const logs: string[] = [];
      const restoredCounts: Record<string, number> = {};

      const backupTables = Object.keys(backupData).filter((key) => key !== "_meta");
      backupTables.sort((left, right) => getTier(left) - getTier(right));

      for (const table of backupTables) {
        const rows = backupData[table];
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const pk = getPk(table);
        const { error } = await supabase.from(table).upsert(rows, { onConflict: pk });
        if (error) {
          logs.push(`WARN ${table}: ${error.message}`);
        } else {
          logs.push(`OK ${table}: ${rows.length} rekordow`);
          restoredCounts[table] = rows.length;
        }
      }

      const { data: configs } = await supabase.from("app_setup_config").select("id").limit(1);
      if (configs && configs.length > 0) {
        await supabase
          .from("app_setup_config")
          .update({ is_initialized: true, initialized_at: new Date().toISOString() })
          .eq("id", configs[0].id);
      } else {
        await supabase
          .from("app_setup_config")
          .insert({ is_initialized: true, initialized_at: new Date().toISOString() });
      }

      const totalRestored = Object.values(restoredCounts).reduce((sum, count) => sum + count, 0);
      logs.push("Import zakonczony.");
      return jsonResponse({
        success: true,
        logs,
        tablesRestored: Object.keys(restoredCounts).length,
        totalRows: totalRestored,
        preflight,
      });
    }

    return jsonResponse({ error: "Nieznana akcja" }, 400);
  } catch (error) {
    return jsonResponse({ error: (error as Error).message }, 500);
  }
});

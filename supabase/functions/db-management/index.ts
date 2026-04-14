import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// FK-aware tier ordering for import (lower = import first)
const TIER_MAP: Record<string, number> = {
  // Tier 1 — no FK dependencies
  permissions: 1, groups: 1, app_settings: 1, branding_settings: 1,
  branding_themes: 1, registration_settings: 1, smtp_settings: 1,
  email_templates: 1, auth_providers: 1, app_setup_config: 1,
  system_modules: 1, webhook_events: 1,
  // Tier 2 — base user data
  profiles: 2,
  // Tier 3 — depends on profiles / groups / etc.
  user_roles: 3, user_groups: 3, webhooks: 3, notifications: 3,
  // Tier 4 — depends on webhooks
  webhook_logs: 4,
  // Tier 5 — logs / history
  audit_logs: 5, setting_history: 5,
};
const DEFAULT_TIER = 99;

// Tables with non-"id" primary keys for upsert conflict resolution
const PK_MAP: Record<string, string> = {
  app_settings: "id",
  webhook_events: "code",
};

function getTier(table: string): number {
  return TIER_MAP[table] ?? DEFAULT_TIER;
}

function getPk(table: string): string {
  return PK_MAP[table] ?? "id";
}

const PAGE_SIZE = 5000;

async function fetchAllRows(supabase: ReturnType<typeof createClient>, table: string) {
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json();
    const { action } = body;

    // ── status ──────────────────────────────────────────────
    if (action === "status") {
      const { data, error } = await supabase
        .from("app_setup_config")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!error && data?.is_initialized) {
        return jsonResponse({ initialized: true, config: data });
      }

      // Auto-detect: check if core tables are responsive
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

    // ── test-connection ─────────────────────────────────────
    if (action === "test-connection") {
      const { db_type, host, database, username, supabase_url, service_role_key } = body;

      if (db_type === "current") {
        return jsonResponse({ success: true, message: "Aktualna baza danych jest już połączona." });
      }

      if (db_type === "postgres") {
        if (!host || !database || !username) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pól: host, database, username" }, 400);
        }
        return jsonResponse({
          success: true,
          message: "Parametry połączenia PostgreSQL zweryfikowane. Pełne połączenie zostanie nawiązane podczas inicjalizacji.",
        });
      }

      if (db_type === "supabase") {
        if (!supabase_url || !service_role_key) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pól: URL i Service Role Key" }, 400);
        }
        try {
          const extClient = createClient(supabase_url, service_role_key);
          const { error: testError } = await extClient.from("_test_connection").select("*").limit(1);
          if (testError && !testError.message.includes("does not exist") && !testError.message.includes("permission denied")) {
            return jsonResponse({ success: false, error: testError.message }, 400);
          }
          return jsonResponse({ success: true, message: "Połączenie z Supabase nawiązane pomyślnie." });
        } catch (e) {
          return jsonResponse({ success: false, error: `Nie można połączyć: ${(e as Error).message}` }, 400);
        }
      }

      return jsonResponse({ error: "Nieznany typ bazy danych" }, 400);
    }

    // ── Auth check for remaining actions ────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Brak autoryzacji" }, 401);
    }

    const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) {
      return jsonResponse({ error: "Nieautoryzowany" }, 401);
    }

    // Check super_admin
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    const roles = (roleData ?? []).map((r: { role: string }) => r.role);
    const isSuperAdmin = roles.includes("super_admin");

    // ── seed ────────────────────────────────────────────────
    if (action === "seed") {
      if (!isSuperAdmin) {
        const { data: existingConfig } = await supabase
          .from("app_setup_config")
          .select("is_initialized")
          .limit(1)
          .maybeSingle();
        if (existingConfig?.is_initialized) {
          return jsonResponse({ error: "Brak uprawnień" }, 403);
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

      logs.push("Weryfikacja uprawnień domyślnych...");
      const defaultPermissions = [
        { code: "users.read", name: "Odczyt użytkowników", category: "Użytkownicy" },
        { code: "users.manage", name: "Zarządzanie użytkownikami", category: "Użytkownicy" },
        { code: "groups.read", name: "Odczyt grup", category: "Grupy" },
        { code: "roles.read", name: "Odczyt ról", category: "Role" },
        { code: "audit.read", name: "Odczyt logów", category: "Audyt" },
        { code: "settings.read", name: "Odczyt ustawień", category: "Ustawienia" },
        { code: "modules.read", name: "Odczyt modułów", category: "System" },
      ];
      for (const perm of defaultPermissions) {
        const { data: existing } = await supabase.from("permissions").select("id").eq("code", perm.code).limit(1);
        if (!existing || existing.length === 0) {
          await supabase.from("permissions").insert(perm);
          logs.push(`Dodano uprawnienie: ${perm.code}`);
        }
      }

      const { data: regSettings } = await supabase.from("registration_settings").select("id").limit(1);
      if (!regSettings || regSettings.length === 0) {
        await supabase.from("registration_settings").insert({});
        logs.push("Dodano domyślne ustawienia rejestracji.");
      }

      // Assign super_admin role to the authenticated user
      const { data: existingRole } = await supabase
        .from("user_roles")
        .select("id")
        .eq("user_id", user.id)
        .eq("role", "super_admin")
        .limit(1);
      if (!existingRole || existingRole.length === 0) {
        await supabase.from("user_roles").upsert(
          { user_id: user.id, role: "super_admin" },
          { onConflict: "user_id,role" }
        );
        logs.push("Przypisano rolę super_admin.");
      }

      logs.push("Inicjalizacja zakończona pomyślnie.");
      return jsonResponse({ success: true, logs });
    }

    // ── export-data (dynamic) ───────────────────────────────
    if (action === "export-data") {
      if (!isSuperAdmin) return jsonResponse({ error: "Brak uprawnień" }, 403);

      // Dynamically discover all public tables
      const { data: tableList, error: rpcError } = await supabase.rpc("get_public_tables");
      if (rpcError || !tableList) {
        return jsonResponse({ error: `Nie można pobrać listy tabel: ${rpcError?.message}` }, 500);
      }

      const tables: string[] = tableList.map((r: { table_name: string }) => r.table_name);
      const exportData: Record<string, unknown> = {};
      const rowCounts: Record<string, number> = {};

      for (const table of tables) {
        const rows = await fetchAllRows(supabase as any, table);
        exportData[table] = rows;
        rowCounts[table] = rows.length;
      }

      const totalRows = Object.values(rowCounts).reduce((a, b) => a + b, 0);

      exportData["_meta"] = {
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

    // ── import-data (FK-aware) ──────────────────────────────
    if (action === "import-data") {
      if (!isSuperAdmin) return jsonResponse({ error: "Brak uprawnień" }, 403);

      const { backup_data } = body;
      if (!backup_data || typeof backup_data !== "object") {
        return jsonResponse({ error: "Brak danych backupu" }, 400);
      }

      const logs: string[] = [];
      const restoredCounts: Record<string, number> = {};

      // Collect table names from backup (skip _meta)
      const backupTables = Object.keys(backup_data).filter((k) => k !== "_meta");

      // Sort by FK tier
      backupTables.sort((a, b) => getTier(a) - getTier(b));

      for (const table of backupTables) {
        const rows = backup_data[table];
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const pk = getPk(table);
        const { error } = await supabase.from(table).upsert(rows, { onConflict: pk });
        if (error) {
          logs.push(`⚠️ ${table}: ${error.message}`);
        } else {
          logs.push(`✅ ${table}: ${rows.length} rekordów`);
          restoredCounts[table] = rows.length;
        }
      }

      // Mark as initialized
      const { data: configs } = await supabase.from("app_setup_config").select("id").limit(1);
      if (configs && configs.length > 0) {
        await supabase.from("app_setup_config").update({ is_initialized: true, initialized_at: new Date().toISOString() }).eq("id", configs[0].id);
      } else {
        await supabase.from("app_setup_config").insert({ is_initialized: true, initialized_at: new Date().toISOString() });
      }

      const totalRestored = Object.values(restoredCounts).reduce((a, b) => a + b, 0);
      logs.push("Import zakończony.");
      return jsonResponse({
        success: true,
        logs,
        tablesRestored: Object.keys(restoredCounts).length,
        totalRows: totalRestored,
      });
    }

    return jsonResponse({ error: "Nieznana akcja" }, 400);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});

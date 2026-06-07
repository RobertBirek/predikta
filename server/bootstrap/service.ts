import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "./runtime-config-store";
import { serverSupabaseUrl } from "./supabase-url";
import { probeSupabaseConnection } from "./supabase-probe";
import type {
  BootstrapConnectionInput,
  BootstrapInitializeRequest,
  BootstrapInitializeResponse,
  BootstrapIssue,
  BootstrapStatus,
  BootstrapStatusResponse,
  BootstrapTestConnectionResponse,
  BootstrapRuntimeConfig,
  RuntimeConfigStoreLike,
} from "./types";
import { maskSecret, normalizeSupabaseUrl, validateConnectionInput } from "./validators";

type BootstrapServiceDeps = {
  store?: RuntimeConfigStoreLike;
  minSchemaVersion?: string | null;
};

const DEFAULT_PERMISSION_ROWS = [
  { code: "users.read", name: "Odczyt użytkowników", category: "Użytkownicy" },
  { code: "users.manage", name: "Zarządzanie użytkownikami", category: "Użytkownicy" },
  { code: "groups.read", name: "Odczyt grup", category: "Grupy" },
  { code: "roles.read", name: "Odczyt ról", category: "Role" },
  { code: "audit.read", name: "Odczyt logów", category: "Audyt" },
  { code: "settings.read", name: "Odczyt ustawień", category: "Ustawienia" },
  { code: "modules.read", name: "Odczyt modułów", category: "System" },
] as const;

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

const PK_MAP: Record<string, string> = {
  app_settings: "key",
  webhook_events: "code",
};

function getPrimaryKey(table: string): string {
  return PK_MAP[table] ?? "id";
}

function getTier(table: string): number {
  return TIER_MAP[table] ?? 99;
}

function hasBlockingValidationIssue(issues: BootstrapIssue[]): boolean {
  return issues.some((issue) => issue.code === "validation_error" || issue.code === "invalid_supabase_url" || issue.code === "invalid_anon_key" || issue.code === "invalid_service_role_key");
}

function hasBlockingConnectionIssue(issues: BootstrapIssue[]): boolean {
  return issues.some((issue) =>
    issue.code === "invalid_credentials"
    || issue.code === "api_unreachable"
    || issue.code === "db_unreachable"
    || issue.code === "schema_version_missing"
    || issue.code === "schema_version_incompatible",
  );
}

function normalizeConnection(connection: BootstrapConnectionInput): BootstrapConnectionInput {
  return {
    supabase_url: normalizeSupabaseUrl(connection.supabase_url),
    anon_key: connection.anon_key.trim(),
    service_role_key: connection.service_role_key.trim(),
  };
}

async function getServiceClient(connection: BootstrapConnectionInput): Promise<SupabaseClient> {
  return createClient(serverSupabaseUrl(connection), connection.service_role_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function upsertSetupConfig(client: SupabaseClient, config: Pick<BootstrapRuntimeConfig, "supabase_url" | "initialized_at" | "initialization_mode">): Promise<void> {
  const payload = {
    db_type: "supabase",
    is_initialized: true,
    initialized_at: config.initialized_at,
    supabase_url: config.supabase_url,
  };

  const { data: existingConfig, error: existingError } = await client
    .from("app_setup_config")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (existingError) {
    throw new Error(`Nie udało się odczytać app_setup_config: ${existingError.message}`);
  }

  if (existingConfig?.id) {
    const { error } = await client.from("app_setup_config").update(payload).eq("id", existingConfig.id);
    if (error) {
      throw new Error(`Nie udało się zaktualizować app_setup_config: ${error.message}`);
    }
    return;
  }

  const { error } = await client.from("app_setup_config").insert(payload);
  if (error) {
    throw new Error(`Nie udało się utworzyć app_setup_config: ${error.message}`);
  }
}

async function ensureDefaultPermissions(client: SupabaseClient): Promise<void> {
  const codes = DEFAULT_PERMISSION_ROWS.map((p) => p.code);
  const { data: existing, error } = await client
    .from("permissions")
    .select("code")
    .in("code", codes);

  if (error) {
    throw new Error(`Nie udało się sprawdzić permissions: ${error.message}`);
  }

  const existingCodes = new Set((existing ?? []).map((r: { code: string }) => r.code));
  const toInsert = DEFAULT_PERMISSION_ROWS.filter((p) => !existingCodes.has(p.code));

  if (toInsert.length === 0) return;

  const { error: insertError } = await client.from("permissions").insert(toInsert as Record<string, unknown>[]);
  if (insertError) {
    throw new Error(`Nie udało się dodać permissions: ${insertError.message}`);
  }
}

async function ensureRegistrationSettings(client: SupabaseClient): Promise<void> {
  const { data, error } = await client
    .from("registration_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Nie udało się odczytać registration_settings: ${error.message}`);
  }

  if (!data) {
    const { error: insertError } = await client.from("registration_settings").insert({});
    if (insertError) {
      throw new Error(`Nie udało się utworzyć registration_settings: ${insertError.message}`);
    }
  }
}

async function updateCompanyName(client: SupabaseClient, companyName?: string): Promise<void> {
  const normalized = companyName?.trim();
  if (!normalized) {
    return;
  }

  const { data, error } = await client
    .from("branding_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Nie udało się odczytać branding_settings: ${error.message}`);
  }

  if (data?.id) {
    const { error: updateError } = await client
      .from("branding_settings")
      .update({ app_name: normalized })
      .eq("id", data.id);

    if (updateError) {
      throw new Error(`Nie udało się zaktualizować branding_settings: ${updateError.message}`);
    }
    return;
  }

  const { error: insertError } = await client.from("branding_settings").insert({ app_name: normalized });
  if (insertError) {
    throw new Error(`Nie udało się utworzyć branding_settings: ${insertError.message}`);
  }
}

async function assignSuperAdminRole(client: SupabaseClient, userId: string): Promise<void> {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) {
    return;
  }

  const { data, error } = await client
    .from("user_roles")
    .select("id")
    .eq("user_id", normalizedUserId)
    .eq("role", "super_admin")
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Nie udało się odczytać user_roles: ${error.message}`);
  }

  if (data?.id) {
    return;
  }

  const { error: insertError } = await client
    .from("user_roles")
    .insert({ user_id: normalizedUserId, role: "super_admin" });

  if (insertError) {
    throw new Error(`Nie udało się przypisać roli super_admin: ${insertError.message}`);
  }
}

async function runRestore(client: SupabaseClient, backupData: Record<string, unknown>): Promise<void> {
  const tables = Object.keys(backupData)
    .filter((table) => !table.startsWith("_"))
    .sort((a, b) => getTier(a) - getTier(b));

  for (const table of tables) {
    const rows = backupData[table];
    if (!Array.isArray(rows) || rows.length === 0) {
      continue;
    }

    const primaryKey = getPrimaryKey(table);
    const { error } = await client.from(table).upsert(rows as Record<string, unknown>[], {
      onConflict: primaryKey,
    });

    if (error) {
      throw new Error(`Nie udało się przywrócić tabeli ${table}: ${error.message}`);
    }
  }
}

export class BootstrapService {
  private readonly store: RuntimeConfigStoreLike;
  private readonly minSchemaVersion: string | null;

  constructor(deps: BootstrapServiceDeps = {}) {
    this.store = deps.store ?? new RuntimeConfigStore();
    this.minSchemaVersion = deps.minSchemaVersion ?? process.env.BOOTSTRAP_MIN_SCHEMA_VERSION ?? null;
  }

  async getStatus(): Promise<BootstrapStatusResponse> {
    try {
      const config = await this.store.load();

      if (!config) {
        return {
          status: "needs_setup",
          checks: {
            config_present: false,
            api_ok: false,
            db_ok: false,
            schema_version: null,
            min_schema_version: this.minSchemaVersion,
            schema_compatible: false,
            issues: [{ code: "missing_runtime_config", message: "Brak aktywnego runtime config." }],
          },
          active_connection: {
            supabase_url: null,
            anon_key: null,
            service_role_key_masked: null,
            initialized_at: null,
            initialization_mode: null,
          },
        };
      }

      const probe = await probeSupabaseConnection(
        {
          supabase_url: config.supabase_url,
          anon_key: config.anon_key,
          service_role_key: config.service_role_key,
        },
        this.minSchemaVersion,
      );

      let status: BootstrapStatus = "ready";
      if (!probe.schema_compatible) {
        status = "incompatible_version";
      } else if (hasBlockingConnectionIssue(probe.issues) || !probe.api_ok || !probe.db_ok) {
        status = "invalid_config";
      }

      return {
        status,
        checks: {
          config_present: true,
          api_ok: probe.api_ok,
          db_ok: probe.db_ok,
          schema_version: probe.schema_version,
          min_schema_version: probe.min_schema_version,
          schema_compatible: probe.schema_compatible,
          issues: probe.issues,
        },
        active_connection: {
          supabase_url: config.supabase_url,
          anon_key: config.anon_key,
          service_role_key_masked: maskSecret(config.service_role_key),
          initialized_at: config.initialized_at,
          initialization_mode: config.initialization_mode,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Nieznany błąd runtime config.";
      return {
        status: "invalid_config",
        checks: {
          config_present: false,
          api_ok: false,
          db_ok: false,
          schema_version: null,
          min_schema_version: this.minSchemaVersion,
          schema_compatible: false,
          issues: [{ code: "missing_encryption_key", message }],
        },
        active_connection: {
          supabase_url: null,
          anon_key: null,
          service_role_key_masked: null,
          initialized_at: null,
          initialization_mode: null,
        },
      };
    }
  }

  async testConnection(connectionInput: Partial<BootstrapConnectionInput>): Promise<BootstrapTestConnectionResponse> {
    const validationIssues = validateConnectionInput(connectionInput);
    if (hasBlockingValidationIssue(validationIssues)) {
      return {
        success: false,
        api_ok: false,
        db_ok: false,
        schema_version: null,
        min_schema_version: this.minSchemaVersion,
        schema_compatible: false,
        issues: validationIssues,
      };
    }

    const connection = normalizeConnection(connectionInput as BootstrapConnectionInput);
    const probe = await probeSupabaseConnection(connection, this.minSchemaVersion);

    return {
      success: !hasBlockingConnectionIssue(probe.issues) && probe.api_ok && probe.db_ok,
      api_ok: probe.api_ok,
      db_ok: probe.db_ok,
      schema_version: probe.schema_version,
      min_schema_version: probe.min_schema_version,
      schema_compatible: probe.schema_compatible,
      issues: probe.issues,
    };
  }

  async initialize(payload: BootstrapInitializeRequest): Promise<BootstrapInitializeResponse> {
    if (!payload.mode) {
      return {
        success: false,
        status: "invalid_config",
        message: "Brak trybu inicjalizacji.",
        issues: [{ code: "validation_error", message: "Pole mode jest wymagane." }],
      };
    }

    const tested = await this.testConnection(payload.connection);
    if (!tested.success) {
      return {
        success: false,
        status: tested.schema_compatible ? "invalid_config" : "incompatible_version",
        message: "Inicjalizacja przerwana: test połączenia nie przeszedł.",
        issues: tested.issues,
      };
    }

    const connection = normalizeConnection(payload.connection);

    try {
      const client = await getServiceClient(connection);

      if (payload.mode === "seed_default") {
        await ensureDefaultPermissions(client);
        await ensureRegistrationSettings(client);
        await updateCompanyName(client, payload.company_name);
      }

      if (payload.mode === "restore_backup") {
        if (!payload.backup_data || typeof payload.backup_data !== "object") {
          return {
            success: false,
            status: "invalid_config",
            message: "Brak backup_data dla trybu restore_backup.",
            issues: [{ code: "validation_error", message: "Pole backup_data jest wymagane dla restore_backup." }],
          };
        }

        await runRestore(client, payload.backup_data);
      }

      if (payload.admin_user_id) {
        await assignSuperAdminRole(client, payload.admin_user_id);
      }

      const initializedAt = new Date().toISOString();
      await upsertSetupConfig(client, {
        supabase_url: connection.supabase_url,
        initialized_at: initializedAt,
        initialization_mode: payload.mode,
      });

      await this.store.save({
        initialized_at: initializedAt,
        initialization_mode: payload.mode,
        supabase_url: connection.supabase_url,
        anon_key: connection.anon_key,
        service_role_key: connection.service_role_key,
        schema_version: tested.schema_version,
      });

      return {
        success: true,
        status: "ready",
        message: "Runtime bootstrap zakończony pomyślnie.",
        issues: [],
      };
    } catch (error: unknown) {
      return {
        success: false,
        status: "invalid_config",
        message: "Inicjalizacja zakończona błędem.",
        issues: [
          {
            code: "initialize_failed",
            message: error instanceof Error ? error.message : "Nieznany błąd inicjalizacji.",
          },
        ],
      };
    }
  }
}

import { createClient } from "@supabase/supabase-js";

import { SCHEMA_VERSION_SETTING_KEY } from "./constants";
import { serverSupabaseUrl } from "./supabase-url";
import type { BootstrapConnectionInput, BootstrapConnectionProbe, BootstrapIssue } from "./types";
import { isVersionAtLeast } from "./version";

function isCredentialsError(message: string, status?: number): boolean {
  const lowered = message.toLowerCase();
  return (
    status === 401
    || status === 403
    || lowered.includes("invalid api key")
    || lowered.includes("jwt")
    || lowered.includes("unauthorized")
  );
}

function isRelationMissing(message: string, code?: string): boolean {
  const lowered = message.toLowerCase();
  return code === "PGRST205" || (lowered.includes("relation") && lowered.includes("does not exist"));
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

export async function probeSupabaseConnection(
  connection: BootstrapConnectionInput,
  minSchemaVersion: string | null,
): Promise<BootstrapConnectionProbe> {
  const issues: BootstrapIssue[] = [];

  const apiUrl = serverSupabaseUrl(connection);
  const healthUrl = `${apiUrl.replace(/\/+$/, "")}/auth/v1/health`;
  let apiOk = false;

  try {
    const healthResponse = await fetch(healthUrl, {
      method: "GET",
      headers: {
        apikey: connection.anon_key,
        Authorization: `Bearer ${connection.anon_key}`,
      },
    });

    if (healthResponse.ok) {
      apiOk = true;
    } else if (healthResponse.status === 401 || healthResponse.status === 403) {
      issues.push({
        code: "invalid_credentials",
        message: "Anon key jest nieprawidłowy lub nie ma dostępu do API.",
      });
    } else {
      issues.push({
        code: "api_unreachable",
        message: `Supabase API zwróciło status ${healthResponse.status}.`,
      });
    }
  } catch {
    issues.push({
      code: "api_unreachable",
      message: "Nie udało się połączyć z Supabase API.",
    });
  }

  let dbOk = false;
  let schemaVersion: string | null = null;

  try {
    const adminClient = createClient(apiUrl, connection.service_role_key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error, status } = await adminClient
      .from("app_settings")
      .select("value")
      .eq("key", SCHEMA_VERSION_SETTING_KEY)
      .maybeSingle();

    if (error) {
      if (isCredentialsError(error.message ?? "", status)) {
        issues.push({
          code: "invalid_credentials",
          message: "Service role key jest nieprawidłowy.",
        });
      } else if (isRelationMissing(error.message ?? "", (error as { code?: string }).code)) {
        dbOk = true;
        issues.push({
          code: "schema_version_missing",
          message: "Nie znaleziono tabeli app_settings lub wpisu z wersją schematu.",
        });
      } else {
        issues.push({
          code: "db_unreachable",
          message: `Brak połączenia z DB: ${error.message}`,
        });
      }
    } else {
      dbOk = true;
      schemaVersion = extractSchemaVersion(data?.value ?? null);
      if (!schemaVersion) {
        issues.push({
          code: "schema_version_missing",
          message: "Brak app_settings.platform.db_schema_version.",
        });
      }
    }
  } catch (error: unknown) {
    issues.push({
      code: "db_unreachable",
      message: error instanceof Error ? error.message : "Nie udało się połączyć z DB.",
    });
  }

  const schemaCompatible = isVersionAtLeast(schemaVersion, minSchemaVersion);
  if (!schemaCompatible) {
    issues.push({
      code: "schema_version_incompatible",
      message: `Wersja schematu (${schemaVersion ?? "brak"}) jest niższa niż minimalna (${minSchemaVersion}).`,
    });
  }

  return {
    api_ok: apiOk,
    db_ok: dbOk,
    schema_version: schemaVersion,
    min_schema_version: minSchemaVersion,
    schema_compatible: schemaCompatible,
    issues,
  };
}

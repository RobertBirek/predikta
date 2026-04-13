export const RUNTIME_CONFIG_VERSION = 1;
export const DEFAULT_RUNTIME_CONFIG_PATH = ".runtime/bootstrap-config.enc.json";
export const SCHEMA_VERSION_SETTING_KEY = "platform.db_schema_version";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-file-name",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
};

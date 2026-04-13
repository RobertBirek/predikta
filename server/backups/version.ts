import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const VERSION_ENV_KEYS = ["APP_VERSION", "VITE_APP_VERSION"] as const;

let cachedVersion: string | null = null;

export function getAppVersion(): string {
  if (cachedVersion) {
    return cachedVersion;
  }

  for (const key of VERSION_ENV_KEYS) {
    const value = process.env[key]?.trim();
    if (value) {
      cachedVersion = value;
      return cachedVersion;
    }
  }

  try {
    const packagePath = resolve(process.cwd(), "package.json");
    const pkg = JSON.parse(readFileSync(packagePath, "utf8")) as { version?: string };
    if (pkg.version && pkg.version.trim()) {
      cachedVersion = pkg.version.trim();
      return cachedVersion;
    }
  } catch {
    // fallback below
  }

  cachedVersion = "0.0.0";
  return cachedVersion;
}

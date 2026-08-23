import { LIVE_RESTORE_EXCLUDED_TABLES, LIVE_RESTORE_PROFILE } from "./constants";
import type { BackupManifest } from "./types";

type CompatibilityContext = {
  appVersion: string;
  currentSchemaVersion: string | null;
};

type EvaluatePreflightInput = {
  manifest: BackupManifest | null;
  context: CompatibilityContext;
  missingFiles: string[];
  checksumErrors: string[];
};

type EvaluatePreflightResult = {
  app_version_compatible: boolean;
  schema_version_compatible: boolean;
  required_files_present: boolean;
  checksums_valid: boolean;
  compatible: boolean;
  errors: string[];
};

export function isExactVersionCompatible(
  backupAppVersion: string,
  backupSchemaVersion: string,
  context: CompatibilityContext,
): boolean {
  if (context.currentSchemaVersion === null) {
    return false;
  }

  return backupAppVersion === context.appVersion && backupSchemaVersion === context.currentSchemaVersion;
}

export function isRuntimeLiveRestoreSafe(manifest: BackupManifest | null | undefined): boolean {
  const restoreProfile = manifest?.restore_profile ?? LIVE_RESTORE_PROFILE;
  if (!manifest || manifest.live_restore_safe !== true || restoreProfile !== LIVE_RESTORE_PROFILE) {
    return false;
  }

  const excludedTables = new Set(manifest.excluded_tables ?? []);
  return LIVE_RESTORE_EXCLUDED_TABLES.every((table) => excludedTables.has(table));
}

export function evaluatePreflightChecks(input: EvaluatePreflightInput): EvaluatePreflightResult {
  const required_files_present = input.missingFiles.length === 0;
  const checksums_valid = input.checksumErrors.length === 0;

  const app_version_compatible = input.manifest ? input.manifest.app_version === input.context.appVersion : false;

  const schema_version_compatible = input.manifest
    ? isExactVersionCompatible(input.manifest.app_version, input.manifest.db_schema_version, input.context)
    : false;

  const errors: string[] = [];

  if (!input.manifest) {
    errors.push("Brak manifest.json.");
  }

  if (input.missingFiles.length > 0) {
    errors.push(`Brak wymaganych plików backupu: ${input.missingFiles.join(", ")}.`);
  }

  if (input.manifest && !app_version_compatible) {
    errors.push(
      `Niezgodna app_version backupu (${input.manifest.app_version}) względem aktualnej (${input.context.appVersion}).`,
    );
  }

  if (input.manifest && !schema_version_compatible) {
    errors.push(
      `Niezgodna db_schema_version backupu (${input.manifest.db_schema_version}) względem aktualnej (${input.context.currentSchemaVersion ?? "brak"}).`,
    );
  }

  if (input.checksumErrors.length > 0) {
    errors.push("Walidacja checksums zakończona błędem.");
  }

  const compatible = required_files_present && app_version_compatible && schema_version_compatible && checksums_valid;

  return {
    app_version_compatible,
    schema_version_compatible,
    required_files_present,
    checksums_valid,
    compatible,
    errors,
  };
}

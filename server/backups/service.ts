import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, lstat, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";

import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import type { BootstrapConnectionInput } from "../bootstrap/types";
import {
  BACKUP_ENCRYPTION_MAGIC,
  decryptArchiveFile,
  encryptArchiveFile,
  isEncryptedArchiveFile,
} from "./archive-crypto";
import {
  BACKUP_ARTIFACTS_DIR,
  BACKUP_FORMAT_VERSION,
  BACKUP_RECORD_COUNT_TABLES,
  BACKUP_UPLOADS_DIR,
  CHECKSUMS_FILE,
  DATABASE_DUMP_FILE,
  DEFAULT_BACKUPS_ROOT,
  LIVE_RESTORE_EXCLUDED_TABLES,
  LIVE_RESTORE_PROFILE,
  MANIFEST_FILE,
  MIGRATION_INDEX_FILE,
  SCRATCH_FULL_RESTORE_PROFILE,
  SCRATCH_FULL_RECORD_COUNT_TABLES,
  SIGNATURE_FILE,
  STORAGE_ARCHIVE_FILE,
  STORAGE_MANIFEST_FILE,
} from "./constants";
import { runCommand } from "./command";
import { ApiError } from "./errors";
import { createMigrationHistorySnapshot } from "./migrationHistory";
import { evaluatePreflightChecks, isExactVersionCompatible, isRuntimeLiveRestoreSafe } from "./preflight";
import { buildStorageRestorePlan, type StorageBucketSnapshot } from "./storageRestorePlan";
import type {
  BackupCatalogRow,
  BackupListItem,
  BackupManifest,
  BackupPreflightResult,
  BackupRestoreProfile,
  RestoreJobRow,
  RestoreJobListItem,
  StorageManifest,
  UploadMetadata,
} from "./types";
import { REQUIRED_BACKUP_FILES } from "./types";
import {
  ensureDir,
  generateBackupKey,
  joinStoragePath,
  nowIso,
  readJsonFile,
  resolveWithinRoot,
  sha256File,
  slugifyLabel,
} from "./utils";

type CreateBackupInput = {
  actorUserId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  label?: string;
  sourceKind?: string;
  restoreProfile?: BackupRestoreProfile;
  serviceClient: SupabaseClient;
};

type RestoreRequestInput = {
  actorUserId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  backupId: string;
  confirmDestructive: boolean;
  serviceClient: SupabaseClient;
};

type RestoreUploadRequestInput = {
  actorUserId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  uploadId: string;
  confirmDestructive: boolean;
  serviceClient: SupabaseClient;
};

type ListBackupsInput = {
  appVersion: string;
  currentSchemaVersion: string | null;
  serviceClient: SupabaseClient;
};

type BackupDetailsInput = {
  backupId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  serviceClient: SupabaseClient;
};

type DeleteBackupInput = {
  backupId: string;
  scheduledOnly?: boolean;
  actorUserId: string;
  serviceClient: SupabaseClient;
};

type SetDefaultInput = {
  backupId: string;
  actorUserId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  serviceClient: SupabaseClient;
};

type GetJobInput = {
  jobId: string;
  serviceClient: SupabaseClient;
};

type ListRestoreJobsInput = {
  limit: number;
  serviceClient: SupabaseClient;
};

type UploadArchiveInput = {
  actorUserId: string;
  appVersion: string;
  currentSchemaVersion: string | null;
  fileName: string;
  archiveBuffer: Buffer;
  serviceClient: SupabaseClient;
};

type RestoreDrillReportInput = {
  status: string;
  runId: string;
  backupIdHash: string | null;
  stage: string;
  durationMs: number;
  cleanupResult: string;
  serviceClient: SupabaseClient;
};

type PreflightContext = {
  appVersion: string;
  currentSchemaVersion: string | null;
};

type PreflightInspection = {
  preflight: BackupPreflightResult;
  manifest: BackupManifest | null;
};

type RestoreExecutionInput = {
  jobId: string;
  backupId: string;
  archivePath: string;
  requestedBy: string;
  serviceClient: SupabaseClient;
};

type BackupSignature = {
  algorithm: "hmac-sha256";
  signed_file: typeof CHECKSUMS_FILE;
  hmac_sha256: string;
};

function getBackupSigningKey(): string | null {
  return process.env.BACKUP_SIGNING_KEY?.trim() || process.env.BOOTSTRAP_CONFIG_ENCRYPTION_KEY?.trim() || null;
}

function signBackupChecksums(rawChecksums: string, signingKey: string): string {
  return createHmac("sha256", signingKey).update(rawChecksums, "utf8").digest("hex");
}

function getBackupEncryptionKey(): string | null {
  return (
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.BACKUP_SIGNING_KEY?.trim() ||
    process.env.BOOTSTRAP_CONFIG_ENCRYPTION_KEY?.trim() ||
    null
  );
}

async function prepareArchiveForExtraction(archivePath: string, workDir: string): Promise<string> {
  if (!(await isEncryptedArchiveFile(archivePath))) {
    return archivePath;
  }

  const encryptionKey = getBackupEncryptionKey();
  if (!encryptionKey) {
    throw new ApiError(
      500,
      "backup_encryption_key_missing",
      "Archiwum backupu jest zaszyfrowane, ale brak BACKUP_ENCRYPTION_KEY/BACKUP_SIGNING_KEY.",
    );
  }

  const decryptedPath = resolve(workDir, `${basename(archivePath)}.decrypted.tar.gz`);
  await decryptArchiveFile(archivePath, decryptedPath, encryptionKey);
  return decryptedPath;
}

function timingSafeHexEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

type StorageExportResult = {
  manifest: StorageManifest;
  buckets: string[];
};

type BackupArtifact = {
  archivePath: string;
  manifest: BackupManifest;
  checksum: string;
  sizeBytes: number;
};

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function safeRm(path: string, recursive = true): Promise<void> {
  await rm(path, { recursive, force: recursive });
}

function getBackupsRootPath(): string {
  const configured = process.env.BACKUP_STORAGE_ROOT?.trim() || DEFAULT_BACKUPS_ROOT;
  return resolve(process.cwd(), configured);
}

function getArtifactsRoot(root: string): string {
  return resolve(root, BACKUP_ARTIFACTS_DIR);
}

function getUploadsRoot(root: string): string {
  return resolve(root, BACKUP_UPLOADS_DIR);
}

function getBackupDsn(): string {
  const dsn = process.env.BACKUP_PG_DSN?.trim() || process.env.BACKUP_DB_URL?.trim();
  if (!dsn) {
    throw new ApiError(
      500,
      "backup_dsn_missing",
      "Brak BACKUP_PG_DSN/BACKUP_DB_URL. Skonfiguruj DSN PostgreSQL dla backup/restore managera.",
    );
  }

  return dsn;
}

function ensureBoolean(value: unknown): boolean {
  return value === true;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isRestoreDrillInvalidTransition(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.includes("restore_drill_invalid_transition")
  );
}

function mapCatalogRow(row: Record<string, unknown>): BackupCatalogRow {
  return {
    id: String(row.id),
    backup_key: String(row.backup_key),
    label: String(row.label),
    backup_type: String(row.backup_type),
    storage_path: String(row.storage_path),
    manifest_json: (row.manifest_json ?? {}) as BackupManifest,
    app_version: String(row.app_version),
    db_schema_version: String(row.db_schema_version),
    source_kind: String(row.source_kind),
    includes_roles: ensureBoolean(row.includes_roles),
    includes_schema: ensureBoolean(row.includes_schema),
    includes_data: ensureBoolean(row.includes_data),
    includes_storage: ensureBoolean(row.includes_storage),
    is_default_template: ensureBoolean(row.is_default_template),
    deletion_pending: Boolean(row.deletion_token),
    checksum_sha256: toStringOrNull(row.checksum_sha256),
    size_bytes: typeof row.size_bytes === "number" ? row.size_bytes : null,
    created_by: toStringOrNull(row.created_by),
    created_at: String(row.created_at),
  };
}

function mapRestoreJobRow(row: Record<string, unknown>): RestoreJobRow {
  return {
    id: String(row.id),
    backup_id: String(row.backup_id),
    mode: String(row.mode),
    status: String(row.status) as RestoreJobRow["status"],
    preflight_result_json: (row.preflight_result_json ?? null) as RestoreJobRow["preflight_result_json"],
    result_json: (row.result_json ?? null) as RestoreJobRow["result_json"],
    requested_by: String(row.requested_by),
    requested_at: String(row.requested_at),
    started_at: toStringOrNull(row.started_at),
    finished_at: toStringOrNull(row.finished_at),
  };
}

function createDefaultPreflight(context: PreflightContext): BackupPreflightResult {
  return {
    compatible: false,
    app_version_compatible: false,
    schema_version_compatible: false,
    required_files_present: false,
    checksums_valid: false,
    destructive_warning: "Restore jest operacją destrukcyjną i nadpisuje istniejące dane.",
    backup_app_version: null,
    backup_schema_version: null,
    current_app_version: context.appVersion,
    current_schema_version: context.currentSchemaVersion,
    missing_files: [],
    checksum_errors: [],
    warnings: [],
    errors: [],
  };
}

async function listBucketObjects(
  serviceClient: SupabaseClient,
  bucket: string,
): Promise<StorageManifest["buckets"][number]["objects"]> {
  const discovered: StorageManifest["buckets"][number]["objects"] = [];
  const queue: string[] = [""];

  while (queue.length > 0) {
    const prefix = queue.shift() ?? "";
    let offset = 0;

    while (true) {
      const { data, error } = await serviceClient.storage.from(bucket).list(prefix, {
        limit: 100,
        offset,
        sortBy: { column: "name", order: "asc" },
      });

      if (error) {
        throw new ApiError(
          500,
          "storage_list_failed",
          `Nie udało się pobrać listy obiektów ${bucket}/${prefix}: ${error.message}`,
        );
      }

      const items = (data ?? []) as unknown as Array<Record<string, unknown>>;
      for (const item of items) {
        const name = typeof item.name === "string" ? item.name : null;
        if (!name) {
          continue;
        }

        const fullPath = joinStoragePath(prefix, name);
        const hasId = typeof item.id === "string" && item.id.length > 0;

        if (hasId) {
          const metadata = item.metadata as Record<string, unknown> | null | undefined;
          discovered.push({
            path: fullPath,
            size_bytes: typeof metadata?.size === "number" ? metadata.size : null,
            mime_type: typeof metadata?.mimetype === "string" ? metadata.mimetype : null,
            last_modified: typeof item.updated_at === "string" ? item.updated_at : null,
            etag: typeof metadata?.eTag === "string" ? metadata.eTag : null,
          });
        } else {
          queue.push(fullPath);
        }
      }

      if (items.length < 100) {
        break;
      }
      offset += 100;
    }
  }

  return discovered;
}

function chunkPaths(paths: string[], size = 100): string[][] {
  const chunks: string[][] = [];

  for (let index = 0; index < paths.length; index += size) {
    chunks.push(paths.slice(index, index + size));
  }

  return chunks;
}

async function exportStorageObjects(serviceClient: SupabaseClient, outputRoot: string): Promise<StorageExportResult> {
  const storageRoot = resolve(outputRoot, "storage-files");
  try {
    await ensureDir(storageRoot);

    const { data: buckets, error: bucketsError } = await serviceClient.storage.listBuckets();
    if (bucketsError) {
      throw new ApiError(
        500,
        "storage_list_buckets_failed",
        `Nie udało się pobrać listy bucketów: ${bucketsError.message}`,
      );
    }

    const availableBuckets = (buckets ?? [])
      .map((bucket: { id?: string | null; name?: string | null; public?: boolean | null }) => ({
        name: bucket.id || bucket.name,
        public: bucket.public === true,
      }))
      .filter((bucket): bucket is { name: string; public: boolean } => Boolean(bucket.name))
      .sort((left, right) => left.name.localeCompare(right.name));

    const bucketsToExport = availableBuckets.filter((bucket) => bucket.name !== "backups").map((bucket) => bucket);

    const manifest: StorageManifest = {
      buckets: [],
      total_objects: 0,
    };

    for (const bucketInfo of bucketsToExport) {
      const objects = await listBucketObjects(serviceClient, bucketInfo.name);
      const bucketFolder = resolve(storageRoot, bucketInfo.name);
      await ensureDir(bucketFolder);

      for (const objectInfo of objects) {
        const localPath = resolve(bucketFolder, objectInfo.path);
        await ensureDir(dirname(localPath));

        const { data: fileBlob, error: downloadError } = await serviceClient.storage
          .from(bucketInfo.name)
          .download(objectInfo.path);
        if (downloadError) {
          throw new ApiError(
            500,
            "storage_download_failed",
            `Nie udało się pobrać obiektu ${bucketInfo.name}/${objectInfo.path}: ${downloadError.message}`,
          );
        }

        const buffer = Buffer.from(await fileBlob.arrayBuffer());
        await writeFile(localPath, buffer);
      }

      manifest.buckets.push({
        bucket: bucketInfo.name,
        public: bucketInfo.public,
        object_count: objects.length,
        objects,
      });

      manifest.total_objects += objects.length;
    }

    await writeFile(resolve(outputRoot, STORAGE_MANIFEST_FILE), JSON.stringify(manifest, null, 2), "utf8");

    await runCommand({
      command: "tar",
      args: ["-czf", resolve(outputRoot, STORAGE_ARCHIVE_FILE), "-C", storageRoot, "."],
    });

    return {
      manifest,
      buckets: bucketsToExport.map((bucket) => bucket.name),
    };
  } finally {
    await safeRm(storageRoot);
  }
}

async function createBackupArtifact(input: CreateBackupInput & { backupsRoot: string }): Promise<BackupArtifact> {
  const restoreProfile = input.restoreProfile ?? LIVE_RESTORE_PROFILE;
  const isScratchFullBackup = restoreProfile === SCRATCH_FULL_RESTORE_PROFILE;
  // S3 rozpoznaje kopie automatyczne po prefiksie, bez dostępu do katalogu.
  const label = isScratchFullBackup ? "scratch-full" : input.label;
  const reserved = label && ["automatyczny-backup-nocny", "scratch-full"].includes(slugifyLabel(label));
  const backupKey = generateBackupKey(reserved && input.sourceKind !== "scheduled" ? `manual-${label}` : label);
  const root = resolve(input.backupsRoot);
  const artifactsRoot = getArtifactsRoot(root);
  await ensureDir(artifactsRoot);

  const workDir = await mkdtemp(join(tmpdir(), "backup-create-"));
  try {
    const payloadDir = resolve(workDir, "payload");
    await ensureDir(payloadDir);

    const dsn = getBackupDsn();

    const rolesPath = resolve(payloadDir, "roles.sql");
    const schemaPath = resolve(payloadDir, "schema.sql");
    const dataPath = resolve(payloadDir, "data.sql");
    const databaseDumpPath = resolve(payloadDir, DATABASE_DUMP_FILE);
    const excludeTableArgs = LIVE_RESTORE_EXCLUDED_TABLES.flatMap((table) => [`--exclude-table=${table}`]);
    const excludeTableDataArgs = LIVE_RESTORE_EXCLUDED_TABLES.flatMap((table) => [`--exclude-table-data=${table}`]);

    await writeFile(rolesPath, "-- Roles are intentionally excluded from runtime live restore backups.\n", "utf8");

    if (isScratchFullBackup) {
      await runCommand({
        command: "pg_dump",
        args: [
          "--format=custom",
          "--no-owner",
          ...excludeTableDataArgs,
          `--dbname=${dsn}`,
          `--file=${databaseDumpPath}`,
        ],
      });
    } else {
      await runCommand({
        command: "pg_dump",
        args: [
          "--schema-only",
          "--clean",
          "--if-exists",
          "--no-owner",
          "--no-privileges",
          ...excludeTableArgs,
          `--dbname=${dsn}`,
          `--file=${schemaPath}`,
        ],
      });

      await runCommand({
        command: "pg_dump",
        args: [
          "--data-only",
          "--disable-triggers",
          "--no-owner",
          ...excludeTableArgs,
          `--dbname=${dsn}`,
          `--file=${dataPath}`,
        ],
      });
    }

    const migrationHistory = await createMigrationHistorySnapshot(payloadDir);
    const storageExport = await exportStorageObjects(input.serviceClient, payloadDir);

    const recordCountTables = isScratchFullBackup ? SCRATCH_FULL_RECORD_COUNT_TABLES : BACKUP_RECORD_COUNT_TABLES;
    const recordCounts: Record<string, number> = {};
    for (const table of recordCountTables) {
      const { count, error } = await input.serviceClient.from(table).select("*", { count: "exact", head: true });
      if (error || count === null) {
        throw new ApiError(
          500,
          "backup_record_count_failed",
          `Nie udało się odczytać liczby rekordów tabeli ${table}.`,
        );
      }
      recordCounts[table] = count;
    }

    const manifest: BackupManifest = {
      backup_format_version: BACKUP_FORMAT_VERSION,
      backup_key: backupKey,
      label: input.label?.trim() || backupKey,
      app_version: input.appVersion,
      db_schema_version: input.currentSchemaVersion ?? "unknown",
      source_kind: input.sourceKind ?? "runtime",
      created_at: nowIso(),
      includes_roles: false,
      includes_schema: !isScratchFullBackup,
      includes_data: !isScratchFullBackup,
      includes_storage: true,
      record_counts: recordCounts as BackupManifest["record_counts"],
      live_restore_safe: !isScratchFullBackup,
      restore_profile: restoreProfile,
      ...(isScratchFullBackup
        ? {
            database_dump: {
              file: DATABASE_DUMP_FILE,
              format: "custom" as const,
              preserves_acl: true as const,
              restores_owner: false as const,
            },
            excluded_table_data: [...LIVE_RESTORE_EXCLUDED_TABLES],
          }
        : { excluded_tables: [...LIVE_RESTORE_EXCLUDED_TABLES] }),
      storage_bucket_scope: "all_except_backups",
      required_files: isScratchFullBackup
        ? [
            "manifest.json",
            "roles.sql",
            DATABASE_DUMP_FILE,
            "checksums.json",
            STORAGE_ARCHIVE_FILE,
            STORAGE_MANIFEST_FILE,
            MIGRATION_INDEX_FILE,
          ]
        : [...REQUIRED_BACKUP_FILES, MIGRATION_INDEX_FILE],
      checksums: {
        file: CHECKSUMS_FILE,
        algorithm: "sha256",
      },
      migration_history: {
        count: migrationHistory.count,
        latest_version: migrationHistory.latestVersion,
        index_file: "migration-history/index.json",
      },
      storage: {
        archive_file: "storage.tar.gz",
        manifest_file: "storage-manifest.json",
        buckets: storageExport.buckets,
        object_count: storageExport.manifest.total_objects,
      },
    };

    await writeFile(resolve(payloadDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2), "utf8");

    const checksumEntries: Array<{ path: string; sha256: string }> = [];
    const filesToChecksum = [
      MANIFEST_FILE,
      "roles.sql",
      ...(isScratchFullBackup ? [DATABASE_DUMP_FILE] : ["schema.sql", "data.sql"]),
      STORAGE_ARCHIVE_FILE,
      STORAGE_MANIFEST_FILE,
      MIGRATION_INDEX_FILE,
    ];

    for (const filePath of filesToChecksum) {
      checksumEntries.push({
        path: filePath,
        sha256: await sha256File(resolve(payloadDir, filePath)),
      });
    }

    const checksumsRaw = JSON.stringify({ algorithm: "sha256", files: checksumEntries }, null, 2);
    await writeFile(resolve(payloadDir, CHECKSUMS_FILE), checksumsRaw, "utf8");

    const signingKey = getBackupSigningKey();
    if (signingKey) {
      const signature: BackupSignature = {
        algorithm: "hmac-sha256",
        signed_file: CHECKSUMS_FILE,
        hmac_sha256: signBackupChecksums(checksumsRaw, signingKey),
      };
      await writeFile(resolve(payloadDir, SIGNATURE_FILE), JSON.stringify(signature, null, 2), "utf8");
    }

    const archivePath = resolve(artifactsRoot, `${backupKey}.tar.gz`);
    await runCommand({
      command: "tar",
      args: ["-czf", archivePath, "-C", payloadDir, "."],
    });

    const encryptionKey = getBackupEncryptionKey();
    if (encryptionKey) {
      const encryptedPath = `${archivePath}.enc`;
      let encryptedSuccessfully = false;
      try {
        await encryptArchiveFile(archivePath, encryptedPath, encryptionKey);
        await rename(encryptedPath, archivePath);
        encryptedSuccessfully = true;
      } finally {
        await rm(encryptedPath, { force: true });
        if (!encryptedSuccessfully) {
          await rm(archivePath, { force: true });
        }
      }
    }

    const archiveChecksum = await sha256File(archivePath);
    const archiveStat = await stat(archivePath);

    return {
      archivePath,
      manifest,
      checksum: archiveChecksum,
      sizeBytes: archiveStat.size,
    };
  } finally {
    await safeRm(workDir);
  }
}

async function runBackupPreflight(archivePath: string, context: PreflightContext): Promise<PreflightInspection> {
  const preflight = createDefaultPreflight(context);
  const workDir = await mkdtemp(join(tmpdir(), "backup-preflight-"));

  let manifest: BackupManifest | null = null;

  try {
    const extractionArchivePath = await prepareArchiveForExtraction(archivePath, workDir);
    await runCommand({
      command: "tar",
      args: ["-xzf", extractionArchivePath, "-C", workDir],
    });

    const missingFiles: string[] = [];
    for (const requiredFile of [...REQUIRED_BACKUP_FILES, MIGRATION_INDEX_FILE]) {
      const requiredPath = resolve(workDir, requiredFile);
      if (!(await pathExists(requiredPath))) {
        missingFiles.push(requiredFile);
      }
    }

    preflight.required_files_present = missingFiles.length === 0;
    preflight.missing_files = missingFiles;
    if (missingFiles.length > 0) {
      preflight.errors.push(`Brak wymaganych plików backupu: ${missingFiles.join(", ")}.`);
    }

    const manifestPath = resolve(workDir, MANIFEST_FILE);
    if (await pathExists(manifestPath)) {
      try {
        manifest = await readJsonFile<BackupManifest>(manifestPath);
        preflight.backup_app_version = manifest.app_version;
        preflight.backup_schema_version = manifest.db_schema_version;

        preflight.app_version_compatible = manifest.app_version === context.appVersion;
        preflight.schema_version_compatible =
          context.currentSchemaVersion !== null ? manifest.db_schema_version === context.currentSchemaVersion : false;

        if (!preflight.app_version_compatible) {
          preflight.errors.push(
            `Niezgodna app_version backupu (${manifest.app_version}) względem aktualnej (${context.appVersion}).`,
          );
        }

        if (!preflight.schema_version_compatible) {
          preflight.errors.push(
            `Niezgodna db_schema_version backupu (${manifest.db_schema_version}) względem aktualnej (${context.currentSchemaVersion ?? "brak"}).`,
          );
        }
      } catch {
        preflight.errors.push("Nie udało się odczytać manifest.json.");
      }
    } else {
      preflight.errors.push("Brak manifest.json.");
    }

    const checksumsPath = resolve(workDir, CHECKSUMS_FILE);
    if (await pathExists(checksumsPath)) {
      const checksumsRaw = await readFile(checksumsPath, "utf8");
      const checksums = JSON.parse(checksumsRaw) as { files?: Array<{ path: string; sha256: string }> };
      const checksumErrors: string[] = [];

      for (const entry of checksums.files ?? []) {
        const filePath = resolve(workDir, entry.path);
        if (!(await pathExists(filePath))) {
          checksumErrors.push(`Brak pliku do walidacji checksum: ${entry.path}`);
          continue;
        }

        const actual = await sha256File(filePath);
        if (actual !== entry.sha256) {
          checksumErrors.push(`Checksum mismatch: ${entry.path}`);
        }
      }

      preflight.checksum_errors = checksumErrors;
      preflight.checksums_valid = checksumErrors.length === 0;
      if (checksumErrors.length > 0) {
        preflight.errors.push("Walidacja checksums zakończona błędem.");
      }

      const signingKey = getBackupSigningKey();
      const signaturePath = resolve(workDir, SIGNATURE_FILE);
      if (signingKey) {
        if (!(await pathExists(signaturePath))) {
          preflight.checksums_valid = false;
          preflight.checksum_errors.push("Brak signature.json.");
          preflight.errors.push("Backup nie ma wymaganego podpisu HMAC.");
        } else {
          const signature = await readJsonFile<BackupSignature>(signaturePath);
          const actualSignature = signBackupChecksums(checksumsRaw, signingKey);
          if (
            signature.algorithm !== "hmac-sha256" ||
            signature.signed_file !== CHECKSUMS_FILE ||
            !timingSafeHexEqual(actualSignature, signature.hmac_sha256)
          ) {
            preflight.checksums_valid = false;
            preflight.checksum_errors.push("Nieprawidłowy podpis backupu.");
            preflight.errors.push("Walidacja podpisu backupu zakończona błędem.");
          }
        }
      } else if (await pathExists(signaturePath)) {
        preflight.warnings.push("Backup zawiera podpis, ale instancja nie ma skonfigurowanego klucza weryfikacji.");
      }
    } else {
      preflight.checksum_errors = ["Brak checksums.json."];
      preflight.checksums_valid = false;
      preflight.errors.push("Brak checksums.json.");
    }

    const evaluation = evaluatePreflightChecks({
      manifest,
      context,
      missingFiles: preflight.missing_files,
      checksumErrors: preflight.checksum_errors,
    });

    preflight.app_version_compatible = evaluation.app_version_compatible;
    preflight.schema_version_compatible = evaluation.schema_version_compatible;
    preflight.required_files_present = evaluation.required_files_present;
    preflight.checksums_valid = evaluation.checksums_valid;
    preflight.compatible = evaluation.compatible;
    preflight.errors = Array.from(new Set([...preflight.errors, ...evaluation.errors]));

    if (!isRuntimeLiveRestoreSafe(manifest)) {
      preflight.compatible = false;
      preflight.errors.push(
        "Backup nie wspiera bezpiecznego live restore. Utwórz nowy backup w aktualnej wersji aplikacji.",
      );
    }

    if (!preflight.compatible) {
      preflight.warnings.push("Preflight restore wykrył niezgodności i restore zostanie zablokowany.");
    }

    if (!context.currentSchemaVersion) {
      preflight.warnings.push("Aktualna db_schema_version nie została wykryta z runtime DB.");
    }

    return {
      preflight,
      manifest,
    };
  } finally {
    await safeRm(workDir);
  }
}

async function writeAuditLog(input: {
  serviceClient: SupabaseClient;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  req?: IncomingMessage;
  includeRequestMetadata?: boolean;
}): Promise<void> {
  const ipAddress = typeof input.req?.socket?.remoteAddress === "string" ? input.req.socket.remoteAddress : null;
  const userAgent = typeof input.req?.headers["user-agent"] === "string" ? input.req.headers["user-agent"] : null;

  const { error } = await input.serviceClient.from("audit_logs").insert({
    user_id: input.actorUserId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId,
    details: input.includeRequestMetadata === false ? input.details : { ...input.details, user_agent: userAgent },
    ip_address: ipAddress,
  });

  if (error) {
    throw new ApiError(500, "audit_write_failed", `Nie udało się zapisać audit log: ${error.message}`);
  }
}

async function ensureAppRelease(
  serviceClient: SupabaseClient,
  release: {
    appVersion: string;
    dbSchemaVersion: string;
  },
): Promise<void> {
  const { data: existing, error: existingError } = await serviceClient
    .from("app_releases")
    .select("id")
    .eq("app_version", release.appVersion)
    .eq("db_schema_version", release.dbSchemaVersion)
    .limit(1)
    .maybeSingle();

  if (existingError) {
    throw new ApiError(500, "app_release_read_failed", `Nie udało się odczytać app_releases: ${existingError.message}`);
  }

  if (existing?.id) {
    return;
  }

  const { error } = await serviceClient.from("app_releases").insert({
    app_version: release.appVersion,
    db_schema_version: release.dbSchemaVersion,
    backup_format_version: BACKUP_FORMAT_VERSION,
    git_commit: process.env.GIT_COMMIT_SHA ?? null,
  });

  if (error) {
    throw new ApiError(500, "app_release_insert_failed", `Nie udało się zapisać app_releases: ${error.message}`);
  }
}

async function fetchCatalogRow(serviceClient: SupabaseClient, backupId: string): Promise<BackupCatalogRow> {
  const { data, error } = await serviceClient.from("backup_catalog").select("*").eq("id", backupId).maybeSingle();

  if (error) {
    throw new ApiError(500, "backup_catalog_read_failed", `Nie udało się odczytać backup_catalog: ${error.message}`);
  }

  if (!data) {
    throw new ApiError(404, "backup_not_found", "Nie znaleziono wskazanego backupu.");
  }

  return mapCatalogRow(data as Record<string, unknown>);
}

export class BackupsService {
  private readonly backupsRoot: string;
  private readonly runningJobs = new Map<string, Promise<void>>();

  constructor(backupsRoot = getBackupsRootPath()) {
    this.backupsRoot = resolve(backupsRoot);
  }

  private async ensureRoots(): Promise<void> {
    await ensureDir(this.backupsRoot);
    await ensureDir(getArtifactsRoot(this.backupsRoot));
    await ensureDir(getUploadsRoot(this.backupsRoot));
  }

  async reportRestoreDrill(input: RestoreDrillReportInput): Promise<void> {
    const validStatuses = new Set(["started", "succeeded", "failed"]);
    const validStages = new Set(["preflight", "fetch", "restore", "verify", "cleanup"]);
    const validCleanupResults = new Set(["pending", "success", "failed"]);
    const validRunId = typeof input.runId === "string" && /^[a-f0-9]{32}$/.test(input.runId);
    const validBackupIdHash =
      input.backupIdHash === null ||
      (typeof input.backupIdHash === "string" && /^[a-f0-9]{64}$/.test(input.backupIdHash));
    const validDuration = Number.isInteger(input.durationMs) && input.durationMs >= 0 && input.durationMs <= 14_400_000;
    const isStarted = input.status === "started";
    const isSucceeded = input.status === "succeeded";
    const validTransition =
      (isStarted && input.stage === "preflight" && input.cleanupResult === "pending" && input.backupIdHash === null) ||
      (isSucceeded && input.stage === "cleanup" && input.cleanupResult === "success" && input.backupIdHash !== null) ||
      (input.status === "failed" && input.cleanupResult !== "pending");
    const allowedInputKeys = new Set([
      "status",
      "runId",
      "backupIdHash",
      "stage",
      "durationMs",
      "cleanupResult",
      "serviceClient",
    ]);
    const hasExactInputKeys =
      Object.keys(input).length === allowedInputKeys.size &&
      Object.keys(input).every((key) => allowedInputKeys.has(key));

    if (
      !validStatuses.has(input.status) ||
      !validRunId ||
      !validBackupIdHash ||
      !validStages.has(input.stage) ||
      !validCleanupResults.has(input.cleanupResult) ||
      !validDuration ||
      !validTransition ||
      !hasExactInputKeys
    ) {
      throw new ApiError(400, "invalid_restore_drill_report", "Nieprawidłowy raport restore drill.");
    }

    try {
      const { error } = await input.serviceClient.rpc("record_restore_drill_audit", {
        _status: input.status,
        _run_id: input.runId,
        _backup_id_hash: input.backupIdHash,
        _stage: input.stage,
        _duration_ms: input.durationMs,
        _cleanup_result: input.cleanupResult,
      });
      if (error) throw error;
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === "invalid_restore_drill_transition") throw error;
      if (isRestoreDrillInvalidTransition(error)) {
        throw new ApiError(409, "invalid_restore_drill_transition", "Niedozwolone przejście raportu restore drill.");
      }
      console.error("restore drill audit write failed", {
        status: input.status,
        stage: input.stage,
        duration_ms: input.durationMs,
        error_code: error instanceof ApiError ? error.code : "unexpected_error",
      });
      throw new ApiError(500, "audit_write_failed", "Nie udało się zapisać raportu restore drill w audycie.");
    }
  }

  async createBackup(input: CreateBackupInput, req?: IncomingMessage): Promise<{ backup: BackupCatalogRow }> {
    await this.ensureRoots();

    if (!input.currentSchemaVersion) {
      throw new ApiError(
        409,
        "schema_version_missing",
        "Brak aktywnej db_schema_version. Nie można utworzyć wersjonowanego backupu.",
      );
    }

    const artifact = await createBackupArtifact({
      ...input,
      backupsRoot: this.backupsRoot,
    });

    await ensureAppRelease(input.serviceClient, {
      appVersion: input.appVersion,
      dbSchemaVersion: input.currentSchemaVersion,
    });

    const { data, error } = await input.serviceClient
      .from("backup_catalog")
      .insert({
        backup_key: artifact.manifest.backup_key,
        label: artifact.manifest.label,
        backup_type: "full",
        storage_path: artifact.archivePath,
        manifest_json: artifact.manifest,
        app_version: artifact.manifest.app_version,
        db_schema_version: artifact.manifest.db_schema_version,
        source_kind: artifact.manifest.source_kind,
        includes_roles: artifact.manifest.includes_roles,
        includes_schema: artifact.manifest.includes_schema,
        includes_data: artifact.manifest.includes_data,
        includes_storage: artifact.manifest.includes_storage,
        is_default_template: false,
        checksum_sha256: artifact.checksum,
        size_bytes: artifact.sizeBytes,
        created_by: input.actorUserId,
      })
      .select("*")
      .single();

    if (error) {
      throw new ApiError(500, "backup_catalog_insert_failed", `Nie udało się zapisać backup_catalog: ${error.message}`);
    }

    const backup = mapCatalogRow(data as Record<string, unknown>);

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "backup.created",
      entityType: "backup",
      entityId: backup.id,
      details: {
        backup_key: backup.backup_key,
        source_kind: backup.source_kind,
        app_version: backup.app_version,
        db_schema_version: backup.db_schema_version,
      },
      req,
    });

    return { backup };
  }

  async listBackups(input: ListBackupsInput): Promise<{ backups: BackupListItem[] }> {
    const { data, error } = await input.serviceClient
      .from("backup_catalog")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw new ApiError(500, "backup_catalog_list_failed", `Nie udało się pobrać listy backupów: ${error.message}`);
    }

    const backups: BackupListItem[] = (data ?? []).map((row) => {
      const mapped = mapCatalogRow(row as Record<string, unknown>);
      return {
        id: mapped.id,
        backup_key: mapped.backup_key,
        source_kind: mapped.source_kind,
        label: mapped.label,
        created_at: mapped.created_at,
        size_bytes: mapped.size_bytes,
        is_default_template: mapped.is_default_template,
        deletion_pending: mapped.deletion_pending,
        app_version: mapped.app_version,
        db_schema_version: mapped.db_schema_version,
        compatibility:
          isExactVersionCompatible(mapped.app_version, mapped.db_schema_version, {
            appVersion: input.appVersion,
            currentSchemaVersion: input.currentSchemaVersion,
          }) && isRuntimeLiveRestoreSafe(mapped.manifest_json)
            ? "compatible"
            : "incompatible",
      };
    });

    return { backups };
  }

  async getBackupDetails(
    input: BackupDetailsInput,
  ): Promise<{ backup: BackupCatalogRow; preflight: BackupPreflightResult }> {
    const backup = await fetchCatalogRow(input.serviceClient, input.backupId);
    const archivePath = resolveWithinRoot(this.backupsRoot, backup.storage_path);

    const inspection = await runBackupPreflight(archivePath, {
      appVersion: input.appVersion,
      currentSchemaVersion: input.currentSchemaVersion,
    });

    return {
      backup,
      preflight: inspection.preflight,
    };
  }

  async deleteBackup(input: DeleteBackupInput, req?: IncomingMessage): Promise<void> {
    const backup = await fetchCatalogRow(input.serviceClient, input.backupId);
    if (input.scheduledOnly && backup.source_kind !== "scheduled")
      throw new ApiError(409, "backup_protected", "Retencja dotyczy tylko kopii automatycznych.");
    if (backup.is_default_template)
      throw new ApiError(409, "backup_protected", "Przed usunięciem wybierz inny szablon domyślny.");
    const archivePath = resolveWithinRoot(this.backupsRoot, backup.storage_path);
    const { data: token, error } = await input.serviceClient.rpc("claim_backup_deletion", {
      p_id: backup.id,
      p_path: backup.storage_path,
      p_source: backup.source_kind,
      p_checksum: backup.checksum_sha256,
    });
    if (error) throw new ApiError(500, "backup_catalog_delete_failed", "Nie udało się rozpocząć usuwania kopii.");
    if (!token) throw new ApiError(409, "backup_protected", "Stan kopii zmienił się lub trwa usuwanie. Odśwież katalog.");

    const finish = async (outcome: "deleted" | "missing" | "failed") => {
      const result = await input.serviceClient.rpc("finish_backup_deletion", {
        p_id: backup.id,
        p_token: token,
        p_outcome: outcome,
        p_actor: input.actorUserId,
        p_scheduled: Boolean(input.scheduledOnly),
        p_ip: req?.socket?.remoteAddress ?? null,
        p_user_agent: req?.headers["user-agent"] ?? null,
      });
      if (result.error || result.data !== true)
        throw new ApiError(500, "backup_catalog_delete_failed", "Nie potwierdzono zakończenia usuwania kopii.");
    };

    let outcome: "deleted" | "missing" = "deleted";
    try {
      const expected = backup.source_kind === "uploaded_archive"
        ? dirname(dirname(archivePath)) === getUploadsRoot(this.backupsRoot)
        : archivePath === join(getArtifactsRoot(this.backupsRoot), backup.backup_key + ".tar.gz");
      if (!expected || archivePath !== backup.storage_path) throw new Error("archive_path_mismatch");
      // A missing mount or a symlinked directory is not evidence of a missing file.
      const parent = dirname(archivePath);
      if (await realpath(parent).catch(() => null) !== parent) throw new Error("archive_directory_unavailable");
      const file = await lstat(archivePath);
      if (!file.isFile() || await realpath(archivePath) !== archivePath || !backup.checksum_sha256 ||
          await sha256File(archivePath) !== backup.checksum_sha256) throw new Error("archive_mismatch");
      const current = await lstat(archivePath);
      if (current.dev !== file.dev || current.ino !== file.ino || current.ctimeMs !== file.ctimeMs)
        throw new Error("archive_changed");
      await safeRm(archivePath, false);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException)?.code === "ENOENT") {
        outcome = "missing";
      } else {
        await finish("failed");
        throw new ApiError(500, "backup_archive_delete_failed", "Nie usunięto archiwum. Kopia oczekuje na ponowienie.");
      }
    }
    await finish(outcome);
  }

  async streamBackupDownload(input: {
    backupId: string;
    actorUserId: string;
    serviceClient: SupabaseClient;
    res: ServerResponse;
    req?: IncomingMessage;
  }): Promise<void> {
    const backup = await fetchCatalogRow(input.serviceClient, input.backupId);
    const archivePath = resolveWithinRoot(this.backupsRoot, backup.storage_path);
    const downloadWorkDir = await mkdtemp(join(tmpdir(), "backup-download-"));

    try {
      const downloadPath = await prepareArchiveForExtraction(archivePath, downloadWorkDir);
      const info = await stat(downloadPath);

      input.res.statusCode = 200;
      input.res.setHeader("Content-Type", "application/gzip");
      input.res.setHeader("Content-Length", String(info.size));
      input.res.setHeader("Content-Disposition", `attachment; filename="${basename(archivePath)}"`);

      await new Promise<void>((resolvePromise, rejectPromise) => {
        const stream = createReadStream(downloadPath);
        stream.on("error", rejectPromise);
        stream.on("end", resolvePromise);
        stream.pipe(input.res);
      });
    } finally {
      await safeRm(downloadWorkDir);
    }

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "backup.downloaded",
      entityType: "backup",
      entityId: backup.id,
      details: { backup_key: backup.backup_key },
      req: input.req,
    });
  }

  async setDefaultTemplate(input: SetDefaultInput, req?: IncomingMessage): Promise<{ backup: BackupCatalogRow }> {
    if (!input.currentSchemaVersion) {
      throw new ApiError(
        409,
        "schema_version_missing",
        "Brak aktywnej db_schema_version. Nie można ustawić domyślnego template backupu.",
      );
    }

    const backup = await fetchCatalogRow(input.serviceClient, input.backupId);

    if (
      !isExactVersionCompatible(backup.app_version, backup.db_schema_version, {
        appVersion: input.appVersion,
        currentSchemaVersion: input.currentSchemaVersion,
      })
    ) {
      throw new ApiError(
        409,
        "backup_version_incompatible",
        "set_default jest dozwolone tylko dla backupów zgodnych z aktualną app_version i db_schema_version.",
      );
    }

    const { data, error } = await input.serviceClient.rpc("set_default_backup_template", {
      p_backup_id: backup.id,
      p_app_version: input.appVersion,
      p_db_schema_version: input.currentSchemaVersion,
      p_actor: input.actorUserId,
      p_ip: req?.socket?.remoteAddress ?? null,
      p_user_agent: req?.headers["user-agent"] ?? null,
    });
    if (error?.code === "P0002") throw new ApiError(409, "backup_changed", "Stan kopii zmienił się. Odśwież katalog.");
    if (error?.code === "42501") throw new ApiError(403, "forbidden", "Brak uprawnień do zmiany kopii domyślnej.");
    if (error || data?.id !== backup.id || data.is_default_template !== true) {
      throw new ApiError(500, "backup_default_set_failed", "Nie udało się ustawić domyślnej kopii.");
    }
    return { backup: mapCatalogRow(data) };
  }

  async requestRestore(
    input: RestoreRequestInput,
    req?: IncomingMessage,
  ): Promise<{ job: RestoreJobRow; preflight: BackupPreflightResult }> {
    if (!input.confirmDestructive) {
      throw new ApiError(400, "destructive_confirm_required", "Restore wymaga confirm_destructive=true.");
    }

    const backup = await fetchCatalogRow(input.serviceClient, input.backupId);
    const archivePath = resolveWithinRoot(this.backupsRoot, backup.storage_path);

    const inspection = await runBackupPreflight(archivePath, {
      appVersion: input.appVersion,
      currentSchemaVersion: input.currentSchemaVersion,
    });

    const { data, error } = await input.serviceClient
      .from("restore_jobs")
      .insert({
        backup_id: backup.id,
        mode: "backend_worker",
        status: inspection.preflight.compatible ? "queued" : "failed",
        preflight_result_json: inspection.preflight,
        result_json: inspection.preflight.compatible
          ? { logs: ["Job dodany do kolejki restore."] }
          : { logs: ["Restore zablokowany przez preflight."], error: inspection.preflight.errors.join(" | ") },
        requested_by: input.actorUserId,
      })
      .select("*")
      .single();

    if (error) {
      throw new ApiError(500, "restore_job_insert_failed", `Nie udało się utworzyć restore joba: ${error.message}`);
    }

    const job = mapRestoreJobRow(data as Record<string, unknown>);

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "backup.restore_requested",
      entityType: "restore_job",
      entityId: job.id,
      details: {
        backup_id: backup.id,
        backup_key: backup.backup_key,
        preflight_compatible: inspection.preflight.compatible,
      },
      req,
    });

    if (inspection.preflight.compatible) {
      this.enqueueRestore({
        jobId: job.id,
        backupId: backup.id,
        archivePath,
        requestedBy: input.actorUserId,
        serviceClient: input.serviceClient,
      });
    }

    return {
      job,
      preflight: inspection.preflight,
    };
  }

  async getRestoreJob(input: GetJobInput): Promise<{ job: RestoreJobRow }> {
    const { data, error } = await input.serviceClient
      .from("restore_jobs")
      .select("*")
      .eq("id", input.jobId)
      .maybeSingle();

    if (error) {
      throw new ApiError(500, "restore_job_read_failed", `Nie udało się odczytać restore joba: ${error.message}`);
    }

    if (!data) {
      throw new ApiError(404, "restore_job_not_found", "Nie znaleziono restore joba.");
    }

    return {
      job: mapRestoreJobRow(data as Record<string, unknown>),
    };
  }

  async listRestoreJobs(input: ListRestoreJobsInput): Promise<{ jobs: RestoreJobListItem[] }> {
    const limit = Math.min(Math.max(input.limit, 1), 50);
    const { data, error } = await input.serviceClient
      .from("restore_jobs")
      .select("*")
      .order("requested_at", { ascending: false })
      .limit(limit);

    if (error) {
      throw new ApiError(500, "restore_jobs_list_failed", `Nie udało się odczytać restore jobs: ${error.message}`);
    }

    const rows = (data ?? []).map((row) => mapRestoreJobRow(row as Record<string, unknown>));
    const backupIds = Array.from(new Set(rows.map((row) => row.backup_id).filter(Boolean)));
    const backupMeta = new Map<string, { label: string | null; backup_key: string | null }>();

    if (backupIds.length > 0) {
      const { data: backups, error: backupsError } = await input.serviceClient
        .from("backup_catalog")
        .select("id, label, backup_key")
        .in("id", backupIds);

      if (backupsError) {
        throw new ApiError(
          500,
          "restore_jobs_backup_meta_failed",
          `Nie udało się odczytać metadanych backupów: ${backupsError.message}`,
        );
      }

      for (const backup of backups ?? []) {
        const record = backup as Record<string, unknown>;
        backupMeta.set(String(record.id), {
          label: typeof record.label === "string" ? record.label : null,
          backup_key: typeof record.backup_key === "string" ? record.backup_key : null,
        });
      }
    }

    return {
      jobs: rows.map((job) => {
        const meta = backupMeta.get(job.backup_id);
        return {
          ...job,
          backup_label: meta?.label ?? null,
          backup_key: meta?.backup_key ?? null,
        };
      }),
    };
  }

  async uploadArchive(input: UploadArchiveInput): Promise<{ upload: UploadMetadata }> {
    await this.ensureRoots();

    const uploadId = randomUUID();
    const uploadRoot = resolve(getUploadsRoot(this.backupsRoot), uploadId);
    await ensureDir(uploadRoot);

    const fileName = input.fileName.trim() || `${uploadId}.tar.gz`;
    const safeFileName = fileName.replace(/[^A-Za-z0-9._-]/g, "_");
    const archivePath = resolve(uploadRoot, safeFileName);

    const encryptionKey = getBackupEncryptionKey();
    const rawArchivePath = resolve(uploadRoot, `${safeFileName}.source`);
    await writeFile(rawArchivePath, input.archiveBuffer);

    try {
      if (
        encryptionKey &&
        !input.archiveBuffer.subarray(0, BACKUP_ENCRYPTION_MAGIC.length).equals(BACKUP_ENCRYPTION_MAGIC)
      ) {
        await encryptArchiveFile(rawArchivePath, archivePath, encryptionKey);
      } else {
        await rename(rawArchivePath, archivePath);
      }
    } finally {
      await safeRm(rawArchivePath);
    }

    const inspection = await runBackupPreflight(archivePath, {
      appVersion: input.appVersion,
      currentSchemaVersion: input.currentSchemaVersion,
    });

    let backupId: string | null = null;

    if (inspection.manifest && inspection.preflight.required_files_present) {
      const archiveChecksum = await sha256File(archivePath);
      const archiveInfo = await stat(archivePath);

      const { data, error } = await input.serviceClient
        .from("backup_catalog")
        .insert({
          backup_key: inspection.manifest.backup_key || generateBackupKey(inspection.manifest.label),
          label: inspection.manifest.label,
          backup_type: "full",
          storage_path: archivePath,
          manifest_json: inspection.manifest,
          app_version: inspection.manifest.app_version,
          db_schema_version: inspection.manifest.db_schema_version,
          source_kind: "uploaded_archive",
          includes_roles: inspection.manifest.includes_roles,
          includes_schema: inspection.manifest.includes_schema,
          includes_data: inspection.manifest.includes_data,
          includes_storage: inspection.manifest.includes_storage,
          is_default_template: false,
          checksum_sha256: archiveChecksum,
          size_bytes: archiveInfo.size,
          created_by: input.actorUserId,
        })
        .select("id")
        .single();

      if (error) {
        throw new ApiError(
          500,
          "upload_catalog_insert_failed",
          `Nie udało się zapisać uploadu w backup_catalog: ${error.message}`,
        );
      }

      backupId = String((data as { id: string }).id);
    }

    const metadata: UploadMetadata = {
      upload_id: uploadId,
      file_name: safeFileName,
      archive_path: archivePath,
      created_at: nowIso(),
      uploaded_by: input.actorUserId,
      preflight: inspection.preflight,
      backup_id: backupId,
    };

    await writeFile(resolve(uploadRoot, "upload-metadata.json"), JSON.stringify(metadata, null, 2), "utf8");

    return { upload: metadata };
  }

  async requestRestoreFromUpload(
    input: RestoreUploadRequestInput,
    req?: IncomingMessage,
  ): Promise<{ job: RestoreJobRow; preflight: BackupPreflightResult }> {
    if (!input.confirmDestructive) {
      throw new ApiError(400, "destructive_confirm_required", "Restore wymaga confirm_destructive=true.");
    }

    if (!isUuid(input.uploadId)) {
      throw new ApiError(400, "invalid_upload_id", "Nieprawidłowy identyfikator uploadu backupu.");
    }

    const uploadRoot = resolve(getUploadsRoot(this.backupsRoot), input.uploadId);
    const metadataPath = resolve(uploadRoot, "upload-metadata.json");

    if (!(await pathExists(metadataPath))) {
      throw new ApiError(404, "upload_not_found", "Nie znaleziono uploadu backupu.");
    }

    const metadata = await readJsonFile<UploadMetadata>(metadataPath);

    if (!metadata.backup_id) {
      throw new ApiError(409, "upload_not_restorable", "Upload nie przeszedł preflight i nie może być przywrócony.");
    }

    const archivePath = resolveWithinRoot(this.backupsRoot, metadata.archive_path);

    const inspection = await runBackupPreflight(archivePath, {
      appVersion: input.appVersion,
      currentSchemaVersion: input.currentSchemaVersion,
    });

    const { data, error } = await input.serviceClient
      .from("restore_jobs")
      .insert({
        backup_id: metadata.backup_id,
        mode: "backend_worker",
        status: inspection.preflight.compatible ? "queued" : "failed",
        preflight_result_json: inspection.preflight,
        result_json: inspection.preflight.compatible
          ? { logs: ["Job dodany do kolejki restore (upload)."] }
          : {
              logs: ["Restore z uploadu zablokowany przez preflight."],
              error: inspection.preflight.errors.join(" | "),
            },
        requested_by: input.actorUserId,
      })
      .select("*")
      .single();

    if (error) {
      throw new ApiError(
        500,
        "restore_upload_job_insert_failed",
        `Nie udało się utworzyć joba restore z uploadu: ${error.message}`,
      );
    }

    const job = mapRestoreJobRow(data as Record<string, unknown>);

    await writeAuditLog({
      serviceClient: input.serviceClient,
      actorUserId: input.actorUserId,
      action: "backup.restore_requested",
      entityType: "restore_job",
      entityId: job.id,
      details: {
        upload_id: input.uploadId,
        backup_id: metadata.backup_id,
        preflight_compatible: inspection.preflight.compatible,
      },
      req,
    });

    if (inspection.preflight.compatible) {
      this.enqueueRestore({
        jobId: job.id,
        backupId: metadata.backup_id,
        archivePath,
        requestedBy: input.actorUserId,
        serviceClient: input.serviceClient,
      });
    }

    return {
      job,
      preflight: inspection.preflight,
    };
  }

  private enqueueRestore(input: RestoreExecutionInput): void {
    if (this.runningJobs.has(input.jobId)) {
      return;
    }

    const execution = this.executeRestore(input)
      .catch((error) => {
        console.error("backup cleanup failed (non-fatal):", error);
      })
      .finally(() => {
        this.runningJobs.delete(input.jobId);
      });

    this.runningJobs.set(input.jobId, execution);
  }

  private async updateRestoreJob(
    serviceClient: SupabaseClient,
    jobId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const { error } = await serviceClient.from("restore_jobs").update(payload).eq("id", jobId);
    if (error) {
      throw new ApiError(
        500,
        "restore_job_update_failed",
        `Nie udało się zaktualizować restore joba: ${error.message}`,
      );
    }
  }

  private async executeRestore(input: RestoreExecutionInput): Promise<void> {
    const logs: string[] = [];
    const dsn = getBackupDsn();
    const workDir = await mkdtemp(join(tmpdir(), "backup-restore-"));

    try {
      await this.updateRestoreJob(input.serviceClient, input.jobId, {
        status: "running",
        started_at: nowIso(),
        result_json: { logs: ["Rozpoczęto restore."] },
      });

      const extractDir = resolve(workDir, "restore-payload");
      await ensureDir(extractDir);

      const extractionArchivePath = await prepareArchiveForExtraction(input.archivePath, workDir);

      await runCommand({
        command: "tar",
        args: ["-xzf", extractionArchivePath, "-C", extractDir],
      });
      logs.push("Wypakowano archiwum backupu.");
      logs.push("Pominięto restore ról PostgreSQL dla profilu live restore runtime.");

      for (const fileName of ["schema.sql", "data.sql"]) {
        await runCommand({
          command: "psql",
          args: ["--dbname", dsn, "-v", "ON_ERROR_STOP=1", "-f", resolve(extractDir, fileName)],
        });
        logs.push(`Przywrócono ${fileName}.`);
      }

      await this.restoreStorage(input.serviceClient, extractDir, logs);

      await this.updateRestoreJob(input.serviceClient, input.jobId, {
        status: "succeeded",
        finished_at: nowIso(),
        result_json: { logs },
      });

      await writeAuditLog({
        serviceClient: input.serviceClient,
        actorUserId: input.requestedBy,
        action: "backup.restore_finished",
        entityType: "restore_job",
        entityId: input.jobId,
        details: { backup_id: input.backupId, status: "succeeded" },
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Nieznany błąd restore.";
      logs.push(`Błąd restore: ${message}`);

      try {
        await this.updateRestoreJob(input.serviceClient, input.jobId, {
          status: "failed",
          finished_at: nowIso(),
          result_json: { logs, error: message },
        });
      } catch (error) {
        console.error("restore job status update failed:", error);
      }

      try {
        await writeAuditLog({
          serviceClient: input.serviceClient,
          actorUserId: input.requestedBy,
          action: "backup.restore_failed",
          entityType: "restore_job",
          entityId: input.jobId,
          details: { backup_id: input.backupId, status: "failed", error: message },
        });
      } catch (error) {
        console.error("restore audit log failed (non-fatal):", error);
      }
    } finally {
      await safeRm(workDir);
    }
  }

  private async restoreStorage(serviceClient: SupabaseClient, extractDir: string, logs: string[]): Promise<void> {
    const storageManifestPath = resolve(extractDir, STORAGE_MANIFEST_FILE);
    const storageArchivePath = resolve(extractDir, STORAGE_ARCHIVE_FILE);

    if (!(await pathExists(storageManifestPath)) || !(await pathExists(storageArchivePath))) {
      logs.push("Pominięto restore storage: brak storage-manifest.json lub storage.tar.gz.");
      return;
    }

    const manifest = await readJsonFile<StorageManifest>(storageManifestPath);
    const restoreRoot = resolve(extractDir, "storage-restore-files");
    await ensureDir(restoreRoot);

    await runCommand({
      command: "tar",
      args: ["-xzf", storageArchivePath, "-C", restoreRoot],
    });

    const { data: existingBuckets, error: bucketsError } = await serviceClient.storage.listBuckets();
    if (bucketsError) {
      throw new ApiError(
        500,
        "restore_storage_buckets_failed",
        `Nie udało się pobrać bucketów: ${bucketsError.message}`,
      );
    }

    const currentBuckets: StorageBucketSnapshot[] = [];
    for (const bucket of existingBuckets ?? []) {
      const bucketName = bucket.id || bucket.name;
      if (!bucketName || bucketName === "backups") {
        continue;
      }

      const objects = await listBucketObjects(serviceClient, bucketName);
      currentBuckets.push({
        bucket: bucketName,
        public: bucket.public === true,
        objects: objects.map((objectInfo) => ({ path: objectInfo.path })),
      });
    }

    const plan = buildStorageRestorePlan(manifest, currentBuckets);

    for (const bucketToCreate of plan.bucketsToCreate) {
      const { error: createError } = await serviceClient.storage.createBucket(bucketToCreate.bucket, {
        public: bucketToCreate.public,
      });
      if (createError && !createError.message.toLowerCase().includes("already exists")) {
        throw new ApiError(
          500,
          "restore_storage_bucket_create_failed",
          `Nie udało się utworzyć bucketu ${bucketToCreate.bucket}: ${createError.message}`,
        );
      }
      logs.push(`Przygotowano bucket ${bucketToCreate.bucket}.`);
    }

    for (const mismatch of plan.bucketsWithVisibilityMismatch) {
      logs.push(
        `Bucket ${mismatch.bucket} ma inną widoczność niż backup (current=${mismatch.currentPublic}, backup=${mismatch.targetPublic}).`,
      );
    }

    let removedObjects = 0;
    for (const staleEntry of plan.staleObjects) {
      for (const batch of chunkPaths(staleEntry.paths)) {
        const { error: removeError } = await serviceClient.storage.from(staleEntry.bucket).remove(batch);
        if (removeError) {
          throw new ApiError(
            500,
            "restore_storage_remove_failed",
            `Nie udało się usunąć nadmiarowych obiektów z bucketu ${staleEntry.bucket}: ${removeError.message}`,
          );
        }
        removedObjects += batch.length;
      }
    }

    if (removedObjects > 0) {
      logs.push(`Usunięto ${removedObjects} nadmiarowych obiektów storage spoza backupu.`);
    }

    for (const bucketData of manifest.buckets) {
      for (const objectInfo of bucketData.objects) {
        const sourcePath = resolve(restoreRoot, bucketData.bucket, objectInfo.path);
        if (!(await pathExists(sourcePath))) {
          continue;
        }

        const content = await readFile(sourcePath);
        const { error: uploadError } = await serviceClient.storage
          .from(bucketData.bucket)
          .upload(objectInfo.path, content, {
            upsert: true,
            contentType: objectInfo.mime_type ?? undefined,
          });

        if (uploadError) {
          throw new ApiError(
            500,
            "restore_storage_upload_failed",
            `Nie udało się przywrócić obiektu ${bucketData.bucket}/${objectInfo.path}: ${uploadError.message}`,
          );
        }
      }
    }

    logs.push(`Przywrócono storage (${manifest.total_objects} obiektów).`);
  }

  async resolveRuntimeConnectionForBootstrap(input: {
    connection: BootstrapConnectionInput;
    schemaVersion: string | null;
  }): Promise<void> {
    const store = new RuntimeConfigStore();

    await store.save({
      initialized_at: nowIso(),
      initialization_mode: "attach_existing",
      supabase_url: input.connection.supabase_url,
      anon_key: input.connection.anon_key,
      service_role_key: input.connection.service_role_key,
      schema_version: input.schemaVersion,
    });
  }
}

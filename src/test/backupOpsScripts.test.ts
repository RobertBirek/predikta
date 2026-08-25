import { createHash, createHmac } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chownSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const backupHealthLibrary = join(process.cwd(), "deploy/scripts/lib/backup-health.sh");
const backupCronScript = join(process.cwd(), "deploy/scripts/backup-cron.sh");
const restoreDrillGuardsLibrary = join(process.cwd(), "deploy/scripts/lib/restore-drill-guards.sh");
const restoreDrillCronScript = join(process.cwd(), "deploy/scripts/restore-drill-cron.sh");
const restoreDrillFetcherScript = join(process.cwd(), "deploy/scripts/restore-drill-fetcher.sh");
const restoreDrillRunnerScript = join(process.cwd(), "deploy/scripts/restore-drill-runner.sh");
const restoreDrillVerifierScript = join(process.cwd(), "deploy/scripts/lib/restore-drill-verify.sql");
const revokeAuditInsertMigration = join(
  process.cwd(),
  "supabase/migrations/20260824220000_revoke_direct_audit_log_insert.sql",
);
const restoreDrillAuditStateMigration = join(
  process.cwd(),
  "supabase/migrations/20260824221000_restore_drill_audit_state.sql",
);
const restoreDrillAuditRequiredArgsMigration = join(
  process.cwd(),
  "supabase/migrations/20260824222000_restore_drill_audit_required_args.sql",
);
const restoreDrillAuditIdempotencyMigration = join(
  process.cwd(),
  "supabase/migrations/20260824223000_restore_drill_audit_idempotency.sql",
);
const serializeGlobalSafetyGuardsMigration = join(
  process.cwd(),
  "supabase/migrations/20260824224000_serialize_global_safety_guards.sql",
);
const runRestoreDrillScript = join(process.cwd(), "deploy/scripts/run-restore-drill.sh");
const inspectRestoreSchemaFailureScript = join(process.cwd(), "deploy/scripts/inspect-restore-schema-failure.sh");
const stackHealthScript = join(process.cwd(), "deploy/scripts/check-stack-health.sh");
const generateSecretsScript = join(process.cwd(), "deploy/scripts/generate-secrets.sh");
const composeFile = join(process.cwd(), "deploy/compose.yaml");
const restoreDrillComposeOverrideFile = join(process.cwd(), "deploy/compose.restore-drill.yaml");
const envExampleFile = join(process.cwd(), "deploy/.env.example");
const envTemplateFile = join(process.cwd(), "deploy/.env.template");
const deployReadmeFile = join(process.cwd(), "deploy/README.md");
const projectMigrationsDirectory = join(process.cwd(), "supabase/migrations");
const isolatedPostgresRestoreDesign = join(
  process.cwd(),
  "docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md",
);

function readBackupNightlyEnvironmentFromCompose(once: string, restoreProfile = "runtime_live_v1") {
  const directory = mkdtempSync(join(tmpdir(), "predikta-compose-config-"));
  const envFile = join(directory, ".env");

  try {
    writeFileSync(
      envFile,
      [
        "ANON_KEY=test-anon-key",
        "JWT_SECRET=test-jwt-secret",
        "POSTGRES_PASSWORD=test-postgres-password",
        "POSTGRES_PASSWORD_URI=test-postgres-password",
        "SERVICE_ROLE_KEY=test-service-role-key",
        "BOOTSTRAP_CONFIG_ENCRYPTION_KEY=test-bootstrap-encryption-key",
        "PG_META_CRYPTO_KEY=test-pg-meta-crypto-key",
        "SECRET_KEY_BASE=test-secret-key-base",
        "REALTIME_ENC_KEY=test-realtime-encryption-key",
        "DASHBOARD_PASSWORD=test-dashboard-password",
        "LOGFLARE_PUBLIC_ACCESS_TOKEN=test-logflare-public-token",
        "LOGFLARE_PRIVATE_ACCESS_TOKEN=test-logflare-private-token",
        "APP_BASE_URL=http://app.test",
        "VITE_SUPABASE_URL=http://supabase.test",
        "VITE_SUPABASE_PUBLISHABLE_KEY=test-publishable-key",
        "VITE_SUPABASE_PROJECT_ID=test-project",
        `BACKUP_RESTORE_PROFILE=${restoreProfile}`,
      ].join("\n"),
      "utf8",
    );

    const result = spawnSync(
      "docker",
      ["compose", "--env-file", envFile, "-f", composeFile, "config", "--format", "json"],
      {
        encoding: "utf8",
        env: { ...process.env, BACKUP_CRON_ONCE: once },
      },
    );

    expect(result.status).toBe(0);
    return JSON.parse(result.stdout).services["backup-nightly"].environment as Record<string, string>;
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

function runBackupHealthScript(source: string) {
  return execFileSync("bash", ["-ceu", source], { encoding: "utf8" });
}

function createBackupCronStubs(directory: string): { binDirectory: string; curlLog: string } {
  const binDirectory = join(directory, "bin");
  const curlLog = join(directory, "curl.log");
  mkdirSync(binDirectory, { recursive: true });
  writeFileSync(
    join(binDirectory, "curl"),
    '#!/usr/bin/env bash\nprintf "%s\\n" "$@" >> "$CURL_LOG"\nif [[ "$*" == *"/api/backups/create"* ]]; then printf "{}"; else printf \'{"backups":[]}\'; fi\n',
    { encoding: "utf8", mode: 0o755 },
  );
  writeFileSync(
    join(binDirectory, "psql"),
    '#!/usr/bin/env bash\nprintf "%s" "00000000-0000-4000-8000-000000000001"\n',
    { encoding: "utf8", mode: 0o755 },
  );

  return { binDirectory, curlLog };
}

function createTarEntry(name: string, type: "0" | "5", contents = Buffer.alloc(0)): Buffer[] {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, 8, "ascii");
  header.write("0000000\0", 108, 8, "ascii");
  header.write("0000000\0", 116, 8, "ascii");
  header.write(`${contents.length.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  header.write("00000000000\0", 136, 12, "ascii");
  header.fill(" ", 148, 156);
  header.write(type, 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  const checksum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii");

  const padding = Buffer.alloc((512 - (contents.length % 512)) % 512);
  return [header, contents, padding];
}

function createRestoreFixture(
  directory: string,
  signingKey = "test-signing-key",
  recordCounts?: Partial<Record<"draw_results" | "draw_result_tiers" | "profiles" | "draw_games", number>>,
) {
  for (const file of ["roles.sql", "schema.sql", "data.sql"]) {
    writeFileSync(join(directory, file), `-- ${file}\n`, "utf8");
  }
  writeFileSync(
    join(directory, "manifest.json"),
    JSON.stringify({
      backup_format_version: "1.0.0",
      created_at: new Date().toISOString(),
      live_restore_safe: true,
      restore_profile: "runtime_live_v1",
      includes_roles: false,
      includes_schema: true,
      includes_data: true,
      includes_storage: true,
      excluded_tables: [
        "public.app_releases",
        "public.audit_logs",
        "public.backup_catalog",
        "public.connection_profiles_meta",
        "public.migration_jobs",
        "public.restore_jobs",
      ],
      storage_bucket_scope: "all_except_backups",
      required_files: [
        "manifest.json",
        "roles.sql",
        "schema.sql",
        "data.sql",
        "checksums.json",
        "storage.tar.gz",
        "storage-manifest.json",
        "migration-history/index.json",
      ],
      checksums: {
        file: "checksums.json",
        algorithm: "sha256",
      },
      migration_history: {
        count: 0,
        index_file: "migration-history/index.json",
      },
      storage: {
        archive_file: "storage.tar.gz",
        manifest_file: "storage-manifest.json",
      },
      record_counts: {
        draw_results: 0,
        draw_result_tiers: 0,
        profiles: 0,
        draw_games: 0,
        ...recordCounts,
      },
    }),
    "utf8",
  );
  mkdirSync(join(directory, "migration-history"), { recursive: true });
  writeFileSync(
    join(directory, "migration-history", "index.json"),
    JSON.stringify({ created_at: new Date().toISOString(), migrations: [] }),
    "utf8",
  );
  const files = ["manifest.json", "roles.sql", "schema.sql", "data.sql", "migration-history/index.json"].map(
    (path) => ({
      path,
      sha256: createHash("sha256")
        .update(readFileSync(join(directory, path)))
        .digest("hex"),
    }),
  );
  const checksums = JSON.stringify({ algorithm: "sha256", files });
  writeFileSync(join(directory, "checksums.json"), checksums, "utf8");
  writeFileSync(
    join(directory, "signature.json"),
    JSON.stringify({
      algorithm: "hmac-sha256",
      signed_file: "checksums.json",
      hmac_sha256: createHmac("sha256", signingKey).update(checksums).digest("hex"),
    }),
    "utf8",
  );
}

function createProjectMigrationHistory(directory: string, signingKey = "test-signing-key") {
  const migrationDirectory = join(directory, "migration-history");
  const migrations = readdirSync(projectMigrationsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort();
  for (const migration of migrations) {
    copyFileSync(join(projectMigrationsDirectory, migration), join(migrationDirectory, migration));
  }
  const migrationIndex = {
    created_at: new Date().toISOString(),
    migrations: migrations.map((file) => ({
      file,
      checksum_sha256: createHash("sha256")
        .update(readFileSync(join(migrationDirectory, file)))
        .digest("hex"),
    })),
  };
  writeFileSync(join(migrationDirectory, "index.json"), JSON.stringify(migrationIndex), "utf8");

  const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
  manifest.migration_history = { count: migrations.length, index_file: "migration-history/index.json" };
  writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest), "utf8");

  const files = ["manifest.json", "roles.sql", "schema.sql", "data.sql", "migration-history/index.json"].map(
    (path) => ({
      path,
      sha256: createHash("sha256")
        .update(readFileSync(join(directory, path)))
        .digest("hex"),
    }),
  );
  const checksums = JSON.stringify({ algorithm: "sha256", files });
  writeFileSync(join(directory, "checksums.json"), checksums, "utf8");
  writeFileSync(
    join(directory, "signature.json"),
    JSON.stringify({
      algorithm: "hmac-sha256",
      signed_file: "checksums.json",
      hmac_sha256: createHmac("sha256", signingKey).update(checksums).digest("hex"),
    }),
    "utf8",
  );

  return migrations;
}

function createScratchFullRestoreFixture(directory: string, signingKey = "test-signing-key") {
  createRestoreFixture(directory, signingKey);
  const migrations = createProjectMigrationHistory(directory, signingKey);
  writeFileSync(join(directory, "database.dump"), "custom pg dump", "utf8");
  writeFileSync(join(directory, "storage.tar.gz"), "storage", "utf8");
  writeFileSync(join(directory, "storage-manifest.json"), "{}", "utf8");

  const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
  Object.assign(manifest, {
    live_restore_safe: false,
    restore_profile: "scratch_full_v1",
    includes_schema: false,
    includes_data: false,
    database_dump: {
      file: "database.dump",
      format: "custom",
      preserves_acl: true,
      restores_owner: false,
    },
    excluded_table_data: [
      "public.app_releases",
      "public.audit_logs",
      "public.backup_catalog",
      "public.connection_profiles_meta",
      "public.migration_jobs",
      "public.restore_jobs",
    ],
    record_counts: {
      ...manifest.record_counts,
      notifications: 0,
      user_draw_journal: 0,
    },
    migration_history: {
      ...manifest.migration_history,
      latest_version: migrations.at(-1)!.replace(/\.sql$/, ""),
    },
    required_files: [
      "manifest.json",
      "roles.sql",
      "database.dump",
      "checksums.json",
      "storage.tar.gz",
      "storage-manifest.json",
      "migration-history/index.json",
    ],
  });
  writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest), "utf8");

  const files = [
    "manifest.json",
    "roles.sql",
    "database.dump",
    "storage.tar.gz",
    "storage-manifest.json",
    "migration-history/index.json",
  ].map((path) => ({
    path,
    sha256: createHash("sha256")
      .update(readFileSync(join(directory, path)))
      .digest("hex"),
  }));
  const checksums = JSON.stringify({ algorithm: "sha256", files });
  writeFileSync(join(directory, "checksums.json"), checksums, "utf8");
  writeFileSync(
    join(directory, "signature.json"),
    JSON.stringify({
      algorithm: "hmac-sha256",
      signed_file: "checksums.json",
      hmac_sha256: createHmac("sha256", signingKey).update(checksums).digest("hex"),
    }),
    "utf8",
  );
}

describe("backup health script helpers", () => {
  it("odrzuca nieznany profil przed wywolaniem curl", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-cron-invalid-profile-"));
    const { binDirectory, curlLog } = createBackupCronStubs(directory);

    try {
      const result = spawnSync("bash", [backupCronScript], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          CURL_LOG: curlLog,
          BACKUP_CRON_ONCE: "true",
          BACKUP_RESTORE_PROFILE: "unsupported_v1",
          JWT_SECRET: "test-jwt-secret",
          ANON_KEY: "test-anon-key",
          POSTGRES_PASSWORD_URI: "test-postgres-password",
        },
      });

      expect(result.status).not.toBe(0);
      expect(existsSync(curlLog)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("serializuje poprawny payload JSON dla dozwolonego profilu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-cron-valid-profile-"));
    const { binDirectory, curlLog } = createBackupCronStubs(directory);

    try {
      const result = spawnSync("bash", [backupCronScript], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          CURL_LOG: curlLog,
          BACKUP_CRON_ONCE: "true",
          BACKUP_RESTORE_PROFILE: "scratch_full_v1",
          JWT_SECRET: "test-jwt-secret",
          ANON_KEY: "test-anon-key",
          POSTGRES_PASSWORD_URI: "test-postgres-password",
        },
      });

      const args = readFileSync(curlLog, "utf8").trim().split("\n");
      const payload = JSON.parse(args[args.indexOf("-d") + 1]);

      expect(result.status).toBe(0);
      expect(payload).toEqual({
        label: "automatyczny backup nocny",
        source_kind: "scheduled",
        restore_profile: "scratch_full_v1",
      });
      expect(readFileSync(backupCronScript, "utf8")).toContain("JSON.stringify");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przekazuje jednorazowy override powłoki do procesu backup-nightly", () => {
    const environment = readBackupNightlyEnvironmentFromCompose("true");

    expect(environment.BACKUP_CRON_ONCE).toBe("true");
  });

  it("przekazuje profil backupu z deploy/.env do crona backup-nightly", () => {
    const environment = readBackupNightlyEnvironmentFromCompose("false", "scratch_full_v1");

    expect(environment.BACKUP_RESTORE_PROFILE).toBe("scratch_full_v1");
  });

  it("uzupełnia brakujący klucz anon i token raportu bez rotacji JWT ani ujawniania sekretów", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-generate-secrets-"));
    const deployDirectory = join(directory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const envFile = join(deployDirectory, ".env");
    const jwtSecret = "existing-test-jwt-secret";

    try {
      mkdirSync(scriptsDirectory, { recursive: true });
      copyFileSync(generateSecretsScript, join(scriptsDirectory, "generate-secrets.sh"));
      writeFileSync(envFile, `DATA_ROOT=./runtime\nJWT_SECRET=${jwtSecret}\nANON_KEY=\n`, "utf8");

      const output = execFileSync("bash", [join(scriptsDirectory, "generate-secrets.sh")], { encoding: "utf8" });
      const values = Object.fromEntries(
        readFileSync(envFile, "utf8")
          .trim()
          .split("\n")
          .map((line) => line.split("=", 2)),
      );

      expect(values.JWT_SECRET).toBe(jwtSecret);
      expect(values.ANON_KEY).toMatch(/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/);
      expect(values.RESTORE_DRILL_REPORT_TOKEN).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
      expect(output).not.toContain(jwtSecret);
      expect(output).not.toContain(values.ANON_KEY);
      expect(output).not.toContain(values.RESTORE_DRILL_REPORT_TOKEN);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przywraca custom dump wyłącznie do oznaczonego scratch postgres", () => {
    expect(existsSync(restoreDrillRunnerScript)).toBe(true);
    if (!existsSync(restoreDrillRunnerScript)) return;

    const runner = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(runner).toContain('RESTORE_DRILL_DATABASE="postgres"');
    expect(runner).toContain('RESTORE_DRILL_HOST="restore-drill-db"');
    expect(runner).toContain("SHOW predikta.restore_drill_run_id");
    expect(runner).toContain("current_database()");
    expect(runner).toContain("pg_restore");
    expect(runner).toContain("--clean");
    expect(runner).toContain("--if-exists");
    expect(runner).toContain("--exit-on-error");
    expect(runner).toContain("--no-owner");
    expect(runner).toContain("/payload/database.dump");
    expect(runner).toContain("createReadStream");
    expect(runner).toContain("pipeline(");
    expect(runner).not.toContain("DROP DATABASE");
    expect(runner).not.toContain("CREATE DATABASE");
    expect(runner).not.toContain("roles.sql");
    expect(runner).not.toContain("S3_BACKUP_");
    expect(runner).not.toContain("BACKUP_ENCRYPTION_KEY");
    expect(runner).not.toContain("RESTORE_DRILL_REPORT_TOKEN");
  });

  it("wymaga jawnego --confirm-scratch przed inspekcją schematu", () => {
    const secret = "inspect-confirmation-secret";
    const result = spawnSync("bash", [inspectRestoreSchemaFailureScript], {
      encoding: "utf8",
      env: { ...process.env, S3_BACKUP_SECRET_KEY: secret },
    });

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("usage: inspect-restore-schema-failure.sh --confirm-scratch\n");
    expect(result.stderr).not.toContain(secret);
  });

  it("dopuszcza wyłącznie literalną bazę scratch w inspektorze schematu", () => {
    const result = runBackupHealthScript(`source ${JSON.stringify(inspectRestoreSchemaFailureScript)}
for database in predikta_restore_drill postgres ''; do
  if inspect_schema_assert_scratch "$database" >/dev/null 2>&1; then echo accepted; else echo rejected; fi
done`);

    expect(result).toBe("accepted\nrejected\nrejected\n");
  });

  it("odmawia inspektorowi hosta db i uruchomienia poza izolowanym kontenerem", () => {
    const source = readFileSync(inspectRestoreSchemaFailureScript, "utf8");
    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `source ${JSON.stringify(inspectRestoreSchemaFailureScript)}
for configuration in 'db:true' 'restore-drill-db:false'; do
  IFS=: read -r POSTGRES_HOST RESTORE_DRILL_ISOLATED_CONTAINER <<< "$configuration"
  if inspect_schema_assert_isolated >/dev/null 2>&1; then echo accepted; else echo rejected; fi
done`,
      ],
      { encoding: "utf8" },
    );

    expect(source).toContain('INSPECT_SCHEMA_RESTORE_DRILL_HOST="restore-drill-db"');
    expect(source).toContain('if [ "$DATABASE_CREATED" = true ]; then');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("rejected\nrejected\n");
    expect(result.stderr).toBe("");
  });

  it("rozpakowuje pełne archiwum inspektora z członkami ./ po potwierdzeniu scratch", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-schema-inspector-archive-"));
    const fixtureDirectory = join(directory, "fixture");
    const restoreDirectory = join(directory, "restore");
    const archive = join(directory, "backup.tar.gz");

    try {
      mkdirSync(fixtureDirectory);
      mkdirSync(restoreDirectory);
      for (const file of ["manifest.json", "signature.json", "checksums.json", "roles.sql", "schema.sql", "data.sql"]) {
        writeFileSync(join(fixtureDirectory, file), file, "utf8");
      }
      execFileSync("tar", ["-czf", archive, "-C", fixtureDirectory, "."]);

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(inspectRestoreSchemaFailureScript)}
inspect_schema_extract_archive ${JSON.stringify(archive)} ${JSON.stringify(restoreDirectory)}
test -f ${JSON.stringify(join(restoreDirectory, "schema.sql"))}`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
      expect(readFileSync(inspectRestoreSchemaFailureScript, "utf8")).toContain(
        'inspect_schema_psql_scratch -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$restore_dir/schema.sql"',
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("waliduje archiwum i manifest inspektora przed ekstrakcją oraz psql", () => {
    const source = readFileSync(inspectRestoreSchemaFailureScript, "utf8");

    expect(source).toContain(
      'restore_drill_validate_archive "$decrypted_archive" "$max_decompressed_bytes" "$max_archive_files"',
    );
    expect(source).toContain('restore_drill_validate_manifest "$restore_dir" "$max_backup_age_seconds"');
    expect(source).toContain(
      'tar --extract --gzip --file "$1" --directory "$2" --no-same-owner --no-same-permissions --numeric-owner',
    );
    expect(source).toContain("RESTORE_DRILL_MAX_DECOMPRESSED_BYTES");
    expect(source).toContain("RESTORE_DRILL_MAX_ARCHIVE_FILES");
    expect(source).toContain("RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS");
    expect(source.lastIndexOf("restore_drill_validate_archive")).toBeLessThan(
      source.lastIndexOf("inspect_schema_extract_archive"),
    );
    expect(source.lastIndexOf("restore_drill_validate_manifest")).toBeLessThan(
      source.lastIndexOf("inspect_schema_psql_admin -c 'DROP DATABASE"),
    );
  });

  it("redaguje stderr i źródło SQL, emitując tylko pierwszy błąd schematu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-schema-inspector-"));
    const schemaFile = join(directory, "schema.sql");
    const stderrFile = join(directory, "psql.stderr");
    const secret = "top-secret-schema-value";
    const url = "https://private.example.test/restore?token=top-secret-schema-value";
    const sourceLine = `ALTER TABLE private.restore_secrets SET (note = '${secret}', endpoint = '${url}');`;

    try {
      writeFileSync(
        schemaFile,
        `${Array.from({ length: 16 }, (_, index) => `-- padding ${index + 1}`).join("\n")}\n${sourceLine}\n`,
        "utf8",
      );
      writeFileSync(
        stderrFile,
        `psql:${schemaFile}:17: ERROR:  3F000: schema missing while connecting to ${url} with ${secret}\n`,
        "utf8",
      );
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(inspectRestoreSchemaFailureScript)}
inspect_schema_diagnostic 3 ${JSON.stringify(stderrFile)} ${JSON.stringify(schemaFile)}`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toBe("psql_exit=3 sqlstate=3F000 line=17 statement_kind=ALTER\n");
      expect(result.stdout).not.toContain(secret);
      expect(result.stdout).not.toContain(url);
      expect(result.stdout).not.toContain(sourceLine);
      expect(result.stderr).toBe("");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("waliduje podpis, sumy i wymagane SQL restore drillu na fixture", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-"));

    try {
      createRestoreFixture(directory);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_require_backup_files ${JSON.stringify(directory)}
restore_drill_validate_signature ${JSON.stringify(directory)} test-signing-key
restore_drill_validate_restore_payload ${JSON.stringify(directory)}`);

      rmSync(join(directory, "data.sql"));
      const missingSql = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_require_backup_files ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(missingSql.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("dopuszcza wyłącznie podpisany manifest scratch_full_v1 i publikuje niejawny marker payloadu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-fetcher-"));
    const payloadDirectory = join(directory, "payload");
    const runId = "0123456789abcdef0123456789abcdef";

    try {
      mkdirSync(payloadDirectory, { mode: 0o700 });
      createScratchFullRestoreFixture(directory);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_scratch_full_payload ${JSON.stringify(directory)}
restore_drill_validate_scratch_full_manifest ${JSON.stringify(directory)} 60
install -m 0400 ${JSON.stringify(join(directory, "database.dump"))} ${JSON.stringify(join(payloadDirectory, "database.dump"))}
restore_drill_write_verification_expectations ${JSON.stringify(directory)} ${JSON.stringify(payloadDirectory)}
      restore_drill_write_payload_marker ${JSON.stringify(payloadDirectory)} ${runId} ${JSON.stringify(join(payloadDirectory, "database.dump"))} scratch-full_example.tar.gz`);

      expect(JSON.parse(readFileSync(join(payloadDirectory, "integrity.json"), "utf8"))).toEqual({
        run_id: runId,
        profile: "scratch_full_v1",
        dump_file: "database.dump",
        dump_sha256: createHash("sha256").update("custom pg dump").digest("hex"),
        archive_key_hash: createHash("sha256").update("scratch-full_example.tar.gz").digest("hex"),
      });
      expect(statSync(join(payloadDirectory, "database.dump")).mode & 0o777).toBe(0o400);
      expect(statSync(join(payloadDirectory, "integrity.json")).mode & 0o777).toBe(0o400);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przenosi wyłącznie znormalizowane podpisane oczekiwania scratch do payloadu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-expectations-"));
    const payloadDirectory = join(directory, "payload");

    try {
      mkdirSync(payloadDirectory, { mode: 0o700 });
      createScratchFullRestoreFixture(directory);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_signature ${JSON.stringify(directory)} test-signing-key
restore_drill_validate_scratch_full_payload ${JSON.stringify(directory)}
restore_drill_validate_scratch_full_manifest ${JSON.stringify(directory)} 60
restore_drill_validate_migration_history ${JSON.stringify(directory)} 4096
restore_drill_write_verification_expectations ${JSON.stringify(directory)} ${JSON.stringify(payloadDirectory)}`);

      const projectMigrations = readdirSync(projectMigrationsDirectory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
        .map((entry) => entry.name)
        .sort();
      expect(JSON.parse(readFileSync(join(payloadDirectory, "verification-expectations.json"), "utf8"))).toEqual({
        record_counts: {
          draw_results: 0,
          draw_result_tiers: 0,
          profiles: 0,
          draw_games: 0,
          notifications: 0,
          user_draw_journal: 0,
        },
        migration_history: {
          count: projectMigrations.length,
          latest_version: projectMigrations.at(-1)!.replace(/\.sql$/, ""),
          versions_sha256: createHash("sha256")
            .update(projectMigrations.map((file) => file.replace(/\.sql$/, "")).join("\n"))
            .digest("hex"),
        },
      });
      expect(statSync(join(payloadDirectory, "verification-expectations.json")).mode & 0o777).toBe(0o400);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("strumieniuje hashe plików payloadu zamiast buforować je w pamięci", () => {
    const guards = readFileSync(restoreDrillGuardsLibrary, "utf8");
    const checksumGuard = guards.slice(
      guards.indexOf("restore_drill_validate_checksums()"),
      guards.indexOf("restore_drill_validate_restore_payload()"),
    );
    const migrationGuard = guards.slice(
      guards.indexOf("restore_drill_validate_migration_history()"),
      guards.indexOf("restore_drill_record_counts()"),
    );
    const markerGuard = guards.slice(
      guards.indexOf("restore_drill_write_payload_marker()"),
      guards.indexOf("restore_drill_validate_manifest()"),
    );

    for (const guard of [checksumGuard, migrationGuard, markerGuard]) {
      expect(guard).toContain("createReadStream");
      expect(guard).toContain("pipeline(");
    }
    expect(checksumGuard).not.toContain("readFileSync(path)");
    expect(migrationGuard).not.toContain("readFileSync(path)");
    expect(markerGuard).not.toContain("readFileSync(dumpPath)");
  });

  it("wymaga pełnej zgodności nazw i hashy historii migracji z repozytorium", () => {
    const guards = readFileSync(restoreDrillGuardsLibrary, "utf8");
    const migrationGuard = guards.slice(
      guards.indexOf("restore_drill_validate_migration_history()"),
      guards.indexOf("restore_drill_record_counts()"),
    );

    expect(migrationGuard).toContain('resolve(process.cwd(), "supabase", "migrations")');
    expect(migrationGuard).toContain("projectFiles");
    expect(migrationGuard).toContain("archiveFiles");
    expect(migrationGuard).toContain("projectFiles.length !== archiveFiles.length");
    expect(migrationGuard).toContain(
      'timingSafeEqual(Buffer.from(projectChecksum, "hex"), Buffer.from(archiveChecksum, "hex"))',
    );
  });

  it("weryfikuje ACL, RLS i triggery restore drillu zachowaniowo w rollbacku", () => {
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");

    expect(verifier).not.toMatch(/has_table_privilege\([^\n]+['"](?:SELECT|INSERT|UPDATE|DELETE),/);
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(verifier).toContain(`'${privilege}'`);
    }
    expect(verifier).toContain("p.polcmd IN ('a', '*')");
    expect(verifier).toContain("0 = ANY(p.polroles)");
    expect(verifier).toContain("(SELECT oid FROM pg_roles WHERE rolname = 'authenticated') = ANY(p.polroles)");
    expect(verifier).toContain("t.tgenabled IN ('O', 'A')");
    expect(verifier).toContain("t.tgfoid = 'public.prevent_last_super_admin_loss()'::regprocedure");
    expect(verifier).toContain("t.tgfoid = 'public.prevent_last_auth_provider_disabled()'::regprocedure");
    expect(verifier).toContain("BEGIN;");
    expect(verifier).toContain("SET LOCAL ROLE authenticated");
    expect((verifier.match(/SET LOCAL ROLE authenticated/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(verifier).toContain("RESET ROLE;");
    expect(verifier).toContain("request.jwt.claim.sub");
    expect(verifier).toContain("restore_drill_rls_cross_user_allowed");
    expect(verifier).toContain("restore-drill-regular-cross-user");
    expect(verifier).toContain("restore-drill-admin-cross-user");
    expect(verifier).toContain("restore_drill_admin_notification_insert_denied");
    expect(verifier).toContain("(fixture_user_a, 'admin')");
    expect(verifier.indexOf("restore-drill-regular-cross-user")).toBeLessThan(verifier.indexOf("RESET ROLE;"));
    expect(verifier.indexOf("RESET ROLE;")).toBeLessThan(verifier.indexOf("restore-drill-admin-cross-user"));
    expect(verifier).toContain("restore_drill_last_super_admin_not_protected");
    expect(verifier).toContain("restore_drill_last_auth_provider_not_protected");
    expect(verifier).toContain("UPDATE public.auth_providers SET is_enabled = false WHERE id = fixture_provider_a");
    expect(verifier).toContain("DELETE FROM public.auth_providers WHERE id = fixture_provider_a");
    expect(verifier).toContain("DELETE FROM public.user_roles WHERE id = fixture_super_admin_b");
    expect(verifier).toContain("UPDATE public.user_roles SET role = 'admin' WHERE id = fixture_super_admin_b");
    expect(verifier).toContain("Nie można usunąć ostatniego super_admina");
    expect(verifier).toContain("Nie można zmienić roli ostatniego super_admina");
    expect(verifier).toContain("Nie można wyłączyć ostatniej aktywnej metody logowania");
    expect(verifier).toContain("Nie można usunąć ostatniej aktywnej metody logowania");
    expect(verifier).toContain("ROLLBACK;");
  });

  it("ustawia limit plików archiwum powyżej migracji i stałego overheadu", () => {
    const migrationCount = readdirSync(projectMigrationsDirectory, { withFileTypes: true }).filter(
      (entry) => entry.isFile() && entry.name.endsWith(".sql"),
    ).length;
    const requiredMinimum = migrationCount + 11;

    for (const file of [envExampleFile, envTemplateFile]) {
      const match = readFileSync(file, "utf8").match(/^RESTORE_DRILL_MAX_ARCHIVE_FILES=(\d+)$/m);
      expect(match).not.toBeNull();
      expect(Number(match![1])).toBeGreaterThanOrEqual(requiredMinimum);
    }
  });

  it("akceptuje świeży podpisany manifest API backupu bez signature.json w required_files", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-manifest-"));

    try {
      createRestoreFixture(directory);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_require_backup_files ${JSON.stringify(directory)}
restore_drill_validate_signature ${JSON.stringify(directory)} test-signing-key
restore_drill_validate_manifest ${JSON.stringify(directory)} 60`);

      const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
      manifest.includes_roles = true;
      writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest), "utf8");
      const unsafe = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_manifest ${JSON.stringify(directory)} 60`,
        ],
        { encoding: "utf8" },
      );
      expect(unsafe.status).not.toBe(0);

      manifest.includes_roles = false;
      manifest.created_at = "not-an-iso-date";
      writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest), "utf8");
      const invalidDate = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_manifest ${JSON.stringify(directory)} 60`,
        ],
        { encoding: "utf8" },
      );
      expect(invalidDate.status).not.toBe(0);

      manifest.created_at = new Date(Date.now() - 61_000).toISOString();
      writeFileSync(join(directory, "manifest.json"), JSON.stringify(manifest), "utf8");
      const stale = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_manifest ${JSON.stringify(directory)} 60`,
        ],
        { encoding: "utf8" },
      );
      expect(stale.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca brak faktycznego signature.json niezależnie od required_files manifestu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-signature-"));

    try {
      createRestoreFixture(directory);
      rmSync(join(directory, "signature.json"));

      const missingSignature = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_require_backup_files ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(missingSignature.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca manifest bez pełnego kontraktu runtime backupu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-manifest-contract-"));

    try {
      createRestoreFixture(directory);
      const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
      const invalidManifests = [
        { ...manifest, includes_storage: false },
        { ...manifest, storage_bucket_scope: "single_bucket" },
        { ...manifest, checksums: { file: "checksums.txt", algorithm: "sha256" } },
        { ...manifest, checksums: { file: "checksums.json", algorithm: "sha1" } },
        { ...manifest, storage: { ...manifest.storage, archive_file: "storage.zip" } },
        { ...manifest, storage: { ...manifest.storage, manifest_file: "storage.json" } },
        { ...manifest, migration_history: { index_file: "migration-history/latest.json" } },
        { ...manifest, excluded_tables: manifest.excluded_tables.slice(1) },
        { ...manifest, required_files: manifest.required_files.filter((file: string) => file !== "storage.tar.gz") },
      ];

      for (const invalidManifest of invalidManifests) {
        writeFileSync(join(directory, "manifest.json"), JSON.stringify(invalidManifest), "utf8");
        const result = spawnSync(
          "bash",
          [
            "-ceu",
            `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_manifest ${JSON.stringify(directory)} 60`,
          ],
          { encoding: "utf8" },
        );
        expect(result.status).not.toBe(0);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca archiwum restore drillu z linkiem, traversalem albo nieoczekiwanym wpisem przed rozpakowaniem", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-archive-"));
    const fixtureDirectory = join(directory, "fixture");
    const archive = join(directory, "backup.tar.gz");

    try {
      mkdirSync(fixtureDirectory);
      for (const file of [
        "manifest.json",
        "signature.json",
        "checksums.json",
        "roles.sql",
        "schema.sql",
        "data.sql",
        "storage.tar.gz",
        "storage-manifest.json",
      ]) {
        writeFileSync(join(fixtureDirectory, file), file, "utf8");
      }
      mkdirSync(join(fixtureDirectory, "migration-history"));
      writeFileSync(join(fixtureDirectory, "migration-history", "index.json"), "{}", "utf8");
      execFileSync("tar", ["-czf", archive, "-C", fixtureDirectory, "."]);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_archive ${JSON.stringify(archive)} 1024 16`);

      mkdirSync(join(fixtureDirectory, "storage-files"));
      writeFileSync(join(fixtureDirectory, "storage-files", "unexpected.txt"), "unexpected", "utf8");
      execFileSync("tar", ["-czf", archive, "-C", fixtureDirectory, "."]);
      const unexpected = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_archive ${JSON.stringify(archive)} 1024 16`,
        ],
        { encoding: "utf8" },
      );
      expect(unexpected.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje wyłącznie listę plików archiwum scratch_full_v1", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-scratch-full-archive-"));
    const archive = join(directory, "backup.tar.gz");

    try {
      createScratchFullRestoreFixture(directory);
      execFileSync("tar", [
        "-czf",
        archive,
        "-C",
        directory,
        "./manifest.json",
        "./signature.json",
        "./checksums.json",
        "./roles.sql",
        "./database.dump",
        "./storage.tar.gz",
        "./storage-manifest.json",
        "./migration-history",
      ]);
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
      restore_drill_validate_scratch_full_archive ${JSON.stringify(archive)} 1048576 4096`);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje znormalizowany wpis katalogu głównego . w archiwum restore drillu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-root-entry-"));
    const archive = join(directory, "backup.tar.gz");

    try {
      const entries: Buffer[] = createTarEntry(".", "5");
      for (const file of [
        "manifest.json",
        "signature.json",
        "checksums.json",
        "roles.sql",
        "schema.sql",
        "data.sql",
        "storage.tar.gz",
        "storage-manifest.json",
      ]) {
        entries.push(...createTarEntry(file, "0", Buffer.from(file)));
      }
      entries.push(...createTarEntry("migration-history", "5"));
      entries.push(...createTarEntry("migration-history/index.json", "0", Buffer.from("{}")));
      writeFileSync(archive, gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)])));

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_archive ${JSON.stringify(archive)} 1024 16`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca znormalizowane duplikaty ścieżek archiwum", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-archive-duplicate-"));
    const fixtureDirectory = join(directory, "fixture");
    const archive = join(directory, "backup.tar.gz");

    try {
      mkdirSync(fixtureDirectory);
      for (const file of [
        "manifest.json",
        "signature.json",
        "checksums.json",
        "roles.sql",
        "schema.sql",
        "data.sql",
        "storage.tar.gz",
        "storage-manifest.json",
      ]) {
        writeFileSync(join(fixtureDirectory, file), file, "utf8");
      }
      mkdirSync(join(fixtureDirectory, "migration-history"));
      writeFileSync(join(fixtureDirectory, "migration-history", "index.json"), "{}", "utf8");
      execFileSync("tar", [
        "-czf",
        archive,
        "-C",
        fixtureDirectory,
        "./manifest.json",
        "manifest.json",
        "./signature.json",
        "./checksums.json",
        "./roles.sql",
        "./schema.sql",
        "./data.sql",
        "./storage.tar.gz",
        "./storage-manifest.json",
        "./migration-history",
      ]);

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_archive ${JSON.stringify(archive)} 1024 16`,
        ],
        { encoding: "utf8" },
      );
      expect(result.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje i weryfikuje podpisaną historię migracji zgodną z repozytorium", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-migrations-"));
    const archive = join(tmpdir(), `predikta-restore-drill-migrations-${Date.now()}.tar.gz`);

    try {
      createRestoreFixture(directory);
      const migrations = createProjectMigrationHistory(directory);
      writeFileSync(join(directory, "storage.tar.gz"), "storage", "utf8");
      writeFileSync(join(directory, "storage-manifest.json"), "{}", "utf8");
      execFileSync("tar", ["-czf", archive, "-C", directory, "."]);

      runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_archive ${JSON.stringify(archive)} 10485760 4096
restore_drill_validate_signature ${JSON.stringify(directory)} test-signing-key
restore_drill_validate_restore_payload ${JSON.stringify(directory)}
restore_drill_validate_manifest ${JSON.stringify(directory)} 60
restore_drill_validate_migration_history ${JSON.stringify(directory)}`);

      writeFileSync(join(directory, "migration-history", migrations[0]), "-- modified\n", "utf8");
      const mismatch = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_migration_history ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(mismatch.status).not.toBe(0);

      copyFileSync(
        join(projectMigrationsDirectory, migrations[0]),
        join(directory, "migration-history", migrations[0]),
      );
      rmSync(join(directory, "migration-history", migrations.at(-1)!));
      const stale = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_migration_history ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(stale.status).not.toBe(0);
    } finally {
      rmSync(archive, { force: true });
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca pustą historię migracji, gdy projekt zawiera migracje", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-empty-migrations-"));

    try {
      createRestoreFixture(directory);
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}\nrestore_drill_validate_migration_history ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca manifest pominięty lub zdublowany w checksums restore drillu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-"));

    try {
      createRestoreFixture(directory);
      rmSync(join(directory, "manifest.json"));
      const missingManifest = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_restore_payload ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(missingManifest.status).not.toBe(0);

      createRestoreFixture(directory);
      const checksums = JSON.parse(readFileSync(join(directory, "checksums.json"), "utf8"));
      checksums.files.push(checksums.files.find((entry: { path: string }) => entry.path === "roles.sql"));
      writeFileSync(join(directory, "checksums.json"), JSON.stringify(checksums), "utf8");
      const duplicateSql = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_restore_payload ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(duplicateSql.status).not.toBe(0);

      createRestoreFixture(directory);
      const aliased = JSON.parse(readFileSync(join(directory, "checksums.json"), "utf8"));
      aliased.files.push({
        ...aliased.files.find((entry: { path: string }) => entry.path === "roles.sql"),
        path: "./roles.sql",
      });
      writeFileSync(join(directory, "checksums.json"), JSON.stringify(aliased), "utf8");
      const aliasedSql = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_restore_payload ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(aliasedSql.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("waliduje miesięczny harmonogram restore drillu i tryb pojedynczy", () => {
    const result = runBackupHealthScript(`source ${JSON.stringify(restoreDrillCronScript)}
restore_drill_validate_schedule 15 03 05 Europe/Warsaw`);
    const invalid = spawnSync(
      "bash",
      [
        "-ceu",
        `source ${JSON.stringify(restoreDrillCronScript)}
restore_drill_validate_schedule 29 03 05 Europe/Warsaw`,
      ],
      { encoding: "utf8" },
    );
    const source = readFileSync(restoreDrillCronScript, "utf8");

    expect(result).toBe("");
    expect(invalid.status).not.toBe(0);
    expect(source).toContain('RESTORE_DRILL_ONCE:-false}" = "true"');
    expect(source).toContain("run_scheduled_restore || true");
  });

  it("wydziela restore drill do db, fetchera i runnera bez danych produkcyjnych", () => {
    const compose = readFileSync(composeFile, "utf8");
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const envExample = readFileSync(envExampleFile, "utf8");
    const envTemplate = readFileSync(envTemplateFile, "utf8");
    const readme = readFileSync(deployReadmeFile, "utf8");

    expect(compose).not.toContain("  restore-drill-monthly:");
    expect(compose).not.toContain("  restore-drill-db:");
    expect(scratchCompose).toContain("  restore-drill-db:");
    expect(scratchCompose).toContain("  restore-drill-fetcher:");
    expect(scratchCompose).toContain("  restore-drill-runner:");
    expect(scratchCompose).toContain("restore-drill-scratch:");
    expect(scratchCompose).toContain("restore-drill-fetch:");
    expect(scratchCompose).toContain("restore-drill-postgres:");
    expect(scratchCompose).toContain("POSTGRES_PASSWORD: ${RESTORE_DRILL_SCRATCH_PASSWORD:?}");
    expect(scratchCompose).toContain("JWT_SECRET: ${RESTORE_DRILL_SCRATCH_JWT_SECRET:?}");
    expect(scratchCompose).toContain("POSTGRES_HOST: restore-drill-db");
    expect(scratchCompose).toContain("com.predikta.restore-drill.instance: ${RESTORE_DRILL_INSTANCE_PROJECT:?}");
    expect(scratchCompose).not.toContain("POSTGRES_PASSWORD_URI");
    expect(scratchCompose).not.toContain("${POSTGRES_PASSWORD}");
    expect(scratchCompose).not.toContain("${JWT_SECRET}");
    expect(envExample).toContain("RESTORE_DRILL_ENABLED=false");
    expect(envExample).toContain("RESTORE_DRILL_MAX_AGE_SECONDS=3024000");
    expect(envExample).toContain("RESTORE_DRILL_DAY=1");
    expect(envExample).toContain("RESTORE_DRILL_HOUR=04");
    expect(envExample).toContain("RESTORE_DRILL_MINUTE=30");
    expect(envExample).toContain("RESTORE_DRILL_CRON_TZ=Europe/Warsaw");
    expect(envExample).toContain("RESTORE_DRILL_ONCE=false");
    expect(envExample).toContain("RESTORE_DRILL_POSTGRES_TMPFS_BYTES=8589934592");
    expect(envTemplate).toContain("RESTORE_DRILL_ENABLED=false");
    expect(envTemplate).toContain("RESTORE_DRILL_MAX_AGE_SECONDS=3024000");
    expect(envTemplate).toContain("RESTORE_DRILL_REPORT_TOKEN=__GENERATE_RESTORE_DRILL_REPORT_TOKEN__");
    expect(envTemplate).toContain("RESTORE_DRILL_POSTGRES_TMPFS_BYTES=8589934592");
    expect(readme).toContain("RESTORE_DRILL_ENABLED=true");
    expect(readme).toContain("04:30");
    expect(readme).toContain("co najmniej dwukrotności rozmiaru");
    expect(readme).toContain("./deploy/scripts/run-restore-drill.sh --confirm-scratch");
    expect(readme).not.toContain(
      "docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm restore-drill-monthly",
    );
  });

  it("izoluje fetcher i runner oraz przekazuje wyłącznie zweryfikowany payload", () => {
    expect(existsSync(restoreDrillFetcherScript)).toBe(true);
    expect(existsSync(restoreDrillRunnerScript)).toBe(true);
    if (!existsSync(restoreDrillFetcherScript)) return;
    if (!existsSync(restoreDrillRunnerScript)) return;

    const fetcher = readFileSync(restoreDrillFetcherScript, "utf8");
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const fetcherStart = scratchCompose.indexOf("  restore-drill-fetcher:");
    const fetcherService = scratchCompose.slice(
      fetcherStart,
      scratchCompose.indexOf("\n  restore-drill-runner:", fetcherStart),
    );
    const runnerStart = scratchCompose.indexOf("  restore-drill-runner:");
    const runnerService = scratchCompose.slice(runnerStart, scratchCompose.indexOf("\nnetworks:", runnerStart));

    expect(fetcher).toContain('S3_BACKUP_SECRET_KEY="${S3_BACKUP_SECRET_KEY:?}"');
    expect(fetcher).toContain('BACKUP_ENCRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:?}"');
    expect(fetcher).toContain('node "${SCRIPT_DIR}/s3-backup-sync.mjs" --latest-key --prefix scratch-full_');
    expect(fetcher).toContain("restore_drill_validate_scratch_full_manifest");
    expect(fetcher).toContain("restore_drill_write_payload_marker");
    expect(fetcher).toContain("restore_drill_write_verification_expectations");
    expect(fetcher).not.toContain("POSTGRES_HOST");
    expect(fetcher).not.toContain("POSTGRES_PASSWORD");
    expect(fetcher).not.toContain('roles.sql"');
    expect(fetcherService).toContain("restore-drill-fetch:");
    expect(fetcherService).not.toContain("restore-drill-scratch:");
    expect(fetcherService).toContain("restore-drill-payload:/payload:rw");
    expect(runnerService).not.toContain("S3_BACKUP_SECRET_KEY");
    expect(runnerService).not.toContain("BACKUP_ENCRYPTION_KEY");
    expect(runnerService).not.toContain("RESTORE_DRILL_REPORT_TOKEN");
    expect(runnerService).not.toContain("backup-health");
    expect(runnerService).toContain("restore-drill-payload:/payload:ro");
    expect(runnerService).toContain("- restore-drill-scratch");
    expect(runnerService).not.toContain("restore-drill-fetch:");
    expect(runner).not.toContain("S3_BACKUP_");
    expect(runner).not.toContain("RESTORE_DRILL_SCRATCH_JWT_SECRET");
    expect(scratchCompose).toContain("restore-drill-payload:");
    expect(scratchCompose).toContain("type: tmpfs");
    expect(scratchCompose).toContain("size=${RESTORE_DRILL_PAYLOAD_TMPFS_BYTES:-2147483648}");
    expect(scratchCompose).toContain("mode=0700");
    expect(scratchCompose).toContain("internal: true");
  });

  it("ogranicza PGDATA scratch przez oznaczony wolumen tmpfs z noswap", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const renderedConfig = wrapper.slice(
      wrapper.indexOf("assert_resolved_compose_config()"),
      wrapper.indexOf("assert_verified_work_dirs()"),
    );

    expect(scratchCompose).toContain("restore-drill-postgres:");
    expect(scratchCompose).toContain("size=${RESTORE_DRILL_POSTGRES_TMPFS_BYTES:-8589934592},mode=0700,noswap");
    expect(wrapper).toContain(
      'RESTORE_DRILL_POSTGRES_TMPFS_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "8589934592")"',
    );
    expect(wrapper).toContain(
      'require_positive_integer "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "$RESTORE_DRILL_POSTGRES_TMPFS_BYTES"',
    );
    expect(wrapper).toContain("-u RESTORE_DRILL_POSTGRES_TMPFS_BYTES");
    expect(renderedConfig).toContain("postgresTmpfsBytes: process.env.RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES");
    expect(renderedConfig).toContain('volumes["restore-drill-postgres"]?.driver !== "local"');
    expect(renderedConfig).toContain('volumes["restore-drill-postgres"]?.driver_opts?.type !== "tmpfs"');
    expect(renderedConfig).toContain("expectedPostgresOptions");
  });

  it("izoluje scratch Supabase bez portów, produkcyjnych wolumenów i sieci produkcyjnej", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const serviceStart = scratchCompose.indexOf("  restore-drill-db:");
    const service = scratchCompose.slice(
      serviceStart,
      scratchCompose.indexOf("\n  restore-drill-fetcher:", serviceStart),
    );

    expect(service).toContain("image: ${RESTORE_DRILL_POSTGRES_IMAGE_ID:?}");
    expect(service).toContain('restart: "no"');
    expect(service).toContain("restore-drill-postgres:/var/lib/postgresql/data");
    expect(service).toContain("./supabase/db/realtime.sql:/docker-entrypoint-initdb.d/migrations/99-realtime.sql:ro");
    expect(service).toContain("healthcheck:");
    expect(service).toContain("pg_isready");
    expect(service).not.toContain("ports:");
    expect(service).not.toContain("${DATA_ROOT:-./volumes}");
    expect(service).toContain("- ssl=off");
    expect(service).toContain("- predikta.restore_drill_run_id=${RESTORE_DRILL_RUN_ID:?}");
    expect(service).toContain("- predikta.restore_drill_jwt_sha256=${RESTORE_DRILL_SCRATCH_JWT_SHA256:?}");
    expect(service).toContain("- cron.database_name=postgres");
    expect(service).toContain("- cron.launch_active_jobs=off");
    expect(service).toContain("pids_limit:");
    expect(service).toContain("mem_limit:");
    expect(service).toContain("cpus:");
    expect(service).toContain("networks:");
    expect(service).toContain("- restore-drill-scratch");
    expect(service).not.toContain("restore-drill-fetch");
  });

  it("uruchamia db, fetcher i runner w kolejności oraz weryfikuje ich zasoby", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(scratchCompose).toContain("restore-drill-db:");
    expect(scratchCompose).toContain("condition: service_healthy");
    expect(wrapper).toContain('resolve_trusted_config_value "COMPOSE_PROJECT_NAME" "admincore"');
    expect(wrapper).toContain('resolve_config_value "RESTORE_DRILL_ENABLED" "false"');
    expect(wrapper).toContain('resolve_config_value "RESTORE_DRILL_ONCE" "false"');
    expect(wrapper).toContain("RESTORE_DRILL_ENABLED must equal true");
    expect(wrapper).toContain("RESTORE_DRILL_ONCE must equal true");
    expect(wrapper).toContain("flock -n");
    expect(wrapper).toContain("RESTORE_DRILL_RUN_ID");
    expect(wrapper).toContain("RESTORE_DRILL_SCRATCH_PASSWORD");
    expect(wrapper).toContain("RESTORE_DRILL_SCRATCH_JWT_SECRET");
    expect(wrapper).toContain("up -d --wait --wait-timeout 120 restore-drill-db");
    expect(wrapper).toContain("run --rm --no-deps restore-drill-fetcher");
    expect(wrapper).toContain("run --rm --no-deps restore-drill-runner");
    expect(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher")).toBeLessThan(
      wrapper.lastIndexOf("run --rm --no-deps restore-drill-runner"),
    );
    expect(wrapper).toContain("assert_scratch_db_container");
    expect(wrapper).toContain("restore-drill-payload-${run_id}");
    expect(wrapper).toContain("restore-drill-fetch-${run_id}");
    expect(wrapper).toContain("restore-drill-scratch-${run_id}");
    expect(wrapper).toContain("com.predikta.restore-drill.run");
    expect(wrapper).toContain("com.predikta.restore-drill.instance");
    expect(wrapper).toContain("SCRATCH_TMP_DIR");
    expect(wrapper).toContain("run-*.env");
    expect(wrapper).toContain("assert_verified_env_files");
    expect(wrapper).toContain("--recover-scratch");
    expect(wrapper).toContain("Znaleziono osierocone zasoby restore drillu");
    expect(wrapper).not.toContain("down -v --remove-orphans");
  });

  it("raportuje started przed fetcherem, a raport terminalny dopiero po cleanupie", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("report_restore_drill started");
    expect(wrapper).toContain('report_restore_drill "$terminal_status" "$cleanup_result"');
    expect(wrapper.lastIndexOf("report_restore_drill started")).toBeLessThan(
      wrapper.indexOf("run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db"),
    );
    expect(wrapper.lastIndexOf("assert_resolved_compose_config")).toBeLessThan(
      wrapper.lastIndexOf("report_restore_drill started"),
    );
    expect(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher")).toBeLessThan(
      wrapper.lastIndexOf("run --rm --no-deps restore-drill-runner"),
    );
    expect(wrapper.indexOf("remove_current_run_resources")).toBeLessThan(
      wrapper.lastIndexOf('report_restore_drill "$terminal_status" "$cleanup_result"'),
    );
  });

  it("sprawdza pamięć hosta dla obu tmpfs przed uruchomieniem probe Docker", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("assert_restore_drill_memory_capacity()");
    expect(wrapper).toContain('readFileSync("/proc/meminfo", "utf8")');
    expect(wrapper).toContain("RESTORE_DRILL_POSTGRES_TMPFS_BYTES");
    expect(wrapper).toContain("RESTORE_DRILL_PAYLOAD_TMPFS_BYTES");
    expect(wrapper.lastIndexOf("assert_restore_drill_memory_capacity")).toBeLessThan(
      wrapper.lastIndexOf('assert_admincore_archive_crypto_cli "$RESTORE_DRILL_API_IMAGE_ID"'),
    );
  });

  it("wywołuje walidację checksum przez ścieżkę fetchera scratch bez duplikowania hashowania", () => {
    const fetcher = readFileSync(restoreDrillFetcherScript, "utf8");
    const guards = readFileSync(restoreDrillGuardsLibrary, "utf8");
    const payloadGuard = guards.slice(
      guards.indexOf("restore_drill_validate_scratch_full_payload()"),
      guards.indexOf("restore_drill_validate_scratch_full_manifest()"),
    );

    expect(fetcher).toContain('restore_drill_validate_scratch_full_payload "$restore_directory"');
    expect(payloadGuard).toContain('restore_drill_validate_checksums "$directory"');
    expect(fetcher).not.toContain("sha256sum");
  });

  it("dokumentuje egress fetchera i operatorową akceptację zdrowia stacka bez fałszywych gwarancji", () => {
    const readme = readFileSync(deployReadmeFile, "utf8");
    const design = readFileSync(isolatedPostgresRestoreDesign, "utf8");

    for (const document of [readme, design]) {
      expect(document).toContain("jedynym komponentem scratch z zewnętrznym egress");
      expect(document).toContain("Compose nie egzekwuje allowlisty domen docelowych");
      expect(document).toContain("check-stack-health.sh");
      expect(document).toContain("docker compose --env-file deploy/.env -f deploy/compose.yaml ps");
    }
  });

  it("chroni finalizator przed timeoutem workloadu i instaluje go przed katalogami runu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("run_with_deadline");
    expect(wrapper).not.toContain("exec env -u RESTORE_DRILL_REPORT_TOKEN RESTORE_DRILL_TIMEOUT_ACTIVE=true timeout");
    expect(wrapper.indexOf("trap finish_restore_drill EXIT")).toBeLessThan(wrapper.lastIndexOf("prepare_run_work_dir"));
    expect(wrapper).toContain("assert_no_instance_orphans");
    expect(wrapper).toContain("assert_no_instance_resources");
  });

  it("ogranicza osobno operacje Dockera podczas cleanupu, nie kończąc wrappera", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const cleanup = wrapper.slice(
      wrapper.indexOf("remove_verified_instance_resources()"),
      wrapper.indexOf("assert_current_run_removed()"),
    );

    expect(wrapper).toContain("run_cleanup_command()");
    expect(wrapper).toContain(
      'timeout --foreground --kill-after=30s --signal=TERM "${RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS}s" "$@"',
    );
    expect(cleanup).toContain('run_cleanup_command docker rm -f "$id"');
    expect(cleanup).toContain('run_cleanup_command docker volume rm -f "$id"');
    expect(cleanup).toContain('run_cleanup_command docker network rm "$id"');
    expect(wrapper).not.toContain("RESTORE_DRILL_TIMEOUT_ACTIVE=true timeout");
  });

  it("wymaga zera zasobów i zweryfikowanych plików po recovery", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const zeroCheck = wrapper.slice(
      wrapper.indexOf("assert_no_instance_resources()"),
      wrapper.indexOf("drill_health_set()"),
    );

    expect(wrapper).toContain("assert_no_instance_resources || die");
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain('files=("$SCRATCH_TMP_DIR"/run-*.env)');
    expect(zeroCheck).not.toContain("pending-audit-*.json");
  });

  it("definiuje atomowy, service-role-only kontrakt przejść audytu restore drillu", () => {
    const migration = readFileSync(restoreDrillAuditStateMigration, "utf8");

    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("auth.role() <> 'service_role'");
    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended(_run_id, 842021))");
    expect(migration).toContain("prior_events");
    expect(migration).toContain("prior_started <> 1 OR prior_terminal <> 0 OR prior_events <> 1");
    expect(migration).toContain("'system_actor','restore_drill_worker'");
    expect(migration).toContain("CASE _status");
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.record_restore_drill_audit(text,text,text,text,integer,text) FROM PUBLIC, anon, authenticated",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.record_restore_drill_audit(text,text,text,text,integer,text) TO service_role",
    );
  });

  it("odrzuca NULL dla wymaganych argumentów RPC audytu restore drillu", () => {
    const migration = readFileSync(restoreDrillAuditRequiredArgsMigration, "utf8");

    expect(migration).toContain(
      "IF _status IS NULL OR _run_id IS NULL OR _stage IS NULL OR _duration_ms IS NULL OR _cleanup_result IS NULL",
    );
    expect(migration).toContain("OR _status NOT IN ('started','succeeded','failed')");
    expect(migration).toContain("OR _run_id !~ '^[a-f0-9]{32}$'");
    expect(migration).toContain("OR _stage NOT IN ('preflight','fetch','restore','verify','cleanup')");
    expect(migration).toContain("OR _cleanup_result NOT IN ('pending','success','failed')");
    expect(migration).toContain("OR (_backup_id_hash IS NOT NULL AND _backup_id_hash !~ '^[a-f0-9]{64}$')");
    expect(migration).toContain(
      "OR (_status = 'started' AND NOT (_stage = 'preflight' AND _cleanup_result = 'pending' AND _backup_id_hash IS NULL))",
    );
    expect(migration).toContain(
      "OR (_status = 'succeeded' AND NOT (_stage = 'cleanup' AND _cleanup_result = 'success' AND _backup_id_hash IS NOT NULL))",
    );
  });

  it("izoluje błędy walidacji cleanupu od finalizatora i nadal próbuje audytu terminalnego", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const cleanup = wrapper.slice(wrapper.indexOf("cleanup()"), wrapper.indexOf("finish_restore_drill()"));
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));

    expect(cleanup).toContain("( remove_current_run_resources ) || cleanup_code=1");
    expect(cleanup).toContain("( assert_current_run_removed ) || cleanup_code=1");
    expect(finalizer).toContain('if [ "$START_REPORT_ATTEMPTED" = true ]; then');
    expect(finalizer).toContain('report_restore_drill "$terminal_status" "$cleanup_result"');
  });

  it("ogranicza raport audytu w kontenerze API i przez timeout hosta", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const report = wrapper.slice(
      wrapper.indexOf("report_restore_drill()"),
      wrapper.indexOf("assert_no_instance_orphans()"),
    );
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));

    expect(report).toContain("const auditTimeoutMs = 15_000;");
    expect(report).toContain("signal: AbortSignal.timeout(auditTimeoutMs),");
    expect(report).toContain("printf '%s' \"$payload\" | run_cleanup_command docker compose");
    expect(report).toContain("exec -T admincore-api node");
    expect(report).not.toContain("exec -e RESTORE_DRILL_REPORT_TOKEN");
    expect(finalizer).toContain("drill_health_set drill_audit_last_result failed || true");
    expect(finalizer).toContain("terminal_exit=1");
  });

  it("ogranicza czasowo listy, inspecty i usuwanie zasobów oraz plików cleanupu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const recoveryCleanup = wrapper.slice(
      wrapper.indexOf("assert_verified_instance_resources()"),
      wrapper.indexOf("assert_scratch_db_container()"),
    );
    const currentCleanup = wrapper.slice(
      wrapper.indexOf("assert_current_run_resources()"),
      wrapper.indexOf("run_restore_drill_compose()"),
    );
    const removal = wrapper.slice(
      wrapper.indexOf("remove_verified_instance_resources()"),
      wrapper.indexOf("assert_current_run_removed()"),
    );

    expect(wrapper).toContain("collect_cleanup_resource_ids()");
    expect(recoveryCleanup).toContain("collect_cleanup_resource_ids");
    expect(currentCleanup).toContain("run_cleanup_command docker inspect");
    expect(removal).toContain("run_cleanup_command docker rm -f");
    expect(removal).toContain("run_cleanup_command docker volume rm -f");
    expect(removal).toContain("run_cleanup_command docker network rm");
    expect(wrapper).toContain("run_cleanup_command rm -f");
    expect(wrapper).toContain("run_cleanup_command rm -rf");
    expect(recoveryCleanup).not.toContain("done < <(docker");
    expect(currentCleanup).not.toContain("done < <(docker");
  });

  it("odrzuca nieoznaczone lub błędnie oznaczone zasoby o oczekiwanym prefiksie", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const zeroCheck = wrapper.slice(
      wrapper.indexOf("assert_expected_prefix_resources_are_verified()"),
      wrapper.indexOf("drill_health_set()"),
    );
    const recovery = wrapper.slice(
      wrapper.indexOf('if [ "$1" = "--recover-scratch" ]; then'),
      wrapper.indexOf("remove_verified_instance_resources", wrapper.indexOf('if [ "$1" = "--recover-scratch" ]; then')),
    );

    expect(zeroCheck).toContain("assert_expected_prefix_resources_are_verified");
    expect(zeroCheck).toContain("name=${INSTANCE_PROJECT_NAME}_restore_drill_");
    expect(zeroCheck).toContain("for expected_prefix in restore-drill-postgres- restore-drill-payload-");
    expect(zeroCheck).toContain("for expected_prefix in restore-drill-scratch- restore-drill-fetch-");
    expect(zeroCheck).toContain("Odmowa potwierdzenia zasobu restore drillu o oczekiwanym prefiksie");
    expect(recovery).toContain("assert_expected_prefix_resources_are_verified || exit 1");
  });

  it("domyka terminalnie próbę started z utraconą odpowiedzią, ale nie oznacza jej sukcesem", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const start = wrapper.slice(
      wrapper.lastIndexOf("CURRENT_STAGE=preflight"),
      wrapper.lastIndexOf("CURRENT_STAGE=fetch"),
    );
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));

    expect(start.indexOf("START_REPORT_ATTEMPTED=true")).toBeLessThan(
      start.indexOf("report_restore_drill started pending"),
    );
    expect(start.indexOf("report_restore_drill started pending")).toBeLessThan(start.indexOf("START_REPORT_SENT=true"));
    expect(finalizer).toContain('[ "$START_REPORT_SENT" = true ]');
  });

  it("utrwala marker outboxa przed raportem started i zachowuje go przy utraconej odpowiedzi", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const start = wrapper.slice(
      wrapper.lastIndexOf("CURRENT_STAGE=preflight"),
      wrapper.lastIndexOf("CURRENT_STAGE=fetch"),
    );

    expect(wrapper).toContain('AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"');
    expect(wrapper).toContain("write_audit_outbox");
    expect(wrapper).toContain('start_attempted: process.env.START_REPORT_ATTEMPTED === "true"');
    expect(wrapper).toContain('start_confirmed: process.env.START_REPORT_SENT === "true"');
    expect(start.indexOf("write_audit_outbox")).toBeLessThan(start.indexOf("report_restore_drill started pending"));
  });

  it("usuwa marker outboxa dopiero po terminalnym potwierdzeniu i zerowych zasobach", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));

    expect(finalizer).toContain('report_restore_drill "$terminal_status" "$cleanup_result"');
    expect(finalizer).toContain("assert_current_run_removed");
    expect(finalizer).toContain("remove_audit_outbox");
    expect(finalizer.indexOf("assert_current_run_removed")).toBeLessThan(finalizer.indexOf("remove_audit_outbox"));
    expect(finalizer).toContain('[ "$OUTBOX_REMOVED" = true ]');
  });

  it("utrwala rzeczywisty czas terminalny przed pierwszą próbą raportu i używa go w retry", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));
    const report = wrapper.slice(
      wrapper.indexOf("report_restore_drill()"),
      wrapper.indexOf("reconcile_audit_outbox()"),
    );

    expect(wrapper).toContain('"terminal_duration_ms":terminalDuration');
    expect(wrapper).toContain("TERMINAL_DURATION_MS");
    expect(finalizer.indexOf('TERMINAL_DURATION_MS="$(elapsed_duration_ms)"')).toBeLessThan(
      finalizer.indexOf('report_restore_drill "$terminal_status" "$cleanup_result"'),
    );
    expect(report).toContain('duration="${TERMINAL_DURATION_MS:-0}"');
    expect(report).not.toContain("duration=0");
  });

  it("recovery zachowuje marker przy niedostępnym API", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const recovery = wrapper.slice(wrapper.indexOf('if [ "$1" = "--recover-scratch" ]; then'));

    expect(wrapper).toContain('"$AUDIT_OUTBOX_DIR"/pending-audit-*.json');
    expect(wrapper).toContain("assert_verified_audit_outbox_files");
    expect(wrapper).toContain("reconcile_audit_outbox");
    expect(recovery).toContain("reconcile_audit_outbox");
    expect(wrapper).toContain("report_restore_drill_exact_terminal || terminal_retry_after_started=true");
    expect(wrapper).toContain("ensure_restore_drill_started || return 1");
  });

  it("nie pozwala recovery fabrykować sukcesu bez zapisanego terminala", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const reconcile = wrapper.slice(
      wrapper.indexOf("reconcile_audit_outbox()"),
      wrapper.indexOf("assert_no_instance_orphans()"),
    );

    expect(reconcile).toContain('DESIRED_TERMINAL_STATUS="$OUTBOX_DESIRED_TERMINAL_STATUS"');
    expect(reconcile).toContain("DESIRED_TERMINAL_STATUS=failed");
    expect(reconcile).toContain("terminal_cleanup_result=success");
  });

  it("recovery najpierw odtwarza zapisany terminal, a started wysyła tylko jako bounded fallback", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const reconcile = wrapper.slice(
      wrapper.indexOf("reconcile_audit_outbox()"),
      wrapper.indexOf("assert_no_instance_orphans()"),
    );

    expect(reconcile).toContain("OUTBOX_TERMINAL_DURATION_MS");
    expect(reconcile).toContain("report_restore_drill_exact_terminal");
    expect(reconcile.indexOf("report_restore_drill_exact_terminal")).toBeLessThan(
      reconcile.indexOf("ensure_restore_drill_started"),
    );
    expect(reconcile).toContain("ensure_restore_drill_started");
    expect(reconcile).toContain("terminal_retry_after_started");
  });

  it("ogranicza deadline'em wszystkie listy i inspecty scratch DB bez process substitution", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_db_container()"),
      wrapper.indexOf("assert_current_run_resources()"),
    );

    expect(assertion).toContain("run_with_deadline docker ps");
    expect(assertion).toContain("run_with_deadline docker inspect");
    expect(assertion).not.toContain("< <(docker");
  });

  it("definiuje idempotentne duplikaty RPC bez dodatkowych wpisów audytu", () => {
    const migration = readFileSync(restoreDrillAuditIdempotencyMigration, "utf8");

    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.record_restore_drill_audit");
    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended(_run_id, 842021))");
    expect(migration).toContain("prior_started = 1 AND prior_terminal = 0 AND prior_events = 1");
    expect(migration).toContain("existing_started_details IS NOT DISTINCT FROM audit_details");
    expect(migration).toContain("existing_terminal_action = audit_action");
    expect(migration).toContain("existing_terminal_details IS NOT DISTINCT FROM audit_details");
    expect(migration).toContain("RAISE EXCEPTION 'restore_drill_invalid_transition'");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.record_restore_drill_audit");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.record_restore_drill_audit");
  });

  it("instaluje finalizator przed katalogiem runu i nie pozwala częściowemu workdir zatrzymać cleanupu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper.indexOf("trap finish_restore_drill EXIT")).toBeLessThan(wrapper.lastIndexOf("prepare_run_work_dir"));
    expect(wrapper).toContain('[ -z "$WORK_DIR" ] || [ ! -e "$WORK_DIR" ]');
    expect(wrapper).toContain('[ -z "$RUN_ENV_FILE" ] || [ ! -e "$RUN_ENV_FILE" ]');
  });

  it("nie przekazuje tokenu ani sieci audytu do zasobów scratch", () => {
    const compose = readFileSync(composeFile, "utf8");
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(compose).not.toContain("restore-drill-audit:");
    expect(scratchCompose).not.toContain("RESTORE_DRILL_REPORT_TOKEN");
    expect(scratchCompose).not.toContain("restore-drill-audit");
    expect(wrapper).toContain("exec -T admincore-api node");
    expect(wrapper).toContain("RESTORE_DRILL_TIMEOUT_SECONDS");
    expect(wrapper).not.toContain("RESTORE_DRILL_REPORT_TOKEN=$");
  });

  it("czyści normalny run wyłącznie po etykietach instancji i bieżącego runu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("remove_current_run_resources");
    expect(wrapper).toContain("label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME");
    expect(wrapper).toContain("label=com.predikta.restore-drill.run=$RUN_ID");
    expect(wrapper).toContain("assert_current_run_resources");
    expect(wrapper).toContain("assert_verified_instance_resources");
    expect(wrapper).toContain("restore-drill-db");
    expect(wrapper).toContain("restore-drill-fetcher");
    expect(wrapper).toContain("restore-drill-runner");
    expect(wrapper).toContain("restore-drill-postgres-${RUN_ID}");
    expect(wrapper).toContain("restore-drill-payload-${RUN_ID}");
    expect(wrapper).toContain("restore-drill-scratch-${RUN_ID}");
    expect(wrapper).toContain("restore-drill-fetch-${RUN_ID}");
    expect(wrapper).toContain("nieoznaczony lub nieoczekiwany zasób bieżącego restore drillu");
  });

  it("weryfikuje projekt Compose dla każdego zasobu podczas recovery", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const recoveryResources = wrapper.slice(
      wrapper.indexOf("assert_verified_instance_resources()"),
      wrapper.indexOf("assert_scratch_db_container()"),
    );
    const expectedProjectCheck = '[ "$project" = "${INSTANCE_PROJECT_NAME}_restore_drill_${run_id}" ]';

    expect(recoveryResources).toContain('index .Labels "com.docker.compose.project"');
    expect(
      recoveryResources.match(new RegExp(expectedProjectCheck.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))?.length,
    ).toBe(3);
  });

  it("waliduje przed cleanupem dokładnie oznaczone wolumeny i sieci bieżącego runu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const currentRunResources = wrapper.slice(
      wrapper.indexOf("assert_current_run_resources()"),
      wrapper.indexOf("assert_resolved_compose_config()"),
    );

    const instanceRunVolumeFilter =
      'collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID"';
    const instanceRunNetworkFilter =
      'collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID"';
    expect(
      currentRunResources.match(new RegExp(instanceRunVolumeFilter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))
        ?.length,
    ).toBe(1);
    expect(
      currentRunResources.match(new RegExp(instanceRunNetworkFilter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))
        ?.length,
    ).toBe(1);
    expect(currentRunResources).toContain(
      'for expected_name in "restore-drill-postgres-${RUN_ID}" "restore-drill-payload-${RUN_ID}"',
    );
    expect(currentRunResources).toContain(
      'collect_cleanup_resource_ids ids volume ls -q --filter "name=$expected_name"',
    );
    expect(currentRunResources).toContain(
      'for expected_name in "restore-drill-scratch-${RUN_ID}" "restore-drill-fetch-${RUN_ID}"',
    );
    expect(currentRunResources).toContain(
      'collect_cleanup_resource_ids ids network ls -q --filter "name=$expected_name"',
    );
    expect(currentRunResources).toContain('index .Labels "com.docker.compose.project"');
    expect(currentRunResources).toContain('[ "$project" = "$RUN_PROJECT" ]');
    expect(currentRunResources).not.toContain('[ -z "$project" ] ||');
    expect(currentRunResources).not.toContain('docker volume ls -q --filter "name=$RUN_ID"');
    expect(currentRunResources).not.toContain('docker network ls -q --filter "name=$RUN_ID"');
  });

  it("izoluje interpolacje Compose od złośliwych wartości środowiska procesu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const composeHelper = wrapper.slice(
      wrapper.indexOf("run_restore_drill_compose()"),
      wrapper.indexOf("assert_resolved_compose_config()"),
    );

    for (const variable of new Set([...scratchCompose.matchAll(/\$\{([A-Z0-9_]+)/g)].map((match) => match[1]))) {
      expect(composeHelper).toContain(`-u ${variable}`);
    }
    expect(composeHelper).toContain("env -u RESTORE_DRILL_RUN_ID");
    expect(composeHelper).toContain("-u POSTGRES_PASSWORD");
    expect(composeHelper).toContain('"$RUN_ENV_FILE"');
    expect(wrapper).not.toContain("COMPOSE_CMD=(");
    expect(wrapper).toContain("run_restore_drill_compose up -d");
    expect(wrapper).toContain("run_restore_drill_compose run --rm --no-deps restore-drill-runner --check-db");
    expect(wrapper).toContain("run_restore_drill_compose run --rm --no-deps restore-drill-fetcher");
  });

  it("wykonuje Compose przez funkcję shella, a nie jako program timeout", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-timeout-"));
    const deployDirectory = join(directory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const dockerState = join(directory, "docker.state");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join("/var/tmp", `predikta-restore-drill-timeout-${directory.split("/").at(-1)}`);
    const realDocker = execFileSync("sh", ["-c", "command -v docker"], { encoding: "utf8" }).trim();

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { recursive: true, mode: 0o755 });
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      copyFileSync(restoreDrillComposeOverrideFile, join(deployDirectory, "compose.restore-drill.yaml"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=timeout-test",
          "DATA_ROOT=./volumes",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          "RESTORE_DRILL_WORKER_UID=1000",
          "RESTORE_DRILL_WORKER_GID=1000",
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
          "POSTGRES_PORT=5432",
          "JWT_EXPIRY=3600",
          "ADMINCORE_API_IMAGE=admincore-api:local",
          "BACKUP_ENCRYPTION_KEY=test-encryption-key",
          "BACKUP_SIGNING_KEY=test-signing-key",
          "S3_BACKUP_ENDPOINT=https://s3.example.test",
          "S3_BACKUP_BUCKET=backup-bucket",
          "S3_BACKUP_ACCESS_KEY=test-access-key",
          "S3_BACKUP_SECRET_KEY=test-secret-key",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "docker"),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = image ] && [ "$2" = inspect ]; then printf '%s\\n' 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; exit 0; fi
if [ "$1" = run ]; then exit 0; fi
if [ "$1" = compose ]; then
  run_env=""; previous=""
  for argument in "$@"; do
    if [ "$previous" = --env-file ]; then run_env="$argument"; fi
    previous="$argument"
  done
  case " $* " in
    *" config "*) exec "$REAL_DOCKER" "$@" ;;
    *" create "*) cp "$run_env" "$DOCKER_STATE"; exit 0 ;;
    *" exec "*) exit 1 ;;
  esac
fi
if [ "$1" = ps ]; then
  if [ -f "$DOCKER_STATE" ] && [[ "$*" = *"label=com.docker.compose.project="* ]]; then printf '%s\\n' fetcher-id runner-id; fi
  exit 0
fi
if [ "$1" = inspect ]; then
  . "$DOCKER_STATE"
  project="\${RESTORE_DRILL_INSTANCE_PROJECT}_restore_drill_\${RESTORE_DRILL_RUN_ID}"
  case "$*" in
    *'{{.Image}}|{{.State.Running}}'*)
      service=restore-drill-fetcher
      [[ "$*" = *runner-id ]] && service=restore-drill-runner
      printf '%s|false|%s|%s|%s|%s\\n' "$RESTORE_DRILL_API_IMAGE_ID" "$RESTORE_DRILL_INSTANCE_PROJECT" "$RESTORE_DRILL_RUN_ID" "$project" "$service"
      ;;
  esac
  exit 0
fi
if [ "$1" = rm ]; then rm -f "$DOCKER_STATE"; exit 0; fi
if [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = spawnSync("bash", [script, "--confirm-scratch"], {
        encoding: "utf8",
        env: {
          ...process.env,
          DOCKER_LOG: dockerLog,
          DOCKER_STATE: dockerState,
          REAL_DOCKER: realDocker,
          PATH: `${binDirectory}:${process.env.PATH}`,
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          TMPDIR: directory,
        },
      });

      expect(result.status).not.toBe(0);
      expect(result.stderr).not.toMatch(/failed to run command.*run_restore_drill_compose/);
      const dockerCalls = readFileSync(dockerLog, "utf8");
      expect(dockerCalls).toContain("create --no-build --no-deps restore-drill-fetcher restore-drill-runner");
      expect(dockerCalls).toContain("rm -f fetcher-id");
      expect(dockerCalls).toContain("rm -f runner-id");
      expect(dockerCalls.indexOf("create --no-build --no-deps")).toBeLessThan(dockerCalls.indexOf(" exec "));
    } finally {
      rmSync(directory, { force: true, recursive: true });
      rmSync(workRoot, { force: true, recursive: true });
    }
  });

  it("utrwala outbox audytu poza /tmp i zabezpiecza katalog oraz marker", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain(
      'AUDIT_OUTBOX_DIR="$(realpath -m -- "$data_root")/backup-health/restore-drill-outbox/$INSTANCE_PROJECT_NAME"',
    );
    expect(wrapper).toContain('AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"');
    expect(wrapper).toContain('mkdir -p -- "$AUDIT_OUTBOX_DIR"');
    expect(wrapper).toContain('openSync(directory, "r")');
    expect(wrapper).toContain("fsyncSync(descriptor)");
    expect(wrapper).toContain('fsync_audit_outbox_dir "$AUDIT_OUTBOX_DIR"');
    expect(wrapper).not.toContain('"$SCRATCH_TMP_DIR"/pending-audit-*.json');
  });

  it("kończy zablokowany probe Dockera wraz z globalnym deadline", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-deadline-"));
    const deployDirectory = join(directory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join("/var/tmp", `predikta-restore-drill-deadline-${directory.split("/").at(-1)}`);
    const delayedMarker = join(directory, "delayed-child-marker");
    const childPidFile = join(directory, "child.pid");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { recursive: true, mode: 0o755 });
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      copyFileSync(restoreDrillComposeOverrideFile, join(deployDirectory, "compose.restore-drill.yaml"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=deadline-test",
          "DATA_ROOT=./volumes",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          "RESTORE_DRILL_WORKER_UID=1000",
          "RESTORE_DRILL_WORKER_GID=1000",
          "RESTORE_DRILL_TIMEOUT_SECONDS=2",
          "POSTGRES_PORT=5432",
          "JWT_EXPIRY=3600",
          "ADMINCORE_API_IMAGE=admincore-api:local",
          "BACKUP_ENCRYPTION_KEY=test-encryption-key",
          "BACKUP_SIGNING_KEY=test-signing-key",
          "S3_BACKUP_ENDPOINT=https://s3.example.test",
          "S3_BACKUP_BUCKET=backup-bucket",
          "S3_BACKUP_ACCESS_KEY=test-access-key",
          "S3_BACKUP_SECRET_KEY=test-secret-key",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "docker"),
        `#!/usr/bin/env bash
if [ "$1" = image ] && [ "$2" = inspect ]; then exec bash -c 'trap "" TERM INT HUP; (trap "" TERM INT HUP; printf "%s" "$BASHPID" > "$CHILD_PID_FILE"; sleep 3; : > "$CHILD_MARKER") & while :; do sleep 1; done'; fi
if [ "$1" = ps ] || [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const startedAt = Date.now();
      const result = spawnSync("bash", [script, "--confirm-scratch"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          TMPDIR: directory,
          CHILD_MARKER: delayedMarker,
          CHILD_PID_FILE: childPidFile,
        },
        timeout: 5_000,
      });

      expect(result.error).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(Date.now() - startedAt).toBeLessThan(4_000);
      expect(result.stderr).toContain("Brak lokalnego obrazu");
      expect(existsSync(childPidFile)).toBe(true);
      const childPid = Number(readFileSync(childPidFile, "utf8"));
      expect(() => process.kill(childPid, 0)).toThrow();
      spawnSync("sleep", ["4"]);
      expect(existsSync(delayedMarker)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
      rmSync(workRoot, { force: true, recursive: true });
    }
  });

  it("odrzuca niebezpieczne bazy katalogu roboczego bez ich mutowania", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-work-root-"));
    const projectDirectory = join(directory, "project");
    const deployDirectory = join(projectDirectory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const mutationLog = join(directory, "mutations.log");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(binDirectory, "chown"),
        `#!/usr/bin/env bash
printf 'chown %s\\n' "$*" >> "$MUTATION_LOG"
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "chmod"),
        `#!/usr/bin/env bash
printf 'chmod %s\\n' "$*" >> "$MUTATION_LOG"
`,
        { encoding: "utf8", mode: 0o755 },
      );

      for (const workRoot of ["/", "/opt", "/var", projectDirectory, join(deployDirectory, "data"), directory]) {
        writeFileSync(
          join(deployDirectory, ".env"),
          [
            "COMPOSE_PROJECT_NAME=work-root-test",
            "DATA_ROOT=./data",
            `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
            "RESTORE_DRILL_WORKER_UID=1000",
            "RESTORE_DRILL_WORKER_GID=1000",
            "RESTORE_DRILL_TIMEOUT_SECONDS=60",
          ].join("\n"),
          "utf8",
        );
        rmSync(mutationLog, { force: true });
        const result = spawnSync("bash", [script, "--confirm-scratch"], {
          encoding: "utf8",
          env: {
            ...process.env,
            MUTATION_LOG: mutationLog,
            PATH: `${binDirectory}:${process.env.PATH}`,
            TMPDIR: directory,
          },
        });

        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain("RESTORE_DRILL_WORK_ROOT");
        expect(existsSync(mutationLog) ? readFileSync(mutationLog, "utf8") : "").toBe("");
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("recovery akceptuje bezpieczną bazę katalogu roboczego i prywatny katalog instancji", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-recovery-root-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const workParent = join(workRoot, "recovery-test");
    const runDirectory = join(workParent, "run-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    const currentUid = process.getuid?.() ?? 1000;
    const currentGid = process.getgid?.() ?? 1000;
    const uid = currentUid || 1000;
    const gid = currentGid || 1000;

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(workParent, { mode: 0o700 });
      mkdirSync(runDirectory, { mode: 0o700 });
      if (currentUid === 0) {
        chownSync(workParent, uid, gid);
        chownSync(runDirectory, uid, gid);
      }
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=recovery-test",
          "DATA_ROOT=./data",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          `RESTORE_DRILL_WORKER_UID=${uid}`,
          `RESTORE_DRILL_WORKER_GID=${gid}`,
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "docker"),
        `#!/usr/bin/env bash
if [ "$1" = ps ] || [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = spawnSync("bash", [script, "--recover-scratch"], {
        encoding: "utf8",
        env: { ...process.env, PATH: `${binDirectory}:${process.env.PATH}`, TMPDIR: directory },
      });

      expect(result.status, result.stderr).toBe(0);
      expect(statSync(workRoot).mode & 0o777).toBe(0o755);
      expect(existsSync(workParent)).toBe(true);
      expect(existsSync(runDirectory)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przypina obrazy scratch do lokalnych digestów obrazu przed uruchomieniem", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");

    expect(wrapper).toContain("resolve_local_image_id");
    expect(wrapper).toContain("RESTORE_DRILL_API_IMAGE_ID");
    expect(wrapper).toContain("RESTORE_DRILL_POSTGRES_IMAGE_ID");
    expect(wrapper).toContain("docker image inspect --format '{{.Id}}'");
    expect(wrapper).toContain("docker inspect --format '{{.Image}}'");
    expect(scratchCompose).toContain("image: ${RESTORE_DRILL_POSTGRES_IMAGE_ID:?}");
    expect(scratchCompose).toContain("image: ${RESTORE_DRILL_API_IMAGE_ID:?}");
    expect(scratchCompose).not.toContain("    build:");
  });

  it("serializuje globalne inwarianty przed liczeniem pozostałych rekordów", () => {
    const migration = readFileSync(serializeGlobalSafetyGuardsMigration, "utf8");
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");
    const superAdminFunction = migration.slice(
      migration.indexOf("CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_loss()"),
      migration.indexOf("CREATE OR REPLACE FUNCTION public.prevent_last_auth_provider_disabled()"),
    );
    const authProviderFunction = migration.slice(
      migration.indexOf("CREATE OR REPLACE FUNCTION public.prevent_last_auth_provider_disabled()"),
    );

    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_loss()");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.prevent_last_auth_provider_disabled()");
    expect(migration).toContain("pg_advisory_xact_lock(84224001)");
    expect(migration).toContain("pg_advisory_xact_lock(84224002)");
    expect(migration).toContain("Nie można usunąć ostatniego super_admina");
    expect(migration).toContain("Nie można wyłączyć ostatniej aktywnej metody logowania");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = public");
    expect(superAdminFunction.match(/pg_advisory_xact_lock\(84224001\)/g)).toHaveLength(2);
    expect(authProviderFunction.match(/pg_advisory_xact_lock\(84224002\)/g)).toHaveLength(2);
    expect(verifier).toContain("pg_get_functiondef('public.prevent_last_super_admin_loss()'::regprocedure)");
    expect(verifier).toContain("pg_get_functiondef('public.prevent_last_auth_provider_disabled()'::regprocedure)");
  });

  it("rozwiązuje wszystkie interpolacje Compose z zaufanego deploy env i zapisuje je do pliku runu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const expectedRunValues = [
      "POSTGRES_PORT",
      "JWT_EXPIRY",
      "RESTORE_DRILL_API_IMAGE_ID",
      "RESTORE_DRILL_POSTGRES_IMAGE_ID",
      "RESTORE_DRILL_WORKER_UID",
      "RESTORE_DRILL_WORKER_GID",
      "RESTORE_DRILL_MAX_ARCHIVE_BYTES",
      "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES",
      "RESTORE_DRILL_MAX_ARCHIVE_FILES",
      "RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS",
      "RESTORE_DRILL_WORK_RESERVE_BYTES",
      "S3_BACKUP_REGION",
      "RESTORE_DRILL_PAYLOAD_TMPFS_BYTES",
    ];

    expect(wrapper).toContain("resolve_restore_drill_compose_inputs");
    expect(wrapper).toContain("resolve_trusted_config_value");
    for (const value of expectedRunValues) {
      expect(wrapper).toContain(`"${value}=$${value}"`);
    }
    expect(wrapper).not.toContain('ADMINCORE_API_IMAGE="$(resolve_config_value');
  });

  it("waliduje kontenery bieżącego runu po tym samym zbiorze etykiet co cleanup", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const currentRunResources = wrapper.slice(
      wrapper.indexOf("assert_current_run_resources()"),
      wrapper.indexOf("assert_resolved_compose_config()"),
    );
    const cleanupContainerFilter =
      'collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME" --filter "label=com.predikta.restore-drill.run=$RUN_ID"';

    expect(currentRunResources).toContain(cleanupContainerFilter);
    expect(currentRunResources).toContain(
      'collect_cleanup_resource_ids ids ps -aq --filter "name=${RUN_PROJECT}-restore-drill-"',
    );
    expect(currentRunResources).not.toContain(
      'label=com.docker.compose.project=$RUN_PROJECT" --filter "name=$RUN_PROJECT',
    );
  });

  it("waliduje renderowany Compose przed startem db oraz sprawdza marker przed fetcherem", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("assert_resolved_compose_config");
    expect(wrapper).toContain("config --format json");
    expect(wrapper).toContain("JSON.parse");
    expect(wrapper).toContain('"restore-drill-db", "restore-drill-fetcher", "restore-drill-runner"');
    expect(wrapper).toContain("restore-drill-payload");
    expect(wrapper).toContain("restore-drill-scratch");
    expect(wrapper).toContain("restore-drill-fetch");
    expect(wrapper).toContain("RESTORE_DRILL_EXPECTED_RUN_ID");
    expect(wrapper).toContain("RESTORE_DRILL_EXPECTED_PROJECT");
    expect(wrapper).toContain('volumes["restore-drill-postgres"]?.name');
    expect(wrapper).toContain('networks["restore-drill-scratch"]?.name');
    expect(wrapper).toContain('!hasRunLabels(volumes["restore-drill-postgres"])');
    expect(wrapper).toContain('!hasRunLabels(networks["restore-drill-scratch"])');
    expect(wrapper).toContain("(entry.read_only ?? false) === readOnly");
    expect(wrapper).toContain("fetcher.image !== expected.apiImage");
    expect(wrapper).toContain("runner.image !== expected.apiImage");
    expect(wrapper).toContain(
      "String(fetcher.environment?.RESTORE_DRILL_MAX_ARCHIVE_BYTES) !== expected.maxArchiveBytes",
    );
    expect(wrapper).toContain('volumes["restore-drill-payload"]?.driver_opts?.o');
    expect(wrapper).toContain("maxDecompressedBytes: process.env.RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES");
    expect(wrapper).toContain("maxArchiveFiles: process.env.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES");
    expect(wrapper).toContain("maxBackupAgeSeconds: process.env.RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS");
    expect(wrapper).toContain("workerUid: process.env.RESTORE_DRILL_EXPECTED_WORKER_UID");
    expect(wrapper).toContain("workerGid: process.env.RESTORE_DRILL_EXPECTED_WORKER_GID");
    expect(wrapper).toContain("fetcher.environment?.RESTORE_DRILL_MAX_DECOMPRESSED_BYTES");
    expect(wrapper).toContain("fetcher.environment?.RESTORE_DRILL_MAX_ARCHIVE_FILES");
    expect(wrapper).toContain("fetcher.environment?.RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS");
    expect(wrapper).toContain("fetcher.user !== `${expected.workerUid}:${expected.workerGid}`");
    expect(wrapper).toContain("runner.user !== `${expected.workerUid}:${expected.workerGid}`");
    expect(wrapper).toContain(
      'const payloadOptions = new Set(String(volumes["restore-drill-payload"]?.driver_opts?.o ?? "").split(","));',
    );
    expect(wrapper).toContain(
      'new Set([`size=${expected.payloadTmpfsBytes}`, "mode=0700", `uid=${expected.workerUid}`, `gid=${expected.workerGid}`, "noswap"])',
    );
    expect(wrapper).toContain("db.pids_limit !== 256");
    expect(wrapper).toContain("Number(db.mem_limit) !== 2147483648");
    expect(wrapper).toContain("db.cpus !== 2");
    expect(wrapper).toContain("fetcher.pids_limit !== 128");
    expect(wrapper).toContain("Number(fetcher.mem_limit) !== 805306368");
    expect(wrapper).toContain("fetcher.cpus !== 1");
    expect(wrapper).toContain("runner.pids_limit !== 128");
    expect(wrapper).toContain("Number(runner.mem_limit) !== 805306368");
    expect(wrapper).toContain("runner.cpus !== 1");
    expect(wrapper).toContain("assert_scratch_db_container");
    expect(wrapper).toContain("restore-drill-runner --check-db");
    expect(wrapper.indexOf("assert_resolved_compose_config")).toBeLessThan(
      wrapper.indexOf("up -d --wait --wait-timeout 120 restore-drill-db"),
    );
    expect(wrapper.indexOf("restore-drill-runner --check-db")).toBeLessThan(
      wrapper.indexOf("run --rm --no-deps restore-drill-fetcher"),
    );
  });

  it("montuje katalog roboczy wyłącznie do fetchera oraz sprawdza miejsce na dysku", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(scratchCompose).not.toContain("tmpfs:");
    expect(scratchCompose).toContain("${RESTORE_DRILL_WORK_DIR:?}:/work:rw");
    expect(scratchCompose).not.toContain("${RESTORE_DRILL_WORK_DIR:?}:/tmp:rw");
    expect(scratchCompose).not.toContain("${DATA_ROOT:-./volumes}:/tmp");
    expect(wrapper).toContain(
      'RESTORE_DRILL_WORK_ROOT="$(resolve_trusted_config_value "RESTORE_DRILL_WORK_ROOT" "/var/tmp/predikta-restore-drill")"',
    );
    expect(wrapper).toContain('[[ "$RESTORE_DRILL_WORK_ROOT" = /* ]]');
    expect(wrapper).toContain("RESTORE_DRILL_WORK_REQUIRED_BYTES");
    expect(wrapper).toContain("RESTORE_DRILL_MAX_ARCHIVE_BYTES");
    expect(wrapper).toContain("RESTORE_DRILL_MAX_DECOMPRESSED_BYTES");
    expect(wrapper).toContain("df --output=avail -B1");
  });

  it("usuwa podczas cleanupu i recovery wyłącznie zweryfikowane katalogi robocze drillu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("assert_verified_work_dirs");
    expect(wrapper).toContain('"$RESTORE_DRILL_WORK_ROOT/$INSTANCE_PROJECT_NAME"');
    expect(wrapper).toContain('"$WORK_PARENT/run-$RUN_ID"');
    expect(wrapper).toContain('rm -rf -- "$WORK_DIR"');
    expect(wrapper).toContain('"$WORK_PARENT"/run-*');
    expect(wrapper).toContain("Odmowa usunięcia niezweryfikowanego katalogu roboczego restore drillu");
  });

  it("sprawdza CLI archiwum przed pobraniem backupu przez workera", () => {
    const script = readFileSync(restoreDrillCronScript, "utf8");

    expect(script).toContain("CURRENT_STAGE=preflight");
    expect(script).toContain("[ -r /app/backup-archive-crypto.js ]");
    expect(script.indexOf("CURRENT_STAGE=preflight")).toBeLessThan(script.indexOf('LATEST_KEY="$(node'));
  });

  it("wymaga potwierdzenia scratch i nie uruchamia Compose bez niego", () => {
    expect(existsSync(runRestoreDrillScript)).toBe(true);

    if (!existsSync(runRestoreDrillScript)) return;
    const result = spawnSync("bash", [runRestoreDrillScript], { encoding: "utf8" });
    const source = readFileSync(runRestoreDrillScript, "utf8");

    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("usage: run-restore-drill.sh --confirm-scratch|--recover-scratch\n");
    expect(source).toContain("compose.restore-drill.yaml");
    expect(source).toContain("up -d --wait --wait-timeout 120 restore-drill-db");
    expect(source).toContain("run --rm --no-deps restore-drill-fetcher");
    expect(source).toContain("run --rm --no-deps restore-drill-runner");
    expect(source).toContain('docker compose --project-name "$RUN_PROJECT"');
    expect(source).toContain("trap finish_restore_drill EXIT");
  });

  it("sprawdza obsługę tmpfs noswap przed utworzeniem zasobów scratch", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("--tmpfs /tmp:rw,noexec,nosuid,noswap,size=16m");
    expect(wrapper).toContain("nie obsługuje opcji tmpfs noswap");
    expect(wrapper.indexOf('assert_admincore_archive_crypto_cli "$RESTORE_DRILL_API_IMAGE_ID"')).toBeLessThan(
      wrapper.indexOf("up -d --wait --wait-timeout 120 restore-drill-db"),
    );
  });

  it("odrzuca stary obraz API bez CLI odszyfrowywania przed utworzeniem zasobów scratch", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-preflight-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const dockerStub = join(binDirectory, "docker");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=preflight-test",
          "DATA_ROOT=./data",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          "RESTORE_DRILL_WORKER_UID=1000",
          "RESTORE_DRILL_WORKER_GID=1000",
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
          "POSTGRES_PORT=5432",
          "JWT_EXPIRY=3600",
          "ADMINCORE_API_IMAGE=admincore-api:local",
          "BACKUP_ENCRYPTION_KEY=test-encryption-key",
          "BACKUP_SIGNING_KEY=test-signing-key",
          "S3_BACKUP_ENDPOINT=https://s3.example.test",
          "S3_BACKUP_BUCKET=backup-bucket",
          "S3_BACKUP_ACCESS_KEY=test-access-key",
          "S3_BACKUP_SECRET_KEY=test-secret-key",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        dockerStub,
        `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = image ] && [ "$2" = inspect ]; then printf '%s\\n' 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; exit 0; fi
if [ "$1" = run ] && printf '%s' "$*" | grep -q 'test -r /app/backup-archive-crypto.js'; then exit 1; fi
if [ "$1" = run ]; then exit 0; fi
if [ "$1" = ps ] || [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = spawnSync("bash", [script, "--confirm-scratch"], {
        encoding: "utf8",
        env: {
          ...process.env,
          COMPOSE_PROJECT_NAME: "preflight-test",
          DOCKER_LOG: dockerLog,
          PATH: `${binDirectory}:${process.env.PATH}`,
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
        },
      });

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("backup-archive-crypto.js");
      expect(readFileSync(dockerLog, "utf8")).toContain("image inspect");
      expect(readFileSync(dockerLog, "utf8")).toContain("run");
      expect(readFileSync(dockerLog, "utf8")).not.toContain("compose");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przekazuje limit rozmiaru do każdego pobrania archiwum S3 restore", () => {
    const inspector = readFileSync(inspectRestoreSchemaFailureScript, "utf8");

    expect(inspector).toContain('--download "$archive_key" --out "$archive_path" --max-bytes');
    expect(inspector).toContain("RESTORE_DRILL_MAX_ARCHIVE_BYTES");
  });

  it("dokumentuje nadpisania środowiska oraz bezpieczne odzyskanie osieroconego scratch", () => {
    const readme = readFileSync(deployReadmeFile, "utf8");

    expect(readme).toContain("RESTORE_DRILL_ENABLED=true RESTORE_DRILL_ONCE=true");
    expect(readme).toContain("COMPOSE_PROJECT_NAME");
    expect(readme).toContain("--recover-scratch");
    expect(readme).toContain("osierocone");
  });

  it("wymaga poświadczeń audytu i zachowuje sukces dopiero po raporcie", () => {
    const source = readFileSync(restoreDrillCronScript, "utf8");

    expect(source).toContain('[ -n "${RESTORE_DRILL_REPORT_TOKEN:-}" ] || return 1');
    expect(source.indexOf("if ! report_http")).toBeLessThan(source.indexOf('drill_success_at "$(date +%s)"'));
    expect(source).toContain("run_scheduled_restore");
    expect(source).toContain("SCHEDULED_CHILD");
    expect(source).toContain("require_cmd setsid");
    expect(source).toContain('setsid bash "$0" --run-once');
    expect(source).toContain('if [ "${RESTORE_DRILL_ONCE:-false}" = "true" ]; then');
    expect(source).toContain('kill -TERM -- "-$SCHEDULED_CHILD"');
  });

  it("propaguje błąd cleanup przez jawną pułapkę EXIT", () => {
    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `source ${JSON.stringify(restoreDrillCronScript)}
cleanup() { return 1; }
trap 'on_exit' EXIT
exit 0`,
      ],
      { encoding: "utf8" },
    );

    expect(result.status).toBe(1);
  });

  it("przekazuje TERM do grupy restore drillu podczas oczekiwania schedulera", () => {
    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `source ${JSON.stringify(restoreDrillCronScript)}
setsid bash -c 'trap "exit 0" TERM; sleep 30' &
SCHEDULED_CHILD="$!"
trap 'handle_scheduler_signal 143' TERM
(sleep 0.1; kill -TERM "$$") &
wait "$SCHEDULED_CHILD"`,
      ],
      { encoding: "utf8", timeout: 3_000 },
    );

    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).toBe(143);
  });

  it("kończy scheduler po TERM podczas odległego oczekiwania bez osieroconego sleep", async () => {
    const now = new Date();
    const day = now.getUTCDate() < 14 ? "28" : "14";
    const scheduler = spawn("bash", [restoreDrillCronScript], {
      env: {
        ...process.env,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_DAY: day,
        RESTORE_DRILL_HOUR: "00",
        RESTORE_DRILL_MINUTE: "00",
        RESTORE_DRILL_CRON_TZ: "UTC",
      },
      stdio: "ignore",
    });
    const schedulerPid = scheduler.pid;
    let sleepPid: number | undefined;

    try {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const result = spawnSync("ps", ["-o", "pid=", "--ppid", String(schedulerPid)], { encoding: "utf8" });
        const pid = Number(result.stdout.trim());
        if (Number.isSafeInteger(pid) && pid > 0) {
          sleepPid = pid;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }

      expect(sleepPid).toBeDefined();
      const startedAt = Date.now();
      scheduler.kill("SIGTERM");
      const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null } | null>((resolve) => {
        const timeout = setTimeout(() => resolve(null), 1_500);
        scheduler.once("exit", (code, signal) => {
          clearTimeout(timeout);
          resolve({ code, signal });
        });
      });

      expect(Date.now() - startedAt).toBeLessThan(1_000);
      expect(exit).toEqual({ code: 143, signal: null });
      expect(() => process.kill(sleepPid!, 0)).toThrow();
    } finally {
      if (scheduler.exitCode === null && scheduler.signalCode === null) {
        scheduler.kill("SIGTERM");
        if (sleepPid) {
          try {
            process.kill(sleepPid, "SIGTERM");
          } catch {
            // Proces sleep mógł już zakończyć się razem ze schedulerem.
          }
        }
        await new Promise((resolve) => scheduler.once("exit", resolve));
      }
    }
  });

  it("fail-closed oznacza brak poświadczeń lub wyłączony raport audytowy", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-report-required-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
REPORT_ENABLED=false
true
cleanup`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_audit_last_result failed");
      expect(readFileSync(stateFile, "utf8")).toContain("drill_last_result failed");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("stosuje osobne kolejności kluczy podpisu i szyfrowania", () => {
    const source = readFileSync(restoreDrillCronScript, "utf8");

    expect(source).toContain('BACKUP_VERIFICATION_KEY="${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}"');
    expect(source).toContain(
      'BACKUP_DECRYPTION_KEY="${BACKUP_ENCRYPTION_KEY:-${BACKUP_SIGNING_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"',
    );
  });

  it("odrzuca fixture restore drillu z uszkodzonym HMAC", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-"));

    try {
      createRestoreFixture(directory);
      writeFileSync(join(directory, "signature.json"), '{"hmac_sha256":"0"}', "utf8");

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_validate_signature ${JSON.stringify(directory)} test-signing-key`,
        ],
        { encoding: "utf8" },
      );
      expect(result.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odczytuje tylko dozwolone record_counts z manifestu restore drillu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-"));

    try {
      createRestoreFixture(directory, "test-signing-key", { draw_results: 12, profiles: 3 });

      const result = runBackupHealthScript(`source ${JSON.stringify(restoreDrillGuardsLibrary)}
restore_drill_record_counts ${JSON.stringify(directory)}`);

      expect(result).toBe("draw_results\t12\ndraw_result_tiers\t0\nprofiles\t3\ndraw_games\t0\n");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("weryfikuje odtworzony scratch przez plik SQL bez interpolacji wewnątrz DO", () => {
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(verifier).toContain("CREATE TEMP TABLE restore_drill_expectations");
    expect(verifier).toContain("DO $$");
    expect(verifier.indexOf("CREATE TEMP TABLE restore_drill_expectations")).toBeLessThan(verifier.indexOf("DO $$"));
    expect(verifier).toContain("trg_prevent_last_super_admin_loss");
    expect(verifier).toContain("trg_prevent_last_auth_provider_disabled");
    expect(verifier).toContain("has_table_privilege('authenticated', 'public.audit_logs', 'INSERT')");
    expect(verifier).toContain("ARRAY['public', 'auth', 'storage', '_realtime', 'extensions', 'supabase_functions'");
    expect(verifier).toContain("'supabase_admin'");
    expect(verifier).toContain("'supabase_functions_admin'");
    expect(verifier).toContain("'pgbouncer'");
    expect(verifier).toContain("pg_has_role('authenticator', 'anon', 'member')");
    expect(verifier).toContain("ARRAY['anon', 'authenticated', 'service_role']");
    expect(verifier).toContain("has_schema_privilege(counted_table, 'public', 'USAGE')");
    expect(verifier).toContain("FOREACH required_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']");
    expect(verifier).toContain("has_table_privilege('supabase_auth_admin', 'auth.users', required_privilege)");
    expect(verifier).toContain("ARRAY['buckets', 'objects']");
    expect(verifier).toContain(
      "has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), required_privilege)",
    );
    expect(verifier).toContain(
      "'pg_graphql', 'pg_net', 'pg_stat_statements', 'pgcrypto', 'pgjwt', 'plpgsql', 'supabase_vault', 'uuid-ossp'",
    );
    expect(verifier).toContain("predikta.restore_drill_jwt_sha256");
    expect(verifier).toContain(
      "current_setting('predikta.restore_drill_run_id', true) IS DISTINCT FROM expected.run_id",
    );
    expect(verifier).toContain("current_setting('cron.database_name', true) IS DISTINCT FROM 'postgres'");
    expect(verifier).toContain("current_setting('cron.launch_active_jobs', true) IS DISTINCT FROM 'off'");
    expect(verifier).toContain("current_setting('predikta.restore_drill_jwt_sha256', true) IS NULL");
    expect(verifier).toContain(
      "coalesce(encode(digest(current_setting('app.settings.jwt_secret', true), 'sha256'), 'hex'), '') IS DISTINCT FROM current_setting('predikta.restore_drill_jwt_sha256', true)",
    );
    expect(verifier).toContain(
      "current_setting('predikta.restore_drill_jwt_sha256', true) IS DISTINCT FROM expected.jwt_sha256",
    );
    expect(verifier).toContain("current_setting('app.settings.jwt_exp', true) IS DISTINCT FROM expected.jwt_expiry");
    expect(verifier).toContain("migration_versions_sha256 text NOT NULL");
    expect(verifier).toContain("string_agg(version, E'\\n' ORDER BY version)");
    expect(verifier).toContain("restore_drill_migration_versions_mismatch");
    expect(verifier).toContain(
      "ARRAY['user_roles', 'permissions', 'role_permissions', 'app_settings', 'auth_providers', 'smtp_settings', 'webhooks', 'setting_history', 'audit_logs', 'profiles', 'notifications', 'user_draw_journal']",
    );
    expect(verifier).toContain("'permissions'");
    expect(verifier).toContain("Admins can read permissions");
    expect(verifier).toContain("Super admins can manage permissions");
    expect(verifier).toContain("'user_draw_journal', 'Users can CRUD own journal entries', '*', 'owner'");
    expect(verifier).toContain("restore_drill_critical_policy_public_or_anon");
    expect(verifier).toContain("restore_drill_critical_policy_contract_mismatch");
    expect(verifier).toContain("normalized_using text");
    expect(verifier).toContain("normalized_with_check text");
    expect(verifier).toContain("effective_check text");
    expect(verifier).toContain("using_matches boolean");
    expect(verifier).toContain("effective_check_matches boolean");
    expect(verifier).toContain("'user_id=auth.uid()'");
    expect(verifier).toContain("'(user_id=auth.uid())'");
    expect(verifier).toContain("'(user_id=auth.uid())oris_admin(auth.uid())'");
    expect(verifier).toContain("'((user_id=auth.uid())oris_admin(auth.uid()))'");
    const predicateMatcher = verifier.slice(
      verifier.indexOf("using_matches :="),
      verifier.indexOf("IF expected_policy.policy_command = 'r'"),
    );
    expect(predicateMatcher).not.toContain("'true'");
    expect(verifier).not.toContain("coalesce(pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck");
    expect(verifier).toContain("IF normalized_using = '' OR normalized_with_check <> '' THEN");
    expect(verifier).toContain(
      "effective_check := CASE WHEN normalized_with_check = '' THEN normalized_using ELSE normalized_with_check END",
    );
    expect(verifier).toContain(
      "IF expected_policy.policy_command IN ('w', '*') AND (NOT using_matches OR NOT effective_check_matches) THEN",
    );
    expect(verifier).toContain("restore_drill_service_role_bypass_missing");
    expect(verifier).toContain("SET LOCAL ROLE anon");
    expect(verifier).toContain("restore_drill_anon_access_allowed");
    expect(verifier).toContain("restore_drill_admin_journal_cross_user_allowed");
    expect(verifier).toContain("restore_drill_super_admin_access_denied");
    expect(verifier).toContain("restore_drill_regular_settings_mutation_allowed");
    expect(verifier).toContain("restore_drill_regular_auth_provider_mutation_allowed");
    expect(verifier).toContain("restore_drill_regular_smtp_mutation_allowed");
    expect(verifier).toContain("restore_drill_regular_webhook_mutation_allowed");
    expect(verifier).toContain("restore_drill_regular_permission_access_allowed");
    expect(verifier).toContain("restore_drill_regular_permission_mutation_allowed");
    expect(verifier).toContain("restore_drill_admin_permission_read_denied");
    expect(verifier).toContain("restore_drill_admin_permission_mutation_allowed");
    expect(verifier).toContain("restore_drill_admin_journal_cross_insert_allowed");
    expect(verifier).toContain("restore_drill_admin_journal_cross_update_allowed");
    expect(verifier).toContain("restore_drill_admin_journal_cross_delete_allowed");
    expect(verifier).toContain("restore_drill_super_admin_permission_mutation_denied");
    expect(verifier).toContain("restore_drill_super_admin_webhook_mutation_denied");
    expect(verifier).toContain("restore_drill_super_admin_auth_provider_mutation_denied");
    expect(verifier).toContain("restore_drill_rls_owner_change_allowed");
    expect(verifier).toContain("restore_drill_admin_journal_owner_change_allowed");
    expect(verifier).not.toContain("OR check_violation");
    expect(runner).toContain("expected_jwt_expiry");
    expect(runner).toContain('"count,latest_version,versions_sha256"');
    expect(runner).toContain("expected_migration_versions_sha256");
    expect(verifier).toContain("cron.launch_active_jobs");
    expect(verifier).toContain("user_draw_journal");
    expect(verifier).toContain("RAISE EXCEPTION 'restore_drill_");
    expect(runner).toContain("verification-expectations.json");
    expect(runner).toContain("archive_key_hash");
    expect(runner).not.toContain("verification_expectations_file");
    expect(runner).toContain("restore-drill-verify.sql");
    expect(runner).toContain("--no-psqlrc");
    expect(runner).toContain("stage=verify result=success");
    expect(runner).toContain("fail verify verification_failed");
  });

  it("uwzględnia końcową politykę insert notifications z kolejności migracji", () => {
    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/20260403104118_73590b81-45bf-46c5-871e-94a9ea30248d.sql"),
      "utf8",
    );

    expect(migration).toContain('DROP POLICY "System can insert notifications" ON public.notifications');
    expect(migration).toContain('CREATE POLICY "Admins or self can insert notifications"');
    expect(readFileSync(restoreDrillVerifierScript, "utf8")).toContain("Admins or self can insert notifications");
  });

  it("odbiera anon i authenticated bezpośredni INSERT do audytu bez naruszenia trusted paths", () => {
    const migration = readFileSync(revokeAuditInsertMigration, "utf8");

    expect(migration.trim()).toBe("REVOKE INSERT ON TABLE public.audit_logs FROM anon, authenticated;");
    expect(migration).not.toContain("service_role");
    expect(migration).not.toContain("FUNCTION");
  });

  it("odrzuca restore drill, gdy record_counts manifestu nie zgadzają się ze scratch DB", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-"));

    try {
      createRestoreFixture(directory, "test-signing-key", { draw_results: 12, profiles: 3 });
      runBackupHealthScript(`source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "tmp"))}
mkdir -p "$TMP_DIR"
psql_scratch() {
  case "$*" in
    *draw_results*) printf '%s\\n' 12 ;;
    *draw_result_tiers*) printf '%s\\n' 0 ;;
    *profiles*) printf '%s\\n' 3 ;;
    *draw_games*) printf '%s\\n' 0 ;;
  esac
}
restore_drill_verify_record_counts ${JSON.stringify(directory)}`);

      const mismatch = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "tmp"))}
mkdir -p "$TMP_DIR"
psql_scratch() { printf '%s\\n' 0; }
restore_drill_verify_record_counts ${JSON.stringify(directory)}`,
        ],
        { encoding: "utf8" },
      );
      expect(mismatch.status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("emituje i zapisuje zredagowaną diagnostykę błędu psql restore drillu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-diagnostic-"));
    const stateFile = join(directory, "backup-health.state");
    const archiveUrl = "postgresql://postgres:top-secret@db.internal:5432/postgres";
    const password = "top-secret";

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
: > "$TMP_DIR/schema.sql"
log() { printf '%s\\n' "$*"; }
psql_scratch() {
  printf '%s\\n' ${JSON.stringify(`psql:/private/archive/schema.sql:17: ERROR:  28P01: password ${password} failed for ${archiveUrl}`)} >&2
  return 3
}
if restore_drill_run_sql schema "$TMP_DIR/schema.sql"; then exit 1; fi
cat "\${BACKUP_HEALTH_FILE}.restore-diagnostic"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        "restore drill SQL failed (stage=schema sqlstate=28P01 psql_line=17 statement_kind=OTHER message=redacted)\n" +
          "stage=schema sqlstate=28P01 psql_line=17 statement_kind=OTHER message=redacted\n",
      );
      expect(result.stdout).not.toContain(password);
      expect(result.stdout).not.toContain(archiveUrl);
      expect(existsSync(join(directory, "private", "psql-stderr"))).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("klasyfikuje polecenie z błędnego wiersza schema.sql bez ujawniania jego treści", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-statement-kind-"));
    const stateFile = join(directory, "backup-health.state");
    const secret = "top-secret-schema-value";
    const url = "https://private.example.test/restore?token=top-secret-schema-value";

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
for line in $(seq 1 16); do printf '%s\\n' "-- padding $line"; done > "$TMP_DIR/schema.sql"
printf '%s\\n' ${JSON.stringify(`ALTER TABLE private.restore_secrets SET (note = '${secret}', endpoint = '${url}');`)} >> "$TMP_DIR/schema.sql"
log() { printf '%s\\n' "$*"; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:17: ERROR:  3F000: schema missing" >&2
  return 3
}
if restore_drill_run_sql schema "$TMP_DIR/schema.sql"; then exit 1; fi
cat "\${BACKUP_HEALTH_FILE}.restore-diagnostic"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        "restore drill SQL failed (stage=schema sqlstate=3F000 psql_line=17 statement_kind=ALTER message=redacted)\n" +
          "stage=schema sqlstate=3F000 psql_line=17 statement_kind=ALTER message=redacted\n",
      );
      expect(result.stdout).not.toContain(secret);
      expect(result.stdout).not.toContain(url);
      expect(result.stdout).not.toContain("private.restore_secrets");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("raportuje pierwszy niedozwolony błąd schema.sql po dozwolonym błędzie DROP", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-later-error-"));
    const stateFile = join(directory, "backup-health.state");
    const secret = "top-secret-create-value";

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'DROP SCHEMA "auth";' 'CREATE SCHEMA private_schema;' > "$TMP_DIR/schema.sql"
log() { printf '%s\\n' "$*"; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  3F000: schema auth does not exist" >&2
  printf '%s\\n' ${JSON.stringify(`psql:$TMP_DIR/schema.sql:2: ERROR:  42501: permission denied for ${secret}`)} >&2
}
if restore_drill_run_sql schema "$TMP_DIR/schema.sql"; then exit 1; fi
cat "\${BACKUP_HEALTH_FILE}.restore-diagnostic"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        "restore drill SQL failed (stage=schema sqlstate=42501 psql_line=2 statement_kind=CREATE message=redacted)\n" +
          "stage=schema sqlstate=42501 psql_line=2 statement_kind=CREATE message=redacted\n",
      );
      expect(result.stdout).not.toContain(secret);
      expect(result.stdout).not.toContain('DROP SCHEMA "auth"');
      expect(result.stdout).not.toContain("CREATE SCHEMA private_schema");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje wyłącznie błąd 3F000 z DROP podczas odtwarzania schematu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-clean-error-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'DROP SCHEMA "auth";' > "$TMP_DIR/schema.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  3F000: schema auth does not exist" >&2
  case " $* " in *" ON_ERROR_STOP=0 "*) return 0 ;; *) return 3 ;; esac
}
restore_drill_run_sql schema "$TMP_DIR/schema.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).not.toContain('DROP SCHEMA "auth"');
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("przypisuje błąd z wiersza kończącego DROP tylko do tego polecenia", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-drop-line-"));
    const schemaFile = join(directory, "schema.sql");
    const stderrFile = join(directory, "psql.stderr");

    try {
      writeFileSync(schemaFile, 'DROP SCHEMA "auth";\nCREATE SCHEMA auth;\n', "utf8");
      writeFileSync(stderrFile, `psql:${schemaFile}:1: ERROR:  3F000: schema auth does not exist\n`, "utf8");
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
restore_drill_clean_sql_errors_are_allowed ${JSON.stringify(schemaFile)} ${JSON.stringify(stderrFile)} true`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje dozwolony błąd DROP schematu także przy niezerowym kodzie psql", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-drop-exit-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'DROP SCHEMA "auth";' > "$TMP_DIR/schema.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  3F000: schema auth does not exist" >&2
  return 3
}
restore_drill_run_sql schema "$TMP_DIR/schema.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje błąd 42P01 wyłącznie dla DROP podczas odtwarzania schematu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-undefined-drop-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'DROP TABLE "auth"."instances";' > "$TMP_DIR/schema.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  42P01: relation auth.instances does not exist" >&2
  return 3
}
restore_drill_run_sql schema "$TMP_DIR/schema.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca błąd 3F000, gdy wskazane polecenie nie jest DROP", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-non-clean-error-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'CREATE TABLE auth.example (id integer);' > "$TMP_DIR/schema.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  3F000: schema auth does not exist" >&2
  case " $* " in *" ON_ERROR_STOP=0 "*) return 0 ;; *) return 3 ;; esac
}
restore_drill_run_sql schema "$TMP_DIR/schema.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(result.stdout).not.toContain("CREATE TABLE auth.example");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca niejednoznaczne przypisanie błędu do poleceń z jednego wiersza", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-ambiguous-error-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'DROP SCHEMA "auth"; CREATE TABLE auth.example (id integer);' > "$TMP_DIR/schema.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/schema.sql:1: ERROR:  3F000: schema auth does not exist" >&2
  case " $* " in *" ON_ERROR_STOP=0 "*) return 0 ;; *) return 3 ;; esac
}
restore_drill_run_sql schema "$TMP_DIR/schema.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(result.stdout).not.toContain('DROP SCHEMA "auth"');
      expect(result.stdout).not.toContain("CREATE TABLE auth.example");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("uruchamia wyłącznie schema.sql i data.sql przez psql -f", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-psql-file-"));
    const commandLog = join(directory, "psql.log");
    const schemaFile = join(directory, "schema.sql");
    const dataFile = join(directory, "data.sql");

    try {
      writeFileSync(schemaFile, 'DROP SCHEMA "auth";\n', "utf8");
      writeFileSync(dataFile, "INSERT INTO public.example VALUES (1);\n", "utf8");
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(directory)}
psql_scratch() { printf '%s\\n' "$*" >> ${JSON.stringify(commandLog)}; }
restore_drill_run_sql schema ${JSON.stringify(schemaFile)}
restore_drill_run_sql data ${JSON.stringify(dataFile)}`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(readFileSync(commandLog, "utf8")).toBe(
        `-v ON_ERROR_STOP=0 -v VERBOSITY=verbose -f ${schemaFile}\n` +
          `-v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f ${dataFile}\n`,
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("zawsze zatrzymuje data.sql na błędzie SQL", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-data-error-"));

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
TMP_DIR=${JSON.stringify(join(directory, "private"))}
mkdir -p "$TMP_DIR"
printf '%s\\n' 'INSERT INTO public.example VALUES (1);' > "$TMP_DIR/data.sql"
log() { :; }
psql_scratch() {
  printf '%s\\n' "psql:$TMP_DIR/data.sql:1: ERROR:  3F000: schema public does not exist" >&2
  case " $* " in *" ON_ERROR_STOP=1 "*) return 3 ;; *) return 0 ;; esac
}
restore_drill_run_sql data "$TMP_DIR/data.sql"`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(result.stdout).not.toContain("INSERT INTO public.example");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("raportuje status, archive key, etap i czas do domyślnego endpointu backendu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-report-"));
    const bodyFile = join(directory, "body.json");
    const headersFile = join(directory, "headers.txt");
    const urlFile = join(directory, "url.txt");

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
curl() {
  for argument in "$@"; do
    case "$argument" in http://*|https://*) printf '%s' "$argument" > ${JSON.stringify(urlFile)} ;; esac
  done
  while [ "$#" -gt 0 ]; do
    if [ "$1" = -H ]; then printf '%s\n' "$2" >> ${JSON.stringify(headersFile)}; fi
    if [ "$1" = -d ]; then printf '%s' "$2" > ${JSON.stringify(bodyFile)}; return 0; fi
    shift
  done
}
REPORT_ENABLED=true RESTORE_DRILL_REPORT_TOKEN=test-token BASE_API_URL=http://api.test report_http succeeded verify 42 backup-2026.tar.gz`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(readFileSync(urlFile, "utf8")).toBe("http://api.test/api/backups/drills/report");
      expect(readFileSync(headersFile, "utf8")).toContain("X-Restore-Drill-Token: test-token");
      expect(JSON.parse(readFileSync(bodyFile, "utf8"))).toEqual({
        status: "succeeded",
        archive_key: "backup-2026.tar.gz",
        stage: "verify",
        duration_ms: 42,
      });
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("sprząta wyłącznie literalną bazę scratch z FORCE i zachowuje pierwotny błąd", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-cleanup-"));
    const stateFile = join(directory, "backup-health.state");
    const commandLog = join(directory, "psql.log");

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
psql_admin() { printf '%s\\n' "$*" >> ${JSON.stringify(commandLog)}; return 1; }
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
DATABASE_CREATED=true
TMP_DIR=${JSON.stringify(join(directory, "plaintext"))}
mkdir -p "$TMP_DIR"
CURRENT_STAGE=signature
set +e
false
cleanup`,
        ],
        { encoding: "utf8", env: { ...process.env, RESTORE_DRILL_ENABLED: "false" } },
      );

      expect(result.status).not.toBe(0);
      expect(readFileSync(commandLog, "utf8")).toContain(
        "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);",
      );
      expect(existsSync(join(directory, "plaintext"))).toBe(false);
      const state = readFileSync(stateFile, "utf8");
      expect(state).toContain("drill_last_error_stage signature");
      expect(state).toContain("drill_cleanup_last_error_stage cleanup");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("oznacza drill jako nieudany, gdy raport audytowy nie zostanie dostarczony", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-audit-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillCronScript)}
BACKUP_HEALTH_FILE=${JSON.stringify(stateFile)}
REPORT_ENABLED=true
RESTORE_DRILL_REPORT_TOKEN=test-token
curl() { return 1; }
true
cleanup`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_audit_last_result failed");
      expect(readFileSync(stateFile, "utf8")).toContain("drill_last_result failed");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("wymaga jawnego opt-in i pełnej weryfikacji archiwum restore drillu", () => {
    const source = readFileSync(restoreDrillCronScript, "utf8");
    const guardSource = readFileSync(restoreDrillGuardsLibrary, "utf8");

    expect(source).toContain('${RESTORE_DRILL_ENABLED:-false}" != "true"');
    expect(source).toContain("trap on_exit EXIT");
    expect(source).toContain("DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE)");
    expect(source).toContain("drill_last_attempt_at");
    expect(source).toContain("report_http");
    expect(source).toContain("${BASE_API_URL:-http://admincore-api:8787}/api/backups/drills/report");
    expect(source).not.toContain("RESTORE_DRILL_REPORT_ENDPOINT");
    expect(source).toContain("information_schema.tables");
    expect(source).toContain("restore_drill_record_counts");
    expect(source).not.toContain("backup_auth_mint_jwt");
    expect(source).toContain("drill_audit_last_result");
    expect(source).toContain("handle_signal");
    for (const requiredFile of [
      "manifest.json",
      "signature.json",
      "checksums.json",
      "roles.sql",
      "schema.sql",
      "data.sql",
    ]) {
      expect(guardSource).toContain(requiredFile);
    }
    expect(source).toContain("--latest-key");
    expect(source).toContain("--download");
  });

  it("sprawdza integralność roles.sql, ale nigdy go nie wykonuje", () => {
    const source = readFileSync(restoreDrillCronScript, "utf8");
    const guardSource = readFileSync(restoreDrillGuardsLibrary, "utf8");

    expect(guardSource).toContain('"roles.sql"');
    expect(source).not.toContain('restore_drill_run_sql roles "$RESTORE_DIR/roles.sql"');
    expect(source).toContain('restore_drill_run_sql schema "$RESTORE_DIR/schema.sql"');
    expect(source).toContain('restore_drill_run_sql data "$RESTORE_DIR/data.sql"');
  });

  it("przywraca dump przez pg_restore bez tworzenia ani usuwania bazy", () => {
    const source = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(source).toContain("pg_restore");
    expect(source).toContain("--clean");
    expect(source).toContain("--if-exists");
    expect(source).toContain("--exit-on-error");
    expect(source).toContain("--no-owner");
    expect(source).not.toContain("DROP DATABASE");
    expect(source).not.toContain("CREATE DATABASE");
  });

  it("ogranicza zasoby workera restore i nie przekazuje mu produkcyjnego DSN", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const worker = scratchCompose.slice(
      scratchCompose.indexOf("  restore-drill-runner:"),
      scratchCompose.indexOf("\nnetworks:", scratchCompose.indexOf("  restore-drill-runner:")),
    );

    expect(worker).toContain("pids_limit:");
    expect(worker).toContain("mem_limit:");
    expect(worker).toContain("cpus:");
    expect(worker).toContain("read_only: true");
    expect(worker).not.toContain("tmpfs:");
    expect(worker).not.toContain("RESTORE_DRILL_WORK_DIR");
    expect(worker).toContain("RESTORE_DRILL_WORKER_UID");
    expect(worker).not.toContain("POSTGRES_PASSWORD_URI");
  });

  it("integruje stan backupu z cronem i monitoringiem stacka", () => {
    expect(readFileSync(backupCronScript, "utf8")).toContain("backup_health_set");

    const healthScript = readFileSync(stackHealthScript, "utf8");
    expect(healthScript).toContain("BACKUP_MAX_AGE_SECONDS");
    expect(healthScript).toContain("BACKUP_OFFSITE_MAX_AGE_SECONDS");
    expect(healthScript).toContain("RESTORE_DRILL_MAX_AGE_SECONDS");
  });

  it("inicjalizuje dedykowany katalog stanu backupu dla UID i GID node", () => {
    const compose = readFileSync(composeFile, "utf8");
    const initService = compose.slice(compose.indexOf("  backup-health-init:"), compose.indexOf("  backup-nightly:"));
    const backupWorker = compose.slice(compose.indexOf("  backup-nightly:"), compose.indexOf("  draws-sync-nightly:"));

    expect(initService).toContain('user: "0:0"');
    expect(initService).toContain("cap_drop:");
    expect(initService).toContain("chown 1000:1000 /app/ops-logs");
    expect(initService).toContain("${DATA_ROOT:-./volumes}/backup-health:/app/ops-logs");
    expect(backupWorker).toContain("condition: service_completed_successfully");
    expect(backupWorker).toContain("${DATA_ROOT:-./volumes}/backup-health:/app/ops-logs");
    expect(backupWorker).not.toContain("${DATA_ROOT:-./volumes}/logs:/app/ops-logs");
  });

  it("odrzuca częściową konfigurację S3 bez zapisu sukcesu off-site", () => {
    const backupScript = readFileSync(backupCronScript, "utf8");

    expect(backupScript).toContain("s3_configuration_state");
    expect(backupScript).toContain("S3_BACKUP_ENDPOINT");
    expect(backupScript).toContain("S3_BACKUP_BUCKET");
    expect(backupScript).toContain("partial)");
    expect(backupScript).toContain("offsite_last_error_stage unknown");
  });

  it("pomija kontrolę off-site bez jego statusu i alarmuje osobno o bieżącym błędzie", () => {
    const healthScript = readFileSync(stackHealthScript, "utf8");

    expect(healthScript).toMatch(/success\)[\s\S]*failed\)/);
    expect(healthScript).toContain("check_backup_failure");
    expect(healthScript).toContain('throttle_key="alerted:backup-${kind}-failed"');
    expect(healthScript).toContain("backup_health_safe_value");
  });

  it("pomija wyłącznie pomyślnie zakończony init stanu backupu", () => {
    const healthScript = readFileSync(stackHealthScript, "utf8");

    expect(healthScript).toContain("com.docker.compose.service");
    expect(healthScript).toContain('${state}" = "exited"');
    expect(healthScript).toContain('${service_name}" = "backup-health-init"');
    expect(healthScript).toContain('${exit_code}" = "0"');
    expect(healthScript).toContain('state_set "alerted:${name}" "0"');
    expect(healthScript).toContain("continue");
  });

  it("przekazuje region S3 do workera backupu", () => {
    const compose = readFileSync(composeFile, "utf8");
    const backupWorker = compose.slice(compose.indexOf("  backup-nightly:"), compose.indexOf("  draws-sync-nightly:"));

    expect(backupWorker).toContain('S3_BACKUP_REGION: "${S3_BACKUP_REGION:-us-east-1}"');
  });

  it("zapisuje stan atomowo przez plik tymczasowy", () => {
    const source = readFileSync(backupHealthLibrary, "utf8");

    expect(source).toContain('flock -x "$lock_fd"');
    expect(source).toContain('mktemp "$(dirname "$file")/.${file##*/}.tmp.XXXXXX"');
    expect(source).toContain('mv "$tmp" "$file"');
  });

  it("zapisuje czas lokalnego sukcesu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} local_success_at 2026-08-19T02:30:00Z`);

      expect(readFileSync(stateFile, "utf8")).toBe("local_success_at 2026-08-19T02:30:00Z\n");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("normalizuje nowe linie przed zapisem stanu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} upload $'upload\\nsecret'`);

      expect(readFileSync(stateFile, "utf8")).toBe("upload redacted\n");
      expect(readFileSync(stateFile, "utf8")).not.toContain("secret");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("redaguje identyfikator dostępu AWS", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} upload AKIAIOSFODNN7EXAMPLE`);

      const state = readFileSync(stateFile, "utf8");
      expect(state).toBe("upload redacted\n");
      expect(state).not.toContain("AKIA");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("zachowuje wszystkie klucze podczas równoległych zapisów", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");
    const writes = Array.from(
      { length: 16 },
      (_, index) => `backup_health_set ${JSON.stringify(stateFile)} worker_${index}_last_result success &`,
    ).join("\n");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
${writes}
wait`);

      const entries = readFileSync(stateFile, "utf8").trim().split("\n");
      expect(entries).toHaveLength(16);
      expect(entries).toEqual(
        expect.arrayContaining(Array.from({ length: 16 }, (_, index) => `worker_${index}_last_result success`)),
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("tworzy stan i plik blokady z trybem 0600", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} local_success_at 2026-08-19T02:30:00Z`);

      expect(statSync(stateFile).mode & 0o777).toBe(0o600);
      expect(statSync(`${stateFile}.lock`).mode & 0o777).toBe(0o600);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("wskazuje stan przeterminowany dla nieprawidłowych timestampów", () => {
    const result = runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
if backup_health_is_stale 100 80 30; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 80 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 '' 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 invalid 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 080 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 9223372036854775808 80 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 9223372036854775808 10; then echo stale; else echo fresh; fi
if backup_health_is_stale 100 80 9223372036854775808; then echo stale; else echo fresh; fi`);

    expect(result).toBe("fresh\nstale\nstale\nstale\nstale\nstale\nstale\nstale\n");
  });

  it("redaguje numeryczną wartość etapu błędu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} local_last_error_stage 123456789
backup_health_set ${JSON.stringify(stateFile)} local_last_result success
backup_health_set ${JSON.stringify(stateFile)} drill_last_stage checksums`);

      expect(readFileSync(stateFile, "utf8")).toBe(
        "local_last_error_stage redacted\nlocal_last_result success\ndrill_last_stage checksums\n",
      );
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca klucze poza dozwolonym formatem", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");

    try {
      const result = runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
if backup_health_set ${JSON.stringify(stateFile)} '.*' success 2>/dev/null; then echo accepted; else echo rejected; fi`);

      expect(result).toBe("rejected\n");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});

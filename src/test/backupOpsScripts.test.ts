import { createHash, createHmac, randomBytes } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  chownSync,
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const backupHealthLibrary = join(process.cwd(), "deploy/scripts/lib/backup-health.sh");
const backupCronScript = join(process.cwd(), "deploy/scripts/backup-cron.sh");
const restoreDrillGuardsLibrary = join(process.cwd(), "deploy/scripts/lib/restore-drill-guards.sh");
const restoreDrillCronScript = join(process.cwd(), "deploy/scripts/restore-drill-cron.sh");
const restoreDrillFetcherScript = join(process.cwd(), "deploy/scripts/restore-drill-fetcher.sh");
const restoreDrillRunnerScript = join(process.cwd(), "deploy/scripts/restore-drill-runner.sh");
const pgRestoreDiagnosticParser = join(process.cwd(), "deploy/scripts/lib/pg-restore-diagnostic-parser.mjs");
const restoreDrillTocFilter = join(process.cwd(), "deploy/scripts/lib/restore-drill-toc-filter.mjs");
const restoreDrillBootstrapScript = join(process.cwd(), "deploy/scripts/lib/restore-drill-bootstrap.sql");
const restoreDrillTechnicalAclScript = join(process.cwd(), "deploy/scripts/lib/restore-drill-technical-acl.sql");
const restoreDrillTechnicalAclVerifierScript = join(
  process.cwd(),
  "deploy/scripts/lib/restore-drill-technical-acl-verify.sql",
);
const restoreDrillVerifierScript = join(process.cwd(), "deploy/scripts/lib/restore-drill-verify.sql");
const restoreDrillVerifyDiagnosticParser = join(
  process.cwd(),
  "deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs",
);
const restoreDrillTechnicalAclDiagnosticParser = join(
  process.cwd(),
  "deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs",
);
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
const restoreDrillComposeGuard = join(process.cwd(), "deploy/scripts/lib/restore-drill-compose-guard.mjs");
const restoreDrillBundleManifest = join(process.cwd(), "deploy/scripts/lib/restore-drill-bundle.manifest.json");
const restoreDrillBundleVerifier = join(process.cwd(), "deploy/scripts/lib/restore-drill-bundle-verify.mjs");
const ciWorkflow = join(process.cwd(), ".github/workflows/ci.yml");
const restoreDrillTrustRootDockerfile = join(process.cwd(), "deploy/test-images/restore-drill-trust-root/Dockerfile");
const restoreDrillTrustRootEntrypoint = join(
  process.cwd(),
  "deploy/test-images/restore-drill-trust-root/entrypoint.sh",
);
const restoreDrillTrustRootLauncher = join(process.cwd(), "deploy/test-images/restore-drill-trust-root/launcher.sh");
const scratchDbReadyHealthcheckCommand =
  "psql -X --no-psqlrc -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -tAc \"SELECT CASE WHEN (SELECT count(*) FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin')) = 3 AND EXISTS (SELECT 1 FROM pg_database WHERE datname = '_supabase') AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = '_realtime') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin' AND rolsuper) THEN 1 ELSE 0 END\" 2>/dev/null | grep -qx 1";
const envExampleFile = join(process.cwd(), "deploy/.env.example");
const envTemplateFile = join(process.cwd(), "deploy/.env.template");
const deployReadmeFile = join(process.cwd(), "deploy/README.md");
const projectMigrationsDirectory = join(process.cwd(), "supabase/migrations");
const isolatedPostgresRestoreDesign = join(
  process.cwd(),
  "docs/superpowers/specs/2026-08-23-isolated-postgres-restore-design.md",
);

function createRestoreDrillBundleFixture(projectRoot: string) {
  const wrapper = join(projectRoot, "deploy", "scripts", "run-restore-drill.sh");
  const libraryDirectory = join(projectRoot, "deploy", "scripts", "lib");
  mkdirSync(libraryDirectory, { recursive: true });
  const manifest = JSON.parse(readFileSync(restoreDrillBundleManifest, "utf8")) as {
    version: number;
    files: Array<{ path: string; max_bytes: number }>;
  };

  for (const file of manifest.files) {
    const target = join(projectRoot, file.path);
    if (!existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(process.cwd(), file.path), target);
    }
  }
  if (!existsSync(join(libraryDirectory, "backup-health.sh"))) {
    copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
  }

  let wrapperSource = readFileSync(wrapper, "utf8");
  for (const [name, path] of [
    ["RESTORE_DRILL_TRUSTED_BACKUP_HEALTH_SHA256", backupHealthLibrary],
    ["RESTORE_DRILL_TRUSTED_BUNDLE_VERIFIER_SHA256", restoreDrillBundleVerifier],
  ]) {
    const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
    const expression = new RegExp(`(readonly ${name}=')[a-f0-9]{64}(')`);
    expect(wrapperSource).toMatch(expression);
    wrapperSource = wrapperSource.replace(expression, `$1${hash}$2`);
  }
  writeFileSync(wrapper, wrapperSource, { encoding: "utf8", mode: 0o755 });

  writeFileSync(
    join(libraryDirectory, "restore-drill-bundle.manifest.json"),
    JSON.stringify({
      version: manifest.version,
      files: manifest.files.map((file) => ({
        ...file,
        sha256: createHash("sha256")
          .update(readFileSync(join(projectRoot, file.path)))
          .digest("hex"),
      })),
    }),
    { encoding: "utf8", mode: 0o644 },
  );
}

type TrustedRestoreFixtureResult = {
  status: number;
  stdout: string;
  stderr: string;
  inspect: {
    Config: { User?: string };
    HostConfig: {
      CapAdd?: string[];
      CapDrop?: string[];
      Memory?: number;
      NanoCpus?: number;
      NetworkMode?: string;
      PidsLimit?: number;
      SecurityOpt?: string[];
    };
    Image: string;
    Mounts: Array<{ Destination: string; RW: boolean }>;
  };
};

const TRUSTED_FIXTURE_POST_DROP_MOCK_TARGETS = new Set([
  "/usr/bin/date",
  "/usr/bin/docker",
  "/usr/bin/mv",
  "/usr/bin/rm",
  "/usr/bin/sleep",
  "/usr/bin/timeout",
]);

type TrustedRestoreFixtureOptions = {
  sourceDirectory: string;
  caseDirectory: string;
  systemMocks?: Record<string, string>;
  mockEnvironment?: Record<string, string | undefined>;
  arguments?: "--confirm-scratch" | "--recover-scratch";
};

type RestoreFixtureSpawnResult = {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
  signal: NodeJS.Signals | null;
};

function runTrustedRestoreFixture(options: TrustedRestoreFixtureOptions): TrustedRestoreFixtureResult | undefined {
  for (const target of Object.keys(options.systemMocks ?? {})) {
    if (!TRUSTED_FIXTURE_POST_DROP_MOCK_TARGETS.has(target)) {
      throw new Error(`invalid trusted fixture system mock target: ${target}`);
    }
  }

  const imageId = process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID;
  if (!imageId) {
    if (process.env.CI === "true") throw new Error("PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID is required in CI");
    return undefined;
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) {
    throw new Error("PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID must be a local immutable image ID");
  }
  const imageInspection = spawnSync("docker", ["image", "inspect", "--format", "{{.Id}}", imageId], {
    encoding: "utf8",
  });
  if (imageInspection.status !== 0 || imageInspection.stdout.trim() !== imageId) {
    throw new Error(`PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID is not available locally: ${imageId}`);
  }

  const testUid = process.getuid?.() === 0 ? 65_534 : (process.getuid?.() ?? 1_000);
  const testGid = process.getgid?.() === 0 ? 65_534 : (process.getgid?.() ?? 1_000);
  const casePath = resolve(options.caseDirectory);
  if (
    dirname(casePath) !== resolve(tmpdir()) ||
    realpathSync(casePath) !== join(realpathSync(tmpdir()), basename(casePath)) ||
    !/^predikta-(restore-drill-|trusted-restore-)/.test(basename(casePath))
  ) {
    throw new Error("trusted fixture case must be a temporary test directory");
  }
  const sourceFixtureDirectory = resolve(options.sourceDirectory);
  if (!relative(process.cwd(), sourceFixtureDirectory).startsWith("..")) {
    throw new Error("trusted fixture source must not be the checkout");
  }
  createRestoreDrillBundleFixture(sourceFixtureDirectory);

  const sourceStage = mkdtempSync(join(tmpdir(), "predikta-trusted-restore-source-"));
  const sourcePath = join(sourceStage, "source");
  if (sourcePath.startsWith(casePath)) {
    rmSync(sourceStage, { force: true, recursive: true });
    throw new Error("trusted fixture source and case must be disjoint");
  }
  // Only the synthetic bundle is visible during privileged setup. State and mocks stay in /case.
  const bundle = JSON.parse(readFileSync(restoreDrillBundleManifest, "utf8")) as { files: { path: string }[] };
  for (const path of [
    ...bundle.files.map((file) => file.path),
    "deploy/scripts/lib/backup-health.sh",
    "deploy/scripts/lib/restore-drill-bundle.manifest.json",
  ]) {
    if (!path.startsWith("deploy/") || path.split("/").includes("..")) throw new Error("unsafe fixture path");
    const src = join(sourceFixtureDirectory, path);
    if (
      !lstatSync(src).isFile() ||
      relative(realpathSync(sourceFixtureDirectory), realpathSync(src)).startsWith("..")
    ) {
      throw new Error("fixture requires local regular files");
    }
    const dest = join(sourcePath, path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    chmodSync(dest, 0o644);
  }

  const sourceEnvFile = join(sourceFixtureDirectory, "deploy", ".env");
  const envFile = join(sourcePath, "deploy", ".env");

  if (existsSync(sourceEnvFile)) {
    const containerPath = (value: string, allowContainerPath = false) => {
      const hostPath = value.startsWith("/case/")
        ? join(casePath, value.slice("/case/".length))
        : resolve(dirname(sourceEnvFile), value);
      const valueRelativeToCase = relative(casePath, hostPath);
      if (valueRelativeToCase.startsWith("..")) {
        if (allowContainerPath) return value;
        throw new Error(`trusted fixture path must be contained in case directory: ${value}`);
      }

      return `/case/${valueRelativeToCase}`;
    };
    const environment = readFileSync(sourceEnvFile, "utf8")
      .replace(/^DATA_ROOT=(.+)$/m, (_match, value: string) => `DATA_ROOT=${containerPath(value)}`)
      .replace(
        /^RESTORE_DRILL_WORK_ROOT=(.+)$/m,
        (_match, value: string) => `RESTORE_DRILL_WORK_ROOT=${containerPath(value, true)}`,
      )
      .replace(/^RESTORE_DRILL_WORKER_UID=.+$/m, `RESTORE_DRILL_WORKER_UID=${testUid}`)
      .replace(/^RESTORE_DRILL_WORKER_GID=.+$/m, `RESTORE_DRILL_WORKER_GID=${testGid}`);
    // Synthetic archives are tiny. Avoid relying on 40+ GiB free on the test host.
    const fixtureLimits = [
      "RESTORE_DRILL_MAX_ARCHIVE_BYTES=10485760",
      "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES=20971520",
      "RESTORE_DRILL_WORK_RESERVE_BYTES=10485760",
      "RESTORE_DRILL_PAYLOAD_TMPFS_BYTES=33554432",
      "RESTORE_DRILL_POSTGRES_TMPFS_BYTES=67108864",
    ].filter((line) => !environment.split("\n").some((v) => v.startsWith(line.split("=")[0] + "=")));
    writeFileSync(envFile, [environment, ...fixtureLimits].join("\n"), { encoding: "utf8", mode: 0o644 });
    chmodSync(envFile, 0o644);
  }
  // The production launcher discards TMPDIR. Keep its actual /tmp visible for cleanup checks.
  const scratchPath = join(casePath, ".scratch");
  mkdirSync(scratchPath, { recursive: true, mode: 0o700 });
  if (process.getuid?.() === 0) {
    // Limit ownership changes to synthetic data. Never follow links out of the case.
    const giveToWorker = (path: string) => {
      const st = lstatSync(path);
      if (st.isSymbolicLink()) return;
      if (st.isDirectory()) {
        for (const name of readdirSync(path)) giveToWorker(join(path, name));
      }
      if (st.uid === 0 && (st.isDirectory() || st.nlink === 1)) chownSync(path, testUid, testGid);
    };
    giveToWorker(casePath);
  }

  const runId = randomBytes(16).toString("hex");
  const label = `com.predikta.test.restore-fixture=${runId}`;
  const stdoutFile = join(casePath, ".restore-drill-stdout");
  const stderrFile = join(casePath, ".restore-drill-stderr");
  const mockDirectory = join(casePath, ".trusted-system-mocks");
  const mockEnvironmentFile = join(casePath, ".trusted-system-mocks.env");
  mkdirSync(mockDirectory, { recursive: true });
  const mountArguments: string[] = [
    "--mount",
    `type=bind,src=${sourcePath},dst=/source,readonly`,
    "--mount",
    `type=bind,src=${casePath},dst=/case`,
    "--mount",
    `type=bind,src=${scratchPath},dst=/tmp`,
  ];

  {
    writeFileSync(
      mockEnvironmentFile,
      Object.entries({ ...options.mockEnvironment, TEST_UID: String(testUid) } as Record<string, string | undefined>)
        .filter((entry): entry is [string, string] => entry[1] !== undefined)
        .filter(([key]) => key !== "PATH" && /^[A-Z_][A-Z_0-9]*$/.test(key))
        .map(([key, value]) => `export ${key}='${value.replace(/'/g, "'\\''")}'`)
        .join("\n"),
      { encoding: "utf8", mode: 0o600 },
    );
    chmodSync(mockEnvironmentFile, 0o644);
  }

  for (const [target, mock] of Object.entries(options.systemMocks ?? {})) {
    const mockRelativeToCase = relative(casePath, mock);
    if (mockRelativeToCase.startsWith("..")) {
      throw new Error(`trusted fixture system mock must be contained in case directory: ${mock}`);
    }
    const bridge = join(mockDirectory, target.split("/").at(-1)!);
    writeFileSync(
      bridge,
      `#!/bin/sh\nif [ -r /case/${mockEnvironmentFile.split("/").at(-1)} ]; then . /case/${mockEnvironmentFile.split("/").at(-1)}; fi\nexec /case/${mockRelativeToCase} "$@"\n`,
      { encoding: "utf8", mode: 0o755 },
    );
    mountArguments.push("--mount", `type=bind,src=${bridge},dst=${target},readonly`);
  }
  mountArguments.push("--mount", `type=bind,src=${mockDirectory},dst=/mocks,readonly`);

  let containerId = "";
  try {
    const launched = spawnSync(
      "docker",
      [
        "run",
        "-d",
        "--pull=never",
        "--network=none",
        "--cap-drop=ALL",
        "--cap-add=SETUID",
        "--cap-add=SETGID",
        "--security-opt=no-new-privileges",
        "--pids-limit=128",
        "--memory=256m",
        "--cpus=1",
        "--label",
        label,
        "--tmpfs",
        "/fixture:rw,exec,size=64m,mode=0755",
        ...mountArguments,
        "-e",
        `TEST_UID=${testUid}`,
        "-e",
        `TEST_GID=${testGid}`,
        "-e",
        `WRAPPER_ARGS=${options.arguments ?? "--recover-scratch"}`,
        "-e",
        `COMPOSE_PROJECT_NAME=${options.mockEnvironment?.COMPOSE_PROJECT_NAME ?? ""}`,
        "-e",
        `RESTORE_DRILL_ENABLED=${options.mockEnvironment?.RESTORE_DRILL_ENABLED === "false" ? "false" : "true"}`,
        imageId,
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    containerId = launched.stdout.trim();
    expect(launched.error, launched.stderr).toBeUndefined();
    expect(launched.status, launched.stderr).toBe(0);
    expect(containerId).toMatch(/^[a-f0-9]{64}$/);

    const inspection = spawnSync("docker", ["inspect", containerId], { encoding: "utf8", timeout: 15_000 });
    expect(inspection.status, inspection.stderr).toBe(0);
    const inspect = JSON.parse(inspection.stdout)[0] as TrustedRestoreFixtureResult["inspect"] & {
      Config: { Labels?: Record<string, string>; User?: string };
    };
    expect(inspect.Image).toBe(imageId);
    expect(inspect.Config.Labels?.["com.predikta.test.restore-fixture"]).toBe(runId);
    expect(inspect.HostConfig.NetworkMode).toBe("none");
    expect(inspect.HostConfig.CapAdd?.map((v) => v.replace(/^CAP_/, "")).sort()).toEqual(["SETGID", "SETUID"]);
    expect(inspect.HostConfig.CapDrop).toContain("ALL");
    expect(inspect.HostConfig.SecurityOpt).toContain("no-new-privileges");
    expect(inspect.HostConfig.PidsLimit).toBe(128);
    expect(inspect.HostConfig.Memory).toBe(256 * 1024 * 1024);
    expect(inspect.HostConfig.NanoCpus).toBe(1_000_000_000);
    expect(inspect.Mounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Destination: "/source", RW: false }),
        expect.objectContaining({ Destination: "/case", RW: true }),
        expect.objectContaining({ Destination: "/mocks", RW: false }),
      ]),
    );

    const waited = spawnSync("docker", ["wait", containerId], { encoding: "utf8", timeout: 60_000 });
    expect(waited.status, waited.stderr).toBe(0);
    return {
      status: Number(waited.stdout.trim()),
      stdout: readFileSync(stdoutFile, "utf8"),
      stderr: readFileSync(stderrFile, "utf8"),
      inspect,
    };
  } finally {
    if (containerId) {
      const verify = spawnSync("docker", ["inspect", containerId], { encoding: "utf8", timeout: 15_000 });
      if (verify.status === 0) {
        const inspect = JSON.parse(verify.stdout)[0] as TrustedRestoreFixtureResult["inspect"] & {
          Config: { Labels?: Record<string, string> };
        };
        expect(inspect.Image).toBe(imageId);
        expect(inspect.Config.Labels?.["com.predikta.test.restore-fixture"]).toBe(runId);
        expect(inspect.HostConfig.NetworkMode).toBe("none");
        expect(inspect.HostConfig.CapAdd?.map((v) => v.replace(/^CAP_/, "")).sort()).toEqual(["SETGID", "SETUID"]);
        expect(inspect.HostConfig.CapDrop).toContain("ALL");
        expect(inspect.HostConfig.SecurityOpt).toContain("no-new-privileges");
        expect(inspect.HostConfig.PidsLimit).toBe(128);
        expect(inspect.HostConfig.Memory).toBe(256 * 1024 * 1024);
        expect(inspect.HostConfig.NanoCpus).toBe(1_000_000_000);
        expect(inspect.Mounts).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ Destination: "/source", RW: false }),
            expect.objectContaining({ Destination: "/case", RW: true }),
            expect.objectContaining({ Destination: "/mocks", RW: false }),
          ]),
        );
        const removed = spawnSync("docker", ["rm", "-f", containerId], { encoding: "utf8", timeout: 15_000 });
        expect(removed.status, removed.stderr).toBe(0);
        expect(spawnSync("docker", ["inspect", containerId], { encoding: "utf8", timeout: 15_000 }).status).not.toBe(0);
      }
    }
    rmSync(sourceStage, { force: true, recursive: true });
  }
}

function runTrustedRestoreFixtureScript(
  script: string,
  arguments_: "--confirm-scratch" | "--recover-scratch",
  environment: NodeJS.ProcessEnv,
): RestoreFixtureSpawnResult | undefined {
  const sourceDirectory = dirname(dirname(dirname(script)));
  const binDirectory = environment.PATH?.split(":").at(0);
  const caseDirectory = binDirectory && existsSync(binDirectory) ? dirname(binDirectory) : dirname(sourceDirectory);
  const systemMocks: Record<string, string> = {};

  if (binDirectory && existsSync(binDirectory)) {
    for (const entry of readdirSync(binDirectory)) {
      const target = `/usr/bin/${entry}`;
      if (TRUSTED_FIXTURE_POST_DROP_MOCK_TARGETS.has(target)) systemMocks[target] = join(binDirectory, entry);
    }
  }

  const mockEnvironment = Object.fromEntries(
    Object.entries(environment)
      .filter(([key, value]) => process.env[key] !== value)
      .map(([key, value]) => {
        if (!value?.startsWith("/")) return [key, value];
        const pathRelativeToCase = relative(caseDirectory, value);
        return [key, pathRelativeToCase.startsWith("..") ? value : `/case/${pathRelativeToCase}`];
      }),
  ) as Record<string, string | undefined>;
  const result = runTrustedRestoreFixture({
    sourceDirectory,
    caseDirectory,
    systemMocks,
    mockEnvironment,
    arguments: arguments_,
  });
  if (!result) return undefined;
  return { ...result, error: undefined, signal: null };
}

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
    '#!/usr/bin/env bash\nprintf "%s\\n" "$@" >> "$CURL_LOG"\nif [[ "$*" == *"-H @-"* ]]; then cat >> "$CURL_LOG"; fi\nif [[ "$*" == *"/api/backups/create"* ]]; then printf "{}"; else printf \'{"backups":[]}\'; fi\n',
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
          BACKUP_HEALTH_FILE: join(directory, "backup-health.state"),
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
      const claims = args
        .filter((line) => line.startsWith("Authorization: Worker "))
        .map((line) => JSON.parse(Buffer.from(line.split(".")[1], "base64url").toString()));
      expect(claims.map((claim) => claim.worker_scope)).toEqual(["POST /api/backups/create", "GET /api/backups"]);
      for (const claim of claims) {
        expect(claim.role).toBe("anon");
        expect(claim).not.toHaveProperty("sub");
        expect(claim).not.toHaveProperty("aal");
        expect(claim.exp - claim.iat).toBeLessThanOrEqual(300);
      }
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

  it("przywraca custom dump bez clean wyłącznie do nowej scratch bazy docelowej", () => {
    expect(existsSync(restoreDrillRunnerScript)).toBe(true);
    if (!existsSync(restoreDrillRunnerScript)) return;

    const runner = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(runner).toContain('RESTORE_DRILL_CONTROL_DATABASE="postgres"');
    expect(runner).toContain('RESTORE_DRILL_TARGET_DATABASE="predikta_restore_drill"');
    expect(runner).toContain('RESTORE_DRILL_HOST="restore-drill-db"');
    expect(runner).toContain("SHOW predikta.restore_drill_run_id");
    expect(runner).toContain("current_database()");
    expect(runner).toContain("pg_restore");
    expect(runner).not.toContain("--clean");
    expect(runner).not.toContain("--if-exists");
    expect(runner).toContain("--exit-on-error");
    expect(runner).toContain("--no-owner");
    expect(runner).toContain("/payload/database.dump");
    expect(runner).toContain("createReadStream");
    expect(runner).toContain("pipeline(");
    expect(runner).not.toContain("DROP DATABASE");
    expect(runner).toContain("CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;");
    expect(runner).not.toContain("roles.sql");
    expect(runner).not.toContain("S3_BACKUP_");
    expect(runner).not.toContain("BACKUP_ENCRYPTION_KEY");
    expect(runner).not.toContain("RESTORE_DRILL_REPORT_TOKEN");
  });

  it("filtruje ACL obiektów chronionych z listy TOC bez ujawniania jej treści", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-toc-"));
    const input = join(directory, "toc.list");
    const withoutWrapperAcl = join(directory, "pre.list");
    const onlyWrapperAcl = join(directory, "acl.list");
    const target =
      '6852; 0 0 ACL graphql_public FUNCTION graphql("operationName" text, query text, variables jsonb, extensions jsonb) supabase_admin';
    const protectedAclTargets = [
      "6854; 0 0 ACL - SCHEMA auth supabase_auth_admin",
      "6855; 0 0 ACL - SCHEMA storage supabase_storage_admin",
      "6856; 0 0 ACL auth TABLE users PUBLIC",
      "6857; 0 0 ACL storage TABLE buckets authenticated",
      "6858; 0 0 ACL storage TABLE objects authenticator",
      '6859; 0 0 ACL auth FUNCTION "audit event"(event text, details jsonb) supabase_auth_admin',
      '6860; 0 0 ACL storage SEQUENCE "object counter" supabase_storage_admin',
      "6861; 0 0 DEFAULT ACL auth DEFAULT PRIVILEGES FOR TABLES supabase_auth_admin",
      "6862; 0 0 DEFAULT ACL storage DEFAULT PRIVILEGES FOR TABLES supabase_storage_admin",
    ] as const;
    const globalDefaultAcl = "6863; 0 0 DEFAULT ACL - DEFAULT PRIVILEGES FOR TABLES postgres";
    const fixture = [
      ";",
      "; Archive created at 2026-08-29 00:00:00 UTC",
      "6851; 1259 16384 TABLE public draw_results postgres",
      target,
      "6853; 0 0 ACL public TABLE draw_results supabase_admin",
      ...protectedAclTargets,
      globalDefaultAcl,
      "",
    ].join("\n");
    const technicalTargets = [
      "7101; 1259 16400 TABLE auth users supabase_auth_admin",
      "7102; 1259 16401 TABLE storage buckets supabase_storage_admin",
      "7103; 1259 16402 TABLE storage objects supabase_storage_admin",
    ] as const;
    const technicalFixture = [";", ...technicalTargets, ""].join("\n");
    const run = (...arguments_: string[]) =>
      spawnSync("node", [restoreDrillTocFilter, ...arguments_], { encoding: "utf8" });

    try {
      writeFileSync(input, fixture, { encoding: "utf8", mode: 0o600 });

      const without = run("without-protected-acl", input, withoutWrapperAcl);
      const only = run("only-wrapper-acl", input, onlyWrapperAcl);

      expect(without.status, without.stderr).toBe(0);
      expect(only.status, only.stderr).toBe(0);
      expect(without.stdout).toBe("");
      expect(only.stdout).toBe("");
      expect(readFileSync(withoutWrapperAcl, "utf8")).toBe(
        [target, ...protectedAclTargets].reduce((filtered, entry) => filtered.replace(entry, `;${entry}`), fixture),
      );
      expect(readFileSync(withoutWrapperAcl, "utf8")).toContain(globalDefaultAcl);
      expect(readFileSync(onlyWrapperAcl, "utf8")).toBe(
        fixture
          .split("\n")
          .map((line) => (line === "" || line.startsWith(";") || line === target ? line : `;${line}`))
          .join("\n"),
      );
      expect(statSync(withoutWrapperAcl).mode & 0o777).toBe(0o600);
      expect(statSync(onlyWrapperAcl).mode & 0o777).toBe(0o600);

      for (const [name, content] of [
        ["zero", fixture.replace(`${target}\n`, "")],
        ["multiple", fixture.replace(target, `${target}\n${target}`)],
        ["injected", fixture.replace(target, `${target} injected`)],
        ["control", fixture.replace(target, `${target}\u0000`)],
        ["oversized", `${"x".repeat(16_385)}\n${target}\n`],
        ["oversized-file", `${"x".repeat(1_048_577)}\n${target}\n`],
        ["unknown-protected-acl", fixture.replace(protectedAclTargets[2], "6856; 0 0 ACL auth")],
        [
          "qualified-unknown-protected-acl",
          fixture.replace(protectedAclTargets[2], "6856; 0 0 ACL public TABLE auth.users PUBLIC"),
        ],
        [
          "unknown-protected-default-acl",
          fixture.replace(
            protectedAclTargets[7],
            "6861; 0 0 DEFAULT ACL auth DEFAULT PRIVILEGES FOR TABLES supabase_auth_admin unexpected",
          ),
        ],
      ] as const) {
        const rejectedInput = join(directory, `${name}.list`);
        const rejectedOutput = join(directory, `${name}.out`);
        writeFileSync(rejectedInput, content, { encoding: "utf8", mode: 0o600 });

        const rejected = run("without-protected-acl", rejectedInput, rejectedOutput);

        expect(rejected.status).not.toBe(0);
        expect(rejected.stdout).toBe("");
        expect(rejected.stderr).toBe("");
        expect(existsSync(rejectedOutput)).toBe(false);
      }

      const technicalInput = join(directory, "technical.list");
      writeFileSync(technicalInput, technicalFixture, { encoding: "utf8", mode: 0o600 });
      const technical = run("technical-acl-contract", technicalInput);

      expect(technical.status, technical.stderr).toBe(0);
      expect(technical.stdout).toBe("");
      expect(technical.stderr).toBe("");

      for (const [name, content] of [
        ["missing", technicalFixture.replace(`${technicalTargets[2]}\n`, "")],
        ["duplicate", technicalFixture.replace(technicalTargets[1], `${technicalTargets[1]}\n${technicalTargets[1]}`)],
        ["wrong-owner", technicalFixture.replace("supabase_auth_admin", "postgres")],
        [
          "additional-wrong-owner",
          technicalFixture.replace(
            technicalTargets[0],
            `${technicalTargets[0]}\n7104; 1259 16403 TABLE auth users postgres`,
          ),
        ],
        [
          "additional-variant",
          technicalFixture.replace(
            technicalTargets[2],
            `${technicalTargets[2]}\n7105; 1259 16404 TABLE storage objects supabase_storage_admin`,
          ),
        ],
        [
          "tab-separated-wrong-owner",
          technicalFixture.replace(
            technicalTargets[0],
            `${technicalTargets[0]}\n7106; 1259 16405 TABLE auth users\tpostgres`,
          ),
        ],
        [
          "tab-separated-canonical-owner",
          technicalFixture.replace(
            technicalTargets[1],
            `${technicalTargets[1]}\n7107; 1259 16406 TABLE storage buckets\tsupabase_storage_admin`,
          ),
        ],
        ["suffix", technicalFixture.replace(technicalTargets[0], `${technicalTargets[0]} suffix`)],
        ["control", technicalFixture.replace(technicalTargets[0], `${technicalTargets[0]}\u0000`)],
        ["oversized", `${"x".repeat(16_385)}\n${technicalTargets.join("\n")}\n`],
        ["oversized-file", `${"x".repeat(1_048_577)}\n${technicalTargets.join("\n")}\n`],
      ] as const) {
        const rejectedInput = join(directory, `technical-${name}.list`);
        writeFileSync(rejectedInput, content, { encoding: "utf8", mode: 0o600 });

        const rejected = run("technical-acl-contract", rejectedInput);

        expect(rejected.status).not.toBe(0);
        expect(rejected.stdout).toBe("");
        expect(rejected.stderr).toBe("");
      }

      for (const arguments_ of [
        ["technical-acl-contract"],
        ["technical-acl-contract", technicalInput, withoutWrapperAcl],
        ["without-protected-acl", input],
        ["only-wrapper-acl", input, onlyWrapperAcl, withoutWrapperAcl],
      ]) {
        const rejected = run(...arguments_);

        expect(rejected.status).not.toBe(0);
        expect(rejected.stdout).toBe("");
        expect(rejected.stderr).toBe("");
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("root-owned: odtwarza dump w fazach pre-data, bootstrap, data i post-data oraz zatrzymuje kolejne fazy po błędzie", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-phases-"));
    const binDirectory = join(directory, "bin");
    const payloadDirectory = join(directory, "payload");
    const commandLog = join(directory, "commands.log");
    const bootstrapPath = join(directory, "restore-drill-bootstrap.sql");
    const technicalAclPath = join(directory, "restore-drill-technical-acl.sql");
    const technicalAclVerifierPath = join(directory, "restore-drill-technical-acl-verify.sql");
    const tocFilterPath = join(directory, "restore-drill-toc-filter.mjs");
    const tocTempLog = join(directory, "toc-temp.log");
    const tocTempToken = `fixture${process.pid}${Date.now()}`;
    const target =
      '6852; 0 0 ACL graphql_public FUNCTION graphql("operationName" text, query text, variables jsonb, extensions jsonb) supabase_admin';
    const runId = "0123456789abcdef0123456789abcdef";
    const dump = "custom-dump";

    try {
      mkdirSync(binDirectory);
      mkdirSync(payloadDirectory);
      writeFileSync(join(payloadDirectory, "database.dump"), dump, "utf8");
      writeFileSync(
        join(payloadDirectory, "integrity.json"),
        JSON.stringify({
          archive_key_hash: "a".repeat(64),
          dump_file: "database.dump",
          dump_sha256: createHash("sha256").update(dump).digest("hex"),
          profile: "scratch_full_v1",
          run_id: runId,
        }),
        "utf8",
      );
      writeFileSync(join(payloadDirectory, "verification-expectations.json"), "{}\n", "utf8");
      writeFileSync(bootstrapPath, "-- test bootstrap\n", "utf8");
      copyFileSync(restoreDrillTechnicalAclScript, technicalAclPath);
      copyFileSync(restoreDrillTechnicalAclVerifierScript, technicalAclVerifierPath);
      writeFileSync(
        tocFilterPath,
        `import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

appendFileSync(process.env.COMMAND_LOG, \`toc-filter \${process.argv[2]}\\n\`);
const result = spawnSync(process.execPath, [${JSON.stringify(restoreDrillTocFilter)}, ...process.argv.slice(2)], {
  stdio: "ignore",
});
process.exit(result.status ?? 1);
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "psql"),
        `#!/usr/bin/env bash
printf 'psql %s\\n' "$*" >> "$COMMAND_LOG"
case " $* " in
  *" SELECT current_database(); "*) printf '%s\\n' predikta_restore_drill ;;
  *" SHOW predikta.restore_drill_run_id; "*) printf '%s\\n' "$RESTORE_DRILL_RUN_ID" ;;
  *"restore-drill-technical-acl.sql "*) [ "\${PSQL_TECHNICAL_ACL_EXIT:-0}" = 0 ] || { printf '%s' "\${PSQL_TECHNICAL_ACL_STDERR:-raw-technical-acl-error}" >&2; exit "\${PSQL_TECHNICAL_ACL_EXIT}"; } ;;
  *" --file "*) exit "\${PSQL_BOOTSTRAP_EXIT:-0}" ;;
  *) exit 1 ;;
esac
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "mktemp"),
        `#!/usr/bin/env bash
directory="/tmp/restore-drill-toc.\${TOC_FIXTURE_TOKEN}$RANDOM"
mkdir -m 700 "$directory"
printf '%s\n' "$directory" >> "$TOC_FIXTURE_LOG"
printf '%s\n' "$directory"
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "pg_restore"),
        `#!/usr/bin/env bash
printf 'pg_restore %s\\n' "$*" >> "$COMMAND_LOG"
case " $* " in
  *" --list "*) printf '%s\\n' ';' '; Archive fixture' '6851; 1259 16384 TABLE public draw_results postgres' '${target}' '6853; 0 0 ACL public TABLE draw_results supabase_admin' "6854; 1259 16385 TABLE auth users \${PG_RESTORE_TOC_AUTH_OWNER:-supabase_auth_admin}" '6855; 1259 16386 TABLE storage buckets supabase_storage_admin' '6856; 1259 16387 TABLE storage objects supabase_storage_admin' ;;
  *" --section=pre-data "*) [ "\${PG_RESTORE_FAIL_PHASE:-}" != pre-data ] || { printf '%s\\n' 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 7; } ;;
  *" --use-list="*) [ "\${PG_RESTORE_FAIL_PHASE:-}" != acl ] || { printf '%s\\n' 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 7; } ;;
  *" --section=data "*) [ "\${PG_RESTORE_FAIL_PHASE:-}" != data ] || { printf '%s\\n' 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 7; } ;;
  *" --section=post-data "*) [ "\${PG_RESTORE_FAIL_PHASE:-}" != post-data ] || { printf '%s\\n' 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 7; } ;;
  *) exit 98 ;;
esac
`,
        { encoding: "utf8", mode: 0o755 },
      );

      let runner = readFileSync(restoreDrillRunnerScript, "utf8");
      for (const [source, replacement] of [
        ["readonly PAYLOAD_DIRECTORY=/payload", `readonly PAYLOAD_DIRECTORY=${JSON.stringify(payloadDirectory)}`],
        [
          "readonly DUMP_PATH=/payload/database.dump",
          `readonly DUMP_PATH=${JSON.stringify(join(payloadDirectory, "database.dump"))}`,
        ],
        [
          "readonly MARKER_PATH=/payload/integrity.json",
          `readonly MARKER_PATH=${JSON.stringify(join(payloadDirectory, "integrity.json"))}`,
        ],
        [
          "readonly EXPECTATIONS_PATH=/payload/verification-expectations.json",
          `readonly EXPECTATIONS_PATH=${JSON.stringify(join(payloadDirectory, "verification-expectations.json"))}`,
        ],
        [
          "readonly PG_RESTORE_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs",
          `readonly PG_RESTORE_DIAGNOSTIC_PARSER=${JSON.stringify(pgRestoreDiagnosticParser)}`,
        ],
        [
          "readonly TECHNICAL_ACL_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs",
          `readonly TECHNICAL_ACL_DIAGNOSTIC_PARSER=${JSON.stringify(restoreDrillTechnicalAclDiagnosticParser)}`,
        ],
        [
          "readonly TOC_FILTER_PATH=/app/deploy/scripts/lib/restore-drill-toc-filter.mjs",
          `readonly TOC_FILTER_PATH=${JSON.stringify(tocFilterPath)}`,
        ],
        [
          "readonly BOOTSTRAP_PATH=/app/deploy/scripts/lib/restore-drill-bootstrap.sql",
          `readonly BOOTSTRAP_PATH=${JSON.stringify(bootstrapPath)}`,
        ],
        [
          "readonly TECHNICAL_ACL_PATH=/app/deploy/scripts/lib/restore-drill-technical-acl.sql",
          `readonly TECHNICAL_ACL_PATH=${JSON.stringify(technicalAclPath)}`,
        ],
        [
          "readonly TRUSTED_SQL_EXPECTED_OWNER_UID=0",
          `readonly TRUSTED_SQL_EXPECTED_OWNER_UID=${process.getuid?.() ?? 0}`,
        ],
        [
          "readonly TRUSTED_SQL_EXPECTED_OWNER_GID=0",
          `readonly TRUSTED_SQL_EXPECTED_OWNER_GID=${process.getgid?.() ?? 0}`,
        ],
      ]) {
        runner = runner.replace(source, replacement);
      }
      const runnerPath = join(directory, "restore-drill-runner.sh");
      writeFileSync(runnerPath, runner, { encoding: "utf8", mode: 0o755 });
      const environment = {
        ...process.env,
        COMMAND_LOG: commandLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        POSTGRES_HOST: "restore-drill-db",
        POSTGRES_PASSWORD: "scratch-password",
        POSTGRES_PORT: "5432",
        RESTORE_DRILL_RUN_ID: runId,
        TOC_FIXTURE_LOG: tocTempLog,
        TOC_FIXTURE_TOKEN: tocTempToken,
      };
      const expectTocCleanup = () => {
        const paths = readFileSync(tocTempLog, "utf8").trim().split("\n");
        expect(paths).not.toEqual([""]);
        for (const path of paths) expect(existsSync(path)).toBe(false);
      };

      const success = spawnSync("bash", [runnerPath, "--restore"], { encoding: "utf8", env: environment });
      const commands = readFileSync(commandLog, "utf8");

      expect(success.status, `${success.stdout}${success.stderr}`).toBe(0);
      expect(success.stdout).toBe("stage=restore result=success\n");
      expect(commands.match(/pg_restore /g)).toHaveLength(5);
      expect(commands).toContain("toc-filter technical-acl-contract");
      expect(commands).toContain("toc-filter without-protected-acl");
      expect(commands).toContain("toc-filter only-wrapper-acl");
      expect(commands).toContain("restore-drill-technical-acl.sql");
      const technicalAclCommand = commands
        .split("\n")
        .find((command) => command.includes("restore-drill-technical-acl.sql"));
      expect(technicalAclCommand).toContain("-X --no-psqlrc");
      expect(technicalAclCommand).toContain("-v ON_ERROR_STOP=1");
      expect(technicalAclCommand).toContain(`-v expected_run_id=${runId}`);
      expect(commands).toContain("--list");
      for (const section of ["pre-data", "data", "post-data"]) {
        expect(commands).toContain(`--section=${section}`);
      }
      expect(commands).toContain("--use-list=");
      expect(commands).toContain("--verbose");
      expect(commands).toContain("--exit-on-error");
      expect(commands).toContain("--no-owner");
      expect(commands).not.toContain("--clean");
      expect(commands).not.toContain("--if-exists");
      expect(commands.indexOf("--list")).toBeLessThan(commands.indexOf("--section=pre-data"));
      expect(commands.indexOf("toc-filter technical-acl-contract")).toBeLessThan(
        commands.indexOf("--section=pre-data"),
      );
      expect(commands.indexOf("--section=pre-data")).toBeLessThan(commands.indexOf("--use-list="));
      expect(commands.indexOf("--use-list=")).toBeLessThan(commands.indexOf("--file"));
      expect(commands.indexOf("--file")).toBeLessThan(commands.lastIndexOf("--use-list="));
      expect(commands.lastIndexOf("--use-list=")).toBeLessThan(commands.indexOf("--section=data"));
      expect(commands.indexOf("--section=data")).toBeLessThan(commands.indexOf("--section=post-data"));
      expect(commands.indexOf("--section=post-data")).toBeLessThan(
        commands.lastIndexOf("restore-drill-technical-acl.sql"),
      );

      writeFileSync(commandLog, "", "utf8");
      const failedPreData = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: { ...environment, PG_RESTORE_FAIL_PHASE: "pre-data" },
      });

      expect(failedPreData.status).not.toBe(0);
      expect(failedPreData.stdout).toContain("stage=restore result=failed code=pg_restore_failed\n");
      expect(readFileSync(commandLog, "utf8")).toContain("--list");
      expect(readFileSync(commandLog, "utf8")).toContain("--section=pre-data");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--file");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=data");

      writeFileSync(commandLog, "", "utf8");
      const failedBootstrap = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: { ...environment, PSQL_BOOTSTRAP_EXIT: "1" },
      });

      expect(failedBootstrap.status).not.toBe(0);
      expect(failedBootstrap.stdout).toBe("stage=restore result=failed code=bootstrap_failed\n");
      expect(failedBootstrap.stderr).toBe("");
      expect(readFileSync(commandLog, "utf8")).toContain("--section=pre-data");
      expect(readFileSync(commandLog, "utf8")).toContain("--file");
      expect(readFileSync(commandLog, "utf8").match(/--use-list=/g)).toHaveLength(1);
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=data");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=post-data");

      writeFileSync(commandLog, "", "utf8");
      const failedTechnicalAcl = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: {
          ...environment,
          PSQL_TECHNICAL_ACL_EXIT: "1",
          PSQL_TECHNICAL_ACL_STDERR: `psql:${technicalAclPath}:14: ERROR:  restore_drill_technical_acl_wrong_database\nraw-technical-acl-error`,
        },
      });

      expect(failedTechnicalAcl.status).not.toBe(0);
      expect(failedTechnicalAcl.stdout).toBe(
        "stage=restore phase=technical_acl result=failed code=technical_acl_failed detail=restore_drill_technical_acl_wrong_database\n",
      );
      expect(failedTechnicalAcl.stderr).toBe("");
      expect(`${failedTechnicalAcl.stdout}${failedTechnicalAcl.stderr}`).not.toContain("raw-technical-acl-error");
      expect(readFileSync(commandLog, "utf8")).toContain("--section=post-data");
      expect(readFileSync(commandLog, "utf8")).toContain("restore-drill-technical-acl.sql");
      expectTocCleanup();

      rmSync(technicalAclVerifierPath);
      writeFileSync(commandLog, "", "utf8");
      const missingTechnicalAclVerifier = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: environment,
      });

      expect(missingTechnicalAclVerifier.status).not.toBe(0);
      expect(missingTechnicalAclVerifier.stdout).toBe("stage=restore result=failed code=technical_acl_failed\n");
      expect(missingTechnicalAclVerifier.stderr).toBe("");
      expect(`${missingTechnicalAclVerifier.stdout}${missingTechnicalAclVerifier.stderr}`).not.toContain(
        technicalAclVerifierPath,
      );
      expect(readFileSync(commandLog, "utf8")).not.toContain("restore-drill-technical-acl.sql");
      expectTocCleanup();

      symlinkSync(bootstrapPath, technicalAclVerifierPath);
      writeFileSync(commandLog, "", "utf8");
      const symlinkedTechnicalAclVerifier = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: environment,
      });

      expect(symlinkedTechnicalAclVerifier.status).not.toBe(0);
      expect(symlinkedTechnicalAclVerifier.stdout).toBe("stage=restore result=failed code=technical_acl_failed\n");
      expect(symlinkedTechnicalAclVerifier.stderr).toBe("");
      expect(`${symlinkedTechnicalAclVerifier.stdout}${symlinkedTechnicalAclVerifier.stderr}`).not.toContain(
        technicalAclVerifierPath,
      );
      expect(readFileSync(commandLog, "utf8")).not.toContain("restore-drill-technical-acl.sql");
      expectTocCleanup();

      writeFileSync(commandLog, "", "utf8");
      const failedTechnicalAclContract = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: { ...environment, PG_RESTORE_TOC_AUTH_OWNER: "postgres" },
      });

      expect(failedTechnicalAclContract.status).not.toBe(0);
      expect(failedTechnicalAclContract.stdout).toBe(
        "stage=restore result=failed code=technical_acl_contract_failed\n",
      );
      expect(failedTechnicalAclContract.stderr).toBe("");
      expect(`${failedTechnicalAclContract.stdout}${failedTechnicalAclContract.stderr}`).not.toContain(
        "TABLE auth users postgres",
      );
      expect(readFileSync(commandLog, "utf8")).toContain("toc-filter technical-acl-contract");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=pre-data");
      expect(readFileSync(commandLog, "utf8")).not.toContain("restore-drill-technical-acl.sql");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=data");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=post-data");
      expectTocCleanup();

      expect(runner).toContain(
        'validate_trusted_sql_file "$TECHNICAL_ACL_PATH" &&\n    validate_trusted_sql_file "$TECHNICAL_ACL_VERIFY_PATH" || fail restore technical_acl_failed',
      );

      writeFileSync(commandLog, "", "utf8");
      const failedAcl = spawnSync("bash", [runnerPath, "--restore"], {
        encoding: "utf8",
        env: { ...environment, PG_RESTORE_FAIL_PHASE: "acl" },
      });

      expect(failedAcl.status).not.toBe(0);
      expect(failedAcl.stdout).toContain("stage=restore result=failed code=pg_restore_failed\n");
      expect(readFileSync(commandLog, "utf8")).toContain("--use-list=");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=data");
      expect(readFileSync(commandLog, "utf8")).not.toContain("--section=post-data");
    } finally {
      if (existsSync(tocTempLog)) {
        for (const path of readFileSync(tocTempLog, "utf8").trim().split("\n")) {
          if (path.startsWith(`/tmp/restore-drill-toc.${tocTempToken}`)) rmSync(path, { force: true, recursive: true });
        }
      }
      rmSync(directory, { force: true, recursive: true });
    }
  }, 60_000);

  it("wymaga literalnego root ownership dla zaufanych SQL w produkcyjnym runnerze", () => {
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-trusted-sql-owner-"));
    const sqlFile = join(directory, "fixture.sql");

    try {
      writeFileSync(sqlFile, "SELECT 1;\n", { encoding: "utf8", mode: 0o644 });
      if (process.getuid?.() === 0) chownSync(sqlFile, 65_534, 65_534);
      const trustedSqlConfig = runner.slice(
        runner.indexOf("readonly TRUSTED_SQL_EXPECTED_OWNER_UID"),
        runner.indexOf('JWT_SHA256=""'),
      );
      const validator = runner.slice(
        runner.indexOf("validate_trusted_sql_file()"),
        runner.indexOf("prepare_toc_lists()"),
      );
      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `TECHNICAL_ACL_PATH=/tmp/fixture.sql\n${trustedSqlConfig}\n${validator}\nif validate_trusted_sql_file ${JSON.stringify(sqlFile)}; then exit 1; fi`,
        ],
        { encoding: "utf8" },
      );

      expect(runner).toContain("readonly TRUSTED_SQL_EXPECTED_OWNER_UID=0");
      expect(runner).toContain("readonly TRUSTED_SQL_EXPECTED_OWNER_GID=0");
      expect(runner).not.toContain('TRUSTED_SQL_EXPECTED_OWNER_UID="${');
      expect(runner).not.toContain('TRUSTED_SQL_EXPECTED_OWNER_GID="${');
      expect(result.status, result.stderr).toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  // Bursty procesów potomnych podczas równoległego przebiegu całego pakietu wymagają lokalnego marginesu.
  it("root-owned: dopuszcza i utrwala wyłącznie literalne diagnozy bootstrapu technicznych ACL", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-bootstrap-diagnostic-"));
    const diagnosticFile = join(directory, "restore-diagnostic");
    const valid = "stage=restore result=failed code=bootstrap_failed";
    const technicalFailures = [
      "stage=restore result=failed code=technical_acl_contract_failed",
      "stage=restore result=failed code=technical_acl_failed",
      "stage=restore phase=technical_acl result=failed code=technical_acl_failed detail=restore_drill_technical_acl_wrong_database",
    ];
    const invalid = [
      `${valid} injected`,
      "stage=restore result=failed code=bootstrap_failed\nraw-bootstrap-secret",
      "stage=restore result=failed code=pg_restore_failed",
      ...technicalFailures.flatMap((diagnostic) => [
        `${diagnostic} injected`,
        `${diagnostic}\nraw-technical-acl-secret`,
      ]),
      "stage=restore result=failed code=technical_acl_unexpected",
      "stage=restore result=failed code=technical_acl_failed detail=raw-technical-acl-secret",
    ];
    const validate = (command: string, diagnostic: string) =>
      spawnSync("bash", ["-ceu", `${helpers}\n${command} "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: {
          ...process.env,
          AUDIT_OUTBOX_DIR: directory,
          DIAGNOSTIC: diagnostic,
          RESTORE_DIAGNOSTIC_FILE: diagnosticFile,
          RESTORE_DRILL_TECHNICAL_ACL_PATH: restoreDrillTechnicalAclScript,
          RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH: restoreDrillTechnicalAclVerifierScript,
          RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES: "1048576",
          RESTORE_DRILL_TRUSTED_SQL_MODE: "644",
          RESTORE_DRILL_TRUSTED_SQL_OWNER_GID: "0",
          RESTORE_DRILL_TRUSTED_SQL_OWNER_UID: "0",
        },
      });

    try {
      expect(validate("is_safe_restore_diagnostic_line", valid).status).toBe(0);
      expect(validate("parse_bootstrap_failure_output", valid).status).toBe(0);
      expect(validate("write_restore_diagnostic", valid).status).toBe(0);
      expect(readFileSync(diagnosticFile, "utf8")).toBe(`${valid}\n`);

      for (const diagnostic of technicalFailures) {
        rmSync(diagnosticFile, { force: true });
        expect(validate("is_safe_restore_diagnostic_line", diagnostic).status).toBe(0);
        expect(validate("parse_technical_acl_failure_output", diagnostic).status).toBe(0);
        expect(validate("write_restore_diagnostic", diagnostic).status).toBe(0);
        expect(readFileSync(diagnosticFile, "utf8")).toBe(`${diagnostic}\n`);
      }

      for (const diagnostic of invalid) {
        rmSync(diagnosticFile, { force: true });
        const safe = validate("is_safe_restore_diagnostic_line", diagnostic);
        const parsedBootstrap = validate("parse_bootstrap_failure_output", diagnostic);
        const parsedTechnicalAcl = validate("parse_technical_acl_failure_output", diagnostic);
        const persisted = validate("write_restore_diagnostic", diagnostic);

        expect(safe.status).not.toBe(0);
        expect(parsedBootstrap.status).not.toBe(0);
        expect(parsedTechnicalAcl.status).not.toBe(0);
        expect(persisted.status).not.toBe(0);
        expect(existsSync(diagnosticFile)).toBe(false);
        expect(
          `${safe.stdout}${safe.stderr}${parsedBootstrap.stdout}${parsedBootstrap.stderr}${parsedTechnicalAcl.stdout}${parsedTechnicalAcl.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain("raw-technical-acl-secret");
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 45_000);

  it("dopuszcza i utrwala wyłącznie literalne błędy przygotowania TOC restore", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-toc-diagnostic-"));
    const diagnosticFile = join(directory, "restore-diagnostic");
    const valid = [
      "stage=restore result=failed code=toc_filter_failed",
      "stage=restore result=failed code=toc_tmp_failed",
      "stage=restore result=failed code=toc_list_failed",
    ];
    const secret = "raw-toc-secret";
    const invalid = [
      "stage=restore result=failed code=toc_unknown_failed",
      "stage=restore result=failed code=toc_filter_failed injected",
      `stage=restore result=failed code=toc_tmp_failed\n${secret}`,
      `stage=restore result=failed code=toc_list_failed detail=${secret}`,
    ];
    const validate = (command: string, diagnostic: string) =>
      spawnSync("bash", ["-ceu", `${helpers}\n${command} "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: {
          ...process.env,
          AUDIT_OUTBOX_DIR: directory,
          DIAGNOSTIC: diagnostic,
          RESTORE_DIAGNOSTIC_FILE: diagnosticFile,
        },
      });

    try {
      for (const diagnostic of valid) {
        rmSync(diagnosticFile, { force: true });
        expect(validate("is_safe_restore_diagnostic_line", diagnostic).status).toBe(0);
        expect(validate("parse_toc_failure_output", diagnostic).status).toBe(0);
        expect(validate("write_restore_diagnostic", diagnostic).status).toBe(0);
        expect(readFileSync(diagnosticFile, "utf8")).toBe(`${diagnostic}\n`);
      }

      for (const diagnostic of invalid) {
        rmSync(diagnosticFile, { force: true });
        const safe = validate("is_safe_restore_diagnostic_line", diagnostic);
        const parsed = validate("parse_toc_failure_output", diagnostic);
        const persisted = validate("write_restore_diagnostic", diagnostic);

        expect(safe.status).not.toBe(0);
        expect(parsed.status).not.toBe(0);
        expect(persisted.status).not.toBe(0);
        expect(existsSync(diagnosticFile)).toBe(false);
        expect(
          `${safe.stdout}${safe.stderr}${parsed.stdout}${parsed.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain(secret);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  // Bursty procesów potomnych podczas równoległego przebiegu całego pakietu wymagają lokalnego marginesu.
  it("root-owned: akceptuje i utrwala tylko allowlistowany szczegół błędu verifiera", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-verify-diagnostic-"));
    const diagnosticFile = join(directory, "restore-diagnostic");
    const valid = "stage=verify result=failed code=verification_failed detail=restore_drill_wrong_database line=54";
    const policyDiagnostic =
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_predicate_mismatch policy_id=profiles_update line=54";
    const policyContractDiagnostic =
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_contract_mismatch table=user_roles kind=extra line=54";
    const fallback = "stage=verify result=failed code=verification_failed detail=unknown line=unknown";
    const rawPredicate = "auth.uid()=private_user_id";
    const internalDetails = [
      "verify_internal_undefined_function",
      "verify_internal_undefined_table",
      "verify_internal_undefined_column",
      "verify_internal_datatype",
      "verify_internal_constraint",
      "verify_internal_permission",
      "verify_internal_syntax",
      "verify_internal_plpgsql",
      "verify_internal_unknown",
    ].map((detail) => `stage=verify result=failed code=verification_failed detail=${detail} line=100000`);
    const invalid = [
      "stage=verify result=failed code=verification_failed detail=restore_drill_wrong_database",
      "stage=verify result=failed code=verification_failed detail=restore_drill_not_in_verifier",
      "stage=verify result=failed code=verification_failed detail=verify_internal_fake line=54",
      "stage=verify result=failed code=verification_failed detail=verify_internal_permission injected line=54",
      "stage=verify result=failed code=verification_failed detail=verify_internal_permission line=0",
      "stage=verify result=failed code=verification_failed detail=verify_internal_permission line=100001",
      "stage=verify result=failed code=verification_failed detail=verify_internal_permission line=54 injected",
      `${valid} injected`,
      `${valid}\nraw-verify-secret`,
      "stage=verify result=failed code=verification_failed detail=/private/restore/verifier.sql",
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_predicate_mismatch line=54",
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_predicate_mismatch policy_id=unknown_policy line=54",
      `stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_predicate_mismatch policy_id=profiles_update predicate=${rawPredicate} line=54`,
      "stage=verify result=failed code=verification_failed detail=restore_drill_wrong_database policy_id=profiles_update line=54",
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_contract_mismatch table=unknown_table kind=extra line=54",
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_contract_mismatch table=user_roles kind=invalid line=54",
      "stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_contract_mismatch table=user_roles kind=extra policy_name=private_policy line=54",
      `stage=verify result=failed code=verification_failed detail=restore_drill_critical_policy_contract_mismatch table=user_roles kind=extra predicate=${rawPredicate} line=54`,
    ];
    const validate = (command: string, diagnostic: string) =>
      spawnSync("bash", ["-ceu", `${helpers}\n${command} "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: {
          ...process.env,
          AUDIT_OUTBOX_DIR: directory,
          DIAGNOSTIC: diagnostic,
          RESTORE_DIAGNOSTIC_FILE: diagnosticFile,
          RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH: restoreDrillTechnicalAclVerifierScript,
          RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES: "1048576",
          RESTORE_DRILL_TRUSTED_SQL_MODE: "644",
          RESTORE_DRILL_TRUSTED_SQL_OWNER_GID: "0",
          RESTORE_DRILL_TRUSTED_SQL_OWNER_UID: "0",
          RESTORE_DRILL_VERIFIER_PATH: restoreDrillVerifierScript,
        },
      });

    try {
      for (const diagnostic of [valid, policyDiagnostic, policyContractDiagnostic, ...internalDetails, fallback]) {
        expect(validate("is_safe_verify_diagnostic_line", diagnostic).status).toBe(0);
        expect(validate("parse_verify_failure_output", diagnostic).status).toBe(0);
        expect(validate("write_restore_diagnostic", diagnostic).status).toBe(0);
        expect(readFileSync(diagnosticFile, "utf8")).toBe(`${diagnostic}\n`);
      }

      for (const diagnostic of invalid) {
        rmSync(diagnosticFile, { force: true });
        const safe = validate("is_safe_verify_diagnostic_line", diagnostic);
        const parsed = validate("parse_verify_failure_output", diagnostic);
        const persisted = validate("write_restore_diagnostic", diagnostic);

        expect(safe.status).not.toBe(0);
        expect(parsed.status).not.toBe(0);
        expect(persisted.status).not.toBe(0);
        expect(existsSync(diagnosticFile)).toBe(false);
        expect(
          `${safe.stdout}${safe.stderr}${parsed.stdout}${parsed.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain("raw-verify-secret");
        expect(
          `${safe.stdout}${safe.stderr}${parsed.stdout}${parsed.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain(rawPredicate);
        expect(
          `${safe.stdout}${safe.stderr}${parsed.stdout}${parsed.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain("unknown_policy");
        expect(
          `${safe.stdout}${safe.stderr}${parsed.stdout}${parsed.stderr}${persisted.stdout}${persisted.stderr}`,
        ).not.toContain("private_policy");
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 60_000);

  it("bootstrappuje i weryfikuje kompatybilną funkcję pg_graphql przed ACL post-data", () => {
    const bootstrap = readFileSync(restoreDrillBootstrapScript, "utf8");
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");

    expect(bootstrap).toContain("BEGIN;");
    expect(bootstrap).toContain("SET LOCAL search_path = pg_catalog;");
    expect(bootstrap).toContain("current_database() <> 'predikta_restore_drill'");
    expect(bootstrap).toContain("extension.extname = 'pg_graphql'");
    expect(bootstrap).toContain("extension_schema.nspname = 'graphql'");
    expect(bootstrap).toContain("'graphql.resolve(text,jsonb,text,jsonb)'::regprocedure");
    expect(bootstrap).toContain("nspname = 'graphql_public'");
    expect(bootstrap).toContain("CREATE OR REPLACE FUNCTION graphql_public.graphql(");
    expect(bootstrap).toContain("SECURITY INVOKER");
    expect(bootstrap).toContain(
      "ALTER FUNCTION graphql_public.graphql(text,text,jsonb,jsonb) OWNER TO supabase_admin;",
    );
    expect(bootstrap).toContain(
      "ALTER EXTENSION pg_graphql ADD FUNCTION graphql_public.graphql(text,text,jsonb,jsonb);",
    );
    expect(bootstrap).toContain("dependency.deptype = 'e'");
    expect(bootstrap).not.toMatch(/\bGRANT\b/);
    expect(bootstrap).toContain("COMMIT;");

    expect(verifier).toContain("'graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure");
    expect(verifier).toContain("procedure.prorettype = 'jsonb'::regtype");
    expect(verifier).toContain("procedure.proargnames = ARRAY['operationName', 'query', 'variables', 'extensions']");
    expect(verifier).toContain("'NULL::text,NULL::text,NULL::jsonb,NULL::jsonb'");
    expect(verifier).toContain("procedure.prolang = (SELECT oid FROM pg_language WHERE lanname = 'sql')");
    expect(verifier).not.toContain("procedure.prolang = 'sql'::regproc");
    expect(verifier).toContain("owner.rolname = 'supabase_admin'");
    expect(verifier).toContain("dependency.deptype = 'e'");
    expect(verifier).toContain("graphql.resolve");
    expect(verifier).toContain(
      "has_function_privilege(required_role, 'graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure, 'EXECUTE')",
    );
    expect(verifier).toContain("ARRAY['postgres', 'anon', 'authenticated', 'service_role', 'supabase_admin']");
  }, 45_000);

  it("normalizuje wyłącznie bezpośrednie minimalne ACL ról technicznych", () => {
    expect(existsSync(restoreDrillTechnicalAclScript)).toBe(true);
    if (!existsSync(restoreDrillTechnicalAclScript)) return;

    const technicalAcl = readFileSync(restoreDrillTechnicalAclScript, "utf8");
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");
    const technicalVerifier = readFileSync(restoreDrillTechnicalAclVerifierScript, "utf8");

    expect(verifier).toMatch(/^BEGIN;\n\nSET LOCAL search_path = pg_catalog;\n/);
    expect(verifier).toContain("extension.extname = 'pgcrypto'");
    expect(verifier).toContain("extension_schema.nspname = 'extensions'");
    expect(verifier).toContain("extensions.digest(");
    expect(verifier).not.toContain("encode(digest(");
    expect(technicalAcl).toContain("BEGIN;");
    expect(technicalAcl).toContain("SET LOCAL search_path = pg_catalog;");
    expect(technicalAcl).toContain(
      "SELECT set_config('predikta.restore_drill_expected_run_id', :'expected_run_id', true);",
    );
    expect(technicalAcl).toContain("current_database() <> 'predikta_restore_drill'");
    expect(technicalAcl).toContain("current_setting('predikta.restore_drill_run_id', true)");
    expect(technicalAcl).toContain("supabase_auth_admin");
    expect(technicalAcl).toContain("supabase_storage_admin");
    expect(technicalAcl).toContain("auth.users");
    expect(technicalAcl).toContain("storage.buckets");
    expect(technicalAcl).toContain("storage.objects");
    expect(technicalAcl).toContain("owner.rolname = 'supabase_admin'");
    expect(technicalAcl).toContain("aclexplode");
    expect(technicalAcl).toContain("pg_auth_members");
    expect(technicalAcl).toContain("pg_attribute");
    expect(technicalAcl).toContain("privilege.grantee = 0");
    expect(technicalAcl).toContain("relation.relkind = 'r'");
    expect(technicalAcl).toContain("privilege.grantee = target.oid");
    expect(technicalAcl).toContain("privilege.is_grantable");
    expect(technicalAcl).toContain("GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;");
    expect(technicalAcl).toContain("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth.users TO supabase_auth_admin;");
    expect(technicalAcl).toContain("GRANT USAGE ON SCHEMA storage TO supabase_storage_admin;");
    expect(technicalAcl).toContain(
      "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE storage.buckets, storage.objects TO supabase_storage_admin;",
    );
    expect(technicalAcl).toContain("\\ir restore-drill-technical-acl-verify.sql");
    expect(technicalAcl).toContain("'pre_grant'");
    expect(technicalAcl).toContain("'post_grant'");
    expect(technicalAcl.indexOf("'pre_grant'")).toBeLessThan(
      technicalAcl.indexOf("\\ir restore-drill-technical-acl-verify.sql"),
    );
    expect(technicalAcl.indexOf("\\ir restore-drill-technical-acl-verify.sql")).toBeLessThan(
      technicalAcl.indexOf("GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;"),
    );
    expect(technicalAcl.lastIndexOf("'post_grant'")).toBeLessThan(
      technicalAcl.lastIndexOf("\\ir restore-drill-technical-acl-verify.sql"),
    );
    expect(technicalAcl.lastIndexOf("\\ir restore-drill-technical-acl-verify.sql")).toBeLessThan(
      technicalAcl.indexOf("COMMIT;"),
    );
    expect(technicalAcl).toContain("COMMIT;");
    expect(technicalAcl).not.toContain("has_table_privilege");
    expect(technicalAcl).not.toMatch(
      /\bALTER\s+OWNER\b|\bGRANT\s+ALL\b|\bPUBLIC\b|\bCREATE\s+ROLE\b|\baudit_logs\b|\bTRUNCATE\b|\bREFERENCES\b|\bTRIGGER\b/i,
    );
    const technicalAclTokens = [...technicalAcl.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((match) => match[1]);
    expect(technicalAclTokens).toEqual(
      expect.arrayContaining([
        "restore_drill_technical_acl_wrong_database",
        "restore_drill_technical_acl_wrong_run_marker",
        "restore_drill_technical_acl_membership_present",
        "restore_drill_technical_acl_application_membership_present",
        "restore_drill_technical_acl_prerequisite_missing",
        "restore_drill_technical_acl_owner_invalid",
        "restore_drill_technical_acl_preexisting_privilege",
        "restore_drill_technical_acl_column_privilege",
      ]),
    );
    expect(technicalAclTokens.every((token) => token.startsWith("restore_drill_technical_acl_"))).toBe(true);

    expect(verifier).toContain("\\ir restore-drill-technical-acl-verify.sql");
    expect(technicalVerifier).toContain("has_schema_privilege('supabase_auth_admin', 'auth', 'USAGE')");
    expect(technicalVerifier).toContain("has_schema_privilege('supabase_storage_admin', 'storage', 'USAGE')");
    expect(technicalVerifier).toContain("has_table_privilege('supabase_auth_admin', 'auth.users', required_privilege)");
    expect(technicalVerifier).toContain(
      "has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), required_privilege)",
    );
    expect(technicalVerifier).toContain("aclexplode");
    expect(technicalVerifier).toContain("pg_auth_members");
    expect(technicalVerifier).toContain("pg_attribute");
    expect(technicalVerifier).toContain("privilege.grantee = 0");
    expect(technicalVerifier).toContain("relation.relkind = 'r'");
    expect(technicalVerifier).toContain("privilege.grantee = target.oid");
    expect(technicalVerifier).toContain("owner.rolname = 'supabase_admin'");
    expect(technicalVerifier).toContain("privilege.is_grantable");
    expect(technicalVerifier).toContain("privilege.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')");
    expect(technicalVerifier).toContain("privilege.privilege_type = 'USAGE'");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_usage_missing");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_dml_missing");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_storage_role_invalid");
    expect(technicalVerifier).toContain("AND NOT rolcanlogin");
    expect(technicalVerifier).toContain("AND NOT rolbypassrls");
    expect(technicalVerifier).toContain("AND rolconnlimit = -1");
    expect(technicalAcl).not.toContain("technical_parent.rolname = 'authenticator'");
    expect(technicalVerifier).not.toContain("technical_parent.rolname = 'authenticator'");
    expect(technicalVerifier).not.toContain("pg_has_role(required_role, expected.role_name, 'member')");
  });

  it("uruchamia behavioralny harness ACL z lokalnego obrazu bez sieci, pulla i bez współdzielonego membershipu", () => {
    const source = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");
    const start = source.lastIndexOf('it("odrzuca role aplikacyjne w ACL restore drillu"');
    const end = source.indexOf('it("odrzuca istniejący target', start);
    const harness = source.slice(start, end);

    expect(harness).toContain('"image", "inspect", "--format", "{{.Id}}", configuredPostgresImage');
    expect(harness).toContain("--pull=never");
    expect(harness).toContain("--network");
    expect(harness).toContain("none");
    expect(harness).toContain("--cap-drop=ALL");
    expect(harness).toContain("--security-opt=no-new-privileges:true");
    expect(harness).toContain("--read-only");
    expect(harness).toContain("--user=999:999");
    expect(harness).toContain("--tmpfs");
    expect(harness).toContain("/var/lib/postgresql/data:rw,size=64m,mode=0700,uid=999,gid=999,nosuid,nodev,noexec");
    expect(harness).toContain("--label");
    expect(harness).toContain("com.predikta.restore-drill.harness");
    expect(harness).toContain("com.predikta.restore-drill.run");
    expect(harness).toContain('docker(["rm", "-f", verifiedContainerId])');
    expect(harness).toContain('docker(["container", "inspect", verifiedContainerId]).status');
    expect(harness).toContain('docker(["container", "inspect", "--format", "{{json .}}", containerId])');
    expect(harness).toContain('randomBytes(16).toString("hex")');
    expect(harness).toContain("--cpus=1");
    expect(harness).toContain("--memory=512m");
    expect(harness).toContain("--pids-limit=64");
    expect(harness).toContain("REVOKE inherited_role_a FROM supabase_auth_admin;");
    expect(harness).toContain("REVOKE inherited_role_b FROM inherited_role_a;");
    expect(harness).toContain("GRANT inherited_role_b TO inherited_role_a;");
    expect(harness).toContain("runTechnicalVerifier");
    expect(harness).toContain("ERROR:\\\\s+");
    expect(harness).toContain("if (!configuredPostgresImageId)");
    expect(harness).toContain('process.env.CI === "true"');
    expect(harness).not.toContain('"postgres:16-alpine",');
  });

  it("wymaga zatwierdzonego lokalnego image ID dla harnessu ACL w CI", () => {
    const workflow = readFileSync(ciWorkflow, "utf8");

    expect(workflow).toMatch(/PREDIKTA_TEST_POSTGRES_IMAGE_REF: postgres@sha256:[a-f0-9]{64}/);
    expect(workflow).toContain('docker pull "$PREDIKTA_TEST_POSTGRES_IMAGE_REF"');
    expect(workflow).toContain('case "$id" in');
    expect(workflow).toContain("*) exit 1 ;;");
    expect(workflow).toContain("PREDIKTA_TEST_POSTGRES_IMAGE_ID=$id");
    const tool = workflow.slice(workflow.indexOf("  harness:"), workflow.indexOf("  verify:"));
    expect(tool).toMatch(/ref: [a-f0-9]{40}/);
    expect(tool).toMatch(/git rev-parse HEAD:deploy\/test-images\/restore-drill-trust-root\)" = [a-f0-9]{40}/);
    expect(tool).not.toContain("github.sha");
    expect(workflow).toContain("needs: harness");
    expect(workflow).toContain("PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID: ${{ needs.harness.outputs.image }}");
    expect(workflow.indexOf("sha256sum --check")).toBeLessThan(workflow.indexOf("docker load"));
    expect(workflow).toContain('= "$PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID"');
  });

  it("definiuje immutable trust root harness bez wykonywania fixture jako root", () => {
    expect(existsSync(restoreDrillTrustRootDockerfile)).toBe(true);
    expect(existsSync(restoreDrillTrustRootEntrypoint)).toBe(true);
    expect(existsSync(restoreDrillTrustRootLauncher)).toBe(true);
    if (
      !existsSync(restoreDrillTrustRootDockerfile) ||
      !existsSync(restoreDrillTrustRootEntrypoint) ||
      !existsSync(restoreDrillTrustRootLauncher)
    )
      return;

    const dockerfile = readFileSync(restoreDrillTrustRootDockerfile, "utf8");
    const entrypoint = readFileSync(restoreDrillTrustRootEntrypoint, "utf8");
    const launcher = readFileSync(restoreDrillTrustRootLauncher, "utf8");

    expect(dockerfile).toContain(
      'ENTRYPOINT ["/usr/local/libexec/restore-drill-trust-root/bash", "-p", "/usr/local/libexec/restore-drill-trust-root/entrypoint.sh"]',
    );
    expect(dockerfile).toContain("/usr/local/libexec/restore-drill-trust-root/bash");
    expect(dockerfile).toContain("/usr/local/libexec/restore-drill-trust-root/env");
    expect(dockerfile).toContain("/usr/local/libexec/restore-drill-trust-root/setpriv");
    expect(entrypoint).not.toMatch(/^#!/);
    expect(entrypoint).toContain("cp -r --no-preserve=mode,ownership /source/. /fixture");
    expect(entrypoint).toContain("chown -R root:root /fixture");
    expect(entrypoint).toContain('"$TRUST_ROOT/setpriv" --reuid="$TEST_UID" --regid="$TEST_GID" --clear-groups');
    expect(entrypoint).toContain("readonly TRUST_ROOT=/usr/local/libexec/restore-drill-trust-root");
    expect(entrypoint).toContain('"$TRUST_ROOT/env"');
    expect(entrypoint).toContain('"$TRUST_ROOT/bash"');
    expect(launcher).toContain("/fixture/deploy/scripts/run-restore-drill.sh");
    expect(entrypoint).not.toContain("eval");
    expect(entrypoint).not.toContain("node ");
    expect(entrypoint).not.toContain("bash -c");
  });

  it("izoluje source, case i mocki wrappera poza fazą root", () => {
    const testSource = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");
    const harness = testSource.slice(
      testSource.indexOf("function runTrustedRestoreFixture("),
      testSource.indexOf("function runTrustedRestoreFixtureScript("),
    );

    expect(harness).toContain("sourcePath.startsWith(casePath)");
    expect(harness).toContain("dst=/source,readonly");
    expect(harness).toContain("dst=/case");
    expect(harness).toContain("dst=/mocks,readonly");
    expect(harness).toContain("TRUSTED_FIXTURE_POST_DROP_MOCK_TARGETS.has(target)");
    expect(harness).toContain('"--cap-add=SETUID"');
    expect(harness).toContain('"--cap-add=SETGID"');
    expect(harness).not.toContain('"--entrypoint"');
    expect(harness).not.toContain('"bash"');
    expect(harness).not.toContain('"-ceu"');
  });

  it("nie ma osobnego harnessu wykonującego fixture albo mocki jako root", () => {
    const testSource = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");
    const harness = testSource.slice(
      testSource.indexOf("function runTrustedRestoreFixture("),
      testSource.indexOf("function runTrustedRestoreFixtureScript("),
    );

    expect(harness).not.toContain('"--user"');
    expect(harness).not.toContain('"--entrypoint"');
    expect(harness).not.toContain("cat > /fixture/");
  });

  it("odrzuca mocki narzędzi root phase przed uruchomieniem Dockera", () => {
    for (const target of [
      "/usr/bin/env",
      "/usr/bin/setpriv",
      "/bin/bash",
      "/bin/sh",
      "/bin/cp",
      "/bin/chown",
      "/bin/chmod",
    ]) {
      expect(() =>
        runTrustedRestoreFixture({
          sourceDirectory: join(tmpdir(), "unreachable-source"),
          caseDirectory: join(tmpdir(), "unreachable-case"),
          systemMocks: { [target]: "/tmp/mock" },
        }),
      ).toThrow("invalid trusted fixture system mock target");
    }
  });

  it("współdzieli dokładny kontrakt verifiera technicznych ACL między restore i harness", () => {
    expect(existsSync(restoreDrillTechnicalAclVerifierScript)).toBe(true);
    if (!existsSync(restoreDrillTechnicalAclVerifierScript)) return;

    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");
    const technicalVerifier = readFileSync(restoreDrillTechnicalAclVerifierScript, "utf8");

    expect(verifier).toContain("\\ir restore-drill-technical-acl-verify.sql");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_membership_present");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_application_membership_present");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_application_effective_privilege_present");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_unexpected_privilege");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_column_privilege");
    expect(technicalVerifier).toContain("rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')");
    expect(technicalVerifier).toContain("relation.relkind = 'r'");
    expect(technicalVerifier).toContain("has_schema_privilege(application_role.oid");
    expect(technicalVerifier).toContain("has_table_privilege(application_role.oid");
    expect(technicalVerifier).toContain("has_any_column_privilege(application_role.oid");
    expect(technicalVerifier).toContain("application_role.rolsuper");
    expect(technicalVerifier.indexOf("FOR application_role IN")).toBeLessThan(
      technicalVerifier.indexOf("CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl"),
    );
  });

  it("rozdziela stałe role systemowe od ścisłego kontraktu ACL ról technicznych", () => {
    const technicalVerifier = readFileSync(restoreDrillTechnicalAclVerifierScript, "utf8");

    expect(technicalVerifier).toContain("restore_drill_technical_acl_unexpected_login_access");
    expect(technicalVerifier).toContain("login_candidate.rolcanlogin");
    expect(technicalVerifier).toContain(
      "login_candidate.rolname NOT IN ('postgres', 'authenticator', 'supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin')",
    );
    expect(technicalVerifier).toContain("FOR technical_role IN");
    expect(technicalVerifier).toContain("technical_role.rolname = 'supabase_auth_admin'");
    expect(technicalVerifier).toContain("technical_role.rolname = 'supabase_storage_admin'");
    expect(technicalVerifier).toContain("has_schema_privilege(login_role.oid");
    expect(technicalVerifier).toContain("has_table_privilege(login_role.oid");
    expect(technicalVerifier).toContain("has_any_column_privilege(login_role.oid");
    expect(technicalVerifier).toContain("login_role.rolsuper");
    expect(technicalVerifier).toContain("membership_edges(parent_role_oid, member_role_oid) AS");
    expect(technicalVerifier).toContain("SELECT membership.roleid, membership.member");
    expect(technicalVerifier).toContain("SELECT membership.member, membership.roleid");
    expect(technicalVerifier).toContain("JOIN connected_memberships reachable_role");
    expect(technicalVerifier).not.toContain("JOIN connected_memberships reachable_role ON membership.");
    expect(technicalVerifier).toContain("restore_drill_technical_acl_membership_present");
    expect(technicalVerifier).toContain(
      "technical_member.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')",
    );
    expect(technicalVerifier).toContain(
      "technical_parent.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')",
    );
  });

  it("nie zmienia bootstrapowej roli postgres w fixture ACL", () => {
    const testSource = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");
    const fixtureStart = testSource.lastIndexOf('it("odrzuca role aplikacyjne w ACL restore drillu"');
    const fixtureEnd = testSource.indexOf('\n  it("odrzuca istniejący target', fixtureStart);

    expect(fixtureStart).toBeGreaterThan(-1);
    expect(fixtureEnd).toBeGreaterThan(fixtureStart);
    expect(testSource.slice(fixtureStart, fixtureEnd)).not.toContain("ALTER ROLE postgres");
  });

  it("dokumentuje efektywne prawa ACL niezależnie od polityki połączeń membership", () => {
    const design = readFileSync(
      join(process.cwd(), "docs/superpowers/specs/2026-08-31-restore-drill-trust-boundary-hardening-design.md"),
      "utf8",
    );

    expect(design).toContain("pg_read_all_data");
    expect(design).toContain("pg_write_all_data");
    expect(design).toContain("rolsuper");
    expect(design).toContain("rolbypassrls");
    expect(design).toContain("ownership");
    expect(design).toContain("kierunku dziedziczenia");
  });

  it("odrzuca role aplikacyjne w ACL restore drillu", (context) => {
    const runId = randomBytes(16).toString("hex");
    const container = `predikta-technical-acl-${process.pid}-${runId}`;
    const technicalAcl = readFileSync(restoreDrillTechnicalAclScript, "utf8");
    const technicalVerifier = readFileSync(restoreDrillTechnicalAclVerifierScript, "utf8");
    const configuredPostgresImageId = process.env.PREDIKTA_TEST_POSTGRES_IMAGE_ID;
    if (!configuredPostgresImageId) {
      if (process.env.CI === "true") throw new Error("PREDIKTA_TEST_POSTGRES_IMAGE_ID is required in CI");
      context.skip("brak PREDIKTA_TEST_POSTGRES_IMAGE_ID; test nie używa mutable tagu ani nie pobiera obrazów");
      return;
    }
    if (!/^sha256:[a-f0-9]{64}$/.test(configuredPostgresImageId)) {
      if (process.env.CI === "true")
        throw new Error("PREDIKTA_TEST_POSTGRES_IMAGE_ID must be a local immutable image ID");
      context.skip("PREDIKTA_TEST_POSTGRES_IMAGE_ID musi być lokalnym immutable image ID");
      return;
    }
    const imageInspection = spawnSync(
      "docker",
      ["image", "inspect", "--format", "{{.Id}}", configuredPostgresImageId],
      { encoding: "utf8" },
    );
    const postgresImageId = imageInspection.stdout.trim();
    if (imageInspection.status !== 0 || !/^sha256:[a-f0-9]{64}$/.test(postgresImageId)) {
      if (process.env.CI === "true") {
        throw new Error(`PREDIKTA_TEST_POSTGRES_IMAGE_ID is not available locally: ${configuredPostgresImageId}`);
      }
      context.skip(`brak lokalnego obrazu PostgreSQL ${configuredPostgresImageId}; test nie pobiera obrazów`);
      return;
    }
    if (postgresImageId !== configuredPostgresImageId) {
      throw new Error("PREDIKTA_TEST_POSTGRES_IMAGE_ID resolved to a different local image ID");
    }

    let started = false;
    let fixtureRolesCreated = false;
    let verifiedContainerId = "";
    let bootstrapFixtureDirectory = "";
    const docker = (arguments_: string[], input?: string) =>
      spawnSync("docker", arguments_, { encoding: "utf8", input });
    const psql = (user: string, database: string, sql: string, tuplesOnly = false) =>
      docker([
        "exec",
        container,
        "psql",
        "-X",
        "--no-psqlrc",
        "-v",
        "ON_ERROR_STOP=1",
        ...(tuplesOnly ? ["-At"] : []),
        "-U",
        user,
        "-d",
        database,
        "-c",
        sql,
      ]);
    const resetMemberships = `REVOKE inherited_role_a FROM supabase_auth_admin;
           REVOKE inherited_role_a FROM supabase_storage_admin;
            REVOKE inherited_role_b FROM inherited_role_a;
            REVOKE authenticator FROM supabase_storage_admin;
          REVOKE supabase_auth_admin FROM anon, authenticated, service_role, application_role_a, application_role_b;
          REVOKE supabase_storage_admin FROM anon, authenticated, service_role, application_role_a, application_role_b;
          REVOKE supabase_auth_admin FROM inherited_role_a, inherited_role_b, application_role_a, application_role_b;
          REVOKE supabase_storage_admin FROM inherited_role_a, inherited_role_b, application_role_a, application_role_b;
          REVOKE supabase_auth_admin, supabase_storage_admin, inherited_role_a, inherited_role_b, application_role_a, application_role_b FROM unexpected_login_role;
          REVOKE unexpected_login_role FROM supabase_auth_admin, supabase_storage_admin, inherited_role_a, inherited_role_b, application_role_a, application_role_b;
         REVOKE anon, authenticated, service_role, application_role_a, application_role_b FROM supabase_auth_admin;
         REVOKE anon, authenticated, service_role, application_role_a, application_role_b FROM supabase_storage_admin;
         REVOKE application_role_a FROM anon, authenticated, service_role, application_role_b, authenticator;
         REVOKE application_role_b FROM anon, authenticated, service_role, application_role_a;
          REVOKE anon, authenticated, service_role FROM application_role_a, application_role_b;
           REVOKE pg_read_all_data, pg_write_all_data FROM anon, authenticated, service_role, authenticator, unexpected_login_role, application_role_a;
           DO $$ BEGIN IF to_regclass('auth.users') IS NOT NULL THEN EXECUTE 'REVOKE ALL PRIVILEGES ON auth.users FROM authenticator'; END IF; END $$;
           ALTER ROLE anon NOSUPERUSER NOBYPASSRLS;
          ALTER ROLE authenticated NOSUPERUSER NOBYPASSRLS;
          ALTER ROLE service_role NOSUPERUSER NOBYPASSRLS;
           ALTER ROLE authenticator NOSUPERUSER NOBYPASSRLS NOINHERIT;
           DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN ALTER SCHEMA auth OWNER TO supabase_admin; END IF; END $$;
          ALTER ROLE supabase_auth_admin NOSUPERUSER NOBYPASSRLS NOINHERIT;
           ALTER ROLE supabase_storage_admin NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;
          ALTER ROLE unexpected_login_role NOSUPERUSER NOBYPASSRLS;`;
    const revokeTestMemberships = () => psql("supabase_admin", "postgres", resetMemberships);
    const hasExactFailureToken = (
      result: { status: number | null; stdout: string; stderr: string },
      expectedToken: string,
    ) => {
      const output = `${result.stdout}\n${result.stderr}`;
      const tokens = [
        ...new Set(
          [
            ...technicalAcl.matchAll(/RAISE EXCEPTION '([^']+)'/g),
            ...technicalVerifier.matchAll(/RAISE EXCEPTION '([^']+)'/g),
          ].map((match) => match[1]),
        ),
      ];
      const reportedTokens = [...output.matchAll(/\brestore_drill_technical_acl_[a-z_]+\b/g)].map((match) => match[0]);
      const errorPrefix = "(?:psql:[^\\r\\n]+:[1-9][0-9]*: )?ERROR:\\s+";
      const errorLines = output.split(/\r?\n/).filter((line) => new RegExp(`^${errorPrefix}`).test(line));
      const exactError = new RegExp(`^${errorPrefix}(?:[A-Z0-9]{5}:\\s+)?${expectedToken}\\s*$`);

      return (
        result.status !== 0 &&
        errorLines.length === 1 &&
        exactError.test(errorLines[0]) &&
        reportedTokens.length === 1 &&
        reportedTokens[0] === expectedToken &&
        tokens.includes(expectedToken)
      );
    };

    try {
      const startedContainer = docker([
        "run",
        "--detach",
        "--pull=never",
        "--name",
        container,
        "--network",
        "none",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        "--read-only",
        "--user=999:999",
        "--tmpfs",
        "/tmp:rw,size=16m,mode=0700,uid=999,gid=999,nosuid,nodev,noexec",
        "--tmpfs",
        "/var/run/postgresql:rw,size=4m,mode=1777,uid=999,gid=999,nosuid,nodev,noexec",
        "--tmpfs",
        "/var/lib/postgresql/data:rw,size=64m,mode=0700,uid=999,gid=999,nosuid,nodev,noexec",
        "--label",
        "com.predikta.restore-drill.harness=technical-acl",
        "--label",
        `com.predikta.restore-drill.run=${runId}`,
        "--cpus=1",
        "--memory=512m",
        "--pids-limit=64",
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        postgresImageId,
      ]);
      expect(startedContainer.status).toBe(0);
      const containerId = startedContainer.stdout.trim();
      expect(containerId).toMatch(/^[a-f0-9]{64}$/);
      const inspection = docker(["container", "inspect", "--format", "{{json .}}", containerId]);
      expect(inspection.status).toBe(0);
      const inspected = JSON.parse(inspection.stdout) as {
        Id: string;
        Image: string;
        Config: { Labels: Record<string, string>; User: string };
        HostConfig: {
          NetworkMode: string;
          ReadonlyRootfs: boolean;
          CapDrop: string[];
          SecurityOpt: string[];
          Tmpfs: Record<string, string>;
          NanoCpus: number;
          Memory: number;
          PidsLimit: number;
        };
      };
      expect(inspected.Id).toBe(containerId);
      expect(inspected.Image).toBe(postgresImageId);
      expect(inspected.Config.Labels).toMatchObject({
        "com.predikta.restore-drill.harness": "technical-acl",
        "com.predikta.restore-drill.run": runId,
      });
      expect(inspected.Config.User).toBe("999:999");
      expect(inspected.HostConfig).toMatchObject({
        NetworkMode: "none",
        ReadonlyRootfs: true,
        CapDrop: ["ALL"],
        SecurityOpt: ["no-new-privileges:true"],
        NanoCpus: 1_000_000_000,
        Memory: 536_870_912,
        PidsLimit: 64,
      });
      expect(inspected.HostConfig.Tmpfs).toEqual({
        "/tmp": "rw,size=16m,mode=0700,uid=999,gid=999,nosuid,nodev,noexec",
        "/var/run/postgresql": "rw,size=4m,mode=1777,uid=999,gid=999,nosuid,nodev,noexec",
        "/var/lib/postgresql/data": "rw,size=64m,mode=0700,uid=999,gid=999,nosuid,nodev,noexec",
      });
      verifiedContainerId = containerId;
      started = true;

      bootstrapFixtureDirectory = mkdtempSync(join(tmpdir(), "predikta-technical-acl-fixture-"));
      copyFileSync(restoreDrillTechnicalAclScript, join(bootstrapFixtureDirectory, "restore-drill-technical-acl.sql"));
      copyFileSync(
        restoreDrillTechnicalAclVerifierScript,
        join(bootstrapFixtureDirectory, "restore-drill-technical-acl-verify.sql"),
      );
      writeFileSync(
        join(bootstrapFixtureDirectory, "bootstrap.sql"),
        `SELECT set_config('predikta.restore_drill_run_id', '${runId}', false);\n\\ir restore-drill-technical-acl.sql\n`,
        "utf8",
      );
      expect(docker(["exec", container, "mkdir", "-p", "/tmp/technical-acl"]).status).toBe(0);
      for (const file of [
        "restore-drill-technical-acl.sql",
        "restore-drill-technical-acl-verify.sql",
        "bootstrap.sql",
      ]) {
        expect(
          docker(
            ["exec", "-i", container, "sh", "-ceu", 'cat > "$1"', "sh", `/tmp/technical-acl/${file}`],
            readFileSync(join(bootstrapFixtureDirectory, file), "utf8"),
          ).status,
        ).toBe(0);
      }

      let ready = false;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const firstPostmasterStart = psql("postgres", "postgres", "SELECT pg_postmaster_start_time()::text;", true);
        if (firstPostmasterStart.status === 0) {
          spawnSync("sleep", ["1"]);
          const secondPostmasterStart = psql("postgres", "postgres", "SELECT pg_postmaster_start_time()::text;", true);
          if (
            secondPostmasterStart.status === 0 &&
            firstPostmasterStart.stdout.trim() === secondPostmasterStart.stdout.trim()
          ) {
            ready = true;
            break;
          }
        }
        spawnSync("sleep", ["1"]);
      }
      expect(ready).toBe(true);
      const roleSetup = psql(
        "postgres",
        "postgres",
        "CREATE ROLE supabase_admin SUPERUSER LOGIN; CREATE ROLE supabase_auth_admin NOINHERIT LOGIN; CREATE ROLE supabase_storage_admin NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; CREATE ROLE authenticator NOINHERIT LOGIN; CREATE ROLE inherited_role_a NOLOGIN; CREATE ROLE inherited_role_b NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE application_role_a NOLOGIN; CREATE ROLE application_role_b NOLOGIN; CREATE ROLE unexpected_login_role LOGIN; GRANT anon, authenticated, service_role TO authenticator; GRANT anon, authenticated, service_role, pg_monitor, pg_read_all_data, pg_signal_backend TO postgres;",
      );
      expect(roleSetup.status, `${roleSetup.stdout}\n${roleSetup.stderr}`).toBe(0);
      fixtureRolesCreated = true;

      const createFixture = (asView = false) => {
        expect(
          psql("supabase_admin", "postgres", "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);").status,
        ).toBe(0);
        expect(
          psql("supabase_admin", "postgres", "CREATE DATABASE predikta_restore_drill OWNER supabase_admin;").status,
        ).toBe(0);
        const usersRelation = asView
          ? "CREATE VIEW auth.users AS SELECT 1::integer AS id;"
          : "CREATE TABLE auth.users (id integer, email text);";
        expect(
          psql(
            "supabase_admin",
            "predikta_restore_drill",
            `CREATE SCHEMA auth; CREATE SCHEMA storage; ${usersRelation} CREATE TABLE storage.buckets (id integer); CREATE TABLE storage.objects (id integer);`,
          ).status,
        ).toBe(0);
      };
      const runBootstrap = (script = "/tmp/technical-acl/bootstrap.sql") =>
        docker([
          "exec",
          "-i",
          container,
          "psql",
          "-X",
          "--no-psqlrc",
          "-v",
          "ON_ERROR_STOP=1",
          "-v",
          `expected_run_id=${runId}`,
          "-U",
          "supabase_admin",
          "-d",
          "predikta_restore_drill",
          "-f",
          script,
        ]);
      const runTechnicalVerifier = () =>
        docker(
          [
            "exec",
            "-i",
            container,
            "psql",
            "-X",
            "--no-psqlrc",
            "-v",
            "ON_ERROR_STOP=1",
            "-U",
            "supabase_admin",
            "-d",
            "predikta_restore_drill",
          ],
          `BEGIN;\nSET LOCAL search_path = pg_catalog;\n${technicalVerifier}\nROLLBACK;`,
        );

      // One docker exec per phase. Recreate the database and reconnect after
      // bootstrap so session-local settings cannot leak into verification.
      const runRejectedCase = (
        mutation: string | null,
        bootstrapExpectedToken: string,
        verifierExpectedToken: string,
        asView = false,
      ) => {
        const fixture = asView
          ? "CREATE VIEW auth.users AS SELECT 1::integer AS id;"
          : "CREATE TABLE auth.users (id integer, email text);";
        const prepareVerifier = asView
          ? "GRANT USAGE ON SCHEMA auth TO supabase_auth_admin; GRANT SELECT, INSERT, UPDATE, DELETE ON auth.users TO supabase_auth_admin; GRANT USAGE ON SCHEMA storage TO supabase_storage_admin; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.buckets, storage.objects TO supabase_storage_admin;"
          : "\\i /tmp/technical-acl/bootstrap.sql";
        for (const phase of ["bootstrap", "verify"] as const) {
          const result = docker(
            [
              "exec",
              "-i",
              container,
              "psql",
              "-X",
              "-q",
              "-v",
              "ON_ERROR_STOP=1",
              "-v",
              `expected_run_id=${runId}`,
              "-U",
              "supabase_admin",
              "-d",
              "postgres",
            ],
            [
              resetMemberships,
              "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);",
              "CREATE DATABASE predikta_restore_drill OWNER supabase_admin;",
              "\\connect predikta_restore_drill",
              "CREATE SCHEMA auth; CREATE SCHEMA storage;",
              fixture,
              "CREATE TABLE storage.buckets(id integer); CREATE TABLE storage.objects(id integer);",
              phase === "verify" ? prepareVerifier : "",
              "\\connect predikta_restore_drill",
              mutation ?? "",
              "\\connect predikta_restore_drill",
              `\\echo checking-${phase}`,
              phase === "bootstrap"
                ? "\\i /tmp/technical-acl/bootstrap.sql"
                : "BEGIN;\n\\i /tmp/technical-acl/restore-drill-technical-acl-verify.sql\nROLLBACK;",
            ].join("\n") + "\n",
          );
          // An error in setup or mutation must never satisfy a rejection case.
          expect(result.stdout, result.stderr).toContain(`checking-${phase}`);
          const expected = phase === "bootstrap" ? bootstrapExpectedToken : verifierExpectedToken;
          expect(hasExactFailureToken(result, expected), `${mutation ?? "invalid relation"}\n${result.stderr}`).toBe(
            true,
          );
        }
      };
      const runAcceptedCase = (mutation: string) => {
        expect(revokeTestMemberships().status).toBe(0);
        try {
          createFixture();
          expect(psql("supabase_admin", "predikta_restore_drill", mutation).status).toBe(0);
          expect(runBootstrap().status, mutation).toBe(0);
          expect(runTechnicalVerifier().status, mutation).toBe(0);
        } finally {
          expect(revokeTestMemberships().status).toBe(0);
        }
      };

      expect(revokeTestMemberships().status).toBe(0);
      try {
        createFixture();
        const acceptedBootstrap = runBootstrap();
        expect(acceptedBootstrap.status, `${acceptedBootstrap.stdout}\n${acceptedBootstrap.stderr}`).toBe(0);
        const acceptedVerifier = runTechnicalVerifier();
        expect(acceptedVerifier.status, `${acceptedVerifier.stdout}\n${acceptedVerifier.stderr}`).toBe(0);
        const directGrants = psql(
          "supabase_admin",
          "predikta_restore_drill",
          `SELECT string_agg(grant_line, E'\\n' ORDER BY grant_line)
             FROM (
               SELECT format('schema:%s:%s:%s:%s', schema.nspname, target.rolname, privilege.privilege_type, privilege.is_grantable) AS grant_line
                 FROM pg_namespace schema
                 JOIN pg_roles target ON target.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
                 CROSS JOIN LATERAL aclexplode(coalesce(schema.nspacl, acldefault('n', schema.nspowner))) privilege
                WHERE schema.nspname IN ('auth', 'storage') AND privilege.grantee = target.oid
               UNION ALL
               SELECT format('table:%s.%s:%s:%s:%s', schema.nspname, relation.relname, target.rolname, privilege.privilege_type, privilege.is_grantable)
                 FROM pg_class relation
                 JOIN pg_namespace schema ON schema.oid = relation.relnamespace
                 JOIN pg_roles target ON target.rolname IN ('supabase_auth_admin', 'supabase_storage_admin')
                 CROSS JOIN LATERAL aclexplode(coalesce(relation.relacl, acldefault('r', relation.relowner))) privilege
                WHERE (schema.nspname, relation.relname) IN (('auth', 'users'), ('storage', 'buckets'), ('storage', 'objects'))
                  AND privilege.grantee = target.oid
             ) grants;`,
          true,
        );
        expect(directGrants.status).toBe(0);
        expect(directGrants.stdout.trim()).toBe(
          [
            "schema:auth:supabase_auth_admin:USAGE:f",
            "schema:storage:supabase_storage_admin:USAGE:f",
            "table:auth.users:supabase_auth_admin:DELETE:f",
            "table:auth.users:supabase_auth_admin:INSERT:f",
            "table:auth.users:supabase_auth_admin:SELECT:f",
            "table:auth.users:supabase_auth_admin:UPDATE:f",
            "table:storage.buckets:supabase_storage_admin:DELETE:f",
            "table:storage.buckets:supabase_storage_admin:INSERT:f",
            "table:storage.buckets:supabase_storage_admin:SELECT:f",
            "table:storage.buckets:supabase_storage_admin:UPDATE:f",
            "table:storage.objects:supabase_storage_admin:DELETE:f",
            "table:storage.objects:supabase_storage_admin:INSERT:f",
            "table:storage.objects:supabase_storage_admin:SELECT:f",
            "table:storage.objects:supabase_storage_admin:UPDATE:f",
          ].join("\n"),
        );
      } finally {
        expect(revokeTestMemberships().status).toBe(0);
      }

      for (const [mutation, bootstrapExpectedToken, verifierExpectedToken] of [
        [
          "GRANT SELECT ON auth.users TO PUBLIC;",
          "restore_drill_technical_acl_unexpected_login_access",
          "restore_drill_technical_acl_unexpected_login_access",
        ],
        [
          "GRANT SELECT ON auth.users TO inherited_role_a; GRANT inherited_role_a TO supabase_auth_admin;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT inherited_role_b TO inherited_role_a; GRANT inherited_role_a TO supabase_auth_admin;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT SELECT (id) ON auth.users TO supabase_auth_admin;",
          "restore_drill_technical_acl_column_privilege",
          "restore_drill_technical_acl_column_privilege",
        ],
        [
          "GRANT SELECT ON auth.users TO supabase_auth_admin WITH GRANT OPTION;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_dml_missing",
        ],
        [
          "GRANT TRUNCATE ON auth.users TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT REFERENCES ON auth.users TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT TRIGGER ON auth.users TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT CREATE ON SCHEMA auth TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
      ] as const) {
        runRejectedCase(mutation, bootstrapExpectedToken, verifierExpectedToken);
      }

      for (const [mutation, bootstrapExpectedToken, verifierExpectedToken] of [
        [
          "GRANT USAGE ON SCHEMA storage TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT SELECT ON storage.objects TO supabase_auth_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT USAGE ON SCHEMA auth TO supabase_storage_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "GRANT SELECT ON auth.users TO supabase_storage_admin;",
          "restore_drill_technical_acl_preexisting_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "ALTER ROLE supabase_auth_admin SUPERUSER;",
          "restore_drill_technical_acl_unexpected_privilege",
          "restore_drill_technical_acl_unexpected_privilege",
        ],
        [
          "ALTER SCHEMA storage OWNER TO supabase_storage_admin;",
          "restore_drill_technical_acl_owner_invalid",
          "restore_drill_technical_acl_owner_invalid",
        ],
        [
          "GRANT inherited_role_a TO supabase_auth_admin;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT supabase_auth_admin TO inherited_role_a;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT inherited_role_a TO supabase_storage_admin;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT supabase_storage_admin TO inherited_role_a;",
          "restore_drill_technical_acl_membership_present",
          "restore_drill_technical_acl_membership_present",
        ],
        [
          "GRANT authenticator TO supabase_storage_admin WITH ADMIN OPTION;",
          "restore_drill_technical_acl_application_membership_present",
          "restore_drill_technical_acl_application_membership_present",
        ],
        [
          "GRANT authenticator TO supabase_storage_admin;",
          "restore_drill_technical_acl_application_membership_present",
          "restore_drill_technical_acl_application_membership_present",
        ],
        [
          "ALTER ROLE supabase_storage_admin BYPASSRLS;",
          "restore_drill_technical_acl_storage_role_invalid",
          "restore_drill_technical_acl_storage_role_invalid",
        ],
        [
          "GRANT pg_read_all_data TO authenticator;",
          "restore_drill_technical_acl_membership_predefined_privilege_present",
          "restore_drill_technical_acl_membership_predefined_privilege_present",
        ],
        [
          "GRANT SELECT ON auth.users TO authenticator;",
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        ],
        [
          "ALTER ROLE authenticator SUPERUSER;",
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        ],
        [
          "ALTER SCHEMA auth OWNER TO authenticator;",
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        ],
      ] as const) {
        runRejectedCase(mutation, bootstrapExpectedToken, verifierExpectedToken);
      }

      for (const technicalRole of ["supabase_auth_admin"]) {
        for (const applicationRole of ["anon", "authenticated", "service_role"]) {
          runRejectedCase(
            `GRANT ${technicalRole} TO ${applicationRole};`,
            "restore_drill_technical_acl_application_membership_present",
            "restore_drill_technical_acl_application_membership_present",
          );
          runRejectedCase(
            `GRANT ${applicationRole} TO ${technicalRole};`,
            "restore_drill_technical_acl_application_membership_present",
            "restore_drill_technical_acl_application_membership_present",
          );
          runRejectedCase(
            `GRANT ${technicalRole} TO application_role_a; GRANT application_role_a TO ${applicationRole};`,
            "restore_drill_technical_acl_application_membership_present",
            "restore_drill_technical_acl_application_membership_present",
          );
          runRejectedCase(
            `GRANT ${applicationRole} TO application_role_a; GRANT application_role_a TO ${technicalRole};`,
            "restore_drill_technical_acl_application_membership_present",
            "restore_drill_technical_acl_application_membership_present",
          );
        }
      }

      for (const applicationRole of ["anon", "authenticated", "service_role"]) {
        runRejectedCase(
          `GRANT SELECT, INSERT, UPDATE, DELETE ON auth.users TO ${applicationRole};`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
        runRejectedCase(
          `GRANT SELECT (id) ON auth.users TO ${applicationRole};`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
        runRejectedCase(
          `GRANT USAGE, CREATE ON SCHEMA auth TO ${applicationRole};`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
        runRejectedCase(
          `GRANT SELECT ON auth.users TO ${applicationRole} WITH GRANT OPTION;`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
      }

      runRejectedCase(
        "GRANT pg_read_all_data TO authenticated;",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
      );
      runRejectedCase(
        "GRANT pg_write_all_data TO service_role;",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
      );
      runRejectedCase(
        "ALTER ROLE anon SUPERUSER;",
        "restore_drill_technical_acl_application_effective_privilege_present",
        "restore_drill_technical_acl_application_effective_privilege_present",
      );
      runRejectedCase(
        "ALTER SCHEMA auth OWNER TO authenticated;",
        "restore_drill_technical_acl_application_effective_privilege_present",
        "restore_drill_technical_acl_application_effective_privilege_present",
      );
      runRejectedCase(
        "GRANT pg_read_all_data TO application_role_a; GRANT application_role_a TO authenticator;",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
        "restore_drill_technical_acl_membership_predefined_privilege_present",
      );
      runAcceptedCase("GRANT pg_read_all_data TO application_role_a; GRANT authenticated TO application_role_a;");

      for (const mutation of [
        "GRANT SELECT ON auth.users TO unexpected_login_role;",
        "GRANT SELECT ON auth.users TO inherited_role_a; GRANT inherited_role_a TO unexpected_login_role;",
        "GRANT unexpected_login_role TO inherited_role_a; GRANT SELECT ON auth.users TO inherited_role_a;",
        "GRANT pg_read_all_data TO unexpected_login_role;",
        "GRANT SELECT (id) ON auth.users TO unexpected_login_role;",
        "ALTER SCHEMA auth OWNER TO unexpected_login_role;",
        "ALTER ROLE unexpected_login_role SUPERUSER;",
      ]) {
        runRejectedCase(
          mutation,
          "restore_drill_technical_acl_unexpected_login_access",
          "restore_drill_technical_acl_unexpected_login_access",
        );
      }

      for (const [publicAcl] of [
        ["GRANT SELECT, INSERT, UPDATE, DELETE ON auth.users TO PUBLIC;"],
        ["GRANT SELECT (id) ON auth.users TO PUBLIC;"],
        ["GRANT USAGE, CREATE ON SCHEMA auth TO PUBLIC;"],
      ] as const) {
        runRejectedCase(
          publicAcl,
          "restore_drill_technical_acl_unexpected_login_access",
          "restore_drill_technical_acl_unexpected_login_access",
        );
      }

      for (const protectedTable of ["auth.users", "storage.buckets", "storage.objects"]) {
        runRejectedCase(
          `GRANT SELECT ON ${protectedTable} TO authenticator;`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
        for (const applicationRole of ["anon", "authenticated", "service_role"]) {
          runRejectedCase(
            `GRANT SELECT ON ${protectedTable} TO ${applicationRole};`,
            "restore_drill_technical_acl_application_effective_privilege_present",
            "restore_drill_technical_acl_application_effective_privilege_present",
          );
        }
      }

      for (const protectedSchema of ["auth", "storage"]) {
        runRejectedCase(
          `GRANT USAGE ON SCHEMA ${protectedSchema} TO authenticator;`,
          "restore_drill_technical_acl_application_effective_privilege_present",
          "restore_drill_technical_acl_application_effective_privilege_present",
        );
        for (const applicationRole of ["anon", "authenticated", "service_role"]) {
          runRejectedCase(
            `GRANT USAGE ON SCHEMA ${protectedSchema} TO ${applicationRole};`,
            "restore_drill_technical_acl_application_effective_privilege_present",
            "restore_drill_technical_acl_application_effective_privilege_present",
          );
        }
      }

      runRejectedCase(
        "GRANT SELECT ON auth.users TO application_role_a; GRANT application_role_a TO authenticated;",
        "restore_drill_technical_acl_application_effective_privilege_present",
        "restore_drill_technical_acl_application_effective_privilege_present",
      );
      runAcceptedCase("GRANT SELECT ON auth.users TO application_role_a; GRANT authenticated TO application_role_a;");

      runRejectedCase(
        null,
        "restore_drill_technical_acl_owner_invalid",
        "restore_drill_technical_acl_owner_invalid",
        true,
      );

      const widenedBootstrap = join(bootstrapFixtureDirectory, "widened-bootstrap.sql");
      writeFileSync(
        widenedBootstrap,
        readFileSync(join(bootstrapFixtureDirectory, "restore-drill-technical-acl.sql"), "utf8").replace(
          "\\ir restore-drill-technical-acl-verify.sql",
          "GRANT TRUNCATE ON auth.users TO supabase_auth_admin;\n\\ir restore-drill-technical-acl-verify.sql",
        ),
        "utf8",
      );
      const widenedEntry = join(bootstrapFixtureDirectory, "widened-entry.sql");
      writeFileSync(
        widenedEntry,
        `SELECT set_config('predikta.restore_drill_run_id', '${runId}', false);\n\\ir widened-bootstrap.sql\n`,
        "utf8",
      );
      expect(
        docker(
          ["exec", "-i", container, "sh", "-ceu", 'cat > "$1"', "sh", "/tmp/technical-acl/widened-bootstrap.sql"],
          readFileSync(widenedBootstrap, "utf8"),
        ).status,
      ).toBe(0);
      expect(
        docker(
          ["exec", "-i", container, "sh", "-ceu", 'cat > "$1"', "sh", "/tmp/technical-acl/widened-entry.sql"],
          readFileSync(widenedEntry, "utf8"),
        ).status,
      ).toBe(0);
      expect(revokeTestMemberships().status).toBe(0);
      createFixture();
      expect(
        hasExactFailureToken(
          runBootstrap("/tmp/technical-acl/widened-entry.sql"),
          "restore_drill_technical_acl_preexisting_privilege",
        ),
      ).toBe(true);
    } finally {
      if (started) {
        if (fixtureRolesCreated) {
          revokeTestMemberships();
          psql("supabase_admin", "postgres", "DROP DATABASE IF EXISTS predikta_restore_drill WITH (FORCE);");
        }
      }
      if (started) {
        expect(verifiedContainerId).toMatch(/^[a-f0-9]{64}$/);
        const inspection = docker(["container", "inspect", "--format", "{{.Id}}", verifiedContainerId]);
        expect(inspection.status).toBe(0);
        expect(inspection.stdout.trim()).toBe(verifiedContainerId);
        expect(docker(["rm", "-f", verifiedContainerId]).status).toBe(0);
        expect(docker(["container", "inspect", verifiedContainerId]).status).not.toBe(0);
      }
      if (bootstrapFixtureDirectory) rmSync(bootstrapFixtureDirectory, { force: true, recursive: true });
    }
  }, 360_000);

  it("odrzuca istniejący target, więc restore bez clean nie może użyć ponownie bazy", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-prepare-"));
    const binDirectory = join(directory, "bin");
    const psqlLog = join(directory, "psql.log");
    const pgRestoreLog = join(directory, "pg-restore.log");
    const realtimeRoleCreatedFile = join(directory, "realtime-role-created");
    const readOnlyRoleCreatedFile = join(directory, "read-only-role-created");
    const readOnlyRoleNeutralizedFile = join(directory, "read-only-role-neutralized");
    const runId = "0123456789abcdef0123456789abcdef";

    try {
      mkdirSync(binDirectory);
      writeFileSync(
        join(binDirectory, "psql"),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$PSQL_LOG"
case " $* " in
  *"SELECT current_database();"*) if [[ "$*" == *"--dbname postgres"* ]]; then printf '%s\\n' postgres; else printf '%s\\n' predikta_restore_drill; fi ;;
  *"SHOW predikta.restore_drill_run_id;"*) if [ -n "\${PSQL_RUN_MARKER:-}" ]; then printf '%s\\n' "$PSQL_RUN_MARKER"; else printf '%s\\n' "$RESTORE_DRILL_RUN_ID"; fi ;;
  *"FROM pg_roles WHERE rolname = 'supabase_realtime_admin'"*)
    if [ -n "\${PSQL_ROLE_CREATED_FILE:-}" ] && [ -f "$PSQL_ROLE_CREATED_FILE" ]; then
      printf '%s\\n' 'supabase_realtime_admin|f|f|f|f|f|f|f|-1'
    else case "\${PSQL_REALTIME_ROLE_STATE:-absent}" in
      absent) ;;
      valid) printf '%s\\n' 'supabase_realtime_admin|f|f|f|f|f|f|f|-1' ;;
      invalid) printf '%s\\n' 'supabase_realtime_admin|t|f|f|f|f|f|f|-1' ;;
      *) exit 96 ;;
    esac; fi ;;
  *"CREATE ROLE supabase_realtime_admin WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;"*)
    [ "\${PSQL_CREATE_ROLE_FAIL:-false}" != true ] || exit 95
    : > "$PSQL_ROLE_CREATED_FILE" ;;
  *"GRANT supabase_realtime_admin TO postgres;"*) [ "\${PSQL_GRANT_FAIL:-false}" != true ] || exit 94 ;;
  *"parent.rolname = 'authenticator' AND member.rolname = 'supabase_storage_admin'"*)
    case "\${PSQL_STORAGE_AUTHENTICATOR_MEMBERSHIP_STATE:-removed}" in removed) printf '%s\n' 0 ;; present) printf '%s\n' 1 ;; *) exit 87 ;; esac ;;
  *"count(*) FROM pg_auth_members"*)
    case "\${PSQL_READ_ONLY_MEMBERSHIP_STATE:-safe}" in safe) printf '%s\n' 0 ;; unsafe) printf '%s\n' 1 ;; *) exit 92 ;; esac ;;
  *"rolname = 'supabase_read_only_user'"*)
    if { [ -n "\${PSQL_READ_ONLY_ROLE_CREATED_FILE:-}" ] && [ -f "$PSQL_READ_ONLY_ROLE_CREATED_FILE" ]; } || { [ -n "\${PSQL_READ_ONLY_ROLE_NEUTRALIZED_FILE:-}" ] && [ -f "$PSQL_READ_ONLY_ROLE_NEUTRALIZED_FILE" ]; }; then
      printf '%s\n' 'supabase_read_only_user|f|f|f|f|f|f|f|-1'
    else case "\${PSQL_READ_ONLY_ROLE_STATE:-initial}" in
      initial) printf '%s\n' 'supabase_read_only_user|f|f|f|f|f|f|f|-1' ;;
      missing) ;;
      unsafe) printf '%s\n' 'supabase_read_only_user|t|f|f|f|f|f|f|-1' ;;
      normalizable) printf '%s\n' 'supabase_read_only_user|f|t|f|f|t|f|t|-1' ;;
      *) exit 93 ;;
    esac; fi ;;
  *"CREATE ROLE supabase_read_only_user WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;"*)
    [ "\${PSQL_READ_ONLY_CREATE_ROLE_FAIL:-false}" != true ] || exit 91
    : > "$PSQL_READ_ONLY_ROLE_CREATED_FILE" ;;
  *"ALTER ROLE supabase_read_only_user NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE pg_read_all_data FROM supabase_read_only_user;"*)
    [ "\${PSQL_READ_ONLY_NEUTRALIZE_FAIL:-false}" != true ] || exit 90
    : > "$PSQL_READ_ONLY_ROLE_NEUTRALIZED_FILE" ;;
  *"REVOKE pg_read_all_data FROM supabase_read_only_user;"*) : ;;
  *"rolname = 'supabase_storage_admin'"*)
    case "\${PSQL_STORAGE_ROLE_STATE:-normalizable}" in
      normalizable) printf '%s\n' 'supabase_storage_admin|f|t|f|f|t|f|t|1' ;;
      normalized) printf '%s\n' 'supabase_storage_admin|f|f|f|f|f|f|f|-1' ;;
      *) exit 89 ;;
    esac ;;
  *"ALTER ROLE supabase_storage_admin NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE authenticator FROM supabase_storage_admin;"*)
    [ "\${PSQL_STORAGE_ROLE_NORMALIZE_FAIL:-false}" != true ] || exit 88 ;;
  *"FROM pg_auth_members"*)
    if [ "\${PSQL_MEMBERSHIP_STATE:-valid}" = valid ]; then printf '%s\\n' 'supabase_realtime_admin|postgres|f'; fi ;;
  *"pg_database"*) if [ "\${PSQL_TARGET_EXISTS:-false}" = true ]; then printf '1\\n'; fi ;;
  *"CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;"*) : ;;
  *) exit 97 ;;
esac
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(join(binDirectory, "pg_restore"), '#!/usr/bin/env bash\n: > "$PG_RESTORE_LOG"\n', {
        encoding: "utf8",
        mode: 0o755,
      });

      const environment = {
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH}`,
        POSTGRES_HOST: "restore-drill-db",
        POSTGRES_PASSWORD: "scratch-password",
        POSTGRES_PORT: "5432",
        PG_RESTORE_LOG: pgRestoreLog,
        PSQL_LOG: psqlLog,
        PSQL_ROLE_CREATED_FILE: realtimeRoleCreatedFile,
        PSQL_READ_ONLY_ROLE_CREATED_FILE: readOnlyRoleCreatedFile,
        PSQL_READ_ONLY_ROLE_NEUTRALIZED_FILE: readOnlyRoleNeutralizedFile,
        PSQL_READ_ONLY_ROLE_STATE: "initial",
        PSQL_STORAGE_ROLE_STATE: "normalized",
        PSQL_STORAGE_AUTHENTICATOR_MEMBERSHIP_STATE: "removed",
        RESTORE_DRILL_RUN_ID: runId,
      };
      const success = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: environment,
      });

      expect(success.status, `${success.stdout}${success.stderr}`).toBe(0);
      expect(success.stdout).toBe("stage=prepare result=success\n");
      const calls = readFileSync(psqlLog, "utf8");
      expect(calls).toContain("--dbname postgres");
      expect(calls).toContain(
        "CREATE ROLE supabase_realtime_admin WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;",
      );
      expect(calls).toContain("GRANT supabase_realtime_admin TO postgres;");
      expect(calls).toContain("REVOKE pg_read_all_data FROM supabase_read_only_user;");
      expect(calls).toContain(
        "ALTER ROLE supabase_storage_admin NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE authenticator FROM supabase_storage_admin;",
      );
      expect(calls).toContain("CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;");
      expect(calls).toContain("--dbname predikta_restore_drill");
      expect(calls.indexOf("CREATE ROLE supabase_realtime_admin")).toBeLessThan(calls.indexOf("CREATE DATABASE"));
      expect(calls.indexOf("GRANT supabase_realtime_admin TO postgres;")).toBeLessThan(
        calls.indexOf("CREATE DATABASE"),
      );
      expect(calls.indexOf("REVOKE pg_read_all_data FROM supabase_read_only_user;")).toBeLessThan(
        calls.indexOf("CREATE DATABASE"),
      );
      expect(calls.indexOf("ALTER ROLE supabase_storage_admin")).toBeLessThan(calls.indexOf("CREATE DATABASE"));

      writeFileSync(psqlLog, "", "utf8");
      rmSync(realtimeRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleNeutralizedFile, { force: true });
      const missingReadOnly = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_READ_ONLY_ROLE_STATE: "missing" },
      });

      expect(missingReadOnly.status, `${missingReadOnly.stdout}${missingReadOnly.stderr}`).toBe(0);
      const missingReadOnlyCalls = readFileSync(psqlLog, "utf8");
      expect(missingReadOnlyCalls).toContain(
        "CREATE ROLE supabase_read_only_user WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1;",
      );
      expect(missingReadOnlyCalls).toContain("REVOKE pg_read_all_data FROM supabase_read_only_user;");
      expect(missingReadOnlyCalls.indexOf("CREATE ROLE supabase_read_only_user")).toBeLessThan(
        missingReadOnlyCalls.indexOf("CREATE DATABASE"),
      );

      writeFileSync(psqlLog, "", "utf8");
      rmSync(realtimeRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleNeutralizedFile, { force: true });
      const normalizableReadOnly = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_READ_ONLY_ROLE_STATE: "normalizable" },
      });

      expect(normalizableReadOnly.status, `${normalizableReadOnly.stdout}${normalizableReadOnly.stderr}`).toBe(0);
      const normalizableReadOnlyCalls = readFileSync(psqlLog, "utf8");
      expect(normalizableReadOnlyCalls).toContain(
        "ALTER ROLE supabase_read_only_user NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB NOLOGIN NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1; REVOKE pg_read_all_data FROM supabase_read_only_user;",
      );

      writeFileSync(psqlLog, "", "utf8");
      rmSync(realtimeRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleCreatedFile, { force: true });
      rmSync(readOnlyRoleNeutralizedFile, { force: true });
      const unsafeReadOnlyMembership = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_READ_ONLY_MEMBERSHIP_STATE: "unsafe" },
      });

      expect(unsafeReadOnlyMembership.status).not.toBe(0);
      expect(unsafeReadOnlyMembership.stdout).toBe(
        "stage=prepare result=failed code=read_only_role_membership_unsafe\n",
      );
      const unsafeReadOnlyMembershipCalls = readFileSync(psqlLog, "utf8");
      expect(unsafeReadOnlyMembershipCalls).not.toContain("ALTER ROLE supabase_read_only_user");
      expect(unsafeReadOnlyMembershipCalls).not.toContain("CREATE DATABASE");

      writeFileSync(psqlLog, "", "utf8");
      rmSync(realtimeRoleCreatedFile, { force: true });
      const existingValid = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_REALTIME_ROLE_STATE: "valid" },
      });

      expect(existingValid.status, `${existingValid.stdout}${existingValid.stderr}`).toBe(0);
      const existingValidCalls = readFileSync(psqlLog, "utf8");
      expect(existingValidCalls).not.toContain("CREATE ROLE supabase_realtime_admin");
      expect(existingValidCalls).toContain("GRANT supabase_realtime_admin TO postgres;");
      expect(existingValidCalls).toContain(
        "CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;",
      );

      for (const [name, variables, errorCode] of [
        ["nieprawidłowa rola", { PSQL_REALTIME_ROLE_STATE: "invalid" }, "realtime_role_invalid"],
        [
          "błąd neutralizacji roli read-only",
          { PSQL_READ_ONLY_NEUTRALIZE_FAIL: "true" },
          "read_only_role_neutralize_failed",
        ],
        ["błąd utworzenia roli", { PSQL_CREATE_ROLE_FAIL: "true" }, "realtime_role_create_failed"],
        ["błąd nadania członkostwa", { PSQL_GRANT_FAIL: "true" }, "realtime_role_membership_grant_failed"],
        ["nieprawidłowe członkostwo", { PSQL_MEMBERSHIP_STATE: "invalid" }, "realtime_role_membership_invalid"],
        [
          "błąd normalizacji roli storage",
          { PSQL_STORAGE_ROLE_NORMALIZE_FAIL: "true" },
          "storage_admin_role_normalize_failed",
        ],
        [
          "nieprawidłowy baseline roli storage",
          { PSQL_STORAGE_ROLE_STATE: "normalizable" },
          "storage_admin_role_state_unsafe",
        ],
        [
          "pozostałe członkostwo authenticator roli storage",
          { PSQL_STORAGE_AUTHENTICATOR_MEMBERSHIP_STATE: "present" },
          "storage_admin_role_membership_unsafe",
        ],
      ] as const) {
        writeFileSync(psqlLog, "", "utf8");
        rmSync(realtimeRoleCreatedFile, { force: true });
        rmSync(readOnlyRoleCreatedFile, { force: true });
        const failed = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
          encoding: "utf8",
          env: { ...environment, ...variables },
        });

        expect(failed.status, `${name}: ${failed.stdout}${failed.stderr}`).not.toBe(0);
        expect(failed.stdout).toBe(`stage=prepare result=failed code=${errorCode}\n`);
        expect(readFileSync(psqlLog, "utf8"), name).not.toContain("CREATE DATABASE");
      }

      writeFileSync(psqlLog, "", "utf8");
      rmSync(realtimeRoleCreatedFile, { force: true });
      const existing = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_TARGET_EXISTS: "true", PSQL_REALTIME_ROLE_STATE: "valid" },
      });

      expect(existing.status).not.toBe(0);
      expect(existing.stdout).toBe("stage=prepare result=failed code=target_exists\n");
      expect(readFileSync(psqlLog, "utf8")).not.toContain("CREATE DATABASE");
      expect(existsSync(pgRestoreLog)).toBe(false);

      writeFileSync(psqlLog, "", "utf8");
      const invalidMarker = spawnSync("bash", [restoreDrillRunnerScript, "--prepare-db"], {
        encoding: "utf8",
        env: { ...environment, PSQL_RUN_MARKER: "f".repeat(32) },
      });

      expect(invalidMarker.status).not.toBe(0);
      expect(invalidMarker.stdout).toBe("stage=prepare result=failed code=wrong_run_marker\n");
      expect(readFileSync(psqlLog, "utf8")).not.toContain("CREATE DATABASE");

      writeFileSync(psqlLog, "", "utf8");
      const check = spawnSync("bash", [restoreDrillRunnerScript, "--check-db"], {
        encoding: "utf8",
        env: environment,
      });

      expect(check.status).toBe(0);
      expect(check.stdout).toBe("stage=preflight result=success\n");
      expect(readFileSync(psqlLog, "utf8")).toContain("--dbname postgres");
      expect(readFileSync(psqlLog, "utf8")).not.toContain("--dbname predikta_restore_drill");
      expect(readFileSync(psqlLog, "utf8")).not.toContain("supabase_realtime_admin");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("wymaga targetu dla trybów po prepare, a check pozostawia control postgres", () => {
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(runner).toContain("--prepare-db");
    expect(runner).toContain("assert_control_connection");
    expect(runner).toContain("assert_target_connection");
    expect(runner).toContain("--restore|--verify|--check-db|--prepare-db|--backup-id-hash");
    expect(runner).toContain("target_missing");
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

  it("normalizuje strumień stderr pg_restore do whitelistowanej diagnozy TOC", () => {
    const secret = "pg-restore-control-secret";
    const url = `https://private.example.test/restore?token=${secret}`;
    const stderr = [
      "pg_restore: error: could not execute query: ERROR:  42501: permission denied to create extension",
      "pg_restore: while PROCESSING TOC:",
      "pg_restore: from TOC entry 123; 3079 123 EXTENSION hstore postgres",
      `Command was: CREATE EXTENSION hstore WITH SCHEMA private_schema; -- ${url} ${secret}`,
      "x".repeat(20_000),
    ].join("\n");

    const result = spawnSync("node", [pgRestoreDiagnosticParser], { encoding: "utf8", input: stderr });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain(secret);
    expect(result.stdout).not.toContain(url);
    expect(result.stderr).toBe("");
  });

  it("akceptuje surową lub prefiksowaną linię verifiera z opcjonalnym SQLSTATE", () => {
    const secret = "verifier-parser-secret";
    const privatePath = "/private/restore/verifier.sql";
    const known = "restore_drill_wrong_database";
    for (const [input, expected] of [
      [`ERROR:  ${known}`, `detail=${known} line=unknown\n`],
      [`psql:${privatePath}:54: ERROR: ${known}`, `detail=${known} line=54\n`],
      [`psql:${privatePath}:54: ERROR:\t${known}`, `detail=${known} line=54\n`],
      [`psql:${privatePath}:54: ERROR:  P0001: ${known}`, `detail=${known} line=54\n`],
    ]) {
      const result = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
        encoding: "utf8",
        input: [input, `raw ${secret}`].join("\n"),
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe(expected);
      expect(`${result.stdout}${result.stderr}`).not.toContain(secret);
      expect(`${result.stdout}${result.stderr}`).not.toContain(privatePath);
    }
  });

  it("emituje tylko zamknięty identyfikator polityki dla rozbieżności predykatu", () => {
    const detail = "restore_drill_critical_policy_predicate_mismatch";
    const policyId = "profiles_update";
    const rawPredicate = "auth.uid()=private_user_id";
    const cases = [
      {
        input: `psql:/private/verifier.sql:54: ERROR:  ${detail} policy_id=${policyId}`,
        output: `detail=${detail} policy_id=${policyId} line=54\n`,
      },
      {
        input: `ERROR:  ${detail} policy_id=unknown_policy`,
        output: "detail=unknown line=unknown\n",
      },
      {
        input: `ERROR:  ${detail}`,
        output: "detail=unknown line=unknown\n",
      },
      {
        input: `ERROR:  ${detail} policy_id=${policyId} predicate=${rawPredicate}`,
        output: "detail=unknown line=unknown\n",
      },
    ];

    for (const { input, output } of cases) {
      const result = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
        encoding: "utf8",
        input,
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe(output);
      expect(`${result.stdout}${result.stderr}`).not.toContain(rawPredicate);
      expect(`${result.stdout}${result.stderr}`).not.toContain("unknown_policy");
    }
  });

  it("emituje tylko zamkniętą tabelę i rodzaj rozbieżności kontraktu polityk", () => {
    const detail = "restore_drill_critical_policy_contract_mismatch";
    const policyName = "private_policy_name";
    const rawPredicate = "auth.uid()=private_user_id";
    const cases = [
      {
        input: `psql:/private/verifier.sql:54: ERROR:  ${detail} table=user_roles kind=extra`,
        output: `detail=${detail} table=user_roles kind=extra line=54\n`,
      },
      {
        input: `ERROR:  ${detail} table=unknown kind=extra`,
        output: `detail=${detail} table=unknown kind=extra line=unknown\n`,
      },
      {
        input: `ERROR:  ${detail} table=unknown_table kind=missing`,
        output: "detail=unknown line=unknown\n",
      },
      {
        input: `ERROR:  ${detail} table=user_roles kind=extra policy_name=${policyName}`,
        output: "detail=unknown line=unknown\n",
      },
      {
        input: `ERROR:  ${detail} table=user_roles kind=extra predicate=${rawPredicate}`,
        output: "detail=unknown line=unknown\n",
      },
    ];

    for (const { input, output } of cases) {
      const result = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
        encoding: "utf8",
        input,
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe(output);
      expect(`${result.stdout}${result.stderr}`).not.toContain(policyName);
      expect(`${result.stdout}${result.stderr}`).not.toContain(rawPredicate);
    }
  });

  it("ładuje tokeny ACL wyłącznie ze statycznego, zaufanego siblinga verifiera", () => {
    const aclToken = "restore_drill_technical_acl_unexpected_privilege";
    const directory = mkdtempSync(join(tmpdir(), "predikta-verify-parser-acl-"));
    const verifier = join(directory, "restore-drill-verify.sql");
    const sibling = join(directory, "restore-drill-technical-acl-verify.sql");
    const nestedDirectory = join(directory, "nested");
    const parse = (path: string, input: string) =>
      spawnSync("node", [restoreDrillVerifyDiagnosticParser, path], { encoding: "utf8", input });

    try {
      const live = parse(restoreDrillVerifierScript, `ERROR:  ${aclToken}`);
      expect(live.status, live.stderr).toBe(0);
      expect(live.stdout).toBe(`detail=${aclToken} line=unknown\n`);

      copyFileSync(restoreDrillVerifierScript, verifier);
      const missingSibling = parse(verifier, `ERROR:  ${aclToken}`);
      expect(missingSibling.status, missingSibling.stderr).toBe(0);
      expect(missingSibling.stdout).toBe("detail=unknown line=unknown\n");

      copyFileSync(restoreDrillTechnicalAclVerifierScript, sibling);
      mkdirSync(nestedDirectory);
      const traversedVerifier = parse(
        `${nestedDirectory}/../restore-drill-verify.sql`,
        "ERROR:  restore_drill_wrong_database",
      );
      expect(traversedVerifier.status, traversedVerifier.stderr).toBe(0);
      expect(traversedVerifier.stdout).toBe("detail=unknown line=unknown\n");

      rmSync(sibling);
      symlinkSync(restoreDrillTechnicalAclVerifierScript, sibling);
      const symlinkedSibling = parse(verifier, `ERROR:  ${aclToken}`);
      expect(symlinkedSibling.status, symlinkedSibling.stderr).toBe(0);
      expect(symlinkedSibling.stdout).toBe("detail=unknown line=unknown\n");

      rmSync(sibling);
      const oversizedPayload = "oversized-acl-sibling-payload";
      writeFileSync(sibling, `${oversizedPayload}${"x".repeat(1_048_577 - oversizedPayload.length)}`, "utf8");
      const oversizedSibling = parse(verifier, `ERROR:  ${aclToken}`);
      expect(oversizedSibling.status, oversizedSibling.stderr).toBe(0);
      expect(oversizedSibling.stdout).toBe("detail=unknown line=unknown\n");
      expect(`${oversizedSibling.stdout}${oversizedSibling.stderr}`).not.toContain(sibling);
      expect(`${oversizedSibling.stdout}${oversizedSibling.stderr}`).not.toContain(oversizedPayload);
      expect(`${oversizedSibling.stdout}${oversizedSibling.stderr}`).not.toContain(aclToken);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("mapuje wyłącznie SQLSTATE verifiera do stałych, zredagowanych detali", () => {
    const secret = "verifier-sqlstate-secret";
    const mappings = [
      ["42883", "verify_internal_undefined_function"],
      ["42P01", "verify_internal_undefined_table"],
      ["42703", "verify_internal_undefined_column"],
      ["42804", "verify_internal_datatype"],
      ["42846", "verify_internal_datatype"],
      ["22P02", "verify_internal_datatype"],
      ["23505", "verify_internal_constraint"],
      ["42501", "verify_internal_permission"],
      ["42601", "verify_internal_syntax"],
      ["P0001", "verify_internal_plpgsql"],
      ["ZZZZZ", "verify_internal_unknown"],
    ] as const;

    for (const [sqlstate, expected] of mappings) {
      const result = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
        encoding: "utf8",
        input: `ERROR:  ${sqlstate}: private_object_${secret}`,
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe(`detail=${expected} line=unknown\n`);
      expect(`${result.stdout}${result.stderr}`).not.toContain(secret);
    }

    const staticPriority = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
      encoding: "utf8",
      input: [`ERROR:  42883: private_function_${secret}`, "ERROR:  P0001: restore_drill_wrong_database"].join("\n"),
    });

    expect(staticPriority.status, staticPriority.stderr).toBe(0);
    expect(staticPriority.stdout).toBe("detail=restore_drill_wrong_database line=unknown\n");
    expect(`${staticPriority.stdout}${staticPriority.stderr}`).not.toContain(secret);
  });

  it("odrzuca nieuframowany, fałszywy lub wstrzyknięty stderr verifiera", () => {
    const secret = "verifier-parser-control-secret";
    const known = "restore_drill_wrong_database";
    const cases = [
      `ERROR:${known}`,
      `psql:/private/verifier.sql:54: ERROR:${known}`,
      `psql:/private/verifier.sql:54: ERROR:\n${known}`,
      `fake:/private/verifier.sql:54: ERROR: ${known}`,
      `psql:/private/verifier.sql:54: ERROR: /private/path ${known}`,
      `psql:/private/verifier.sql:54: ERROR: ${known} injected-${secret}`,
      "psql:/private/verifier.sql:54: ERROR: restore_drill_not_in_verifier",
      `ERROR:  42P0: private_object_${secret}`,
      `psql:/private/verifier.sql:0: ERROR: ${known}`,
      `psql:/private/verifier.sql:100001: ERROR: ${known}`,
    ];

    for (const input of cases) {
      const result = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
        encoding: "utf8",
        input,
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe("detail=unknown line=unknown\n");
      expect(`${result.stdout}${result.stderr}`).not.toContain(secret);
      expect(`${result.stdout}${result.stderr}`).not.toContain("/private/verifier.sql");
    }

    const longLine = spawnSync("node", [restoreDrillVerifyDiagnosticParser, restoreDrillVerifierScript], {
      encoding: "utf8",
      input: `${"x".repeat(8_193)}\npsql:/private/verifier.sql:54: ERROR: ${known}`,
    });

    expect(longLine.status, longLine.stderr).toBe(0);
    expect(longLine.stdout).toBe(`detail=${known} line=54\n`);
    expect(`${longLine.stdout}${longLine.stderr}`).not.toContain("/private/verifier.sql");
  });

  it("redaguje brakującą rolę do allowlisty albo hasha bez wypisywania nazwy", () => {
    const allowedRole = "pgsodium_keymaker";
    const allowedHash = createHash("sha256").update(allowedRole).digest("hex");
    const unlistedRole = "customer_secret_role";
    const unlistedHash = createHash("sha256").update(unlistedRole).digest("hex");
    const cases = [
      {
        input: `pg_restore: error: could not execute query: ERROR:  42704: role "${allowedRole}" does not exist`,
        output: `sqlstate=42704 toc_id=unknown toc_kind=UNKNOWN error_class=missing_role missing_role_kind=${allowedRole} missing_role_sha256=${allowedHash} missing_object_kind=unknown missing_object_sha256=unknown\n`,
      },
      {
        input: `pg_restore: error: could not execute query: ERROR:  42704: role "${unlistedRole}" does not exist`,
        output: `sqlstate=42704 toc_id=unknown toc_kind=UNKNOWN error_class=missing_role missing_role_kind=unknown missing_role_sha256=${unlistedHash} missing_object_kind=unknown missing_object_sha256=unknown\n`,
        forbidden: unlistedRole,
      },
      {
        input:
          'pg_restore: error: could not execute query: ERROR:  42704: role "pgsodium_keymaker"; SELECT secret" does not exist',
        output:
          "sqlstate=42704 toc_id=unknown toc_kind=UNKNOWN error_class=missing_role missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
        forbidden: "secret",
      },
      {
        input: "pg_restore: error: could not execute query: ERROR:  42501: permission denied",
        output:
          "sqlstate=42501 toc_id=unknown toc_kind=UNKNOWN error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
        forbidden: "permission denied",
      },
    ];

    for (const testCase of cases) {
      const result = spawnSync("node", [pgRestoreDiagnosticParser], { encoding: "utf8", input: testCase.input });

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(testCase.output);
      if ("forbidden" in testCase) expect(result.stdout).not.toContain(testCase.forbidden);
      expect(result.stderr).toBe("");
    }
  });

  it("redaguje brakujący schemat lub funkcję do rodzaju i hasha bez wypisywania nazwy", () => {
    const cases = [
      { kind: "schema", name: "private_data" },
      { kind: "function", name: "private_data.calculate_total" },
    ];

    for (const testCase of cases) {
      const hash = createHash("sha256").update(testCase.name).digest("hex");
      const result = spawnSync("node", [pgRestoreDiagnosticParser], {
        encoding: "utf8",
        input: `pg_restore: error: could not execute query: ERROR:  3F000: ${testCase.kind} "${testCase.name}" does not exist`,
      });

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        `sqlstate=3F000 toc_id=unknown toc_kind=UNKNOWN error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=${testCase.kind} missing_object_sha256=${hash}\n`,
      );
      expect(result.stdout).not.toContain(testCase.name);
      expect(result.stderr).toBe("");
    }
  });

  it("pozostawia metadane obiektu unknown dla błędu malformed albo permission", () => {
    const cases = [
      'pg_restore: error: could not execute query: ERROR:  42P01: relation "private-data" does not exist',
      'pg_restore: error: could not execute query: ERROR:  42501: permission denied for relation "private_data" does not exist',
    ];

    for (const input of cases) {
      const result = spawnSync("node", [pgRestoreDiagnosticParser], { encoding: "utf8", input });

      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(
        /error_class=(?:missing_object|permission) missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n$/,
      );
      expect(result.stdout).not.toContain("private");
      expect(result.stderr).toBe("");
    }
  });

  it("wiąże błąd z dokładnym verbose TOC i ignoruje wstrzyknięte lub za długie linie", () => {
    const objectName = "private_data.draw_log";
    const objectHash = createHash("sha256").update(objectName).digest("hex");
    const trusted = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        "pg_restore: processing item 123 TABLE DATA private_table",
        `pg_restore: error: could not execute query: ERROR:  42P01: relation "${objectName}" does not exist`,
        "Command was: SELECT 'do not parse subsequent output'",
        "pg_restore: processing item 999 FUNCTION injected_name",
        "pg_restore: from TOC entry 998; 1255 99 CONSTRAINT injected_constraint postgres",
        'pg_restore: error: ERROR:  3F000: schema "injected_schema" does not exist',
      ].join("\n"),
    });

    expect(trusted.status).toBe(0);
    expect(trusted.stdout).toBe(
      `sqlstate=42P01 toc_id=123 toc_kind=TABLE_DATA error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=relation missing_object_sha256=${objectHash}\n`,
    );
    expect(trusted.stdout).not.toContain("injected");

    const injectedOnly = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        "Command was: SELECT 'untrusted boundary'",
        "pg_restore: processing item 999 FUNCTION injected_name",
        "pg_restore: from TOC entry 998; 1255 99 CONSTRAINT injected_constraint postgres",
        'pg_restore: error: ERROR:  3F000: schema "injected_schema" does not exist',
      ].join("\n"),
    });
    expect(injectedOnly.status).toBe(0);
    expect(injectedOnly.stdout).toBe(
      "sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );

    const oversized = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        `pg_restore: processing item 456 TABLE ${"x".repeat(20_000)}`,
        "pg_restore: from TOC entry 999; 1255 malformed CONSTRAINT private_constraint postgres",
        'pg_restore: error: could not execute query: ERROR:  42P01: relation "private_data" does not exist',
      ].join("\n"),
    });
    expect(oversized.status).toBe(0);
    expect(oversized.stdout).toBe(
      `sqlstate=42P01 toc_id=unknown toc_kind=UNKNOWN error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=relation missing_object_sha256=${createHash("sha256").update("private_data").digest("hex")}\n`,
    );
  });

  it("przypisuje pierwszej diagnozie ostatni kontekst TOC i wpis from TOC", () => {
    const objectName = "private_data.draw_log";
    const objectHash = createHash("sha256").update(objectName).digest("hex");
    const expected = (tocId: number, tocKind: string) =>
      `sqlstate=42P01 toc_id=${tocId} toc_kind=${tocKind} error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=relation missing_object_sha256=${objectHash}\n`;
    const cases = [
      {
        input: [
          "pg_restore: processing item 101 SCHEMA stale_schema",
          "pg_restore: processing item 202 FUNCTION current_function",
          `pg_restore: error: could not execute query: ERROR:  42P01: relation "${objectName}" does not exist`,
          "pg_restore: while PROCESSING TOC:",
          "pg_restore: from TOC entry 303; 1259 456 TABLE DATA current_table postgres",
          'pg_restore: error: ERROR:  3F000: schema "later_schema" does not exist',
          "pg_restore: from TOC entry 404; 1255 99 CONSTRAINT later_constraint postgres",
        ].join("\n"),
        expected: expected(303, "TABLE_DATA"),
      },
      {
        input: [
          "pg_restore: processing item 505 FUNCTION stale_function",
          "pg_restore: from TOC entry 606; 1255 88 CONSTRAINT current_constraint postgres",
          `pg_restore: error: could not execute query: ERROR:  42P01: relation "${objectName}" does not exist`,
        ].join("\n"),
        expected: expected(606, "CONSTRAINT"),
      },
    ];

    for (const testCase of cases) {
      const result = spawnSync("node", [pgRestoreDiagnosticParser], { encoding: "utf8", input: testCase.input });

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(testCase.expected);
      expect(result.stdout).not.toContain("schema");
      expect(result.stdout).not.toContain("function");
      expect(result.stdout).not.toContain("constraint");
      expect(result.stdout).not.toContain("later");
      expect(result.stderr).toBe("");
    }
  });

  it("odrzuca niespójne metadane brakującego obiektu w runnerze, wrapperze i persistence", () => {
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");
    const runnerValidator = runner.slice(
      runner.indexOf("is_allowlisted_missing_role_kind()"),
      runner.indexOf("restore_payload()"),
    );
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const wrapperHelpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const validHash = createHash("sha256").update("private_data").digest("hex");
    const base = "sqlstate=3F000 toc_id=unknown toc_kind=UNKNOWN";
    const valid = `${base} error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=schema missing_object_sha256=${validHash}`;
    const invalid = [
      `${base} error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=schema missing_object_sha256=${validHash}`,
      `${base} error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=schema missing_object_sha256=unknown`,
      `${base} error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=${validHash}`,
      `${base} error_class=missing_object missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=schema missing_object_sha256=${validHash} injected`,
    ];
    const validate = (source: string, command: string, diagnostic: string) =>
      spawnSync("bash", ["-ceu", `${source}\n${command} "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: { ...process.env, DIAGNOSTIC: diagnostic },
      });

    expect(validate(runnerValidator, "is_safe_pg_restore_diagnostic", valid).status).toBe(0);
    expect(validate(wrapperHelpers, "is_safe_pg_restore_diagnostic_line", `pg_restore_exit=1 ${valid}`).status).toBe(0);

    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-object-semantics-"));
    const diagnosticFile = join(directory, "restore-diagnostic");
    try {
      for (const diagnostic of invalid) {
        expect(validate(runnerValidator, "is_safe_pg_restore_diagnostic", diagnostic).status).not.toBe(0);
        expect(
          validate(wrapperHelpers, "is_safe_pg_restore_diagnostic_line", `pg_restore_exit=1 ${diagnostic}`).status,
        ).not.toBe(0);
        const persisted = validate(
          `${wrapperHelpers}\nAUDIT_OUTBOX_DIR=${JSON.stringify(directory)}\nRESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}`,
          "write_restore_diagnostic",
          `pg_restore_exit=1 ${diagnostic}`,
        );
        expect(persisted.status).not.toBe(0);
        expect(existsSync(diagnosticFile)).toBe(false);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("akceptuje w wrapperze wyłącznie dokładny format diagnostyki brakującej roli", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const prefix = "pg_restore_exit=1 sqlstate=42704 toc_id=unknown toc_kind=UNKNOWN error_class=missing_role";
    const knownRoleHash = createHash("sha256").update("pgsodium_keymaker").digest("hex");
    const validDiagnostics = [
      `${prefix} missing_role_kind=pgsodium_keymaker missing_role_sha256=${knownRoleHash} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${prefix} missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown`,
    ];
    const invalidDiagnostics = [
      `${prefix} missing_role_kind=customer_secret_role missing_role_sha256=${"a".repeat(64)} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${prefix} missing_role_kind=pgsodium_keymaker missing_role_sha256=${knownRoleHash} missing_object_kind=unknown missing_object_sha256=unknown injected`,
    ];

    for (const diagnostic of validDiagnostics) {
      const result = spawnSync("bash", ["-ceu", `${helpers}\nis_safe_pg_restore_diagnostic_line "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: { ...process.env, DIAGNOSTIC: diagnostic },
      });

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe("");
    }

    for (const diagnostic of invalidDiagnostics) {
      const result = spawnSync("bash", ["-ceu", `${helpers}\nis_safe_pg_restore_diagnostic_line "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: { ...process.env, DIAGNOSTIC: diagnostic },
      });

      expect(result.status).not.toBe(0);
      expect(`${result.stdout}${result.stderr}`).not.toContain("customer_secret_role");
    }
  });

  it("egzekwuje semantykę pól brakującej roli w runnerze, wrapperze i persistence", () => {
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");
    const runnerValidator = runner.slice(
      runner.indexOf("is_allowlisted_missing_role_kind()"),
      runner.indexOf("restore_payload()"),
    );
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const wrapperHelpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const knownRole = "pgsodium_keymaker";
    const knownHash = createHash("sha256").update(knownRole).digest("hex");
    const unknownHash = createHash("sha256").update("customer_secret_role").digest("hex");
    const base = "sqlstate=42704 toc_id=unknown toc_kind=UNKNOWN";
    const wrapperBase = "pg_restore_exit=1 ";
    const valid = [
      `${base} error_class=missing_role missing_role_kind=${knownRole} missing_role_sha256=${knownHash} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=missing_role missing_role_kind=unknown missing_role_sha256=${unknownHash} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=missing_role missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown`,
    ];
    const invalid = [
      `${base} error_class=permission missing_role_kind=${knownRole} missing_role_sha256=${knownHash} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=missing_role missing_role_kind=${knownRole} missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=missing_role missing_role_kind=${knownRole} missing_role_sha256=${"a".repeat(64)} missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=missing_role missing_role_kind=unknown missing_role_sha256=malformed missing_object_kind=unknown missing_object_sha256=unknown`,
      `${base} error_class=permission missing_role_kind=unknown missing_role_sha256=${unknownHash} missing_object_kind=unknown missing_object_sha256=unknown`,
    ];
    const validate = (source: string, command: string, diagnostic: string) =>
      spawnSync("bash", ["-ceu", `${source}\n${command} "$DIAGNOSTIC"`], {
        encoding: "utf8",
        env: { ...process.env, DIAGNOSTIC: diagnostic },
      });

    for (const diagnostic of valid) {
      expect(validate(runnerValidator, "is_safe_pg_restore_diagnostic", diagnostic).status).toBe(0);
      expect(validate(wrapperHelpers, "is_safe_pg_restore_diagnostic_line", `${wrapperBase}${diagnostic}`).status).toBe(
        0,
      );
    }

    for (const diagnostic of invalid) {
      expect(validate(runnerValidator, "is_safe_pg_restore_diagnostic", diagnostic).status).not.toBe(0);
      expect(
        validate(wrapperHelpers, "is_safe_pg_restore_diagnostic_line", `${wrapperBase}${diagnostic}`).status,
      ).not.toBe(0);
    }

    const exit256 = `${wrapperBase.replace("1", "256")}${valid[0]}`;
    expect(validate(wrapperHelpers, "is_safe_pg_restore_diagnostic_line", exit256).status).not.toBe(0);

    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-diagnostic-semantics-"));
    const diagnosticFile = join(directory, "restore-diagnostic");
    try {
      for (const diagnostic of [...invalid.map((value) => `${wrapperBase}${value}`), exit256]) {
        const persisted = validate(
          `${wrapperHelpers}\nAUDIT_OUTBOX_DIR=${JSON.stringify(directory)}\nRESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}`,
          "write_restore_diagnostic",
          diagnostic,
        );

        expect(persisted.status).not.toBe(0);
        expect(existsSync(diagnosticFile)).toBe(false);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("nie nadaje metadanych brakującej roli błędowi permission", () => {
    const role = "pgsodium_keymaker";
    const result = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: `pg_restore: error: could not execute query: ERROR:  42501: permission denied for role "${role}" does not exist`,
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=42501 toc_id=unknown toc_kind=UNKNOWN error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain(role);
  });

  it("zachowuje złożony typ TOC TABLE DATA bez nazwy tabeli", () => {
    const result = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        "pg_restore: error: could not execute query: ERROR:  42P07: relation already exists",
        "pg_restore: from TOC entry 77; 0 0 TABLE DATA private_table postgres",
      ].join("\n"),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=42P07 toc_id=77 toc_kind=TABLE_DATA error_class=duplicate missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain("private_table");
  });

  it("klasyfikuje błąd zależności PostgreSQL bez ujawniania nazwy obiektu", () => {
    const result = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        "pg_restore: error: could not execute query: ERROR:  2BP01: cannot drop extension hstore because other objects depend on it",
        "pg_restore: from TOC entry 123; 3079 123 EXTENSION hstore postgres",
      ].join("\n"),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=2BP01 toc_id=123 toc_kind=EXTENSION error_class=dependency missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain("hstore");
  });

  it("ignoruje nieuframowane i następujące po Command was dane pg_restore", () => {
    const secret = "parser-command-secret";
    const result = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        "pg_restore: error: could not execute query: ERROR:  42501: permission denied",
        "pg_restore: from TOC entry 123; 3079 123 EXTENSION hstore postgres",
        `Command was: ALTER EXTENSION hstore UPDATE; -- ${secret}`,
        "ERROR: 42P07: relation already exists",
        "from TOC entry 999; 0 0 TABLE private_table postgres",
        "pg_restore: error: ERROR:  42P07: relation already exists",
        "pg_restore: from TOC entry 999; 0 0 TABLE private_table postgres",
      ].join("\n"),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain(secret);
    expect(result.stdout).not.toContain("private_table");
  });

  it("nie traktuje wzmianki o Command was w nieuframowanym SQL jako końca diagnostyki", () => {
    const secret = "parser-inline-command-secret";
    const result = spawnSync("node", [pgRestoreDiagnosticParser], {
      encoding: "utf8",
      input: [
        `SELECT 'Command was: ${secret}';`,
        "pg_restore: error: could not execute query: ERROR:  42501: permission denied",
        "pg_restore: from TOC entry 123; 3079 123 EXTENSION hstore postgres",
      ].join("\n"),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      "sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
    );
    expect(result.stdout).not.toContain(secret);
  });

  it("klasyfikuje typowe błędy nieprawidłowego archiwum przed unsupported", () => {
    for (const message of [
      "pg_restore: error: input file does not appear to be a valid archive",
      "pg_restore: error: unsupported version (1.16) in file header",
      "pg_restore: error: unsupported file header version",
    ]) {
      const result = spawnSync("node", [pgRestoreDiagnosticParser], { encoding: "utf8", input: message });

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        "sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=invalid_dump missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
      );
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
    expect(verifier).toContain(
      "SELECT count(*) INTO visible_rows FROM public.user_roles WHERE user_id = fixture_user_b;\n  IF visible_rows <> 2 THEN RAISE EXCEPTION 'restore_drill_admin_role_read_denied'; END IF;",
    );
    expect(verifier).toContain(
      "SELECT count(*) INTO visible_rows FROM public.role_permissions WHERE role = 'admin' AND permission_id = (SELECT id FROM public.permissions WHERE code = 'restore_drill.fixture');\n  IF visible_rows <> 1 THEN RAISE EXCEPTION 'restore_drill_admin_role_permission_read_denied'; END IF;",
    );
    expect(verifier.indexOf("restore-drill-regular-cross-user")).toBeLessThan(verifier.indexOf("RESET ROLE;"));
    expect(verifier.indexOf("RESET ROLE;")).toBeLessThan(verifier.indexOf("restore-drill-admin-cross-user"));
    expect(verifier).toContain("restore_drill_last_super_admin_not_protected");
    expect(verifier).toContain("restore_drill_last_auth_provider_not_protected");
    expect(verifier).toContain("UPDATE public.auth_providers SET is_enabled = false WHERE id = fixture_provider_a");
    expect(verifier).toContain("DELETE FROM public.auth_providers WHERE id = fixture_provider_a");
    expect(verifier).toContain("DELETE FROM public.user_roles WHERE id = fixture_super_admin_b");
    expect(verifier).toContain("UPDATE public.user_roles SET role = 'admin' WHERE id = fixture_super_admin_b");
    const serviceRoleClaim = "PERFORM set_config('request.jwt.claim.role', 'service_role', true);";
    const resetRoleClaim = "PERFORM set_config('request.jwt.claim.role', '', true);";
    const userRolesFixture = "INSERT INTO public.user_roles (id, user_id, role) VALUES";
    const authenticatedRlsProbe = "SET LOCAL ROLE authenticated;";
    expect(verifier).toContain(serviceRoleClaim);
    expect(verifier).toContain(resetRoleClaim);
    expect(verifier.indexOf(serviceRoleClaim)).toBeLessThan(verifier.indexOf(userRolesFixture));
    expect(verifier.indexOf(userRolesFixture)).toBeLessThan(verifier.indexOf(resetRoleClaim));
    expect(verifier).not.toContain("fixture_user_a, 'user'");
    expect(verifier.indexOf(resetRoleClaim)).toBeLessThan(verifier.indexOf(authenticatedRlsProbe));
    expect(verifier).toContain("Nie można usunąć ostatniego super_admina");
    expect(verifier).toContain("Nie można zmienić roli ostatniego super_admina");
    const anonProbeStart = verifier.indexOf("SET LOCAL ROLE anon;");
    const anonProbe = verifier.slice(anonProbeStart, verifier.indexOf("RESET ROLE;", anonProbeStart));
    const serviceRoleProbeStart = verifier.indexOf("SET LOCAL ROLE service_role;");
    const serviceRoleProbe = verifier.slice(
      serviceRoleProbeStart,
      verifier.indexOf("RESET ROLE;", serviceRoleProbeStart),
    );

    expect(anonProbe).toContain("BEGIN\n    SELECT count(*) INTO visible_rows FROM public.app_settings");
    expect(anonProbe).toContain("EXCEPTION WHEN insufficient_privilege THEN NULL;\n  END;");
    expect(serviceRoleProbe).toContain("BEGIN\n    SELECT count(*) INTO visible_rows FROM public.user_draw_journal");
    expect(serviceRoleProbe).toContain("EXCEPTION WHEN insufficient_privilege THEN NULL;\n  END;");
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
    expect(scratchCompose).toContain("POSTGRES_PASSWORD: ${RESTORE_DRILL_SCRATCH_PASSWORD-}");
    expect(scratchCompose).toContain("JWT_SECRET: ${RESTORE_DRILL_SCRATCH_JWT_SECRET-}");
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

  it("wykonuje --restore przez połączenie, walidację payloadu i pg_restore w scratch harnessie", () => {
    const testSource = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");
    const runnerSource = readFileSync(restoreDrillRunnerScript, "utf8");
    const trustedHarness = testSource.slice(
      testSource.indexOf("function runTrustedRestoreFixture("),
      testSource.indexOf("function runTrustedRestoreFixtureScript("),
    );
    const hashTestSource = testSource.slice(
      testSource.lastIndexOf('it("nie utrwala stdout błędu runnera jako hash backupu w terminalnym markerze"'),
      testSource.lastIndexOf('it("przechwytuje hash runnera w kandydacie i waliduje go przed utrwaleniem"'),
    );

    expect(runnerSource).toMatch(/"\$DUMP_PATH" >\/dev\/null/);
    expect(hashTestSource).toContain("runTrustedRestoreFixtureScript");
    expect(trustedHarness).toContain("--pull=never");
    expect(trustedHarness).toContain("--network=none");
    expect(trustedHarness).toContain("--cap-drop=ALL");
    expect(trustedHarness).toContain("no-new-privileges");
    expect(readFileSync(restoreDrillTrustRootEntrypoint, "utf8")).toContain(
      '"$TRUST_ROOT/setpriv" --reuid="$TEST_UID"',
    );

    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-runner-restore-"));
    const binDirectory = join(directory, "bin");
    const payloadDirectory = join(directory, "payload");
    const psqlLog = join(directory, "psql.log");
    const runId = "0123456789abcdef0123456789abcdef";
    const dump = "custom pg dump";

    try {
      mkdirSync(binDirectory);
      mkdirSync(payloadDirectory);
      writeFileSync(join(payloadDirectory, "database.dump"), dump, "utf8");
      writeFileSync(
        join(payloadDirectory, "integrity.json"),
        JSON.stringify({
          archive_key_hash: "a".repeat(64),
          dump_file: "database.dump",
          dump_sha256: createHash("sha256").update(dump).digest("hex"),
          profile: "scratch_full_v1",
          run_id: runId,
        }),
        "utf8",
      );
      writeFileSync(
        join(payloadDirectory, "verification-expectations.json"),
        JSON.stringify({
          migration_history: {
            count: 0,
            latest_version: "20260824224000_serialize_global_safety_guards",
            versions_sha256: "b".repeat(64),
          },
          record_counts: {
            draw_results: 0,
            draw_result_tiers: 0,
            profiles: 0,
            draw_games: 0,
            notifications: 0,
            user_draw_journal: 0,
          },
        }),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "psql"),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$PSQL_LOG"
case " $* " in
  *" SHOW predikta.restore_drill_run_id; "*) printf '%s\\n' "$RESTORE_DRILL_RUN_ID" ;;
  *) printf '%s\\n' predikta_restore_drill ;;
esac
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "pg_restore"),
        `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$PG_RESTORE_LOG"
if [[ " $* " == *" --list "* ]]; then
  printf '%s\\n' ';' '; Archive fixture' '6851; 1259 16384 TABLE public draw_results postgres' '6852; 0 0 ACL graphql_public FUNCTION graphql("operationName" text, query text, variables jsonb, extensions jsonb) supabase_admin' '6854; 1259 16385 TABLE auth users supabase_auth_admin' '6855; 1259 16386 TABLE storage buckets supabase_storage_admin' '6856; 1259 16387 TABLE storage objects supabase_storage_admin'
  exit 0
fi
printf '%s\\n' "pg_restore: error: could not execute query: ERROR:  42501: permission denied for pg-restore-runner-secret" >&2
printf '%s\\n' "pg_restore: while PROCESSING TOC:" >&2
printf '%s\\n' "pg_restore: from TOC entry 123; 3079 123 EXTENSION hstore postgres" >&2
printf '%s\\n' "Command was: CREATE EXTENSION hstore; -- https://private.example.test/?token=pg-restore-runner-secret" >&2
exit 1
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const runnerCopy = join(directory, "restore-drill-runner.sh");
      const runnerPaths = [
        ["readonly PAYLOAD_DIRECTORY=/payload", `readonly PAYLOAD_DIRECTORY=${JSON.stringify(payloadDirectory)}`],
        [
          "readonly DUMP_PATH=/payload/database.dump",
          `readonly DUMP_PATH=${JSON.stringify(join(payloadDirectory, "database.dump"))}`,
        ],
        [
          "readonly MARKER_PATH=/payload/integrity.json",
          `readonly MARKER_PATH=${JSON.stringify(join(payloadDirectory, "integrity.json"))}`,
        ],
        [
          "readonly EXPECTATIONS_PATH=/payload/verification-expectations.json",
          `readonly EXPECTATIONS_PATH=${JSON.stringify(join(payloadDirectory, "verification-expectations.json"))}`,
        ],
        [
          "readonly PG_RESTORE_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs",
          `readonly PG_RESTORE_DIAGNOSTIC_PARSER=${JSON.stringify(pgRestoreDiagnosticParser)}`,
        ],
        [
          "readonly TOC_FILTER_PATH=/app/deploy/scripts/lib/restore-drill-toc-filter.mjs",
          `readonly TOC_FILTER_PATH=${JSON.stringify(restoreDrillTocFilter)}`,
        ],
      ];
      let runnerCopySource = runnerSource;
      for (const [source, replacement] of runnerPaths) {
        expect(runnerCopySource.split(source)).toHaveLength(2);
        runnerCopySource = runnerCopySource.replace(source, replacement);
      }
      writeFileSync(runnerCopy, runnerCopySource, { encoding: "utf8", mode: 0o755 });

      for (const [command, source] of [
        ["bash", execFileSync("bash", ["-c", "command -v bash"], { encoding: "utf8" }).trim()],
        ["node", process.execPath],
        ["grep", execFileSync("bash", ["-c", "command -v grep"], { encoding: "utf8" }).trim()],
        ["mktemp", execFileSync("bash", ["-c", "command -v mktemp"], { encoding: "utf8" }).trim()],
        ["chmod", execFileSync("bash", ["-c", "command -v chmod"], { encoding: "utf8" }).trim()],
        ["stat", execFileSync("bash", ["-c", "command -v stat"], { encoding: "utf8" }).trim()],
        ["rm", execFileSync("bash", ["-c", "command -v rm"], { encoding: "utf8" }).trim()],
        ["id", execFileSync("bash", ["-c", "command -v id"], { encoding: "utf8" }).trim()],
      ]) {
        const target = join(binDirectory, command);
        copyFileSync(source, target);
        chmodSync(target, 0o755);
      }

      for (const runnerArguments of [["--restore"]]) {
        const pgRestoreLog = join(directory, `pg-restore-${runnerArguments.length}.log`);
        const result = spawnSync(join(binDirectory, "bash"), [runnerCopy, ...runnerArguments], {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: binDirectory,
            PG_RESTORE_LOG: pgRestoreLog,
            POSTGRES_HOST: "restore-drill-db",
            POSTGRES_PASSWORD: "scratch-password",
            POSTGRES_PORT: "5432",
            PSQL_LOG: psqlLog,
            RESTORE_DRILL_RUN_ID: runId,
          },
          killSignal: "SIGKILL",
          timeout: 5_000,
        });

        expect(result.status).not.toBe(0);
        expect(result.stdout).toBe(
          "pg_restore_exit=1 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n" +
            "stage=restore result=failed code=pg_restore_failed\n",
        );
        expect(result.stdout).not.toContain("pg-restore-runner-secret");
        expect(result.stdout).not.toContain("private.example.test");
        expect(readFileSync(pgRestoreLog, "utf8")).toContain("--host\nrestore-drill-db");
        expect(readFileSync(pgRestoreLog, "utf8")).toContain("--dbname\npredikta_restore_drill");
        expect(readFileSync(pgRestoreLog, "utf8")).toContain("--username\nsupabase_admin");
        expect(readFileSync(pgRestoreLog, "utf8")).not.toContain("--username\npostgres");
        expect(readFileSync(pgRestoreLog, "utf8").trim().split("\n")).toEqual([
          "--host",
          "restore-drill-db",
          "--port",
          "5432",
          "--username",
          "supabase_admin",
          "--dbname",
          "predikta_restore_drill",
          "--exit-on-error",
          "--no-owner",
          "--verbose",
          "--section=pre-data",
          expect.stringMatching(/^--use-list=\/tmp\/restore-drill-toc\.[A-Za-z0-9]+\/pre\.list$/),
          join(payloadDirectory, "database.dump"),
        ]);
      }

      const psqlCalls = readFileSync(psqlLog, "utf8").trim().split("\n");
      expect(psqlCalls).toHaveLength(2);
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SELECT current_database();",
      );
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SHOW predikta.restore_drill_run_id;",
      );
      expect(psqlCalls.join("\n")).not.toContain("--username postgres");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 15_000);

  it("root-owned: oddziela restore od weryfikacji i raportuje błędy walidacji jako stage verify", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-runner-verify-"));
    const binDirectory = join(directory, "bin");
    const payloadDirectory = join(directory, "payload");
    const verifier = join(directory, "restore-drill-verify.sql");
    const technicalVerifier = join(directory, "restore-drill-technical-acl-verify.sql");
    const technicalAcl = join(directory, "restore-drill-technical-acl.sql");
    const bootstrap = join(directory, "restore-drill-bootstrap.sql");
    const psqlLog = join(directory, "psql.log");
    const runId = "0123456789abcdef0123456789abcdef";
    const dump = "custom pg dump";
    const technicalAclToken = "restore_drill_technical_acl_owner_invalid";

    try {
      mkdirSync(binDirectory);
      mkdirSync(payloadDirectory);
      writeFileSync(join(payloadDirectory, "database.dump"), dump, "utf8");
      writeFileSync(
        join(payloadDirectory, "integrity.json"),
        JSON.stringify({
          archive_key_hash: "a".repeat(64),
          dump_file: "database.dump",
          dump_sha256: createHash("sha256").update(dump).digest("hex"),
          profile: "scratch_full_v1",
          run_id: runId,
        }),
        "utf8",
      );
      writeFileSync(
        join(payloadDirectory, "verification-expectations.json"),
        JSON.stringify({
          migration_history: {
            count: 0,
            latest_version: "20260824224000_serialize_global_safety_guards",
            versions_sha256: "b".repeat(64),
          },
          record_counts: {
            draw_results: 0,
            draw_result_tiers: 0,
            profiles: 0,
            draw_games: 0,
            notifications: 0,
            user_draw_journal: 0,
          },
        }),
        "utf8",
      );
      writeFileSync(
        verifier,
        "DO $$ BEGIN RAISE EXCEPTION 'restore_drill_wrong_database'; END $$;\n-- RAISE EXCEPTION 'restore_drill_critical_policy_predicate_mismatch policy_id=%', policy_id;\n",
        "utf8",
      );
      copyFileSync(restoreDrillTechnicalAclScript, technicalAcl);
      copyFileSync(restoreDrillTechnicalAclVerifierScript, technicalVerifier);
      writeFileSync(bootstrap, "-- bootstrap\n", "utf8");
      writeFileSync(
        join(binDirectory, "psql"),
        `#!/usr/bin/env bash
printf '%s\n' "$*" >> "$PSQL_LOG"
case " $* " in
  *" SELECT current_database(); "*) printf '%s\\n' predikta_restore_drill ;;
  *" SHOW predikta.restore_drill_run_id; "*) printf '%s\\n' "$RESTORE_DRILL_RUN_ID" ;;
  *" SHOW predikta.restore_drill_jwt_sha256; "*) printf '%s\\n' "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" ;;
  *" SHOW predikta.restore_drill_jwt_exp; "*) printf '%s\\n' 3600 ;;
  *"restore-drill-bootstrap.sql"*) exit "\${PSQL_BOOTSTRAP_EXIT:-0}" ;;
  *"restore-drill-technical-acl.sql"*) exit "\${PSQL_TECHNICAL_ACL_EXIT:-0}" ;;
  *" --file "*) printf '%s' "\${PSQL_VERIFY_STDERR:-}" >&2; exit "\${PSQL_VERIFY_EXIT:-0}" ;;
  *) exit 1 ;;
esac
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "pg_restore"),
        "#!/usr/bin/env bash\nif [[ \" $* \" == *\" --list \"* ]]; then printf '%s\\n' ';' '; Archive fixture' '6852; 0 0 ACL graphql_public FUNCTION graphql(\"operationName\" text, query text, variables jsonb, extensions jsonb) supabase_admin' '6854; 1259 16385 TABLE auth users supabase_auth_admin' '6855; 1259 16386 TABLE storage buckets supabase_storage_admin' '6856; 1259 16387 TABLE storage objects supabase_storage_admin'; exit 0; fi\n: > \"$PG_RESTORE_CALLED\"\n[ \"${PG_RESTORE_FAIL_ON_CALL:-false}\" = true ] && exit 97\nexit 0\n",
        {
          encoding: "utf8",
          mode: 0o755,
        },
      );

      let lastRunnerPath = "";
      let verifyCaseIndex = 0;
      let technicalRunnerDiagnostic = "";
      const pgRestoreCalled = join(directory, "pg-restore-called");
      for (const [expectations, verifierPath, verifyExit, code, verifyStderr, parserPath, detail, policyId, line] of [
        ["{}", verifier, "0", "invalid_expectations", "", restoreDrillVerifyDiagnosticParser, undefined, undefined],
        [
          undefined,
          join(directory, "missing-verifier.sql"),
          "0",
          "verifier_missing",
          "",
          restoreDrillVerifyDiagnosticParser,
          undefined,
          undefined,
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          `psql:${verifier}:54: ERROR:  restore_drill_wrong_database\nraw-runner-secret`,
          restoreDrillVerifyDiagnosticParser,
          "restore_drill_wrong_database",
          undefined,
          "54",
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          `psql:${verifier}:54: ERROR:  42883: private_function_raw-runner-secret`,
          restoreDrillVerifyDiagnosticParser,
          "verify_internal_undefined_function",
          undefined,
          "54",
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          "raw-runner-secret",
          restoreDrillVerifyDiagnosticParser,
          "unknown",
          undefined,
          "unknown",
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          `psql:${technicalVerifier}:54: ERROR:  ${technicalAclToken}`,
          restoreDrillVerifyDiagnosticParser,
          technicalAclToken,
          undefined,
          "54",
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          `psql:${verifier}:54: ERROR:  restore_drill_wrong_database`,
          join(directory, "missing-parser.mjs"),
          "unknown",
          undefined,
          "unknown",
        ],
        [
          undefined,
          verifier,
          "1",
          "verification_failed",
          `psql:${verifier}:54: ERROR:  restore_drill_critical_policy_predicate_mismatch policy_id=profiles_update`,
          restoreDrillVerifyDiagnosticParser,
          "restore_drill_critical_policy_predicate_mismatch",
          "profiles_update",
          "54",
        ],
      ] as const) {
        if (expectations !== undefined) {
          writeFileSync(join(payloadDirectory, "verification-expectations.json"), expectations, "utf8");
        } else {
          writeFileSync(
            join(payloadDirectory, "verification-expectations.json"),
            JSON.stringify({
              migration_history: {
                count: 0,
                latest_version: "20260824224000_serialize_global_safety_guards",
                versions_sha256: "b".repeat(64),
              },
              record_counts: {
                draw_results: 0,
                draw_result_tiers: 0,
                profiles: 0,
                draw_games: 0,
                notifications: 0,
                user_draw_journal: 0,
              },
            }),
            "utf8",
          );
        }
        let runner = readFileSync(restoreDrillRunnerScript, "utf8");
        for (const [source, replacement] of [
          ["readonly PAYLOAD_DIRECTORY=/payload", `readonly PAYLOAD_DIRECTORY=${JSON.stringify(payloadDirectory)}`],
          [
            "readonly DUMP_PATH=/payload/database.dump",
            `readonly DUMP_PATH=${JSON.stringify(join(payloadDirectory, "database.dump"))}`,
          ],
          [
            "readonly MARKER_PATH=/payload/integrity.json",
            `readonly MARKER_PATH=${JSON.stringify(join(payloadDirectory, "integrity.json"))}`,
          ],
          [
            "readonly EXPECTATIONS_PATH=/payload/verification-expectations.json",
            `readonly EXPECTATIONS_PATH=${JSON.stringify(join(payloadDirectory, "verification-expectations.json"))}`,
          ],
          [
            "readonly PG_RESTORE_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs",
            `readonly PG_RESTORE_DIAGNOSTIC_PARSER=${JSON.stringify(pgRestoreDiagnosticParser)}`,
          ],
          [
            "readonly VERIFY_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs",
            `readonly VERIFY_DIAGNOSTIC_PARSER=${JSON.stringify(parserPath)}`,
          ],
          [
            "readonly TECHNICAL_ACL_DIAGNOSTIC_PARSER=/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs",
            `readonly TECHNICAL_ACL_DIAGNOSTIC_PARSER=${JSON.stringify(restoreDrillTechnicalAclDiagnosticParser)}`,
          ],
          [
            "readonly TOC_FILTER_PATH=/app/deploy/scripts/lib/restore-drill-toc-filter.mjs",
            `readonly TOC_FILTER_PATH=${JSON.stringify(restoreDrillTocFilter)}`,
          ],
          [
            "readonly BOOTSTRAP_PATH=/app/deploy/scripts/lib/restore-drill-bootstrap.sql",
            `readonly BOOTSTRAP_PATH=${JSON.stringify(bootstrap)}`,
          ],
          [
            "readonly TECHNICAL_ACL_PATH=/app/deploy/scripts/lib/restore-drill-technical-acl.sql",
            `readonly TECHNICAL_ACL_PATH=${JSON.stringify(technicalAcl)}`,
          ],
          [
            "readonly TRUSTED_SQL_EXPECTED_OWNER_UID=0",
            `readonly TRUSTED_SQL_EXPECTED_OWNER_UID=${process.getuid?.() ?? 0}`,
          ],
          [
            "readonly TRUSTED_SQL_EXPECTED_OWNER_GID=0",
            `readonly TRUSTED_SQL_EXPECTED_OWNER_GID=${process.getgid?.() ?? 0}`,
          ],
          [
            "readonly VERIFIER_PATH=/app/deploy/scripts/lib/restore-drill-verify.sql",
            `readonly VERIFIER_PATH=${JSON.stringify(verifierPath)}`,
          ],
        ]) {
          runner = runner.replace(source, replacement);
        }
        verifyCaseIndex += 1;
        const runnerPath = join(directory, `restore-drill-runner-${code}-${verifyCaseIndex}.sh`);
        if (parserPath === restoreDrillVerifyDiagnosticParser) lastRunnerPath = runnerPath;
        writeFileSync(runnerPath, runner, { encoding: "utf8", mode: 0o755 });
        const result = spawnSync("bash", [runnerPath, "--verify"], {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${binDirectory}:${process.env.PATH}`,
            POSTGRES_HOST: "restore-drill-db",
            POSTGRES_PASSWORD: "scratch-password",
            POSTGRES_PORT: "5432",
            PG_RESTORE_CALLED: pgRestoreCalled,
            PSQL_VERIFY_EXIT: verifyExit,
            PSQL_VERIFY_STDERR: verifyStderr,
            RESTORE_DRILL_RUN_ID: runId,
          },
        });

        expect(result.status).not.toBe(0);
        expect(result.stdout).toBe(
          `stage=verify result=failed code=${code}${detail === undefined ? "" : ` detail=${detail}${policyId === undefined ? "" : ` policy_id=${policyId}`} line=${line}`}\n`,
        );
        expect(`${result.stdout}${result.stderr}`).not.toContain("raw-runner-secret");
        expect(`${result.stdout}${result.stderr}`).not.toContain(verifier);
        if (detail === technicalAclToken) technicalRunnerDiagnostic = result.stdout.trim();
      }

      const hostDiagnosticFile = join(directory, "host-restore-diagnostic");
      const wrapper = readFileSync(runRestoreDrillScript, "utf8");
      const hostHelpers = wrapper.slice(
        wrapper.indexOf("is_allowlisted_missing_role_kind()"),
        wrapper.indexOf("elapsed_duration_ms()"),
      );
      const validateHostDiagnostic = () =>
        spawnSync(
          "bash",
          [
            "-ceu",
            `${hostHelpers}
is_safe_verify_diagnostic_line "$DIAGNOSTIC" && parse_verify_failure_output "$DIAGNOSTIC" && write_restore_diagnostic "$RESTORE_DIAGNOSTIC_LINE"`,
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              AUDIT_OUTBOX_DIR: directory,
              DIAGNOSTIC: technicalRunnerDiagnostic,
              RESTORE_DIAGNOSTIC_FILE: hostDiagnosticFile,
              RESTORE_DRILL_TECHNICAL_ACL_VERIFIER_PATH: technicalVerifier,
              RESTORE_DRILL_TRUSTED_SQL_MAX_BYTES: "1048576",
              RESTORE_DRILL_TRUSTED_SQL_MODE: "644",
              RESTORE_DRILL_TRUSTED_SQL_OWNER_GID: "0",
              RESTORE_DRILL_TRUSTED_SQL_OWNER_UID: "0",
              RESTORE_DRILL_VERIFIER_PATH: verifier,
            },
          },
        );

      expect(technicalRunnerDiagnostic).toBe(
        `stage=verify result=failed code=verification_failed detail=${technicalAclToken} line=54`,
      );
      const persistedTechnicalDiagnostic = validateHostDiagnostic();
      expect(persistedTechnicalDiagnostic.status, persistedTechnicalDiagnostic.stderr).toBe(0);
      expect(readFileSync(hostDiagnosticFile, "utf8")).toBe(`${technicalRunnerDiagnostic}\n`);

      for (const installUnsafeSibling of [
        () => rmSync(technicalVerifier),
        () => {
          rmSync(technicalVerifier, { force: true });
          symlinkSync(bootstrap, technicalVerifier);
        },
      ]) {
        installUnsafeSibling();
        rmSync(hostDiagnosticFile, { force: true });
        const rejectedFakeTechnicalDiagnostic = validateHostDiagnostic();

        expect(rejectedFakeTechnicalDiagnostic.status).not.toBe(0);
        expect(`${rejectedFakeTechnicalDiagnostic.stdout}${rejectedFakeTechnicalDiagnostic.stderr}`).not.toContain(
          technicalVerifier,
        );
        expect(existsSync(hostDiagnosticFile)).toBe(false);
      }
      rmSync(technicalVerifier, { force: true });
      copyFileSync(restoreDrillTechnicalAclVerifierScript, technicalVerifier);

      const restoreOnly = spawnSync("bash", [lastRunnerPath, "--restore"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          POSTGRES_HOST: "restore-drill-db",
          POSTGRES_PASSWORD: "scratch-password",
          POSTGRES_PORT: "5432",
          PSQL_BOOTSTRAP_EXIT: "0",
          PSQL_VERIFY_EXIT: "1",
          RESTORE_DRILL_RUN_ID: runId,
        },
      });

      expect(restoreOnly.status).toBe(0);
      expect(restoreOnly.stdout).toBe("stage=restore result=success\n");
      rmSync(pgRestoreCalled, { force: true });
      const verifySuccess = spawnSync("bash", [lastRunnerPath, "--verify"], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          PG_RESTORE_CALLED: pgRestoreCalled,
          PG_RESTORE_FAIL_ON_CALL: "true",
          PSQL_LOG: psqlLog,
          POSTGRES_HOST: "restore-drill-db",
          POSTGRES_PASSWORD: "scratch-password",
          POSTGRES_PORT: "5432",
          PSQL_VERIFY_EXIT: "0",
          RESTORE_DRILL_RUN_ID: runId,
        },
      });

      expect(verifySuccess.status).toBe(0);
      expect(verifySuccess.stdout).toBe("stage=verify result=success\n");
      expect(existsSync(pgRestoreCalled)).toBe(false);
      const psqlCalls = readFileSync(psqlLog, "utf8").trim().split("\n");
      expect(psqlCalls).toHaveLength(5);
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SELECT current_database();",
      );
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SHOW predikta.restore_drill_run_id;",
      );
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SHOW predikta.restore_drill_jwt_sha256;",
      );
      expect(psqlCalls).toContain(
        "--host restore-drill-db --port 5432 --username supabase_admin --dbname predikta_restore_drill --tuples-only --no-align --command SHOW predikta.restore_drill_jwt_exp;",
      );
      const verifierCall = psqlCalls.find((call) => call.includes("--file"));
      expect(verifierCall).toContain("--username supabase_admin");
      expect(verifierCall).not.toContain("--username postgres");
      expect(verifierCall).toContain("-X --no-psqlrc");
      expect(verifierCall).toContain("-v VERBOSITY=verbose");
      expect(psqlCalls.join("\n")).not.toContain("--username postgres");

      for (const installUnsafeSibling of [
        () => rmSync(technicalVerifier),
        () => {
          rmSync(technicalVerifier, { force: true });
          symlinkSync(bootstrap, technicalVerifier);
        },
      ]) {
        installUnsafeSibling();
        const invalidSibling = spawnSync("bash", [lastRunnerPath, "--verify"], {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${binDirectory}:${process.env.PATH}`,
            POSTGRES_HOST: "restore-drill-db",
            POSTGRES_PASSWORD: "scratch-password",
            POSTGRES_PORT: "5432",
            PSQL_VERIFY_EXIT: "0",
            RESTORE_DRILL_RUN_ID: runId,
          },
        });

        expect(invalidSibling.status).not.toBe(0);
        expect(invalidSibling.stdout).toBe("stage=verify result=failed code=verifier_missing\n");
        expect(invalidSibling.stderr).toBe("");
        expect(`${invalidSibling.stdout}${invalidSibling.stderr}`).not.toContain(technicalVerifier);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("wymaga dokładnie jednego jawnego trybu runnera", () => {
    const runId = "0123456789abcdef0123456789abcdef";

    for (const arguments_ of [[], ["--unknown"], ["--restore", "--check-db"]]) {
      const result = spawnSync("bash", [restoreDrillRunnerScript, ...arguments_], {
        encoding: "utf8",
        env: { ...process.env, RESTORE_DRILL_RUN_ID: runId },
        killSignal: "SIGKILL",
        timeout: 5_000,
      });

      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain("stage=preflight result=failed code=invalid_arguments");
    }
  });

  it("używa niezależnego, ograniczonego budżetu cleanupu dla diagnostyki po deadline workloadu", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const diagnosticLock = wrapper.slice(
      wrapper.indexOf("prepare_restore_diagnostic_lock()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );

    expect(diagnosticLock).not.toContain("DEADLINE_EPOCH");
    expect(diagnosticLock).toContain("RESTORE_DRILL_CLEANUP_TIMEOUT_SECONDS");
    expect(diagnosticLock).toContain("run_diagnostic_cleanup_command node --input-type=module");
    expect(wrapper).toContain('timeout --foreground --kill-after=30s --signal=TERM "${timeout_seconds}s"');
    expect(diagnosticLock).toContain("flock -w");
  });

  it("ogranicza PGDATA scratch przez oznaczony wolumen tmpfs z noswap", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const renderedConfig = readFileSync(restoreDrillComposeGuard, "utf8");

    expect(scratchCompose).toContain("restore-drill-postgres:");
    expect(scratchCompose).toContain("size=${RESTORE_DRILL_POSTGRES_TMPFS_BYTES:-8589934592},mode=0700,noswap");
    expect(wrapper).toContain(
      'RESTORE_DRILL_POSTGRES_TMPFS_BYTES="$(resolve_trusted_config_value "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "8589934592")"',
    );
    expect(wrapper).toContain(
      'require_positive_integer "RESTORE_DRILL_POSTGRES_TMPFS_BYTES" "$RESTORE_DRILL_POSTGRES_TMPFS_BYTES"',
    );
    expect(wrapper).toContain("-u RESTORE_DRILL_POSTGRES_TMPFS_BYTES");
    expect(renderedConfig).toContain("RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES");
    expect(renderedConfig).toContain('volumes["restore-drill-postgres"]?.driver === "local"');
    expect(renderedConfig).toContain('volumes["restore-drill-postgres"]?.driver_opts?.type === "tmpfs"');
    expect(renderedConfig).toContain("postgresOptions");
    expect(renderedConfig).toContain("const scratchDbHealthcheckTest");
    expect(renderedConfig).toContain("exact(db.healthcheck?.test, scratchDbHealthcheckTest)");
    expect(renderedConfig).toContain('db.healthcheck?.start_period === "30s"');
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
    const healthcheck = service.slice(service.indexOf("healthcheck:"), service.indexOf("\n    environment:"));
    expect(healthcheck).toContain("CMD-SHELL");
    expect(healthcheck.replace(/''/g, "'").replace(/\\"/g, '"')).toContain(scratchDbReadyHealthcheckCommand);
    expect(healthcheck).not.toContain("pg_isready");
    expect(healthcheck).toContain("start_period: 30s");
    expect(healthcheck).toContain("retries: 12");
    expect(service).not.toContain("ports:");
    expect(service).not.toContain("${DATA_ROOT:-./volumes}");
    expect(service).toContain("- ssl=off");
    expect(service).toContain("- predikta.restore_drill_run_id=${RESTORE_DRILL_RUN_ID:?}");
    expect(service).toContain("- predikta.restore_drill_jwt_sha256=${RESTORE_DRILL_SCRATCH_JWT_SHA256-}");
    expect(service).toContain("- cron.database_name=predikta_restore_drill");
    expect(service).toContain("- cron.launch_active_jobs=off");
    expect(service).toContain("- app.settings.jwt_secret=${RESTORE_DRILL_SCRATCH_JWT_SECRET-}");
    expect(service).toContain("- app.settings.jwt_exp=${JWT_EXPIRY:-3600}");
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
    expect(wrapper).toContain('resolve_config_value "COMPOSE_PROJECT_NAME" "admincore"');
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
    expect(wrapper).toContain("exec -T restore-drill-runner");
    expect(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher")).toBeLessThan(
      wrapper.lastIndexOf("exec -T restore-drill-runner"),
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

  it("utrzymuje runnera przy payloadzie i wykonuje jego tryby przez exec", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const composeGuard = readFileSync(restoreDrillComposeGuard, "utf8");
    const runnerStart = scratchCompose.indexOf("  restore-drill-runner:");
    const runnerService = scratchCompose.slice(runnerStart, scratchCompose.indexOf("\nnetworks:", runnerStart));

    expect(runnerService).toContain('command: ["sleep", "infinity"]');
    expect(runnerService).toContain("healthcheck:\n      disable: true");
    expect(composeGuard).toContain("runner.healthcheck?.disable === true");
    expect(wrapper).toContain(
      "run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db restore-drill-runner",
    );
    expect(wrapper).toContain("assert_scratch_db_container\nassert_scratch_runner_container");
    for (const mode of ["--check-db", "--prepare-db", "--backup-id-hash", "--restore", "--verify"]) {
      expect(wrapper).toContain(
        `run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh ${mode}`,
      );
    }
    expect(wrapper).not.toContain("run --rm --no-deps restore-drill-runner");
  });

  it("nie utrwala stdout błędu runnera jako hash backupu w terminalnym markerze", (context) => {
    if (!process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID && process.env.CI !== "true") {
      context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
      return;
    }
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-hash-failure-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const envFile = join(deployDirectory, ".env");
    const workRoot = join(directory, "work-root");
    const volumeState = join(directory, "probe-volume.state");
    const preflightState = join(directory, "preflight.state");
    const composeEnvState = join(directory, "compose.env");
    const reportCount = join(directory, "report-count");
    const reportPayloadDirectory = join(directory, "report-payloads");
    const dateCounter = join(directory, "date.counter");
    const dockerLog = join(directory, "docker.log");
    const restoreDiagnosticFile = join(
      directory,
      "project",
      "deploy",
      "data",
      "restore-drill-state",
      "hash-failure-test",
      "restore-diagnostic",
    );

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      let wrapperSource = readFileSync(runRestoreDrillScript, "utf8");
      const composeValidation =
        "prepare_static_compose_env\nexport_static_compose_guard_inputs\nassert_resolved_compose_config\nclear_static_compose_guard_inputs";
      expect(wrapperSource.split(composeValidation)).toHaveLength(2);
      wrapperSource = wrapperSource.replace(
        composeValidation,
        "# Compose rendering is covered separately; this harness isolates hash propagation.\n:",
      );
      wrapperSource = wrapperSource
        .replace('RUN_ID="$(openssl rand -hex 16)"', "RUN_ID=0123456789abcdef0123456789abcdef")
        .replace('SCRATCH_PASSWORD="$(openssl rand -hex 32)"', "SCRATCH_PASSWORD=hash-harness-scratch-password");
      wrapperSource = wrapperSource
        .replace('container_id="$(assert_instance_api_container)" || return 1', "container_id=api-id")
        .replace(
          'run_cleanup_command docker exec -i "$container_id" node',
          "docker compose exec -T admincore-api node",
        );
      writeFileSync(script, wrapperSource, { encoding: "utf8", mode: 0o755 });
      createRestoreDrillBundleFixture(join(directory, "project"));
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      copyFileSync(restoreDrillComposeOverrideFile, join(deployDirectory, "compose.restore-drill.yaml"));
      writeFileSync(
        envFile,
        [
          "COMPOSE_PROJECT_NAME=hash-failure-test",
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
        join(binDirectory, "docker"),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
[ ! -f "$COMPOSE_ENV_STATE" ] || . "$COMPOSE_ENV_STATE"
if [ "$1" = image ] && [ "$2" = inspect ]; then
  if [ "$3" = --format ] && [ "$4" = '{{json .Config.Env}}' ]; then
    printf '%s\\n' '[]'
    exit 0
  fi
  printf '%s\\n' 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  exit 0
fi
if [ "$1" = volume ]; then
  case "$2" in
    create)
      for argument in "$@"; do volume_name="$argument"; done
      probe_id="\${volume_name#predikta-restore-drill-probe-}"
      printf '%s|%s|hash-failure-test\\n' "$volume_name" "$probe_id" > "$VOLUME_STATE"
      exit 0
      ;;
    ls)
      case " $* " in *" name=predikta-restore-drill-probe-"*) [ -f "$VOLUME_STATE" ] && cut -d '|' -f1 "$VOLUME_STATE" ;; esac
      exit 0
      ;;
    inspect)
      IFS='|' read -r volume_name probe_id instance < "$VOLUME_STATE"
      printf '%s|%s|%s\\n' "$volume_name" "$probe_id" "$instance"
      exit 0
      ;;
    rm) rm -f "$VOLUME_STATE"; exit 0 ;;
  esac
fi
if [ "$1" = network ]; then exit 0; fi
if [ "$1" = ps ]; then
  case " $* " in
    *"label=com.docker.compose.project=hash-failure-test"*"label=com.docker.compose.service=admincore-api"*) printf '%s\\n' api-id ;;
    *"label=com.docker.compose.service=restore-drill-db"*) printf '%s\\n' db-id ;;
    *"label=com.docker.compose.service=restore-drill-runner"*) printf '%s\\n' runner-id ;;
    *"label=com.docker.compose.project="*)
      [ -f "$PREFLIGHT_STATE" ] && printf '%s\\n' fetcher-id runner-id
      ;;
  esac
  exit 0
fi
if [ "$1" = inspect ]; then
  if [ "$2" = runner-id ]; then
    printf '%s' '[{"Config":{"Cmd":["sleep","infinity"],"Env":["POSTGRES_HOST=restore-drill-db","POSTGRES_PORT=5432","POSTGRES_PASSWORD=hash-harness-scratch-password","RESTORE_DRILL_RUN_ID=0123456789abcdef0123456789abcdef"],"Healthcheck":{"Test":["NONE"]}},"HostConfig":{"Tmpfs":{"/tmp":"rw,size=16m,mode=0700,uid=${process.getuid?.() || 65534},gid=${process.getgid?.() || 65534}"}}}]'
    exit 0
  fi
  case " $* " in
    *" api-id") printf '%s\\n' 'true|hash-failure-test|admincore-api' ;;
    *'{{.Image}}|{{.State.Running}}'*'|{{.Name}}'*)
      case "$*" in
        *fetcher-id*) printf '%s\\n' "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|false|hash-failure-test|$RESTORE_DRILL_RUN_ID|hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID|restore-drill-fetcher|/hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID-restore-drill-fetcher-preflight" ;;
        *runner-id*) printf '%s\\n' "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|false|hash-failure-test|$RESTORE_DRILL_RUN_ID|hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID|restore-drill-runner|/hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID-restore-drill-runner-preflight" ;;
      esac
      ;;
    *" db-id "*)
      case "$*" in
        *'{{.Image}}'*) printf '%s\\n' 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' ;;
        *'Config.Labels'*) printf '%s\\n' "hash-failure-test|$RESTORE_DRILL_RUN_ID|hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID|restore-drill-db" ;;
        *'Healthcheck.Test'*) printf '%s' "$SCRATCH_HEALTHCHECK_TEST" ;;
        *'NetworkSettings.Ports'*) : ;;
        *'.Mounts'*) printf '%s\\n' "volume|restore-drill-postgres-$RESTORE_DRILL_RUN_ID|/var/lib/postgresql/data|" ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RESTORE_DRILL_RUN_ID" ;;
      esac
      ;;
    *" runner-id "*)
      case "$*" in
        *'ReadonlyRootfs'*) printf '%s\\n' "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|true|true|${process.getuid?.() || 65534}:${process.getgid?.() || 65534}|hash-failure-test|$RESTORE_DRILL_RUN_ID|hash-failure-test_restore_drill_$RESTORE_DRILL_RUN_ID|restore-drill-runner" ;;
        *'NetworkSettings.Ports'*) : ;;
        *'.Mounts'*)
          printf '%s\\n' "volume|restore-drill-payload-$RESTORE_DRILL_RUN_ID|/payload||false"
          printf '%s\\n' "bind||/app/deploy/scripts/restore-drill-runner.sh|/fixture/deploy/scripts/restore-drill-runner.sh|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs|/fixture/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs|/fixture/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs|/fixture/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-toc-filter.mjs|/fixture/deploy/scripts/lib/restore-drill-toc-filter.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-bootstrap.sql|/fixture/deploy/scripts/lib/restore-drill-bootstrap.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl.sql|/fixture/deploy/scripts/lib/restore-drill-technical-acl.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl-verify.sql|/fixture/deploy/scripts/lib/restore-drill-technical-acl-verify.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-verify.sql|/fixture/deploy/scripts/lib/restore-drill-verify.sql|false"
          ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RESTORE_DRILL_RUN_ID" ;;
      esac
      ;;
  esac
  exit 0
fi
if [ "$1" = rm ]; then rm -f "$PREFLIGHT_STATE"; exit 0; fi
if [ "$1" = run ]; then exit 0; fi
if [ "$1" = compose ]; then
  run_env=""
  previous=""
  for argument in "$@"; do
    if [ "$previous" = --env-file ]; then run_env="$argument"; fi
    previous="$argument"
  done
  case " $* " in
    *" config "*) exit 99 ;;
    *" exec "*" admincore-api "*)
      count=0
      [ ! -f "$REPORT_COUNT" ] || count="$(cat "$REPORT_COUNT")"
      count=$((count + 1))
      printf '%s' "$count" > "$REPORT_COUNT"
      mkdir -p "$REPORT_PAYLOAD_DIRECTORY"
      cat > "$REPORT_PAYLOAD_DIRECTORY/$count.json"
      [ "$count" -eq 1 ] && exit 0
      exit 1
      ;;
    *" run "*)
      cp "$run_env" "$COMPOSE_ENV_STATE"
      case " $* " in *" --entrypoint /bin/true "*) : > "$PREFLIGHT_STATE" ;; esac
      exit 0
      ;;
    *" up "*) exit 0 ;;
    *" exec "*)
      case " $* " in
        *" --prepare-db"*) printf '%s' "$PREPARE_RUNNER_OUTPUT"; exit "\${PREPARE_RUNNER_EXIT:-0}" ;;
        *" --backup-id-hash"*) printf '%s\\n' "$HASH_RUNNER_OUTPUT"; exit "\${HASH_RUNNER_EXIT:-0}" ;;
        *" --restore"*) printf '%s' "$RESTORE_RUNNER_OUTPUT"; exit "\${RESTORE_RUNNER_EXIT:-0}" ;;
        *" --verify"*)
          if [ "\${DYNAMIC_VERIFY_BLOCK:-false}" = true ]; then
            cp "$VERIFY_OUTBOX_SOURCE" "$VERIFY_OUTBOX_SNAPSHOT"
            printf '%s\n' 'verify-control-secret'
            /bin/sleep 10
          fi
          printf '%s' "$VERIFY_RUNNER_OUTPUT"
          exit "\${VERIFY_RUNNER_EXIT:-0}"
          ;;
        *) exit 0 ;;
      esac
      ;;
  esac
fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(join(binDirectory, "sleep"), "#!/usr/bin/env bash\nexit 0\n", {
        encoding: "utf8",
        mode: 0o755,
      });
      writeFileSync(
        join(binDirectory, "date"),
        `#!/usr/bin/env bash
if [ "$#" -eq 1 ] && [ "$1" = '+%s' ]; then
  [ "\${DYNAMIC_DEADLINE:-false}" = true ] && exec /bin/date "$@"
  count=1700000000
  [ ! -f "$DATE_COUNTER" ] || read -r count < "$DATE_COUNTER"
  count=$((count + 1))
  printf '%s\\n' "$count" > "$DATE_COUNTER"
  printf '%s\\n' "$count"
  exit 0
fi
exec /bin/date "$@"
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const outboxDirectory = join(directory, "project", "deploy", "data", "restore-drill-state", "hash-failure-test");
      const healthDirectory = join(directory, "project", "deploy", "data", "backup-health");
      mkdirSync(healthDirectory, { recursive: true, mode: 0o755 });
      if (process.getuid?.() === 0) {
        chownSync(healthDirectory, 65_534, 65_534);
      }
      const writeWorkerDiagnostic = (value: string) => {
        mkdirSync(outboxDirectory, { recursive: true, mode: 0o700 });
        writeFileSync(restoreDiagnosticFile, value, { encoding: "utf8", mode: 0o600 });
      };
      const runWrapper = (env: NodeJS.ProcessEnv, _timeout = 60_000) =>
        runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
          PREPARE_RUNNER_OUTPUT: "stage=prepare result=success\n",
          ...env,
          DATE_COUNTER: dateCounter,
          SCRATCH_HEALTHCHECK_TEST: JSON.stringify(["CMD-SHELL", scratchDbReadyHealthcheckCommand]),
        })!;

      for (const [output, expectedStdout] of [
        ["stage=prepare result=failed code=target_exists\n", "stage=prepare result=failed code=target_exists\n"],
        ["stage=prepare result=failed code=target_exists\nraw-prepare-secret\n", ""],
      ] as const) {
        rmSync(outboxDirectory, { force: true, recursive: true });
        rmSync(reportCount, { force: true });
        rmSync(dateCounter, { force: true });
        const result = runWrapper({
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          VOLUME_STATE: volumeState,
          PREFLIGHT_STATE: preflightState,
          COMPOSE_ENV_STATE: composeEnvState,
          REPORT_COUNT: reportCount,
          REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
          DOCKER_LOG: dockerLog,
          PREPARE_RUNNER_OUTPUT: output,
          PREPARE_RUNNER_EXIT: "1",
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
        });

        expect(result.status).not.toBe(0);
        expect(result.stdout).toBe(expectedStdout);
        expect(`${result.stdout}\n${result.stderr}`).not.toContain("raw-prepare-secret");
      }

      for (const [output, exitCode] of [
        ["stage=payload result=failed code=missing_dump", "1"],
        ["0", "0"],
        ["A".repeat(64), "0"],
        [`${"a".repeat(64)}\nextra`, "0"],
      ]) {
        rmSync(outboxDirectory, { force: true, recursive: true });
        rmSync(reportCount, { force: true });
        rmSync(dateCounter, { force: true });
        const result = runWrapper({
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          VOLUME_STATE: volumeState,
          PREFLIGHT_STATE: preflightState,
          COMPOSE_ENV_STATE: composeEnvState,
          REPORT_COUNT: reportCount,
          REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
          DOCKER_LOG: dockerLog,
          HASH_RUNNER_OUTPUT: output,
          HASH_RUNNER_EXIT: exitCode,
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
        });

        const markerFiles = existsSync(outboxDirectory)
          ? readdirSync(outboxDirectory).filter((file) => file.startsWith("pending-audit-"))
          : [];
        expect(result.error, result.stderr).toBeUndefined();
        expect(result.signal, result.stderr).toBeNull();
        expect(markerFiles, result.stderr).toHaveLength(1);
        expect(readFileSync(dockerLog, "utf8")).toContain("--backup-id-hash");
        const marker = JSON.parse(readFileSync(join(outboxDirectory, markerFiles[0]), "utf8"));

        expect(result.status).not.toBe(0);
        expect(marker.backup_id_hash).toBeNull();
        expect(marker.desired_terminal_status).toBe("failed");
        expect(marker.cleanup_result).toBe("success");
        if (output.startsWith("stage=payload")) {
          expect(marker.stage).toBe("restore");
          expect(existsSync(restoreDiagnosticFile), `${result.stdout}\n${result.stderr}`).toBe(true);
          expect(readFileSync(restoreDiagnosticFile, "utf8")).toBe(
            "pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
          );
        }
      }

      const validHash = "a".repeat(64);
      rmSync(outboxDirectory, { force: true, recursive: true });
      rmSync(reportCount, { force: true });
      rmSync(reportPayloadDirectory, { force: true, recursive: true });
      rmSync(dateCounter, { force: true });
      writeWorkerDiagnostic("stale diagnostic\n");
      const successfulResult = runWrapper({
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH}`,
        VOLUME_STATE: volumeState,
        PREFLIGHT_STATE: preflightState,
        COMPOSE_ENV_STATE: composeEnvState,
        REPORT_COUNT: reportCount,
        REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
        DOCKER_LOG: dockerLog,
        HASH_RUNNER_OUTPUT: validHash,
        HASH_RUNNER_EXIT: "0",
        RESTORE_RUNNER_OUTPUT: "stage=restore result=success\n",
        RESTORE_RUNNER_EXIT: "0",
        VERIFY_RUNNER_OUTPUT: "stage=verify result=success\n",
        VERIFY_RUNNER_EXIT: "0",
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
      });
      const successfulMarkerFiles = readdirSync(outboxDirectory).filter((file) => file.startsWith("pending-audit-"));
      const successfulMarker = JSON.parse(readFileSync(join(outboxDirectory, successfulMarkerFiles[0]), "utf8"));
      const terminalReport = JSON.parse(readFileSync(join(reportPayloadDirectory, "2.json"), "utf8"));

      expect(successfulResult.status).not.toBe(0);
      expect(successfulMarker.backup_id_hash).toBe(validHash);
      expect(successfulMarker.desired_terminal_status).toBe("succeeded");
      expect(successfulMarker.cleanup_result).toBe("success");
      expect(terminalReport).toMatchObject({ status: "succeeded", backup_id_hash: validHash });
      expect(existsSync(restoreDiagnosticFile)).toBe(false);

      rmSync(outboxDirectory, { force: true, recursive: true });
      rmSync(reportCount, { force: true });
      rmSync(reportPayloadDirectory, { force: true, recursive: true });
      rmSync(dateCounter, { force: true });
      const verifyInterruptedResult = runWrapper({
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH}`,
        VOLUME_STATE: volumeState,
        PREFLIGHT_STATE: preflightState,
        COMPOSE_ENV_STATE: composeEnvState,
        REPORT_COUNT: reportCount,
        REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
        DOCKER_LOG: dockerLog,
        HASH_RUNNER_OUTPUT: validHash,
        HASH_RUNNER_EXIT: "0",
        RESTORE_RUNNER_OUTPUT: "stage=restore result=success\n",
        RESTORE_RUNNER_EXIT: "0",
        VERIFY_RUNNER_OUTPUT: "raw-verify-secret\n",
        VERIFY_RUNNER_EXIT: "137",
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
      });
      const verifyInterruptedMarkerFiles = readdirSync(outboxDirectory).filter((file) =>
        file.startsWith("pending-audit-"),
      );
      const verifyInterruptedMarker = JSON.parse(
        readFileSync(join(outboxDirectory, verifyInterruptedMarkerFiles[0]), "utf8"),
      );
      const verifyInterruptedReport = JSON.parse(readFileSync(join(reportPayloadDirectory, "2.json"), "utf8"));

      expect(verifyInterruptedResult.status).not.toBe(0);
      expect(verifyInterruptedResult.stdout).not.toContain("raw-verify-secret");
      expect(readFileSync(restoreDiagnosticFile, "utf8")).toBe(
        "stage=verify result=failed code=verification_failed detail=unknown line=unknown\n",
      );
      expect(verifyInterruptedMarker).toMatchObject({
        stage: "verify",
        desired_terminal_status: "failed",
        cleanup_result: "success",
      });
      expect(verifyInterruptedReport).toMatchObject({ status: "failed", stage: "verify" });

      rmSync(outboxDirectory, { force: true, recursive: true });
      rmSync(reportCount, { force: true });
      rmSync(reportPayloadDirectory, { force: true, recursive: true });
      rmSync(dateCounter, { force: true });
      writeWorkerDiagnostic(
        "pg_restore_exit=1 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
      );
      const normalScript = readFileSync(script, "utf8");
      const verifyDeadlineBoundary =
        "write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu przed weryfikacją'\n  printf '%s\\n' \"$restore_output\"";
      expect(normalScript.split(verifyDeadlineBoundary)).toHaveLength(2);
      writeFileSync(
        script,
        normalScript.replace(
          verifyDeadlineBoundary,
          "write_audit_outbox || die 'Nie można utrwalić markera audytu restore drillu przed weryfikacją'\n  RESTORE_DRILL_TIMEOUT_SECONDS=2\n  DEADLINE_EPOCH=$(( $(date +%s) + RESTORE_DRILL_TIMEOUT_SECONDS ))\n  printf '%s\\n' \"$restore_output\"",
        ),
        { encoding: "utf8", mode: 0o755 },
      );
      createRestoreDrillBundleFixture(join(directory, "project"));
      const verifyOutboxSnapshot = join(directory, "verify-outbox-snapshot.json");
      const verifyTimeoutResult = runWrapper(
        {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          VOLUME_STATE: volumeState,
          PREFLIGHT_STATE: preflightState,
          COMPOSE_ENV_STATE: composeEnvState,
          REPORT_COUNT: reportCount,
          REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
          DOCKER_LOG: dockerLog,
          DYNAMIC_DEADLINE: "true",
          DYNAMIC_VERIFY_BLOCK: "true",
          HASH_RUNNER_OUTPUT: validHash,
          HASH_RUNNER_EXIT: "0",
          RESTORE_RUNNER_OUTPUT: "stage=restore result=success\n",
          RESTORE_RUNNER_EXIT: "0",
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
          VERIFY_OUTBOX_SNAPSHOT: verifyOutboxSnapshot,
          VERIFY_OUTBOX_SOURCE: join(outboxDirectory, "pending-audit-0123456789abcdef0123456789abcdef.json"),
        },
        25_000,
      );
      writeFileSync(script, normalScript, { encoding: "utf8", mode: 0o755 });
      createRestoreDrillBundleFixture(join(directory, "project"));
      const verifyTimeoutMarkerFiles = readdirSync(outboxDirectory).filter((file) => file.startsWith("pending-audit-"));
      const verifyTimeoutMarker = JSON.parse(readFileSync(join(outboxDirectory, verifyTimeoutMarkerFiles[0]), "utf8"));
      expect(existsSync(verifyOutboxSnapshot), `${verifyTimeoutResult.stdout}\n${verifyTimeoutResult.stderr}`).toBe(
        true,
      );
      const verifyOutboxMarker = JSON.parse(readFileSync(verifyOutboxSnapshot, "utf8"));
      const verifyTimeoutReport = JSON.parse(readFileSync(join(reportPayloadDirectory, "2.json"), "utf8"));

      expect(verifyTimeoutResult.error).toBeUndefined();
      expect(verifyTimeoutResult.signal).toBeNull();
      expect(verifyTimeoutResult.status).not.toBe(0);
      expect(verifyTimeoutResult.stdout).toContain("stage=restore result=success");
      expect(`${verifyTimeoutResult.stdout}\n${verifyTimeoutResult.stderr}`).not.toContain("verify-control-secret");
      expect(verifyOutboxMarker.stage).toBe("verify");
      expect(verifyTimeoutMarker).toMatchObject({
        stage: "verify",
        desired_terminal_status: "failed",
        cleanup_result: "success",
      });
      expect(verifyTimeoutReport).toMatchObject({ status: "failed", stage: "verify" });
      expect(readFileSync(restoreDiagnosticFile, "utf8")).toBe(
        "stage=verify result=failed code=verification_failed detail=unknown line=unknown\n",
      );

      for (const [output, expectedDiagnostic, expectedStdout] of [
        [
          "pg_restore_exit=7 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\nstage=restore result=failed code=pg_restore_failed\n",
          "pg_restore_exit=7 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
          "pg_restore_exit=7 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\nstage=restore result=failed code=pg_restore_failed\n",
        ],
        [
          "",
          "pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
          "stage=restore result=failed code=runner_output_rejected\n",
        ],
        [
          "pg_restore_exit=7 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\nraw-wrapper-secret\nstage=restore result=failed code=pg_restore_failed\n",
          "pg_restore_exit=unknown sqlstate=unknown toc_id=unknown toc_kind=UNKNOWN error_class=unknown missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown\n",
          "stage=restore result=failed code=runner_output_rejected\n",
        ],
      ] as const) {
        rmSync(outboxDirectory, { force: true, recursive: true });
        rmSync(reportCount, { force: true });
        rmSync(reportPayloadDirectory, { force: true, recursive: true });
        rmSync(dateCounter, { force: true });
        writeWorkerDiagnostic("stale diagnostic\n");
        const result = runWrapper({
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          VOLUME_STATE: volumeState,
          PREFLIGHT_STATE: preflightState,
          COMPOSE_ENV_STATE: composeEnvState,
          REPORT_COUNT: reportCount,
          REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
          DOCKER_LOG: dockerLog,
          HASH_RUNNER_OUTPUT: validHash,
          HASH_RUNNER_EXIT: "0",
          RESTORE_RUNNER_OUTPUT: output,
          RESTORE_RUNNER_EXIT: "7",
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
        });

        expect(result.status).not.toBe(0);
        expect(result.stdout).toBe(expectedStdout);
        expect(readFileSync(restoreDiagnosticFile, "utf8")).toBe(expectedDiagnostic);
        expect(statSync(restoreDiagnosticFile).mode & 0o777).toBe(0o600);
        expect(result.stdout).not.toContain("raw-wrapper-secret");
        expect(result.stderr).not.toContain("raw-wrapper-secret");
        expect(readFileSync(restoreDiagnosticFile, "utf8")).not.toContain("raw-wrapper-secret");
      }

      for (const code of ["invalid_expectations", "verifier_missing", "verification_failed"]) {
        rmSync(outboxDirectory, { force: true, recursive: true });
        rmSync(reportCount, { force: true });
        rmSync(reportPayloadDirectory, { force: true, recursive: true });
        rmSync(dateCounter, { force: true });
        const result = runWrapper({
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          VOLUME_STATE: volumeState,
          PREFLIGHT_STATE: preflightState,
          COMPOSE_ENV_STATE: composeEnvState,
          REPORT_COUNT: reportCount,
          REPORT_PAYLOAD_DIRECTORY: reportPayloadDirectory,
          DOCKER_LOG: dockerLog,
          HASH_RUNNER_OUTPUT: validHash,
          HASH_RUNNER_EXIT: "0",
          RESTORE_RUNNER_OUTPUT: "stage=restore result=success\n",
          RESTORE_RUNNER_EXIT: "0",
          VERIFY_RUNNER_OUTPUT: `stage=verify result=failed code=${code}\n`,
          VERIFY_RUNNER_EXIT: "1",
          RESTORE_DRILL_ENABLED: "true",
          RESTORE_DRILL_ONCE: "true",
          RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
          TMPDIR: directory,
        });
        const markerFiles = readdirSync(outboxDirectory).filter((file) => file.startsWith("pending-audit-"));
        const marker = JSON.parse(readFileSync(join(outboxDirectory, markerFiles[0]), "utf8"));

        expect(result.status).not.toBe(0);
        expect(marker.stage).toBe("verify");
        expect(marker.desired_terminal_status).toBe("failed");
        expect(readFileSync(restoreDiagnosticFile, "utf8")).toBe(
          `stage=verify result=failed code=${code}${code === "verification_failed" ? " detail=unknown line=unknown" : ""}\n`,
        );
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 600_000);

  it("przechwytuje hash runnera w kandydacie i waliduje go przed utrwaleniem", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const hashCapture = wrapper.slice(
      wrapper.lastIndexOf("CURRENT_STAGE=fetch"),
      wrapper.lastIndexOf("CURRENT_STAGE=restore"),
    );

    expect(hashCapture).toContain('backup_id_hash_candidate=""');
    expect(hashCapture).toMatch(
      /backup_id_hash_candidate="\$\(run_restore_drill_compose exec -T restore-drill-runner[\s\S]*--backup-id-hash\)"/,
    );
    expect(hashCapture).toMatch(/\[\[ "\$backup_id_hash_candidate" =~ \^\[a-f0-9\]\{64\}\$ \]\]/);
    expect(hashCapture.indexOf('[[ "$backup_id_hash_candidate" =~ ^[a-f0-9]{64}$ ]]')).toBeLessThan(
      hashCapture.indexOf('BACKUP_ID_HASH="$backup_id_hash_candidate"'),
    );
    expect(hashCapture).not.toMatch(/BACKUP_ID_HASH="\$\(.*--backup-id-hash/);
  });

  it("utrwala etap verify przed osobnym exec weryfikacji i nie klasyfikuje jego błędu jako pg_restore", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain('[ "$1" = "stage=restore result=success" ]');
    expect(wrapper).toContain("CURRENT_STAGE=verify\n  write_audit_outbox");
    expect(wrapper).toContain("restore-drill-runner.sh --verify");
  });

  it("odrzuca pusty lub niezgodny wynik restore runnera bez ujawniania jego treści", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const rejectedOutput = "stage=restore result=failed code=runner_output_rejected";

    expect(wrapper.match(new RegExp(`printf '%s\\\\n' '${rejectedOutput}'`, "g"))).toHaveLength(2);
    expect(wrapper).toContain("write_restore_diagnostic 'pg_restore_exit=unknown sqlstate=unknown");
  });

  it("trzyma lock diagnostyki w prywatnym outboxie, a plik monitoringu w health", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const write = wrapper.slice(
      wrapper.indexOf("write_restore_diagnostic_locked()"),
      wrapper.indexOf("write_restore_diagnostic()"),
    );
    const clear = wrapper.slice(
      wrapper.indexOf("clear_restore_diagnostic_locked()"),
      wrapper.indexOf("clear_restore_diagnostic()"),
    );

    expect(wrapper).toContain('RESTORE_DIAGNOSTIC_LOCK_FILE="${AUDIT_OUTBOX_DIR}/restore-diagnostic.lock"');
    expect(wrapper).toContain("constants.O_NOFOLLOW");
    expect(wrapper).toContain("flock -w");
    expect(wrapper).toContain("nlink !== 1");
    expect(wrapper).toContain("fsyncSync(directoryDescriptor)");
    expect(write).toContain("existing.nlink !== 1");
    expect(write).toContain("fchmodSync");
    expect(clear).toContain("diagnostic.nlink !== 1");
  });

  it("zapisuje operator-owned diagnostykę przez prywatny lock i fail-closed odrzuca linki oraz zły owner", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-diagnostic-lock-"));
    const outboxDirectory = join(directory, "outbox");
    const diagnosticFile = join(outboxDirectory, "restore-diagnostic");
    const lockFile = join(outboxDirectory, "restore-diagnostic.lock");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helpers = wrapper.slice(
      wrapper.indexOf("is_allowlisted_missing_role_kind()"),
      wrapper.indexOf("elapsed_duration_ms()"),
    );
    const diagnostic =
      "pg_restore_exit=1 sqlstate=42501 toc_id=123 toc_kind=EXTENSION error_class=permission missing_role_kind=unknown missing_role_sha256=unknown missing_object_kind=unknown missing_object_sha256=unknown";
    const currentUid = process.getuid?.() ?? 0;
    const currentGid = process.getgid?.() ?? 0;

    try {
      mkdirSync(outboxDirectory, { mode: 0o700 });
      writeFileSync(diagnosticFile, "stale diagnostic\n", { encoding: "utf8", mode: 0o600 });

      const replaceStale = spawnSync(
        "bash",
        [
          "-ceu",
          `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
write_restore_diagnostic ${JSON.stringify(diagnostic)}`,
        ],
        { encoding: "utf8" },
      );

      expect(replaceStale.status, replaceStale.stderr).toBe(0);
      expect(readFileSync(diagnosticFile, "utf8")).toBe(`${diagnostic}\n`);
      expect(statSync(diagnosticFile).uid).toBe(currentUid);
      expect(statSync(diagnosticFile).gid).toBe(currentGid);
      expect(statSync(diagnosticFile).mode & 0o777).toBe(0o600);
      expect(statSync(lockFile).uid).toBe(process.getuid?.() ?? 0);
      expect(statSync(lockFile).mode & 0o777).toBe(0o600);

      const clearStale = spawnSync(
        "bash",
        [
          "-ceu",
          `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
clear_restore_diagnostic`,
        ],
        { encoding: "utf8" },
      );

      expect(clearStale.status, clearStale.stderr).toBe(0);
      expect(existsSync(diagnosticFile)).toBe(false);

      const racing = spawnSync(
        "bash",
        [
          "-ceu",
          `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
pids=()
for _ in $(seq 1 4); do
  write_restore_diagnostic ${JSON.stringify(diagnostic)} &
  pids+=("$!")
  clear_restore_diagnostic &
  pids+=("$!")
done
for pid in "\${pids[@]}"; do wait "$pid"; done
if [ -e ${JSON.stringify(diagnosticFile)} ]; then
  [ "$(cat ${JSON.stringify(diagnosticFile)})" = ${JSON.stringify(diagnostic)} ]
fi`,
        ],
        { encoding: "utf8", env: { ...process.env, TMPDIR: join(directory, "untrusted-tmp") } },
      );

      expect(racing.status, racing.stderr).toBe(0);
      expect(racing.stdout).toBe("");
      expect(statSync(lockFile).mode & 0o777).toBe(0o600);
      expect(statSync(lockFile).nlink).toBe(1);
      expect(readdirSync(directory).filter((name) => name.includes(".tmp"))).toEqual([]);
      if (existsSync(diagnosticFile)) {
        expect(readFileSync(diagnosticFile, "utf8")).toBe(`${diagnostic}\n`);
        expect(statSync(diagnosticFile).mode & 0o777).toBe(0o600);
        expect(statSync(diagnosticFile).nlink).toBe(1);
        expect(statSync(diagnosticFile).uid).toBe(currentUid);
        expect(statSync(diagnosticFile).gid).toBe(currentGid);
      }

      writeFileSync(diagnosticFile, `${diagnostic}\n`, { encoding: "utf8", mode: 0o600 });
      linkSync(diagnosticFile, `${diagnosticFile}.peer`);
      const linkedClear = spawnSync(
        "bash",
        [
          "-ceu",
          `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
clear_restore_diagnostic`,
        ],
        { encoding: "utf8" },
      );

      expect(linkedClear.status).not.toBe(0);
      expect(existsSync(diagnosticFile)).toBe(true);
      expect(existsSync(`${diagnosticFile}.peer`)).toBe(true);

      rmSync(diagnosticFile, { force: true });
      rmSync(`${diagnosticFile}.peer`, { force: true });
      symlinkSync("/dev/null", diagnosticFile);
      const linkedWrite = spawnSync(
        "bash",
        [
          "-ceu",
          `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
write_restore_diagnostic ${JSON.stringify(diagnostic)}`,
        ],
        { encoding: "utf8" },
      );

      expect(linkedWrite.status).not.toBe(0);
      expect(lstatSync(diagnosticFile).isSymbolicLink()).toBe(true);

      if (process.getuid?.() === 0) {
        rmSync(diagnosticFile);
        writeFileSync(diagnosticFile, `${diagnostic}\n`, { encoding: "utf8", mode: 0o600 });
        chownSync(diagnosticFile, 1000, 1000);
        const wrongOwnerWrite = spawnSync(
          "bash",
          [
            "-ceu",
            `${helpers}
AUDIT_OUTBOX_DIR=${JSON.stringify(outboxDirectory)}
RESTORE_DIAGNOSTIC_FILE=${JSON.stringify(diagnosticFile)}
write_restore_diagnostic ${JSON.stringify(diagnostic)}`,
          ],
          { encoding: "utf8" },
        );

        expect(wrongOwnerWrite.status).not.toBe(0);
        expect(statSync(diagnosticFile).uid).toBe(1000);
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("fail-closed weryfikuje runtime Cmd, healthcheck i środowisko aktywnego runnera", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_runner_container()"),
      wrapper.indexOf("assert_api_preflight_containers()"),
    );
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-runner-runtime-"));
    const runEnvFile = join(directory, "run.env");
    const runId = "0123456789abcdef0123456789abcdef";
    const password = "runner-runtime-password";

    try {
      writeFileSync(
        runEnvFile,
        [`RESTORE_DRILL_RUN_ID=${runId}`, "POSTGRES_PORT=5432", `RESTORE_DRILL_SCRATCH_PASSWORD=${password}`].join(
          "\n",
        ),
        { encoding: "utf8", mode: 0o600 },
      );

      const runAssertion = (overrides: {
        cmd?: string[];
        env?: string[];
        healthcheck?: { Test: string[] } | null;
        tmpfs?: Record<string, string>;
        imageEnvJson?: string;
        inspectJson?: string;
      }) => {
        const result = spawnSync(
          "bash",
          [
            "-ceu",
            `${assertion}
run_with_deadline() { "$@"; }
die() { printf '%s\\n' "$1" >&2; exit 1; }
INSTANCE_PROJECT_NAME=test-instance
RUN_ID=${runId}
RUN_PROJECT=test-instance_restore_drill_$RUN_ID
RESTORE_DRILL_API_IMAGE_ID=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
RESTORE_DRILL_WORKER_UID=1000
RESTORE_DRILL_WORKER_GID=1000
DEPLOY_DIR=/safe/deploy
RUN_ENV_FILE="$RUN_ENV_FILE"
docker() {
  case "$1" in
    image)
      if [ "$2" = inspect ]; then printf '%s' "$RUNNER_IMAGE_ENV_JSON"; else exit 99; fi
      ;;
    ps) printf '%s\\n' runner-id ;;
    inspect)
      if [ "$2" = runner-id ]; then printf '%s' "$RUNNER_INSPECT_JSON"; return; fi
      case "$3" in
        *'ReadonlyRootfs'*) printf '%s|true|true|1000:1000|%s|%s|%s|restore-drill-runner\\n' "$RESTORE_DRILL_API_IMAGE_ID" "$INSTANCE_PROJECT_NAME" "$RUN_ID" "$RUN_PROJECT" ;;
        *'NetworkSettings.Ports'*) printf '%s' '' ;;
        *'.Mounts'*)
          printf '%s\\n' "volume|restore-drill-payload-$RUN_ID|/payload||false"
          printf '%s\\n' "bind||/app/deploy/scripts/restore-drill-runner.sh|$DEPLOY_DIR/scripts/restore-drill-runner.sh|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs|$DEPLOY_DIR/scripts/lib/pg-restore-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs|$DEPLOY_DIR/scripts/lib/restore-drill-verify-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs|$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-toc-filter.mjs|$DEPLOY_DIR/scripts/lib/restore-drill-toc-filter.mjs|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-bootstrap.sql|$DEPLOY_DIR/scripts/lib/restore-drill-bootstrap.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl.sql|$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-technical-acl-verify.sql|$DEPLOY_DIR/scripts/lib/restore-drill-technical-acl-verify.sql|false"
          printf '%s\\n' "bind||/app/deploy/scripts/lib/restore-drill-verify.sql|$DEPLOY_DIR/scripts/lib/restore-drill-verify.sql|false"
          ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RUN_ID" ;;
        *) exit 99 ;;
      esac
      ;;
    *) exit 99 ;;
  esac
}
assert_scratch_runner_container`,
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              RUN_ENV_FILE: runEnvFile,
              RUNNER_IMAGE_ENV_JSON:
                overrides.imageEnvJson ??
                JSON.stringify(["PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"]),
              RUNNER_INSPECT_JSON:
                overrides.inspectJson ??
                JSON.stringify([
                  {
                    Config: {
                      Cmd: overrides.cmd ?? ["sleep", "infinity"],
                      Env: overrides.env ?? [
                        "POSTGRES_HOST=restore-drill-db",
                        "POSTGRES_PORT=5432",
                        `POSTGRES_PASSWORD=${password}`,
                        `RESTORE_DRILL_RUN_ID=${runId}`,
                        "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                      ],
                      Healthcheck: overrides.healthcheck ?? { Test: ["NONE"] },
                    },
                    HostConfig: {
                      Tmpfs: overrides.tmpfs ?? {
                        "/tmp": "rw,size=16m,mode=0700,uid=1000,gid=1000",
                      },
                    },
                  },
                ]),
            },
          },
        );

        expect(result.stderr).not.toContain(password);
        return result;
      };

      expect(runAssertion({}).status).toBe(0);
      expect(runAssertion({ tmpfs: {} }).status).not.toBe(0);
      expect(runAssertion({ tmpfs: { "/tmp": "rw,size=32m,mode=0700,uid=1000,gid=1000" } }).status).not.toBe(0);
      expect(runAssertion({ tmpfs: { "/tmp": "rw,size=16m,mode=0700,uid=0,gid=0" } }).status).not.toBe(0);
      expect(runAssertion({ cmd: ["sleep", "unexpected"] }).status).not.toBe(0);
      expect(runAssertion({ healthcheck: { Test: ["CMD-SHELL", "exit 0"] } }).status).not.toBe(0);
      for (const missingName of ["POSTGRES_HOST", "POSTGRES_PORT", "POSTGRES_PASSWORD", "RESTORE_DRILL_RUN_ID"]) {
        expect(
          runAssertion({
            env: [
              "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
              "POSTGRES_HOST=restore-drill-db",
              "POSTGRES_PORT=5432",
              `POSTGRES_PASSWORD=${password}`,
              `RESTORE_DRILL_RUN_ID=${runId}`,
            ].filter((entry) => !entry.startsWith(`${missingName}=`)),
          }).status,
        ).not.toBe(0);
      }
      for (const wrongEnvironment of [
        "POSTGRES_HOST=unexpected-host",
        "POSTGRES_PORT=5433",
        "POSTGRES_PASSWORD=wrong-password",
        "RESTORE_DRILL_RUN_ID=ffffffffffffffffffffffffffffffff",
      ]) {
        const name = wrongEnvironment.slice(0, wrongEnvironment.indexOf("="));
        expect(
          runAssertion({
            env: [
              "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
              "POSTGRES_HOST=restore-drill-db",
              "POSTGRES_PORT=5432",
              `POSTGRES_PASSWORD=${password}`,
              `RESTORE_DRILL_RUN_ID=${runId}`,
            ].map((entry) => (entry.startsWith(`${name}=`) ? wrongEnvironment : entry)),
          }).status,
        ).not.toBe(0);
      }
      for (const extraEnvironment of ["DATABASE_URL=unexpected", "AWS_SECRET_ACCESS_KEY=unexpected"]) {
        expect(
          runAssertion({
            env: [
              "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
              "POSTGRES_HOST=restore-drill-db",
              "POSTGRES_PORT=5432",
              `POSTGRES_PASSWORD=${password}`,
              `RESTORE_DRILL_RUN_ID=${runId}`,
              extraEnvironment,
            ],
          }).status,
        ).not.toBe(0);
      }
      for (const forbiddenEnvironment of [
        "S3_ENDPOINT=forbidden",
        "BACKUP_ENCRYPTION_KEY=forbidden",
        "RESTORE_DRILL_REPORT_TOKEN=forbidden",
        "SUPABASE_SERVICE_ROLE_KEY=forbidden",
        "JWT_SECRET=forbidden",
        "POSTGRES_PASSWORD_URI=forbidden",
        "BOOTSTRAP_CONFIG_ENCRYPTION_KEY=forbidden",
      ]) {
        expect(
          runAssertion({
            env: [
              "POSTGRES_HOST=restore-drill-db",
              "POSTGRES_PORT=5432",
              `POSTGRES_PASSWORD=${password}`,
              `RESTORE_DRILL_RUN_ID=${runId}`,
              forbiddenEnvironment,
            ],
          }).status,
        ).not.toBe(0);
      }
      expect(
        runAssertion({
          env: [
            "POSTGRES_HOST=restore-drill-db",
            "POSTGRES_PORT=5432",
            `POSTGRES_PASSWORD=${password}`,
            `RESTORE_DRILL_RUN_ID=${runId}`,
            "POSTGRES_PORT=5432",
          ],
        }).status,
      ).not.toBe(0);
      expect(runAssertion({ imageEnvJson: "not-json" }).status).not.toBe(0);
      expect(
        runAssertion({
          imageEnvJson: JSON.stringify(["PATH=first", "PATH=duplicate"]),
        }).status,
      ).not.toBe(0);
      expect(runAssertion({ inspectJson: "not-json" }).status).not.toBe(0);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("raportuje started przed fetcherem, a raport terminalny dopiero po cleanupie", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("report_restore_drill started");
    expect(wrapper).toContain('report_restore_drill "$terminal_status" "$cleanup_result"');
    expect(wrapper.lastIndexOf("report_restore_drill started")).toBeLessThan(
      wrapper.indexOf("run_restore_drill_compose up -d --wait --wait-timeout 120 restore-drill-db"),
    );
    expect(wrapper.lastIndexOf("report_restore_drill started")).toBeLessThan(
      wrapper.lastIndexOf("assert_resolved_compose_config"),
    );
    expect(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher")).toBeLessThan(
      wrapper.lastIndexOf("exec -T restore-drill-runner"),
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

  it("kieruje pliki tymczasowe walidacji archiwum fetchera do prywatnego katalogu roboczego", () => {
    const fetcher = readFileSync(restoreDrillFetcherScript, "utf8");
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-fetcher-tmpdir-"));
    const archive = join(directory, "backup.tar.gz");
    const mktempLog = join(directory, "mktemp.log");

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

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(restoreDrillGuardsLibrary)}
mktemp() {
  path="$(command mktemp "$@")"
  case "$path" in
    "$TMPDIR"/*) printf '%s\\n' "$path" >> "$MKTEMP_LOG" ;;
    *) exit 1 ;;
  esac
  printf '%s\\n' "$path"
}
restore_drill_validate_scratch_full_archive ${JSON.stringify(archive)} 1048576 4096`,
        ],
        { encoding: "utf8", env: { ...process.env, TMPDIR: directory, MKTEMP_LOG: mktempLog } },
      );

      expect(fetcher.indexOf('TMP_DIRECTORY="$(mktemp -d "${WORK_DIRECTORY}/fetch.XXXXXX")"')).toBeGreaterThan(-1);
      expect(fetcher.indexOf("trap cleanup EXIT INT TERM")).toBeLessThan(
        fetcher.indexOf('export TMPDIR="$TMP_DIRECTORY"'),
      );
      expect(fetcher.indexOf('export TMPDIR="$TMP_DIRECTORY"')).toBeLessThan(
        fetcher.indexOf("restore_drill_validate_scratch_full_archive"),
      );
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(mktempLog, "utf8").trim().split("\n")).toHaveLength(2);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("dokumentuje egress fetchera i operatorową akceptację zdrowia stacka bez fałszywych gwarancji", () => {
    const readme = readFileSync(deployReadmeFile, "utf8");
    const design = readFileSync(isolatedPostgresRestoreDesign, "utf8");

    for (const document of [readme, design]) {
      expect(document).toContain("jedynym komponentem scratch z zewnętrznym egress");
      expect(document).toContain("Compose nie egzekwuje allowlisty domen docelowych");
      expect(document).toContain("check-stack-health.sh");
      expect(document).toContain("docker compose --env-file deploy/.env -f deploy/compose.yaml ps");
      expect(document).toContain("normalizuje po restore");
      expect(document).toContain("auth.users");
      expect(document).toContain("storage.buckets");
      expect(document).toContain("storage.objects");
      expect(document).toContain("PUBLIC");
      expect(document).toContain("service_role");
      expect(document).toContain("membership");
      expect(document).not.toMatch(/Bootstrap[^.\n]*nie wykonuje `GRANT`/);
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

    expect(wrapper).toContain("assert_no_instance_resources || recovery_failed");
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids ps -aq --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids volume ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain(
      'collect_cleanup_resource_ids ids network ls -q --filter "label=com.predikta.restore-drill.instance=$INSTANCE_PROJECT_NAME"',
    );
    expect(zeroCheck).toContain('files=("$SCRATCH_TMP_DIR"/run-*.env "$SCRATCH_TMP_DIR"/static-*.env)');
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

  it("nie raportuje terminalnie ani nie usuwa markera, gdy po cleanupie pozostaje probe lub statyczny env", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const cleanup = wrapper.slice(wrapper.indexOf("cleanup()"), wrapper.indexOf("finish_restore_drill()"));
    const zeroCheck = wrapper.slice(
      wrapper.indexOf("assert_no_instance_resources()"),
      wrapper.indexOf("drill_health_set()"),
    );
    const finalizer = wrapper.slice(wrapper.indexOf("finish_restore_drill()"), wrapper.indexOf('if [ "$#"'));

    expect(cleanup).toContain("cleanup_archive_crypto_probe_volume");
    expect(cleanup).toContain('rm -f -- "$STATIC_COMPOSE_ENV_FILE"');
    expect(cleanup).toContain("assert_no_instance_resources");
    expect(zeroCheck).toContain('files=("$SCRATCH_TMP_DIR"/run-*.env "$SCRATCH_TMP_DIR"/static-*.env)');
    expect(finalizer).toContain('[ "$cleanup_result" = success ] && assert_no_instance_resources');
    expect(finalizer).toContain(
      '[ "$cleanup_result" = success ] && assert_no_instance_resources && report_restore_drill "$terminal_status" "$cleanup_result"',
    );
    expect(finalizer).toContain('[ "$cleanup_result" = success ] && [ "$TERMINAL_REPORT_SENT" = true ]');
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
    expect(report).toContain('container_id="$(assert_instance_api_container)" || return 1');
    expect(report).toContain('printf \'%s\' "$payload" | run_cleanup_command docker exec -i "$container_id"');
    expect(report).toContain("node --input-type=module");
    expect(report).not.toContain("run_instance_compose");
    expect(report).not.toContain("exec -e RESTORE_DRILL_REPORT_TOKEN");
    expect(report).toContain("response.status !== 200");
    expect(report).toContain('responseBody !== "{\\"success\\":true}"');
    expect(report).not.toContain("JSON.parse(responseBody)");
    expect(report).toContain("responseBytes > 1024");
    expect(finalizer).toContain("drill_health_set drill_audit_last_result failed || true");
    expect(finalizer).toContain("terminal_exit=1");
  });

  it("przypina raport restore drillu do zweryfikowanego API instancji", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const helper = wrapper.slice(
      wrapper.indexOf("assert_instance_api_container()"),
      wrapper.indexOf("report_restore_drill()"),
    );
    const report = wrapper.slice(
      wrapper.indexOf("report_restore_drill()"),
      wrapper.indexOf("ensure_restore_drill_started()"),
    );

    expect(helper).toContain("docker ps -q --no-trunc");
    expect(helper).toContain('[[ "$container_id" =~ ^[a-f0-9]{64}$ ]]');
    expect(helper).toContain("{{.State.Health.Status}}");
    expect(helper).toContain("${RESTORE_DRILL_API_IMAGE_ID}|true|healthy");
    expect(report).toContain('container_id="$(assert_instance_api_container)"');
    expect(report).toContain('docker exec -i "$container_id" node');
  });

  it("nie raportuje ani nie usuwa markera przy niewłaściwym API instancji", (context) => {
    if (!process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID && process.env.CI !== "true") {
      context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
      return;
    }
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-report-target-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const fetchLog = join(directory, "fetch.log");
    const fetchMock = join(directory, "fetch-mock.mjs");
    const dockerLog = join(directory, "docker.log");
    const fileProjectName = "file-project";
    const projectName = "selected-project";
    const runId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const currentUid = process.getuid?.() ?? 1000;
    const currentGid = process.getgid?.() ?? 1000;
    const apiContainerId = "a".repeat(64);
    const apiImageId = `sha256:${"b".repeat(64)}`;

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        fetchMock,
        `import { appendFileSync } from "node:fs";
const status = Number(process.env.FETCH_STATUS);
const body = {
  "duplicate-keys-last-false": '{"success":true,"success":false}',
  "duplicate-keys-last-true": '{"success":false,"success":true}',
}[process.env.API_MODE] ?? process.env.FETCH_BODY ?? "";
globalThis.fetch = async () => {
  appendFileSync(process.env.FETCH_LOG, "called\\n");
  return new Response(status === 204 ? null : body, { status });
};
`,
        "utf8",
      );
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          `COMPOSE_PROJECT_NAME=${fileProjectName}`,
          "DATA_ROOT=./data",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          `RESTORE_DRILL_WORKER_UID=${currentUid || 1000}`,
          `RESTORE_DRILL_WORKER_GID=${currentGid || 1000}`,
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "docker"),
        `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = image ] && [ "$2" = inspect ]; then printf '%s\\n' '${apiImageId}'; exit 0; fi
if [ "$1" = ps ]; then
  case " $* " in
    *"label=com.docker.compose.project=$EXPECTED_PROJECT"*"label=com.docker.compose.service=admincore-api"*)
      case "\${API_MODE:-correct}" in
        wrong-project) printf '%s\\n' '${apiContainerId}' ;;
        multiple) printf '%s\\n' '${apiContainerId}' cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc ;;
        stopped|correct|duplicate-keys-last-false|duplicate-keys-last-true) printf '%s\\n' '${apiContainerId}' ;;
      esac
      ;;
  esac
  exit 0
fi
if [ "$1" = inspect ]; then
  case "\${API_MODE:-correct}" in
    wrong-project) metadata='${apiContainerId}|${apiImageId}|true|healthy|wrong-project|admincore-api' ;;
    stopped) metadata='${apiContainerId}|${apiImageId}|false|healthy|'"$EXPECTED_PROJECT"'|admincore-api' ;;
    correct|duplicate-keys-last-false|duplicate-keys-last-true) metadata='${apiContainerId}|${apiImageId}|true|healthy|'"$EXPECTED_PROJECT"'|admincore-api' ;;
  esac
  printf '%s\\n' "$metadata"
  exit 0
fi
if [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
if [ "$1" = exec ]; then
  [ "$2" = -i ] && [ "$3" = '${apiContainerId}' ] || exit 91
  while [ "$#" -gt 0 ] && [ "$1" != node ]; do shift; done
  [ "$#" -gt 0 ] || exit 93
  shift
  exec node --import "$FETCH_MOCK" "$@"
fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      const outboxDirectory = join(deployDirectory, "data", "restore-drill-state", projectName);
      const marker = join(outboxDirectory, `pending-audit-${runId}.json`);
      const writeMarker = () => {
        mkdirSync(outboxDirectory, { recursive: true, mode: 0o700 });
        writeFileSync(
          marker,
          `${JSON.stringify({
            version: 1,
            instance: projectName,
            run_id: runId,
            started_at_ms: 0,
            start_attempted: true,
            start_confirmed: true,
            backup_id_hash: null,
            stage: "cleanup",
            desired_terminal_status: "failed",
            cleanup_result: "success",
            terminal_duration_ms: 42,
          })}\n`,
          { encoding: "utf8", mode: 0o600 },
        );
      };
      const recover = (apiMode: string, status = 200, body = '{"success":true}') =>
        runTrustedRestoreFixtureScript(script, "--recover-scratch", {
          ...process.env,
          API_MODE: apiMode,
          COMPOSE_PROJECT_NAME: projectName,
          DOCKER_LOG: dockerLog,
          EXPECTED_COMPOSE: join(deployDirectory, "compose.yaml"),
          EXPECTED_ENV: join(deployDirectory, ".env"),
          EXPECTED_PROJECT: projectName,
          FETCH_BODY: body,
          FETCH_LOG: fetchLog,
          FETCH_MOCK: fetchMock,
          FETCH_STATUS: String(status),
          PATH: `${binDirectory}:${process.env.PATH}`,
          TMPDIR: directory,
        })!;

      for (const apiMode of ["wrong-project", "multiple", "stopped"]) {
        writeMarker();
        const result = recover(apiMode);

        expect(result.status).not.toBe(0);
        expect(existsSync(marker)).toBe(true);
        expect(existsSync(fetchLog)).toBe(false);
      }

      for (const [status, body] of [
        [200, "{"],
        [204, ""],
        [200, '{"success":true,"extra":true}'],
        [200, "x".repeat(1025)],
      ] as const) {
        writeMarker();
        rmSync(fetchLog, { force: true });
        const result = recover("correct", status, body);

        expect(result.status).not.toBe(0);
        expect(existsSync(marker)).toBe(true);
        expect(existsSync(fetchLog), `${result.stderr}\n${readFileSync(dockerLog, "utf8")}`).toBe(true);
        expect(readFileSync(fetchLog, "utf8")).toContain("called\n");
      }

      for (const apiMode of ["duplicate-keys-last-false", "duplicate-keys-last-true"]) {
        writeMarker();
        rmSync(fetchLog, { force: true });
        const result = recover(apiMode);

        expect(result.status).not.toBe(0);
        expect(existsSync(marker)).toBe(true);
        expect(readFileSync(fetchLog, "utf8")).toContain("called\n");
      }

      rmSync(fetchLog, { force: true });
      const result = recover("correct");

      expect(result.status, result.stderr).toBe(0);
      expect(existsSync(marker)).toBe(false);
      expect(readFileSync(fetchLog, "utf8")).toBe("called\n");
      expect(readFileSync(dockerLog, "utf8")).toContain(`exec -i ${apiContainerId} node`);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 180_000);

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
    expect(recovery).toContain("assert_expected_prefix_resources_are_verified || recovery_failed");
  });

  it("domyka terminalnie próbę started z utraconą odpowiedzią, ale nie oznacza jej sukcesem", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const start = wrapper.slice(
      wrapper.indexOf('AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"'),
      wrapper.indexOf("CURRENT_STAGE=fetch"),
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
      wrapper.indexOf('AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"'),
      wrapper.indexOf("CURRENT_STAGE=fetch"),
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
    expect(finalizer).toContain("assert_no_instance_resources");
    expect(finalizer).toContain("remove_audit_outbox");
    expect(finalizer.indexOf("assert_no_instance_resources")).toBeLessThan(finalizer.indexOf("remove_audit_outbox"));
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

  it("akceptuje mapę portów Docker z null bez host bindings", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_db_container()"),
      wrapper.indexOf("assert_api_preflight_containers()"),
    );

    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `${assertion}
run_with_deadline() { "$@"; }
die() { printf '%s\\n' "$1" >&2; exit 1; }
INSTANCE_PROJECT_NAME=test-instance
RUN_ID=0123456789abcdef0123456789abcdef
RUN_PROJECT=test-instance_restore_drill_$RUN_ID
RESTORE_DRILL_POSTGRES_IMAGE_ID=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
DEPLOY_DIR=/safe/deploy
docker() {
  case "$1" in
    ps) printf '%s\\n' db-id ;;
    inspect)
      case "$3" in
        '{{.Image}}') printf '%s\\n' "$RESTORE_DRILL_POSTGRES_IMAGE_ID" ;;
        *'Config.Labels'*) printf '%s|%s|%s|restore-drill-db\\n' "$INSTANCE_PROJECT_NAME" "$RUN_ID" "$RUN_PROJECT" ;;
        *'Healthcheck.Test'*) printf '%s' "$HEALTHCHECK_TEST" ;;
        '{{json .NetworkSettings.Ports}}') printf '%s' '{"5432/tcp":null}' ;;
        '{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}}{{end}}{{end}}') printf '%s' '' ;;
        *'NetworkSettings.Ports'*) exit 98 ;;
        *'.Mounts'*) printf '%s\\n' "volume|restore-drill-postgres-$RUN_ID|/var/lib/postgresql/data|" ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RUN_ID" ;;
        *) exit 99 ;;
      esac
      ;;
    *) exit 99 ;;
  esac
}
assert_scratch_db_container`,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, HEALTHCHECK_TEST: JSON.stringify(["CMD-SHELL", scratchDbReadyHealthcheckCommand]) },
      },
    );

    expect(result.status, result.stderr).toBe(0);
  });

  it("odrzuca rzeczywisty HostPort scratch PostgreSQL", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_db_container()"),
      wrapper.indexOf("assert_api_preflight_containers()"),
    );

    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `${assertion}
run_with_deadline() { "$@"; }
die() { printf '%s\\n' "$1" >&2; exit 1; }
INSTANCE_PROJECT_NAME=test-instance
RUN_ID=0123456789abcdef0123456789abcdef
RUN_PROJECT=test-instance_restore_drill_$RUN_ID
RESTORE_DRILL_POSTGRES_IMAGE_ID=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
DEPLOY_DIR=/safe/deploy
docker() {
  case "$1" in
    ps) printf '%s\\n' db-id ;;
    inspect)
      case "$3" in
        '{{.Image}}') printf '%s\\n' "$RESTORE_DRILL_POSTGRES_IMAGE_ID" ;;
        *'Config.Labels'*) printf '%s|%s|%s|restore-drill-db\\n' "$INSTANCE_PROJECT_NAME" "$RUN_ID" "$RUN_PROJECT" ;;
        *'Healthcheck.Test'*) printf '%s' "$HEALTHCHECK_TEST" ;;
        '{{json .NetworkSettings.Ports}}') printf '%s' '{"5432/tcp":[{"HostIp":"127.0.0.1","HostPort":"15434"}]}' ;;
        '{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}}{{end}}{{end}}') printf '%s' 15434 ;;
        *'NetworkSettings.Ports'*) exit 98 ;;
        *'.Mounts'*) printf '%s\\n' "volume|restore-drill-postgres-$RUN_ID|/var/lib/postgresql/data|" ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RUN_ID" ;;
        *) exit 99 ;;
      esac
      ;;
    *) exit 99 ;;
  esac
}
assert_scratch_db_container`,
      ],
      {
        encoding: "utf8",
        env: { ...process.env, HEALTHCHECK_TEST: JSON.stringify(["CMD-SHELL", scratchDbReadyHealthcheckCommand]) },
      },
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Kontener scratch PostgreSQL nie może publikować portów");
  });

  it("fail-closed weryfikuje runtime dokładnego healthchecku zakończonej inicjalizacji scratch DB", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_db_container()"),
      wrapper.indexOf("assert_scratch_runner_container()"),
    );
    const runAssertion = (healthcheckTest: string[]) =>
      spawnSync(
        "bash",
        [
          "-ceu",
          `${assertion}
run_with_deadline() { "$@"; }
die() { printf '%s\\n' "$1" >&2; exit 1; }
INSTANCE_PROJECT_NAME=test-instance
RUN_ID=0123456789abcdef0123456789abcdef
RUN_PROJECT=test-instance_restore_drill_$RUN_ID
RESTORE_DRILL_POSTGRES_IMAGE_ID=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
DEPLOY_DIR=/safe/deploy
docker() {
  case "$1" in
    ps) printf '%s\\n' db-id ;;
    inspect)
      case "$3" in
        '{{.Image}}') printf '%s\\n' "$RESTORE_DRILL_POSTGRES_IMAGE_ID" ;;
        *'Config.Labels'*) printf '%s|%s|%s|restore-drill-db\\n' "$INSTANCE_PROJECT_NAME" "$RUN_ID" "$RUN_PROJECT" ;;
        *'Healthcheck.Test'*) printf '%s' "$HEALTHCHECK_TEST" ;;
        *'NetworkSettings.Ports'*) printf '%s' '' ;;
        *'.Mounts'*) printf '%s\\n' "volume|restore-drill-postgres-$RUN_ID|/var/lib/postgresql/data|" ;;
        *'.NetworkSettings.Networks'*) printf '%s\\n' "restore-drill-scratch-$RUN_ID" ;;
        *) exit 99 ;;
      esac
      ;;
    *) exit 99 ;;
  esac
}
assert_scratch_db_container`,
        ],
        {
          encoding: "utf8",
          env: { ...process.env, HEALTHCHECK_TEST: JSON.stringify(healthcheckTest) },
        },
      );

    expect(runAssertion(["CMD-SHELL", scratchDbReadyHealthcheckCommand]).status).toBe(0);
    expect(runAssertion(["CMD", "pg_isready", "-U", "postgres", "-h", "127.0.0.1"]).status).not.toBe(0);
    expect(runAssertion(["CMD-SHELL", `${scratchDbReadyHealthcheckCommand}; true`]).status).not.toBe(0);
  });

  it("fail-closed odrzuca błąd inspect portów scratch PostgreSQL", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const mountInspectCalled = join(tmpdir(), `predikta-restore-drill-mount-inspect-${process.pid}-${Date.now()}`);
    const assertion = wrapper.slice(
      wrapper.indexOf("assert_scratch_db_container()"),
      wrapper.indexOf("assert_api_preflight_containers()"),
    );

    const result = spawnSync(
      "bash",
      [
        "-ceu",
        `${assertion}
run_with_deadline() { "$@"; }
die() { printf '%s\\n' "$1" >&2; exit 1; }
INSTANCE_PROJECT_NAME=test-instance
RUN_ID=0123456789abcdef0123456789abcdef
RUN_PROJECT=test-instance_restore_drill_$RUN_ID
RESTORE_DRILL_POSTGRES_IMAGE_ID=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
DEPLOY_DIR=/safe/deploy
docker() {
  case "$1" in
    ps) printf '%s\\n' db-id ;;
    inspect)
      case "$3" in
        '{{.Image}}') printf '%s\\n' "$RESTORE_DRILL_POSTGRES_IMAGE_ID" ;;
        *'Config.Labels'*) printf '%s|%s|%s|restore-drill-db\\n' "$INSTANCE_PROJECT_NAME" "$RUN_ID" "$RUN_PROJECT" ;;
        *'Healthcheck.Test'*) printf '%s' "$HEALTHCHECK_TEST" ;;
        '{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}}{{end}}{{end}}') exit 17 ;;
        *'.Mounts'*) : > "$MOUNT_INSPECT_CALLED"; exit 99 ;;
        *) exit 99 ;;
      esac
      ;;
    *) exit 99 ;;
  esac
}
assert_scratch_db_container`,
      ],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          HEALTHCHECK_TEST: JSON.stringify(["CMD-SHELL", scratchDbReadyHealthcheckCommand]),
          MOUNT_INSPECT_CALLED: mountInspectCalled,
        },
      },
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Przekroczono deadline podczas inspekcji portów scratch PostgreSQL");
    expect(existsSync(mountInspectCalled)).toBe(false);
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
    expect(wrapper).toContain('docker exec -i "$container_id" node');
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
    expect(wrapper).toContain(
      "run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db",
    );
    expect(wrapper).toContain(
      "run_restore_drill_compose exec -T restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash",
    );
    expect(wrapper).not.toContain("restore-drill-runner --check-db");
    expect(wrapper).not.toContain("restore-drill-runner --backup-id-hash");
    expect(wrapper).toContain("run_restore_drill_compose run --rm --no-deps restore-drill-fetcher");
  });

  it("zapisuje audit started przed scratch i nie tworzy zasobów po błędzie audytu", (context) => {
    if (!process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID && process.env.CI !== "true") {
      context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
      return;
    }
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-timeout-"));
    const deployDirectory = join(directory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const dockerState = join(directory, "docker.state");
    const auditState = join(directory, "audit.state");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const apiContainerId = "a".repeat(64);

    expect(wrapper.lastIndexOf("report_restore_drill started pending")).toBeLessThan(
      wrapper.lastIndexOf("assert_resolved_compose_config"),
    );

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      mkdirSync(workRoot, { recursive: true, mode: 0o755 });
      mkdirSync(join(deployDirectory, "volumes"), { recursive: true, mode: 0o700 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      const wrapperSource = wrapper;
      expect(wrapperSource).toContain("run_restore_drill_static_compose()");
      expect(wrapperSource).toContain('--env-file "$STATIC_COMPOSE_ENV_FILE"');
      const composeValidation =
        "prepare_static_compose_env\nexport_static_compose_guard_inputs\nassert_resolved_compose_config\nclear_static_compose_guard_inputs";
      expect(wrapperSource.split(composeValidation)).toHaveLength(2);
      writeFileSync(
        script,
        wrapperSource.replace(
          composeValidation,
          "# Compose rendering is covered by the dedicated config guard contract.\n:",
        ),
        { encoding: "utf8", mode: 0o755 },
      );
      createRestoreDrillBundleFixture(directory);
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
          "P1_CANARY_DEPLOY_ENV_SECRET=must-not-reach-started-audit",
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
  [ -f "$AUDIT_STATE" ] || exit 86
  run_env=""; previous=""
  for argument in "$@"; do
    if [ "$previous" = --env-file ]; then run_env="$argument"; fi
    previous="$argument"
  done
  case " $* " in
    *" config "*) exit 99 ;;
    *" run "*) cp "$run_env" "$DOCKER_STATE"; exit 0 ;;
    *" exec "*) exit 0 ;;
  esac
fi
if [ "$1" = ps ]; then
  if [[ "$*" = *"label=com.docker.compose.project=timeout-test"*"label=com.docker.compose.service=admincore-api"* ]]; then
    printf '%s\\n' '${apiContainerId}'
  elif [ -f "$DOCKER_STATE" ] && [[ "$*" = *"label=com.docker.compose.project="* ]]; then
    printf '%s\\n' fetcher-id runner-id
  fi
  exit 0
fi
if [ "$1" = inspect ]; then
  . "$DOCKER_STATE"
  project="\${RESTORE_DRILL_INSTANCE_PROJECT}_restore_drill_\${RESTORE_DRILL_RUN_ID}"
  case "$*" in
    *'{{.Id}}|{{.Image}}|{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}'* ) printf '%s\\n' '${apiContainerId}|sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|true|healthy|timeout-test|admincore-api' ;;
    *" ${apiContainerId}") printf '%s\\n' 'true|timeout-test|admincore-api' ;;
    *'{{.Image}}|{{.State.Running}}'*)
      service=restore-drill-fetcher
      [[ "$*" = *runner-id ]] && service=restore-drill-runner
      printf '%s|false|%s|%s|%s|%s|/%s-%s-preflight\\n' "$RESTORE_DRILL_API_IMAGE_ID" "$RESTORE_DRILL_INSTANCE_PROJECT" "$RESTORE_DRILL_RUN_ID" "$project" "$service" "$project" "$service"
      ;;
  esac
  exit 0
fi
if [ "$1" = exec ]; then
  [ "$2" = -i ] && [ "$3" = '${apiContainerId}' ] || exit 87
  [ "\${AUDIT_FAILURE:-false}" = true ] && exit 1
  : > "$AUDIT_STATE"
  exit 0
fi
if [ "$1" = rm ]; then rm -f "$DOCKER_STATE"; exit 0; fi
if [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        DOCKER_STATE: dockerState,
        AUDIT_STATE: auditState,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        TMPDIR: directory,
      })!;

      expect(result.status).not.toBe(0);
      expect(result.stderr).not.toMatch(/failed to run command.*run_restore_drill_compose/);
      const dockerCalls = readFileSync(dockerLog, "utf8");
      const preflightRunCalls = dockerCalls
        .trim()
        .split("\n")
        .filter((call) => call.includes("--entrypoint /bin/true"));
      const fetcherPreflightCall =
        preflightRunCalls.find((call) =>
          call.endsWith("restore-drill-fetcher-preflight --entrypoint /bin/true restore-drill-fetcher"),
        ) ?? "";
      const runnerPreflightCall =
        preflightRunCalls.find((call) =>
          call.endsWith("restore-drill-runner-preflight --entrypoint /bin/true restore-drill-runner"),
        ) ?? "";

      expect(preflightRunCalls, `${result.stdout}\n${result.stderr}\n${dockerCalls}`).toHaveLength(2);
      expect(fetcherPreflightCall).toMatch(
        /^compose --project-name (timeout-test_restore_drill_[a-f0-9]{32}) .* run --no-deps --pull never -T --name \1-restore-drill-fetcher-preflight --entrypoint \/bin\/true restore-drill-fetcher$/,
      );
      expect(runnerPreflightCall).toMatch(
        /^compose --project-name (timeout-test_restore_drill_[a-f0-9]{32}) .* run --no-deps --pull never -T --name \1-restore-drill-runner-preflight --entrypoint \/bin\/true restore-drill-runner$/,
      );
      expect(dockerCalls).not.toContain("create --no-build --no-deps");
      expect(dockerCalls).toContain("rm -f fetcher-id");
      expect(dockerCalls).toContain("rm -f runner-id");
      const fetcherIndex = dockerCalls.indexOf(fetcherPreflightCall);
      const runnerIndex = dockerCalls.indexOf(runnerPreflightCall);
      const fetcherCleanupIndex = dockerCalls.indexOf("rm -f fetcher-id");
      const runnerCleanupIndex = dockerCalls.indexOf("rm -f runner-id");
      const auditIndex = dockerCalls.indexOf(`exec -i ${apiContainerId}`);
      expect(fetcherIndex).toBeGreaterThanOrEqual(0);
      expect(runnerIndex).toBeGreaterThan(fetcherIndex);
      expect(fetcherCleanupIndex).toBeGreaterThan(runnerIndex);
      expect(runnerCleanupIndex).toBeGreaterThan(runnerIndex);
      expect(auditIndex).toBeGreaterThanOrEqual(0);
      expect(auditIndex).toBeLessThan(fetcherIndex);
      expect(auditIndex).toBeLessThan(runnerIndex);
      expect(auditIndex).toBeLessThan(fetcherCleanupIndex);
      expect(auditIndex).toBeLessThan(runnerCleanupIndex);
      expect(dockerCalls).toContain(`exec -i ${apiContainerId} node`);
      expect(dockerCalls).not.toMatch(/^compose .*--env-file .*\.env .*admincore-api/m);

      rmSync(dockerLog, { force: true });
      rmSync(dockerState, { force: true });
      rmSync(auditState, { force: true });
      const failedAudit = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        AUDIT_FAILURE: "true",
        DOCKER_LOG: dockerLog,
        DOCKER_STATE: dockerState,
        AUDIT_STATE: auditState,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        TMPDIR: directory,
      })!;
      const failedAuditCalls = readFileSync(dockerLog, "utf8");
      const failedAuditScratchCalls = failedAuditCalls
        .trim()
        .split("\n")
        .filter((call) => /\s(?:run|up|exec)\s/.test(call) && call.includes("compose.restore-drill.yaml"));

      expect(failedAudit.status).not.toBe(0);
      expect(failedAuditScratchCalls, `${failedAudit.stdout}\n${failedAudit.stderr}\n${failedAuditCalls}`).toEqual([]);
      expect(
        readdirSync(join(deployDirectory, "volumes", "restore-drill-state", "timeout-test")).filter((file) =>
          file.startsWith("pending-audit-"),
        ),
      ).toHaveLength(1);
    } finally {
      rmSync(directory, { force: true, recursive: true });
      rmSync(workRoot, { force: true, recursive: true });
    }
  }, 90_000);

  it("utrwala stan restore drillu poza katalogiem health workera", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const cron = readFileSync(restoreDrillCronScript, "utf8");

    expect(wrapper).toContain('RESTORE_DRILL_STATE_ROOT="${DATA_ROOT}/restore-drill-state"');
    expect(wrapper).toContain('AUDIT_OUTBOX_DIR="${RESTORE_DRILL_STATE_ROOT}/${INSTANCE_PROJECT_NAME}"');
    expect(wrapper).toContain('RESTORE_DIAGNOSTIC_FILE="${AUDIT_OUTBOX_DIR}/restore-diagnostic"');
    expect(wrapper).toContain(
      'LEGACY_AUDIT_OUTBOX_DIR="${DATA_ROOT}/backup-health/restore-drill-outbox/${INSTANCE_PROJECT_NAME}"',
    );
    expect(wrapper).toContain("assert_legacy_audit_outbox_is_empty");
    expect(wrapper).toContain('AUDIT_OUTBOX_FILE="${AUDIT_OUTBOX_DIR}/pending-audit-${RUN_ID}.json"');
    expect(wrapper).toContain("mkdirSync(`/proc/self/fd/${parent}/${component}`, { mode: 0o700 })");
    expect(wrapper).toContain('openSync(directory, "r")');
    expect(wrapper).toContain("fsyncSync(descriptor)");
    expect(wrapper).toContain('fsync_audit_outbox_dir "$AUDIT_OUTBOX_DIR"');
    expect(wrapper).not.toContain('"$SCRATCH_TMP_DIR"/pending-audit-*.json');
    expect(cron).toContain('diagnostic_file="${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"');
    expect(cron).not.toContain('"${BACKUP_HEALTH_FILE}.restore-diagnostic"');
  });

  it("kotwiczy walidację DATA_ROOT i legacy outboxa w deskryptorach katalogów", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("constants.O_DIRECTORY | constants.O_NOFOLLOW");
    expect(wrapper).toContain("openSync(`/proc/self/fd/${parent}/${component}`");
    expect(wrapper).toContain('legacyComponents = ["backup-health", "restore-drill-outbox", instance]');
    expect(wrapper).toContain("readdirSync(`/proc/self/fd/${legacyDescriptor}`)");
    expect(wrapper).toContain("stateRootStat.dev");
  });

  it("utrwala nowe wpisy prywatnego state root i outboxa przez fsync ich zweryfikowanych rodziców", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain(
      'import { closeSync, constants, fsyncSync, fstatSync, mkdirSync, openSync, readdirSync } from "node:fs";',
    );
    expect(wrapper).toContain("let created = false;");
    expect(wrapper).toContain("created = true;");
    expect(wrapper).toContain("if (created) fsyncSync(parent);");
    expect(wrapper).toContain('const stateRoot = openOrCreatePrivateChild(dataDescriptor, "restore-drill-state");');
    expect(wrapper).toContain("const outbox = openOrCreatePrivateChild(stateRoot, instance);");
    expect(wrapper).toContain("const stateRootStat = statDirectory(stateRoot);");
    expect(wrapper).toContain("const outboxStat = statDirectory(outbox);");
  });

  it("egzekwuje descriptor-anchored politykę przodków i legacy guard przed preflightem", (context) => {
    if (!process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID && process.env.CI !== "true") {
      context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
      return;
    }
    const createFixture = () => {
      const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-state-guard-"));
      const deployDirectory = join(directory, "deploy");
      const scriptsDirectory = join(deployDirectory, "scripts");
      const libraryDirectory = join(scriptsDirectory, "lib");
      const binDirectory = join(directory, "bin");
      const dataRoot = join(directory, "data");
      const workRoot = mkdtempSync(join(directory, "work-"));
      const dockerLog = join(directory, "docker.log");
      const script = join(scriptsDirectory, "run-restore-drill.sh");

      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(dataRoot, { mode: 0o700 });
      copyFileSync(runRestoreDrillScript, script);
      createRestoreDrillBundleFixture(directory);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=state-guard-test",
          `DATA_ROOT=${dataRoot}`,
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          `RESTORE_DRILL_WORKER_UID=${process.getuid?.() || 1000}`,
          `RESTORE_DRILL_WORKER_GID=${process.getgid?.() || 1000}`,
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(binDirectory, "docker"),
        '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$DOCKER_LOG"\nexit 0\n',
        { encoding: "utf8", mode: 0o755 },
      );
      const run = (mode: "--confirm-scratch" | "--recover-scratch") =>
        runTrustedRestoreFixtureScript(script, mode, {
          ...process.env,
          RESTORE_DRILL_ENABLED: "false",
          DOCKER_LOG: dockerLog,
          PATH: `${binDirectory}:${process.env.PATH}`,
          TMPDIR: directory,
        })!;
      return { dataRoot, directory, dockerLog, run, workRoot };
    };

    const legacyPath = (dataRoot: string, component: "backup-health" | "restore-drill-outbox" | "state-guard-test") => {
      const components = ["backup-health", "restore-drill-outbox", "state-guard-test"];
      const index = components.indexOf(component);
      let current = dataRoot;
      for (const name of components.slice(0, index)) {
        current = join(current, name);
        mkdirSync(current, { mode: 0o700 });
      }
      return join(current, component);
    };

    const assertBlockedBeforePreflight = (fixture: ReturnType<typeof createFixture>, secret?: string) => {
      for (const mode of ["--confirm-scratch", "--recover-scratch"] as const) {
        const result = fixture.run(mode);
        expect(result.status).not.toBe(0);
        expect(existsSync(fixture.dockerLog)).toBe(false);
        expect(existsSync(join(fixture.dataRoot, "restore-drill-state"))).toBe(false);
        if (secret) expect(`${result.stdout}\n${result.stderr}`).not.toContain(secret);
      }
    };

    const fixtures: Array<ReturnType<typeof createFixture>> = [];
    try {
      const safe = createFixture();
      fixtures.push(safe);
      const safeResult = safe.run("--confirm-scratch");
      expect(safeResult.status).not.toBe(0);
      expect(safeResult.stderr).toContain("RESTORE_DRILL_ENABLED");
      expect(readFileSync(safe.dockerLog, "utf8")).toContain("ps -aq");

      const writable = createFixture();
      fixtures.push(writable);
      const writableAncestor = join(writable.directory, "writable");
      mkdirSync(writableAncestor, { mode: 0o777 });
      chmodSync(writableAncestor, 0o777);
      const movedDataRoot = join(writableAncestor, "data");
      mkdirSync(movedDataRoot, { mode: 0o700 });
      writeFileSync(
        join(writable.directory, "deploy", ".env"),
        `COMPOSE_PROJECT_NAME=state-guard-test\nDATA_ROOT=${movedDataRoot}\nRESTORE_DRILL_WORK_ROOT=${writable.workRoot}\nRESTORE_DRILL_WORKER_UID=${process.getuid?.() || 1000}\nRESTORE_DRILL_WORKER_GID=${process.getgid?.() || 1000}\nRESTORE_DRILL_TIMEOUT_SECONDS=60\n`,
        "utf8",
      );
      assertBlockedBeforePreflight({ ...writable, dataRoot: movedDataRoot });

      if (process.getuid?.() === 0) {
        const foreign = createFixture();
        fixtures.push(foreign);
        const foreignAncestor = join(foreign.directory, "foreign");
        mkdirSync(foreignAncestor, { mode: 0o755 });
        chownSync(foreignAncestor, 1000, 1000);
        const foreignDataRoot = join(foreignAncestor, "data");
        mkdirSync(foreignDataRoot, { mode: 0o700 });
        writeFileSync(
          join(foreign.directory, "deploy", ".env"),
          `COMPOSE_PROJECT_NAME=state-guard-test\nDATA_ROOT=${foreignDataRoot}\nRESTORE_DRILL_WORK_ROOT=${foreign.workRoot}\nRESTORE_DRILL_WORKER_UID=1000\nRESTORE_DRILL_WORKER_GID=1000\nRESTORE_DRILL_TIMEOUT_SECONDS=60\n`,
          "utf8",
        );
        assertBlockedBeforePreflight({ ...foreign, dataRoot: foreignDataRoot });
      }

      for (const component of ["backup-health", "restore-drill-outbox", "state-guard-test"] as const) {
        const fixture = createFixture();
        fixtures.push(fixture);
        symlinkSync("/dev/null", legacyPath(fixture.dataRoot, component));
        assertBlockedBeforePreflight(fixture);
      }

      for (const component of ["backup-health", "restore-drill-outbox", "state-guard-test"] as const) {
        const fixture = createFixture();
        fixtures.push(fixture);
        writeFileSync(legacyPath(fixture.dataRoot, component), "not a directory", "utf8");
        assertBlockedBeforePreflight(fixture);
      }

      const nonempty = createFixture();
      fixtures.push(nonempty);
      const secret = "legacy-control-secret";
      const legacyOutbox = legacyPath(nonempty.dataRoot, "state-guard-test");
      mkdirSync(legacyOutbox, { mode: 0o700 });
      const marker = join(legacyOutbox, "pending-audit-control.json");
      writeFileSync(marker, secret, "utf8");
      const before = readFileSync(marker, "utf8");
      assertBlockedBeforePreflight(nonempty, secret);
      expect(readFileSync(marker, "utf8")).toBe(before);

      const empty = createFixture();
      fixtures.push(empty);
      mkdirSync(legacyPath(empty.dataRoot, "state-guard-test"), { mode: 0o700 });
      const emptyResult = empty.run("--confirm-scratch");
      expect(emptyResult.stderr).toContain("RESTORE_DRILL_ENABLED");
      expect(existsSync(join(empty.dataRoot, "restore-drill-state", "state-guard-test"))).toBe(true);
      expect(statSync(join(empty.dataRoot, "restore-drill-state")).isDirectory()).toBe(true);
      expect(statSync(join(empty.dataRoot, "restore-drill-state", "state-guard-test")).isDirectory()).toBe(true);
      expect(readFileSync(empty.dockerLog, "utf8")).toContain("ps -aq");
    } finally {
      for (const fixture of fixtures) {
        rmSync(fixture.directory, { force: true, recursive: true });
        rmSync(fixture.workRoot, { force: true, recursive: true });
      }
    }
  }, 180_000);

  it("kończy zablokowany probe Dockera wraz z globalnym deadline", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-deadline-"));
    const deployDirectory = join(directory, "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const delayedMarker = join(directory, "delayed-child-marker");
    const childPidFile = join(directory, "child.pid");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(join(deployDirectory, "volumes"), { recursive: true, mode: 0o700 });
      mkdirSync(workRoot, { recursive: true, mode: 0o755 });
      // Inspect a container PID inside its own namespace before PID 1 exits.
      const wrapper = readFileSync(runRestoreDrillScript, "utf8");
      writeFileSync(
        script,
        wrapper.replace(
          "\nassert_restore_drill_memory_capacity\n",
          `
assert_restore_drill_memory_capacity
check_child() {
  sleep 4
  pid="$(cat /case/child.pid)"
  if ! kill -0 "$pid" 2>/dev/null || grep -q '^State:.*Z' "/proc/$pid/status"; then
    : > /case/child-stopped
  fi
}
trap check_child EXIT
`,
        ),
        { mode: 0o755 },
      );
      createRestoreDrillBundleFixture(directory);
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
      const result = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        TMPDIR: directory,
        CHILD_MARKER: delayedMarker,
        CHILD_PID_FILE: childPidFile,
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.error).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("Przekroczono deadline");
      expect(existsSync(childPidFile)).toBe(true);
      expect(Number(readFileSync(childPidFile, "utf8"))).toBeGreaterThan(1);
      expect(existsSync(join(directory, "child-stopped"))).toBe(true);
      expect(existsSync(delayedMarker)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
      rmSync(workRoot, { force: true, recursive: true });
    }
  }, 45_000);

  it("odrzuca niebezpieczne bazy katalogu roboczego bez ich mutowania", (context) => {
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
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      const wrapper = readFileSync(runRestoreDrillScript, "utf8");
      writeFileSync(
        script,
        wrapper.replace(
          "\nprepare_restore_drill_work_parent\n",
          `
chmod() { echo chmod >> /case/mutations.log; return 1; }
chown() { echo chown >> /case/mutations.log; return 1; }
prepare_restore_drill_work_parent
`,
        ),
        { mode: 0o755 },
      );
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(join(binDirectory, "docker"), "#!/bin/sh\nexit 99\n", { mode: 0o755 });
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
        const result = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH}`,
          TMPDIR: directory,
        });
        if (!result) {
          context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
          return;
        }

        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain("RESTORE_DRILL_WORK_ROOT");
        expect(existsSync(mutationLog) ? readFileSync(mutationLog, "utf8") : "").toBe("");
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 90_000);

  it("recovery akceptuje bezpieczną bazę katalogu roboczego i prywatny katalog instancji", (context) => {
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
    const uid = currentUid || 65534;
    const gid = currentGid || 65534;

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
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

      const result = runTrustedRestoreFixtureScript(script, "--recover-scratch", {
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status, result.stderr).toBe(0);
      expect(statSync(workRoot).mode & 0o777).toBe(0o755);
      expect(existsSync(workParent)).toBe(true);
      expect(existsSync(runDirectory)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("oznacza dostarczenie audytu po pełnym recovery i fail-closed rozróżnia marker od błędu zasobów", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-recovery-audit-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const auditFile = join(directory, "terminal-audit.json");
    const auditAckDirectory = join(directory, "terminal-audit-acks");
    const backupHealthFailureFlag = join(directory, "backup-health-failure.flag");
    const markerRemovalFailureFlag = join(directory, "marker-removal-failure.flag");
    const tieMarkerRemovalFailureFlag = join(directory, "tie-marker-removal-failure.flag");
    const stateFile = join(deployDirectory, "data", "backup-health", "backup-health.state");
    const runId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const currentUid = process.getuid?.() ?? 1000;
    const currentGid = process.getgid?.() ?? 1000;
    const uid = currentUid || 65534;
    const gid = currentGid || 65534;

    if (!process.env.PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID) {
      if (process.env.CI === "true") throw new Error("PREDIKTA_TEST_TRUST_ROOT_IMAGE_ID is required in CI");
      context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
      return;
    }

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      copyFileSync(runRestoreDrillScript, script);
      createRestoreDrillBundleFixture(join(directory, "project"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=recovery-audit-test",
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
api_id=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
api_image_id=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
if [ "$1" = image ] && [ "$2" = inspect ]; then
  printf '%s\n' "$api_image_id"
  exit 0
fi
if [ "$1" = ps ]; then
  if [[ " $* " == *"label=com.docker.compose.project=recovery-audit-test"*"label=com.docker.compose.service=admincore-api"* ]]; then
    printf '%s\n' "$api_id"
  elif [ "\${RESOURCE_FAILURE:-false}" = true ]; then
    printf '%s\n' resource-id
  fi
  exit 0
fi
if [ "$1" = inspect ] && [[ " $* " == *" $api_id"* ]]; then
  printf '%s\n' "$api_id|$api_image_id|true|healthy|recovery-audit-test|admincore-api"
  exit 0
fi
if [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
if [ "$1" = exec ] && [ "$2" = -i ] && [ "$3" = "$api_id" ] && [ "$4" = node ]; then
  case " $* " in
    *)
      payload="$(cat)"
      run_id="$(node --input-type=module -e 'let text = ""; for await (const chunk of process.stdin) text += chunk; process.stdout.write(JSON.parse(text).run_id)' <<< "$payload")"
      case "$payload" in
        *'"status":"started"'*) status=started ;;
        *'"status":"succeeded"'*) status=succeeded ;;
        *) status=failed ;;
      esac
      ack_file="$AUDIT_ACK_DIRECTORY/$run_id-$status"
      mkdir -p "$AUDIT_ACK_DIRECTORY"
      if [ ! -f "$ack_file" ]; then printf '%s\n' "$payload" >> "$AUDIT_FILE"; : > "$ack_file"; fi
      exit 0
      ;;
  esac
fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "rm"),
        `#!/usr/bin/env bash
for argument in "$@"; do
  if [ -n "\${REMOVE_MARKER_FAIL_FILE:-}" ] && [ "$argument" = "$REMOVE_MARKER_FAIL_FILE" ] && [ ! -e "$REMOVE_MARKER_FAILURE_FLAG" ]; then
    : > "$REMOVE_MARKER_FAILURE_FLAG"
    exit 1
  fi
done
exec /bin/rm "$@"
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(
        join(binDirectory, "mv"),
        `#!/usr/bin/env bash
if [ -n "\${BACKUP_HEALTH_FAIL_FILE:-}" ] && [ "$2" = "$BACKUP_HEALTH_FAIL_FILE" ] && [ ! -e "$BACKUP_HEALTH_FAILURE_FLAG" ]; then
  : > "$BACKUP_HEALTH_FAILURE_FLAG"
  exit 1
fi
exec /bin/mv "$@"
`,
        { encoding: "utf8", mode: 0o755 },
      );
      mkdirSync(join(deployDirectory, "data", "backup-health"), { recursive: true });
      writeFileSync(stateFile, "drill_audit_last_result failed\ndrill_last_result failed\n", "utf8");

      const runRecovery = (environment: NodeJS.ProcessEnv) =>
        runTrustedRestoreFixtureScript(script, "--recover-scratch", environment)!;
      const noOp = runRecovery({
        ...process.env,
        AUDIT_FILE: auditFile,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });

      expect(noOp.status, noOp.stderr).toBe(0);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_audit_last_result failed");
      expect(existsSync(auditFile)).toBe(false);

      const outboxDirectory = join(deployDirectory, "data", "restore-drill-state", "recovery-audit-test");
      mkdirSync(outboxDirectory, { recursive: true, mode: 0o700 });
      const preResourceRunId = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
      const preResourceMarker = join(outboxDirectory, `pending-audit-${preResourceRunId}.json`);
      writeFileSync(
        preResourceMarker,
        `${JSON.stringify({
          version: 1,
          instance: "recovery-audit-test",
          run_id: preResourceRunId,
          started_at_ms: 0,
          start_attempted: true,
          start_confirmed: true,
          backup_id_hash: null,
          stage: "preflight",
          desired_terminal_status: null,
          cleanup_result: "pending",
          terminal_duration_ms: null,
        })}\n`,
        { encoding: "utf8", mode: 0o600 },
      );
      const preResourceRecovery = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });

      expect(preResourceRecovery.status, preResourceRecovery.stderr).toBe(0);
      expect(existsSync(preResourceMarker)).toBe(false);
      expect(
        readFileSync(auditFile, "utf8")
          .trim()
          .split("\n")
          .map((audit) => JSON.parse(audit)),
      ).toEqual([
        expect.objectContaining({ status: "started", run_id: preResourceRunId }),
        expect.objectContaining({ status: "failed", run_id: preResourceRunId }),
      ]);
      rmSync(auditFile);
      rmSync(auditAckDirectory, { force: true, recursive: true });

      const marker = join(outboxDirectory, `pending-audit-${runId}.json`);
      writeFileSync(
        marker,
        `${JSON.stringify({
          version: 1,
          instance: "recovery-audit-test",
          run_id: runId,
          started_at_ms: 0,
          start_attempted: true,
          start_confirmed: true,
          backup_id_hash: null,
          stage: "cleanup",
          desired_terminal_status: "failed",
          cleanup_result: "success",
          terminal_duration_ms: 42,
        })}\n`,
        { encoding: "utf8", mode: 0o600 },
      );

      const healthWriteFailure = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAIL_FILE: stateFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });

      expect(healthWriteFailure.status).not.toBe(0);
      expect(existsSync(marker)).toBe(true);
      expect(readFileSync(auditFile, "utf8").trim().split("\n")).toHaveLength(1);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_audit_last_result failed");

      const recovered = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });

      expect(recovered.status, recovered.stderr).toBe(0);
      const terminalAudits = readFileSync(auditFile, "utf8").trim().split("\n");
      expect(terminalAudits).toHaveLength(1);
      expect(JSON.parse(terminalAudits[0])).toMatchObject({ status: "failed", run_id: runId });
      expect(existsSync(marker)).toBe(false);
      expect(readdirSync(outboxDirectory)).toEqual([]);
      expect(
        readdirSync(join(directory, ".scratch", "predikta-restore-drill-recovery-audit-test")).filter((name) =>
          name.startsWith("run-"),
        ),
      ).toEqual([]);
      expect(readdirSync(join(workRoot, "recovery-audit-test")).filter((name) => name.startsWith("run-"))).toEqual([]);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_audit_last_result success");
      expect(readFileSync(stateFile, "utf8")).toContain("drill_cleanup_last_result success");
      expect(readFileSync(stateFile, "utf8")).toContain("drill_last_result failed");
      expect(readFileSync(stateFile, "utf8")).toContain(`drill_last_run_id ${runId}`);
      expect(readFileSync(stateFile, "utf8")).toContain("drill_last_stage cleanup");
      expect(readFileSync(stateFile, "utf8")).toContain("drill_last_attempt_at 0");
      expect(readFileSync(stateFile, "utf8")).not.toContain("drill_success_at ");

      const succeededRunId = "00000000000000000000000000000000";
      const succeededMarker = join(outboxDirectory, `pending-audit-${succeededRunId}.json`);
      rmSync(stateFile);
      writeFileSync(
        marker,
        `${JSON.stringify({
          version: 1,
          instance: "recovery-audit-test",
          run_id: runId,
          started_at_ms: 1_000,
          start_attempted: true,
          start_confirmed: true,
          backup_id_hash: null,
          stage: "cleanup",
          desired_terminal_status: "failed",
          cleanup_result: "success",
          terminal_duration_ms: 42,
        })}\n`,
        { encoding: "utf8", mode: 0o600 },
      );
      writeFileSync(
        succeededMarker,
        `${JSON.stringify({
          version: 1,
          instance: "recovery-audit-test",
          run_id: succeededRunId,
          started_at_ms: 2_000,
          start_attempted: true,
          start_confirmed: true,
          backup_id_hash: "b".repeat(64),
          stage: "cleanup",
          desired_terminal_status: "succeeded",
          cleanup_result: "success",
          terminal_duration_ms: 42,
        })}\n`,
        { encoding: "utf8", mode: 0o600 },
      );

      const successfulRecovery = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });
      const successfulState = readFileSync(stateFile, "utf8");
      const recoveredAudits = readFileSync(auditFile, "utf8")
        .trim()
        .split("\n")
        .map((audit) => JSON.parse(audit));

      expect(successfulRecovery.status, successfulRecovery.stderr).toBe(0);
      expect(existsSync(marker)).toBe(false);
      expect(existsSync(succeededMarker)).toBe(false);
      expect(recoveredAudits).toHaveLength(2);
      expect(recoveredAudits.filter((audit) => audit.run_id === succeededRunId)).toEqual([
        expect.objectContaining({ status: "succeeded", run_id: succeededRunId }),
      ]);
      expect(successfulState).toContain("drill_audit_last_result success");
      expect(successfulState).toContain("drill_cleanup_last_result success");
      expect(successfulState).toContain("drill_last_result success");
      expect(successfulState).toContain(`drill_last_run_id ${succeededRunId}`);
      expect(successfulState).toContain("drill_last_stage cleanup");
      expect(successfulState).toContain("drill_last_attempt_at 2");
      expect(successfulState).toMatch(/drill_success_at [1-9][0-9]*/);

      const olderRemovalRunId = "ffffffffffffffffffffffffffffffff";
      const newestRemovalRunId = "00000000000000000000000000000001";
      const olderRemovalMarker = join(outboxDirectory, `pending-audit-${olderRemovalRunId}.json`);
      const newestRemovalMarker = join(outboxDirectory, `pending-audit-${newestRemovalRunId}.json`);
      for (const [file, runId, startedAtMs, status] of [
        [olderRemovalMarker, olderRemovalRunId, 3_000, "failed"],
        [newestRemovalMarker, newestRemovalRunId, 4_000, "succeeded"],
      ] as const) {
        writeFileSync(
          file,
          `${JSON.stringify({
            version: 1,
            instance: "recovery-audit-test",
            run_id: runId,
            started_at_ms: startedAtMs,
            start_attempted: true,
            start_confirmed: true,
            backup_id_hash: status === "succeeded" ? "c".repeat(64) : null,
            stage: "cleanup",
            desired_terminal_status: status,
            cleanup_result: "success",
            terminal_duration_ms: 42,
          })}\n`,
          { encoding: "utf8", mode: 0o600 },
        );
      }
      const auditCountBeforePartialRemoval = readFileSync(auditFile, "utf8").trim().split("\n").length;
      const partialMarkerRemoval = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        REMOVE_MARKER_FAIL_FILE: olderRemovalMarker,
        REMOVE_MARKER_FAILURE_FLAG: markerRemovalFailureFlag,
        TMPDIR: directory,
      });
      const auditCountAfterPartialRemoval = readFileSync(auditFile, "utf8").trim().split("\n").length;

      expect(partialMarkerRemoval.status).not.toBe(0);
      expect(existsSync(olderRemovalMarker)).toBe(true);
      expect(existsSync(newestRemovalMarker)).toBe(true);
      expect(auditCountAfterPartialRemoval).toBe(auditCountBeforePartialRemoval + 2);

      const retryAfterPartialRemoval = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });
      const retryAfterPartialRemovalState = readFileSync(stateFile, "utf8");
      const auditCountAfterRemovalRetry = readFileSync(auditFile, "utf8").trim().split("\n").length;

      expect(retryAfterPartialRemoval.status, retryAfterPartialRemoval.stderr).toBe(0);
      expect(existsSync(olderRemovalMarker)).toBe(false);
      expect(existsSync(newestRemovalMarker)).toBe(false);
      expect(auditCountAfterRemovalRetry).toBe(auditCountAfterPartialRemoval);
      expect(retryAfterPartialRemovalState).toContain(`drill_last_run_id ${newestRemovalRunId}`);
      expect(retryAfterPartialRemovalState).toContain("drill_last_result success");
      expect(retryAfterPartialRemovalState).toContain("drill_last_attempt_at 4");

      const tieLowerRunId = "11111111111111111111111111111111";
      const tieHigherRunId = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
      const tieLowerMarker = join(outboxDirectory, `pending-audit-${tieLowerRunId}.json`);
      const tieHigherMarker = join(outboxDirectory, `pending-audit-${tieHigherRunId}.json`);
      for (const [file, runId, status] of [
        [tieLowerMarker, tieLowerRunId, "failed"],
        [tieHigherMarker, tieHigherRunId, "succeeded"],
      ] as const) {
        writeFileSync(
          file,
          `${JSON.stringify({
            version: 1,
            instance: "recovery-audit-test",
            run_id: runId,
            started_at_ms: 5_000,
            start_attempted: true,
            start_confirmed: true,
            backup_id_hash: status === "succeeded" ? "d".repeat(64) : null,
            stage: "cleanup",
            desired_terminal_status: status,
            cleanup_result: "success",
            terminal_duration_ms: 42,
          })}\n`,
          { encoding: "utf8", mode: 0o600 },
        );
      }
      const partialTieRemoval = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        REMOVE_MARKER_FAIL_FILE: tieLowerMarker,
        REMOVE_MARKER_FAILURE_FLAG: tieMarkerRemovalFailureFlag,
        TMPDIR: directory,
      });

      expect(partialTieRemoval.status).not.toBe(0);
      expect(existsSync(tieLowerMarker)).toBe(true);
      expect(existsSync(tieHigherMarker)).toBe(true);

      const retryAfterTieRemoval = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
      });
      const retryAfterTieRemovalState = readFileSync(stateFile, "utf8");

      expect(retryAfterTieRemoval.status, retryAfterTieRemoval.stderr).toBe(0);
      expect(existsSync(tieLowerMarker)).toBe(false);
      expect(existsSync(tieHigherMarker)).toBe(false);
      expect(retryAfterTieRemovalState).toContain(`drill_last_run_id ${tieHigherRunId}`);
      expect(retryAfterTieRemovalState).toContain("drill_last_result success");
      expect(retryAfterTieRemovalState).toContain("drill_last_attempt_at 5");

      writeFileSync(
        marker,
        `${JSON.stringify({
          version: 1,
          instance: "recovery-audit-test",
          run_id: runId,
          started_at_ms: 1_000,
          start_attempted: true,
          start_confirmed: true,
          backup_id_hash: null,
          stage: "cleanup",
          desired_terminal_status: "failed",
          cleanup_result: "success",
          terminal_duration_ms: 42,
        })}\n`,
        { encoding: "utf8", mode: 0o600 },
      );
      writeFileSync(stateFile, "drill_audit_last_result success\ndrill_last_result success\n", "utf8");
      const acknowledgedAudit = readFileSync(auditFile, "utf8");
      const markerResourceFailure = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESOURCE_FAILURE: "true",
        TMPDIR: directory,
      });
      const markerFailureState = readFileSync(stateFile, "utf8");
      const markerFailureAudit = readFileSync(auditFile, "utf8");
      const markerRetainedAfterResourceFailure = existsSync(marker);

      rmSync(marker);
      writeFileSync(stateFile, "drill_audit_last_result success\ndrill_last_result success\n", "utf8");
      const noMarkerResourceFailure = runRecovery({
        ...process.env,
        AUDIT_ACK_DIRECTORY: auditAckDirectory,
        AUDIT_FILE: auditFile,
        BACKUP_HEALTH_FAILURE_FLAG: backupHealthFailureFlag,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESOURCE_FAILURE: "true",
        TMPDIR: directory,
      });
      const noMarkerFailureState = readFileSync(stateFile, "utf8");

      expect(markerResourceFailure.status).not.toBe(0);
      expect(markerRetainedAfterResourceFailure).toBe(true);
      expect(markerFailureAudit).toBe(acknowledgedAudit);
      expect(markerFailureState).toContain("drill_audit_last_result failed");
      expect(markerFailureState).toContain("drill_last_result failed");
      expect(noMarkerResourceFailure.status).not.toBe(0);
      expect(noMarkerFailureState).toContain("drill_audit_last_result success");
      expect(noMarkerFailureState).toContain("drill_last_result failed");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 240_000);

  it("recovery usuwa wyłącznie zweryfikowany osierocony wolumen probe", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-probe-recovery-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const volumeState = join(directory, "volume.state");
    const dockerStub = join(binDirectory, "docker");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");
    const probeId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const probeVolume = `predikta-restore-drill-probe-${probeId}`;
    const currentUid = process.getuid?.() ?? 1000;
    const currentGid = process.getgid?.() ?? 1000;
    const uid = currentUid || 65534;
    const gid = currentGid || 65534;

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      copyFileSync(runRestoreDrillScript, script);
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=probe-recovery-test",
          "DATA_ROOT=./data",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          `RESTORE_DRILL_WORKER_UID=${uid}`,
          `RESTORE_DRILL_WORKER_GID=${gid}`,
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        dockerStub,
        `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "$1" = volume ] && [ "$2" = ls ]; then [ -f "$VOLUME_STATE" ] && cut -d '|' -f1 "$VOLUME_STATE"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = inspect ]; then [ -f "$VOLUME_STATE" ] || exit 1; IFS='|' read -r volume_name instance run project probe < "$VOLUME_STATE"; printf '%s|%s|%s|%s|%s\\n' "$volume_name" "$instance" "$run" "$project" "$probe"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = rm ]; then rm -f "$VOLUME_STATE"; exit 0; fi
if [ "$1" = ps ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(volumeState, `${probeVolume}|probe-recovery-test|||${probeId}\n`, "utf8");

      const result = runTrustedRestoreFixtureScript(script, "--recover-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
        VOLUME_STATE: volumeState,
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(dockerLog, "utf8")).toContain(`volume rm -f ${probeVolume}`);
      expect(existsSync(volumeState)).toBe(false);

      writeFileSync(volumeState, `${probeVolume}|probe-recovery-test|||bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\n`, "utf8");
      const verifiedLog = readFileSync(dockerLog, "utf8");
      const mismatchResult = runTrustedRestoreFixtureScript(script, "--recover-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        TMPDIR: directory,
        VOLUME_STATE: volumeState,
      });
      expect(mismatchResult).toBeDefined();
      if (!mismatchResult) return;

      expect(mismatchResult.status).not.toBe(0);
      expect(mismatchResult.stderr).toContain("Odmowa odzyskania niezweryfikowanego wolumenu");
      expect(readFileSync(dockerLog, "utf8").slice(verifiedLog.length)).not.toContain("volume rm -f");
      expect(existsSync(volumeState)).toBe(true);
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

    expect(wrapper).toContain("resolve_restore_drill_static_inputs");
    expect(wrapper).toContain("resolve_restore_drill_startup_inputs");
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
    const composeGuard = readFileSync(restoreDrillComposeGuard, "utf8");

    expect(wrapper).toContain("assert_resolved_compose_config");
    expect(wrapper).toContain("config --format json");
    expect(wrapper).toContain("restore-drill-compose-guard.mjs");
    expect(wrapper).toContain("config --format json 2>/dev/null");
    expect(composeGuard).toContain("JSON.parse");
    expect(composeGuard).toContain('"restore-drill-db", "restore-drill-fetcher", "restore-drill-runner"');
    expect(composeGuard).toContain("restore-drill-payload");
    expect(composeGuard).toContain("restore-drill-scratch");
    expect(composeGuard).toContain("restore-drill-fetch");
    expect(composeGuard).toContain("RESTORE_DRILL_EXPECTED_RUN_ID");
    expect(composeGuard).toContain("RESTORE_DRILL_EXPECTED_PROJECT");
    expect(composeGuard).toContain("db_command");
    expect(composeGuard).toContain("cron.database_name=predikta_restore_drill");
    expect(composeGuard).toContain("cron.launch_active_jobs=off");
    expect(composeGuard).toContain("app.settings.jwt_secret");
    expect(composeGuard).toContain("app.settings.jwt_exp");
    expect(composeGuard).toContain("maxDecompressedBytes");
    expect(composeGuard).toContain("maxArchiveFiles");
    expect(composeGuard).toContain("maxBackupAgeSeconds");
    expect(composeGuard).toContain("workerUid");
    expect(composeGuard).toContain("workerGid");
    expect(composeGuard).toContain("postgresOptions");
    expect(composeGuard).toContain("payloadOptions");
    expect(composeGuard).toContain("runner_tmpfs");
    expect(composeGuard).toContain("db_limits");
    expect(composeGuard).toContain("fetcher_limits");
    expect(composeGuard).toContain("runner_limits");
    expect(readFileSync(restoreDrillComposeOverrideFile, "utf8")).toContain(
      "/tmp:rw,size=16m,mode=0700,uid=${RESTORE_DRILL_WORKER_UID:-1000},gid=${RESTORE_DRILL_WORKER_GID:-1000}",
    );
    expect(wrapper).toContain("assert_scratch_db_container");
    expect(wrapper).toContain("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db");
    expect(wrapper).toContain("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --prepare-db");
    expect(wrapper).toContain("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash");
    expect(wrapper).not.toContain("restore-drill-runner --check-db");
    expect(wrapper).not.toContain("restore-drill-runner --backup-id-hash");
    expect(wrapper.indexOf("assert_resolved_compose_config")).toBeLessThan(
      wrapper.indexOf("up -d --wait --wait-timeout 120 restore-drill-db"),
    );
    expect(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db"),
    ).toBeLessThan(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher"));
    expect(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --prepare-db"),
    ).toBeLessThan(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher"));
    expect(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db"),
    ).toBeLessThan(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --prepare-db"),
    );
    const prepareStage = wrapper.slice(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --check-db"),
      wrapper.indexOf("run --rm --no-deps restore-drill-fetcher"),
    );
    expect(prepareStage).toContain('[ "$prepare_output" = "stage=prepare result=success" ]');
    expect(wrapper).toContain("is_safe_prepare_failure_output()");
    expect(prepareStage).toContain('if is_safe_prepare_failure_output "$prepare_output"; then');
    expect(prepareStage).toContain("printf '%s\\n' \"$prepare_output\"");
    expect(prepareStage).toContain("write_audit_outbox");
    expect(wrapper.indexOf("run --rm --no-deps restore-drill-fetcher")).toBeLessThan(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash"),
    );
    expect(
      wrapper.indexOf("restore-drill-runner bash /app/deploy/scripts/restore-drill-runner.sh --backup-id-hash"),
    ).toBeLessThan(wrapper.lastIndexOf("exec -T restore-drill-runner"));
  });

  it("akceptuje render Compose bez sekretów i nie ujawnia odrzuconej wartości w diagnostyce guard Compose", () => {
    const runId = "0123456789abcdef0123456789abcdef";
    const instance = "compose-guard-test";
    const project = `${instance}_restore_drill_${runId}`;
    const injectedValue = "injected-compose-guard-value";
    const expectedEnvironment = {
      RESTORE_DRILL_DEPLOY_DIR: join(process.cwd(), "deploy"),
      RESTORE_DRILL_EXPECTED_RUN_ID: runId,
      RESTORE_DRILL_EXPECTED_INSTANCE: instance,
      RESTORE_DRILL_EXPECTED_PROJECT: project,
      RESTORE_DRILL_EXPECTED_WORK_DIR: "/var/tmp/compose-guard-work",
      RESTORE_DRILL_EXPECTED_API_IMAGE: `sha256:${"b".repeat(64)}`,
      RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE: `sha256:${"c".repeat(64)}`,
      RESTORE_DRILL_EXPECTED_POSTGRES_PORT: "5432",
      RESTORE_DRILL_EXPECTED_JWT_EXPIRY: "3600",
      RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES: "10737418240",
      RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES: "21474836480",
      RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES: "4096",
      RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS: "604800",
      RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES: "2147483648",
      RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES: "8589934592",
      RESTORE_DRILL_EXPECTED_WORKER_UID: "1000",
      RESTORE_DRILL_EXPECTED_WORKER_GID: "1000",
    };
    const composeEnvironment: NodeJS.ProcessEnv = {
      ...process.env,
      RESTORE_DRILL_POSTGRES_IMAGE_ID: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE,
      RESTORE_DRILL_API_IMAGE_ID: expectedEnvironment.RESTORE_DRILL_EXPECTED_API_IMAGE,
      RESTORE_DRILL_RUN_ID: runId,
      RESTORE_DRILL_INSTANCE_PROJECT: instance,
      RESTORE_DRILL_WORK_DIR: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORK_DIR,
      RESTORE_DRILL_WORKER_UID: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORKER_UID,
      RESTORE_DRILL_WORKER_GID: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORKER_GID,
      POSTGRES_PORT: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_PORT,
      JWT_EXPIRY: expectedEnvironment.RESTORE_DRILL_EXPECTED_JWT_EXPIRY,
      RESTORE_DRILL_MAX_ARCHIVE_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES,
      RESTORE_DRILL_MAX_DECOMPRESSED_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES,
      RESTORE_DRILL_MAX_ARCHIVE_FILES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES,
      RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS,
      RESTORE_DRILL_PAYLOAD_TMPFS_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES,
      RESTORE_DRILL_POSTGRES_TMPFS_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES,
    };
    for (const variable of [
      "RESTORE_DRILL_SCRATCH_PASSWORD",
      "RESTORE_DRILL_SCRATCH_JWT_SECRET",
      "RESTORE_DRILL_SCRATCH_JWT_SHA256",
      "BACKUP_ENCRYPTION_KEY",
      "BACKUP_SIGNING_KEY",
      "S3_BACKUP_ENDPOINT",
      "S3_BACKUP_BUCKET",
      "S3_BACKUP_REGION",
      "S3_BACKUP_ACCESS_KEY",
      "S3_BACKUP_SECRET_KEY",
    ]) {
      delete composeEnvironment[variable];
    }
    const rendered = spawnSync(
      "docker",
      ["compose", "--project-name", project, "-f", restoreDrillComposeOverrideFile, "config", "--format", "json"],
      { encoding: "utf8", env: composeEnvironment },
    );

    expect(rendered.status).toBe(0);

    const guard = join(process.cwd(), "deploy/scripts/lib/restore-drill-compose-guard.mjs");
    const accepted = spawnSync("node", [guard], {
      encoding: "utf8",
      env: { ...process.env, ...expectedEnvironment },
      input: rendered.stdout,
    });
    expect(accepted.status, accepted.stderr).toBe(0);
    expect(accepted.stderr).toBe("");

    const rejectedConfig = JSON.parse(rendered.stdout);
    rejectedConfig.services["restore-drill-db"].environment.JWT_SECRET = injectedValue;
    const rejected = spawnSync("node", [guard], {
      encoding: "utf8",
      env: { ...process.env, ...expectedEnvironment },
      input: JSON.stringify(rejectedConfig),
    });
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toBe("restore_drill_compose_guard=db_environment\n");
    expect(rejected.stderr).not.toContain(injectedValue);
  });

  it("root-owned: odrzuca niezaufany bundle restore drillu i niedozwolone pola dokładnego Compose", () => {
    expect(existsSync(restoreDrillBundleManifest)).toBe(true);
    expect(existsSync(restoreDrillBundleVerifier)).toBe(true);

    const manifest = JSON.parse(readFileSync(restoreDrillBundleManifest, "utf8"));
    expect(manifest.version).toBe(1);
    expect(manifest.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "deploy/compose.restore-drill.yaml" }),
        expect.objectContaining({ path: "deploy/scripts/restore-drill-fetcher.sh" }),
        expect.objectContaining({ path: "deploy/scripts/restore-drill-runner.sh" }),
      ]),
    );

    const bundle = spawnSync("node", [restoreDrillBundleVerifier], {
      encoding: "utf8",
      env: { ...process.env, RESTORE_DRILL_BUNDLE_ROOT: process.cwd() },
    });
    expect(bundle.status, bundle.stderr).toBe(0);

    const runId = "0123456789abcdef0123456789abcdef";
    const instance = "compose-guard-exact";
    const project = `${instance}_restore_drill_${runId}`;
    const expectedEnvironment = {
      RESTORE_DRILL_DEPLOY_DIR: join(process.cwd(), "deploy"),
      RESTORE_DRILL_EXPECTED_RUN_ID: runId,
      RESTORE_DRILL_EXPECTED_INSTANCE: instance,
      RESTORE_DRILL_EXPECTED_PROJECT: project,
      RESTORE_DRILL_EXPECTED_WORK_DIR: "/var/tmp/compose-guard-work",
      RESTORE_DRILL_EXPECTED_API_IMAGE: `sha256:${"b".repeat(64)}`,
      RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE: `sha256:${"c".repeat(64)}`,
      RESTORE_DRILL_EXPECTED_POSTGRES_PORT: "5432",
      RESTORE_DRILL_EXPECTED_JWT_EXPIRY: "3600",
      RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES: "10737418240",
      RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES: "21474836480",
      RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES: "4096",
      RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS: "604800",
      RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES: "2147483648",
      RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES: "8589934592",
      RESTORE_DRILL_EXPECTED_WORKER_UID: "1000",
      RESTORE_DRILL_EXPECTED_WORKER_GID: "1000",
    };
    const rendered = spawnSync(
      "docker",
      ["compose", "--project-name", project, "-f", restoreDrillComposeOverrideFile, "config", "--format", "json"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          RESTORE_DRILL_POSTGRES_IMAGE_ID: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE,
          RESTORE_DRILL_API_IMAGE_ID: expectedEnvironment.RESTORE_DRILL_EXPECTED_API_IMAGE,
          RESTORE_DRILL_RUN_ID: runId,
          RESTORE_DRILL_INSTANCE_PROJECT: instance,
          RESTORE_DRILL_WORK_DIR: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORK_DIR,
          RESTORE_DRILL_WORKER_UID: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORKER_UID,
          RESTORE_DRILL_WORKER_GID: expectedEnvironment.RESTORE_DRILL_EXPECTED_WORKER_GID,
          POSTGRES_PORT: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_PORT,
          JWT_EXPIRY: expectedEnvironment.RESTORE_DRILL_EXPECTED_JWT_EXPIRY,
          RESTORE_DRILL_MAX_ARCHIVE_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES,
          RESTORE_DRILL_MAX_DECOMPRESSED_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES,
          RESTORE_DRILL_MAX_ARCHIVE_FILES: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES,
          RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS: expectedEnvironment.RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS,
          RESTORE_DRILL_PAYLOAD_TMPFS_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES,
          RESTORE_DRILL_POSTGRES_TMPFS_BYTES: expectedEnvironment.RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES,
        },
      },
    );
    expect(rendered.status).toBe(0);

    type MutableComposeService = Record<string, unknown>;
    type MutableComposeConfig = { services: Record<string, MutableComposeService> };
    for (const mutate of [
      (config: MutableComposeConfig) => {
        config.services["restore-drill-db"].privileged = true;
      },
      (config: MutableComposeConfig) => {
        config.services["restore-drill-fetcher"].cap_add = ["SYS_ADMIN"];
      },
      (config: MutableComposeConfig) => {
        config.services["restore-drill-runner"].ports = ["5432:5432"];
      },
      (config: MutableComposeConfig) => {
        config.services["restore-drill-runner"].devices = ["/dev/fuse"];
      },
      (config: MutableComposeConfig) => {
        config.services["restore-drill-runner"].pid = "host";
      },
      (config: MutableComposeConfig) => {
        const volumes = config.services["restore-drill-runner"].volumes;
        if (!Array.isArray(volumes)) throw new Error("runner volumes missing");
        volumes.push({
          type: "bind",
          source: "/var/run/docker.sock",
          target: "/var/run/docker.sock",
          read_only: true,
        });
      },
      (config: MutableComposeConfig) => {
        config.services["restore-drill-runner"].unexpected = true;
      },
    ]) {
      const unsafe = JSON.parse(rendered.stdout);
      mutate(unsafe);
      const rejected = spawnSync("node", [restoreDrillComposeGuard], {
        encoding: "utf8",
        env: { ...process.env, ...expectedEnvironment },
        input: JSON.stringify(unsafe),
      });
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toMatch(/^restore_drill_compose_guard=[a-z_]+\n$/);
    }
  });

  it("root-owned: odrzuca symlink, hardlink, nieufnego właściciela, zapis grupy i zły hash bundle restore drillu", () => {
    const directory = mkdtempSync(join(process.cwd(), ".predikta-restore-drill-bundle-"));
    const root = join(directory, "root");
    const payload = join(root, "deploy", "payload");
    const manifestPath = join(root, "deploy", "scripts", "lib", "restore-drill-bundle.manifest.json");
    const content = "trusted bundle payload\n";
    const hash = createHash("sha256").update(content).digest("hex");
    const run = (bundleRoot = root) =>
      spawnSync("node", [restoreDrillBundleVerifier], {
        encoding: "utf8",
        env: { ...process.env, RESTORE_DRILL_BUNDLE_ROOT: bundleRoot },
      });
    const writeManifest = (sha256 = hash, maxBytes = 1024) =>
      writeFileSync(
        manifestPath,
        JSON.stringify({ version: 1, files: [{ path: "deploy/payload", sha256, max_bytes: maxBytes }] }),
        { encoding: "utf8", mode: 0o644 },
      );
    const reset = () => {
      rmSync(root, { force: true, recursive: true });
      mkdirSync(join(root, "deploy", "scripts", "lib"), { recursive: true, mode: 0o755 });
      writeFileSync(payload, content, { encoding: "utf8", mode: 0o644 });
      writeManifest();
    };

    try {
      reset();
      expect(run().status).toBe(0);

      chmodSync(directory, 0o775);
      expect(run().status).toBe(1);
      chmodSync(directory, 0o700);

      rmSync(payload);
      symlinkSync("/dev/null", payload);
      expect(run().status).toBe(1);

      reset();
      linkSync(payload, `${payload}.hardlink`);
      expect(run().status).toBe(1);

      reset();
      chmodSync(payload, 0o664);
      expect(run().status).toBe(1);

      reset();
      chownSync(payload, 65_534, 65_534);
      expect(run().status).toBe(1);

      reset();
      writeManifest(hash, 1);
      expect(run().status).toBe(1);

      reset();
      writeManifest("0".repeat(64));
      expect(run().status).toBe(1);

      const linkedRoot = join(directory, "linked-root");
      symlinkSync(root, linkedRoot);
      expect(run(linkedRoot).status).toBe(1);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("uruchamia fixture restore drillu w zaufanym bundle", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-trusted-restore-fixture-"));
    const source = join(directory, "project");
    const dataDirectory = join(source, "deploy", "data");
    const workRoot = join(directory, "work-root");
    const dockerMock = join(directory, "mocks", "docker");
    const testUid = process.getuid?.() === 0 ? 65_534 : (process.getuid?.() ?? 1_000);
    const testGid = process.getgid?.() === 0 ? 65_534 : (process.getgid?.() ?? 1_000);

    try {
      mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
      mkdirSync(workRoot, { mode: 0o700 });
      mkdirSync(dirname(dockerMock), { recursive: true });
      if (process.getuid?.() === 0) {
        chownSync(directory, testUid, testGid);
        chownSync(dataDirectory, testUid, testGid);
        chownSync(workRoot, testUid, testGid);
      }
      writeFileSync(
        join(source, "deploy", ".env"),
        [
          "COMPOSE_PROJECT_NAME=trusted-fixture-test",
          "DATA_ROOT=./data",
          `RESTORE_DRILL_WORK_ROOT=${workRoot}`,
          `RESTORE_DRILL_WORKER_UID=${testUid}`,
          `RESTORE_DRILL_WORKER_GID=${testGid}`,
          "RESTORE_DRILL_TIMEOUT_SECONDS=60",
        ].join("\n"),
        { encoding: "utf8", mode: 0o644 },
      );
      writeFileSync(
        dockerMock,
        "#!/bin/sh\nid -u > /case/trusted-fixture-effective-uid\nprintf '%s' \"$TEST_UID\" > /case/trusted-fixture-expected-uid\nawk '/^CapEff:/ { print $2 }' /proc/self/status > /case/trusted-fixture-cap-eff\ncase \"$1\" in ps|volume|network) exit 0 ;; *) exit 99 ;; esac\n",
        { encoding: "utf8", mode: 0o755 },
      );

      const result = runTrustedRestoreFixture({
        sourceDirectory: source,
        caseDirectory: directory,
        systemMocks: { "/usr/bin/docker": dockerMock },
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status).toBe(0);
      expect(result.stdout).not.toContain("trust-root-canary");
      expect(result.inspect.Config.User).not.toBe("0");
      expect(readFileSync(join(directory, "trusted-fixture-effective-uid"), "utf8").trim()).toBe(`${testUid}`);
      expect(readFileSync(join(directory, "trusted-fixture-expected-uid"), "utf8").trim()).toBe(`${testUid}`);
      expect(readFileSync(join(directory, "trusted-fixture-cap-eff"), "utf8").trim()).toBe("0000000000000000");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 90_000);

  it("odrzuca patchowany trust root w zaufanym bundle fixture", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-trusted-restore-root-"));
    const source = join(directory, "project");
    const dockerMock = join(directory, "mocks", "docker");

    try {
      mkdirSync(join(source, "deploy", "data"), { recursive: true, mode: 0o700 });
      mkdirSync(join(source, "deploy", "scripts", "lib"), { recursive: true });
      mkdirSync(join(directory, "work-root"), { mode: 0o700 });
      mkdirSync(dirname(dockerMock), { recursive: true });
      copyFileSync(backupHealthLibrary, join(source, "deploy", "scripts", "lib", "backup-health.sh"));
      writeFileSync(
        join(source, "deploy", ".env"),
        "COMPOSE_PROJECT_NAME=trusted-root-test\nDATA_ROOT=./data\nRESTORE_DRILL_WORK_ROOT=../../work-root\nRESTORE_DRILL_WORKER_UID=1000\nRESTORE_DRILL_WORKER_GID=1000\nRESTORE_DRILL_TIMEOUT_SECONDS=60\n",
        { encoding: "utf8", mode: 0o644 },
      );
      writeFileSync(
        join(source, "deploy", "scripts", "lib", "backup-health.sh"),
        `${readFileSync(backupHealthLibrary, "utf8")}\nprintf 'trust-root-canary\\n' >&2\n`,
        { encoding: "utf8", mode: 0o755 },
      );
      writeFileSync(dockerMock, "#!/bin/sh\nexit 97\n", { encoding: "utf8", mode: 0o755 });

      const result = runTrustedRestoreFixture({
        sourceDirectory: source,
        caseDirectory: directory,
        systemMocks: { "/usr/bin/docker": dockerMock },
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status).not.toBe(0);
      expect(result.stderr).toBe("restore_drill_trust_root_invalid\n");
      expect(`${result.stdout}${result.stderr}`).not.toContain("trust-root-canary");
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 90_000);

  it("nie zawiera legacy root-bypass harnessu trust-root", () => {
    const testSource = readFileSync(join(process.cwd(), "src/test/backupOpsScripts.test.ts"), "utf8");

    expect(testSource).not.toContain('"--user",\n            "root"');
    expect(testSource).not.toContain(["TRUST_ROOT_CASE", "${caseName}"].join("="));
    expect(testSource).not.toContain(["PREDIKTA_RESTORE_DRILL_LAUNCH_STAGE", "1"].join("="));
  });

  it("nie przekazuje sekretów ani credentials scratch do statycznego renderowania Compose", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");
    const staticEnvironment = wrapper.slice(
      wrapper.indexOf("prepare_static_compose_env()"),
      wrapper.indexOf("export_static_compose_guard_inputs()"),
    );

    for (const variable of [
      "RESTORE_DRILL_SCRATCH_PASSWORD",
      "RESTORE_DRILL_SCRATCH_JWT_SECRET",
      "RESTORE_DRILL_SCRATCH_JWT_SHA256",
      "BACKUP_ENCRYPTION_KEY",
      "BACKUP_SIGNING_KEY",
      "S3_BACKUP_ENDPOINT",
      "S3_BACKUP_BUCKET",
      "S3_BACKUP_ACCESS_KEY",
      "S3_BACKUP_SECRET_KEY",
    ]) {
      expect(staticEnvironment).not.toContain(`${variable}=`);
    }
  });

  it("montuje katalog roboczy wyłącznie do fetchera oraz sprawdza miejsce na dysku", () => {
    const scratchCompose = readFileSync(restoreDrillComposeOverrideFile, "utf8");
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(scratchCompose).toContain(
      "/tmp:rw,size=16m,mode=0700,uid=${RESTORE_DRILL_WORKER_UID:-1000},gid=${RESTORE_DRILL_WORKER_GID:-1000}",
    );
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

  it("root-owned: wymaga potwierdzenia scratch i nie uruchamia Compose bez niego", () => {
    expect(existsSync(runRestoreDrillScript)).toBe(true);

    if (!existsSync(runRestoreDrillScript)) return;
    const result = spawnSync("bash", [runRestoreDrillScript], { encoding: "utf8" });
    const source = readFileSync(runRestoreDrillScript, "utf8");

    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("usage: run-restore-drill.sh --confirm-scratch|--recover-scratch\n");
    expect(source).toContain("compose.restore-drill.yaml");
    expect(source).toContain("up -d --wait --wait-timeout 120 restore-drill-db");
    expect(source).toContain("run --rm --no-deps restore-drill-fetcher");
    expect(source).toContain("exec -T restore-drill-runner");
    expect(source).toContain('docker compose --project-name "$RUN_PROJECT"');
    expect(source).toContain("trap finish_restore_drill EXIT");
  });

  it("sprawdza obsługę noswap rzeczywistym torem lokalnego wolumenu tmpfs przed utworzeniem zasobów scratch", () => {
    const wrapper = readFileSync(runRestoreDrillScript, "utf8");

    expect(wrapper).toContain("docker volume create --driver local");
    expect(wrapper).toContain("--opt type=tmpfs --opt device=tmpfs");
    expect(wrapper).toContain("--opt o=size=16m,mode=0700,noswap");
    expect(wrapper).toContain('ARCHIVE_CRYPTO_PROBE_VOLUME="predikta-restore-drill-probe-${ARCHIVE_CRYPTO_PROBE_ID}"');
    expect(wrapper).toContain("ARCHIVE_CRYPTO_PROBE_CLEANUP_REQUIRED=true");
    expect(wrapper).toContain("--mount type=volume,src=$ARCHIVE_CRYPTO_PROBE_VOLUME,dst=/tmp");
    expect(wrapper).toContain(
      'collect_cleanup_resource_ids volume_names volume ls -q --filter "name=$ARCHIVE_CRYPTO_PROBE_VOLUME"',
    );
    expect(wrapper).toContain("docker volume inspect --format");
    expect(wrapper).toContain("docker volume rm -f");
    expect(wrapper).not.toContain("--tmpfs /tmp:rw,noexec,nosuid,noswap,size=16m");
    expect(wrapper).toContain("nie obsługuje lokalnego wolumenu tmpfs z noswap");
    expect(wrapper.indexOf('assert_admincore_archive_crypto_cli "$RESTORE_DRILL_API_IMAGE_ID"')).toBeLessThan(
      wrapper.indexOf("up -d --wait --wait-timeout 120 restore-drill-db"),
    );
  });

  it("odrzuca stary obraz API bez CLI odszyfrowywania przed utworzeniem zasobów scratch", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-preflight-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const volumeState = join(directory, "volume.state");
    const dockerStub = join(binDirectory, "docker");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      writeFileSync(
        script,
        readFileSync(runRestoreDrillScript, "utf8")
          .replace(
            "prepare_static_compose_env\nexport_static_compose_guard_inputs\nassert_resolved_compose_config\nclear_static_compose_guard_inputs",
            ":",
          )
          .replace("START_REPORT_ATTEMPTED=true", "START_REPORT_ATTEMPTED=false")
          .replace("report_restore_drill started pending\nSTART_REPORT_SENT=true", ":\nSTART_REPORT_SENT=false"),
        { encoding: "utf8", mode: 0o755 },
      );
      createRestoreDrillBundleFixture(join(directory, "project"));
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
if [ "$1" = volume ] && [ "$2" = create ]; then for argument in "$@"; do volume_name="$argument"; done; probe_id="\${volume_name#predikta-restore-drill-probe-}"; printf '%s|%s|preflight-test\\n' "$volume_name" "$probe_id" > "$VOLUME_STATE"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = ls ]; then [ -f "$VOLUME_STATE" ] && cut -d '|' -f1 "$VOLUME_STATE"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = inspect ]; then [ -f "$VOLUME_STATE" ] || exit 1; IFS='|' read -r volume_name probe_id instance < "$VOLUME_STATE"; printf '%s|%s|%s\\n' "$volume_name" "$probe_id" "$instance"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = rm ]; then for argument in "$@"; do volume_name="$argument"; done; [ -f "$VOLUME_STATE" ] && [ "$(cut -d '|' -f1 "$VOLUME_STATE")" = "$volume_name" ] || exit 1; rm -f "$VOLUME_STATE"; exit 0; fi
if [ "$1" = run ] && printf '%s' "$*" | grep -q 'test -r /app/backup-archive-crypto.js'; then exit 1; fi
if [ "$1" = run ]; then exit 0; fi
if [ "$1" = ps ] || [ "$1" = volume ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        COMPOSE_PROJECT_NAME: "preflight-test",
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
        VOLUME_STATE: volumeState,
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("backup-archive-crypto.js");
      expect(readFileSync(dockerLog, "utf8")).toContain("image inspect");
      expect(readFileSync(dockerLog, "utf8")).toContain("run");
      expect(readFileSync(dockerLog, "utf8")).toContain("volume create --driver local");
      expect(readFileSync(dockerLog, "utf8")).toContain(
        "--opt type=tmpfs --opt device=tmpfs --opt o=size=16m,mode=0700,noswap",
      );
      expect(readFileSync(dockerLog, "utf8")).toContain("--mount type=volume,src=predikta-restore-drill-probe-");
      expect(readFileSync(dockerLog, "utf8")).toContain("volume rm -f predikta-restore-drill-probe-");
      expect(readFileSync(dockerLog, "utf8")).not.toMatch(/^compose /m);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 60_000);

  it("usuwa po błędnym create tylko zweryfikowany wolumen probe", (context) => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-restore-drill-probe-create-timeout-"));
    const deployDirectory = join(directory, "project", "deploy");
    const scriptsDirectory = join(deployDirectory, "scripts");
    const libraryDirectory = join(scriptsDirectory, "lib");
    const binDirectory = join(directory, "bin");
    const dockerLog = join(directory, "docker.log");
    const volumeState = join(directory, "volume.state");
    const dockerStub = join(binDirectory, "docker");
    const script = join(scriptsDirectory, "run-restore-drill.sh");
    const workRoot = join(directory, "work-root");

    try {
      mkdirSync(libraryDirectory, { recursive: true });
      mkdirSync(binDirectory);
      mkdirSync(workRoot, { mode: 0o755 });
      mkdirSync(join(deployDirectory, "data"), { recursive: true, mode: 0o700 });
      writeFileSync(
        script,
        readFileSync(runRestoreDrillScript, "utf8")
          .replace(
            "prepare_static_compose_env\nexport_static_compose_guard_inputs\nassert_resolved_compose_config\nclear_static_compose_guard_inputs",
            ":",
          )
          .replace("assert_no_instance_orphans\nRESTORE_DRILL_ENABLED", ":\nRESTORE_DRILL_ENABLED")
          .replace("START_REPORT_ATTEMPTED=true", "START_REPORT_ATTEMPTED=false")
          .replace("report_restore_drill started pending\nSTART_REPORT_SENT=true", ":\nSTART_REPORT_SENT=false"),
        { encoding: "utf8", mode: 0o755 },
      );
      createRestoreDrillBundleFixture(join(directory, "project"));
      copyFileSync(backupHealthLibrary, join(libraryDirectory, "backup-health.sh"));
      writeFileSync(
        join(deployDirectory, ".env"),
        [
          "COMPOSE_PROJECT_NAME=probe-create-timeout-test",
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
if [ "$1" = volume ] && [ "$2" = create ]; then for argument in "$@"; do volume_name="$argument"; done; probe_id="\${volume_name#predikta-restore-drill-probe-}"; if [ "\${VOLUME_DELAYED:-false}" = true ]; then ( sleep 0.2; printf '%s|%s|%s\\n' "$volume_name" "$probe_id" "\${VOLUME_INSTANCE:-probe-create-timeout-test}" > "$VOLUME_STATE" ) </dev/null >/dev/null 2>&1 & else printf '%s|%s|%s\\n' "$volume_name" "$probe_id" "\${VOLUME_INSTANCE:-probe-create-timeout-test}" > "$VOLUME_STATE"; fi; exit 124; fi
if [ "$1" = volume ] && [ "$2" = ls ]; then [ -f "$VOLUME_STATE" ] && cut -d '|' -f1 "$VOLUME_STATE"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = inspect ]; then [ -f "$VOLUME_STATE" ] || exit 1; IFS='|' read -r volume_name probe_id instance < "$VOLUME_STATE"; printf '%s|%s|%s\\n' "$volume_name" "$probe_id" "$instance"; exit 0; fi
if [ "$1" = volume ] && [ "$2" = rm ]; then for argument in "$@"; do volume_name="$argument"; done; [ -f "$VOLUME_STATE" ] && [ "$(cut -d '|' -f1 "$VOLUME_STATE")" = "$volume_name" ] || exit 1; rm -f "$VOLUME_STATE"; exit 0; fi
if [ "$1" = ps ] || [ "$1" = network ]; then exit 0; fi
exit 99
`,
        { encoding: "utf8", mode: 0o755 },
      );

      const result = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
        VOLUME_STATE: volumeState,
      });
      if (!result) {
        context.skip("brak zatwierdzonego lokalnego obrazu dla harnessu trust root");
        return;
      }

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("nie obsługuje lokalnego wolumenu tmpfs z noswap");
      expect(readFileSync(dockerLog, "utf8")).toContain("volume ls -q --filter name=predikta-restore-drill-probe-");
      expect(readFileSync(dockerLog, "utf8")).toContain("volume inspect --format");
      expect(readFileSync(dockerLog, "utf8")).toContain("volume rm -f predikta-restore-drill-probe-");
      expect(existsSync(volumeState)).toBe(false);

      const validLog = readFileSync(dockerLog, "utf8");
      const mismatchedResult = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
        VOLUME_INSTANCE: "other-instance",
        VOLUME_STATE: volumeState,
      });
      expect(mismatchedResult).toBeDefined();
      if (!mismatchedResult) return;

      expect(mismatchedResult.status).not.toBe(0);
      expect(mismatchedResult.stderr).toContain("Odmowa usunięcia niezweryfikowanego");
      expect(readFileSync(dockerLog, "utf8").slice(validLog.length)).not.toContain("volume rm -f");
      expect(existsSync(volumeState)).toBe(true);

      rmSync(volumeState);
      const delayedLog = readFileSync(dockerLog, "utf8");
      const delayedResult = runTrustedRestoreFixtureScript(script, "--confirm-scratch", {
        ...process.env,
        DOCKER_LOG: dockerLog,
        PATH: `${binDirectory}:${process.env.PATH}`,
        RESTORE_DRILL_ENABLED: "true",
        RESTORE_DRILL_ONCE: "true",
        RESTORE_DRILL_REPORT_TOKEN: "test-report-token",
        TMPDIR: directory,
        VOLUME_DELAYED: "true",
        VOLUME_STATE: volumeState,
      });
      expect(delayedResult).toBeDefined();
      if (!delayedResult) return;
      spawnSync("sleep", ["1"]);

      expect(delayedResult.status).not.toBe(0);
      expect(readFileSync(dockerLog, "utf8").slice(delayedLog.length)).toContain("volume rm -f");
      expect(existsSync(volumeState)).toBe(false);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }, 120_000);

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
        // Initialization also spawns short-lived shells and date processes before the TERM trap is ready.
        const result = spawnSync("ps", ["-o", "pid=,comm=", "--ppid", String(schedulerPid)], { encoding: "utf8" });
        const pid = Number(result.stdout.match(/^\s*(\d+)\s+sleep\s*$/m)?.[1]);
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
    const technicalVerifier = readFileSync(restoreDrillTechnicalAclVerifierScript, "utf8");
    const runner = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(verifier).toContain("CREATE TEMP TABLE restore_drill_expectations");
    expect(verifier).toMatch(
      /^BEGIN;\n\nSET LOCAL search_path = pg_catalog;\n\nCREATE TEMP TABLE restore_drill_expectations/,
    );
    expect(verifier).toContain("$$;\n\n\\ir restore-drill-technical-acl-verify.sql\n\nROLLBACK;\n\nBEGIN;");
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
    expect(technicalVerifier).toContain("has_table_privilege('supabase_auth_admin', 'auth.users', required_privilege)");
    expect(technicalVerifier).toContain("ARRAY['buckets', 'objects']");
    expect(technicalVerifier).toContain(
      "has_table_privilege('supabase_storage_admin', format('storage.%I', counted_table), required_privilege)",
    );
    expect(verifier).toContain(
      "'pg_graphql', 'pg_net', 'pg_stat_statements', 'pgcrypto', 'pgjwt', 'plpgsql', 'supabase_vault', 'uuid-ossp'",
    );
    expect(verifier).toContain("predikta.restore_drill_jwt_sha256");
    expect(verifier).toContain(
      "current_setting('predikta.restore_drill_run_id', true) IS DISTINCT FROM expected.run_id",
    );
    expect(verifier).toContain("current_database() <> 'predikta_restore_drill'");
    expect(verifier).toContain("current_setting('cron.database_name', true) IS DISTINCT FROM 'predikta_restore_drill'");
    expect(verifier).toContain("current_setting('cron.launch_active_jobs', true) IS DISTINCT FROM 'off'");
    expect(verifier).toContain("current_setting('predikta.restore_drill_jwt_sha256', true) IS NULL");
    expect(verifier).toContain(
      "coalesce(encode(extensions.digest(current_setting('app.settings.jwt_secret', true), 'sha256'), 'hex'), '') IS DISTINCT FROM current_setting('predikta.restore_drill_jwt_sha256', true)",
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
    expect(verifier).toContain(
      "'user_draw_journal_manage', 'user_draw_journal', 'Users can CRUD own journal entries', '*', 'owner'",
    );
    expect(verifier).toContain("restore_drill_critical_policy_public_or_anon");
    expect(verifier).toContain("restore_drill_critical_policy_contract_mismatch");
    expect(verifier).toContain("restore_drill_critical_policy_predicate_mismatch policy_id=%");
    expect(verifier).toContain("normalized_using text");
    expect(verifier).toContain("normalized_with_check text");
    expect(verifier).toContain("raw_using text");
    expect(verifier).toContain("raw_with_check text");
    expect(verifier).toContain("effective_check text");
    expect(verifier).toContain("effective_raw_check text");
    expect(verifier).toContain("using_matches boolean");
    expect(verifier).toContain("effective_check_matches boolean");
    expect(verifier).toContain("'user_id=auth.uid()'");
    expect(verifier).toContain("'(user_id=auth.uid())'");
    expect(verifier).toContain("'(user_id=auth.uid())oris_admin(auth.uid())'");
    expect(verifier).toContain("'((user_id=auth.uid())oris_admin(auth.uid()))'");
    for (const ownerOrAdminPublicLiteral of [
      "'(user_id=auth.uid())orpublic.is_admin(auth.uid())'",
      "'((user_id=auth.uid())orpublic.is_admin(auth.uid()))'",
      "'((auth.uid()=user_id)orpublic.is_admin(auth.uid()))'",
    ]) {
      expect(verifier.split(ownerOrAdminPublicLiteral)).toHaveLength(3);
    }
    const qualifiedSuperAdminLiteral = "'public.has_role(auth.uid(), ''super_admin''::public.app_role)'";
    expect(verifier.split(qualifiedSuperAdminLiteral)).toHaveLength(3);
    const predicateMatcher = verifier.slice(
      verifier.indexOf("using_matches :="),
      verifier.indexOf("IF expected_policy.policy_command = 'r'", verifier.indexOf("using_matches :=")),
    );
    const canonicalSuperAdminPredicate = "'public.has_role(auth.uid(), ''super_admin''::public.app_role)'";
    const canonicalNotificationPreferencePredicate = "'(key = (''notif_prefs_''::text || (auth.uid())::text))'";
    expect(predicateMatcher).toContain(
      `expected_policy.predicate_kind = 'super_admin' AND raw_using = ${canonicalSuperAdminPredicate}`,
    );
    expect(predicateMatcher).toContain(
      `expected_policy.predicate_kind = 'own_notification_preference' AND raw_using = ${canonicalNotificationPreferencePredicate}`,
    );
    expect(predicateMatcher).toContain(
      `expected_policy.predicate_kind = 'super_admin' AND effective_raw_check = ${canonicalSuperAdminPredicate}`,
    );
    expect(predicateMatcher).toContain(
      `expected_policy.predicate_kind = 'own_notification_preference' AND effective_raw_check = ${canonicalNotificationPreferencePredicate}`,
    );
    expect(predicateMatcher.split(canonicalSuperAdminPredicate)).toHaveLength(3);
    expect(predicateMatcher.split(canonicalNotificationPreferencePredicate)).toHaveLength(3);
    expect(predicateMatcher).not.toContain("'true'");
    for (const rejectedLiteral of [
      "'NOTIF_PREFS_'",
      "'notif_ prefs_'",
      "'notif_prefs_ '",
      "'SUPER_ADMIN'::app_role",
      "'super_ admin'",
      "'public.has_role(auth.uid(),''admin''::public.app_role)'",
      "'public.has_role(auth.uid(),''super_admin''::public.app_role)::boolean'",
    ]) {
      expect(predicateMatcher).not.toContain(rejectedLiteral);
    }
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
    expect(runner).toContain("restore-drill-verify-diagnostic-parser.mjs");
    expect(runner).toContain("--no-psqlrc");
    expect(runner).toContain("stage=verify result=success");
    expect(runner).toContain("stage=verify result=failed code=verification_failed detail=%s");
  });

  it("dopuszcza komplet znanych polityk i nadal odrzuca nieznane", () => {
    const verifier = readFileSync(restoreDrillVerifierScript, "utf8");
    const expectedPolicies = verifier.slice(
      verifier.indexOf("FOR expected_policy IN"),
      verifier.indexOf("LOOP", verifier.indexOf("FOR expected_policy IN")),
    );
    const completenessAllowlist = verifier.slice(
      verifier.indexOf("SELECT 1 FROM (VALUES", verifier.indexOf("IF EXISTS (", verifier.indexOf("END LOOP;"))),
      verifier.indexOf(
        ") AS contract(table_name, policy_name, policy_command)",
        verifier.indexOf("IF EXISTS (", verifier.indexOf("END LOOP;")),
      ),
    );
    const expectedPolicyEntries = [
      ...expectedPolicies.matchAll(/\('([^']+)', '([^']+)', '([^']+)', '([^']+)', '([^']+)'\)/g),
    ];
    const completenessEntries = [...completenessAllowlist.matchAll(/\('([^']+)', '([^']+)', '([^']+)'\)/g)];

    expect(expectedPolicyEntries).toHaveLength(27);
    expect(completenessEntries).toHaveLength(27);
    expect(expectedPolicies).toContain(
      "'setting_history_read', 'setting_history', 'Admins can read settings history', 'r', 'admin'",
    );
    expect(completenessAllowlist).toContain("'setting_history', 'Admins can read settings history', 'r'");
    for (const entry of [
      "'app_settings_read_own_notification_preferences', 'app_settings', 'Users can read own notif prefs', 'r', 'own_notification_preference'",
      "'app_settings_insert_own_notification_preferences', 'app_settings', 'Users can insert own notif prefs', 'a', 'own_notification_preference'",
      "'app_settings_update_own_notification_preferences', 'app_settings', 'Users can update own notif prefs', 'w', 'own_notification_preference'",
    ]) {
      expect(expectedPolicies).toContain(entry);
    }
    for (const entry of [
      "'app_settings', 'Users can read own notif prefs', 'r'",
      "'app_settings', 'Users can insert own notif prefs', 'a'",
      "'app_settings', 'Users can update own notif prefs', 'w'",
    ]) {
      expect(completenessAllowlist).toContain(entry);
    }
    const predicateMatcher = verifier.slice(
      verifier.indexOf("using_matches :="),
      verifier.indexOf("IF expected_policy.policy_command = 'r'", verifier.indexOf("using_matches :=")),
    );
    const ownNotificationPreferencePredicate = "'(key = (''notif_prefs_''::text || (auth.uid())::text))'";
    expect(predicateMatcher.split(ownNotificationPreferencePredicate)).toHaveLength(3);
    for (const rejectedPredicate of [
      "'true'",
      "'(key=(auth.uid())::text)'",
      "'(key=(''notif_prefs_''::text||''9e2f9c8a-2c8e-4b04-9d9a-000000000002''::text))'",
    ]) {
      expect(predicateMatcher).not.toContain(rejectedPredicate);
    }
    expect(completenessAllowlist).not.toContain("Unknown setting history policy");
    expect(verifier).toContain("AND NOT EXISTS (");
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
cat "\${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"`,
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
cat "\${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"`,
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
cat "\${BACKUP_HEALTH_FILE}.legacy-restore-diagnostic"`,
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

  it("przygotowuje nowy target, a następnie przywraca dump bez clean przez pg_restore", () => {
    const source = readFileSync(restoreDrillRunnerScript, "utf8");

    expect(source).toContain("pg_restore");
    expect(source).not.toContain("--clean");
    expect(source).not.toContain("--if-exists");
    expect(source).toContain("--exit-on-error");
    expect(source).toContain("--no-owner");
    expect(source).not.toContain("DROP DATABASE");
    expect(source).toContain("CREATE DATABASE predikta_restore_drill OWNER supabase_admin TEMPLATE template0;");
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
    expect(worker).toContain("tmpfs:");
    expect(worker).toContain(
      "/tmp:rw,size=16m,mode=0700,uid=${RESTORE_DRILL_WORKER_UID:-1000},gid=${RESTORE_DRILL_WORKER_GID:-1000}",
    );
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
    expect(initService).toContain("cap_add:\n      - CHOWN\n    security_opt:");
    expect(initService).toContain(
      "source /app/deploy/scripts/lib/backup-health.sh && backup_health_prepare /app/ops-logs 1000:1000",
    );
    expect(initService).toContain("backup_health_prepare /app/ops-logs 1000:1000");
    expect(initService).toContain("./scripts/lib/backup-health.sh:/app/deploy/scripts/lib/backup-health.sh:ro");
    expect(initService).not.toContain("/app/backup-health.sh");
    expect(initService).not.toContain("./scripts:/app");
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

  it("zwraca błąd i zachowuje stan, gdy nie można podmienić pliku health", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");
    try {
      writeFileSync(stateFile, "drill_last_result failed\n", { mode: 0o600 });
      const result = runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
mv() { return 1; }
if backup_health_set ${JSON.stringify(stateFile)} drill_last_result success; then echo success; else echo failed; fi`);
      expect(result.trim()).toBe("failed");
      expect(readFileSync(stateFile, "utf8")).toBe("drill_last_result failed\n");
      expect(readdirSync(directory).filter((file) => file.includes(".tmp."))).toEqual([]);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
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

  it.runIf(
    process.getuid?.() === 0 && spawnSync("bash", ["-ceu", "command -v setpriv"], { encoding: "utf8" }).status === 0,
  )("root-owned: przekazuje stan utworzony przez roota workerowi bez osłabiania trybu pliku", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const stateFile = join(directory, "backup-health.state");
    const lockFile = `${stateFile}.lock`;

    try {
      writeFileSync(stateFile, "drill_last_result success\n", { encoding: "utf8", mode: 0o600 });
      writeFileSync(lockFile, "", { encoding: "utf8", mode: 0o600 });
      chownSync(stateFile, 0, 0);
      chownSync(lockFile, 0, 0);

      runBackupHealthScript(`source ${JSON.stringify(backupHealthLibrary)}
backup_health_prepare ${JSON.stringify(directory)} 1000:1000`);

      const workerState = execFileSync(
        "setpriv",
        [
          "--reuid=1000",
          "--regid=1000",
          "--clear-groups",
          "bash",
          "-ceu",
          `source ${JSON.stringify(backupHealthLibrary)}
backup_health_set ${JSON.stringify(stateFile)} local_last_result success
cat -- ${JSON.stringify(stateFile)}`,
        ],
        { encoding: "utf8" },
      );

      expect(workerState).toBe("drill_last_result success\nlocal_last_result success\n");
      expect(statSync(stateFile).uid).toBe(1000);
      expect(statSync(lockFile).uid).toBe(1000);
      expect(statSync(stateFile).mode & 0o777).toBe(0o600);
      expect(statSync(lockFile).mode & 0o777).toBe(0o600);
    } finally {
      // Przywróć własność katalogu przed sprzątaniem bez CAP_DAC_OVERRIDE.
      chownSync(directory, 0, 0);
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca symlink pliku stanu podczas przygotowania własności", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const target = join(directory, "outside-state");
    const stateFile = join(directory, "backup-health.state");
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;

    try {
      writeFileSync(target, "outside\n", { encoding: "utf8", mode: 0o600 });
      symlinkSync(target, stateFile);

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(backupHealthLibrary)}
backup_health_prepare ${JSON.stringify(directory)} ${uid}:${gid}`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).not.toBe(0);
      expect(readFileSync(target, "utf8")).toBe("outside\n");
      expect(lstatSync(stateFile).isSymbolicLink()).toBe(true);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("odrzuca symlink pliku stanu podczas odczytu", () => {
    const directory = mkdtempSync(join(tmpdir(), "predikta-backup-health-"));
    const target = join(directory, "outside-state");
    const stateFile = join(directory, "backup-health.state");

    try {
      writeFileSync(target, "local_last_result success\n", { encoding: "utf8", mode: 0o600 });
      symlinkSync(target, stateFile);

      const result = spawnSync(
        "bash",
        [
          "-ceu",
          `source ${JSON.stringify(backupHealthLibrary)}
if backup_health_get ${JSON.stringify(stateFile)} local_last_result >/dev/null; then printf accepted; else printf rejected; fi`,
        ],
        { encoding: "utf8" },
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toBe("rejected");
      expect(readFileSync(target, "utf8")).toBe("local_last_result success\n");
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

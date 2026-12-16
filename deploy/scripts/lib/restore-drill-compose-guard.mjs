const guardCodes = new Set([
  "malformed_config",
  "expected_input",
  "top_level_fields",
  "service_set",
  "project_name",
  "db_fields",
  "db_image",
  "db_labels",
  "db_healthcheck",
  "db_environment",
  "db_command",
  "db_hardening",
  "db_network",
  "db_mounts",
  "db_limits",
  "network_fields",
  "network_config",
  "postgres_volume",
  "payload_volume",
  "fetcher_fields",
  "fetcher_hardening",
  "fetcher_image",
  "fetcher_identity",
  "fetcher_labels",
  "fetcher_environment",
  "fetcher_limits",
  "fetcher_network",
  "fetcher_mounts",
  "runner_fields",
  "runner_hardening",
  "runner_image",
  "runner_identity",
  "runner_labels",
  "runner_runtime",
  "runner_tmpfs",
  "runner_environment",
  "runner_limits",
  "runner_network",
  "runner_mounts",
]);

class GuardFailure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function guard(condition, code) {
  if (!condition) throw new GuardFailure(code);
}

function exact(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function sameSet(actual, expected) {
  return exact([...actual].sort(), [...expected].sort());
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value, expected) {
  return isObject(value) && sameSet(Object.keys(value), expected);
}

function readExpected() {
  const fields = {
    runId: "RESTORE_DRILL_EXPECTED_RUN_ID",
    instance: "RESTORE_DRILL_EXPECTED_INSTANCE",
    project: "RESTORE_DRILL_EXPECTED_PROJECT",
    workDir: "RESTORE_DRILL_EXPECTED_WORK_DIR",
    apiImage: "RESTORE_DRILL_EXPECTED_API_IMAGE",
    postgresImage: "RESTORE_DRILL_EXPECTED_POSTGRES_IMAGE",
    postgresPort: "RESTORE_DRILL_EXPECTED_POSTGRES_PORT",
    jwtExpiry: "RESTORE_DRILL_EXPECTED_JWT_EXPIRY",
    maxArchiveBytes: "RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_BYTES",
    maxDecompressedBytes: "RESTORE_DRILL_EXPECTED_MAX_DECOMPRESSED_BYTES",
    maxArchiveFiles: "RESTORE_DRILL_EXPECTED_MAX_ARCHIVE_FILES",
    maxBackupAgeSeconds: "RESTORE_DRILL_EXPECTED_MAX_BACKUP_AGE_SECONDS",
    payloadTmpfsBytes: "RESTORE_DRILL_EXPECTED_PAYLOAD_TMPFS_BYTES",
    postgresTmpfsBytes: "RESTORE_DRILL_EXPECTED_POSTGRES_TMPFS_BYTES",
    workerUid: "RESTORE_DRILL_EXPECTED_WORKER_UID",
    workerGid: "RESTORE_DRILL_EXPECTED_WORKER_GID",
    deployDir: "RESTORE_DRILL_DEPLOY_DIR",
  };
  const expected = Object.fromEntries(Object.entries(fields).map(([field, environment]) => [field, process.env[environment]]));
  guard(Object.values(expected).every((value) => typeof value === "string" && value.length > 0), "expected_input");
  return expected;
}

function labels(value) {
  return isObject(value?.labels) ? value.labels : {};
}

function hasRunLabels(value, expected) {
  return exactKeys(labels(value), ["com.predikta.restore-drill.instance", "com.predikta.restore-drill.run"]) && labels(value)["com.predikta.restore-drill.run"] === expected.runId && labels(value)["com.predikta.restore-drill.instance"] === expected.instance;
}

function hasNetwork(service, name) {
  return isObject(service?.networks) && exactKeys(service.networks, [name]) && (service.networks[name] === null || exactKeys(service.networks[name], []));
}

function isReadonlyBind(entry, source, target) {
  return exactKeys(entry, ["bind", "read_only", "source", "target", "type"]) && exactKeys(entry.bind, []) && entry.type === "bind" && entry.source === source && entry.target === target && entry.read_only === true;
}

function isWritableBind(entry, source, target) {
  return exactKeys(entry, ["bind", "source", "target", "type"]) && exactKeys(entry.bind, []) && entry.type === "bind" && entry.source === source && entry.target === target;
}

function isVolume(entry, source, target, readOnly) {
  if (readOnly) {
    return exactKeys(entry, ["read_only", "source", "target", "type", "volume"]) && exactKeys(entry.volume, []) && entry.type === "volume" && entry.source === source && entry.target === target && entry.read_only === true;
  }
  return exactKeys(entry, ["source", "target", "type", "volume"]) && exactKeys(entry.volume, []) && entry.type === "volume" && entry.source === source && entry.target === target;
}

function exactMounts(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && expected.every((matcher) => actual.some(matcher));
}

function hardened(service) {
  return service?.read_only === true && exact(service.cap_drop, ["ALL"]) && exact(service.security_opt, ["no-new-privileges:true"]);
}

function noEscalation(service) {
  return !["privileged", "cap_add", "devices", "device_cgroup_rules", "ports", "pid", "ipc", "uts", "userns", "cgroup", "network_mode"].some((key) => Object.hasOwn(service, key));
}

function validate(config) {
  guard(isObject(config) && exactKeys(config, ["name", "networks", "services", "volumes"]), "top_level_fields");
  const expected = readExpected();
  const { services, volumes, networks } = config;
  guard(exactKeys(services, ["restore-drill-db", "restore-drill-fetcher", "restore-drill-runner"]), "service_set");
  guard(config.name === expected.project, "project_name");
  guard(exactKeys(volumes, ["restore-drill-payload", "restore-drill-postgres"]), "malformed_config");
  guard(exactKeys(networks, ["restore-drill-fetch", "restore-drill-scratch"]), "malformed_config");

  const db = services["restore-drill-db"];
  const fetcher = services["restore-drill-fetcher"];
  const runner = services["restore-drill-runner"];
  guard(isObject(db) && isObject(fetcher) && isObject(runner), "malformed_config");
  const scratchDbHealthcheckTest = [
    "CMD-SHELL",
    `psql -X --no-psqlrc -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -tAc "SELECT CASE WHEN (SELECT count(*) FROM pg_roles WHERE rolname IN ('supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin')) = 3 AND EXISTS (SELECT 1 FROM pg_database WHERE datname = '_supabase') AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = '_realtime') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin' AND rolsuper) THEN 1 ELSE 0 END" 2>/dev/null | grep -qx 1`,
  ];

  guard(exactKeys(db, ["command", "cpus", "entrypoint", "environment", "healthcheck", "image", "init", "labels", "mem_limit", "networks", "pids_limit", "restart", "volumes"]), "db_fields");
  guard(db.image === expected.postgresImage && db.entrypoint === null && db.init === true && db.restart === "no", "db_image");
  guard(hasRunLabels(db, expected), "db_labels");
  guard(exactKeys(db.healthcheck, ["interval", "retries", "start_period", "test", "timeout"]) && exact(db.healthcheck?.test, scratchDbHealthcheckTest) && db.healthcheck?.interval === "5s" && db.healthcheck?.timeout === "5s" && db.healthcheck?.retries === 12 && db.healthcheck?.start_period === "30s", "db_healthcheck");
  guard(exactKeys(db.environment, ["JWT_EXP", "JWT_SECRET", "PGDATABASE", "PGPASSWORD", "PGPORT", "POSTGRES_DB", "POSTGRES_HOST", "POSTGRES_PASSWORD", "POSTGRES_PORT", "POSTGRES_USER"]) && db.environment.POSTGRES_PORT === expected.postgresPort && String(db.environment.JWT_EXP) === expected.jwtExpiry && db.environment.POSTGRES_PASSWORD === "" && db.environment.JWT_SECRET === "", "db_environment");
  guard(exact(db.command, ["postgres", "-c", "config_file=/etc/postgresql/postgresql.conf", "-c", "log_min_messages=warning", "-c", "ssl=off", "-c", `predikta.restore_drill_run_id=${expected.runId}`, "-c", "predikta.restore_drill_jwt_sha256=", "-c", `predikta.restore_drill_jwt_exp=${expected.jwtExpiry}`, "-c", "cron.database_name=predikta_restore_drill", "-c", "cron.launch_active_jobs=off", "-c", "app.settings.jwt_secret=", "-c", `app.settings.jwt_exp=${expected.jwtExpiry}`]), "db_command");
  guard(noEscalation(db), "db_hardening");
  guard(hasNetwork(db, "restore-drill-scratch"), "db_network");
  guard(exactMounts(db.volumes, [
    (entry) => isVolume(entry, "restore-drill-postgres", "/var/lib/postgresql/data", false),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/realtime.sql`, "/docker-entrypoint-initdb.d/migrations/99-realtime.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/webhooks.sql`, "/docker-entrypoint-initdb.d/init-scripts/98-webhooks.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/roles.sql`, "/docker-entrypoint-initdb.d/init-scripts/99-roles.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/jwt.sql`, "/docker-entrypoint-initdb.d/init-scripts/99-jwt.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/_supabase.sql`, "/docker-entrypoint-initdb.d/migrations/97-_supabase.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/supabase/db/logs.sql`, "/docker-entrypoint-initdb.d/migrations/99-logs.sql"),
  ]), "db_mounts");
  guard(db.pids_limit === 256 && Number(db.mem_limit) === 5368709120 && db.cpus === 2, "db_limits");

  const scratchNetwork = networks["restore-drill-scratch"];
  guard(exactKeys(scratchNetwork, ["driver", "internal", "ipam", "labels", "name"]) && exactKeys(scratchNetwork.ipam, []) && scratchNetwork.name === `restore-drill-scratch-${expected.runId}` && scratchNetwork.driver === "bridge" && scratchNetwork.internal === true && hasRunLabels(scratchNetwork, expected), "network_fields");
  const fetchNetwork = networks["restore-drill-fetch"];
  guard(exactKeys(fetchNetwork, ["driver", "ipam", "labels", "name"]) && exactKeys(fetchNetwork.ipam, []) && fetchNetwork.name === `restore-drill-fetch-${expected.runId}` && fetchNetwork.driver === "bridge" && hasRunLabels(fetchNetwork, expected), "network_fields");

  const postgresOptions = String(volumes["restore-drill-postgres"]?.driver_opts?.o ?? "").split(",");
  guard(exactKeys(volumes["restore-drill-postgres"], ["driver", "driver_opts", "labels", "name"]) && exactKeys(volumes["restore-drill-postgres"].driver_opts, ["device", "o", "type"]) && volumes["restore-drill-postgres"].name === `restore-drill-postgres-${expected.runId}` && hasRunLabels(volumes["restore-drill-postgres"], expected) && volumes["restore-drill-postgres"]?.driver === "local" && volumes["restore-drill-postgres"]?.driver_opts?.type === "tmpfs" && volumes["restore-drill-postgres"]?.driver_opts?.device === "tmpfs" && sameSet(postgresOptions, [`size=${expected.postgresTmpfsBytes}`, "mode=0700", "noswap"]), "postgres_volume");
  const payloadOptions = String(volumes["restore-drill-payload"]?.driver_opts?.o ?? "").split(",");
  guard(exactKeys(volumes["restore-drill-payload"], ["driver", "driver_opts", "labels", "name"]) && exactKeys(volumes["restore-drill-payload"].driver_opts, ["device", "o", "type"]) && volumes["restore-drill-payload"].name === `restore-drill-payload-${expected.runId}` && hasRunLabels(volumes["restore-drill-payload"], expected) && volumes["restore-drill-payload"].driver === "local" && volumes["restore-drill-payload"].driver_opts.type === "tmpfs" && volumes["restore-drill-payload"].driver_opts.device === "tmpfs" && sameSet(payloadOptions, [`size=${expected.payloadTmpfsBytes}`, "mode=0700", `uid=${expected.workerUid}`, `gid=${expected.workerGid}`, "noswap"]), "payload_volume");

  guard(exactKeys(fetcher, ["cap_drop", "command", "cpus", "entrypoint", "environment", "image", "labels", "mem_limit", "networks", "pids_limit", "read_only", "restart", "security_opt", "user", "volumes"]), "fetcher_fields");
  guard(hardened(fetcher) && fetcher.entrypoint === null && fetcher.restart === "no" && noEscalation(fetcher), "fetcher_hardening");
  guard(fetcher.image === expected.apiImage, "fetcher_image");
  guard(fetcher.user === `${expected.workerUid}:${expected.workerGid}`, "fetcher_identity");
  guard(hasRunLabels(fetcher, expected), "fetcher_labels");
  guard(exactKeys(fetcher.environment, ["BACKUP_ENCRYPTION_KEY", "BACKUP_SIGNING_KEY", "RESTORE_DRILL_MAX_ARCHIVE_BYTES", "RESTORE_DRILL_MAX_ARCHIVE_FILES", "RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS", "RESTORE_DRILL_MAX_DECOMPRESSED_BYTES", "RESTORE_DRILL_RUN_ID", "RESTORE_DRILL_WORK_DIR", "S3_BACKUP_ACCESS_KEY", "S3_BACKUP_BUCKET", "S3_BACKUP_ENDPOINT", "S3_BACKUP_REGION", "S3_BACKUP_SECRET_KEY"]) && fetcher.environment.RESTORE_DRILL_RUN_ID === expected.runId && String(fetcher.environment.RESTORE_DRILL_MAX_ARCHIVE_BYTES) === expected.maxArchiveBytes && String(fetcher.environment.RESTORE_DRILL_MAX_DECOMPRESSED_BYTES) === expected.maxDecompressedBytes && String(fetcher.environment.RESTORE_DRILL_MAX_ARCHIVE_FILES) === expected.maxArchiveFiles && String(fetcher.environment.RESTORE_DRILL_MAX_BACKUP_AGE_SECONDS) === expected.maxBackupAgeSeconds && fetcher.environment.RESTORE_DRILL_WORK_DIR === "/work", "fetcher_environment");
  guard(exact(fetcher.command, ["bash", "/app/deploy/scripts/restore-drill-fetcher.sh"]) && fetcher.pids_limit === 128 && Number(fetcher.mem_limit) === 805306368 && fetcher.cpus === 1, "fetcher_limits");
  guard(hasNetwork(fetcher, "restore-drill-fetch"), "fetcher_network");
  guard(exactMounts(fetcher.volumes, [
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/restore-drill-fetcher.sh`, "/app/deploy/scripts/restore-drill-fetcher.sh"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-guards.sh`, "/app/deploy/scripts/lib/restore-drill-guards.sh"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/s3-backup-sync.mjs`, "/app/deploy/scripts/s3-backup-sync.mjs"),
    (entry) => isWritableBind(entry, expected.workDir, "/work"),
    (entry) => isVolume(entry, "restore-drill-payload", "/payload", false),
  ]), "fetcher_mounts");

  guard(exactKeys(runner, ["cap_drop", "command", "cpus", "depends_on", "entrypoint", "environment", "healthcheck", "image", "labels", "mem_limit", "networks", "pids_limit", "read_only", "restart", "security_opt", "tmpfs", "user", "volumes"]), "runner_fields");
  guard(hardened(runner) && runner.entrypoint === null && runner.restart === "no" && noEscalation(runner), "runner_hardening");
  guard(runner.image === expected.apiImage, "runner_image");
  guard(runner.user === `${expected.workerUid}:${expected.workerGid}`, "runner_identity");
  guard(hasRunLabels(runner, expected), "runner_labels");
  guard(exact(runner.command, ["sleep", "infinity"]) && exactKeys(runner.healthcheck, ["disable"]) && runner.healthcheck?.disable === true && exactKeys(runner.depends_on, ["restore-drill-db"]) && exactKeys(runner.depends_on["restore-drill-db"], ["condition", "required"]) && runner.depends_on["restore-drill-db"].condition === "service_healthy" && runner.depends_on["restore-drill-db"].required === true, "runner_runtime");
  guard(exact(runner.tmpfs, [`/tmp:rw,size=16m,mode=0700,uid=${expected.workerUid},gid=${expected.workerGid}`]), "runner_tmpfs");
  guard(exactKeys(runner.environment, ["POSTGRES_HOST", "POSTGRES_PASSWORD", "POSTGRES_PORT", "RESTORE_DRILL_RUN_ID"]) && runner.environment.RESTORE_DRILL_RUN_ID === expected.runId && runner.environment.POSTGRES_HOST === "restore-drill-db" && String(runner.environment.POSTGRES_PORT) === expected.postgresPort && runner.environment.POSTGRES_PASSWORD === "", "runner_environment");
  guard(runner.pids_limit === 128 && Number(runner.mem_limit) === 805306368 && runner.cpus === 1, "runner_limits");
  guard(hasNetwork(runner, "restore-drill-scratch"), "runner_network");
  guard(exactMounts(runner.volumes, [
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/restore-drill-runner.sh`, "/app/deploy/scripts/restore-drill-runner.sh"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/pg-restore-diagnostic-parser.mjs`, "/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-verify-diagnostic-parser.mjs`, "/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs`, "/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-toc-filter.mjs`, "/app/deploy/scripts/lib/restore-drill-toc-filter.mjs"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-bootstrap.sql`, "/app/deploy/scripts/lib/restore-drill-bootstrap.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-technical-acl.sql`, "/app/deploy/scripts/lib/restore-drill-technical-acl.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-technical-acl-verify.sql`, "/app/deploy/scripts/lib/restore-drill-technical-acl-verify.sql"),
    (entry) => isReadonlyBind(entry, `${expected.deployDir}/scripts/lib/restore-drill-verify.sql`, "/app/deploy/scripts/lib/restore-drill-verify.sql"),
    (entry) => isVolume(entry, "restore-drill-payload", "/payload", true),
  ]), "runner_mounts");
}

let input = "";
for await (const chunk of process.stdin) input += chunk;
try {
  validate(JSON.parse(input));
} catch (error) {
  const code = error instanceof GuardFailure && guardCodes.has(error.code) ? error.code : "malformed_config";
  process.stderr.write(`restore_drill_compose_guard=${code}\n`);
  process.exitCode = 1;
}

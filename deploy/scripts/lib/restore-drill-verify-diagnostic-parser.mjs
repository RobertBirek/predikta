#!/usr/bin/env node
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const MAX_INPUT_BYTES = 262_144;
const MAX_LINE_BYTES = 8_192;
const MAX_VERIFIER_BYTES = 1_048_576;
const MAX_PSQL_LINE = 100_000;
const MAIN_VERIFIER_BASENAME = "restore-drill-verify.sql";
const TECHNICAL_ACL_VERIFIER_BASENAME = "restore-drill-technical-acl-verify.sql";
const TOKEN_PATTERN = /^restore_drill_[a-z0-9_]{1,96}$/;
const CRITICAL_POLICY_PREDICATE_MISMATCH = "restore_drill_critical_policy_predicate_mismatch";
const CRITICAL_POLICY_CONTRACT_MISMATCH = "restore_drill_critical_policy_contract_mismatch";
const CRITICAL_POLICY_IDS = new Set([
  "user_roles_read",
  "permissions_read",
  "permissions_manage",
  "role_permissions_read",
  "role_permissions_manage",
  "app_settings_read",
  "app_settings_manage",
  "auth_providers_read",
  "auth_providers_manage",
  "smtp_settings_read",
  "smtp_settings_manage",
  "webhooks_read",
  "webhooks_manage",
  "setting_history_read",
  "audit_logs_admin_read",
  "audit_logs_owner_read",
  "profiles_read",
  "profiles_update",
  "profiles_insert",
  "notifications_read",
  "notifications_update",
  "notifications_insert",
  "user_draw_journal_manage",
]);
const CRITICAL_POLICY_TABLES = new Set([
  "user_roles",
  "permissions",
  "role_permissions",
  "app_settings",
  "auth_providers",
  "smtp_settings",
  "webhooks",
  "setting_history",
  "audit_logs",
  "profiles",
  "notifications",
  "user_draw_journal",
  "unknown",
]);
const CRITICAL_POLICY_CONTRACT_KINDS = new Set(["extra", "missing", "attribute"]);
const ERROR_PREFIX = "(?:psql:[^\\r\\n]+:([1-9][0-9]*): )?ERROR:[ \\t]+";
const STATIC_ERROR_PATTERN = new RegExp(`^${ERROR_PREFIX}(?:([A-Z0-9]{5}):[ \\t]+)?(restore_drill_[a-z0-9_]{1,96})$`);
const POLICY_ERROR_PATTERN = new RegExp(
  `^${ERROR_PREFIX}(?:([A-Z0-9]{5}):[ \\t]+)?(${CRITICAL_POLICY_PREDICATE_MISMATCH}) policy_id=([a-z0-9_]{1,96})$`,
);
const POLICY_CONTRACT_ERROR_PATTERN = new RegExp(
  `^${ERROR_PREFIX}(?:([A-Z0-9]{5}):[ \\t]+)?(${CRITICAL_POLICY_CONTRACT_MISMATCH}) table=([a-z_]+) kind=([a-z_]+)$`,
);
const SQLSTATE_ERROR_PATTERN = new RegExp(`^${ERROR_PREFIX}([A-Z0-9]{5}):[ \\t]+[^\\r\\n]+$`);

function mapSqlstate(sqlstate) {
  if (sqlstate === "42883") return "verify_internal_undefined_function";
  if (sqlstate === "42P01") return "verify_internal_undefined_table";
  if (sqlstate === "42703") return "verify_internal_undefined_column";
  if (["42804", "42846", "22P02"].includes(sqlstate)) return "verify_internal_datatype";
  if (/^23[A-Z0-9]{3}$/.test(sqlstate)) return "verify_internal_constraint";
  if (sqlstate === "42501") return "verify_internal_permission";
  if (sqlstate === "42601") return "verify_internal_syntax";
  if (sqlstate === "P0001") return "verify_internal_plpgsql";
  return "verify_internal_unknown";
}

function parseLine(line, allowlist) {
  const policyMatch = line.match(POLICY_ERROR_PATTERN);
  if (policyMatch && allowlist.has(policyMatch[3]) && CRITICAL_POLICY_IDS.has(policyMatch[4])) {
    return { staticDetail: policyMatch[3], policyId: policyMatch[4], line: policyMatch[1] ?? "unknown" };
  }

  const policyContractMatch = line.match(POLICY_CONTRACT_ERROR_PATTERN);
  if (
    policyContractMatch &&
    allowlist.has(policyContractMatch[3]) &&
    CRITICAL_POLICY_TABLES.has(policyContractMatch[4]) &&
    CRITICAL_POLICY_CONTRACT_KINDS.has(policyContractMatch[5])
  ) {
    return {
      staticDetail: policyContractMatch[3],
      policyTable: policyContractMatch[4],
      policyKind: policyContractMatch[5],
      line: policyContractMatch[1] ?? "unknown",
    };
  }

  const staticMatch = line.match(STATIC_ERROR_PATTERN);
  if (
    staticMatch &&
    ![CRITICAL_POLICY_PREDICATE_MISMATCH, CRITICAL_POLICY_CONTRACT_MISMATCH].includes(staticMatch[3]) &&
    allowlist.has(staticMatch[3])
  ) {
    return { staticDetail: staticMatch[3], line: staticMatch[1] ?? "unknown" };
  }

  const sqlstateMatch = line.match(SQLSTATE_ERROR_PATTERN);
  return sqlstateMatch ? { mappedDetail: mapSqlstate(sqlstateMatch[2]), line: sqlstateMatch[1] ?? "unknown" } : {};
}

function isSafeLine(line) {
  return line === "unknown" || (/^[1-9][0-9]*$/.test(line) && Number(line) <= MAX_PSQL_LINE);
}

function loadTokens(path) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_VERIFIER_BYTES) throw new Error("invalid verifier");

  const source = readFileSync(path, "utf8");
  const tokens = [...source.matchAll(/\bRAISE\s+EXCEPTION\s+'(restore_drill_[a-z0-9_]{1,96})(?: [^']*)?'/g)].map(
    (match) => match[1],
  );
  if (tokens.length === 0 || tokens.some((token) => !TOKEN_PATTERN.test(token))) throw new Error("invalid allowlist");

  return tokens;
}

function loadAllowlist(path) {
  const verifierRealpath = realpathSync(path);
  if (path !== verifierRealpath || basename(verifierRealpath) !== MAIN_VERIFIER_BASENAME) {
    throw new Error("invalid verifier");
  }

  const technicalAclVerifier = resolve(dirname(verifierRealpath), TECHNICAL_ACL_VERIFIER_BASENAME);
  const allowlist = new Set([...loadTokens(verifierRealpath), ...loadTokens(technicalAclVerifier)]);
  if (allowlist.size === 0) throw new Error("empty allowlist");
  return allowlist;
}

async function parseStderr(allowlist) {
  let inputBytes = 0;
  let line = "";
  let lineBytes = 0;
  let lineTooLong = false;
  let overflow = false;
  let mappedResult = null;
  let staticResult = null;

  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (inputBytes + buffer.length > MAX_INPUT_BYTES) {
      overflow = true;
      continue;
    }
    inputBytes += buffer.length;

    for (const byte of buffer) {
      if (byte === 0x0a) {
        if (!lineTooLong) {
          const parsed = parseLine(line.replace(/\r$/, ""), allowlist);
          if (parsed.staticDetail && isSafeLine(parsed.line) && !staticResult) staticResult = parsed;
          else if (parsed.mappedDetail && isSafeLine(parsed.line) && !mappedResult) mappedResult = parsed;
        }
        line = "";
        lineBytes = 0;
        lineTooLong = false;
        continue;
      }

      lineBytes += 1;
      if (lineBytes > MAX_LINE_BYTES) {
        lineTooLong = true;
        continue;
      }
      line += String.fromCharCode(byte);
    }
  }

  if (!overflow && !lineTooLong) {
    const parsed = parseLine(line.replace(/\r$/, ""), allowlist);
    if (parsed.staticDetail && isSafeLine(parsed.line) && !staticResult) staticResult = parsed;
    else if (parsed.mappedDetail && isSafeLine(parsed.line) && !mappedResult) mappedResult = parsed;
  }
  if (overflow) return { detail: "unknown", line: "unknown" };
  const result = staticResult ?? mappedResult;
  return result
    ? {
        detail: result.staticDetail ?? result.mappedDetail,
        policyId: result.policyId,
        policyTable: result.policyTable,
        policyKind: result.policyKind,
        line: result.line,
      }
    : { detail: "unknown", line: "unknown" };
}

let result = { detail: "unknown", line: "unknown" };
try {
  if (process.argv.length === 3) result = await parseStderr(loadAllowlist(process.argv[2]));
} catch {
  result = { detail: "unknown", line: "unknown" };
}
process.stdout.write(
  `detail=${result.detail}${result.policyId ? ` policy_id=${result.policyId}` : ""}${result.policyTable ? ` table=${result.policyTable} kind=${result.policyKind}` : ""} line=${result.line}\n`,
);

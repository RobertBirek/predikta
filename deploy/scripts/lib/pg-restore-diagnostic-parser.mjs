#!/usr/bin/env node

import { createHash } from "node:crypto";

const MAX_LINE_BYTES = 8192;
const TOC_KINDS = [
  "EXTENSION",
  "SCHEMA",
  "TABLE_DATA",
  "TABLE",
  "FUNCTION",
  "DEFAULT_ACL",
  "ACL",
  "TRIGGER",
  "CONSTRAINT",
];
const ERROR_CLASSES = [
  "ownership",
  "permission",
  "dependency",
  "missing_role",
  "duplicate",
  "missing_object",
  "unsupported",
  "connection",
  "invalid_dump",
];
const MISSING_ROLE_KINDS = [
  "anon",
  "authenticated",
  "authenticator",
  "dashboard_user",
  "pgbouncer",
  "postgres",
  "service_role",
  "supabase_admin",
  "supabase_auth_admin",
  "supabase_functions_admin",
  "supabase_read_only_user",
  "supabase_realtime_admin",
  "supabase_replication_admin",
  "supabase_storage_admin",
  "pgsodium_keyholder",
  "pgsodium_keyiduser",
  "pgsodium_keymaker",
];
const MISSING_OBJECT_KINDS = [
  "schema",
  "relation",
  "function",
  "extension",
  "type",
  "database",
  "publication",
  "language",
  "sequence",
  "constraint",
];

const diagnostic = {
  sqlstate: "unknown",
  tocId: "unknown",
  tocKind: "UNKNOWN",
  errorClass: "unknown",
  missingRoleKind: "unknown",
  missingRoleSha256: "unknown",
  missingObjectKind: "unknown",
  missingObjectSha256: "unknown",
};

function classifyError(line) {
  const value = line.toLowerCase();
  if (/must be owner|owner of/.test(value)) return "ownership";
  if (/permission denied|insufficient privilege/.test(value)) return "permission";
  if (/dependent objects still exist|depends on|objects depend on it/.test(value)) return "dependency";
  if (/role .* does not exist/.test(value)) return "missing_role";
  if (/already exists/.test(value)) return "duplicate";
  if (/does not exist|undefined (?:table|schema|function|object)/.test(value)) return "missing_object";
  if (
    /input file does not appear to be a valid archive|invalid archive|not a valid archive|unsupported (?:version .* )?file header/.test(
      value,
    )
  )
    return "invalid_dump";
  if (/not supported|unsupported/.test(value)) return "unsupported";
  if (/could not connect|connection (?:refused|failed|reset|timed out)/.test(value)) return "connection";
  return "unknown";
}

function parseVerboseToc(line) {
  const match = line.match(
    /^pg_restore: processing item ([0-9]+) (EXTENSION|SCHEMA|TABLE DATA|TABLE|FUNCTION|DEFAULT ACL|ACL|TRIGGER|CONSTRAINT)(?: |$)/,
  );
  if (!match) return null;
  return { id: match[1], kind: match[2].replace(/ /g, "_") };
}

function parseTocEntry(line) {
  const match = line.match(
    /^pg_restore: from TOC entry ([0-9]+); ([0-9]+) ([0-9]+) (EXTENSION|SCHEMA|TABLE DATA|TABLE|FUNCTION|DEFAULT ACL|ACL|TRIGGER|CONSTRAINT)(?: .*)?$/,
  );
  if (!match) return null;
  return { id: match[1], kind: match[4].replace(/ /g, "_") };
}

let ignoreRemaining = false;
let latestToc = null;
let firstErrorSeen = false;
let firstErrorContextOpen = false;
let firstErrorTocEntrySeen = false;

function assignToc(toc) {
  if (!toc) return;
  diagnostic.tocId = toc.id;
  diagnostic.tocKind = toc.kind;
}

function processLine(rawLine) {
  const line = rawLine.replace(/\r$/, "");
  if (line.startsWith("Command was:")) {
    ignoreRemaining = true;
    return;
  }
  if (ignoreRemaining || !line.startsWith("pg_restore:")) return;

  const verboseToc = parseVerboseToc(line);
  if (verboseToc) {
    if (!firstErrorSeen) latestToc = verboseToc;
    return;
  }

  const tocEntry = parseTocEntry(line);
  if (tocEntry) {
    if (!firstErrorSeen) {
      latestToc = tocEntry;
    } else if (firstErrorContextOpen && !firstErrorTocEntrySeen) {
      assignToc(tocEntry);
      firstErrorTocEntrySeen = true;
    }
    return;
  }

  if (line.startsWith("pg_restore: error:")) {
    if (firstErrorSeen) {
      firstErrorContextOpen = false;
      return;
    }
    firstErrorSeen = true;
    firstErrorContextOpen = true;
    assignToc(latestToc);
    const sqlstate = line.match(/\b(?:ERROR:\s+|SQLSTATE\s*=?\s*)([0-9A-Z]{5})\b/);
    if (sqlstate) diagnostic.sqlstate = sqlstate[1];
    const errorClass = classifyError(line);
    if (errorClass !== "unknown") diagnostic.errorClass = errorClass;
    const missingRole = line.match(/\brole "([A-Za-z_][A-Za-z0-9_]{0,62})" does not exist\b/);
    if (missingRole && errorClass === "missing_role") {
      diagnostic.missingRoleKind = MISSING_ROLE_KINDS.includes(missingRole[1]) ? missingRole[1] : "unknown";
      diagnostic.missingRoleSha256 = createHash("sha256").update(missingRole[1], "utf8").digest("hex");
    }

    const missingObject = line.match(
      /\b(schema|relation|function|extension|type|database|publication|language|sequence|constraint) "([A-Za-z_][A-Za-z0-9_$]*(?:\.[A-Za-z_][A-Za-z0-9_$]*)*)" does not exist\b/,
    );
    if (missingObject && errorClass === "missing_object") {
      const normalizedName = missingObject[2].normalize("NFC");
      diagnostic.missingObjectKind = missingObject[1];
      diagnostic.missingObjectSha256 = createHash("sha256").update(normalizedName, "utf8").digest("hex");
    }
  }
}

function safeValue(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function emitDiagnostic() {
  const sqlstate = /^[0-9A-Z]{5}$/.test(diagnostic.sqlstate) ? diagnostic.sqlstate : "unknown";
  const tocId = /^\d+$/.test(diagnostic.tocId) ? diagnostic.tocId : "unknown";
  const tocKind = safeValue(diagnostic.tocKind, TOC_KINDS, "UNKNOWN");
  const errorClass = safeValue(diagnostic.errorClass, ERROR_CLASSES, "unknown");
  const missingRoleKind =
    errorClass === "missing_role" ? safeValue(diagnostic.missingRoleKind, MISSING_ROLE_KINDS, "unknown") : "unknown";
  const missingRoleSha256 =
    errorClass === "missing_role" && /^[a-f0-9]{64}$/.test(diagnostic.missingRoleSha256)
      ? diagnostic.missingRoleSha256
      : "unknown";
  const missingObjectKind =
    errorClass === "missing_object"
      ? safeValue(diagnostic.missingObjectKind, MISSING_OBJECT_KINDS, "unknown")
      : "unknown";
  const missingObjectSha256 =
    errorClass === "missing_object" &&
    missingObjectKind !== "unknown" &&
    /^[a-f0-9]{64}$/.test(diagnostic.missingObjectSha256)
      ? diagnostic.missingObjectSha256
      : "unknown";
  process.stdout.write(
    `sqlstate=${sqlstate} toc_id=${tocId} toc_kind=${tocKind} error_class=${errorClass} missing_role_kind=${missingRoleKind} missing_role_sha256=${missingRoleSha256} missing_object_kind=${missingObjectKind} missing_object_sha256=${missingObjectSha256}\n`,
  );
}

async function main() {
  const lineBuffer = Buffer.alloc(MAX_LINE_BYTES);
  let lineLength = 0;
  let lineTooLong = false;

  for await (const chunk of process.stdin) {
    for (const byte of chunk) {
      if (byte === 10) {
        if (!lineTooLong) processLine(lineBuffer.subarray(0, lineLength).toString("utf8"));
        lineLength = 0;
        lineTooLong = false;
      } else if (lineLength < MAX_LINE_BYTES) {
        lineBuffer[lineLength] = byte;
        lineLength += 1;
      } else {
        lineTooLong = true;
      }
    }
  }
  if (lineLength > 0 && !lineTooLong) processLine(lineBuffer.subarray(0, lineLength).toString("utf8"));
}

main()
  .catch(() => {})
  .finally(emitDiagnostic);

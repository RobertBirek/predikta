import {
  closeSync,
  constants,
  fsyncSync,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { randomBytes } from "node:crypto";

const MAX_BYTES = 1024 * 1024;
const MAX_LINES = 10_000;
const MAX_LINE_BYTES = 16_384;
const wrapperAclTarget =
  /^\d+; 0 0 ACL graphql_public FUNCTION graphql\("operationName" text, query text, variables jsonb, extensions jsonb\) supabase_admin$/;
const technicalAclTargets = [
  /^\d+; \d+ \d+ TABLE auth users supabase_auth_admin$/,
  /^\d+; \d+ \d+ TABLE storage buckets supabase_storage_admin$/,
  /^\d+; \d+ \d+ TABLE storage objects supabase_storage_admin$/,
];
const technicalAclTables = [
  /^\d+;[ \t]+\d+[ \t]+\d+[ \t]+TABLE[ \t]+auth[ \t]+users(?:[ \t]+|$)/,
  /^\d+;[ \t]+\d+[ \t]+\d+[ \t]+TABLE[ \t]+storage[ \t]+buckets(?:[ \t]+|$)/,
  /^\d+;[ \t]+\d+[ \t]+\d+[ \t]+TABLE[ \t]+storage[ \t]+objects(?:[ \t]+|$)/,
];
const protectedSchemas = new Set(["auth", "storage"]);
const protectedTables = new Map([
  ["auth", new Set(["users"])],
  ["storage", new Set(["buckets", "objects"])],
]);
const tocAclEntry = /^(\d+);[ \t]+\d+[ \t]+\d+[ \t]+(ACL|DEFAULT ACL)[ \t]+(.+)$/;
const protectedToken = /(?:^|[ \t])(auth|storage)(?:[. \t]|$)/;

function protectedAclEntry(line) {
  const entry = line.match(tocAclEntry);
  if (!entry) return false;

  const [, , kind, target] = entry;
  if (kind === "ACL") {
    const schemaAcl = target.match(/^([^ \t]+)[ \t]+SCHEMA[ \t]+([^ \t]+)[ \t]+([^ \t]+)$/);
    if (schemaAcl) {
      const [, namespace, schema] = schemaAcl;
      if (!protectedSchemas.has(namespace) && !protectedSchemas.has(schema)) {
        if (protectedToken.test(namespace) || protectedToken.test(schema)) fail();
        return false;
      }
      if ((namespace === "-" || namespace === schema) && protectedSchemas.has(schema)) return true;
      fail();
    }

    const tableAcl = target.match(/^([^ \t]+)[ \t]+TABLE[ \t]+([^ \t]+)[ \t]+([^ \t]+)$/);
    if (tableAcl) {
      const [, schema, table] = tableAcl;
      if (!protectedSchemas.has(schema)) {
        if (protectedToken.test(schema) || protectedToken.test(table)) fail();
        return false;
      }
      if (protectedTables.get(schema)?.has(table)) return true;
      fail();
    }
  } else {
    const defaultAcl = target.match(
      /^([^ \t]+)[ \t]+DEFAULT[ \t]+PRIVILEGES[ \t]+FOR[ \t]+(TABLES|SEQUENCES|FUNCTIONS|TYPES|SCHEMAS)[ \t]+([^ \t]+)$/,
    );
    if (defaultAcl) {
      if (!protectedSchemas.has(defaultAcl[1])) {
        if (protectedToken.test(defaultAcl[1])) fail();
        return false;
      }
      return true;
    }
  }

  if (protectedToken.test(target)) fail();
  return false;
}

function fail() {
  throw new Error("invalid TOC filter input");
}

function validatePrivateFile(path) {
  const stat = lstatSync(path);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid() ||
    stat.size > MAX_BYTES ||
    (stat.mode & 0o777) !== 0o600
  ) {
    fail();
  }
}

function validateOutputParent(path) {
  const stat = lstatSync(dirname(path));
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700)
    fail();
}

function parseToc(path) {
  validatePrivateFile(path);
  const content = readFileSync(path, "utf8");
  if (content.includes("\r") || /[\x00-\x08\x0B-\x1F\x7F]/.test(content)) fail();
  const lines = content.split("\n");
  if (lines.length > MAX_LINES || lines.some((line) => Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES)) fail();
  return lines;
}

function requireExactlyOne(lines, target) {
  if (lines.filter((line) => target.test(line)).length !== 1) fail();
}

function requireTechnicalAclContract(lines) {
  for (let index = 0; index < technicalAclTargets.length; index += 1) {
    const entries = lines.filter((line) => technicalAclTables[index].test(line));
    if (entries.length !== 1 || !technicalAclTargets[index].test(entries[0])) fail();
  }
}

function writeAtomically(path, content) {
  validateOutputParent(path);
  let descriptor = -1;
  let temporary = "";
  try {
    try {
      lstatSync(path);
      fail();
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    temporary = join(dirname(path), `.${basename(path)}.${process.pid}.${randomBytes(16).toString("hex")}.tmp`);
    descriptor = openSync(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    );
    fchmodSync(descriptor, 0o600);
    writeFileSync(descriptor, content, "utf8");
    fsyncSync(descriptor);
    const temporaryStat = fstatSync(descriptor);
    if (
      !temporaryStat.isFile() ||
      temporaryStat.uid !== process.getuid() ||
      temporaryStat.nlink !== 1 ||
      (temporaryStat.mode & 0o777) !== 0o600
    )
      fail();
    closeSync(descriptor);
    descriptor = -1;
    renameSync(temporary, path);
    temporary = "";
    validatePrivateFile(path);
  } finally {
    if (descriptor !== -1) closeSync(descriptor);
    if (temporary) {
      try {
        unlinkSync(temporary);
      } catch {
        // The parent is private; a failed best-effort cleanup must not expose TOC data.
      }
    }
  }
}

try {
  const [mode, ...arguments_] = process.argv.slice(2);
  if (mode === "technical-acl-contract") {
    if (arguments_.length !== 1) fail();
    const lines = parseToc(arguments_[0]);
    requireTechnicalAclContract(lines);
  } else {
    if (arguments_.length !== 2 || !["without-protected-acl", "only-wrapper-acl"].includes(mode)) fail();
    const [input, output] = arguments_;
    const lines = parseToc(input);
    requireExactlyOne(lines, wrapperAclTarget);
    const filtered = lines.map((line) => {
      if (line === "" || line.startsWith(";")) return line;
      const protectedEntry = protectedAclEntry(line);
      if (mode === "without-protected-acl") return wrapperAclTarget.test(line) || protectedEntry ? `;${line}` : line;
      return wrapperAclTarget.test(line) ? line : `;${line}`;
    });
    writeAtomically(output, filtered.join("\n"));
  }
} catch {
  process.exitCode = 1;
}

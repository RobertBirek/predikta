#!/usr/bin/env node
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const MAX_INPUT_BYTES = 262_144;
const MAX_LINE_BYTES = 8_192;
const MAX_SQL_BYTES = 1_048_576;
const TOKEN_PATTERN = /^restore_drill_[a-z0-9_]{1,96}$/;
const ERROR_PATTERN = /^(?:psql:[^\r\n]+:[1-9][0-9]*: )?ERROR:[ \t]+(restore_drill_[a-z0-9_]{1,96})$/;
const SQL_FILES = new Set(["restore-drill-technical-acl.sql", "restore-drill-technical-acl-verify.sql"]);

function loadTokens(paths) {
  if (paths.length !== 2) throw new Error("invalid arguments");
  const resolved = paths.map((path) => {
    const realpath = realpathSync(path);
    if (path !== realpath || !SQL_FILES.has(basename(realpath))) throw new Error("invalid SQL path");
    const stat = lstatSync(realpath);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.uid !== 0 ||
      stat.gid !== 0 ||
      (stat.mode & 0o777) !== 0o644 ||
      stat.size > MAX_SQL_BYTES
    ) {
      throw new Error("untrusted SQL");
    }
    return realpath;
  });
  if (
    dirname(resolved[0]) !== dirname(resolved[1]) ||
    new Set(resolved.map((path) => basename(path))).size !== SQL_FILES.size
  ) {
    throw new Error("invalid SQL sources");
  }

  const tokens = new Set();
  for (const path of resolved) {
    for (const match of readFileSync(path, "utf8").matchAll(/\bRAISE\s+EXCEPTION\s+'([^']*)'/g)) {
      if (!TOKEN_PATTERN.test(match[1])) throw new Error("invalid allowlist");
      tokens.add(match[1]);
    }
  }
  if (tokens.size === 0) throw new Error("empty allowlist");
  return tokens;
}

async function parseStderr(allowlist) {
  let inputBytes = 0;
  let line = "";
  let lineBytes = 0;
  let lineTooLong = false;
  let overflow = false;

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
          const match = line.replace(/\r$/, "").match(ERROR_PATTERN);
          if (match && allowlist.has(match[1])) return match[1];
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
  if (overflow || lineTooLong) return "unknown";
  const match = line.replace(/\r$/, "").match(ERROR_PATTERN);
  return match && allowlist.has(match[1]) ? match[1] : "unknown";
}

let detail = "unknown";
try {
  detail = await parseStderr(loadTokens(process.argv.slice(2)));
} catch {
  detail = "unknown";
}
process.stdout.write(`detail=${detail}\n`);

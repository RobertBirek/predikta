#!/usr/bin/env node
// Synchronizacja lokalnych archiwów backupów do S3 (off-site) + prune starych obiektów.
// Standalone: bez zależności npm, SigV4 liczony node:crypto, path-style addressing.
//
// Env (dziedziczone z deploy/.env przez backup-nightly):
//   S3_BACKUP_ENDPOINT   np. https://eu2.contabostorage.com
//   S3_BACKUP_BUCKET     np. predikta
//   S3_BACKUP_ACCESS_KEY / S3_BACKUP_SECRET_KEY
//   S3_BACKUP_REGION     domyślnie us-east-1 (akceptowane przez Contabo)
//   S3_BACKUP_RETENTION_DAYS  domyślnie 30
//   S3_BACKUP_LOCAL_DIR   domyślnie /app/backups/artifacts
import { createHash, createHmac } from "node:crypto";
import { createWriteStream, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const endpoint = (process.env.S3_BACKUP_ENDPOINT ?? "").replace(/\/+$/, "");
const bucket = process.env.S3_BACKUP_BUCKET ?? "";
const accessKey = process.env.S3_BACKUP_ACCESS_KEY ?? "";
const secretKey = process.env.S3_BACKUP_SECRET_KEY ?? "";
const region = process.env.S3_BACKUP_REGION ?? "us-east-1";
const retentionDays = Number(process.env.S3_BACKUP_RETENTION_DAYS ?? 30);
const localDir = process.env.S3_BACKUP_LOCAL_DIR ?? "/app/backups/artifacts";

const log = (...args) => console.log(`${new Date().toISOString()} s3-backup:`, ...args);
const fail = (...args) => {
  console.error(`${new Date().toISOString()} s3-backup:`, ...args);
  process.exit(1);
};

const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
const hmacHex = (key, data) => createHmac("sha256", key).update(data).digest("hex");

// RFC3986 dla segmentów ścieżki (zachowuje "/" między segmentami).
const uriEncodePath = (path) =>
  path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");

function signRequest(method, canonicalPath, query, payloadHash, headers) {
  const now = new Date();
  const amzDate = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const dateStamp = amzDate.slice(0, 8);
  const host = new URL(endpoint).host;

  const signedHeaders = ["host", "x-amz-content-sha256", "x-amz-date"];
  headers["host"] = host;
  headers["x-amz-content-sha256"] = payloadHash;
  headers["x-amz-date"] = amzDate;

  const canonicalHeaders = signedHeaders.map((h) => `${h}:${String(headers[h]).trim()}\n`).join("");
  const canonicalRequest = [method, canonicalPath, query, canonicalHeaders, signedHeaders.join(";"), payloadHash].join(
    "\n",
  );

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = hmacHex(kSigning, stringToSign);

  headers["authorization"] =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, ` +
    `SignedHeaders=${signedHeaders.join(";")}, Signature=${signature}`;
  return headers;
}

async function s3Request(method, key, { body, expectStatus = [200] } = {}) {
  const canonicalPath = key === null ? `/${bucket}/` : `/${bucket}/${uriEncodePath(key)}`;
  const query = "";
  const payload = body ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);
  const headers = signRequest(method, canonicalPath, query, payloadHash, {});
  const url = `${endpoint}${canonicalPath}`;
  const response = await fetch(url, { method, headers, body: body ?? undefined });
  if (!expectStatus.includes(response.status)) {
    throw new Error(`S3 ${method} ${canonicalPath} -> HTTP ${response.status}`);
  }
  return response;
}

async function listObjects() {
  const response = await s3Request("GET", null, { expectStatus: [200] });
  const xml = await response.text();
  if (/<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml)) throw new Error("Niepełna lista S3");
  const entries = [];
  for (const match of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const block = match[1];
    const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/);
    const dateMatch = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/);
    if (keyMatch && dateMatch) {
      entries.push({ key: keyMatch[1], lastModified: new Date(dateMatch[1]) });
    }
  }
  return entries;
}

// Osobna retencja dla każdego profilu. Pomijaj ręczne kopie i obce klucze.
export function planRetention(entries, days, localFiles, now = Date.now()) {
  if (!Number.isSafeInteger(days) || days < 1 || days > 36500) throw new Error("Błędna retencja S3");
  const groups = new Map();
  const keys = new Set();
  for (const entry of entries) {
    const match = /^(automatyczny-backup-nocny|scratch-full)_\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_[0-9a-f]{8}\.tar\.gz$/.exec(entry.key);
    if (!match) continue;
    const time = entry.lastModified.getTime();
    if (!Number.isFinite(time) || time > now || keys.has(entry.key)) throw new Error("Błędny katalog S3");
    keys.add(entry.key);
    if (!groups.has(match[1])) groups.set(match[1], []);
    groups.get(match[1]).push(entry);
  }
  const cutoff = now - days * 86_400_000;
  return [...groups.values()].flatMap((group) =>
    group.sort((a, b) => b.lastModified - a.lastModified)
      .slice(3)
      .filter((entry) => entry.lastModified.getTime() < cutoff && !localFiles.has(entry.key)),
  );
}

export function selectLatestArchive(entries, prefix = "") {
  if (typeof prefix !== "string") throw new Error("Nieprawidłowy prefiks archiwum S3.");
  const archive = entries
    .filter(
      (entry) =>
        entry.key.startsWith(prefix) && entry.key.endsWith(".tar.gz") && Number.isFinite(entry.lastModified.getTime()),
    )
    .sort((left, right) => right.lastModified.getTime() - left.lastModified.getTime())[0];

  if (!archive) throw new Error("Brak archiwów .tar.gz w S3.");
  return archive.key;
}

export async function streamResponseToFile(response, out, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !response.body)
    throw new Error("Nieprawidłowy limit pobierania S3.");
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > maxBytes)) {
    throw new Error("Archiwum S3 przekracza dozwolony rozmiar.");
  }

  let totalBytes = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      totalBytes += chunk.length;
      callback(totalBytes > maxBytes ? new Error("Archiwum S3 przekracza dozwolony rozmiar.") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(out, { flags: "wx", mode: 0o600 }));
  } catch (error) {
    rmSync(out, { force: true });
    throw error;
  }
  return totalBytes;
}

function readOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--") || process.argv.indexOf(name, index + 1) !== -1) {
    throw new Error(`Nieprawidłowa opcja ${name}.`);
  }
  return value;
}

async function main() {
  if (!endpoint || !bucket || !accessKey || !secretKey) {
    log("brak konfiguracji S3 — pomijam");
    return;
  }

  if (process.argv.includes("--latest-key")) {
    console.log(selectLatestArchive(await listObjects(), readOption("--prefix") ?? ""));
    return;
  }

  // Tryb pobierania (do drillów restore): node s3-backup-sync.mjs --download <key> --out <path> --max-bytes <limit>
  const downloadIndex = process.argv.indexOf("--download");
  if (downloadIndex !== -1) {
    const key = process.argv[downloadIndex + 1];
    if (!key) fail("użycie: s3-backup-sync.mjs --download <key> [--out <path>]");
    const prefix = readOption("--prefix");
    if (prefix && !key.startsWith(prefix)) fail("Klucz archiwum nie odpowiada wymaganemu prefiksowi.");
    const outIndex = process.argv.indexOf("--out");
    const out = outIndex !== -1 ? process.argv[outIndex + 1] : key.split("/").pop();
    const maxBytesIndex = process.argv.indexOf("--max-bytes");
    const maxBytes = Number(maxBytesIndex === -1 ? NaN : process.argv[maxBytesIndex + 1]);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) fail("--download wymaga dodatniego --max-bytes");
    const response = await s3Request("GET", key, { expectStatus: [200] });
    const bytes = await streamResponseToFile(response, out, maxBytes);
    log(`pobrano ${key} -> ${out} (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
    return;
  }

  let localFiles = [];
  try {
    localFiles = readdirSync(localDir).filter((f) => f.endsWith(".tar.gz"));
  } catch {
    fail("brak dostępu do katalogu lokalnego");
  }

  const remote = await listObjects();
  const remoteKeys = new Set(remote.map((e) => e.key));
  log(`lokalnie: ${localFiles.length} archiwów, w S3: ${remote.length} obiektów`);

  let uploaded = 0;
  for (const file of localFiles) {
    if (remoteKeys.has(file)) continue;
    const localPath = join(localDir, file);
    const size = statSync(localPath).size;
    const body = readFileSync(localPath);
    log(`upload: ${file} (${(size / 1024 / 1024).toFixed(1)} MB)`);
    await s3Request("PUT", file, { body, expectStatus: [200, 201] });
    uploaded += 1;
  }
  log(`wgranych nowych: ${uploaded}`);

  if (!localFiles.length) fail("Brak lokalnych archiwów");
  let pruned = 0;
  for (const entry of planRetention(remote, retentionDays, new Set(localFiles))) {
    log(`prune: ${entry.key} (${entry.lastModified.toISOString()})`);
    await s3Request("DELETE", entry.key, { expectStatus: [200, 204] });
    pruned += 1;
  }
  log(`usuniętych starych: ${pruned}`);
  log("done");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => fail(error.message));
}

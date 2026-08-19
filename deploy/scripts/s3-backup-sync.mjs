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
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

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
    const text = await response.text().catch(() => "");
    throw new Error(`S3 ${method} ${canonicalPath} -> HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  return response;
}

async function listObjects() {
  const response = await s3Request("GET", null, { expectStatus: [200] });
  const xml = await response.text();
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

export function selectLatestArchive(entries) {
  const archive = entries
    .filter((entry) => entry.key.endsWith(".tar.gz") && Number.isFinite(entry.lastModified.getTime()))
    .sort((left, right) => right.lastModified.getTime() - left.lastModified.getTime())[0];

  if (!archive) throw new Error("Brak archiwów .tar.gz w S3.");
  return archive.key;
}

async function main() {
  if (!endpoint || !bucket || !accessKey || !secretKey) {
    log("brak konfiguracji S3 — pomijam");
    return;
  }

  // Tryb pobierania (do drillów restore): node s3-backup-sync.mjs --download <key> --out <path>
  const downloadIndex = process.argv.indexOf("--download");
  if (downloadIndex !== -1) {
    const key = process.argv[downloadIndex + 1];
    const outIndex = process.argv.indexOf("--out");
    const out = outIndex !== -1 ? process.argv[outIndex + 1] : key.split("/").pop();
    if (!key) fail("użycie: s3-backup-sync.mjs --download <key> [--out <path>]");
    const response = await s3Request("GET", key, { expectStatus: [200] });
    const bytes = Buffer.from(await response.arrayBuffer());
    writeFileSync(out, bytes);
    log(`pobrano ${key} -> ${out} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`);
    return;
  }

  if (process.argv.includes("--latest-key")) {
    console.log(selectLatestArchive(await listObjects()));
    return;
  }

  let localFiles = [];
  try {
    localFiles = readdirSync(localDir).filter((f) => f.endsWith(".tar.gz"));
  } catch {
    log("katalog lokalny nie istnieje:", localDir);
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

  const cutoff = Date.now() - retentionDays * 86_400_000;
  let pruned = 0;
  for (const entry of remote) {
    if (entry.lastModified.getTime() >= cutoff) continue;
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

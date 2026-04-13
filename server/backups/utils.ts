import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { resolve } from "node:path";

export function nowIso(): string {
  return new Date().toISOString();
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

export function slugifyLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function generateBackupKey(label?: string): string {
  const prefix = label ? slugifyLabel(label) : "backup";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const id = randomUUID().slice(0, 8);
  return `${prefix || "backup"}_${stamp}_${id}`;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", rejectPromise);
    stream.on("end", () => resolvePromise());
  });

  return hash.digest("hex");
}

export async function sha256Buffer(buffer: Buffer): Promise<string> {
  const hash = createHash("sha256");
  hash.update(buffer);
  return hash.digest("hex");
}

export async function readJsonFile<T>(path: string): Promise<T> {
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw) as T;
}

export function resolveWithinRoot(root: string, targetPath: string): string {
  const rootResolved = resolve(root);
  const pathResolved = resolve(targetPath);

  const normalizedRoot = `${rootResolved}${rootResolved.endsWith("\\") ? "" : "\\"}`;
  if (!pathResolved.startsWith(normalizedRoot) && pathResolved !== rootResolved) {
    throw new Error(`Ścieżka ${pathResolved} wychodzi poza katalog backupów.`);
  }

  return pathResolved;
}

export function parseBearerToken(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) {
    return null;
  }

  const token = trimmed.slice(7).trim();
  return token || null;
}

export function joinStoragePath(prefix: string, name: string): string {
  if (!prefix) {
    return name;
  }

  return `${prefix.replace(/\/+$/g, "")}/${name.replace(/^\/+/, "")}`;
}

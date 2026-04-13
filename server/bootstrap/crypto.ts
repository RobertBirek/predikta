import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type EncryptedPayload = {
  version: number;
  iv: string;
  ciphertext: string;
  auth_tag: string;
  updated_at: string;
};

function ensureKey(key: string): Buffer {
  const trimmed = key.trim();
  if (!trimmed) {
    throw new Error("Brak BOOTSTRAP_CONFIG_ENCRYPTION_KEY");
  }

  const maybeBase64 = Buffer.from(trimmed, "base64");
  if (maybeBase64.length === 32 && maybeBase64.toString("base64") === trimmed.replace(/\s+/g, "")) {
    return maybeBase64;
  }

  return createHash("sha256").update(trimmed).digest();
}

export function getEncryptionKey(): Buffer {
  const rawKey = process.env.BOOTSTRAP_CONFIG_ENCRYPTION_KEY;
  if (!rawKey) {
    throw new Error("Brak BOOTSTRAP_CONFIG_ENCRYPTION_KEY");
  }

  return ensureKey(rawKey);
}

export function encryptJson(value: unknown, key: Buffer): EncryptedPayload {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    version: 1,
    iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    auth_tag: authTag.toString("base64"),
    updated_at: new Date().toISOString(),
  };
}

export function decryptJson<T>(payload: EncryptedPayload, key: Buffer): T {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.auth_tag, "base64"));

  const decoded = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]);

  return JSON.parse(decoded.toString("utf8")) as T;
}

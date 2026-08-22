import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

export const BACKUP_ENCRYPTION_MAGIC = Buffer.from("Salted__");
const BACKUP_ENCRYPTION_SALT_BYTES = 8;
const BACKUP_ENCRYPTION_ITERATIONS = 200000;
const BACKUP_ENCRYPTION_KEY_BYTES = 48;

function deriveBackupEncryptionMaterial(passphrase: string, salt: Buffer): { key: Buffer; iv: Buffer } {
  const derived = pbkdf2Sync(passphrase, salt, BACKUP_ENCRYPTION_ITERATIONS, BACKUP_ENCRYPTION_KEY_BYTES, "sha256");
  return {
    key: derived.subarray(0, 32),
    iv: derived.subarray(32, 48),
  };
}

export async function isEncryptedArchiveFile(path: string): Promise<boolean> {
  const handle = await open(path, "r");
  try {
    const header = Buffer.alloc(BACKUP_ENCRYPTION_MAGIC.length);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return bytesRead === header.length && header.equals(BACKUP_ENCRYPTION_MAGIC);
  } finally {
    await handle.close();
  }
}

export async function encryptArchiveFile(sourcePath: string, targetPath: string, passphrase: string): Promise<void> {
  const salt = randomBytes(BACKUP_ENCRYPTION_SALT_BYTES);
  const { key, iv } = deriveBackupEncryptionMaterial(passphrase, salt);
  const output = createWriteStream(targetPath, { flags: "w" });
  output.write(BACKUP_ENCRYPTION_MAGIC);
  output.write(salt);
  await pipeline(createReadStream(sourcePath), createCipheriv("aes-256-cbc", key, iv), output);
}

export async function decryptArchiveFile(sourcePath: string, targetPath: string, passphrase: string): Promise<void> {
  const handle = await open(sourcePath, "r");
  try {
    const header = Buffer.alloc(BACKUP_ENCRYPTION_MAGIC.length + BACKUP_ENCRYPTION_SALT_BYTES);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (
      bytesRead !== header.length ||
      !header.subarray(0, BACKUP_ENCRYPTION_MAGIC.length).equals(BACKUP_ENCRYPTION_MAGIC)
    ) {
      throw new Error("Backup nie ma oczekiwanego nagłówka szyfrowania.");
    }

    const salt = header.subarray(BACKUP_ENCRYPTION_MAGIC.length);
    const { key, iv } = deriveBackupEncryptionMaterial(passphrase, salt);
    await pipeline(
      createReadStream(sourcePath, { start: header.length }),
      createDecipheriv("aes-256-cbc", key, iv),
      createWriteStream(targetPath, { flags: "w" }),
    );
  } finally {
    await handle.close();
  }
}

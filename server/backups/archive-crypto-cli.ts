import { decryptArchiveFile } from "./archive-crypto.ts";

async function main(): Promise<void> {
  const [command, sourcePath, targetPath, ...rest] = process.argv.slice(2);
  if (command !== "decrypt" || !sourcePath || !targetPath || rest.length > 0) {
    throw new Error("Użycie: backup-archive-crypto decrypt <źródło> <cel>");
  }

  const passphrase = process.env.BACKUP_ENCRYPTION_KEY;
  if (!passphrase) {
    throw new Error("Brak BACKUP_ENCRYPTION_KEY.");
  }

  await decryptArchiveFile(sourcePath, targetPath, passphrase);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Nie udało się odszyfrować archiwum backupu.";
  console.error(message);
  process.exitCode = 1;
});

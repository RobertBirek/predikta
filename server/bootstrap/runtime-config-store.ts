import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { DEFAULT_RUNTIME_CONFIG_PATH, RUNTIME_CONFIG_VERSION } from "./constants";
import { decryptJson, encryptJson, getEncryptionKey } from "./crypto";
import type { BootstrapRuntimeConfig, RuntimeConfigStoreLike } from "./types";

type EncryptedFile = {
  version: number;
  iv: string;
  ciphertext: string;
  auth_tag: string;
  updated_at: string;
};

export class RuntimeConfigStore implements RuntimeConfigStoreLike {
  private readonly resolvedPath: string;

  constructor(configPath = process.env.BOOTSTRAP_CONFIG_PATH ?? DEFAULT_RUNTIME_CONFIG_PATH) {
    this.resolvedPath = resolve(process.cwd(), configPath);
  }

  async load(): Promise<BootstrapRuntimeConfig | null> {
    let raw: string;
    try {
      raw = await readFile(this.resolvedPath, "utf8");
    } catch (error: unknown) {
      const maybeErr = error as { code?: string };
      if (maybeErr?.code === "ENOENT") {
        return null;
      }
      throw error;
    }

    const parsed = JSON.parse(raw) as EncryptedFile;
    const key = getEncryptionKey();
    const decrypted = decryptJson<BootstrapRuntimeConfig>(parsed, key);

    return decrypted;
  }

  async save(config: BootstrapRuntimeConfig): Promise<void> {
    const targetDir = dirname(this.resolvedPath);
    await mkdir(targetDir, { recursive: true, mode: 0o700 });

    const key = getEncryptionKey();
    const encrypted = encryptJson(
      {
        ...config,
        version: RUNTIME_CONFIG_VERSION,
      },
      key,
    );

    const tempPath = `${this.resolvedPath}.tmp`;
    const payload = JSON.stringify(encrypted, null, 2);

    await writeFile(tempPath, payload, { encoding: "utf8", mode: 0o600 });
    await rename(tempPath, this.resolvedPath);
    await chmod(this.resolvedPath, 0o600);
    await chmod(targetDir, 0o700);
    await rm(tempPath, { force: true });
  }
}

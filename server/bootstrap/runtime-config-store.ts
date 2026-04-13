import { mkdir, readFile, writeFile } from "node:fs/promises";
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
    await mkdir(dirname(this.resolvedPath), { recursive: true });

    const key = getEncryptionKey();
    const encrypted = encryptJson(
      {
        ...config,
        version: RUNTIME_CONFIG_VERSION,
      },
      key,
    );

    await writeFile(this.resolvedPath, JSON.stringify(encrypted, null, 2), "utf8");
  }
}

import { spawn } from "node:child_process";

import { ApiError } from "./errors";

const DEFAULT_COMMAND_TIMEOUT_MS = 5 * 60 * 1000;
const GRACE_KILL_MS = 5000;

type RunCommandInput = {
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
};

export async function runCommand(input: RunCommandInput): Promise<{ stdout: string; stderr: string }> {
  const timeoutMs = input.timeout ?? DEFAULT_COMMAND_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    const child = spawn(input.command, input.args, {
      cwd: input.cwd,
      env: {
        ...process.env,
        ...input.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let settled = false;
    let graceTimer: NodeJS.Timeout | null = null;

    const timeoutTimer = setTimeout(() => {
      settled = true;
      child.kill("SIGTERM");
      graceTimer = setTimeout(() => {
        child.kill("SIGKILL");
      }, GRACE_KILL_MS);
      reject(new ApiError(500, "command_timeout", `Polecenie ${input.command} przekroczylo limit czasu.`));
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timeoutTimer);
      if (graceTimer) clearTimeout(graceTimer);
    };

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error.code === "ENOENT") {
        reject(new ApiError(500, "runtime_dependency_missing", `Brak wymaganej komendy: ${input.command}`));
        return;
      }

      reject(error);
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      if (stderr.trim()) {
        console.error(`Polecenie ${input.command} zakończone kodem ${code}: ${stderr.trim()}`);
      }
      reject(new ApiError(500, "command_failed", `Polecenie ${input.command} zakończone niepowodzeniem.`));
    });
  });
}

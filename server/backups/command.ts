import { spawn } from "node:child_process";

import { ApiError } from "./errors";

type RunCommandInput = {
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
};

export async function runCommand(input: RunCommandInput): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(input.command, input.args, {
      cwd: input.cwd,
      env: {
        ...process.env,
        ...input.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        reject(new ApiError(500, "runtime_dependency_missing", `Brak wymaganej komendy: ${input.command}`));
        return;
      }

      reject(error);
    });

    child.on("close", (code) => {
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

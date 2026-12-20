// @vitest-environment node
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

function runCron(response: string, env: Record<string, string> = {}) {
  return spawnSync(
    "bash",
    [
      "-c",
      `
    psql() { echo "admin-lookup" >&2; echo mock-id; }
    curl() {
      if [[ "$*" == *"-H @-"* ]]; then
        read -r header
        python3 -c 'import json,base64,sys
auth = sys.stdin.read().strip().split(" ")
assert auth[0:2] == ["Authorization:", "Worker"]
data = json.loads(base64.urlsafe_b64decode(auth[2].split(".")[1]+"=="))
assert data["role"] == "anon" and not {"sub","aal","session_id"}.intersection(data)
assert data["exp"] - data["iat"] <= 300
print(data["worker_scope"],file=sys.stderr)' <<<"$header" || return 1
      fi
      echo "\${!#}" >&2; echo "$RESPONSE"; return "\${CURL_EXIT:-0}"
    }
    sleep() { exit 77; }
    source deploy/scripts/sync-draws-cron.sh
  `,
    ],
    {
      encoding: "utf8",
      timeout: 5000,
      env: {
        PATH: process.env.PATH,
        JWT_SECRET: "test",
        POSTGRES_PASSWORD_URI: "test",
        LOTTO_API_KEY: "test",
        ANON_KEY: "test",
        DRAW_SYNC_CRON_ONCE: "true",
        RESPONSE: response,
        ...env,
      },
    },
  );
}

describe("draw sync cron", () => {
  it("przekazuje dni kalendarzowe do obu synchronizacji", () => {
    const result = runCron('{"status":"completed"}', { DRAW_SYNC_DO_PRIZES: "1" });
    expect(result.stderr.match(/"date_to":"\d{4}-\d{2}-\d{2}"/g)).toHaveLength(2);
  });
  it.each([
    '{"status":"failed"}',
    '{"status":"completed_with_errors"}',
    '{"status":"completed","totals":{"failed":1}}',
    "not-json",
  ])("fails closed for %s", (response) => {
    expect(runCron(response).status).toBe(1);
  });

  it("propagates transport errors even if curl produced JSON", () => {
    expect(runCron('{"status":"completed"}', { CURL_EXIT: "22" }).status).toBe(1);
  });

  it("keeps processing games and optional jobs after a failure", () => {
    const result = runCron('{"status":"failed","error":"private-error"}', {
      DRAW_SYNC_GAME_KEYS: "keno,szybkie_600",
      DRAW_SYNC_DO_PRIZES: "1",
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("game=szybkie_600");
    expect(result.stdout).toContain("sync-prizes: game=keno");
    expect(result.stdout).toContain("sync-prizes: game=szybkie_600");
    expect(result.stdout + result.stderr).not.toContain("private-error");
  });

  it("reports failure and returns to the interval scheduler", () => {
    const result = runCron('{"status":"failed"}', { DRAW_SYNC_CRON_ONCE: "false", DRAW_SYNC_INTERVAL_SECONDS: "60" });
    expect(result.status).toBe(77);
    expect(result.stderr).toMatch(/niepowodzenie/i);
    expect(result.stdout).toContain("Następny sync");
  });

  it("re-authenticates for each request even after a long prize sync", () => {
    const result = runCron('{"status":"completed"}', {
      DRAW_SYNC_DO_PRIZES: "1",
      DRAW_SYNC_DO_JACKPOTS: "1",
      DRAW_SYNC_DO_HIGHEST_WINS: "1",
    });
    expect(result.status).toBe(0);
    expect(result.stderr.match(/admin-lookup/g)).toHaveLength(4);
    for (const endpoint of ["sync-current", "sync-prizes", "sync-jackpots", "sync-highest-wins"]) {
      expect(result.stderr).toContain("POST /api/draws/" + endpoint);
    }
    expect(result.stdout).toContain("sync-highest-wins: completed");
  });

  it("accepts completed runs", () => {
    expect(runCron('{"status":"completed","totals":{"failed":0}}').status).toBe(0);
  });
});

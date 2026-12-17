"""Kontrola harmonogramu w trybie odczytu. Naprawa wymaga jawnego włączenia."""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

WARSAW = ZoneInfo("Europe/Warsaw")
GAMES = {"lotto", "lotto_plus", "mini_lotto", "eurojackpot", "kaskada", "keno",
         "multi_multi", "ekstra_pensja", "ekstra_premia", "szybkie_600"}
SQL = """
BEGIN READ ONLY;
SET LOCAL statement_timeout = '20s';
SET LOCAL lock_timeout = '2s';
WITH jobs AS (
  SELECT DISTINCT ON (game_id,job_type) game_id,job_type,status,created_at
  FROM public.draw_sync_jobs WHERE created_at > now()-interval '36 hours'
  ORDER BY game_id,job_type,created_at DESC,id DESC
), gaps AS (
  SELECT g.key, (r->>'missing_draws')::int AS missing, r->>'last_missing' AS slot,
    (r->>'schedule_count') IS NOT NULL AS scheduled,
    (SELECT max(created_at) > now()-interval '1 hour' FROM jobs
       WHERE game_id=g.id AND job_type='results_sync') AS recent
  FROM jsonb_array_elements(public.check_draw_schedule_gaps(now()-interval '35 minutes')) r
  JOIN public.draw_games g ON g.id=(r->>'game_id')::uuid WHERE g.is_active
)
SELECT json_build_object(
 'games', (SELECT json_agg(gaps ORDER BY slot,key) FROM gaps),
 'busy', EXISTS(SELECT FROM public.draw_sync_jobs WHERE status IN ('running','pending')
                  AND created_at>now()-interval '2 hours'),
 'errors', (SELECT count(*) FROM jobs WHERE status='failed' OR
               (status IN ('running','pending') AND created_at<now()-interval '1 hour'))
);
COMMIT;
"""


def snapshot(compose):
    result = subprocess.run([*compose, "exec", "-T", "db", "psql", "-XqAt", "-U",
                             "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
                            input=SQL, text=True, capture_output=True, check=True, timeout=40)
    return json.loads(result.stdout)


def problems(report):
    issues = []
    if not report["games"]:
        raise ValueError("Brak raportu")
    for row in report["games"]:
        key = row["key"]
        if key not in GAMES or not row["scheduled"]:
            issues.append("brak obsługi harmonogramu")
        elif row["missing"]:
            slot = datetime.strptime(row["slot"], "%Y-%m-%d %H:%M")
            issues.append(f"{key} luki={row['missing']} ostatnia={slot:%Y-%m-%d %H:%M}")
        if key in ("keno", "szybkie_600") and not row["recent"]:
            issues.append(f"{key} brak pracy od godziny")
    if report["errors"]:
        issues.append(f"błędy lub zawieszone zadania={report['errors']}")
    return issues


def choose(report, now, state):
    # Pozostaw czas na zaplanowane synchronizacje dzienne i nocne.
    t = now.strftime("%H:%M")
    if report["busy"] or any(a <= t <= b for a, b in (
            ("03:00", "04:10"), ("14:10", "14:25"), ("22:25", "22:40"))):
        return None
    for row in report["games"]:
        key = row["key"]
        if not (key in GAMES and row["scheduled"] and row["missing"]):
            continue
        day = datetime.strptime(row["slot"], "%Y-%m-%d %H:%M").date()
        if (now.date() - day).days not in (0, 1):
            continue
        token = f"{day}/{key}"
        count, last = state.get(token, [0, 0])
        if count < 2 and now.timestamp() - last >= 1800:
            return token
    return None


def retry(compose, token):
    day, key = token.split("/")
    flags = ["CRON_ONCE=true", f"GAME_KEYS={key}", f"RETRY_DAY={day}",
             "DO_PRIZES=0", "DO_JACKPOTS=0", "DO_HIGHEST_WINS=0"]
    args = [item for flag in flags for item in ("-e", "DRAW_SYNC_" + flag)]
    subprocess.run([*compose, "exec", "-T", *args, "draws-sync-day", "bash",
                    "/app/deploy/scripts/sync-draws-cron.sh"], capture_output=True,
                   check=True, timeout=150)


def monitor(compose, path, enabled):
    report = snapshot(compose)
    issues = problems(report)
    if not enabled or not issues:
        return issues
    now = datetime.now(WARSAW)
    state = json.loads(path.read_text()) if path.exists() else {}
    token = choose(report, now, state)
    if token:
        # Zapis przed wywołaniem API ogranicza próby również po awarii lub timeout.
        cutoff = str(now.date() - timedelta(days=1))
        state = {k: v for k, v in state.items() if k[:10] >= cutoff}
        state[token] = [state.get(token, [0])[0]+1, int(now.timestamp())]
        with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
            json.dump(state, tmp)
        os.replace(tmp.name, path)
        try:
            retry(compose, token)
        except subprocess.SubprocessError:
            return issues + ["nieudana próba " + token]
        issues = problems(snapshot(compose))
        print("Ponowiono synchronizację", token)
    return issues


def main():
    root = Path(__file__).resolve().parents[3]
    enabled = sys.argv[1] == "true"
    if sys.argv[1] not in ("true", "false"):
        raise ValueError
    with (root / ".git/predikta-release.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Kontrola odroczona na czas trwającej operacji")
            return 0
        issues = monitor(sys.argv[2:], root / ".runtime/draw-retries.json", enabled)
    if issues:
        print(", ".join(issues))
    return int(bool(issues))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        print("Nie udało się sprawdzić synchronizacji losowań")
        sys.exit(1)

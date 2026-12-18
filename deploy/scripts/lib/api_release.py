"""Publikacja API samodzielnie lub z WWW pod blokadą release-verified.sh."""
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time

import expand_release
import web_release as web
from web_release import inside, output, require

WEB = "predikta-admincore-web-1"
API = "predikta-admincore-api-1"
DB = "predikta-db-1"
NETWORK = "predikta_internal"
CONF = "/etc/nginx/conf.d/default.conf"
SOURCE = Path("deploy/nginx/default.conf")
ENV = Path("deploy/.env")
JOURNAL = Path(".runtime/releases/api.pending")
READY = "ready"
BASE = "https://predikta.pl"
SERVICE = "admincore-api"
PREFIX = "predikta-api-stage-"


def tag(sha):
    require(re.fullmatch("[a-f0-9]{40}", sha), "Nieprawidłowa wersja API")
    return "predikta-api:" + sha


def image_id(sha):
    return output("docker", "image", "inspect", "-f", "{{.Id}}", tag(sha)).decode().strip()


def inspect(name, fmt):
    return output("docker", "inspect", "-f", fmt, name).decode().strip()


def exists(name):
    return bool(output("docker", "ps", "-aq", "--filter", "name=^/" + name + "$").strip())


def config(source, host):
    require(host in (SERVICE, API) or re.fullmatch(PREFIX + "[a-f0-9]{16}", host), "Obcy upstream API")
    origin = b"proxy_pass http://admincore-api:8787;"
    require(source.count(origin) == 6, "Nieoczekiwany układ tras API")
    return source.replace(origin, f"proxy_pass http://{host}:8787;".encode())


def request(host, path, head=False):
    args = ["curl", "-fsS", "--max-time", "10"]
    if head:
        args.append("-I")
    if host:
        return inside(host, *args, "http://127.0.0.1:8787/api/" + path)
    return output(*args, BASE + "/api/" + path)


def probe(host, sha):
    health = json.loads(request(host, "health"))
    require(health.get("status") == "ok" and health.get("commit") == sha, "Niewłaściwa wersja API")
    require(json.loads(request(host, "bootstrap/status")).get("status") == READY, "API niegotowe")
    match = re.search(rb"(?im)^x-predikta-instance: ([a-f0-9-]{36})\r?$", request(host, "health", True))
    return match[1] if match else None


def ready(host, sha, expected=None):
    for attempt in range(25):
        try:
            instance = probe(host, sha)
            require(expected is None or instance == expected, "Niewłaściwa instancja API")
            return instance
        except (RuntimeError, ValueError, subprocess.SubprocessError):
            if attempt == 24:
                raise
            time.sleep(1)


def route(stage, host, sha, instance):
    source = SOURCE.read_bytes()
    before = inside(WEB, "cat", CONF)
    require(before in [config(source, name) for name in (SERVICE, stage, API)], "Konflikt konfiguracji Nginx")
    after = config(source, host)
    # Po odtworzeniu kontenera jego adres IP może być inny nawet przy tej samej nazwie.
    inside(WEB, "sh", "-ec", """
        conf=/etc/nginx/conf.d/default.conf
        cp "$conf" "$conf.api-previous"
        trap 'mv -f "$conf.api-previous" "$conf"' EXIT
        cat > "$conf.api-next"
        mv -f "$conf.api-next" "$conf"
        nginx -t
        nginx -s reload
        trap - EXIT
        rm "$conf.api-previous"
    """, data=after)
    ready(None, sha, instance)


def jobs_since(start):
    require(re.fullmatch(r"[0-9T.:Z-]{20,35}", start), "Nieprawidłowy czas uruchomienia")
    sql = f"""
        select exists (
          select 1 from public.migration_jobs where status='running'
          union all select 1 from public.restore_jobs where status in ('running','queued')
          union all select 1 from public.draw_sync_jobs where status='running'
            and created_at >= '{start}'::timestamptz - interval '5 seconds'
        )"""
    answer = output("docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=5000",
                    DB, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-c", sql)
    require(answer.strip() in (b"t", b"f"), "Brak statusu zadań API")
    return answer.strip() == b"t"


def drain(name):
    start = inspect(name, "{{.State.StartedAt}}")
    quiet = 0
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        busy = inside(name, "awk", '$2 ~ /:2253$/ && $4 != "0A" && $4 != "06" {n++} END {print n+0}',
                      "/proc/net/tcp", "/proc/net/tcp6")
        quiet = quiet + 1 if busy.strip() == b"0" and not jobs_since(start) else 0
        if quiet >= 2:
            return
        time.sleep(1)
    raise RuntimeError("API nadal obsługuje żądania lub zadania")


def settings(old, new, frontend=None):
    changes = [("ADMINCORE_API_IMAGE", tag(old), tag(new)), ("ADMINCORE_GIT_SHA", old, new)]
    if frontend:
        changes.append(("ADMINCORE_WEB_IMAGE", *frontend))
    web.save_settings(ENV, changes)


def compose_api(compose, sha, expected, *args):
    require(image_id(sha) == expected, "Zmiana obrazu API")
    env = {**os.environ, "ADMINCORE_API_IMAGE": tag(sha), "ADMINCORE_GIT_SHA": sha}
    subprocess.run([*compose, *args, SERVICE], check=True, env=env, timeout=330)


def replace(compose, sha, expected):
    compose_api(compose, sha, expected, "up", "-d", "--no-deps", "--no-build", "--pull", "never",
                "--timeout", "90", "--wait", "--wait-timeout", "180")
    require(inspect(API, "{{.Image}}") == expected, "Niewłaściwy obraz API")
    return ready(API, sha)


def cleanup(stage, sha, expected):
    require(inspect(API, "{{.Image}}") == expected, "Niezgodny obraz przy zamykaniu wydania")
    instance = ready(API, sha)
    route(stage, API, sha, instance)
    if exists(stage):
        if inspect(stage, "{{.State.Running}}") == "true":
            drain(stage)
            output("docker", "stop", "-t", "90", stage, timeout=110)
        output("docker", "rm", stage)
    route(stage, SERVICE, sha, instance)


def finish(stage, sha, expected, frontend, committed):
    cleanup(stage, sha, expected)
    if frontend:
        record, old_id, new_id = frontend
        cid, old, new, previous, manifest, _ = record
        ref, image, target = (new, new_id, "release-" + sha) if committed else (old, old_id, previous)
        lines = ENV.read_text().splitlines()
        for setting in ("ADMINCORE_WEB_IMAGE=" + ref, "ADMINCORE_API_IMAGE=" + tag(sha), "ADMINCORE_GIT_SHA=" + sha):
            require(setting in lines, "Konflikt konfiguracji wydania")
        require(web.tagged(ref) == image and web.identity()[0] == cid, "Konflikt obrazu WWW")
        site = web.read_site(image)
        web.check_current(cid, target, site)
        web.probe(site, sha)
    JOURNAL.unlink()


def recover(compose):
    if not JOURNAL.exists():
        return
    saved = json.loads(JOURNAL.read_text())
    # Dzienniki sprzed wprowadzenia wspólnych wydań zawierają sześć pól.
    require(len(saved) in (6, 7), "Nieprawidłowy dziennik API")
    stage, old, new, previous, candidate, manifest = saved[:6]
    frontend = saved[6] if len(saved) == 7 else None
    if frontend:
        record, old_id, new_id = frontend
        require(record[4:] == [manifest, old] and web.revision(record[2]) == new, "Konflikt dziennika WWW")
    require(re.fullmatch(PREFIX + "[a-f0-9]{16}", stage), "Nieznana instancja tymczasowa")
    if exists(stage):
        require(inspect(stage, "{{.Image}}") == candidate, "Obca instancja tymczasowa")
    if Path(manifest + ".verified").exists():
        finish(stage, new, candidate, frontend, True)
        return
    if frontend:
        require(web.tagged(record[1]) == old_id, "Konflikt poprzedniego obrazu WWW")
        web.rollback_site(record)
    print("Przywracanie poprzedniej wersji API", flush=True)
    if not exists(API) or inspect(API, "{{.Image}} {{.State.Running}}") != previous + " true":
        if exists(stage) and inspect(stage, "{{.State.Running}}") == "true":
            route(stage, stage, new, ready(stage, new))
        if exists(API) and inspect(API, "{{.State.Running}}") == "true":
            require(inspect(API, "{{.Image}}") == candidate, "Obcy kontener API")
            drain(API)
        replace(compose, old, previous)
    if ("ADMINCORE_GIT_SHA=" + new) in ENV.read_text().splitlines():
        settings(new, old, (record[2], record[1]) if frontend else None)
    finish(stage, old, previous, frontend, False)


def publish(compose, old, new, previous, candidate, manifest, www=None, expansion=None):
    stage = PREFIX + os.urandom(8).hex()
    require(not JOURNAL.exists() and not exists(stage) and not Path(manifest + ".verified").exists(),
            "Niezamknięte wydanie API")
    require(inside(WEB, "cat", CONF) == SOURCE.read_bytes(), "Konflikt konfiguracji Nginx")
    require(inspect(API, "{{.Image}}") == previous and image_id(old) == previous, "Konflikt obrazu API")
    require(probe(API, old) == probe(None, old), "Niezgodna trasa produkcyjna")
    frontend = None
    if www:
        old_ref, new_ref, old_id, new_id, evidence = www
        require(web.revision(new_ref) == new, "Różne wersje kandydata")
        record, before, after, contracts = web.stage_site(old, *www, manifest)
        frontend = (record, old_id, new_id)
    else:
        html = inside(WEB, "cat", web.ROOT + "/current/index.html")
        contracts = {web.contract(html, legacy=True)}
    pending = JOURNAL.with_suffix(".tmp")
    pending.write_text(json.dumps([stage, old, new, previous, candidate, manifest, frontend]))
    os.replace(pending, JOURNAL)
    try:
        compose_api(compose, new, candidate, "run", "-d", "--no-deps", "--pull", "never", "--name", stage)
        require(inspect(stage, "{{.Image}}") == candidate, "Nieprawidłowa instancja tymczasowa")
        instance = ready(stage, new)
        require(instance, "Brak identyfikatora procesu")
        web.compatible(request(stage, "health", True), contracts)
        if expansion:
            # Najpierw gotowość nowego procesu. Stary nadal obsługuje ruch podczas DDL.
            expand_release.run("expand", expansion, compose, manifest + ".candidate")
            ready(API, old)
            ready(stage, new, instance)
        # Dopiero rozgrzana instancja może obsłużyć również klientów wewnętrznych (cron).
        output("docker", "network", "disconnect", NETWORK, stage)
        output("docker", "network", "connect", "--alias", SERVICE, NETWORK, stage)
        output("docker", "update", "--restart", "unless-stopped", stage)
        ready(stage, new, instance)
        route(stage, stage, new, instance)
        drain(API)
        primary = replace(compose, new, candidate)
        require(primary and primary != instance, "Nie potwierdzono nowego procesu API")
        route(stage, API, new, primary)
        web.compatible(request(None, "health", True), contracts)
        if frontend:
            web.probe(before, new)
            require(web.tagged(new_ref) == new_id and web.active(record[0]) == record[3],
                    "Konflikt przed aktywacją WWW")
            web.activate(record[0], new_ref, new, after)
        else:
            subprocess.run(["bash", "deploy/scripts/smoke-test.sh"], check=True, timeout=180)
        settings(old, new, (old_ref, new_ref) if frontend else None)
        os.replace(manifest + ".candidate", manifest + ".verified")
    except BaseException:
        recover(compose)
        raise
    finish(stage, new, candidate, frontend, True)


if __name__ == "__main__":
    def interrupted(*_):
        raise SystemExit(143)

    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    action, *args = sys.argv[1:]
    proof = None
    if action in ("expand-api", "expand-app"):
        proof, *args = args
        action = action.removeprefix("expand-")
    if action == "recover":
        recover(args)
    elif action == "app":
        publish(args[10:], *args[:5], www=args[5:10], expansion=proof)
    elif action in ("publish", "api"):
        publish(args[5:], *args[:5], expansion=proof)
    else:
        raise SystemExit("Nieznany tryb wdrożenia API")

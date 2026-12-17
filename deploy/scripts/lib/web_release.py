"""Wymiana wyłącznie WWW Predikty. Uruchamiać pod blokadą release-verified.sh."""
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time

CADDY = "caddy"
CANONICAL = "predikta-admincore-web-1"
INTERNAL, PROXY = "predikta_internal", "proxy"
SITES = ({"predikta.pl", "www.predikta.pl"}, {"preview.predikta.pl"})
SERVERS = "/config/apps/http/servers"
ROOT = "/usr/share/nginx/html"
ENV = Path("deploy/.env")


# Porównanie z wersją WWW uwzględnia kolejne wydania bez wymiany serwera.
OPERATIONS = {
    ".github/workflows/ci.yml", "scripts/test-ci-root-owned.sh", "scripts/test-operations.py",
    "scripts/draw-repair/compare-history.py", "deploy/scripts/release-verified.sh",
    "deploy/scripts/lib/web_release.py", "deploy/scripts/check-stack-health.sh",
    "deploy/scripts/lib/draw_watch.py", "deploy/scripts/backup-cron.sh",
    "deploy/scripts/sync-draws-cron.sh", "deploy/scripts/s3-backup-sync.mjs",
    "deploy/scripts/lib/backup_retention.py", "deploy/scripts/lib/restore-drill-bundle.manifest.json",
}


def scope(paths):
    mode = "ops"
    for path in paths:
        if path in OPERATIONS or path.startswith(("docs/", "src/test/", "e2e/")):
            continue
        # Ten moduł jest też kopiowany do obrazu API przez Dockerfile.api.
        if path == "src/features/domains/draws/calendar.ts":
            return "full"
        if path.startswith(("src/", "public/")) or path in ("index.html", "Dockerfile.web"):
            mode = "web"
        else:
            return "full"
    return mode


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def output(*args, data=None, timeout=60):
    return subprocess.run(args, input=data, stdout=subprocess.PIPE, check=True, timeout=timeout).stdout


def admin(path, target=None, etag=None):
    cmd = ["docker", "exec", "-i", CADDY, "curl", "-fsSi", "--max-time", "25",
           "http://localhost:2019" + path]
    if target is not None:
        require(etag and etag.startswith('"' + SERVERS + ' '), "Brak ETag konfiguracji")
        cmd += ["-X", "PATCH", "-H", "Content-Type: application/json", "-H", "If-Match: " + etag,
                "--data-binary", "@-"]
        output(*cmd, data=json.dumps(target).encode())
        return
    headers, body = output(*cmd, data=b"").split(b"\r\n\r\n", 1)
    match = re.search(rb'(?im)^etag: ("[^"\r\n]+")', headers)
    require(match, "Caddy nie zwrócił ETag")
    return json.loads(body), match[1].decode()


def upstreams(node, path):
    if isinstance(node, list):
        for i, child in enumerate(node):
            yield from upstreams(child, f"{path}/{i}")
    elif isinstance(node, dict):
        if node.get("handler") == "reverse_proxy":
            pool = node.get("upstreams", [])
            require(len(pool) == 1 and set(pool[0]) == {"dial"}, "Niejednoznaczny upstream")
            yield path + "/upstreams/0/dial", pool[0]["dial"]
        for key in ("handle", "routes"):
            yield from upstreams(node.get(key), path + "/" + key)


def routes(servers):
    found = {}
    for server, config in servers.items():
        for i, route in enumerate(config.get("routes", [])):
            match = route.get("match", [])
            if len(match) != 1 or set(match[0]) != {"host"}:
                continue
            for site, hosts in enumerate(SITES):
                if set(match[0]["host"]) == hosts:
                    require(re.fullmatch(r"[a-zA-Z0-9_-]+", server), "Nieprawidłowa nazwa serwera")
                    pools = list(upstreams(route, f"{SERVERS}/{server}/routes/{i}"))
                    require(site not in found and len(pools) == 1, "Niejednoznaczna trasa WWW")
                    found[site] = pools[0]
    require(len(found) == len(SITES), "Nie znaleziono wszystkich tras Predikty")
    return [found[i] for i in range(len(SITES))]


def switch(source, target):
    # ETag całego drzewa chroni również przed zmianą kolejności tras między GET a PATCH.
    for i in range(len(SITES) + 1):
        servers, tag = admin(SERVERS)
        current = routes(servers)
        require(all(addr in (source, target) for _, addr in current), "Obca zmiana trasy WWW")
        pending = [path for path, addr in current if addr != target]
        if not pending:
            return
        require(i < len(SITES), "Nie udało się potwierdzić przełączenia")
        admin(pending[0], target, tag)


def image_id(ref):
    return output("docker", "image", "inspect", "-f", "{{.Id}}", ref).decode().strip()


def check_image(name, expected):
    actual = output("docker", "inspect", "-f", "{{.State.Running}} {{.Image}}", name)
    require(actual.strip() == f"true {expected}".encode(), "Niezgodny obraz WWW")


def fetch(host, path):
    if host:
        return output("docker", "exec", CADDY, "curl", "-fsS", "--max-time", "12",
                      "-H", "Host: predikta.pl", "http://" + host + path)
    return output("curl", "-fsS", "--max-time", "15", "https://predikta.pl" + path)


def probe(host, api, index):
    require(fetch(host, "/") == index, "Niezgodny index.html")
    entry = re.search(rb'src="(/assets/index-[\w-]+\.js)"', index)
    require(entry and fetch(host, entry[1].decode()), "Brak skryptu startowego")
    status = json.loads(fetch(host, "/api/health"))
    require(status.get("status") == "ok" and status.get("commit") == api, "Niezgodna wersja API")


def document(name):
    return output("docker", "exec", name, "cat", ROOT + "/index.html")


def save_web_image(old, new):
    require(ENV.is_file() and not ENV.is_symlink(), "Nieprawidłowy plik konfiguracji")
    before = ENV.read_bytes()
    after, count = re.subn(rb"^ADMINCORE_WEB_IMAGE=" + re.escape(old.encode()) + rb"$",
                           b"ADMINCORE_WEB_IMAGE=" + new.encode(), before, flags=re.M)
    require(count == 1, "Zmiana konfiguracji WWW w trakcie publikacji")
    meta = ENV.stat()
    with tempfile.NamedTemporaryFile(dir=ENV.parent, delete=False) as tmp:
        try:
            os.fchown(tmp.fileno(), meta.st_uid, meta.st_gid)
            tmp.write(after)
            tmp.flush()
            os.fsync(tmp.fileno())
            require(ENV.read_bytes() == before, "Konflikt zapisu konfiguracji")
            os.replace(tmp.name, ENV)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def replace(compose, ref, expected, index, api):
    require(image_id(ref) == expected, "Zmieniła się etykieta obrazu")
    subprocess.run([*compose, "up", "-d", "--no-deps", "--no-build", "--pull", "never",
                    "--wait", "--wait-timeout", "120", "admincore-web"],
                   env={**os.environ, "ADMINCORE_WEB_IMAGE": ref}, check=True, timeout=210)
    check_image(CANONICAL, expected)
    probe(CANONICAL, api, index)


def publish(compose, api, old, new, previous_id, candidate_id, shadow):
    stable, temporary = CANONICAL + ":80", shadow + ":80"
    check_image(CANONICAL, previous_id)
    check_image(shadow, candidate_id)
    before, after = document(CANONICAL), document(shadow)
    for attempt in range(5):
        try:
            probe(shadow, api, after)
            break
        except subprocess.CalledProcessError:
            if attempt == 4:
                raise
            time.sleep(2)
    probe(None, api, before)
    switch(stable, stable)
    replacing = False
    try:
        switch(stable, temporary)
        probe(None, api, after)
        replacing = True
        replace(compose, new, candidate_id, after, api)
        switch(temporary, stable)
        probe(None, api, after)
        subprocess.run(["bash", "deploy/scripts/smoke-test.sh"], check=True, timeout=180)
        save_web_image(old, new)
    except BaseException:
        print("Wycofywanie WWW", flush=True)
        if replacing:
            switch(stable, temporary)
            replace(compose, old, previous_id, before, api)
        switch(temporary, stable)
        probe(None, api, before)
        raise


def release(compose, api, old, new, previous_id, candidate_id):
    shadow = "predikta-web-stage-" + os.urandom(8).hex()
    print("Kontener przejściowy:", shadow, flush=True)
    cid = output("docker", "create", "--name", shadow, "--network", INTERNAL,
                 "--restart", "unless-stopped", "--cap-drop", "ALL", "--cap-add", "CHOWN",
                 "--cap-add", "SETUID", "--cap-add", "SETGID", "--security-opt", "no-new-privileges",
                 candidate_id).decode().strip()
    published = False
    try:
        output("docker", "network", "connect", PROXY, cid)
        output("docker", "start", cid)
        publish(compose, api, old, new, previous_id, candidate_id, shadow)
        published = True
    finally:
        # Gdy zawiodło przywrócenie trasy, nie odcinaj ruchu od działającego kontenera.
        try:
            if published or all(addr == CANONICAL + ":80" for _, addr in routes(admin(SERVERS)[0])):
                output("docker", "rm", "-f", cid)
            else:
                print("Pozostawiono kontener obsługujący ruch:", shadow, flush=True)
        except Exception:
            print("::warning::Sprawdź kontener przejściowy " + shadow, flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "scope":
        diff = output("git", "diff", "--no-renames", "--name-only", "-z", *sys.argv[2:4], "--")
        print(scope(os.fsdecode(path) for path in diff.split(b"\0") if path))
        sys.exit(0)

    def interrupted(*_):
        raise SystemExit(143)

    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    release(sys.argv[6:], *sys.argv[1:6])

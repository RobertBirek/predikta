"""Publikacja WWW Predikty. Uruchamiać pod blokadą release-verified.sh."""
import hashlib
import io
import json
import tarfile
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass

CANONICAL = "predikta-admincore-web-1"
ROOT = "/usr/share/nginx"
CONF = "/etc/nginx/conf.d/default.conf"
ENV = Path("deploy/.env")
NGINX = "deploy/nginx/default.conf"
LINK = b"RUN ln -s html /usr/share/nginx/current\n"
OLD_ROOT = b"  root /usr/share/nginx/html;"
NEW_ROOT = b"  root /usr/share/nginx/current;"


# Porównanie od ostatniego wydania API lub WWW.
OPERATIONS = {
    "deploy/scripts/lib/expand_release.py", "scripts/test-postgres.sh", "scripts/test-expand.py",
    ".github/workflows/ci.yml", "scripts/test-ci-root-owned.sh", "scripts/test-operations.py",
    "scripts/draw-repair/compare-history.py", "deploy/scripts/release-verified.sh",
    "deploy/scripts/lib/web_release.py", "deploy/scripts/lib/api_release.py", "deploy/scripts/check-stack-health.sh",
    "deploy/scripts/lib/draw_watch.py", "deploy/scripts/backup-cron.sh",
    "deploy/scripts/sync-draws-cron.sh", "deploy/scripts/s3-backup-sync.mjs",
    "deploy/scripts/lib/backup_retention.py", "deploy/scripts/lib/restore-drill-bundle.manifest.json",
}


SHARED_DRAWS = {f"src/features/domains/draws/{name}.ts" for name in (
    "calendar", "halves", "experiment", "selection", "stats", "utils",
    "wallet", "ticketPrizes", "ticketChecks", "ticketLimits",
)}


def scope(paths, bootstrap=False):
    paths = set(paths)
    expansions = {p for p in paths if re.match(r"supabase/migrations/[0-9]+_expand_", p)}
    if expansions:
        other = scope(paths - expansions, bootstrap)
        require(not bootstrap and other != "full", "Wydziel rozszerzenie schematu do osobnego wydania")
        return "expand-app" if other in ("web", "app") else "expand-api"
    changes = set()
    for path in paths:
        if path in OPERATIONS or path.startswith(("docs/", "src/test/", "e2e/")):
            continue
        # Te moduły są też kopiowane do obrazu API przez Dockerfile.api.
        if path == "src/lib/adult.ts" or path in SHARED_DRAWS:
            changes.update(("web", "api"))
        elif path.startswith(("src/", "public/")) or path == "index.html" or (bootstrap and path in (NGINX, "Dockerfile.web")):
            changes.add("web")
        elif path.startswith("server/") and path.endswith(".ts") and not path.startswith("server/backups/"):
            changes.add("api")
        else:
            return "full"
    if len(changes) == 2:
        return "full" if bootstrap else "app"
    return changes.pop() if changes else "ops"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def output(*args, data=None, timeout=60):
    return subprocess.run(args, input=data, stdout=subprocess.PIPE, check=True, timeout=timeout).stdout


def bootstrap_change(before, after, docker_before, docker_after):
    # Wyjątek tylko dla pierwszego przejścia. Pozostałe zmiany serwera wymagają pełnego obrazu.
    marker = b"COPY --from=builder /app/dist /usr/share/nginx/html\n"
    return (before.count(OLD_ROOT) == 1 and before.replace(OLD_ROOT, NEW_ROOT) == after
            and docker_before.count(marker) == 1 and LINK not in docker_before
            and docker_before.replace(marker, marker + LINK) == docker_after)


def classify(old, new):
    diff = output("git", "diff", "--no-renames", "--name-only", "-z", old, new, "--")
    paths = {os.fsdecode(p) for p in diff.split(b"\0") if p}
    first = {NGINX, "Dockerfile.web"} <= paths and bootstrap_change(*(
        output("git", "show", rev + ":" + path)
        for path in (NGINX, "Dockerfile.web") for rev in (old, new)))
    return scope(paths, first)


def inside(cid, *args, data=None):
    return output("docker", "exec", "-i", cid, *args, data=data or b"")


def identity():
    state = output("docker", "inspect", "-f", "{{.State.Running}} {{.Id}} {{.Image}}", CANONICAL)
    running, cid, image = state.decode().split()
    require(running == "true", "Nginx nie działa")
    return cid, image


def revision(ref):
    require(re.fullmatch("predikta-web:[a-f0-9]{40}", ref), "Nieprawidłowy tag WWW")
    return ref.split(":")[1]


def digest(data):
    return hashlib.sha256(data).hexdigest()


@dataclass
class Site:
    files: dict
    assets: set
    config: bytes

    def __post_init__(self):
        match = re.search(rb'src="/(assets/index-[\w-]+\.js)"', self.files["index.html"])
        require(match and self.assets and self.assets <= self.files.keys(), "Niepełny obraz WWW")
        self.entry = match[1].decode()
        require(self.entry in self.assets and self.files[self.entry], "Brak skryptu startowego")

    def keeps(self, old):
        require(all(self.files.get(f) == old.files[f] for f in old.assets),
                "Brak lub zmiana zasobów poprzedniej wersji")

    def archive(self):
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w") as tar:
            for name, data in self.files.items():
                member = tarfile.TarInfo(name)
                member.size = len(data)
                member.mode = 0o644
                tar.addfile(member, io.BytesIO(data))
        return buf.getvalue()

    def verify(self, cid, folder):
        actual = inside(cid, "sh", "-ec", """
            cd "$1"
            test -z "$(find . ! -type f ! -type d -print)"
            find . -type f -print0 | xargs -0 sha256sum
        """, "verify", ROOT + "/" + folder)
        expected = [digest(data) + "  ./" + name for name, data in self.files.items()]
        require(sorted(actual.decode().splitlines()) == sorted(expected), "Niezgodne pliki WWW")


def read_site(image):
    raw = output("docker", "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL",
                 "--entrypoint", "tar", image, "-cf", "-", "-C", "/", CONF[1:], "opt/web-assets.txt",
                 ROOT[1:] + "/html", timeout=120)
    files = {}
    prefix = ROOT[1:] + "/html/"
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        config = tar.extractfile(CONF[1:]).read()
        assets = set(tar.extractfile("opt/web-assets.txt").read().decode().splitlines())
        for member in tar:
            if member.isdir() or not member.name.startswith(prefix):
                continue
            name = member.name[len(prefix):]
            require(member.isfile() and name not in files and not name.startswith("/")
                    and not set(name.split("/")) & {"", ".", ".."}
                    and not re.search(r"[\\\x00-\x1f]", name), "Nieprawidłowa ścieżka WWW")
            files[name] = tar.extractfile(member).read()
    return Site(files, assets, config)


def active(cid):
    target = inside(cid, "sh", "-ec", """
        cd /usr/share/nginx
        if test -L current; then readlink current; else test ! -e current; echo html; fi
    """).decode().strip()
    require(target == "html" or re.fullmatch("release-[a-f0-9]{40}", target), "Obcy katalog WWW")
    return target


def verified(ref, image, evidence):
    cid, runtime = identity()
    folder = active(cid)
    if folder == "html":
        require(image == runtime, "Niezgodny obraz bazowy")
    else:
        require(folder == "release-" + revision(ref), "Inny aktywny katalog")
        proof = Path(evidence).with_suffix(".runtime")
        require(proof.read_text().strip() == runtime and
                f"{digest(proof.read_bytes())}  {proof}" in Path(evidence).read_text().splitlines(),
                "Brak potwierdzenia obrazu Nginx")
    site = read_site(image)
    site.verify(cid, folder)
    config = inside(cid, "cat", CONF)
    require(config == site.config or (folder == "html" and config == site.config.replace(OLD_ROOT, NEW_ROOT)),
            "Niezgodna konfiguracja Nginx")
    return cid, runtime, folder, site


def prepare(cid, config):
    # Jednorazowe przejście starszego kontenera. Dowiązanie początkowo wskazuje te same pliki.
    current = inside(cid, "cat", CONF)
    require(config.count(NEW_ROOT) == 1 and config == Path(NGINX).read_bytes(), "Niezgodny root Nginx")
    if current == config:
        inside(cid, "test", "-L", ROOT + "/current")
        return
    require(current.count(OLD_ROOT) == 1 and current.replace(OLD_ROOT, NEW_ROOT) == config
            and active(cid) == "html", "Zmiana Nginx wymaga pełnego wdrożenia")
    inside(cid, "sh", "-ec", """
        cd /usr/share/nginx
        test -L current || ln -s html current
        conf=/etc/nginx/conf.d/default.conf
        cp "$conf" "$conf.previous"
        trap 'mv -f "$conf.previous" "$conf"' EXIT
        cat > "$conf.next"
        mv -f "$conf.next" "$conf"
        nginx -t
        nginx -s reload
        trap - EXIT
        rm "$conf.previous"
    """, data=config)


def switch(cid, folder):
    require(folder == "html" or re.fullmatch("release-[a-f0-9]{40}", folder), "Nieprawidłowy cel")
    inside(cid, "sh", "-ec", """
        cd /usr/share/nginx
        test -f "$1/index.html"
        ln -s "$1" "$2"
        mv -Tf "$2" current
    """, "switch", folder, ".next-" + os.urandom(8).hex())
    require(active(cid) == folder, "Błąd przełączenia WWW")


def probe(site, api):
    def fetch(path):
        return output("curl", "-fsS", "--max-time", "15", "https://predikta.pl/" + path)
    require(fetch("") == site.files["index.html"], "Niezgodny index.html")
    require(fetch(site.entry) == site.files[site.entry], "Niezgodny skrypt startowy")
    health = json.loads(fetch("api/health"))
    require(health.get("status") == "ok" and health.get("commit") == api, "Niezgodna wersja API")


def contract(html, legacy=False):
    key = b'predikta-api-contract'
    if legacy and key not in html:
        return b"1"
    match = re.search(rb'<meta name="predikta-api-contract" content="([1-9][0-9]*)"\s*/?>', html)
    require(match and html.count(key) == 1, "Nieprawidłowa deklaracja kontraktu WWW")
    return match[1]


def compatible(headers, required, legacy=False):
    values = re.findall(rb"(?im)^x-predikta-api-contracts: ([^\r\n]*)\r?$", headers)
    if legacy and not values:
        values = [b"1"]
    require(len(values) == 1 and re.fullmatch(rb"[1-9][0-9]*(?:, *[1-9][0-9]*)*", values[0]),
            "Brak poprawnej listy kontraktów API")
    require(required <= set(values[0].replace(b" ", b"").split(b",")), "Niezgodne kontrakty WWW i API")


def save_web_image(old, new):
    save_settings(ENV, [("ADMINCORE_WEB_IMAGE", old, new)])


def save_settings(path, changes):
    require(path.is_file() and not path.is_symlink(), "Nieprawidłowy plik konfiguracji")
    before = after = path.read_bytes()
    for key, src, dest in changes:
        pattern = rb"^" + key.encode() + rb"=(.*)$"
        require(re.findall(pattern, after, re.M) == [src.encode()], "Konflikt konfiguracji " + key)
        after = re.sub(pattern, (key + "=" + dest).encode(), after, flags=re.M)
    meta = path.stat()
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        try:
            os.fchown(tmp.fileno(), meta.st_uid, meta.st_gid)
            tmp.write(after)
            tmp.flush()
            os.fsync(tmp.fileno())
            require(path.read_bytes() == before, "Konflikt zapisu konfiguracji")
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


PENDING = Path(".runtime/releases/web.pending")


def tagged(ref):
    revision(ref)
    return output("docker", "image", "inspect", "-f", "{{.Id}}", ref).decode().strip()


def check_current(cid, folder, site):
    require(identity()[0] == cid and active(cid) == folder, "Zmiana kontenera podczas publikacji")
    site.verify(cid, folder)


def rollback_site(record):
    cid, old, new, previous, manifest, api = record
    target = "release-" + revision(new)
    require(previous in ("html", "release-" + revision(old)), "Obcy katalog przy wycofaniu")
    require(identity()[0] == cid and active(cid) in (previous, target), "Konflikt przy wycofaniu")
    print("Przywracanie poprzedniej wersji WWW", flush=True)
    site = read_site(tagged(old))
    site.verify(cid, previous)
    if active(cid) != previous:
        switch(cid, previous)
    return site


def restore(record):
    cid, old, new, previous, manifest, api = record
    if Path(manifest + ".verified").exists():
        require(identity()[0] == cid and active(cid) == "release-" + revision(new),
                "Konflikt potwierdzonego wydania")
    else:
        site = rollback_site(record)
        if ("ADMINCORE_WEB_IMAGE=" + new) in ENV.read_text().splitlines():
            save_web_image(new, old)
        require(("ADMINCORE_WEB_IMAGE=" + old) in ENV.read_text().splitlines(), "Konflikt wersji WWW")
        probe(site, api)
    PENDING.unlink()


def activate(cid, new, api, site):
    target = "release-" + revision(new)
    switch(cid, target)
    probe(site, api)
    subprocess.run(["bash", "deploy/scripts/smoke-test.sh"], check=True, timeout=180)
    check_current(cid, target, site)


def publish(cid, old, new, previous, manifest, api, site):
    record = (cid, old, new, previous, manifest, api)
    require(not PENDING.exists() and not Path(manifest + ".verified").exists(), "Niezamknięte wydanie")
    pending = PENDING.with_suffix(".tmp")
    pending.write_text(json.dumps(record))
    os.replace(pending, PENDING)
    try:
        activate(cid, new, api, site)
        save_web_image(old, new)
        os.replace(manifest + ".candidate", manifest + ".verified")
    except BaseException:
        restore(record)
        raise
    PENDING.unlink()


def stage_site(api, old, new, old_id, new_id, evidence, manifest):
    require(not PENDING.exists() and not Path(manifest + ".verified").exists(), "Niezamknięte wydanie")
    require(old != new and tagged(old) == old_id and tagged(new) == new_id, "Zmiana etykiety obrazu")
    cid, runtime, previous, before = verified(old, old_id, evidence)
    after = read_site(new_id)
    after.keeps(before)
    contracts = {contract(before.files["index.html"], legacy=True), contract(after.files["index.html"])}
    probe(before, api)
    headers = output("curl", "-fsSI", "--max-time", "15", "https://predikta.pl/api/health")
    compatible(headers, contracts, legacy=b"predikta-api-contract" not in before.files["index.html"])
    prepare(cid, after.config)
    target = "release-" + revision(new)
    # Sprzątamy wyłącznie katalogi wcześniejszych wydań, z zachowaniem aktywnego i bazowego.
    inside(cid, "sh", "-ec", """
        cd /usr/share/nginx
        test "$(readlink current)" = "$1"
        for item in release-*; do
            test "$item" != "$1" || continue
            echo "$item" | grep -Eq '^release-[a-f0-9]{40}$' || continue
            rm -rf -- "$item"
        done
        mkdir -m 755 "$2"
        tar -xf - -C "$2"
    """, "stage", previous, target, data=after.archive())
    after.verify(cid, target)
    proof = Path(manifest + ".runtime")
    proof.write_text(runtime + "\n")
    with open(manifest + ".candidate", "a") as out:
        out.write(f"{digest(proof.read_bytes())}  {proof}\n")
    require(tagged(new) == new_id and active(cid) == previous, "Konflikt przed przełączeniem")
    return (cid, old, new, previous, manifest, api), before, after, contracts


def release(api, old, new, old_id, new_id, evidence, manifest):
    record, _, after, _ = stage_site(api, old, new, old_id, new_id, evidence, manifest)
    publish(*record, after)


if __name__ == "__main__":
    def interrupted(*_):
        raise SystemExit(143)

    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    command, *args = sys.argv[1:]
    if command == "scope":
        print(classify(*args))
    elif command == "recover":
        if PENDING.exists():
            restore(json.loads(PENDING.read_text()))
    elif command == "verify":
        verified(*args)
    elif command == "release":
        release(*args)
    else:
        raise SystemExit("Nieznany tryb publikacji")

"""PRED-022 DEV. Czysta ocena syntetycznych danych w pamięci."""

from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
import json
import re

import migration_history as mh


@dataclass(frozen=True, slots=True)
class Review:
    operation: str
    approval_id: str
    attempt: str
    manifest: bytes
    resources: bytes
    selected: str
    state: str
    applied: tuple[mh.Entry, ...]
    pending: tuple[mh.Entry, ...]


@dataclass(frozen=True, slots=True)
class Verdict:
    decision: str
    stage: str
    reason: str
    field: str
    plan: Review | None = None


class Invalid(Exception):
    pass


def require(ok, stage, reason, field):
    if not ok:
        raise Invalid(stage, reason, field)


def identifier(value):
    return type(value) is str and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", value)


def hex_value(value, size=64):
    return (type(value) is str and len(value) == size and value != "0" * size
            and re.fullmatch("[0-9a-f]+", value))


def instant(value):
    return type(value) is datetime and value.tzinfo is UTC and value.fold == 0


def positive(value):
    return type(value) is int and value > 0


def check(value, pattern, stage, path):
    """Schemat lub dokładny wzorzec. Nazwy pól pochodzą tylko ze wzorca."""
    if callable(pattern):
        require(pattern(value), stage, "INVALID", path)
    elif type(pattern) is dict:
        require(type(value) is dict and all(type(k) is str for k in value)
                and value.keys() == pattern.keys(), stage, "FIELDS", path)
        for key, expected in pattern.items():
            check(value[key], expected, stage, path + "." + key)
    elif type(pattern) is list:
        require(type(value) is list and len(value) == len(pattern), stage, "LIST", path)
        for i, expected in enumerate(pattern):
            check(value[i], expected, stage, f"{path}[{i}]")
    else:
        require(type(value) is type(pattern)
                and (type(pattern) is not datetime or instant(value))
                and value == pattern, stage, "MISMATCH", path)


PACKAGE = dict(target=identifier, active=identifier, previous=identifier,
               sha=lambda s: hex_value(s, 40), tree=lambda s: hex_value(s, 40),
               manifest_sha256=hex_value)
INTENT = dict(approval_id=identifier, operator=identifier, role="release_operator",
              attempt=identifier, operation=identifier, package=PACKAGE,
              valid_from=instant, valid_until=instant)
EVIDENCE = dict(state="UNUSED", cut_off=True, fresh=True, exclusive=True, revoked=False,
                used=False, private_staging=False, trusted_cache=True,
                tools_verified=True, tests_complete=True)


def authorize(intent, result, evidence, now):
    check(intent, INTENT, "POLICY", "intent")
    package = intent["package"]
    require(package["active"] != package["previous"], "POLICY", "SAME", "previous")
    require(intent["operation"] in ("UPGRADE", "RECOVER", "ROLLBACK"),
            "POLICY", "MODE", "operation")
    check(result, dict(version=1, decision="ELIGIBLE_FOR_PREFLIGHT",
                       reason="OPERATOR_MATCH", attempt=intent["attempt"], binding=intent),
          "POLICY", "result")
    check(evidence, EVIDENCE, "POLICY", "evidence")
    require(instant(now) and intent["valid_from"] <= now < intent["valid_until"],
            "POLICY", "WINDOW", "now")


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "JSON", "DUPLICATE", "manifest")
        result[key] = value
    return result


def no_number(_):
    raise ValueError


def unsigned(token):
    if token.startswith("-"):
        raise ValueError
    return int(token)


def check_json_depth(text):
    depth = 0
    quoted = escaped = False
    for char in text:
        if quoted:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                quoted = False
        elif char == '"':
            quoted = True
        elif char in "[{":
            depth += 1
            require(depth <= 8, "JSON", "ENCODING", "manifest")
        elif char in "]}":
            depth -= 1


def decode(raw, digest):
    require(type(raw) is bytes and sha256(raw).hexdigest() == digest,
            "JSON", "DIGEST", "manifest_sha256")
    try:
        text = raw.decode("utf-8")
        check_json_depth(text)
        return json.loads(text, object_pairs_hook=unique,
                          parse_constant=no_number, parse_float=no_number, parse_int=unsigned)
    except (ValueError, RecursionError):
        raise Invalid("JSON", "ENCODING", "manifest") from None


WORKERS = ("backup-health-init", "backup-nightly", "draws-sync-nightly",
           "draws-sync-day", "draws-sync-eve", "draws-sync-fast")
IMAGES = ("www", "api", "functions", *WORKERS)
DEPENDENCIES = ("db", "auth", "rest", "realtime", "storage", "imgproxy", "kong",
                "studio", "meta", "analytics", "vector", "supavisor", "base-web",
                "base-api", "base-functions")
SCRIPTS = ("backup-cron", "sync-draws-cron", "backup-health", "backup-auth",
           "worker-token", "backup_retention", "s3-backup-sync", "kong-entrypoint",
           "interpreters", "bundle")
WWW = ("version", "url", "public_key_id", "project_id", "disabled_modules",
       "administrator", "cookie_details")
BUNDLE = dict(images=dict.fromkeys(IMAGES, hex_value),
              dependencies=dict.fromkeys(DEPENDENCIES, hex_value),
              scripts=dict.fromkeys(SCRIPTS, hex_value), www=dict.fromkeys(WWW, hex_value),
              assets=hex_value, proxy=hex_value, compose=hex_value, build=False)


def manifest_check(intent, expected, raw, plan):
    package = intent["package"]
    actual = decode(raw, package["manifest_sha256"])
    require(type(plan) is mh.Plan and type(plan.mode) is str and plan.mode == "UPGRADE",
            "SQL", "MODE", "plan")
    for key, field in (("target", "target"), ("revision", "sha"), ("tree", "tree")):
        check(getattr(plan, key), package[field], "SQL", key)
    require(type(plan.manifest) is tuple and plan.manifest
            and all(type(e) is mh.Entry and type(e.key) is str and hex_value(e.digest)
                    for e in plan.manifest), "SQL", "INVALID", "manifest")
    require(type(plan.required) is int and 0 <= plan.required <= len(plan.manifest),
            "SQL", "INVALID", "required")
    schema = dict(version=1, target=package["target"], sha=package["sha"],
                  tree=package["tree"], active=package["active"], previous=package["previous"],
                  operation=intent["operation"], attempt=intent["attempt"], origin=identifier,
                  run=identifier, ci_attempt=1, platform="linux/amd64", tools=hex_value,
                  tests=hex_value, project=identifier, profile=identifier, network=identifier,
                  scope=identifier, required=plan.required, current=BUNDLE, predecessor=BUNDLE,
                  sql=[dict(key=e.key, digest=e.digest) for e in plan.manifest])
    check(expected, schema, "REFERENCE", "manifest")
    check(actual, expected, "MANIFEST", "manifest")
    scope = expected["scope"]
    require(scope in ("full", "www", "api") and
            (scope == "full" or intent["operation"] == "UPGRADE"),
            "REFERENCE", "SCOPE", "scope")
    if scope != "full":
        old = expected["predecessor"]
        inherited = {**old, "images": old["images"].copy()}
        current = expected["current"]
        for key in (("www",) if scope == "www" else ("api", *WORKERS)):
            inherited["images"][key] = current["images"][key]
        for key in (("www", "assets") if scope == "www" else ("scripts",)):
            inherited[key] = current[key]
        check(current, inherited, "INHERIT", "current")


# Identyfikatory wierszy mapy A. Strefa restore-drill nie jest wejściem wydania.
MOUNTS = {
    "85": ("admincore-api", "data/runtime", "/app/.runtime", "RW"),
    "86": ("admincore-api", "data/runtime-config", "/app/runtime-config", "RW"),
    "87": ("admincore-api", "data/backups", "/app/backups", "RW"),
    "88": ("admincore-api", "data/logs/api", "/app/logs", "RW"),
    "128": ("backup-health-init", "bundle/deploy/scripts/lib/backup-health.sh", "/app/deploy/scripts/lib/backup-health.sh", "RO"),
    "129": ("backup-health-init", "data/backup-health", "/app/ops-logs", "RW"),
    "177": ("backup-nightly", "bundle/deploy/scripts", "/app/deploy/scripts", "RO"),
    "178": ("backup-nightly", "data/backups", "/app/backups", "RO"),
    "179": ("backup-nightly", "data/backup-health", "/app/ops-logs", "RW"),
    "223": ("draws-sync-nightly", "bundle/deploy/scripts", "/app/deploy/scripts", "RO"),
    "264": ("draws-sync-day", "bundle/deploy/scripts", "/app/deploy/scripts", "RO"),
    "305": ("draws-sync-eve", "bundle/deploy/scripts", "/app/deploy/scripts", "RO"),
    "346": ("draws-sync-fast", "bundle/deploy/scripts", "/app/deploy/scripts", "RO"),
    "372": ("kong", "bundle/deploy/supabase/api/kong.yml", "/home/kong/temp.yml", "RO"),
    "373": ("kong", "bundle/deploy/supabase/api/kong-entrypoint.sh", "/home/kong/kong-entrypoint.sh", "RO"),
    "540": ("storage", "data/storage", "/var/lib/storage", "RW"),
    "554": ("imgproxy", "data/storage", "/var/lib/storage", "RW"),
    "589": ("db", "bundle/deploy/supabase/db/realtime.sql", "/docker-entrypoint-initdb.d/migrations/99-realtime.sql", "RO"),
    "590": ("db", "bundle/deploy/supabase/db/webhooks.sql", "/docker-entrypoint-initdb.d/init-scripts/98-webhooks.sql", "RO"),
    "591": ("db", "bundle/deploy/supabase/db/roles.sql", "/docker-entrypoint-initdb.d/init-scripts/99-roles.sql", "RO"),
    "592": ("db", "bundle/deploy/supabase/db/jwt.sql", "/docker-entrypoint-initdb.d/init-scripts/99-jwt.sql", "RO"),
    "593": ("db", "bundle/deploy/supabase/db/_supabase.sql", "/docker-entrypoint-initdb.d/migrations/97-_supabase.sql", "RO"),
    "594": ("db", "bundle/deploy/supabase/db/logs.sql", "/docker-entrypoint-initdb.d/migrations/99-logs.sql", "RO"),
    "595": ("db", "data/postgres", "/var/lib/postgresql/data", "RW"),
    "596": ("db", "data/pgsodium/pgsodium_root.key", "/etc/postgresql-custom/pgsodium_root.key", "RO"),
    "597": ("db", "data/certs/server.crt", "/etc/postgresql-certs/server.crt", "RO"),
    "598": ("db", "data/certs/server.key", "/etc/postgresql-certs/server.key", "RO"),
    "729": ("studio", "data/snippets", "/app/snippets", "RW"),
    "730": ("studio", "bundle/root/supabase/functions", "/app/edge-functions", "RO"),
}
CONSUMERS = ("init", "health", "backup", "restore", "workers", "release")


def data_root(value):
    require(type(value) is str and value, "RESOURCE", "PATH", "data_root")
    relative = value.removeprefix("./")
    path = value if value.startswith("/") else "/lab/deploy/" + relative
    require(path.startswith(("/lab/deploy/", "/lab/data/"))
            and all(identifier(part) for part in path.split("/")[1:]),
            "RESOURCE", "PATH", "data_root")
    return path


def resources(expected, first, second, manifest):
    require(type(expected) is dict, "RESOURCE", "FIELDS", "map")
    root = data_root(expected.get("data_root"))
    mounts = {}
    for line, (service, source, destination, mode) in MOUNTS.items():
        area, suffix = source.split("/", 1)
        path = (root if area == "data" else "/lab/bundle") + "/" + suffix
        mounts[line] = dict(service=service, source=path, destination=destination,
                            mode=mode, device=identifier, mount=identifier, object=identifier,
                            owner=identifier, permissions=lambda s: type(s) is str and
                            re.fullmatch("0[4-7][04-7]0", s), present=True, linked=False,
                            mounted=True, accessible=True)
    schema = dict(data_root=expected["data_root"], roots=dict.fromkeys(CONSUMERS, root),
                  project=manifest["project"], profile=manifest["profile"],
                  network=manifest["network"], mounts=mounts, devices=lambda d: type(d) is dict,
                  predecessor=manifest["previous"], available=True, restored=True,
                  exclusive=True, effect_known=True, clean=True,
                  staged=manifest["current"], retained=manifest["predecessor"])
    check(expected, schema, "RESOURCE", "map")
    objects, sources, mount_devices, devices = {}, {}, {}, set()
    for line, item in expected["mounts"].items():
        device = item["device"]
        devices.add(device)
        key = device, item["object"]
        source = item["source"]
        identity = key, item["mount"], item["owner"], item["permissions"]
        require(mount_devices.setdefault(item["mount"], device) == device
                and objects.setdefault(key, source) == source
                and sources.setdefault(source, identity) == identity,
                "RESOURCE", "CONFLICT", "mounts." + line)
    check(expected["devices"], {d: dict(free=positive, peak=positive, reserve=positive)
                                for d in sorted(devices)}, "RESOURCE", "devices")
    for device, space in expected["devices"].items():
        require(space["free"] >= space["peak"] + space["reserve"],
                "RESOURCE", "SPACE", "devices." + device)
    check(first, expected, "MAP1", "map")
    check(second, expected, "MAP2", "map")


def checkout(local, incoming):
    require(type(local) is dict and type(incoming) is list and incoming
            and all(identifier(k) and type(v) is bool for k, v in local.items())
            and all(identifier(k) for k in incoming) and len(set(incoming)) == len(incoming),
            "SOURCE", "INVALID", "paths")
    require(local.keys().isdisjoint(incoming), "SOURCE", "CONFLICT", "paths")
    require(not local, "SOURCE", "DIRTY", "paths")


def history(plan, first, second):
    for stage, obs in (("R1", first), ("R2", second)):
        require(type(obs) is mh.Observation and obs.locked is True, stage, "LOCK", "observation")
    reports = mh.compare(plan, first, second)
    require(type(reports) is tuple and len(reports) == 2, "SQL", "MISSING", "compare")
    for stage, report in zip(("R1", "R2"), reports):
        require(type(report) is mh.Report and report.stage == stage, stage, "MISSING", "report")
        if report.state == "STOP":
            field = "observation" if report.index is None else f"entry[{report.index}]"
            raise Invalid(stage, report.reason, field)
        applied = first.history if stage == "R1" else second.history
        n = len(plan.manifest)
        k = len(applied)
        require(report.state == ("COMPLETE" if n == k else "PREFIX")
                and report.reason == "OK" and type(report.n) is type(report.k) is int
                and report.n == n and report.k == k and 0 < k <= n
                and applied == plan.manifest[:k], stage, "INVALID", "report")
    require(reports[0].state == reports[1].state, "SQL", "CHANGE", "state")
    return reports[1].state


def _evaluate(*, intent, result, evidence, now, expected, raw, inventory, before, after,
             plan, r1, r2, local, incoming, prior=None):
    """Dane v1 w postaci ścisłych słowników, 023 w oryginalnych typach."""
    try:
        authorize(intent, result, evidence, now)
        checkout(local, incoming)
        manifest_check(intent, expected, raw, plan)
        resources(inventory, before, after, expected)
        state = history(plan, r1, r2)
        selected = "current"
        if intent["operation"] != "UPGRADE":
            require(state == "COMPLETE", "RETURN", "INCOMPLETE", "history")
            require(type(prior) is dict, "RETURN", "MISSING", "prior")
            check(prior, dict(approval_id=identifier, attempt=identifier,
                              active=expected["active"], previous=expected["previous"],
                              target=expected["target"], compatible=True,
                              images=expected["predecessor"]["images"],
                              applied=expected["sql"]), "RETURN", "prior")
            for key in ("approval_id", "attempt"):
                require(prior[key] != intent[key], "RETURN", "REUSE", key)
            selected = "predecessor"
        else:
            require(prior is None, "RETURN", "UNEXPECTED", "prior")
        review = Review(intent["operation"], intent["approval_id"], intent["attempt"], raw,
                        json.dumps(inventory, sort_keys=True).encode(), selected, state,
                        r2.history, plan.manifest[len(r2.history):])
        return Verdict("READY_FOR_OPERATOR_REVIEW", "REVIEW", "OK", "plan", review)
    except Invalid as error:
        return Verdict("STOP", *error.args)


def evaluate(**inputs):
    """Brakujące i nadmiarowe wejścia blokują ocenę."""
    required = {"intent", "result", "evidence", "now", "expected", "raw", "inventory",
                "before", "after", "plan", "r1", "r2", "local", "incoming"}
    if not required <= inputs.keys() <= required | {"prior"}:
        return Verdict("STOP", "INPUT", "FIELDS", "inputs")
    return _evaluate(**inputs)

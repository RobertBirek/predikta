"""Przypadki syntetyczne. Uruchamia wyłącznie COORD w izolacji."""

from copy import deepcopy
from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone
from hashlib import sha256
import json
import unittest

import migration_history as mh
import release_preflight as rp


START = datetime(2030, 1, 1, tzinfo=UTC)
END = START + timedelta(hours=1)
TICK = timedelta(microseconds=1)
FILES = tuple(mh.File(f"2030010{i}000000_item", bytes([i])) for i in range(1, 4))
ENTRIES = tuple(mh.Entry(f.key, sha256(f.data).hexdigest()) for f in FILES)
BINDINGS = """85 admincore-api DATA/runtime:/app/.runtime
86 admincore-api DATA/runtime-config:/app/runtime-config
87 admincore-api DATA/backups:/app/backups
88 admincore-api DATA/logs/api:/app/logs
128 backup-health-init /lab/bundle/deploy/scripts/lib/backup-health.sh:/app/deploy/scripts/lib/backup-health.sh:ro
129 backup-health-init DATA/backup-health:/app/ops-logs
177 backup-nightly /lab/bundle/deploy/scripts:/app/deploy/scripts:ro
178 backup-nightly DATA/backups:/app/backups:ro
179 backup-nightly DATA/backup-health:/app/ops-logs
223 draws-sync-nightly /lab/bundle/deploy/scripts:/app/deploy/scripts:ro
264 draws-sync-day /lab/bundle/deploy/scripts:/app/deploy/scripts:ro
305 draws-sync-eve /lab/bundle/deploy/scripts:/app/deploy/scripts:ro
346 draws-sync-fast /lab/bundle/deploy/scripts:/app/deploy/scripts:ro
372 kong /lab/bundle/deploy/supabase/api/kong.yml:/home/kong/temp.yml:ro
373 kong /lab/bundle/deploy/supabase/api/kong-entrypoint.sh:/home/kong/kong-entrypoint.sh:ro
540 storage DATA/storage:/var/lib/storage
554 imgproxy DATA/storage:/var/lib/storage
589 db /lab/bundle/deploy/supabase/db/realtime.sql:/docker-entrypoint-initdb.d/migrations/99-realtime.sql:ro
590 db /lab/bundle/deploy/supabase/db/webhooks.sql:/docker-entrypoint-initdb.d/init-scripts/98-webhooks.sql:ro
591 db /lab/bundle/deploy/supabase/db/roles.sql:/docker-entrypoint-initdb.d/init-scripts/99-roles.sql:ro
592 db /lab/bundle/deploy/supabase/db/jwt.sql:/docker-entrypoint-initdb.d/init-scripts/99-jwt.sql:ro
593 db /lab/bundle/deploy/supabase/db/_supabase.sql:/docker-entrypoint-initdb.d/migrations/97-_supabase.sql:ro
594 db /lab/bundle/deploy/supabase/db/logs.sql:/docker-entrypoint-initdb.d/migrations/99-logs.sql:ro
595 db DATA/postgres:/var/lib/postgresql/data
596 db DATA/pgsodium/pgsodium_root.key:/etc/postgresql-custom/pgsodium_root.key:ro
597 db DATA/certs/server.crt:/etc/postgresql-certs/server.crt:ro
598 db DATA/certs/server.key:/etc/postgresql-certs/server.key:ro
729 studio DATA/snippets:/app/snippets
730 studio /lab/bundle/root/supabase/functions:/app/edge-functions:ro"""


def encode(value):
    return json.dumps(value, sort_keys=True).encode()


def hashes(names, seed):
    return {name: sha256((seed + name).encode()).hexdigest() for name in names.split()}


def bundle(seed):
    return dict(
        images=hashes("www api functions backup-health-init backup-nightly "
                      "draws-sync-nightly draws-sync-day draws-sync-eve draws-sync-fast", seed),
        dependencies=hashes("db auth rest realtime storage imgproxy kong studio meta "
                            "analytics vector supavisor base-web base-api base-functions", seed),
        scripts=hashes("backup-cron sync-draws-cron backup-health backup-auth worker-token "
                       "backup_retention s3-backup-sync kong-entrypoint interpreters bundle", seed),
        www=hashes("version url public_key_id project_id disabled_modules "
                   "administrator cookie_details", seed),
        build=False, **hashes("assets proxy compose", seed),
    )


def inventory(manifest, absolute):
    root = "/lab/data/store" if absolute else "/lab/deploy/store"
    mounts = {}
    for row in BINDINGS.splitlines():
        line, service, binding = row.split()
        source, destination, *flags = binding.split(":")
        data = source.startswith("DATA/")
        path = source.replace("DATA/", root + "/")
        device = "store" if data else "code"
        mounts[line] = dict(service=service, source=path, destination=destination,
                            mode="RO" if flags else "RW", device=device, mount=device,
                            object=sha256(path.encode()).hexdigest(), owner="lab",
                            permissions="0700", present=True, linked=False,
                            mounted=True, accessible=True)
    return dict(data_root=root if absolute else "./store",
                roots=dict.fromkeys("init health backup restore workers release".split(), root),
                project="project", profile="offline", network="isolated", mounts=mounts,
                devices={d: dict(free=10, peak=8, reserve=2) for d in ("store", "code")},
                predecessor="B", available=True, restored=True, exclusive=True,
                effect_known=True, clean=True, staged=deepcopy(manifest["current"]),
                retained=deepcopy(manifest["predecessor"]))


def seal(case, raw=None):
    raw = encode(case["expected"]) if raw is None else raw
    case["raw"] = raw
    case["intent"]["package"]["manifest_sha256"] = sha256(raw).hexdigest()
    case["result"]["binding"] = deepcopy(case["intent"])


def fixture(operation="UPGRADE", *, absolute=False, scope="full", k=3):
    returning = operation != "UPGRADE"
    attempt = "try2" if returning else "try1"
    plan = mh.Plan("lab", "a" * 40, "b" * 40, "UPGRADE", 1, ENTRIES)
    first = mh.Observation(plan, "lab", FILES, ENTRIES[:k], 1, True, True, False, True)
    package = dict(target="lab", active="C", previous="B", sha="a" * 40, tree="b" * 40)
    old = bundle("B")
    current = bundle("C") if scope == "full" else deepcopy(old)
    if scope != "full":
        current["images"][scope] = "c" * 64
    expected = dict(**package, version=1, operation=operation, attempt=attempt, origin="lab",
                    run="run1", ci_attempt=1, platform="linux/amd64", tools="d" * 64,
                    tests="e" * 64, project="project", profile="offline", network="isolated",
                    scope=scope, required=1, current=current, predecessor=old,
                    sql=[dict(key=e.key, digest=e.digest) for e in ENTRIES])
    intent = dict(approval_id="second" if returning else "first", operator="alice",
                  role="release_operator", operation=operation, attempt=attempt,
                  valid_from=START, valid_until=END, package=package)
    result = dict(version=1, decision="ELIGIBLE_FOR_PREFLIGHT",
                  reason="OPERATOR_MATCH", attempt=attempt)
    evidence = dict(state="UNUSED", cut_off=True, fresh=True, exclusive=True, revoked=False,
                    used=False, private_staging=False, trusted_cache=True,
                    tools_verified=True, tests_complete=True)
    prior = None
    if returning:
        prior = dict(approval_id="first", attempt="try1", active="C", previous="B",
                     target="lab", compatible=True, images=deepcopy(old["images"]),
                     applied=deepcopy(expected["sql"]))
    reference = inventory(expected, absolute)
    case = dict(intent=intent, result=result, evidence=evidence, now=START, expected=expected,
                inventory=reference, before=deepcopy(reference), after=deepcopy(reference),
                plan=plan, r1=first, r2=replace(first, sequence=2), local={},
                incoming=["new"], prior=prior)
    seal(case)
    return case


class Preflight(unittest.TestCase):
    def verify(self, name, case, stage=None, reason=None, field=None):
        snapshot = deepcopy(case)
        if stage:
            expected = rp.Verdict("STOP", stage, reason, field)
        else:
            intent = case["intent"]
            op = intent["operation"]
            applied = case["r2"].history
            review = rp.Review(op, intent["approval_id"], intent["attempt"], case["raw"],
                               encode(case["inventory"]),
                               "current" if op == "UPGRADE" else "predecessor",
                               "COMPLETE" if len(applied) == 3 else "PREFIX",
                               applied, ENTRIES[len(applied):])
            expected = rp.Verdict("READY_FOR_OPERATOR_REVIEW", "REVIEW", "OK", "plan", review)
        actual = rp.evaluate(**case)
        # Atrapa odbiorcy zbiera tylko plany do przeglądu.
        reviews = [] if actual.plan is None else [actual.plan]
        counts = (len(reviews), 0, 0, 0)
        wanted = (int(stage is None), 0, 0, 0)

        def trace(v):
            detail = () if v.plan is None else (v.plan.selected, v.plan.state,
                                                len(v.plan.applied), len(v.plan.pending))
            return (v.decision, v.stage, v.reason, v.field, *detail)

        print(self._testMethodName, name, "expected", trace(expected), wanted,
              "actual", trace(actual), counts, "equal", actual == expected)
        self.assertEqual(actual, expected, name)
        self.assertEqual(counts, wanted, name)
        self.assertEqual(case, snapshot, name)
        return actual

    def change(self, name, path, value):
        case = fixture()
        node = case["expected"]
        for key in path[:-1]:
            node = node[key]
        node[path[-1]] = value
        seal(case)
        case["expected"] = fixture()["expected"]
        field = "manifest" + "".join(f"[{k}]" if type(k) is int else "." + k for k in path)
        self.verify(name, case, "MANIFEST", "MISMATCH", field)

    def test_A01_paths(self):
        case = fixture()
        case["local"] = {f"file{i}": i >= 10 for i in range(19)}
        case["incoming"] = [f"file{i}" for i in range(8)] + ["new"]
        self.assertEqual((len(case["local"]), list(case["local"].values()).count(False),
                          len(case["local"].keys() & set(case["incoming"]))), (19, 10, 8))
        self.verify("19/10/8", case, "SOURCE", "CONFLICT", "paths")
        case["incoming"] = ["new"]
        self.verify("dirty", case, "SOURCE", "DIRTY", "paths")

    def test_A02_sha(self):
        self.change("sha", ["sha"], "f" * 40)

    def test_A03_tree(self):
        self.change("tree", ["tree"], "f" * 40)

    def test_A04_digest(self):
        self.change("digest", ["current", "images", "api"], "f" * 64)

    def test_A05_sql(self):
        self.change("sql", ["sql", 1, "digest"], "f" * 64)

    def test_A06_platform(self):
        self.change("platform", ["platform"], "linux/arm64")

    def test_A07_volume(self):
        case = fixture()
        case["after"]["mounts"]["595"]["device"] = "foreign"
        self.verify("volume", case, "MAP2", "MISMATCH", "map.mounts.595.device")

    def test_A08_project(self):
        self.change("project", ["project"], "foreign")

    def test_A09_www(self):
        self.change("www", ["current", "www", "url"], "f" * 64)

    def test_A10_previous(self):
        self.change("previous", ["previous"], "D")

    def test_A11_origin(self):
        self.change("origin", ["origin"], "foreign")

    def test_A12_authorized(self):
        for decision in ("STOP", "VERIFY_ONLY"):
            case = fixture()
            case["result"]["decision"] = decision
            self.verify(decision, case, "POLICY", "MISMATCH", "result.decision")

    def test_A13_locked(self):
        for op, scope in (("UPGRADE", "full"), ("UPGRADE", "api"), ("UPGRADE", "www"),
                          ("RECOVER", "full"), ("ROLLBACK", "full")):
            case = fixture(op, scope=scope)
            case["evidence"]["exclusive"] = False
            self.verify(op + scope, case, "POLICY", "MISMATCH", "evidence.exclusive")

    def test_A14_unsafe(self):
        for path in ("", ".", "../store", "/lab/data/../store", "/outside", "//lab/data/x",
                     "/lab/data/", "store//x", "store/./x", None):
            case = fixture()
            case["inventory"]["data_root"] = path
            self.verify(str(path), case, "RESOURCE", "PATH", "data_root")

    def test_A15_matching(self):
        for absolute in (True, False):
            for scope in ("full", "www", "api"):
                self.verify(f"{absolute}-{scope}", fixture(absolute=absolute, scope=scope))
        self.verify("pending", fixture(k=1))
        case = fixture()
        case["expected"]["active"] = case["intent"]["package"]["active"] = "D"
        seal(case)
        verdict = self.verify("matching-clean-D", case)
        self.assertEqual(json.loads(verdict.plan.manifest)["active"], "D")

    def test_A16_exclusive_return(self):
        for operation in ("RECOVER", "ROLLBACK"):
            case = fixture()
            first = self.verify("first", case)
            case["evidence"]["used"] = True
            self.verify("reuse", case, "POLICY", "MISMATCH", "evidence.used")
            second = self.verify(operation, fixture(operation))
            selected = [json.loads(v.plan.manifest)[v.plan.selected]["images"]
                        for v in (first, second)]
            self.assertEqual(selected, [bundle("C")["images"], bundle("B")["images"]])
            self.assertEqual(first.plan.applied, second.plan.applied)

    def test_policy_fields(self):
        for path in ((), ("binding",), ("binding", "package")):
            def record(case):
                node = case["result"]
                for key in path:
                    node = node[key]
                return node

            prefix = ".".join(("result", *path))
            for key, value in record(fixture()).items():
                for new in (None, True if type(value) is int else
                            value + TICK if type(value) is datetime else "different"):
                    case = fixture()
                    record(case)[key] = new
                    nested = type(value) is dict
                    self.verify(prefix + key, case, "POLICY", "FIELDS" if nested else "MISMATCH",
                                prefix + "." + key)
                case = fixture()
                del record(case)[key]
                self.verify("missing-" + key, case, "POLICY", "FIELDS", prefix)
            case = fixture()
            record(case)["extra"] = True
            self.verify("extra", case, "POLICY", "FIELDS", prefix)
        for key, value in fixture()["evidence"].items():
            for new in ((not value, int(value)) if type(value) is bool else ("UNKNOWN", "USED")):
                case = fixture()
                case["evidence"][key] = new
                self.verify(key, case, "POLICY", "MISMATCH", "evidence." + key)
            case = fixture()
            del case["evidence"][key]
            self.verify(key, case, "POLICY", "FIELDS", "evidence")
        case = fixture()
        case["evidence"]["extra"] = False
        self.verify("extra", case, "POLICY", "FIELDS", "evidence")
        for key in sorted(fixture().keys() - {"prior"}):
            case = fixture()
            del case[key]
            self.verify(key, case, "INPUT", "FIELDS", "inputs")

    def test_invalid_reference(self):
        for key, value in (("role", "admin"), ("operator", ""), ("attempt", " x"),
                           ("approval_id", "x" * 129), ("valid_from", START.replace(fold=1)),
                           ("valid_until", END.replace(tzinfo=None)), ("target", "x/y"),
                           ("sha", "0" * 40), ("tree", "A" * 40), ("manifest_sha256", True)):
            case = fixture()
            nested = key in case["intent"]["package"]
            node = case["intent"]["package"] if nested else case["intent"]
            node[key] = value
            case["result"]["binding"] = deepcopy(case["intent"])
            self.verify(key, case, "POLICY", "INVALID" if key != "role" else "MISMATCH",
                        ("intent.package." if nested else "intent.") + key)
        case = fixture()
        case["intent"]["package"]["previous"] = "C"
        self.verify("same", case, "POLICY", "SAME", "previous")
        self.verify("unknown", fixture("NEW"), "POLICY", "MODE", "operation")

    def test_time(self):
        for moment in (START, START + TICK, END - TICK):
            self.verify(str(moment), dict(fixture(), now=moment))
        for moment in (START - TICK, END, END + TICK, START.replace(fold=1),
                       START.replace(tzinfo=None), START.replace(tzinfo=timezone(timedelta(0), "Z")),
                       None, True):
            self.verify(repr(moment), dict(fixture(), now=moment), "POLICY", "WINDOW", "now")
        for key in ("valid_from", "valid_until"):
            case = fixture()
            node = case["result"]["binding"]
            node[key] = node[key].replace(fold=1)
            self.verify(key, case, "POLICY", "MISMATCH", "result.binding." + key)

    def test_bytes(self):
        case = fixture()
        for raw in (case["raw"] + b" ", None, bytearray(case["raw"])):
            self.verify("digest", dict(case, raw=raw), "JSON", "DIGEST", "manifest_sha256")
        for raw in (b"", b"\xff", b"\xef\xbb\xbf{}", b"{}{}", b"NaN", b"-Infinity",
                    b"-0", b"1e500", b"1.0", b"{", b'{"a":1,}', b"[" * 3000 + b"]" * 3000):
            seal(case, raw)
            self.verify("encoding", case, "JSON", "ENCODING", "manifest")

    def test_json_duplicate(self):
        for raw in (b'{"version":1,"version":1}', b'{"x":{"a":1,"\\u0061":2}}'):
            with self.subTest(raw=raw):
                case = fixture()
                seal(case, raw)
                self.verify("duplicate", case, "JSON", "DUPLICATE", "manifest")

    def test_json_shape(self):
        for raw in (b"{}", b"[]", b"null", b'{"extra":1}'):
            with self.subTest(raw=raw):
                case = fixture()
                seal(case, raw)
                self.verify("shape", case, "MANIFEST", "FIELDS", "manifest")

    def test_json_depth(self):
        for depth in (7, 8, 9, 3000):
            pairs, odd = divmod(depth, 2)
            for kind, raw in (
                ("array", b"[" * depth + b"0" + b"]" * depth),
                ("object", b'{"x":' * depth + b"0" + b"}" * depth),
                ("mixed", b'{"x":[' * pairs + b'{"x":' * odd + b"0"
                 + b"}" * odd + b"]}" * pairs),
            ):
                with self.subTest(kind=kind, depth=depth):
                    case = fixture()
                    seal(case, raw)
                    name = f"depth-{kind}-{depth}"
                    if depth <= 8:
                        self.verify(name, case, "MANIFEST", "FIELDS", "manifest")
                    else:
                        self.verify(name, case, "JSON", "ENCODING", "manifest")

    def test_json_strings(self):
        for name, value in (("brackets", "[{" * 10 + "}]" * 10),
                            ("quote", '"' + "[{" * 10),
                            ("escaped-quote", '\\"' + "[{" * 10)):
            with self.subTest(name=name):
                case = fixture()
                seal(case, encode({value: value}))
                self.verify(name, case, "MANIFEST", "FIELDS", "manifest")
        with self.subTest(name="trailing-backslash"):
            case = fixture()
            seal(case, b"[" + encode("]}\\") + b"," + b"[" * 8 + b"]" * 8 + b"]")
            self.verify("trailing-backslash", case, "JSON", "ENCODING", "manifest")

    def test_json_depth_order(self):
        with self.subTest(name="digest-first"):
            case = fixture()
            case["raw"] = b"[" * 9 + b"]" * 9
            self.verify("digest-first", case, "JSON", "DIGEST", "manifest_sha256")
        with self.subTest(name="depth-before-duplicate"):
            case = fixture()
            seal(case, b'[{"a":1,"a":2},' + b"[" * 8 + b"]" * 8 + b"]")
            self.verify("depth-before-duplicate", case, "JSON", "ENCODING", "manifest")

    def test_json_full_manifest(self):
        self.verify("full-manifest", fixture())

    def test_manifest(self):
        for key in ("version", "required", "ci_attempt"):
            self.change(key, [key], True)
        for key in ("target", "run", "attempt", "operation", "profile", "network", "scope",
                    "tools", "tests", "active"):
            self.change(key, [key], "other")
        for part in ("current", "predecessor"):
            for key, value in bundle("fixture").items():
                if type(value) is dict:
                    for member in value:
                        self.change(member, [part, key, member], "tag")
                    for extra in (False, True):
                        case = fixture()
                        doc = deepcopy(case["expected"])
                        if extra:
                            doc[part][key]["extra"] = "a" * 64
                        else:
                            doc[part][key].popitem()
                        seal(case, encode(doc))
                        self.verify(key, case, "MANIFEST", "FIELDS", f"manifest.{part}.{key}")
                else:
                    self.change(key, [part, key], True if key == "build" else "other")
        items = fixture()["expected"]["sql"]
        for rows in (items[:-1], items + items[:1], None, []):
            case = fixture()
            seal(case, encode(dict(case["expected"], sql=rows)))
            self.verify("length", case, "MANIFEST", "LIST", "manifest.sql")
        for rows, index in ((items[::-1], 0), ([items[0], items[0], items[2]], 1)):
            case = fixture()
            seal(case, encode(dict(case["expected"], sql=rows)))
            self.verify("order", case, "MANIFEST", "MISMATCH", f"manifest.sql[{index}].key")
        for key, value in (("build", True), ("compose", "tag"), ("images", {})):
            case = fixture()
            case["expected"]["current"][key] = value
            seal(case)
            reason = {"build": "MISMATCH", "compose": "INVALID", "images": "FIELDS"}[key]
            self.verify(key, case, "REFERENCE", reason, "manifest.current." + key)
        for scope, key in (("www", "api"), ("api", "www")):
            case = fixture(scope=scope)
            case["expected"]["current"]["images"][key] = "d" * 64
            seal(case)
            self.verify(key, case, "INHERIT", "MISMATCH", "current.images." + key)

    def test_observations(self):
        for side, stage in (("before", "MAP1"), ("after", "MAP2")):
            for key in sorted(fixture()["inventory"].keys() -
                              {"devices", "roots", "mounts", "staged", "retained"}):
                case = fixture()
                case[side][key] = None
                self.verify(key, case, stage, "MISMATCH", "map." + key)
            for bundle_key in ("staged", "retained"):
                case = fixture()
                case[side][bundle_key]["images"]["www"] = "d" * 64
                self.verify(bundle_key, case, stage, "MISMATCH", f"map.{bundle_key}.images.www")
            for consumer in fixture()["inventory"]["roots"]:
                case = fixture(absolute=True)
                case[side]["roots"][consumer] = "/lab/deploy/lab/data/store"
                self.verify(consumer, case, stage, "MISMATCH", "map.roots." + consumer)
            for line in fixture()["inventory"]["mounts"]:
                case = fixture()
                del case[side]["mounts"][line]
                self.verify(line, case, stage, "FIELDS", "map.mounts")
            for key, value in fixture()["inventory"]["mounts"]["85"].items():
                case = fixture()
                case[side]["mounts"]["85"][key] = not value if type(value) is bool else "other"
                self.verify(key, case, stage, "MISMATCH", "map.mounts.85." + key)
            case = fixture()
            case[side]["mounts"]["drill13"] = {}
            self.verify("drill", case, stage, "FIELDS", "map.mounts")

    def test_resource_reference(self):
        for key in ("exclusive", "restored", "available", "clean", "effect_known"):
            case = fixture()
            case["inventory"][key] = False
            self.verify(key, case, "RESOURCE", "MISMATCH", "map." + key)
        for key in ("present", "linked", "mounted", "accessible", "mode", "source",
                    "destination", "permissions", "owner", "device", "object", "mount"):
            case = fixture()
            row = case["inventory"]["mounts"]["85"]
            row[key] = not row[key] if type(row[key]) is bool else ""
            reason = "INVALID" if key in ("permissions", "owner", "device", "object",
                                          "mount") else "MISMATCH"
            self.verify(key, case, "RESOURCE", reason, "map.mounts.85." + key)
        for device in ("store", "code"):
            case = fixture()
            case["inventory"]["devices"][device]["free"] = 9
            self.verify(device, case, "RESOURCE", "SPACE", "devices." + device)
            case["inventory"]["devices"][device]["free"] = True
            self.verify(device, case, "RESOURCE", "INVALID", "devices." + device + ".free")
            del case["inventory"]["devices"][device]
            self.verify(device, case, "RESOURCE", "FIELDS", "devices")
        case = fixture()
        mounts = case["inventory"]["mounts"]
        mounts["86"]["object"] = mounts["85"]["object"]
        self.verify("alias", case, "RESOURCE", "CONFLICT", "mounts.86")
        case = fixture()
        case["inventory"]["mounts"]["128"]["mount"] = "store"
        self.verify("mount-device", case, "RESOURCE", "CONFLICT", "mounts.128")
        case = fixture()
        case["inventory"]["mounts"]["178"]["object"] = "different"
        self.verify("shared", case, "RESOURCE", "CONFLICT", "mounts.178")

    def test_history(self):
        for mode in ("NEW", "ROLLBACK", "RECOVER", "unknown"):
            case = fixture()
            case["plan"] = replace(case["plan"], mode=mode)
            self.verify(mode, case, "SQL", "MODE", "plan")
        for key in ("target", "revision", "tree"):
            case = fixture()
            case["plan"] = replace(case["plan"], **{key: "different"})
            self.verify(key, case, "SQL", "MISMATCH", key)
        for side in ("r1", "r2"):
            stage = side.upper()
            for key, value, reason, field in (
                ("target", "different", "TARGET", "observation"),
                ("plan", replace(fixture()["plan"], required=2), "IDENTITY", "observation"),
                ("locked", False, "LOCK", "observation"),
                ("visible", False, "UNKNOWN", "observation"),
                ("column", False, "COLUMN", "observation"),
                ("sequence", True, "EVIDENCE", "observation"),
                ("files", FILES[:-1], "FILES", "observation"),
                ("files", FILES[:2] + (replace(FILES[2], data=b"x"),), "FILE", "entry[2]"),
                ("history", (replace(ENTRIES[0], digest=None),), "NULL", "entry[0]"),
                ("history", (ENTRIES[0], ENTRIES[2]), "DIVERGE", "entry[1]"),
                ("history", (), "EMPTY", "observation"),
                ("history", None, "HISTORY", "observation"),
            ):
                case = fixture()
                case[side] = replace(case[side], **{key: value})
                self.verify(reason, case, stage, reason, field)
            self.verify("absent", dict(fixture(), **{side: None}), stage, "LOCK", "observation")
        for updates, reason in ((dict(sequence=1), "STALE"), (dict(history=ENTRIES[:2]), "RACE")):
            case = fixture()
            case["r2"] = replace(case["r2"], **updates)
            self.verify(reason, case, "R2", reason, "observation")
        case = fixture()
        case["plan"] = replace(case["plan"], required=True)
        self.verify("bool", case, "SQL", "INVALID", "required")
        case = fixture()
        case["plan"] = replace(case["plan"], manifest=ENTRIES[:-1])
        self.verify("short", case, "REFERENCE", "LIST", "manifest.sql")
        case = fixture()
        case["plan"] = replace(case["plan"], manifest=ENTRIES[::-1])
        self.verify("order", case, "REFERENCE", "MISMATCH", "manifest.sql[0].key")

    def test_return(self):
        for op in ("ROLLBACK", "RECOVER"):
            self.verify(op, fixture(op, k=2), "RETURN", "INCOMPLETE", "history")
            self.verify(op, dict(fixture(op), prior=None), "RETURN", "MISSING", "prior")
            for key in ("approval_id", "attempt"):
                case = fixture(op)
                case["prior"][key] = case["intent"][key]
                self.verify(key, case, "RETURN", "REUSE", key)
            for key in ("compatible", "active", "previous", "target"):
                case = fixture(op)
                case["prior"][key] = False
                self.verify(key, case, "RETURN", "MISMATCH", "prior." + key)
            case = fixture(op)
            case["prior"]["applied"].pop()
            self.verify("truncated", case, "RETURN", "LIST", "prior.applied")
            case = fixture(op)
            case["prior"]["images"]["www"] = "c" * 64
            self.verify("image", case, "RETURN", "MISMATCH", "prior.images.www")

"""ADR-008 §§4–6. Synthetic examples for isolated COORD runs only."""

from copy import deepcopy
from contextlib import contextmanager
from dataclasses import FrozenInstanceError, asdict, replace
from datetime import timedelta, timezone
from hashlib import sha256
import json
import sys
import unittest

import migration_history as mh
import release_policy as p
import release_preflight as pf
import release_review as rr
import test_release_preflight as data
from test_release_policy import PR, PUSH, PROOF


START, END, TICK = data.START, data.END, data.TICK
ROWS = data.ENTRIES
READY = "READY_FOR_OPERATOR_REVIEW"
CI = ("ci",)
FIRST = ("021",)
CHECK = FIRST + ("022",)
HISTORY = CHECK + ("023",)
FULL = HISTORY + FIRST


def package(raw):
    return p.Package("lab", "C", "B", "a" * 40, "b" * 40, sha256(raw).hexdigest())


def operator(raw, op, now):
    grant, attempt = {"UPGRADE": ("first", "try1"), "RECOVER": ("second", "try2"),
                      "ROLLBACK": ("third", "try3")}[op]

    def intent():
        return p.Intent(grant, "alice", "release_operator", attempt, op,
                        package(raw), START, END)

    return dict(request=intent(), approval=intent(), manifest=package(raw),
                evidence=replace(PROOF), now=now)


def example(op="UPGRADE", *, k=3, scope="full", absolute=False, raw=None,
            reference_change=None, wire_change=None):
    """Build the reference and the wire representation separately from constants."""
    def manifest():
        current = data.bundle("C")
        if scope != "full":
            inherited = data.bundle("B")
            if scope == "www":
                inherited["images"]["www"] = current["images"]["www"]
                inherited.update(www=current["www"], assets=current["assets"])
            else:
                for name in current["images"]:
                    if name not in ("www", "functions"):
                        inherited["images"][name] = current["images"][name]
                inherited["scripts"] = current["scripts"]
            current = inherited
        return dict(version=1, target="lab", active="C", previous="B", sha="a"*40,
                    tree="b"*40, operation=op, attempt={"UPGRADE": "try1", "RECOVER": "try2",
                    "ROLLBACK": "try3"}[op], origin="lab", run="run1", ci_attempt=1,
                    platform="linux/amd64", tools="d"*64, tests="e"*64, project="project",
                    profile="offline", network="isolated", scope=scope, required=1,
                    current=current, predecessor=data.bundle("B"), sql=list(map(asdict, ROWS)))

    expected, wire = manifest(), manifest()
    if reference_change:
        reference_change(expected)
        reference_change(wire)
    if wire_change:
        wire_change(wire)
    if raw is None:
        raw = data.encode(wire)

    def plan():
        return mh.Plan("lab", "a"*40, "b"*40, "UPGRADE", 1, deepcopy(ROWS))

    def observe(seq):
        return mh.Observation(plan(), "lab", deepcopy(data.FILES), deepcopy(ROWS[:k]),
                              seq, True, True, False, True)

    def inventory():
        return data.inventory(manifest(), absolute)

    prior = None
    if op != "UPGRADE":
        prior = dict(approval_id="first", attempt="try1", active="C", previous="B",
                     target="lab", compatible=True, images=data.bundle("B")["images"],
                     applied=list(map(asdict, ROWS)))
    kit = dict(expected=expected, raw=raw, inventory=inventory(), before=inventory(),
               after=inventory(), plan=plan(), r1=observe(10), r2=observe(11),
               local={}, incoming=["new"], prior=prior)
    return dict(channel="operator", initial=operator(raw, op, START),
                middle=dict(evidence=asdict(PROOF), now=START + TICK), kit=kit,
                final=dict(**operator(raw, op, START + 2*TICK),
                           kit=deepcopy(kit), uninterrupted=True))


def ready(case, k=3):
    approval = case["initial"]["approval"]
    kit = case["kit"]
    plan = pf.Review(approval.operation, approval.approval_id, approval.attempt,
                     kit["raw"], data.encode(kit["inventory"]),
                     "current" if approval.operation == "UPGRADE" else "predecessor",
                     "COMPLETE" if k == 3 else "PREFIX", ROWS[:k], ROWS[k:])
    return pf.Verdict(READY, "REVIEW", "OK", "plan", plan)


def stop(stage, reason, field="operator"):
    return pf.Verdict("STOP", stage, reason, field)


def summary(v):
    plan = v.plan
    return (v.decision, v.stage, v.reason, v.field,
            None if plan is None else (plan.selected, plan.state, len(plan.applied),
                                       len(plan.pending)))


class Trace:
    codes = {p.evaluate_ci.__code__: "ci", p.evaluate_operator.__code__: "021",
             pf.evaluate.__code__: "022", mh.compare.__code__: "023"}

    def __init__(self):
        self.calls = []
        self.inner = []
        self.results = []
        self.inputs = None
        self.parents = []
        self.loads = 0

    @contextmanager
    def observe(self):
        previous = sys.getprofile()
        try:
            sys.setprofile(self.profile)
            yield
        finally:
            sys.setprofile(previous)

    def profile(self, frame, event, value):
        code = frame.f_code
        if code is json.loads.__code__ and event == "call":
            self.loads += 1
        label = self.codes.get(code)
        if not label:
            return
        if event == "call":
            self.calls.append(label)
            if label == "022":
                self.inputs = deepcopy(frame.f_locals["inputs"])
            if label == "023":
                self.parents.append(frame.f_back.f_code)
        elif event == "return":
            if label == "022":
                self.inner.append(value)
            if label == "021":
                self.results.append(value)


class Registry:
    """Sequential test double only. Unknown outcomes keep their claim."""
    def __init__(self):
        self.claims = {}
        self.uses = 0

    def claim(self, verdict, actor, interrupted=False):
        if verdict.decision != READY or verdict.plan is None:
            return "STOP"
        key = verdict.plan.approval_id
        if key in self.claims:
            return "STOP"
        self.claims[key] = "UNKNOWN" if interrupted else actor
        self.uses += 1
        return self.claims[key]


class Integration(unittest.TestCase):
    def check(self, name, case, expected, calls=FULL, *, internal=None, loads=None):
        snapshot = deepcopy(case)
        inner = internal if internal is not None else expected
        wanted = tuple(calls.count(x) for x in ("ci", "021", "022", "023")) + (
            int("022" in calls and inner.plan is not None), int(expected.plan is not None),
            0, 0, 0)
        trace = Trace()
        with trace.observe():
            actual = rr.evaluate(**case)
        counts = tuple(trace.calls.count(x) for x in ("ci", "021", "022", "023")) + (
            sum(v.plan is not None for v in trace.inner), int(actual.plan is not None),
            0, 0, 0)
        log = (self._testMethodName, name, "expected", summary(expected), calls, wanted,
               "actual", summary(actual), tuple(trace.calls), counts)
        print(*log)
        self.assertNotIn("sentinel-private", str(log))
        self.assertEqual(case, snapshot, name)
        self.assertEqual(tuple(trace.calls), calls, name)
        self.assertEqual(counts, wanted, name)
        self.assertEqual(trace.parents, [pf.history.__code__] * calls.count("023"))
        self.assertEqual(trace.inner, [inner] if "022" in calls else [], name)
        self.assertEqual(actual, expected, name)
        if loads is not None:
            self.assertEqual(trace.loads, loads, name)
        if expected.plan is None:
            self.assertIsNone(actual.plan)
        else:
            self.assertIs(actual, trace.inner[0])
            self.assertIs(type(actual.plan), pf.Review)
            self.assertIs(type(actual.plan.manifest), bytes)
            self.assertIs(type(actual.plan.resources), bytes)
            for entries in (actual.plan.applied, actual.plan.pending):
                self.assertIs(type(entries), tuple)
                self.assertTrue(all(type(e) is mh.Entry for e in entries))
        if "022" in calls:
            initial = snapshot["initial"]
            binding = asdict(initial["approval"])
            result = dict(version=1, decision="ELIGIBLE_FOR_PREFLIGHT", reason="OPERATOR_MATCH",
                          attempt=binding["attempt"], binding=binding)
            self.assertEqual(trace.inputs, dict(intent=binding, result=result,
                                                **snapshot["kit"], **snapshot["middle"]))
            self.assertIsNot(trace.inputs["intent"], trace.inputs["result"]["binding"])
            self.assertIsNot(trace.inputs["intent"]["package"],
                             trace.inputs["result"]["binding"]["package"])
            self.assertIs(type(trace.inputs["result"]["version"]), int)
            self.assertEqual(asdict(trace.results[0]), result)
            if expected.plan:
                self.assertEqual(trace.results, [trace.results[0]] * 2)
        return actual, trace

    def positive(self, name="control", **options):
        case = example(**options)
        return self.check(name, case, ready(case, options.get("k", 3)))

    def test_I01_channels(self):
        verify = pf.Verdict("VERIFY_ONLY", "CI", "ISOLATED_CI", "event")
        for origin in ("own", "fork", "bot"):
            self.check(origin, dict(channel="ci", event=replace(PR, origin=origin)), verify, CI)
        for branch in ("main", "master", "ops/predikta-024"):
            self.check(branch, dict(channel="ci", event=replace(PUSH, branch=branch)), verify, CI)
        for key, reason in (("run_attempt", "RETRY"), ("queued", "QUEUE"),
                            ("legacy_deploy", "LEGACY_DEPLOY"), ("operator_marker", "MIXED_CHANNEL"),
                            ("secrets", "SECRETS"), ("private_staging", "PRIVATE_STAGING")):
            event = replace(PUSH, **{key: 2 if key == "run_attempt" else True})
            self.check(key, dict(channel="ci", event=event), stop("CI", reason, "event"), CI)
        self.check("unknown", dict(channel="other"), stop("INPUT", "CHANNEL", "channel"), ())
        for channel in ("ci", "operator"):
            case = example()
            case.update(channel=channel, event=PUSH)
            self.check("mixed-" + channel, case, stop("INPUT", "FIELDS", "inputs"), ())

    def test_I02_complete_prefix(self):
        for k in (3, 1, 2):
            self.positive("applied-" + str(k), k=k)

    def test_I03_binding(self):
        self.positive()
        for key, value in dict(approval_id="next", operator="bob", role="observer",
                               attempt="try2", operation="RECOVER", valid_from=START-TICK,
                               valid_until=END+TICK, target="other", active="D", previous="A",
                               sha="f"*40, tree="e"*40, manifest_sha256="a"*64).items():
            case = example()
            approval = case["initial"]["approval"]
            if hasattr(approval.package, key):
                approval = replace(approval, package=replace(approval.package, **{key: value}))
            else:
                approval = replace(approval, **{key: value})
            case["initial"]["approval"] = approval
            self.check(key, case, stop("INITIAL", "APPROVAL_MISMATCH"), FIRST)
        case = example()
        case["initial"]["manifest"] = replace(case["initial"]["manifest"], target="other")
        self.check("manifest", case, stop("INITIAL", "MANIFEST_MISMATCH"), FIRST)
        case = example()
        case["result"] = p.evaluate_operator(**case["initial"])
        self.check("injected", case, stop("INPUT", "FIELDS", "inputs"), ())

    def test_I03_projection(self):
        case = example()
        initial = case["initial"]
        result = p.evaluate_operator(**initial)
        approval = initial["approval"]
        expected = (asdict(approval), asdict(result))
        trace = Trace()
        with trace.observe():
            projected = rr._project(result, approval)
        self.assertEqual(projected, expected)
        self.assertEqual(trace.calls, [])
        print("I03 projection control expected OK () actual OK", tuple(trace.calls))
        for name, bad, reason, field in (
            ("missing", None, "TYPE", "Result"),
            ("extra", dict(asdict(result), extra=True), "TYPE", "Result"),
            ("version", replace(result, version=2), "MISMATCH", "result.version"),
            ("bool", replace(result, version=True), "MISMATCH", "result.version"),
            ("decision", replace(result, decision="VERIFY_ONLY"), "MISMATCH", "result.decision"),
            ("reason", replace(result, reason="OTHER"), "MISMATCH", "result.reason"),
            ("attempt", replace(result, attempt="x"), "MISMATCH", "result.attempt"),
            ("no-binding", replace(result, binding=None), "TYPE", "Intent"),
            ("no-package", replace(result, binding=replace(approval, package=None)), "TYPE", "Package"),
            ("zone", replace(result, binding=replace(approval, valid_from=START.astimezone(
                timezone(timedelta(hours=1))))), "MISMATCH", "result.binding.valid_from"),
            ("fold", replace(result, binding=replace(approval, valid_until=END.replace(fold=1))),
             "MISMATCH", "result.binding.valid_until"),
        ):
            target = ("BRIDGE", reason, field)
            trace = Trace()
            with trace.observe(), self.assertRaises(pf.Invalid) as error:
                rr._project(bad, approval)
            print("I03 projection", name, "expected", target, (), "actual", error.exception.args,
                  tuple(trace.calls))
            self.assertEqual(trace.calls, [])
            self.assertEqual(error.exception.args, target)
        for key in ("missing", "extra"):
            args = dict(intent=expected[0], result=deepcopy(expected[1]), **case["middle"], **case["kit"])
            if key == "missing":
                del args["result"]["binding"]["package"]["tree"]
            else:
                args["result"]["binding"]["package"]["extra"] = True
            wanted = stop("POLICY", "FIELDS", "result.binding.package")
            trace = Trace()
            with trace.observe():
                actual = pf.evaluate(**args)
            print("I03 boundary", key, "expected", summary(wanted), ("022",),
                  "actual", summary(actual), tuple(trace.calls))
            self.assertEqual(trace.calls, ["022"])
            self.assertEqual(actual, wanted)

    def test_I04_time_evidence(self):
        for key in ("now", "evidence"):
            case = example()
            del case["middle"][key]
            self.check("missing-middle-" + key, case, stop("PREFLIGHT", "FIELDS", "middle"), FIRST)
        case = example()
        case["initial"]["now"] = START + 2*TICK
        self.check("backward-in-window", case, stop("PREFLIGHT", "BACKWARD", "now"), FIRST)
        for name, instant in (("start", START), ("last", END-TICK)):
            case = example()
            for step in ("initial", "middle", "final"):
                case[step]["now"] = instant
            self.check(name, case, ready(case))
        for step, value, verdict, calls in (
            ("initial", START-TICK, stop("INITIAL", "OUTSIDE_WINDOW"), FIRST),
            ("initial", END, stop("INITIAL", "OUTSIDE_WINDOW"), FIRST),
            ("initial", END+TICK, stop("INITIAL", "OUTSIDE_WINDOW"), FIRST),
            ("initial", START.replace(fold=1), stop("INITIAL", "INVALID_TIME"), FIRST),
            ("middle", END, stop("POLICY", "WINDOW", "now"), CHECK),
            ("middle", START-TICK, stop("PREFLIGHT", "BACKWARD", "now"), FIRST),
            ("middle", START.replace(fold=1), stop("POLICY", "WINDOW", "now"), CHECK),
            ("final", END, stop("FINAL", "OUTSIDE_WINDOW"), FULL),
            ("final", START, stop("FINAL", "BACKWARD", "now"), HISTORY),
            ("final", END.replace(fold=1), stop("FINAL", "INVALID_TIME"), FULL),
        ):
            case = example()
            case[step]["now"] = value
            self.check(step + "-" + value.isoformat() + "-fold" + str(value.fold),
                       case, verdict, calls, internal=ready(case) if step == "final" else None)
        for key, value, reason in (
            ("used", True, "USED"), ("revoked", True, "REVOKED"),
            ("cut_off", False, "NO_CUTOFF"), ("exclusive", False, "NO_EXCLUSIVITY"),
            ("fresh", False, "STALE_TIME"), ("trusted_cache", False, "UNTRUSTED_CACHE"),
            ("tools_verified", False, "TOOLS_CHANGED"), ("tests_complete", False, "TESTS_INCOMPLETE"),
            ("private_staging", True, "PRIVATE_STAGING"), ("state", "UNKNOWN", "UNSAFE_STATE"),
        ):
            for step in ("initial", "middle", "final"):
                case = example()
                if step == "middle":
                    case[step]["evidence"][key] = value
                    verdict = stop("POLICY", "MISMATCH", "evidence." + key)
                    calls = CHECK
                else:
                    case[step]["evidence"] = replace(PROOF, **{key: value})
                    verdict = stop(step.upper(), reason)
                    calls = FIRST if step == "initial" else FULL
                self.check(step + "-" + key, case, verdict, calls,
                           internal=ready(case) if step == "final" else None)

    def test_I05_manifest(self):
        limit = sys.getrecursionlimit()
        self.positive()
        encoding = stop("JSON", "ENCODING", "manifest")
        fields = stop("MANIFEST", "FIELDS", "manifest")
        digest = stop("JSON", "DIGEST", "manifest_sha256")
        duplicate = stop("JSON", "DUPLICATE", "manifest")
        for depth in (7, 8, 9, 3000):
            nested = b"[" * (depth-1) + b"0" + b"]" * (depth-1)
            raw = b'{"a":' + nested + b'}'
            self.check("depth-" + str(depth), example(raw=raw),
                       fields if depth <= 8 else encoding, CHECK, loads=int(depth <= 8))
            if depth == 9:
                case = example()
                case["kit"]["raw"] = raw
                self.check("digest-first", case, digest, CHECK, loads=0)
                self.check("depth-before-duplicate", example(raw=b'{"a":0,"a":' + nested + b'}'),
                           encoding, CHECK, loads=0)
        for name, raw, verdict, loads in (
            ("utf8", bytes([255]), encoding, 0),
            ("duplicate", b'{"a":0,"a":1}', duplicate, 1),
            ("quoted", data.encode({"a": '"'+('['*30)+'}\\'}), fields, 1),
            ("escaped", data.encode({"a": '\\"' + '{'*30 + ']'*30}), fields, 1),
        ):
            self.check(name, example(raw=raw), verdict, CHECK, loads=loads)
        case = example()
        case["kit"]["raw"] += b" "
        self.check("digest", case, digest, CHECK, loads=0)
        self.assertEqual(sys.getrecursionlimit(), limit)

    def test_I06_scope(self):
        for scope in ("full", "www", "api"):
            self.positive(scope, scope=scope)
        for scope, group, key in (("www", "images", "api"), ("api", "images", "www"),
                                  ("www", "scripts", "bundle"), ("api", "www", "version")):
            def change(m):
                m["current"][group][key] = "f"*64
            path = "current." + group + "." + key
            self.check(scope + "-" + path, example(scope=scope, reference_change=change),
                       stop("INHERIT", "MISMATCH", path), CHECK)
        for path, change in (
            ("origin", lambda m: m.update(origin="other")),
            ("platform", lambda m: m.update(platform="linux/arm64")),
            ("previous", lambda m: m.update(previous="A")),
            ("predecessor.images.api", lambda m: m["predecessor"]["images"].update(api="f"*64)),
            ("sql[0].key", lambda m: m["sql"].reverse()),
            ("required", lambda m: m.update(required=2)),
        ):
            self.check(path, example(wire_change=change),
                       stop("MANIFEST", "MISMATCH", "manifest." + path), CHECK)

    def test_I07_sources_resources(self):
        case = example()
        kit = case["kit"]
        kit["local"] = {f"file{i}": i >= 10 for i in range(19)}
        kit["incoming"] = [f"file{i}" for i in range(8)] + ["new"]
        self.assertEqual((len(kit["local"]), list(kit["local"].values()).count(False),
                          len(kit["local"].keys() & set(kit["incoming"]))), (19, 10, 8))
        self.check("19/10/8", case, stop("SOURCE", "CONFLICT", "paths"), CHECK)
        kit["incoming"] = ["new"]
        self.check("disjoint", case, stop("SOURCE", "DIRTY", "paths"), CHECK)
        for absolute in (False, True):
            root = "absolute" if absolute else "relative"
            case = example(absolute=absolute)
            inventory = case["kit"]["inventory"]
            self.assertEqual(len(inventory["mounts"]), 29)
            self.assertEqual(set(inventory["devices"]), {"code", "store"})
            for device, space in inventory["devices"].items():
                self.assertEqual(space["free"], space["peak"] + space["reserve"])
                low = deepcopy(case)
                low["kit"]["inventory"]["devices"][device]["free"] -= 1
                self.check(root + "-" + device, low, stop("RESOURCE", "SPACE", "devices." + device), CHECK)
            self.check(root + "-clean-boundary", case, ready(case))
            for line in inventory["mounts"]:
                changed = deepcopy(case)
                changed["kit"]["after"]["mounts"][line]["object"] = "other"
                self.check(root + "-" + line, changed,
                           stop("MAP2", "MISMATCH", "map.mounts." + line + ".object"), CHECK)
        for which, key, value, stage in (("inventory", "linked", True, "RESOURCE"),
                                         ("before", "device", "code", "MAP1"),
                                         ("after", "device", "code", "MAP2")):
            case = example()
            case["kit"][which]["mounts"]["85"][key] = value
            self.check(which + "-" + key, case, stop(stage, "MISMATCH", "map.mounts.85." + key), CHECK)
        case = example()
        case["kit"]["inventory"]["mounts"]["restore-drill"] = {}
        self.check("restore-drill", case, stop("RESOURCE", "FIELDS", "map.mounts"), CHECK)

    def test_I08_history(self):
        self.positive(k=1)
        for key, value, reason, field in (
            ("mode", "NEW", "MODE", "plan"), ("target", "other", "MISMATCH", "target"),
            ("revision", "c"*40, "MISMATCH", "revision"), ("tree", "d"*40, "MISMATCH", "tree"),
            ("required", True, "INVALID", "required"),
        ):
            case = example()
            case["kit"]["plan"] = replace(case["kit"]["plan"], **{key: value})
            self.check(key, case, stop("SQL", reason, field), CHECK)
        corrupt = (*data.FILES[:2], replace(data.FILES[2], data=b"bad"))
        for name, step, k, changes, reason, field in (
            ("null", "r1", 3, dict(history=(replace(ROWS[0], digest=None),)), "NULL", "entry[0]"),
            ("gap", "r1", 3, dict(history=ROWS[::2]), "DIVERGE", "entry[1]"),
            ("digest", "r1", 3, dict(history=(replace(ROWS[0], digest="e"*64),)), "DIVERGE", "entry[0]"),
            ("target", "r2", 3, dict(target="other"), "TARGET", "observation"),
            ("hidden", "r1", 3, dict(visible=False), "UNKNOWN", "observation"),
            ("empty", "r1", 3, dict(history=()), "EMPTY", "observation"),
            ("outside", "r2", 1, dict(files=corrupt), "FILE", "entry[2]"),
            ("equal", "r2", 3, dict(sequence=10), "STALE", "observation"),
            ("decreasing", "r2", 3, dict(sequence=9), "STALE", "observation"),
            ("shorter", "r2", 3, dict(history=ROWS[:2]), "RACE", "observation"),
            ("extended", "r2", 1, dict(history=ROWS[:2]), "RACE", "observation"),
            ("complete", "r2", 2, dict(history=ROWS), "RACE", "observation"),
            ("unlock1", "r1", 3, dict(locked=False), "LOCK", "observation"),
            ("unlock2", "r2", 3, dict(locked=False), "LOCK", "observation"),
        ):
            case = example(k=k)
            case["kit"][step] = replace(case["kit"][step], **changes)
            self.check(name, case, stop(step.upper(), reason, field),
                       CHECK if reason == "LOCK" else HISTORY)

    def test_I09_returns(self):
        for op in ("RECOVER", "ROLLBACK"):
            self.positive(op, op=op)
            self.check(op + "-prefix", example(op, k=2),
                       stop("RETURN", "INCOMPLETE", "history"), HISTORY)
            self.check(op + "-partial", example(op, scope="api"),
                       stop("REFERENCE", "SCOPE", "scope"), CHECK)
            self.check(op + "-truncated", example(op, wire_change=lambda m: m["sql"].pop()),
                       stop("MANIFEST", "LIST", "manifest.sql"), CHECK)
            for key in ("approval_id", "attempt"):
                case = example(op)
                case["kit"]["prior"][key] = getattr(case["initial"]["approval"], key)
                self.check(op + "-" + key, case, stop("RETURN", "REUSE", key), HISTORY)
            for path, change, reason in (
                ("compatible", lambda d: d.update(compatible=False), "MISMATCH"),
                ("images.api", lambda d: d["images"].update(api="e"*64), "MISMATCH"),
                ("applied", lambda d: d["applied"].pop(), "LIST"),
            ):
                case = example(op)
                change(case["kit"]["prior"])
                self.check(op + "-" + path, case, stop("RETURN", reason, "prior." + path), HISTORY)

    def test_I10_recheck(self):
        self.positive()
        for key, value in (("approval_id", "another"), ("operator", "bob"),
                           ("valid_until", END+TICK)):
            case = example()
            for item in ("request", "approval"):
                case["final"][item] = replace(case["final"][item], **{key: value})
            _, trace = self.check(key, case, stop("FINAL", "MISMATCH", "result.binding." + key),
                                  internal=ready(case))
            self.assertEqual([r.decision for r in trace.results], ["ELIGIBLE_FOR_PREFLIGHT"] * 2)
            self.assertNotEqual(*trace.results)
        for name, change in (
            ("other-valid-kit", lambda d: d.update(kit=example(scope="www")["kit"])),
            ("raw", lambda d: d["kit"].update(raw=b"other")),
            ("type", lambda d: d["kit"]["expected"].update(required=True)),
            ("r2", lambda d: d["kit"].update(r2=replace(d["kit"]["r2"], sequence=12))),
        ):
            case = example()
            change(case["final"])
            self.check(name, case, stop("FINAL", "CHANGED", "kit"), internal=ready(case))
        for name, change, verdict, calls in (
            ("missing", lambda d: d.pop("evidence"), stop("FINAL", "FIELDS", "final"), HISTORY),
            ("none", lambda d: d.update(evidence=None), stop("FINAL", "INVALID_EVIDENCE"), FULL),
            ("interrupted", lambda d: d.update(uninterrupted=False),
             stop("FINAL", "INTERRUPTED", "uninterrupted"), HISTORY),
        ):
            case = example()
            change(case["final"])
            self.check(name, case, verdict, calls, internal=ready(case))

    def test_I11_registry(self):
        for order in ("AB", "BA"):
            registry = Registry()
            reviews = {actor: self.positive(order + "-" + actor)[0] for actor in order}
            self.assertEqual(*reviews.values())
            winner, loser = order
            self.assertEqual(registry.claim(reviews[winner], winner), winner)
            before = deepcopy(vars(registry))
            self.assertEqual(registry.claim(reviews[loser], loser), "STOP")
            self.assertEqual(vars(registry), before)
            self.assertEqual(registry.claims, {"first": winner})
            self.assertEqual(registry.uses, 1)
            print("I11", order, "expected", winner, 1, 0, 0, "actual", registry.claims["first"],
                  registry.uses, 0, 0)
        registry = Registry()
        review = self.positive("before-interruption")[0]
        self.assertEqual(registry.claim(review, "A", interrupted=True), "UNKNOWN")
        before = deepcopy(vars(registry))
        retry = self.positive("retry")[0]
        self.assertEqual(registry.claim(retry, "B"), "STOP")
        self.assertEqual(before, vars(registry))
        self.assertEqual(registry.uses, 1)
        print("I11 retry expected UNKNOWN STOP 1 0 0 actual", registry.claims["first"],
              "STOP", registry.uses, 0, 0)

    def test_I12_repeatability(self):
        case = example(k=1)
        for step in ("initial", "final"):
            for key in ("request", "approval"):
                case[step][key] = replace(case[step][key], operator="sentinel-private")
        expected = ready(case, 1)
        sources = deepcopy((data.FILES, ROWS, PROOF, PR, PUSH, pf.MOUNTS, pf.EVIDENCE))
        first, _ = self.check("first", case, expected)
        with self.assertRaises(FrozenInstanceError):
            first.plan.selected = "predecessor"
        with self.assertRaises(FrozenInstanceError):
            first.plan.pending[0].digest = None
        with self.assertRaises(FrozenInstanceError):
            first.plan = None
        again, _ = self.check("again", case, expected)
        self.assertEqual(first, again)
        case["kit"]["inventory"]["devices"].clear()
        self.assertEqual(first, expected)
        self.check("refusal", case, stop("RESOURCE", "FIELDS", "devices"), CHECK)
        self.assertEqual(sources, (data.FILES, ROWS, PROOF, PR, PUSH, pf.MOUNTS, pf.EVIDENCE))
        case = example()
        for _ in range(34):
            case["kit"]["incoming"] = [case["kit"]["incoming"]]
        self.check("malformed-container", case, stop("KIT", "DEPTH", "kit"), FIRST)

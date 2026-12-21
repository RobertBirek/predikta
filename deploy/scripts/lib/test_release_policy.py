"""Offline examples. Only COORD runs this suite."""

import unittest
from dataclasses import FrozenInstanceError, fields, replace
from datetime import UTC, datetime, timedelta, timezone

import release_policy as p


START = datetime(2030, 1, 1, tzinfo=UTC)
END = START + timedelta(hours=1)
TICK = timedelta(microseconds=1)
NOW = START + timedelta(minutes=5)
PACKAGE = p.Package("lab", "v2", "v1", "a"*40, "b"*40, "c"*64)
REQUEST = p.Intent("grant", "alice", "release_operator", "try1", "UPGRADE",
                   PACKAGE, START, END)
APPROVAL = replace(REQUEST, package=replace(PACKAGE))
MANIFEST = replace(PACKAGE)
COMMON = dict(private_staging=False, trusted_cache=True, tools_verified=True,
              tests_complete=True)
PROOF = p.Evidence(cut_off=True, fresh=True, revoked=False, used=False,
                   exclusive=True, state="UNUSED", **COMMON)
PUSH = p.CIEvent("ci1", "push", "main", "a"*40, None, None, None, None, 1,
                 queued=False, legacy_deploy=False, operator_marker=False,
                 secrets=False, production=False, **COMMON)
PR = replace(PUSH, event="pull_request", origin="own", head="b"*40,
             base="c"*40, merge=PUSH.sha)
VERIFY = "VERIFY_ONLY"
ELIGIBLE = "ELIGIBLE_FOR_PREFLIGHT"
STOP = "STOP"


class MockRegistry:
    """Sequential model of a single atomic claim per approval ID."""

    def __init__(self):
        self.claims = {}
        self.effects = 0
        self.real_uses = self.real_effects = 0

    def finish(self, initial, current, review_ok):
        if (type(initial) is not p.Result or type(current) is not p.Result
                or initial.decision != ELIGIBLE or current.decision != ELIGIBLE
                or type(initial.version) is not int or type(current.version) is not int
                or initial.version != 1 or initial.reason != "OPERATOR_MATCH"
                or type(initial.binding) is not p.Intent
                or initial.attempt != initial.binding.attempt or current != initial
                or review_ok is not True):
            return STOP, "CHECKS"
        # A fresh object distinguishes even two submissions of the same attempt.
        ticket = object()
        winner = self.claims.setdefault(initial.binding.approval_id, ticket)
        if winner is not ticket:
            return STOP, "CLAIMED"
        self.effects += 1
        return "MOCK_GRANTED", "FIRST"


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.registry = MockRegistry()

    def counts(self):
        r = self.registry
        return len(r.claims), r.effects, r.real_uses, r.real_effects

    def check(self, label, actual, decision, reason, before, wins=0):
        delta = tuple(a-b for a, b in zip(self.counts(), before))
        expected = (decision, reason, wins, wins, 0, 0)
        observed = (*actual, *delta)
        print(f"{self._testMethodName}/{label} "
              f"expected={expected} actual={observed} "
              "order=decision,reason,mock_uses,mock_effects,real_uses,real_effects")
        self.assertEqual(observed, expected, label)

    def ci(self, event, reason="ISOLATED_CI", label="ci"):
        before = self.counts()
        result = p.evaluate_ci(event)
        decision = VERIFY if reason == "ISOLATED_CI" else STOP
        self.check(label, (result.decision, result.reason), decision, reason, before)
        self.assertIs(type(result.version), int)
        self.assertEqual(result.version, 1)
        self.assertEqual(result.binding, event if decision == VERIFY else None)
        if decision == VERIFY:
            self.assertEqual(result.attempt, event.attempt)
        self.final(label, result, result, True, "CHECKS")
        return result

    def op(self, reason="OPERATOR_MATCH", *, request=REQUEST, approval=APPROVAL,
           manifest=MANIFEST, evidence=PROOF, now=NOW, label="operator"):
        before = self.counts()
        result = p.evaluate_operator(request, approval, manifest, evidence, now)
        decision = ELIGIBLE if reason == "OPERATOR_MATCH" else STOP
        self.check(label, (result.decision, result.reason), decision, reason, before)
        self.assertIs(type(result.version), int)
        self.assertEqual(result.version, 1)
        self.assertEqual(result.binding, request if decision == ELIGIBLE else None)
        if decision == ELIGIBLE:
            self.assertEqual(result.attempt, request.attempt)
        else:
            self.final(label, result, result, True, "CHECKS")
        return result

    def final(self, label, initial, current, review, reason):
        before = self.counts()
        outcome = self.registry.finish(initial, current, review)
        win = int(reason == "FIRST")
        self.check("final-"+label, outcome, "MOCK_GRANTED" if win else STOP,
                   reason, before, win)

    def test_A01_PR(self):
        for origin in ("own", "fork", "bot"):
            self.ci(replace(PR, origin=origin), label=origin)

    def test_A02_push_main(self):
        self.ci(PUSH)

    def test_A03_push_master(self):
        self.ci(replace(PUSH, branch="master"))

    def test_A04_push_ops(self):
        self.ci(replace(PUSH, branch="ops/predikta-dev-1"))

    def test_A05_retry(self):
        self.ci(replace(PUSH, run_attempt=2), "RETRY")

    def test_A06_queue(self):
        self.ci(replace(PUSH, queued=True), "QUEUE")

    def test_A07_other(self):
        self.ci(replace(PUSH, event="workflow_dispatch"), "UNKNOWN_EVENT")

    def test_A08_manual(self):
        initial = self.op()
        self.final("manual", initial, self.op(label="recheck"), True, "FIRST")

    def test_A09_role(self):
        self.op("ROLE", request=replace(REQUEST, role="viewer"),
                approval=replace(APPROVAL, role="viewer"))

    def test_A10_valid(self):
        self.op("OUTSIDE_WINDOW", now=START-TICK, label="premature")
        self.op(label="inside")

    def test_A11_used(self):
        self.op("USED", evidence=replace(PROOF, used=True))

    def test_A12_sha(self):
        self.op("MANIFEST_MISMATCH", manifest=replace(MANIFEST, sha="d"*40))

    def test_A13_pack(self):
        self.op("MANIFEST_MISMATCH", manifest=replace(MANIFEST, manifest_sha256="d"*64))
        self.op("INVALID_MANIFEST", manifest=None, label="missing")

    def test_A14_lock(self):
        self.op("NO_EXCLUSIVITY", evidence=replace(PROOF, exclusive=False))

    def test_A15_cut(self):
        self.op("NO_CUTOFF", evidence=replace(PROOF, cut_off=False))

    def test_A16_private(self):
        self.op("PRIVATE_STAGING", evidence=replace(PROOF, private_staging=True))

    def test_A17_PR_private(self):
        self.ci(replace(PR, private_staging=True), "PRIVATE_STAGING")

    def test_ci_boundaries(self):
        for field, value, reason in (
            ("operator_marker", True, "MIXED_CHANNEL"),
            ("legacy_deploy", True, "LEGACY_DEPLOY"),
            ("production", True, "PRODUCTION"), ("secrets", True, "SECRETS"),
            ("private_staging", True, "PRIVATE_STAGING"),
            ("trusted_cache", False, "UNTRUSTED_CACHE"),
            ("tools_verified", False, "TOOLS_CHANGED"),
            ("tests_complete", False, "TESTS_INCOMPLETE"),
            ("run_attempt", True, "INVALID_CI"), ("run_attempt", 0, "RETRY"),
            ("event", None, "INVALID_CI"), ("attempt", "", "INVALID_CI"),
            ("sha", "a"*39, "INVALID_CI"),
        ):
            for event in (PR, PUSH):
                self.ci(replace(event, **{field: value}), reason, event.event+"-"+field)
        for branch in ("ops/predikta-", "ops/predikta-x/y", "other", None):
            self.ci(replace(PUSH, branch=branch), "BRANCH", "branch")
        for field in ("head", "base", "merge", "origin"):
            self.ci(replace(PR, **{field: None}), "PR_IDENTITY", field)
            self.ci(replace(PUSH, **{field: getattr(PR, field)}), "PUSH_IDENTITY", field)
        self.ci(replace(PR, head=PR.base), "PR_IDENTITY", "duplicate")
        self.ci(replace(PR, sha=PR.head), "PR_IDENTITY", "head-as-merge")
        self.ci(replace(PR, sha=PR.base), "PR_IDENTITY", "base-as-merge")
        self.ci(replace(PR, origin="other"), "PR_IDENTITY", "origin")
        self.ci(REQUEST, "INVALID_CI", "manual-as-ci")
        self.op("INVALID_INTENT", request=PR, label="ci-as-manual")

    def test_operator_boundaries(self):
        self.op(now=START, label="start")
        self.op(now=END-TICK, label="last")
        self.op("OUTSIDE_WINDOW", now=END, label="end")
        self.op("OUTSIDE_WINDOW", now=END+TICK, label="after")
        for bad in (None, True, NOW.replace(tzinfo=None), NOW.replace(fold=1),
                    NOW.astimezone(timezone(timedelta(hours=1)))):
            self.op("INVALID_TIME", now=bad, label="bad-time")
            for field in ("valid_from", "valid_until"):
                self.op("INVALID_INTENT", approval=replace(APPROVAL, **{field: bad}),
                        label=field)
        self.op("INVALID_INTENT", request=replace(REQUEST, valid_until=START), label="empty")
        self.op("INVALID_INTENT", approval=None, label="missing-grant")
        self.op("INVALID_EVIDENCE", evidence=None, label="missing-evidence")
        self.op("OPERATION", request=replace(REQUEST, operation="NEW"), label="new")
        for operation in ("RECOVER", "ROLLBACK"):
            req = replace(REQUEST, operation=operation, approval_id="separate-"+operation)
            self.op(request=req, approval=replace(req), label=operation)
        for field, value, reason in (
            ("fresh", False, "STALE_TIME"), ("revoked", True, "REVOKED"),
            ("state", "INTERRUPTED_UNKNOWN", "UNSAFE_STATE"),
            ("state", "IN_PROGRESS", "UNSAFE_STATE"), ("state", None, "INVALID_EVIDENCE"),
            ("trusted_cache", False, "UNTRUSTED_CACHE"),
            ("tools_verified", False, "TOOLS_CHANGED"),
            ("tests_complete", False, "TESTS_INCOMPLETE"),
        ):
            self.op(reason, evidence=replace(PROOF, **{field: value}), label=reason)

    def test_exact_identity(self):
        changes = dict(approval_id="other", operator="bob", role="viewer",
                       attempt="try2", operation="ROLLBACK",
                       valid_from=START-TICK, valid_until=END+TICK)
        for key, value in changes.items():
            self.op("APPROVAL_MISMATCH", approval=replace(APPROVAL, **{key: value}),
                    label=key)
        self.op("APPROVAL_MISMATCH", request=replace(REQUEST, operator="bob"),
                label="foreign-operator")
        for key, value in dict(target="other", active="v3", previous="v0",
                               sha="e"*40, tree="f"*40, manifest_sha256="a"*64).items():
            changed = replace(PACKAGE, **{key: value})
            self.op("MANIFEST_MISMATCH", manifest=changed, label="manifest-"+key)
            self.op("APPROVAL_MISMATCH", approval=replace(APPROVAL, package=changed),
                    label="approval-"+key)

    def test_strict_types(self):
        for record in (PR, PROOF):
            for field in fields(record):
                if field.type is bool:
                    bad = replace(record, **{field.name: int(getattr(record, field.name))})
                    if record is PR:
                        self.ci(bad, "INVALID_CI", field.name)
                    else:
                        self.op("INVALID_EVIDENCE", evidence=bad, label=field.name)
        for record in (REQUEST, PACKAGE):
            for field in fields(record):
                for invalid in (None, True, ""):
                    bad = replace(record, **{field.name: invalid})
                    if record is REQUEST:
                        self.op("INVALID_INTENT", request=bad, label=field.name)
                    else:
                        self.op("INVALID_MANIFEST", manifest=bad, label=field.name)
        for key, value in (("sha", "0"*40), ("tree", "g"*40),
                           ("manifest_sha256", "d"*63), ("active", PACKAGE.previous)):
            self.op("INVALID_MANIFEST", manifest=replace(PACKAGE, **{key: value}), label=key)

    def test_final_checks_and_replay(self):
        initial = self.op()
        for field, value in (("version", True), ("version", 2), ("reason", "OTHER"),
                             ("attempt", "try2"), ("decision", VERIFY)):
            self.final(field, replace(initial, **{field: value}), initial, True, "CHECKS")
        for review in (False, None, 1):
            self.final("review", initial, initial, review, "CHECKS")
        expired = self.op("OUTSIDE_WINDOW", now=END)
        self.final("expired", initial, expired, True, "CHECKS")
        changed = replace(REQUEST, attempt="try2")
        other = self.op(request=changed, approval=replace(changed), label="other")
        self.final("substitution", initial, other, True, "CHECKS")
        self.final("first", initial, initial, True, "FIRST")
        self.final("replay", initial, initial, True, "CLAIMED")
        self.final("another-attempt", other, other, True, "CLAIMED")

    def test_competing_orders(self):
        for first, second in (("A", "B"), ("B", "A")):
            self.registry = MockRegistry()
            pending = {name: self.op(label="pending-"+name) for name in ("A", "B")}
            for name, reason in ((first, "FIRST"), (second, "CLAIMED")):
                self.final(name, pending[name], self.op(label="recheck-"+name), True, reason)
            self.assertEqual(self.counts(), (1, 1, 0, 0))

    def test_frozen(self):
        result = self.op()
        for obj, key in ((result, "decision"), (result.binding, "attempt"),
                         (result.binding.package, "target"), (self.ci(PR).binding, "sha")):
            with self.assertRaises(FrozenInstanceError):
                setattr(obj, key, "changed")


if __name__ == "__main__":
    unittest.main()

"""Nowe dane syntetyczne. ID odnoszą się do wymagań aneksu, nie do wyników."""
from dataclasses import replace
from datetime import UTC, datetime
from hashlib import sha256
import unittest

import migration_history as mh


FILES = tuple(mh.File(key, data) for key, data in (
    ("20261216125959_first", b"one\n"),
    ("20261216130000_boundary", b"two\r\n"),
    ("20261216130001_last", b"three"),
))
A, B, C = ROWS = tuple(mh.Entry(f.key, sha256(f.data).hexdigest()) for f in FILES)
EXTRA = mh.Entry("20261216130002_extra", "f" * 64)
PLAN = mh.Plan("synthetic", "a" * 40, "b" * 40, "UPGRADE", 1, ROWS)
TWO = replace(PLAN, manifest=(A, C))
NEW = replace(PLAN, mode="NEW", required=0)


def sample(k=1, plan=PLAN, **changes):
    files = (FILES[0], FILES[2]) if plan is TWO else FILES
    obs = mh.Observation(plan, plan.target, files, plan.manifest[:k],
                         1, True, True, False, False)
    return replace(obs, **changes)


def locked(obs, **changes):
    return replace(replace(obs, sequence=2, locked=True), **changes)


def bad(value):
    return sample(history=(replace(A, digest=value),))


ONE = sample()
PAIR = sample(plan=TWO)
SUFFIX_FILE = replace(FILES[0], key="20261216125959_a__b")
UPGRADE = sample(plan=replace(PLAN, manifest=(replace(A, key=SUFFIX_FILE.key),)),
                 files=(SUFFIX_FILE,))
# ID, R1, stan, powód, k, opcjonalne R2. Wszystkie mają Z/W/V = 0/0/0.
CASES = (
    ("A01", ONE, "PREFIX", "OK", 1),
    ("A02", sample(0, NEW, empty_proven=True), "FRESH", "OK", 0),
    ("A03", sample(0), "STOP", "EMPTY", 0),
    ("A04", sample(0, NEW), "STOP", "UNPROVEN", 0),
    ("A05", sample(3), "COMPLETE", "OK", 3),
    ("A06", sample(column=False), "STOP", "COLUMN", None),
    ("A07", bad(None), "STOP", "NULL", 0),
    ("A08", bad("g"*64), "STOP", "HASH", 0),
    ("A09", bad("0"*64), "STOP", "DIVERGE", 0),
    ("A10", sample(history=(A, C)), "STOP", "DIVERGE", 1),
    ("A11", sample(history=ROWS+(EXTRA,)), "STOP", "DIVERGE", 3),
    ("A12", sample(history=(A, A)), "STOP", "ORDER", 1),
    ("A13", sample(history=(B, A)), "STOP", "ORDER", 0),
    ("A14", sample(visible=False), "STOP", "UNKNOWN", None),
    ("A15", ONE, "STOP", "RACE", 2, locked(sample(2))),
    ("A19", sample(target=""), "STOP", "TARGET", None),
    ("A20", sample(history=(replace(A, key="20260230120000_bad"),)), "STOP", "DATE", 0),
    ("A21", sample(history=(replace(A, key="20261216_bad"),)), "STOP", "FORMAT", 0),
    ("A22", sample(plan=replace(PLAN, manifest=(A, A, C))), "STOP", "M_ORDER", None),
    ("A23", sample(plan=replace(PLAN, manifest=())), "STOP", "MANIFEST", None),
    ("A25", ONE, "PREFIX", "OK", 1, locked(ONE)),
    ("B01", sample(plan=TWO, history=(replace(A, digest=None),)), "STOP", "NULL", 0),
    ("B02", sample(plan=TWO, history=(A, replace(C, digest=None))), "STOP", "NULL", 1),
    ("B03", sample(plan=TWO, history=(replace(A, key=A.key+"_alias"),)), "STOP", "DIVERGE", 0),
    ("B04", sample(plan=replace(TWO, manifest=(A, replace(C, key=A.key+"_tie")))),
     "STOP", "M_ORDER", None),
    ("B05", PAIR, "STOP", "RACE", 2, locked(sample(2, TWO))),
    ("B06", sample(2, TWO), "COMPLETE", "OK", 2, locked(sample(2, TWO))),
    ("C01", sample(plan=replace(PLAN, required=2)), "STOP", "SHORT", 1),
    ("C02", sample(files=FILES[:2]), "STOP", "FILES", None),
    ("C03", sample(plan=TWO, files=FILES), "STOP", "FILES", None),
    ("C04", sample(plan=replace(PLAN, manifest=(B, A, C))), "STOP", "M_ORDER", None),
    ("C05", ONE, "STOP", "LOCK", 1, replace(ONE, sequence=2)),
    ("C06", sample(target="other"), "STOP", "TARGET", None),
    ("C07", sample(history=(B, C)), "STOP", "DIVERGE", 0),
    ("C08", bad(None), "STOP", "NULL", 0),
    ("C09", bad(""), "STOP", "HASH", 0),
    ("C10", bad("a"*63), "STOP", "HASH", 0),
    ("threshold", sample(history=(A, replace(B, digest=None))), "STOP", "NULL", 1),
    ("bytes", sample(files=FILES[:2]+(replace(FILES[2], data=b"three\n"),)), "STOP", "FILE", None),
    ("swap", sample(files=FILES[::-1]), "STOP", "FILE", None),
    ("stale", ONE, "STOP", "STALE", 1, replace(ONE, locked=True)),
    ("target_R2", ONE, "STOP", "TARGET", None, locked(ONE, target="other")),
    ("tree_R2", ONE, "STOP", "IDENTITY", None, locked(ONE, plan=replace(PLAN, tree="c"*40))),
    ("bytes_R2", ONE, "STOP", "FILE", None, locked(ONE, files=FILES[::-1])),
    ("hidden_R2", ONE, "STOP", "UNKNOWN", None, locked(ONE, visible=False)),
    ("type_required", sample(plan=replace(PLAN, required=True)), "STOP", "IDENTITY", None),
    ("type_lock", ONE, "STOP", "EVIDENCE", None, locked(ONE, locked=1)),
    ("type_history", sample(history=None), "STOP", "HISTORY", None),
    ("type_hash", bad(123), "STOP", "HASH", 0),
    ("type_visible", sample(visible=1), "STOP", "UNKNOWN", None),
    ("new_nonempty", sample(1, NEW, empty_proven=True), "STOP", "UNPROVEN", 1),
    ("upgrade_double_underscore", UPGRADE, "COMPLETE", "OK", 1, locked(UPGRADE)),
    ("unknown_mode", sample(plan=replace(PLAN, mode="EXISTING")), "STOP", "IDENTITY", None),
)


class History(unittest.TestCase):
    def setUp(self):
        self.z = self.w = self.v = 0

    def trace(self, first):
        plan = first.plan
        print(self._testMethodName, datetime.now(UTC).isoformat(), mh.VERSION,
              plan.target, first.target, plan.mode, plan.revision, plan.tree,
              "required", plan.required)

    def check(self, report, state, reason, k, counts):
        actual = self.z, self.w, self.v
        print(self._testMethodName, report, "expected", state, reason, k, counts,
              f"k/N={report.k}/{report.n}", "Z/W/V=%s/%s/%s" % actual)
        self.assertEqual((report.state, report.reason, report.k), (state, reason, k))
        self.assertEqual(actual, counts)

    def start_pair(self, first, second):
        self.trace(first)
        r1, r2 = mh.compare(first.plan, first, second)
        for report in (r1, r2):
            self.check(report, "PREFIX", "OK", len(first.history), (0, 0, 0))
            self.assertEqual(report.following, first.plan.manifest[report.k].key)

    def pair(self, first, *, interrupted=None):
        second = locked(first)
        self.start_pair(first, second)
        k = len(first.history)
        if interrupted != "before":
            self.z += 1
            k += 1
        if interrupted:
            self.check(mh.Report("PAIR", "STOP", interrupted, len(first.plan.manifest), k),
                       "STOP", interrupted, k, (int(interrupted == "after"), 0, 0))
        later = replace(second, sequence=3, history=first.plan.manifest[:k])
        return mh.reconcile(first.plan, first, second, later, interrupted != "before")

    def vault_ready(self, report):
        self.w += 1
        return report.state == "COMPLETE" and report.stage == "FINAL"

    def vault(self, report, *, approved=False, failure=False):
        if not self.vault_ready(report):
            return replace(report, state="STOP", reason="INCOMPLETE")
        if approved is not True:
            return replace(report, state="STOP", reason="DENIED")
        self.v += 1
        if failure:
            return replace(report, state="STOP", reason="VAULT")
        return report

    def completed_pair(self, first):
        final = self.pair(first)
        self.assertEqual(final.stage, "FINAL")
        self.assertIsNone(final.following)
        self.assertEqual(final.previous, first.plan.manifest[-1].key)
        self.check(final, "COMPLETE", "OK", len(first.plan.manifest), (1, 0, 0))
        return final

    def test_A16(self):
        self.check(self.pair(ONE, interrupted="before"), "PREFIX", "OK", 1, (0, 0, 0))

    def test_A17(self):
        self.check(self.pair(ONE, interrupted="after"), "PREFIX", "OK", 2, (1, 0, 0))

    def test_A18_before_N(self):
        final = self.pair(ONE)
        self.check(final, "PREFIX", "OK", 2, (1, 0, 0))
        self.check(self.vault(final, approved=True), "STOP", "INCOMPLETE", 2, (1, 1, 0))

    def test_A18_no_consent(self):
        self.check(self.vault(self.completed_pair(sample(2))), "STOP", "DENIED", 3, (1, 1, 0))

    def test_A18_failure(self):
        final = self.completed_pair(sample(2))
        self.check(self.vault(final, approved=True, failure=True), "STOP", "VAULT", 3, (1, 1, 1))

    def test_A24(self):
        first = sample(2)
        second = locked(first)
        self.start_pair(first, second)
        hidden = replace(second, sequence=3, visible=False)
        self.check(mh.reconcile(PLAN, first, second, hidden, None),
                   "STOP", "UNKNOWN", None, (0, 0, 0))
        # Niezależne możliwe ustalenia. Z liczy tylko potwierdzenia w próbie.
        for k, effect, state, reason in (
            (3, True, "COMPLETE", "OK"), (2, False, "PREFIX", "OK"),
            (3, False, "STOP", "CONFLICT"), (2, True, "STOP", "CONFLICT"),
            (3, None, "STOP", "UNKNOWN"), (3, 1, "STOP", "UNKNOWN"),
        ):
            with self.subTest(k=k, effect=effect):
                print("A24", k, repr(effect))
                later = replace(second, sequence=4, history=ROWS[:k])
                self.check(mh.reconcile(PLAN, first, second, later, effect),
                           state, reason, k, (0, 0, 0))

    def test_B07(self):
        final = self.completed_pair(PAIR)
        self.assertTrue(self.vault_ready(final))
        self.check(final, "COMPLETE", "OK", 2, (1, 1, 0))

    def test_C11(self):
        self.completed_pair(sample(2, replace(PLAN, required=2)))


def decision(first, state, reason, k, second=None):
    def test(self):
        self.trace(first)
        if second is None:
            result = mh.inspect(first.plan, first)
            self.assertEqual(result.stage, "R1")
        else:
            r1, result = mh.compare(first.plan, first, second)
            self.check(r1, "COMPLETE" if first.history == first.plan.manifest else "PREFIX",
                       "OK", len(first.history), (0, 0, 0))
            self.assertEqual(result.stage, "R2")
        self.check(result, state, reason, k, (0, 0, 0))
        if state != "STOP":
            self.assertEqual(result.n, len(first.plan.manifest))
            self.assertEqual(result.previous, first.history[-1].key if k else None)
            self.assertEqual(result.following, first.plan.manifest[k].key if k < result.n else None)
            self.assertEqual(len(result.manifest_hash), 64)
            self.assertEqual(len(result.history_hash), 64)
    return test


for name, *args in CASES:
    setattr(History, "test_" + name, decision(*args))


if __name__ == "__main__":
    unittest.main()

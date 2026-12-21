"""COORD only. Explicit laboratory controller, no discovery outside /case."""

from contextlib import closing
from dataclasses import fields, replace
from datetime import timedelta
from hashlib import sha256
from itertools import count
import os
from pathlib import Path
import sqlite3
import unittest
from unittest.mock import patch

import release_authorization as a
import test_release_review as fixture
from test_release_review import START, END, TICK, example


serial = count()
ROOT = Path("/lab")
OK = "CONSUMED_DEV"
SECRET_MARKER = "private-synthetic-marker"


def create():
    name = "case" + str(next(serial))
    lab = a.Lab(ROOT / (name + ".db"), ROOT / (name + ".count"), name)
    for path, schema in ((lab.registry, a.REGISTRY), (lab.counter, a.COUNTER)):
        with path.open("xb"):
            pass
        with closing(sqlite3.connect(path)) as db:
            for ddl in schema:
                db.execute(ddl)
            db.execute("INSERT INTO meta VALUES(?,1)", (name,))
            db.commit()
    return lab


def issue(lab, reference):
    intent = reference["initial"]["approval"]
    target = intent.package.target
    digest = a.binding(reference)
    with a.transaction(lab, write=True) as db:
        db.execute("""INSERT INTO targets VALUES(?,1,1,0,NULL)
                   ON CONFLICT(target) DO NOTHING""", (target,))
        t = a.one(db, "SELECT * FROM targets WHERE target=?", (target,))
        a.require(t["owner"] is None, "OCCUPIED")
        db.execute("""INSERT INTO grants VALUES(?,1,?,?,?,?,?,?,0,'UNUSED')""",
                   (intent.approval_id, intent.attempt, target, intent.operation,
                    digest, t["generation"], t["evidence"]))
    with a.transaction(lab, counter=True, write=True) as db:
        db.execute("INSERT INTO receipts VALUES(?,?,?,?,NULL)",
                   (intent.attempt, intent.approval_id, target, digest))
    return t["generation"]


def setup_case(op="UPGRADE", **options):
    lab = create()
    issue(lab, example(op, **options))
    return lab


def sample(case=None, now=START, generation=1):
    case = example() if case is None else case
    for part in ("initial", "middle", "final"):
        case[part]["now"] = now
    return a.Sample(case, case["initial"]["approval"].attempt, generation, 1, now, now)


def other_target():
    case = example(reference_change=lambda m: m.update(target="east"))
    for part in ("initial", "final"):
        data = case[part]
        package = replace(data["manifest"], target="east")
        data["manifest"] = package
        for key in ("request", "approval"):
            data[key] = replace(data[key], package=package, approval_id="east1")
    for kit in (case["kit"], case["final"]["kit"]):
        kit["plan"] = replace(kit["plan"], target="east")
        for key in ("r1", "r2"):
            kit[key] = replace(kit[key], target="east", plan=kit["plan"])
    return case


def rename(case, grant, attempt):
    for kit in (case["kit"], case["final"]["kit"]):
        kit["expected"]["attempt"] = attempt
        kit["raw"] = fixture.data.encode(kit["expected"])
    digest = sha256(case["kit"]["raw"]).hexdigest()
    for part in ("initial", "final"):
        side = case[part]
        package = replace(side["manifest"], manifest_sha256=digest)
        side["manifest"] = package
        for key in ("request", "approval"):
            side[key] = replace(side[key], package=package, approval_id=grant, attempt=attempt)
    return case


def sql(lab, statement, *, counter=False):
    with a.transaction(lab, counter=counter, write=True) as db:
        db.execute(statement)


def state(lab, target="lab"):
    with a.transaction(lab) as db:
        owner, fence = a.one(db, "SELECT owner,fence FROM targets WHERE target=?", (target,))
        uses = a.one(db, """SELECT count(*) FROM grants
                     WHERE target=? AND state='CONSUMED'""", (target,))[0]
        phases = tuple(r[0] for r in db.execute(
            "SELECT phase FROM audit WHERE target=? ORDER BY seq", (target,)))
        attempts = a.one(db, "SELECT count(*) FROM attempts WHERE target=?", (target,))[0]
        if attempts != uses or attempts != phases.count("CLAIMED"):
            raise AssertionError("partial decision")
    with a.transaction(lab, counter=True) as db:
        effects = a.one(db, "SELECT count(fence) FROM receipts WHERE target=?", (target,))[0]
    return uses, owner, fence, effects, phases


EMPTY = (0, None, 0, 0, ())
DONE = (1, None, 1, 1, ("CLAIMED", "DONE"))


def held(n=0):
    return (1, "try1", 1, n, ("CLAIMED",))


def spawn(lab, pause=None, crash=None, key="first", read=sample):
    """Fork without live connections. One duplex channel per child."""
    out, send = os.pipe()
    receive, gate = os.pipe()
    directory = ROOT / ("worker" + str(next(serial)))
    directory.mkdir()
    pid = os.fork()
    if pid == 0:
        os.close(out)
        os.close(gate)
        try:
            os.chdir(directory)

            def hook(point):
                if point == pause:
                    os.write(send, b"R")
                    if os.read(receive, 1) != b"G":
                        os._exit(92)
                if point == crash:
                    os._exit(73)

            result = a.consume(lab, key, read, checkpoint=hook)
            os.write(send, ("|".join((result.decision, result.stage, result.reason))).encode())
            os._exit(0)
        except BaseException:
            os._exit(91)
    os.close(send)
    os.close(receive)
    print("fork", pid, directory, lab.identity, pause, crash, flush=True)
    return pid, out, gate


def wait_ready(worker):
    pid, out, _ = worker
    if os.read(out, 1) != b"R":
        raise AssertionError("missing barrier")
    print("ready", pid, flush=True)


def go(worker):
    print("go", worker[0], flush=True)
    os.write(worker[2], b"G")


def join(worker, status=0):
    pid, out, gate = worker
    os.close(gate)
    result = os.read(out, 512).decode()
    os.close(out)
    _, code = os.waitpid(pid, 0)
    print("exit", pid, code, result, flush=True)
    if os.waitstatus_to_exitcode(code) != status:
        raise AssertionError("unexpected child exit")
    return result.split("|")[0]


class Authorization(unittest.TestCase):
    def check(self, lab, expected, target="lab"):
        actual = state(lab, target)
        print(lab.identity, target, actual, "real=0", flush=True)
        self.assertEqual(actual, expected)

    def deny(self, lab, read=sample, key="first", expected=EMPTY, hook=lambda p: None):
        result = a.consume(lab, key, read, checkpoint=hook)
        print(lab.identity, result, flush=True)
        self.assertEqual(result.decision, "STOP")
        self.assertTrue(result.stage and result.reason)
        self.assertNotIn(SECRET_MARKER, repr(result))
        self.check(lab, expected)
        return result

    def test_A01(self):
        lab = setup_case()
        self.assertEqual(a.verify_ci(fixture.PUSH).decision, "VERIFY_ONLY")
        self.assertEqual(a.verify_ci(fixture.PR).decision, "VERIFY_ONLY")
        self.assertEqual(a.verify_ci(True).decision, "STOP")
        self.deny(lab, key="unknown")
        for fake in (True, None, "READY", fixture.ready(example()), fixture.ready(example()).plan,
                     a.binding(example()), dict(channel="ci", event=fixture.PUSH)):
            self.deny(lab, lambda: fake)
        for key in ("approval", "request", "evidence"):
            value = sample()
            del value.case["initial"][key]
            self.deny(lab, lambda: value)
        value = sample()
        value.case["initial"]["request"] = replace(value.case["initial"]["request"], role="ci")
        self.deny(lab, lambda: value)
        trace = fixture.Trace()
        with trace.observe():
            result = a.consume(lab, "first", sample)
        self.assertEqual(result.decision, OK)
        self.assertEqual(tuple(trace.calls), fixture.FULL * 3)
        self.check(lab, DONE)

    def test_A02(self):
        lab = setup_case()
        for field in fields(a.Sample):
            with self.subTest(field=field.name):
                self.deny(lab, lambda: replace(sample(), **{field.name: True
                          if field.name in ("generation", "version", "evidence") else None}))
        initial = example()["initial"]
        for key in ("approval", "manifest", "evidence"):
            for field in fields(initial[key]):
                with self.subTest(key=key, field=field.name):
                    old = getattr(initial[key], field.name)
                    new = (not old if type(old) is bool else old + TICK
                           if type(old) is type(START) else "different")
                    for value in (new, 1):
                        s = sample()
                        s.case["initial"][key] = replace(initial[key], **{field.name: value})
                        self.deny(lab, lambda: s)
        for key in example()["kit"]:
            with self.subTest(key=key):
                s = sample()
                kit = s.case["kit"]
                kit[key] = kit[key] + b" " if key == "raw" else True
                self.deny(lab, lambda: s)
        for key in example()["kit"]["expected"]:
            s = sample()
            s.case["kit"]["expected"][key] = True
            self.deny(lab, lambda: s)
        for field in ("generation", "evidence"):
            lab = setup_case()
            image = ["original"]

            def aba(point):
                if point == "ready":
                    for value in ("changed", "original"):
                        image[0] = value
                        sql(lab, f"UPDATE targets SET {field}={field}+1")

            self.assertEqual(self.deny(lab, hook=aba).stage, "DECIDE")
            self.assertEqual(image, ["original"])
        for index in (1, 2, 3, 4):
            lab = setup_case()
            reads = [sample() for _ in range(5)]
            reads[index] = replace(reads[index], evidence=3)
            self.deny(lab, iter(reads).__next__, expected=EMPTY if index < 3 else held())

    def test_A03(self):
        for now in (START, END - TICK):
            lab = setup_case()
            self.assertEqual(a.consume(lab, "first", lambda: sample(now=now)).decision, OK)
            self.check(lab, DONE)
        for now in (START - TICK, END):
            self.deny(setup_case(), lambda: sample(now=now))
        self.deny(setup_case(), lambda: replace(sample(), observed=START-timedelta(seconds=2)))
        self.deny(setup_case(), iter([sample(now=START+TICK), sample()]).__next__)
        for index in (2, 3, 4):
            reads = [sample()] * index + [sample(now=END)]
            self.deny(setup_case(), iter(reads).__next__, expected=EMPTY if index == 2 else held())
        for point in ("ready", "after_commit"):
            lab = setup_case()

            def revoke(step):
                if step == point:
                    sql(lab, "UPDATE grants SET revoked=1")

            self.assertEqual(self.deny(lab, hook=revoke, expected=EMPTY if point == "ready"
                                      else held()).reason, "VERSION_OR_REVOKED")

    def test_A04(self):
        lab = setup_case()
        self.check(lab, EMPTY)
        self.assertEqual(join(spawn(lab)), OK)
        self.check(lab, DONE)
        self.assertEqual(join(spawn(lab)), "STOP")
        self.check(lab, DONE)
        for grant, attempt in (("first", "new"), ("new", "try1")):
            with self.assertRaises(sqlite3.IntegrityError):
                issue(lab, rename(example(), grant, attempt))
        self.check(lab, DONE)

    def race(self, order):
        for i in range(10):
            lab = setup_case()
            print("race", order, i, flush=True)
            self.check(lab, EMPTY)
            pair = [spawn(lab, "ready"), spawn(lab, "ready")]
            for worker in pair:
                wait_ready(worker)
            if order == "both":
                for worker in pair:
                    go(worker)
                self.assertCountEqual([join(w) for w in pair], [OK, "STOP"])
            else:
                for index, expected in zip(order, (OK, "STOP")):
                    go(pair[index])
                    self.assertEqual(join(pair[index]), expected)
            self.check(lab, DONE)

    def test_A05_AB(self):
        self.race((0, 1))

    def test_A05_BA(self):
        self.race((1, 0))

    def test_A05_both(self):
        self.race("both")

    def test_A06(self):
        lab = setup_case()
        issue(lab, rename(example(), "fourth", "try4"))
        issue(lab, example("RECOVER"))
        issue(lab, example("ROLLBACK"))
        issue(lab, rename(other_target(), "east1", "eastTry"))
        worker = spawn(lab, "after_commit")
        wait_ready(worker)
        try:
            self.check(lab, held())
            for key, op in (("second", "RECOVER"), ("third", "ROLLBACK"), ("fourth", "UPGRADE")):
                def read():
                    return sample(rename(example(), key, "try4") if key == "fourth" else example(op))
                self.assertEqual(self.deny(lab, read, key, held()).reason, "OCCUPIED")
            with a.transaction(lab, write=True) as db:
                for key, fence in (("first", 2), ("second", 1)):
                    grant = a.one(db, "SELECT * FROM grants WHERE id=?", (key,))
                    with self.assertRaises(a.Refusal):
                        a._finish(db, grant, fence, START, "DONE", 0, 1)
            self.check(lab, held())
            self.check(lab, EMPTY, "east")
            result = a.consume(lab, "east1", lambda: sample(rename(other_target(), "east1", "eastTry")))
            self.assertEqual(result.decision, OK)
            self.check(lab, DONE, "east")
            self.check(lab, held())
        finally:
            go(worker)
            self.assertEqual(join(worker), OK)
        self.check(lab, DONE)
        self.deny(lab, lambda: sample(example("RECOVER")), "second", DONE)
        generation = issue(lab, rename(example(), "next", "nextTry"))
        worker = spawn(lab, "after_commit", key="next",
                       read=lambda: sample(rename(example(), "next", "nextTry"),
                                           generation=generation))
        wait_ready(worker)
        try:
            with a.transaction(lab, write=True) as db:
                old = a.one(db, "SELECT * FROM grants WHERE id='first'")
                new = a.one(db, "SELECT * FROM grants WHERE id='next'")
                for grant in (old, new):
                    with self.assertRaises(a.Refusal):
                        a._finish(db, grant, 1, START, "DONE", 1, 2)
                with self.assertRaises(a.Refusal):
                    a._load(db, "first", 1)
            self.check(lab, (2, "nextTry", 2, 1, DONE[-1] + ("CLAIMED",)))
        finally:
            go(worker)
            self.assertEqual(join(worker), OK)
        self.check(lab, (2, None, 2, 2, DONE[-1] * 2))

    def test_A07(self):
        for point, expected in (("before_commit", EMPTY), ("after_commit", held()),
                                ("after_mock", held(1))):
            lab = setup_case()
            self.check(lab, EMPTY)
            join(spawn(lab, crash=point), 73)
            self.check(lab, expected)
            if point != "before_commit":
                self.assertEqual(join(spawn(lab)), "STOP")
                self.check(lab, expected)
                self.deny(lab, lambda: sample(now=END), expected=expected)

    def test_A08(self):
        lab = setup_case()
        missing = ROOT / "absent.db"
        for bad in (replace(lab, registry=missing), replace(lab, counter=missing),
                    replace(lab, identity="other")):
            result = a.consume(bad, "first", sample)
            print(result)
            self.assertEqual(result.decision, "STOP")
            self.assertFalse(missing.exists())
            self.check(lab, EMPTY)
        with a.transaction(lab, write=True):
            result = a.consume(lab, "first", sample)
            print(result)
            self.assertEqual(result.reason, "SQLITE_BUSY")
        self.check(lab, EMPTY)
        for field in ("version=2", "state='UNKNOWN'", "revoked=2"):
            lab = setup_case()
            sql(lab, "UPDATE grants SET " + field)
            self.deny(lab)
        lab = setup_case()
        lab.registry.chmod(0o400)
        try:
            self.deny(lab)
        finally:
            lab.registry.chmod(0o600)
        sql(lab, "CREATE TABLE unexpected(x)")
        result = a.consume(lab, "first", sample)
        print(result)
        self.assertEqual(result.reason, "SCHEMA")
        with closing(sqlite3.connect(lab.registry.as_uri()+"?mode=ro", uri=True)) as db:
            self.assertEqual(db.execute("SELECT state FROM grants").fetchall(), [("UNUSED",)])
            self.assertEqual(db.execute("SELECT owner,fence FROM targets").fetchall(), [(None, 0)])
        with a.transaction(lab, counter=True) as ledger:
            self.assertEqual(a.one(ledger, "SELECT count(fence) FROM receipts")[0], 0)
        print(lab.identity, EMPTY, "real=0")
        for phase in ("CLAIMED", "DONE"):
            lab = setup_case()
            original = a._audit

            def broken(db, grant, fence, now, which, *args):
                if which == phase:
                    db.execute("INSERT INTO audit(seq) VALUES(1)")
                original(db, grant, fence, now, which, *args)

            with patch.object(a, "_audit", broken):
                result = self.deny(lab, expected=EMPTY if phase == "CLAIMED" else held(1))
                self.assertTrue(result.reason.startswith("SQLITE_CONSTRAINT"))
        lab = setup_case()

        def lost(point):
            if point == "after_commit":
                raise OSError(SECRET_MARKER)

        self.assertEqual(self.deny(lab, hook=lost, expected=held()).stage, "COMMITTED")
        self.deny(lab, expected=held())
        self.assertNotIn(SECRET_MARKER.encode(), lab.registry.read_bytes())
        self.assertNotIn(example()["kit"]["raw"], lab.registry.read_bytes())
        unavailable = replace(lab, registry=missing)
        self.assertEqual(a.reconcile(unavailable, "first", START, quiescent=True).reason, "UNKNOWN")
        self.assertFalse(missing.exists())
        self.check(lab, held())
        lab = setup_case()
        self.assertEqual(a.consume(lab, "first", sample).decision, OK)
        with a.transaction(lab) as db:
            rows = db.execute("SELECT * FROM audit ORDER BY seq").fetchall()
            self.assertEqual([tuple(row) for row in rows], [
                (1, 1, "CLAIMED", "first", "try1", "lab", "UPGRADE", 1,
                 a.stamp(START), OK, "MATCH", 0, 1, 0, 0, 0, 0),
                (2, 1, "DONE", "first", "try1", "lab", "UPGRADE", 1,
                 a.stamp(START), OK, "DONE", 1, 1, 0, 1, 0, 0)])

    def test_A09(self):
        for point, reason, n in (("after_commit", "EXCLUDED", 0), ("after_mock", "CONFIRMED", 1)):
            lab = setup_case()
            join(spawn(lab, crash=point), 73)
            self.check(lab, held(n))
            self.assertEqual(a.reconcile(lab, "first", START, quiescent=False).reason, "UNKNOWN")
            self.check(lab, held(n))
            self.assertEqual(a.reconcile(lab, "first", START, quiescent=True).reason, reason)
            resolved = (1, None, 1, n, ("CLAIMED", reason))
            self.deny(lab, expected=resolved)
            generation = issue(lab, example("RECOVER"))
            result = a.consume(lab, "second", lambda: sample(example("RECOVER"), generation=generation))
            self.assertEqual(result.decision, OK)
            self.check(lab, (2, None, 2, n+1, resolved[-1] + DONE[-1]))
        for fault in ("DELETE FROM receipts", "UPDATE receipts SET fence=7"):
            lab = setup_case()
            join(spawn(lab, crash="after_commit"), 73)
            sql(lab, fault, counter=True)
            self.assertEqual(a.reconcile(lab, "first", START, quiescent=True).reason, "UNKNOWN")
            self.check(lab, held(int(fault.startswith("UPDATE"))))
        for op, key in (("RECOVER", "second"), ("ROLLBACK", "third")):
            lab = setup_case(op)
            self.deny(lab, lambda: sample(example(op)), key="first")
            self.assertEqual(a.consume(lab, key, lambda: sample(example(op))).decision, OK)
            self.check(lab, DONE)
            for problem in ("prior", "scope", "prefix", "short"):
                def invalid():
                    case = example(op, k=2 if problem == "prefix" else 3,
                                   scope="www" if problem == "scope" else "full")
                    for kit in (case["kit"], case["final"]["kit"]):
                        if problem == "prior":
                            kit["prior"]["attempt"] = "alien"
                        if problem == "short":
                            kit["prior"]["applied"].pop()
                    return case
                lab = create()
                issue(lab, example(op) if problem == "prior" else invalid())
                self.deny(lab, lambda: sample(invalid()), key)

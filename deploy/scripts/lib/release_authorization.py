"""PRED-025. Synthetic DEV only. The controller owns paths, references and reads."""

from contextlib import contextmanager
from dataclasses import dataclass, fields
from datetime import UTC, datetime, timedelta
from hashlib import sha256
import json
from pathlib import Path
import sqlite3

import migration_history as mh
import release_policy as policy
import release_review as review


@dataclass(frozen=True)
class Lab:
    registry: Path
    counter: Path
    identity: str


@dataclass(frozen=True)
class Sample:
    case: dict
    attempt: str
    generation: int
    evidence: int
    observed: datetime
    now: datetime
    source: str = "controller"
    version: int = 1
    continuous: bool = True


@dataclass(frozen=True)
class Result:
    decision: str
    stage: str
    reason: str


# Only the test controller creates these tables. Compare the complete stored DDL.
META = "CREATE TABLE meta(id TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT"
REGISTRY = (
    META,
    """CREATE TABLE targets(
    target TEXT PRIMARY KEY, generation INTEGER NOT NULL, evidence INTEGER NOT NULL,
    fence INTEGER NOT NULL, owner TEXT UNIQUE) STRICT""",
    """CREATE TABLE grants(
    id TEXT PRIMARY KEY, version INTEGER NOT NULL, attempt TEXT UNIQUE NOT NULL,
    target TEXT NOT NULL, operation TEXT NOT NULL, binding TEXT NOT NULL,
    generation INTEGER NOT NULL, evidence INTEGER NOT NULL,
    revoked INTEGER NOT NULL, state TEXT NOT NULL) STRICT""",
    """CREATE TABLE attempts(
    attempt TEXT PRIMARY KEY, grant_id TEXT UNIQUE NOT NULL, target TEXT NOT NULL,
    fence INTEGER NOT NULL, phase TEXT NOT NULL, baseline INTEGER NOT NULL,
    UNIQUE(target,fence)) STRICT""",
    """CREATE TABLE audit(
    seq INTEGER PRIMARY KEY, version INTEGER NOT NULL, phase TEXT NOT NULL,
    grant_id TEXT NOT NULL, attempt TEXT NOT NULL, target TEXT NOT NULL,
    operation TEXT NOT NULL, fence INTEGER NOT NULL, utc TEXT NOT NULL,
    decision TEXT NOT NULL, reason TEXT NOT NULL, uses_before INTEGER NOT NULL,
    uses_after INTEGER NOT NULL, mock_before INTEGER NOT NULL, mock_after INTEGER,
    real_before INTEGER NOT NULL, real_after INTEGER NOT NULL,
    UNIQUE(attempt,phase)) STRICT""",
)
COUNTER = (
    META,
    """CREATE TABLE receipts(
    attempt TEXT PRIMARY KEY, grant_id TEXT UNIQUE NOT NULL, target TEXT NOT NULL,
    binding TEXT NOT NULL, fence INTEGER, UNIQUE(target,fence)) STRICT""",
)


class Refusal(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Refusal(reason)


def one(db, sql, args=()):
    rows = db.execute(sql, args).fetchmany(2)
    require(len(rows) == 1, "MISSING_OR_AMBIGUOUS")
    return rows[0]


def change(db, sql, args):
    require(db.execute(sql, args).rowcount == 1, "CONFLICT")


@contextmanager
def transaction(lab, *, counter=False, write=False):
    path = lab.counter if counter else lab.registry
    require(type(lab.identity) is str and lab.identity and path.is_absolute()
            and path.parent == Path("/lab") and not path.is_symlink()
            and path.is_file(), "STORE")
    mode = "rw" if write else "ro"
    db = sqlite3.connect(path.as_uri() + "?mode=" + mode, uri=True,
                         timeout=0.25, isolation_level=None)
    try:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        schema = COUNTER if counter else REGISTRY
        actual = tuple(r[0] for r in db.execute(
            "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid"))
        require(actual == schema, "SCHEMA")
        require(tuple(one(db, "SELECT id,version FROM meta")) == (lab.identity, 1),
                "IDENTITY")
        yield db
        db.commit()
    finally:
        db.close()  # uncommitted changes roll back, no retry


def stamp(value):
    require(type(value) is datetime and value.tzinfo is UTC and not value.fold, "UTC")
    return value.isoformat(timespec="microseconds")


def _typed(value):
    kind = type(value)
    if kind is dict:
        require(all(type(k) is str for k in value), "KEY")
        return ["map", {k: _typed(v) for k, v in value.items()}]
    if kind in (tuple, list):
        return [kind.__name__, [_typed(v) for v in value]]
    if kind in (policy.Intent, policy.Package, policy.Evidence,
                mh.Plan, mh.Observation, mh.Entry, mh.File):
        return [kind.__name__, {f.name: _typed(getattr(value, f.name)) for f in fields(kind)}]
    if kind is datetime:
        return ["utc", stamp(value)]
    if kind is bytes:
        return ["bytes", sha256(value).hexdigest()]
    require(kind in (str, int, bool, type(None)), "TYPE")
    return [kind.__name__, value]


def binding(case):
    """Bind all non-clock inputs including exact bytes, prior, observations and trust."""
    fixed = case.copy()
    for part in ("initial", "middle", "final"):
        fixed[part] = case[part].copy()
        del fixed[part]["now"]
    return sha256(json.dumps(_typed(fixed), sort_keys=True,
                             separators=(",", ":")).encode()).hexdigest()


def verify_ci(event):
    verdict = review.evaluate(channel="ci", event=event)
    return Result(verdict.decision, verdict.stage, verdict.reason)


def _load(db, key, fence=None):
    g = one(db, "SELECT * FROM grants WHERE id=?", (key,))
    t = one(db, "SELECT * FROM targets WHERE target=?", (g["target"],))
    require(g["version"] == 1 and g["revoked"] == 0, "VERSION_OR_REVOKED")
    require(t["fence"] >= 0 and g["generation"] > 0 and
            g["evidence"] == t["evidence"] > 0, "EVIDENCE")
    if fence is None:
        require(g["state"] == "UNUSED", "USED_OR_UNKNOWN")
        require(t["owner"] is None, "OCCUPIED")
        require(t["generation"] == g["generation"], "GENERATION")
    else:
        require(g["state"] == "CONSUMED" and t["owner"] == g["attempt"]
                and t["fence"] == fence and t["generation"] == g["generation"] + 1,
                "LOST_OWNERSHIP")
    return g, t


def _check(g, sample, previous=None, *, evaluate=True):
    require(type(sample) is Sample and type(sample.source) is str
            and sample.source == "controller" and sample.continuous is True, "SOURCE")
    for field in ("version", "generation", "evidence"):
        value = getattr(sample, field)
        require(type(value) is int and value == g[field], "VERSION_OR_GENERATION")
    require(type(sample.attempt) is str and sample.attempt == g["attempt"], "ATTEMPT")
    stamp(sample.now)
    stamp(sample.observed)
    require(timedelta(0) <= sample.now - sample.observed <= timedelta(seconds=1), "STALE")
    if previous is not None:
        require(previous.now <= sample.now and previous.observed <= sample.observed, "BACKWARD")
    case = sample.case
    require(type(case) is dict and case["channel"] == "operator", "CHANNEL")
    for part in ("initial", "middle", "final"):
        require(stamp(case[part]["now"]) == stamp(sample.now), "CLOCK")
    intent = case["initial"]["approval"]
    require(type(intent) is policy.Intent and intent.approval_id == g["id"]
            and intent.attempt == g["attempt"] and intent.package.target == g["target"]
            and intent.operation == g["operation"] and intent.role == "release_operator",
            "INTENT")
    require(intent.valid_from <= sample.now < intent.valid_until, "WINDOW")
    require(binding(case) == g["binding"], "BINDING")
    if evaluate:
        verdict = review.evaluate(**case)
        require(verdict.decision == "READY_FOR_OPERATOR_REVIEW" and
                type(verdict.plan) is review.pf.Review, "REVIEW_024")
        return verdict


def _receipt(db, g):
    row = one(db, """SELECT fence FROM receipts WHERE attempt=? AND grant_id=?
              AND target=? AND binding=?""",
              (g["attempt"], g["id"], g["target"], g["binding"]))
    total = one(db, "SELECT count(fence) FROM receipts WHERE target=?", (g["target"],))[0]
    return row[0], total


def _history(db, ledger, target, completed):
    """The two independent histories must agree before the current claim."""
    rows = db.execute("""SELECT a.fence,a.phase,a.attempt,a.grant_id,g.binding,
                       h.mock_before,h.mock_after,a.baseline
                       FROM attempts a JOIN grants g ON g.id=a.grant_id
                       AND g.attempt=a.attempt AND g.target=a.target AND g.state='CONSUMED'
                       JOIN audit h ON h.attempt=a.attempt AND h.phase=a.phase
                       AND h.target=a.target AND h.fence=a.fence AND h.grant_id=a.grant_id
                       WHERE a.target=? AND a.fence<=? ORDER BY a.fence""",
                      (target, completed))
    expected = []
    number = 0
    for number, row in enumerate(rows, 1):
        fence, phase, attempt, key, digest, before, after, baseline = row
        require(fence == number and phase in ("DONE", "CONFIRMED", "EXCLUDED")
                and baseline == before == len(expected), "HISTORY")
        if phase != "EXCLUDED":
            expected.append((fence, attempt, key, digest))
        require(after == len(expected), "HISTORY")
    receipts = ledger.execute("""SELECT fence,attempt,grant_id,binding FROM receipts
                              WHERE target=? AND fence<=? ORDER BY fence""",
                              (target, completed))
    require(number == completed and expected == list(map(tuple, receipts)), "HISTORY")
    return len(expected)


def _audit(db, g, fence, now, phase, decision, reason, before, after):
    utc = stamp(now)
    last = one(db, "SELECT max(utc) FROM audit WHERE target=?", (g["target"],))[0]
    require(last is None or utc >= last, "BACKWARD")
    change(db, """INSERT INTO audit VALUES(NULL,1,?,?,?,?,?,?,?,?,?,?,1,?,?,0,0)""",
           (phase, g["id"], g["attempt"], g["target"], g["operation"], fence,
            utc, decision, reason, int(phase != "CLAIMED"), before, after))


def _owned(db, g, fence):
    require(type(fence) is int and fence > 0, "FENCE")
    return one(db, """SELECT a.baseline FROM attempts a JOIN targets t
        ON t.target=a.target AND t.owner=a.attempt AND t.fence=a.fence
        JOIN audit h ON h.attempt=a.attempt AND h.grant_id=a.grant_id
        AND h.fence=a.fence AND h.target=a.target AND h.phase='CLAIMED'
        AND h.mock_before=a.baseline AND h.mock_after=a.baseline
        WHERE a.attempt=? AND a.grant_id=? AND a.target=? AND a.fence=?
        AND a.phase='CLAIMED' AND h.operation=? AND h.version=1""",
        (g["attempt"], g["id"], g["target"], fence, g["operation"]))[0]


def _finish(db, g, fence, now, phase, before, after):
    _owned(db, g, fence)
    change(db, """UPDATE attempts SET phase=? WHERE attempt=? AND fence=?
           AND phase='CLAIMED'""", (phase, g["attempt"], fence))
    change(db, """UPDATE targets SET owner=NULL,generation=generation+1
           WHERE target=? AND owner=? AND fence=?""", (g["target"], g["attempt"], fence))
    _audit(db, g, fence, now, phase, "CONSUMED_DEV" if phase == "DONE" else "STOP",
           phase, before, after)


def _failure(stage, error):
    if isinstance(error, Refusal):
        reason = str(error)
    elif isinstance(error, sqlite3.Error):
        reason = getattr(error, "sqlite_errorname", "SQLITE")
    else:
        reason = "INVALID_OR_UNAVAILABLE"
    return Result("STOP", stage, reason)


def consume(lab, key, read, *, checkpoint=lambda point: None):
    """Trusted controller only. Checkpoints support barriers and fault injection."""
    stage = "PRE"
    try:
        require(type(key) is str and key, "ID")
        with transaction(lab) as db:
            original, target = _load(db, key)
            first = read()
            verdict = _check(original, first)
        checkpoint("ready")
        stage = "DECIDE"
        with transaction(lab, write=True) as db:
            g, t = _load(db, key)
            require(g == original and t == target, "CHANGED")
            current = read()
            require(_check(g, current, first) == verdict, "REVIEW_CHANGED")
            with transaction(lab, counter=True) as ledger:
                receipt, before = _receipt(ledger, g)
                require(receipt is None and
                        before == _history(db, ledger, g["target"], t["fence"]), "RECEIPT")
            fence = t["fence"] + 1
            last = read()
            _check(g, last, current, evaluate=False)
            change(db, """UPDATE grants SET state='CONSUMED' WHERE id=? AND version=?
                   AND revoked=0 AND state='UNUSED'""", (key, g["version"]))
            change(db, """UPDATE targets SET owner=?,fence=?,generation=generation+1
                   WHERE target=? AND owner IS NULL AND fence=? AND generation=?""",
                   (g["attempt"], fence, g["target"], t["fence"], g["generation"]))
            change(db, "INSERT INTO attempts VALUES(?,?,?,?,'CLAIMED',?)",
                   (g["attempt"], key, g["target"], fence, before))
            _audit(db, g, fence, last.now, "CLAIMED", "CONSUMED_DEV", "MATCH", before, before)
            checkpoint("before_commit")
            stage = "COMMIT"
        stage = "COMMITTED"
        checkpoint("after_commit")
        stage = "GUARD"
        with transaction(lab, write=True) as db:
            held, _ = _load(db, key, fence)
            require(dict(held) == dict(g, state="CONSUMED"), "CHANGED")
            require(_owned(db, held, fence) == before, "BASELINE")
            with transaction(lab, counter=True, write=True) as ledger:
                require(_history(db, ledger, held["target"], fence-1) == before, "HISTORY")
                require(_receipt(ledger, held) == (None, before), "RECEIPT")
                fresh = read()
                require(_check(held, fresh, last) == verdict, "REVIEW_CHANGED")
                final = read()
                _check(held, final, fresh, evaluate=False)
                stage = "MOCK"
                change(ledger, """UPDATE receipts SET fence=? WHERE attempt=?
                       AND fence IS NULL""", (fence, held["attempt"]))
                require(_receipt(ledger, held) == (fence, before + 1), "COUNT")
            stage = "FINISH"
            checkpoint("after_mock")
            _finish(db, held, fence, final.now, "DONE", before, before + 1)
        return Result("CONSUMED_DEV", "DONE", "COUNTED")
    except Exception as error:
        return _failure(stage, error)


def reconcile(lab, key, now, *, quiescent):
    """Separate controller scenario after all workers exited. Never replay."""
    try:
        require(quiescent is True and type(key) is str, "NOT_QUIESCENT")
        with transaction(lab, write=True) as db:
            g = one(db, "SELECT * FROM grants WHERE id=?", (key,))
            require(g["state"] == "CONSUMED" and g["version"] == 1 and
                    g["revoked"] in (0, 1), "STATE")
            fence = one(db, "SELECT fence FROM targets WHERE target=?", (g["target"],))[0]
            before = _owned(db, g, fence)
            with transaction(lab, counter=True) as ledger:
                require(_history(db, ledger, g["target"], fence-1) == before, "HISTORY")
                receipt, after = _receipt(ledger, g)
                if (receipt, after) == (None, before):
                    phase = "EXCLUDED"
                elif (receipt, after) == (fence, before + 1):
                    phase = "CONFIRMED"
                else:
                    raise Refusal("DISAGREE")
                _finish(db, g, fence, now, phase, before, after)
        return Result("STOP", "RECONCILE", phase)
    except Exception:
        return Result("STOP", "RECONCILE", "UNKNOWN")

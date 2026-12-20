"""PRED-023. Czyste decyzje na dostarczonych, niemutowalnych danych."""

from dataclasses import dataclass, replace
from datetime import datetime
from hashlib import sha256
import re


VERSION = "023-dev.1"
_KEY = re.compile(r"([0-9]{14})_[A-Za-z0-9_-]+")
_HASH = re.compile(r"[0-9a-f]{64}")
_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:-]*")


@dataclass(frozen=True)
class Entry:
    key: str
    digest: str | None


@dataclass(frozen=True)
class File:
    key: str
    data: bytes


@dataclass(frozen=True)
class Plan:
    target: str
    revision: str
    tree: str
    mode: str
    required: int
    manifest: tuple[Entry, ...]


@dataclass(frozen=True)
class Observation:
    plan: Plan
    target: str
    files: tuple[File, ...]
    history: tuple[Entry, ...]
    sequence: int
    visible: bool
    column: bool
    empty_proven: bool
    locked: bool


@dataclass(frozen=True)
class Report:
    stage: str
    state: str
    reason: str
    n: int | None = None
    k: int | None = None
    previous: str | None = None
    following: str | None = None
    manifest_hash: str | None = None
    history_hash: str | None = None
    index: int | None = None


def _fingerprint(entries):
    # Ramki długości pozwalają zidentyfikować także błędne ciągi i NULL.
    digest = sha256()
    for entry in entries:
        if type(entry) is not Entry:
            return None
        for value in (entry.key, entry.digest):
            if value is None:
                digest.update(b"N")
            elif type(value) is str:
                data = value.encode("utf-8", "surrogatepass")
                digest.update(b"S" + len(data).to_bytes(8) + data)
            else:
                return None
    return digest.hexdigest()


def _error(entry, previous):
    if type(entry) is not Entry or type(entry.key) is not str:
        return "ENTRY"
    match = _KEY.fullmatch(entry.key)
    if not match:
        return "FORMAT"
    stamp = match[1]
    try:
        datetime.strptime(stamp, "%Y%m%d%H%M%S")
    except ValueError:
        return "DATE"
    if previous and stamp <= previous[:14]:
        return "ORDER"
    if entry.digest is None:
        return "NULL"
    if type(entry.digest) is not str or not _HASH.fullmatch(entry.digest):
        return "HASH"
    return None


def _valid_identity(plan):
    return (
        type(plan) is Plan
        and type(plan.target) is str and _ID.fullmatch(plan.target)
        and type(plan.mode) is str and plan.mode in ("NEW", "UPGRADE")
        and type(plan.required) is int
        and all(type(value) is str and re.fullmatch("[0-9a-f]{40}", value)
                for value in (plan.revision, plan.tree))
        and type(plan.manifest) is tuple
    )


def inspect(plan: Plan, obs: Observation) -> Report:
    """R1. k oznacza wyłącznie liczbę zgodnych wpisów."""
    result = Report("R1", "STOP", "IDENTITY")
    if not _valid_identity(plan) or type(obs) is not Observation:
        return result
    manifest = plan.manifest
    n = len(manifest)
    result = replace(result, n=n, manifest_hash=_fingerprint(manifest))
    if not n or not 0 <= plan.required <= n:
        return replace(result, reason="MANIFEST")
    for i, entry in enumerate(manifest):
        error = _error(entry, manifest[i-1].key if i else None)
        if error:
            return replace(result, reason="M_" + error, index=i)
    if (not _valid_identity(obs.plan) or _fingerprint(obs.plan.manifest) is None
            or obs.plan != plan):
        return result
    if type(obs.target) is not str or obs.target != plan.target:
        return replace(result, reason="TARGET")
    if (type(obs.sequence) is not int or obs.sequence < 1
            or type(obs.locked) is not bool or type(obs.empty_proven) is not bool):
        return replace(result, reason="EVIDENCE")
    if obs.visible is not True:
        return replace(result, reason="UNKNOWN")
    if obs.column is not True:
        return replace(result, reason="COLUMN")
    if type(obs.files) is not tuple or len(obs.files) != n:
        return replace(result, reason="FILES")
    for i, (file, entry) in enumerate(zip(obs.files, manifest)):
        if (type(file) is not File or type(file.key) is not str or file.key != entry.key
                or type(file.data) is not bytes or sha256(file.data).hexdigest() != entry.digest):
            return replace(result, reason="FILE", index=i)
    history = obs.history
    if type(history) is not tuple:
        return replace(result, reason="HISTORY")
    result = replace(result, history_hash=_fingerprint(history),
                     k=0, following=manifest[0].key)
    for i, entry in enumerate(history):
        error = _error(entry, result.previous)
        if error:
            return replace(result, reason=error, index=i)
        if i >= n or entry != manifest[i]:
            if (i + 1 < len(history) and type(history[i+1]) is Entry
                    and type(history[i+1].key) is str
                    and _KEY.fullmatch(history[i+1].key)
                    and history[i+1].key[:14] <= entry.key[:14]):
                return replace(result, reason="ORDER", index=i)
            return replace(result, reason="DIVERGE", index=i)
        result = replace(result, k=i+1, previous=entry.key,
                         following=manifest[i+1].key if i+1 < n else None)
    if plan.mode == "NEW":
        if history or not obs.empty_proven or plan.required:
            return replace(result, reason="UNPROVEN")
        state = "FRESH"
    elif not history or obs.empty_proven:
        return replace(result, reason="EMPTY")
    elif len(history) < plan.required:
        return replace(result, reason="SHORT")
    else:
        state = "COMPLETE" if len(history) == n else "PREFIX"
    return replace(result, state=state, reason="OK")


def compare(plan: Plan, first: Observation, second: Observation) -> tuple[Report, Report]:
    """R2 wymaga nowej obserwacji pod blokadą i niezmienionych danych."""
    r1 = inspect(plan, first)
    if r1.state == "STOP":
        return r1, Report("R2", "STOP", "SKIPPED")
    r2 = replace(inspect(plan, second), stage="R2")
    if r2.state == "STOP":
        return r1, r2
    if not second.locked:
        return r1, replace(r2, state="STOP", reason="LOCK")
    if second.sequence <= first.sequence:
        return r1, replace(r2, state="STOP", reason="STALE")
    if replace(first, sequence=second.sequence, locked=True) != second:
        return r1, replace(r2, state="STOP", reason="RACE")
    return r1, r2


def reconcile(plan: Plan, first: Observation, second: Observation,
              later: Observation, effect: bool | None) -> Report:
    """Odrębne ustalenie skutku jednej pary po przerwaniu. Bez ponawiania."""
    _, before = compare(plan, first, second)
    if before.state != "PREFIX":
        return Report("FINAL", "STOP", "BASE")
    final = replace(inspect(plan, later), stage="FINAL")
    if final.state == "STOP":
        return final
    if not later.locked or later.sequence <= second.sequence:
        return replace(final, state="STOP", reason="RECHECK")
    if type(effect) is not bool:
        return replace(final, state="STOP", reason="UNKNOWN")
    if final.k != before.k + int(effect):
        return replace(final, state="STOP", reason="CONFLICT")
    return final

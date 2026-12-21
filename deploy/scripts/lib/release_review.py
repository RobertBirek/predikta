"""PRED-024 DEV. In-memory handoff only, no execution or reservation."""

from dataclasses import fields

import migration_history as mh
import release_policy as policy
import release_preflight as pf


_OPERATOR = {"request", "approval", "manifest", "evidence", "now"}
_KIT = {"expected", "raw", "inventory", "before", "after", "plan",
        "r1", "r2", "local", "incoming"}


def _shape(data, keys):
    return type(data) is dict and all(type(k) is str for k in data) and data.keys() == keys


def _stop(stage, reason, field):
    return pf.Verdict("STOP", stage, reason, field)


def _record(value, cls):
    pf.require(type(value) is cls, "BRIDGE", "TYPE", cls.__name__)
    return {f.name: getattr(value, f.name) for f in fields(cls)}


def _intent(value):
    data = _record(value, policy.Intent)
    data["package"] = _record(value.package, policy.Package)
    return data


def _project(result, approval):
    """Only for an actual successful policy call. Anchor on the separate approval."""
    intent = _intent(approval)
    pf.check(intent, pf.INTENT, "BRIDGE", "intent")
    data = _record(result, policy.Result)
    data["binding"] = _intent(result.binding)
    pf.check(data, dict(version=1, decision="ELIGIBLE_FOR_PREFLIGHT",
                        reason="OPERATOR_MATCH", attempt=intent["attempt"], binding=intent),
             "BRIDGE", "result")
    return intent, data


def _snapshot(value, depth=0):
    """Exact, order-independent for maps. No JSON or coercion of scalar values."""
    # Bound traversal of malformed containers. Raw manifest bytes remain opaque.
    pf.require(depth <= 32, "KIT", "DEPTH", "kit")
    kind = type(value)
    if kind is dict:
        pf.require(all(type(k) is str for k in value), "KIT", "TYPE", "key")
        return kind, {k: _snapshot(v, depth+1) for k, v in value.items()}
    if kind is list or kind is tuple:
        return kind, tuple(_snapshot(v, depth+1) for v in value)
    if kind in (mh.Plan, mh.Observation, mh.Entry, mh.File):
        return kind, tuple(_snapshot(getattr(value, f.name), depth+1) for f in fields(kind))
    pf.require(kind in (str, bytes, int, bool, type(None)), "KIT", "TYPE", "value")
    return kind, value


def _operator(initial, middle, kit, final):
    if not _shape(initial, _OPERATOR):
        return _stop("INITIAL", "FIELDS", "initial")
    first = policy.evaluate_operator(**initial)
    if first.decision == "STOP":
        return _stop("INITIAL", first.reason, "operator")
    intent, result = _project(first, initial["approval"])

    if not _shape(middle, {"now", "evidence"}):
        return _stop("PREFLIGHT", "FIELDS", "middle")
    if pf.instant(middle["now"]) and middle["now"] < initial["now"]:
        return _stop("PREFLIGHT", "BACKWARD", "now")
    if not (_shape(kit, _KIT) or _shape(kit, _KIT | {"prior"})):
        return _stop("INPUT", "FIELDS", "kit")
    baseline = _snapshot(kit)
    verdict = pf.evaluate(intent=intent, result=result, **middle, **kit)
    if verdict.decision == "STOP":
        return verdict
    pf.require(verdict.decision == "READY_FOR_OPERATOR_REVIEW"
               and type(verdict.plan) is pf.Review, "PREFLIGHT", "INVALID", "plan")

    if not _shape(final, _OPERATOR | {"kit", "uninterrupted"}):
        return _stop("FINAL", "FIELDS", "final")
    if final["uninterrupted"] is not True:
        return _stop("FINAL", "INTERRUPTED", "uninterrupted")
    if pf.instant(final["now"]) and final["now"] < middle["now"]:
        return _stop("FINAL", "BACKWARD", "now")
    current = policy.evaluate_operator(**{k: final[k] for k in _OPERATOR})
    if current.decision == "STOP":
        return _stop("FINAL", current.reason, "operator")
    _, latest = _project(current, final["approval"])
    pf.check(latest, result, "FINAL", "result")
    if _snapshot(kit) != baseline or _snapshot(final["kit"]) != baseline:
        return _stop("FINAL", "CHANGED", "kit")
    return verdict


def evaluate(**inputs) -> pf.Verdict:
    """Closed channel envelopes. Missing final data invalidates an internal review."""
    channel = inputs.get("channel")
    if type(channel) is not str or channel not in ("ci", "operator"):
        return _stop("INPUT", "CHANNEL", "channel")
    if channel == "ci":
        if not _shape(inputs, {"channel", "event"}):
            return _stop("INPUT", "FIELDS", "inputs")
        result = policy.evaluate_ci(inputs["event"])
        if result.decision == "VERIFY_ONLY":
            return pf.Verdict("VERIFY_ONLY", "CI", result.reason, "event")
        return _stop("CI", result.reason, "event")
    if not _shape(inputs, {"channel", "initial", "middle", "kit", "final"}):
        return _stop("INPUT", "FIELDS", "inputs")
    try:
        return _operator(inputs["initial"], inputs["middle"], inputs["kit"], inputs["final"])
    except pf.Invalid as error:
        return _stop(*error.args)

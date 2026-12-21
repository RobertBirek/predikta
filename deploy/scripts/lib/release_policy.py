"""PRED-021 v1. Pure decisions over synthetic, independently supplied evidence."""

import re
from dataclasses import dataclass, fields
from datetime import UTC, datetime


@dataclass(frozen=True, slots=True)
class Package:
    target: str
    active: str
    previous: str
    sha: str
    tree: str
    manifest_sha256: str


@dataclass(frozen=True, slots=True)
class Intent:
    approval_id: str
    operator: str
    role: str
    attempt: str
    operation: str
    package: Package
    valid_from: datetime
    valid_until: datetime


@dataclass(frozen=True, slots=True)
class Evidence:
    cut_off: bool
    fresh: bool
    revoked: bool
    used: bool
    exclusive: bool
    private_staging: bool
    trusted_cache: bool
    tools_verified: bool
    tests_complete: bool
    state: str


@dataclass(frozen=True, slots=True)
class CIEvent:
    attempt: str
    event: str
    branch: str
    sha: str
    origin: str | None
    head: str | None
    base: str | None
    merge: str | None
    run_attempt: int
    queued: bool
    legacy_deploy: bool
    operator_marker: bool
    private_staging: bool
    secrets: bool
    production: bool
    trusted_cache: bool
    tools_verified: bool
    tests_complete: bool


@dataclass(frozen=True, slots=True)
class Result:
    version: int
    decision: str
    reason: str
    attempt: str | None
    binding: CIEvent | Intent | None


def _id(value):
    return type(value) is str and bool(re.fullmatch("[A-Za-z0-9][A-Za-z0-9._-]{0,127}", value))


def _digest(value, size=40):
    return (type(value) is str and len(value) == size and value != "0" * size
            and bool(re.fullmatch("[0-9a-f]+", value)))


def _utc(value):
    return type(value) is datetime and value.tzinfo is UTC and value.fold == 0


def _flags_valid(record):
    return all(type(getattr(record, f.name)) is bool for f in fields(record) if f.type is bool)


def _stop(reason, attempt=None):
    return Result(1, "STOP", reason, attempt if _id(attempt) else None, None)


def _check_common(record):
    if record.private_staging:
        return "PRIVATE_STAGING"
    if not record.trusted_cache:
        return "UNTRUSTED_CACHE"
    if not record.tools_verified:
        return "TOOLS_CHANGED"
    if not record.tests_complete:
        return "TESTS_INCOMPLETE"
    return None


def _allowed_branch(branch):
    return type(branch) is str and (
        branch in ("main", "master")
        or bool(re.fullmatch("ops/predikta-[A-Za-z0-9][A-Za-z0-9_-]{0,127}", branch))
    )


def evaluate_ci(event: CIEvent) -> Result:
    """PR branch means the base branch. Only the merge revision is verified."""
    if type(event) is not CIEvent:
        return _stop("INVALID_CI")
    attempt = event.attempt
    if (not _id(attempt) or not _digest(event.sha) or type(event.event) is not str
            or type(event.run_attempt) is not int or not _flags_valid(event)):
        return _stop("INVALID_CI", attempt)
    if event.operator_marker:
        return _stop("MIXED_CHANNEL", attempt)
    if event.run_attempt != 1:
        return _stop("RETRY", attempt)
    if event.queued:
        return _stop("QUEUE", attempt)
    if event.legacy_deploy:
        return _stop("LEGACY_DEPLOY", attempt)
    if event.secrets:
        return _stop("SECRETS", attempt)
    if event.production:
        return _stop("PRODUCTION", attempt)
    failure = _check_common(event)
    if failure:
        return _stop(failure, attempt)
    if not _allowed_branch(event.branch):
        return _stop("BRANCH", attempt)

    refs = (event.head, event.base, event.merge)
    if event.event == "pull_request":
        if (type(event.origin) is not str or event.origin not in ("own", "fork", "bot")
                or not all(_digest(ref) for ref in refs)
                or len(set(refs)) != 3 or event.sha != event.merge):
            return _stop("PR_IDENTITY", attempt)
    elif event.event == "push":
        if event.origin is not None or any(ref is not None for ref in refs):
            return _stop("PUSH_IDENTITY", attempt)
    else:
        return _stop("UNKNOWN_EVENT", attempt)
    return Result(1, "VERIFY_ONLY", "ISOLATED_CI", attempt, event)


def _package_valid(package):
    return (type(package) is Package
            and all(_id(v) for v in (package.target, package.active, package.previous))
            and package.active != package.previous
            and _digest(package.sha) and _digest(package.tree)
            and _digest(package.manifest_sha256, 64))


def _intent_valid(intent):
    return (type(intent) is Intent
            and all(_id(v) for v in (intent.approval_id, intent.operator, intent.role,
                                     intent.attempt, intent.operation))
            and _package_valid(intent.package)
            and _utc(intent.valid_from) and _utc(intent.valid_until)
            and intent.valid_from < intent.valid_until)


def evaluate_operator(request: Intent, approval: Intent, manifest: Package,
                      evidence: Evidence, now: datetime) -> Result:
    """Eligibility only. No reservation, consumption or execution."""
    attempt = request.attempt if type(request) is Intent else None
    if not _intent_valid(request) or not _intent_valid(approval):
        return _stop("INVALID_INTENT", attempt)
    if not _package_valid(manifest):
        return _stop("INVALID_MANIFEST", attempt)
    if request.role != "release_operator":
        return _stop("ROLE", attempt)
    if request.operation not in ("UPGRADE", "RECOVER", "ROLLBACK"):
        return _stop("OPERATION", attempt)
    if request != approval:
        return _stop("APPROVAL_MISMATCH", attempt)
    if request.package != manifest:
        return _stop("MANIFEST_MISMATCH", attempt)
    if not _utc(now):
        return _stop("INVALID_TIME", attempt)
    if not request.valid_from <= now < request.valid_until:
        return _stop("OUTSIDE_WINDOW", attempt)
    if (type(evidence) is not Evidence or not _flags_valid(evidence)
            or type(evidence.state) is not str):
        return _stop("INVALID_EVIDENCE", attempt)
    if not evidence.cut_off:
        return _stop("NO_CUTOFF", attempt)
    if not evidence.fresh:
        return _stop("STALE_TIME", attempt)
    if evidence.revoked:
        return _stop("REVOKED", attempt)
    if evidence.used:
        return _stop("USED", attempt)
    if evidence.state != "UNUSED":
        return _stop("UNSAFE_STATE", attempt)
    if not evidence.exclusive:
        return _stop("NO_EXCLUSIVITY", attempt)
    failure = _check_common(evidence)
    if failure:
        return _stop(failure, attempt)
    return Result(1, "ELIGIBLE_FOR_PREFLIGHT", "OPERATOR_MATCH", attempt, request)

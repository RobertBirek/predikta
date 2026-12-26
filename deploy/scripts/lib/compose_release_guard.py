"""Read-only comparison of the active deployment and the proposed Compose model."""
import json
import re
import subprocess
import sys
from pathlib import Path

APP = {"admincore-api": "api", "admincore-web": "web", "functions": "functions"}
WORKERS = ("backup-nightly", "draws-sync-nightly", "draws-sync-day",
           "draws-sync-eve", "draws-sync-fast")
DATA = "/var/lib/postgresql/data"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def command(*args, data=None):
    return subprocess.run(args, input=data, capture_output=True, check=True,
                          timeout=90).stdout


def compare(model, live, images, sha):
    problems = []
    services = model["services"]
    require(model["name"] == "predikta", "project")
    require(set(live) == set(services) - {"backup-health-init"}, "service list")
    for name in sorted(live):
        spec, actual = services[name], live[name]
        state = actual["State"]
        labels = actual["Config"]["Labels"]
        if (labels["com.docker.compose.project"] != model["name"]
                or labels["com.docker.compose.service"] != name
                or not state["Running"]
                or state.get("Health", {}).get("Status", "healthy") != "healthy"):
            problems.append(name + " status")
        mounts = {m["Destination"]: (m["Source"], not m["RW"])
                  for m in actual["Mounts"] if m["Type"] == "bind"}
        planned = {m["target"]: (m["source"], m.get("read_only", False))
                   for m in spec.get("volumes", []) if m["type"] == "bind"}
        if mounts != planned:
            problems.append(name + " mounts")
        if name == "db":
            require(DATA in mounts and not mounts[DATA][1], "database volume")
        ref = spec["image"]
        if name in APP and not re.fullmatch("predikta-" + APP[name] + ":[0-9a-f]{40}", ref):
            problems.append(name + " release tag")
        if name == "admincore-api":
            env = dict(item.split("=", 1) for item in actual["Config"]["Env"])
            if (ref != "predikta-api:" + sha or env.get("GIT_COMMIT_SHA") != sha
                    or spec["environment"].get("GIT_COMMIT_SHA") != sha):
                problems.append(name + " revision")
        if name in WORKERS:
            ref = services["functions"]["image"].replace("predikta-functions:", "predikta-api:")
            if spec["image"] != services["admincore-api"]["image"]:
                problems.append(name + " override")
        if (actual["Config"]["Image"] != ref or not images.get(ref)
                or actual["Image"] != images.get(ref)):
            problems.append(name + " image")
    return problems


def main():
    root = Path.cwd() / "deploy"
    env = root / ".env"
    require(env.is_file() and not env.is_symlink(), "environment")
    vals = re.findall(r"^ADMINCORE_GIT_SHA=([0-9a-f]{40})$", env.read_text(), re.M)
    require(len(vals) == 1, "active SHA")
    command("git", "merge-base", "--is-ancestor", vals[0], "HEAD")
    if len(sys.argv) == 2:
        require(re.fullmatch("[0-9a-f]{40}", sys.argv[1]), "candidate SHA")
        source = command("git", "show", sys.argv[1] + ":deploy/compose.yaml")
    else:
        require(len(sys.argv) == 1, "arguments")
        source = (root / "compose.yaml").read_bytes()
    compose = ["docker", "compose", "--project-directory", str(root),
               "--env-file", str(env), "-f", "-"]
    override = root / "compose.override.yaml"
    require(not override.is_symlink(), "override")
    if override.exists():
        compose.extend(["-f", str(override)])
    compose.extend(["config", "--format", "json"])
    model = json.loads(command(*compose, data=source))
    require(model["name"] == "predikta", "project")
    names = set(model["services"]) - {"backup-health-init"}
    require(names == set(APP) | set(WORKERS) | {"db", "auth", "rest", "realtime",
                                               "imgproxy", "storage", "kong"}, "services")
    ids = command("docker", "ps", "-q", "--no-trunc", "--filter",
                  "label=com.docker.compose.project=predikta").decode().split()
    require(len(ids) == len(names), "running count")
    items = json.loads(command("docker", "inspect", *ids))
    live = {x["Config"]["Labels"]["com.docker.compose.service"]: x for x in items}
    images = {x["Config"]["Image"]: None for x in items}
    for ref in images:
        images[ref] = command("docker", "image", "inspect", "-f", "{{.Id}}", ref).decode().strip()
    problems = compare(model, live, images, vals[0])
    # Detect overrides that mask release image variables even when IDs coincide.
    probe = "a" * 40 if vals[0] != "a" * 40 else "b" * 40
    variables = ["ADMINCORE_GIT_SHA=" + probe]
    for kind in APP.values():
        variables.append("ADMINCORE_" + kind.upper() + "_IMAGE=predikta-" + kind + ":" + probe)
    test = json.loads(command("env", *variables, *compose, data=source))["services"]
    for name, kind in APP.items():
        if test[name]["image"] != "predikta-" + kind + ":" + probe:
            problems.append(name + " pinned")
    for name in (*WORKERS, "backup-health-init"):
        if test[name]["image"] != "predikta-api:" + probe:
            problems.append(name + " pinned")
    if test["admincore-api"]["environment"]["GIT_COMMIT_SHA"] != probe:
        problems.append("pinned revision")
    if problems:
        print("STOP " + ", ".join(problems), file=sys.stderr)
        return 1
    print("Release preflight PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        sys.exit("STOP release preflight unavailable or inconsistent")

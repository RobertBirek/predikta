"""Synthetic release-state checks without Docker, deployment or credentials."""
from pathlib import Path
import runpy
import unittest

guard = runpy.run_path(str(Path(__file__).resolve().parents[1] /
                          "deploy/scripts/lib/compose_release_guard.py"))
sha = "1" * 40
data = guard["DATA"]


class Preflight(unittest.TestCase):
    def setUp(self):
        self.model = {"name": "predikta", "services": {}}
        self.live = {}
        self.images = {}
        kinds = dict(guard["APP"], db="db", **{k: "api" for k in guard["WORKERS"]})
        for name, kind in kinds.items():
            ref = "predikta-" + kind + ":" + sha
            self.images[ref] = "id-" + kind
            self.model["services"][name] = {
                "image": ref, "environment": {"GIT_COMMIT_SHA": sha}, "volumes": []}
            self.live[name] = {
                "Image": self.images[ref], "State": {"Running": True},
                "Config": {"Image": ref, "Env": ["GIT_COMMIT_SHA=" + sha],
                           "Labels": {"com.docker.compose.project": "predikta",
                                      "com.docker.compose.service": name}},
                "Mounts": []}
        self.volume = {"type": "bind", "source": "/new/postgres",
                       "target": data, "read_only": False}
        self.db = self.model["services"]["db"]
        self.db["volumes"].append(self.volume)
        self.live["db"]["Mounts"].append({"Type": "bind", "Source": "/new/postgres",
                                          "Destination": data, "RW": True})

    def check_state(self):
        return guard["compare"](self.model, self.live, self.images, sha)

    def test_match(self):
        self.assertEqual(self.check_state(), [])

    def test_previous_database(self):
        self.volume["source"] = "/old/postgres"
        self.assertIn("db mounts", self.check_state())

    def test_missing_mount(self):
        self.db["volumes"].clear()
        self.assertIn("db mounts", self.check_state())

    def test_named_volume(self):
        self.volume["type"] = "volume"
        self.assertIn("db mounts", self.check_state())

    def test_readonly(self):
        self.volume["read_only"] = True
        self.assertIn("db mounts", self.check_state())

    def test_unhealthy(self):
        self.live["db"]["State"]["Health"] = {"Status": "unhealthy"}
        self.assertIn("db status", self.check_state())

    def test_retagged(self):
        self.live["admincore-api"]["Image"] = "other"
        self.assertIn("admincore-api image", self.check_state())

    def test_revision(self):
        self.live["admincore-api"]["Config"]["Env"] = []
        self.assertIn("admincore-api revision", self.check_state())

    def test_workers(self):
        for name in guard["WORKERS"]:
            with self.subTest(name=name):
                self.live[name]["Image"] = "other"
                self.assertIn(name + " image", self.check_state())

    def test_wrong_project(self):
        self.model["name"] = "other"
        with self.assertRaises(ValueError):
            self.check_state()

    def test_missing_service(self):
        del self.live["functions"]
        with self.assertRaises(ValueError):
            self.check_state()

    def test_untracked_tag(self):
        self.model["services"]["admincore-web"]["image"] = "latest"
        self.assertIn("admincore-web release tag", self.check_state())


if __name__ == "__main__":
    unittest.main()

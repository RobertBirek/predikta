"""Testy bez sieci, danych produkcyjnych i dostępu do Dockera."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy/scripts/lib"))
from backup_retention import candidates
import draw_watch as watch
import web_release as web


class DrawWatch(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 18, 12, tzinfo=watch.WARSAW)
        self.row = dict(key="keno", scheduled=True, missing=1, slot="2026-12-17 23:59", recent=True)
        self.report = dict(busy=False, errors=0, games=[self.row])
        self.token = "2026-12-17/keno"

    def test_bounds_and_cooldown(self):
        choose = lambda state: watch.choose(self.report, self.now, state)
        self.assertEqual(choose({}), self.token)
        self.assertIsNone(choose({self.token: [1, self.now.timestamp()-1799]}))
        self.assertIsNone(choose({self.token: [2, 0]}))
        for slot in ("2026-12-16 23:59", "2026-12-19 00:01"):
            self.row["slot"] = slot
            self.assertIsNone(choose({}))

    def test_exclusion(self):
        self.assertIsNone(watch.choose(self.report, self.now.replace(hour=3), {}))
        self.assertIsNone(watch.choose(dict(self.report, busy=True), self.now, {}))
        self.row["key"] = "obca-gra"
        self.assertIsNone(watch.choose(self.report, self.now, {}))
        self.assertTrue(watch.problems(self.report))

    def test_failures_without_gaps(self):
        self.row.update(missing=0, recent=False)
        self.assertEqual(len(watch.problems(dict(self.report, errors=1))), 2)

    @patch.object(watch, "retry")
    @patch.object(watch, "snapshot")
    def test_recheck_and_timeout(self, snapshot, retry):
        snapshot.return_value = self.report
        with tempfile.TemporaryDirectory() as tmp, patch.object(watch, "datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now
            path = Path(tmp) / "attempts"
            self.assertTrue(watch.monitor([], path, False))
            retry.assert_not_called()
            retry.side_effect = subprocess.TimeoutExpired("retry", 1)
            self.assertTrue(watch.monitor([], path, True))
            self.assertTrue(watch.monitor([], path, True))
            retry.assert_called_once_with([], self.token)
            clock.now.return_value += timedelta(minutes=31)
            retry.side_effect = None
            snapshot.side_effect = [self.report, dict(self.report, games=[dict(self.row, missing=0)])]
            self.assertFalse(watch.monitor([], path, True))
            self.assertEqual(retry.call_count, 2)


class Retention(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 17, tzinfo=timezone.utc)
        self.items = [dict(id=str(UUID(int=i)), is_default_template=False, size_bytes=1,
                           created_at=f"2026-10-0{i}T02:00:00+02:00",
                           backup_key=f"scratch-full_2026-10-0{i}T00-00-00-000Z_12345678") for i in range(1, 6)]

    def test_protect_latest_manual_and_template(self):
        self.assertEqual(candidates(self.items, 14, self.now), [self.items[i]["id"] for i in [1, 0]])
        self.items[0]["is_default_template"] = True
        self.items[1]["backup_key"] = "manual"
        self.assertEqual(candidates(self.items, 14, self.now), [])

    def test_bad_catalog(self):
        with self.assertRaises(ValueError):
            candidates(self.items, 0, self.now)
        for key, value in [("created_at", ""), ("id", "../"), ("size_bytes", 0)]:
            with self.assertRaises(ValueError):
                candidates([*self.items, dict(self.items[-1], **{"id": str(UUID(int=6)), key: value})], 14, self.now)


class WebRelease(unittest.TestCase):
    def test_scope_and_mixed_changes(self):
        ops = ["src/test/a.ts", "e2e/example.spec.ts", "deploy/scripts/lib/web_release.py"]
        self.assertEqual(web.scope(ops), "ops")
        self.assertEqual(web.scope(ops + ["src/pages/draws/page.tsx", "Dockerfile.web"]), "web")
        for shared in ("src/features/domains/draws/calendar.ts", "server/api.ts", "package.json",
                       "supabase/migrations/test.sql", "deploy/compose.yaml", "unknown"):
            self.assertEqual(web.scope(["src/x.tsx", shared]), "full")

    def test_routing_is_scoped_and_rejects_ambiguous_routes(self):
        def route(hosts, upstream):
            return {"match": [{"host": list(hosts)}], "handle": [
                {"handler": "reverse_proxy", "upstreams": [{"dial": upstream}]}]}

        routes = [route(["other.test"], "other"), route(web.SITES[1], "b"), route(web.SITES[0], "a")]
        servers = {"srv0": {"routes": routes}}
        found = web.routes(servers)
        self.assertEqual([addr for _, addr in found], ["a", "b"])
        self.assertIn("/routes/2/", found[0][0])
        routes.append(routes[-1])
        with self.assertRaises(RuntimeError):
            web.routes(servers)
        routes.pop()
        routes[-1]["match"][0]["host"].append("other.test")
        with self.assertRaises(RuntimeError):
            web.routes(servers)

    def test_configuration_update_is_limited_to_web(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(web, "ENV", Path(tmp) / ".env"):
            web.ENV.write_bytes(b"ADMINCORE_WEB_IMAGE=old\nADMINCORE_GIT_SHA=api\n")
            web.save_web_image("old", "new")
            with self.assertRaises(RuntimeError):
                web.save_web_image("old", "stale")
            self.assertEqual(web.ENV.read_bytes(), b"ADMINCORE_WEB_IMAGE=new\nADMINCORE_GIT_SHA=api\n")

    @patch.object(web, "save_web_image")
    @patch.object(web, "check_image")
    @patch.object(web, "document", side_effect=[b"old", b"new"])
    @patch.object(web, "probe")
    @patch.object(web, "switch")
    @patch.object(web, "replace")
    def test_failed_switch_restores_previous_image(self, replace, switch, probe, document, check, save):
        replace.side_effect = [RuntimeError("health"), None]
        with self.assertRaisesRegex(RuntimeError, "health"):
            web.publish([], "api", "old", "new", "old_id", "new_id", "stage")
        self.assertEqual([call.args[1] for call in replace.call_args_list], ["new", "old"])
        switch.assert_called_with("stage:80", web.CANONICAL + ":80")
        probe.assert_called_with(None, "api", b"old")
        save.assert_not_called()

    @patch.object(web, "probe")
    @patch.object(web, "check_image")
    @patch.object(web, "image_id", return_value="candidate")
    @patch.object(web.subprocess, "run")
    def test_compose_targets_only_web(self, run, image, check, probe):
        web.replace(["docker", "compose"], "tag", "candidate", b"index", "api")
        command = run.call_args.args[0]
        self.assertIn("--no-deps", command)
        self.assertIn("--wait", command)
        self.assertEqual(command[-1], "admincore-web")
        self.assertNotIn("db", command)


if __name__ == "__main__":
    unittest.main()

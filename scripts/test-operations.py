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
        self.assertEqual(web.scope(ops + ["src/pages/draws/page.tsx", "index.html"]), "web")
        for shared in ("src/features/domains/draws/calendar.ts", "server/api.ts", "package.json",
                       "supabase/migrations/test.sql", "deploy/compose.yaml", "unknown"):
            self.assertEqual(web.scope(["src/x.tsx", shared]), "full")

    def test_only_exact_nginx_migration_is_web(self):
        old = web.OLD_ROOT
        after = web.NEW_ROOT
        docker = b"COPY --from=builder /app/dist /usr/share/nginx/html\n"
        self.assertTrue(web.bootstrap_change(old, after, docker, docker + web.LINK))
        self.assertFalse(web.bootstrap_change(old, after + b"bad", docker, docker + web.LINK))
        self.assertFalse(web.bootstrap_change(old, after, docker, docker + web.LINK + b"bad"))
        for path in (web.NGINX, "Dockerfile.web"):
            self.assertEqual(web.scope([path]), "full")
        self.assertEqual(web.scope([web.NGINX, "Dockerfile.web"], True), "web")

    @staticmethod
    def site():
        files = {"index.html": b'<script src="/assets/index-test.js"></script>',
                 "assets/index-test.js": b"app", "assets/history.js": b"history"}
        return web.Site(files, {"assets/index-test.js", "assets/history.js"}, b"conf")

    def test_previous_lazy_modules_must_be_byte_identical(self):
        prev, candidate = self.site(), self.site()
        candidate.keeps(prev)
        candidate.files["assets/history.js"] = b"different"
        with self.assertRaises(RuntimeError):
            candidate.keeps(prev)
        del candidate.files["assets/history.js"]
        with self.assertRaises(RuntimeError):
            candidate.keeps(prev)

    def test_checks_every_file_before_switch(self):
        site = self.site()
        expected = "".join(f"{web.digest(data)}  ./{name}\n" for name, data in site.files.items()).encode()
        with patch.object(web, "inside", return_value=expected) as run:
            site.verify("cid", "html")
            run.return_value += b"extra\n"
            with self.assertRaises(RuntimeError):
                site.verify("cid", "html")
            with self.assertRaises(RuntimeError):
                web.switch("cid", "../html")

    def test_configuration_update_is_limited_to_web(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(web, "ENV", Path(tmp) / ".env"):
            web.ENV.write_bytes(b"ADMINCORE_WEB_IMAGE=old\nADMINCORE_GIT_SHA=api\n")
            web.save_web_image("old", "new")
            with self.assertRaises(RuntimeError):
                web.save_web_image("old", "stale")
            self.assertEqual(web.ENV.read_bytes(), b"ADMINCORE_WEB_IMAGE=new\nADMINCORE_GIT_SHA=api\n")

    def test_smoke_failure_and_interrupted_release_restore_files_and_image(self):
        old, new = ("predikta-web:" + c * 40 for c in "ab")
        target = "release-" + "b" * 40
        site = self.site()
        with tempfile.TemporaryDirectory() as tmp, patch.object(web, "ENV", Path(tmp) / ".env"), \
                patch.object(web, "PENDING", Path(tmp) / "web.pending"), \
                patch.object(web, "identity", return_value=("cid", "base")), \
                patch.object(web, "active", return_value=target), patch.object(web, "switch") as switch, \
                patch.object(web, "tagged"), patch.object(web, "read_site", return_value=site), \
                patch.object(site, "verify"), patch.object(web, "probe"), \
                patch.object(web.subprocess, "run", side_effect=RuntimeError("smoke")):
            web.ENV.write_text("ADMINCORE_WEB_IMAGE=" + old + "\n")
            record = ("cid", old, new, "html", tmp + "/proof", "api")
            with self.assertRaisesRegex(RuntimeError, "smoke"):
                web.publish(*record, site)
            self.assertEqual([call.args[1] for call in switch.call_args_list], [target, "html"])
            self.assertFalse(web.PENDING.exists())
            web.PENDING.touch()
            web.save_web_image(old, new)
            web.restore(record)
            self.assertEqual(web.ENV.read_text(), "ADMINCORE_WEB_IMAGE=" + old + "\n")
            self.assertFalse(web.PENDING.exists())

    def test_recovery_rejects_replaced_container(self):
        with patch.object(web, "identity", return_value=("other", "base")), patch.object(web, "switch") as swap:
            with self.assertRaisesRegex(RuntimeError, "Konflikt"):
                web.restore(("cid", "predikta-web:" + "a"*40, "predikta-web:" + "b"*40, "html", "proof", "api"))
            swap.assert_not_called()


if __name__ == "__main__":
    unittest.main()

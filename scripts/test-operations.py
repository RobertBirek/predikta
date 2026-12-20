"""Testy bez sieci, danych produkcyjnych i dostępu do Dockera."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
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
import api_release as api
import expand_release as expand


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
        self.items = [dict(id=str(UUID(int=i)), is_default_template=False, size_bytes=1, source_kind="scheduled",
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

    def test_scheduled_name_cannot_replace_provenance(self):
        self.items[0]["source_kind"] = "runtime"
        self.items[1].pop("source_kind")
        self.assertEqual(candidates(self.items, 14, self.now), [])


class WebRelease(unittest.TestCase):
    def test_all_browser_sources_bundled_by_api_need_both_images(self):
        shared = [p for line in Path("Dockerfile.api").read_text().splitlines() if line.startswith("COPY ")
                  for p in line.split()[1:-1] if p.startswith("src/")]
        self.assertIn("src/features/domains/draws/ticketChecks.ts", shared)
        for path in shared:
            with self.subTest(path=path):
                self.assertEqual(web.scope([path]), "app")
                self.assertEqual(web.scope([path], True), "full")

    def test_scope_and_mixed_changes(self):
        ops = ["src/test/a.ts", "e2e/example.spec.ts", "deploy/scripts/lib/web_release.py"]
        self.assertEqual(web.scope(ops), "ops")
        self.assertEqual(web.scope(ops + ["src/pages/draws/page.tsx", "index.html"]), "web")
        for shared in ("package.json",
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


class ApiRelease(unittest.TestCase):
    def test_api_classification_is_independent_of_path_order(self):
        paths = ["server/api-server.ts", "server/health/router.ts", "deploy/scripts/lib/api_release.py",
                 "src/test/server/health.test.ts"]
        self.assertEqual(web.scope(paths), "api")
        self.assertEqual(web.scope(reversed(paths)), "api")
        for extra in ("server/backups/archive-crypto-cli.ts", "deploy/compose.yaml",
                      "supabase/migrations/test.sql", "Dockerfile.api", "package.json"):
            self.assertEqual(web.scope(paths + [extra]), "full")
            self.assertEqual(web.scope([extra] + paths), "full")

    def test_only_api_targets_change(self):
        source = (Path(__file__).resolve().parents[1] / api.SOURCE).read_bytes()
        stage = api.PREFIX + "a"*16
        updated = api.config(source, stage)
        self.assertEqual(updated.count(stage.encode()), 6)
        self.assertEqual(updated.replace(stage.encode(), b"admincore-api"), source)
        with self.assertRaises(RuntimeError):
            api.config(source, "other")
        with self.assertRaises(RuntimeError):
            api.config(updated, stage)

    def test_only_api_settings_change_and_stale_release_is_refused(self):
        old, new = "a"*40, "b"*40
        with tempfile.TemporaryDirectory() as tmp, patch.object(api, "ENV", Path(tmp) / ".env"):
            original = f"ADMINCORE_GIT_SHA={old}\nADMINCORE_API_IMAGE=predikta-api:{old}\nADMINCORE_WEB_IMAGE=old\n"
            api.ENV.write_text(original)
            api.settings(old, new)
            self.assertEqual(api.ENV.read_text(), original.replace(old, new))
            with self.assertRaises(RuntimeError):
                api.settings(old, new)
            api.settings(new, old)
            self.assertEqual(api.ENV.read_text(), original)

    @patch.object(api.time, "sleep")
    @patch.object(api, "jobs_since", side_effect=[True, False, False])
    @patch.object(api, "inside", side_effect=[b"1", b"0", b"0", b"0"])
    @patch.object(api, "inspect", return_value="start")
    def test_drain_waits_for_connections_and_background_jobs(self, inspect, inside, jobs, sleep):
        api.drain(api.API)
        self.assertEqual(inside.call_count, 4)
        self.assertEqual(jobs.call_count, 3)
        self.assertEqual(sleep.call_count, 3)

    @patch.object(api, "ready", return_value="process")
    @patch.object(api, "inspect", return_value="image")
    @patch.object(api, "image_id", return_value="image")
    @patch.object(api.subprocess, "run")
    def test_only_api_is_recreated(self, run, image, inspect, ready):
        api.replace(["docker", "compose"], "a"*40, "image")
        cmd = run.call_args.args[0]
        self.assertIn("--no-deps", cmd)
        self.assertIn("--no-build", cmd)
        self.assertIn("--wait", cmd)
        self.assertEqual(cmd[-1], "admincore-api")
        self.assertNotIn("db", cmd)

    @patch.object(api, "cleanup")
    @patch.object(api, "replace")
    @patch.object(api, "drain")
    @patch.object(api, "route")
    @patch.object(api, "ready")
    @patch.object(api, "exists", return_value=True)
    def test_recovery_restores_old_before_confirmation(self, exists, ready, route, drain, replace, cleanup):
        with tempfile.TemporaryDirectory() as tmp, patch.object(api, "JOURNAL", Path(tmp) / "pending"), \
                patch.object(api, "ENV", Path(tmp) / ".env"):
            manifest = tmp + "/proof"
            old, new = "a"*40, "b"*40
            stage = api.PREFIX + "1"*16
            api.ENV.write_text(f"ADMINCORE_GIT_SHA={new}\nADMINCORE_API_IMAGE=predikta-api:{new}\n")
            api.JOURNAL.write_text(json.dumps((stage, old, new, "original", "candidate", manifest)))
            with patch.object(api, "inspect", side_effect=["candidate", "candidate true", "true", "true", "candidate"]):
                api.recover([])
            replace.assert_called_once_with([], old, "original")
            cleanup.assert_called_once_with(stage, old, "original")
            self.assertIn(old, api.ENV.read_text())
            self.assertFalse(api.JOURNAL.exists())
            api.JOURNAL.write_text(json.dumps((stage, old, new, "original", "candidate", manifest)))
            Path(manifest + ".verified").touch()
            with patch.object(api, "inspect", return_value="candidate"):
                api.recover([])
            cleanup.assert_called_with(stage, new, "candidate")
            self.assertEqual(replace.call_count, 1)


class ExpandRelease(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.proof = self.root / "api.verified"
        self.base = self.root / "20261217150000_initial.sql"
        self.base.write_text("create table public.orders(id integer);")
        self.proof.write_text(self.entry(self.base))
        self.change = self.root / "20261218080000_expand_details.sql"
        self.column = "ALTER TABLE public.orders ADD COLUMN details text;\n"

    @staticmethod
    def entry(path):
        return f"{web.digest(path.read_bytes())}  supabase/migrations/{path.name}\n"

    def test_scopes_require_api_and_refuse_fallback_to_full(self):
        sql = "supabase/migrations/" + self.change.name
        self.assertEqual(web.scope([sql]), "expand-api")
        self.assertEqual(web.scope(["src/x.tsx", sql]), "expand-app")
        self.assertEqual(web.scope([sql, "server/api.ts", "src/x.tsx"]), "expand-app")
        for extra in ("deploy/compose.yaml", "package.json", "supabase/migrations/other.sql"):
            with self.assertRaises(RuntimeError):
                web.scope([sql, extra])
            with self.assertRaises(RuntimeError):
                web.scope([extra, sql])

    def test_history_is_append_only(self):
        expand.plan(self.root, self.proof, False)
        with self.assertRaises(ValueError):
            expand.plan(self.root, self.proof, True)
        self.change.write_text(self.column)
        with self.assertRaises(ValueError):
            expand.plan(self.root, self.proof, False)
        duplicate = self.root / "20261218080000_expand_second.sql"
        duplicate.write_text(self.column)
        with self.assertRaises(ValueError):
            expand.plan(self.root, self.proof, True)
        duplicate.unlink()
        self.base.write_text("select 1;")
        with self.assertRaises(ValueError):
            expand.plan(self.root, self.proof, True)
        self.base.unlink()
        with self.assertRaises(ValueError):
            expand.plan(self.root, self.proof, True)

    def test_only_bounded_nullable_column_without_default(self):
        for suffix in ("text default 'x';", "text not null;", "text; select 1;", "text;\\quit",
                       "text, add column other text;", "private_type;", "text; -- comment"):
            self.change.write_text("ALTER TABLE public.orders ADD COLUMN details " + suffix)
            with self.assertRaises(ValueError):
                expand.plan(self.root, self.proof, True)
        for sql in ("DROP TABLE public.orders;", self.column.replace("public.", "auth."),
                    self.column.replace("details", "x"*64), self.column.replace("details", '"details"')):
            self.change.write_text(sql)
            with self.assertRaises(ValueError):
                expand.plan(self.root, self.proof, True)

    def test_check_is_read_only_and_candidate_must_match(self):
        with patch.object(expand, "ROOT", self.root), patch.object(expand.subprocess, "run") as sql:
            expand.run("check", self.proof, ["compose"])
            query = sql.call_args.kwargs["input"]
            self.assertIn("begin read only;", query)
            self.assertNotIn("alter table", query)
            self.assertNotIn("notify", query)
            self.change.write_text(self.column)
            with self.assertRaises(ValueError):
                expand.run("expand", self.proof, ["compose"], self.proof)
            self.assertEqual(sql.call_count, 1)
            candidate = self.root / "api.candidate"
            candidate.write_text(self.proof.read_text() + self.entry(self.change))
            expand.run("expand", self.proof, ["compose"], candidate)
            self.assertIn('add column "details" text', sql.call_args.kwargs["input"])
            self.assertIn("ON_ERROR_STOP=1", sql.call_args.args[0])

    def test_busy_database_stops_before_alias_or_switch(self):
        old, new = "a"*40, "b"*40
        manifest = str(self.root / "release")
        with patch.object(api, "JOURNAL", self.root / "api.pending"), \
                patch.object(api, "exists", return_value=False), patch.object(api, "probe"), \
                patch.object(api, "inside", side_effect=[api.SOURCE.read_bytes(), b"legacy"]), \
                patch.object(api, "inspect", side_effect=["old", "new"]), \
                patch.object(api, "image_id", return_value="old"), patch.object(api, "compose_api"), \
                patch.object(api, "ready", return_value="ready"), patch.object(api, "output") as output, \
                patch.object(api, "request", return_value=b"X-Predikta-Api-Contracts: 1"), \
                patch.object(expand, "run", side_effect=RuntimeError("busy")) as apply, \
                patch.object(api, "recover") as recovery, patch.object(api, "route") as route:
            with self.assertRaisesRegex(RuntimeError, "busy"):
                api.publish(["compose"], old, new, "old", "new", manifest, expansion="proof")
            apply.assert_called_once_with("expand", "proof", ["compose"], manifest + ".candidate")
            output.assert_not_called()
            route.assert_not_called()
            recovery.assert_called_once_with(["compose"])


class AppRelease(unittest.TestCase):
    def test_both_images_and_shared_calendar(self):
        for paths in (["index.html", "server/health/router.ts", "docs/ops/check.md"],
                      ["src/features/domains/draws/calendar.ts"],
                      ["src/features/domains/draws/halves.ts"],
                      ["src/features/domains/draws/experiment.ts"],
                      ["src/x.tsx", "server/x.ts", "public/x.js", "server/y.ts"]):
            self.assertEqual(web.scope(paths), "app")
            self.assertEqual(web.scope(reversed(paths)), "app")
            for path in ("supabase/migrations/test.sql", "server/backups/cli.ts", "package-lock.json",
                         "deploy/compose.yaml", "Dockerfile.api", "unknown"):
                self.assertEqual(web.scope(paths + [path]), "full")
                self.assertEqual(web.scope([path] + paths), "full")
            self.assertEqual(web.scope(paths + [web.NGINX, "Dockerfile.web"], True), "full")

    def test_compatibility_in_both_directions(self):
        first = web.contract(b"<html>", legacy=True)
        second = web.contract(b'<meta name="predikta-api-contract" content="2" />')
        web.compatible(b"", {first}, legacy=True)
        web.compatible(b"HTTP/2 200\r\nX-Predikta-Api-Contracts: 1, 2\r\n", {first, second})
        for headers in (b"", b"X-Predikta-Api-Contracts: 1", b"x-predikta-api-contracts: 2",
                        b"X-Predikta-Api-Contracts: 1, 2\nX-Predikta-Api-Contracts: 2"):
            with self.assertRaises(RuntimeError):
                web.compatible(headers, {first, second}, legacy=True)
        with self.assertRaises(RuntimeError):
            web.compatible(b"", {first})
        for html in (b"<html>", b'<meta name="predikta-api-contract" content="1" />'*2):
            with self.assertRaises(RuntimeError):
                web.contract(html)

    def test_conflicting_frontend_aborts_entire_config_change(self):
        old, new = "a"*40, "b"*40
        with tempfile.TemporaryDirectory() as tmp, patch.object(api, "ENV", Path(tmp) / ".env"):
            original = f"ADMINCORE_GIT_SHA={old}\nADMINCORE_API_IMAGE=predikta-api:{old}\nADMINCORE_WEB_IMAGE=old\n"
            api.ENV.write_text(original)
            with self.assertRaisesRegex(RuntimeError, "ADMINCORE_WEB_IMAGE"):
                api.settings(old, new, ("other", "new"))
            self.assertEqual(original, api.ENV.read_text())

    def test_interruption_before_or_after_single_commit_point(self):
        old, new = "a"*40, "b"*40
        before, after = "predikta-web:" + "c"*40, "predikta-web:" + new
        stage = api.PREFIX + "1"*16
        for committed in (False, True):
            with tempfile.TemporaryDirectory() as tmp, patch.object(api, "ENV", Path(tmp) / ".env"), \
                    patch.object(api, "JOURNAL", Path(tmp) / "pending"), patch.object(api, "cleanup"), \
                    patch.object(api, "exists", return_value=False), patch.object(api, "replace") as replace, \
                    patch.object(web, "tagged", return_value="web2" if committed else "web1"), \
                    patch.object(web, "identity", return_value=("cid", "image")), patch.object(web, "read_site"), \
                    patch.object(web, "check_current") as check, patch.object(web, "probe") as probe, \
                    patch.object(web, "rollback_site") as rollback:
                manifest = tmp + "/proof"
                record = ["cid", before, after, "release-" + "c"*40, manifest, old]
                original = f"ADMINCORE_GIT_SHA={old}\nADMINCORE_API_IMAGE=predikta-api:{old}\nADMINCORE_WEB_IMAGE={before}\n"
                api.ENV.write_text(original)
                api.settings(old, new, (before, after))
                updated = api.ENV.read_text()
                self.assertEqual(updated.count(new), 3)
                api.JOURNAL.write_text(json.dumps([stage, old, new, "api1", "api2", manifest, [record, "web1", "web2"]]))
                if committed:
                    Path(manifest + ".verified").touch()
                api.recover([])
                api.recover([])
                self.assertEqual(api.ENV.read_text(), updated if committed else original)
                self.assertFalse(api.JOURNAL.exists())
                self.assertEqual(check.call_args.args[1], "release-" + new if committed else record[3])
                self.assertEqual(probe.call_args.args[1], new if committed else old)
                if committed:
                    rollback.assert_not_called()
                    replace.assert_not_called()
                else:
                    rollback.assert_called_once_with(record)
                    replace.assert_called_once_with([], old, "api1")


if __name__ == "__main__":
    unittest.main()

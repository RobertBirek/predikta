"""Test procedury wydania na jednorazowym PostgreSQL bez sieci ani danych hosta."""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy/scripts/lib"))
import expand_release as expand

image = sys.argv[1]
if not re.fullmatch("sha256:[a-f0-9]{64}", image):
    raise SystemExit("Wymagany identyfikator obrazu PostgreSQL")

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    base = root / "20261217150000_initial.sql"
    base.write_text("create table public.orders(id integer primary key);")
    digest = expand.sha256(base.read_bytes()).hexdigest()
    manifest = root / "api.verified"
    manifest.write_text(f"{digest}  supabase/migrations/{base.name}\n")
    check = expand.transaction(*expand.plan(root, manifest, False))
    (root / "20261218110000_expand_note.sql").write_text("ALTER TABLE public.orders ADD COLUMN note text;\n")
    (root / "20261218120000_expand_flag.sql").write_text("ALTER TABLE public.orders ADD COLUMN flag boolean;\n")
    change = expand.transaction(*expand.plan(root, manifest, True))

script = r"""
export PGDATA=/tmp/pgdata PGHOST=/tmp
initdb -A trust --locale=C >/dev/null
pg_ctl -o "-c listen_addresses= -k /tmp" -w start >/dev/null
sql() { psql -XqAt -U postgres -v ON_ERROR_STOP=1 "$@"; }
reject() {
  if sql -f /tmp/change.sql 2>/tmp/error; then echo 'Nieoczekiwany sukces migracji'; exit 1; fi
  grep -Fq "$1" /tmp/error || { cat /tmp/error; exit 1; }
  test "$(sql -c 'select count(*) from supabase_migrations.schema_migrations')" = 1
  test "$(sql -c "select count(*) from information_schema.columns where table_name='orders' and column_name='note'")" = 0
}
sql <<'SQL'
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key, sha256 text);
insert into supabase_migrations.schema_migrations values ('20261217150000_initial', '@HASH@');
create table public.restore_jobs(status text);
create table public.migration_jobs(status text);
create table public.orders(id integer primary key);
insert into public.orders values (1);
@CHECK@
SQL
cat >/tmp/change.sql <<'SQL'
@CHANGE@
SQL
sql -c "update supabase_migrations.schema_migrations set sha256=null"
reject 'Historia bazy'
sql -c "update supabase_migrations.schema_migrations set sha256='@HASH@'"
sql -c "insert into public.restore_jobs values ('queued')"
reject 'Trwa migracja'
sql -c "delete from public.restore_jobs"
sql -c "alter table public.orders add column flag integer"
reject 'already exists'
sql -c "alter table public.orders drop column flag"

# Niezależna sesja utrzymuje odczyt do zakończenia próby DDL.
sql <<'SQL' >/dev/null &
begin;
select id from public.orders;
\! touch /tmp/locked
\! while ! test -f /tmp/release; do sleep 0.1; done
commit;
SQL
reader=$!
until test -f /tmp/locked; do kill -0 "$reader"; sleep 0.1; done
reject 'could not obtain lock'
touch /tmp/release
wait "$reader"

sql -f /tmp/change.sql
# Stary klient zapisuje dane po migracji. Ponowienie po wycofaniu API zachowuje nowe wartości.
sql -c "insert into public.orders(id) values (2); update public.orders set note='test' where id=1"
sql -f /tmp/change.sql
test "$(sql -c "select count(*) from public.orders where (id=1 and note='test') or (id=2 and note is null)")" = 2
test "$(sql -c 'select count(*) from supabase_migrations.schema_migrations where length(sha256)=64')" = 3
sql -c 'alter table public.orders alter column flag set default true'
if sql -f /tmp/change.sql 2>/tmp/error; then exit 1; fi
grep -Fq 'Niezgodna kolumna' /tmp/error
echo 'Rozszerzenia schematu, blokady, wycofanie i ponowienie OK'
"""
subprocess.run(["docker", "run", "--rm", "-i", "--pull=never", "--network", "none", "--user", "postgres",
                "--tmpfs", "/tmp:size=512m,mode=1777", "--entrypoint", "sh", image, "-eu"],
               input=script.replace("@HASH@", digest).replace("@CHECK@", check).replace("@CHANGE@", change),
               text=True, timeout=120, check=True)

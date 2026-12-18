"""Porównanie historii i transakcyjne dodawanie opcjonalnych kolumn."""
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path("supabase/migrations")
VERSION = r"[0-9]{14}_[a-zA-Z0-9_-]+"
EXPAND = re.compile(r"[0-9]{14}_expand_[a-z][a-z0-9_]*")
# Ostatnia wersja z okresu sprzed rejestrowania sum w produkcyjnej bazie.
LEGACY = "20261216130000"
COLUMN = re.compile(
    rb"ALTER\s+TABLE\s+public\.([a-z][a-z0-9_]{0,62})\s+ADD\s+COLUMN\s+"
    rb"([a-z][a-z0-9_]{0,62})\s+(text|boolean|integer|bigint|uuid|date|timestamptz)\s*;\s*"
)


def history(proof):
    hashes = {}
    for line in proof.read_text().splitlines():
        if "  supabase/migrations/" not in line:
            continue
        match = re.fullmatch(r"([a-f0-9]{64})  supabase/migrations/(" + VERSION + r")\.sql", line)
        if not match or match[2] in hashes:
            raise ValueError("Nieprawidłowa historia w manifeście API")
        hashes[match[2]] = match[1]
    if not hashes:
        raise ValueError("Brak historii migracji w manifeście API")
    return hashes


def plan(root, proof, expand):
    baseline = history(proof)
    pending = {}
    last = max(baseline)[:14]
    seen = set()
    for path in sorted(root.glob("*.sql")):
        version = path.stem
        if not re.fullmatch(VERSION, version) or path.is_symlink() or not path.is_file():
            raise ValueError("Nieprawidłowy plik migracji")
        data = path.read_bytes()
        digest = sha256(data).hexdigest()
        if version in baseline:
            if digest != baseline[version]:
                raise ValueError("Zmiana opublikowanej migracji " + version)
            seen.add(version)
            continue
        if not expand or not EXPAND.fullmatch(version) or version[:14] <= last:
            raise ValueError("Niedozwolona migracja " + version)
        match = COLUMN.fullmatch(data)
        if not match:
            raise ValueError("Oczekiwano jednego ALTER TABLE public.… ADD COLUMN … w " + version)
        pending[version] = (digest, *(value.decode("ascii") for value in match.groups()))
        last = version[:14]
    if seen != baseline.keys() or expand != bool(pending):
        raise ValueError("Niepełna historia migracji lub brak rozszerzenia")
    return baseline, pending


def transaction(baseline, pending):
    # Wyłącznie pola zweryfikowane przez plan(). Nie przekazujemy pliku SQL do psql.
    values = [f"('{v}', '{digest}', true)" for v, digest in baseline.items()]
    values += [f"('{v}', '{item[0]}', false)" for v, item in pending.items()]
    mode = "read write" if pending else "read only"
    sql = [f"""begin {mode};
set local search_path = pg_catalog;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local idle_in_transaction_session_timeout = '10s';
do $expand$
begin
  if not pg_try_advisory_xact_lock(hashtext('predikta.schema_migrations')) then
    raise exception 'Trwa inna migracja';
  end if;
  if exists (
    select 1 from (values {','.join(values)}) as expected(version, digest, required)
    full join supabase_migrations.schema_migrations actual on actual.version = expected.version
    where expected.version is null or (expected.required and actual.version is null)
       or (actual.version is not null and actual.sha256 is distinct from expected.digest
           and not (expected.required and actual.sha256 is null and left(actual.version,14) <= '{LEGACY}'))
  ) then raise exception 'Historia bazy nie odpowiada manifestowi API'; end if;
"""]
    if pending:
        sql.append("""
  if exists (select from public.migration_jobs where status in ('running','queued'))
     or exists (select from public.restore_jobs where status in ('running','queued'))
     or exists (select from pg_stat_activity where datname = current_database()
                and application_name in ('pg_dump','pg_restore')) then
    raise exception 'Trwa migracja, zrzut lub odtwarzanie';
  end if;
""")
    for version, (digest, table, column, kind) in pending.items():
        sql.append(f"""
  if not exists (select from pg_class where oid = 'public.{table}'::regclass
                 and relkind = 'r' and not relispartition and not relhassubclass) then
    raise exception 'Wymagana zwykła tabela public.{table}';
  end if;
  if not exists (select from supabase_migrations.schema_migrations where version = '{version}') then
    lock table only public."{table}" in access exclusive mode nowait;
    alter table only public."{table}" add column "{column}" {kind};
    insert into supabase_migrations.schema_migrations(version, sha256) values ('{version}', '{digest}');
  end if;
  if not exists (
    select from pg_attribute where attrelid = 'public.{table}'::regclass
      and attname = '{column}' and atttypid = '{kind}'::regtype and attnum > 0
      and not (attisdropped or attnotnull or atthasdef) and attidentity = '' and attgenerated = ''
  ) then raise exception 'Niezgodna kolumna {table}.{column}'; end if;
""")
    sql.append("end $expand$;\n")
    if pending:
        sql.append("notify pgrst, 'reload schema';\n")
    sql.append("commit;\n")
    return "".join(sql)


def run(mode, proof, compose, candidate=None):
    if mode not in ("check", "expand"):
        raise ValueError("Nieznany tryb migracji")
    baseline, pending = plan(ROOT, Path(proof), mode == "expand")
    if pending:
        expected = {**baseline, **{v: item[0] for v, item in pending.items()}}
        if not candidate or history(Path(candidate)) != expected:
            raise ValueError("Migracje nie odpowiadają manifestowi kandydata")
    # Compose ustawia PGDATABASE zgodnie z POSTGRES_DB w kontenerze db.
    subprocess.run([*compose, "exec", "-T", "db", "psql", "-Xq", "-v", "ON_ERROR_STOP=1",
                    "-U", "postgres"],
                   input=transaction(baseline, pending), text=True, check=True, timeout=30)
    print(f"Potwierdzono historię migracji: {len(baseline)}, rozszerzenia: {len(pending)}", flush=True)


if __name__ == "__main__":
    if sys.argv[1] != "check":
        raise SystemExit("Rozszerzenia uruchamia wyłącznie procedura wydania API")
    run("check", sys.argv[2], sys.argv[3:])

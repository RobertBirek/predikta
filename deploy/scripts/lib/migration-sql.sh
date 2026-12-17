#!/usr/bin/env bash
# Zbuduj jedną transakcję dla migracji i informacji o jej wykonaniu.
set -euo pipefail
export LC_ALL=C
file=$1
version=$(basename "$file" .sql)
[[ "$version" =~ ^[0-9]+_[a-zA-Z0-9_-]+$ ]] || exit 1
hash=$(sha256sum <"$file" | cut -d' ' -f1)
control=$(grep -iE '^(begin|commit|rollback|start transaction);[[:space:]]*$' "$file" || true)
if [[ -n $control ]]; then
  [[ $control == $'begin;\ncommit;' ]] && [[ $(tail -1 "$file") == 'commit;' ]] || {
    echo "Nieobsługiwane granice transakcji $version" >&2
    exit 1
  }
fi
cat <<SQL
begin;
select pg_advisory_xact_lock(hashtext('predikta.schema_migrations'));
do \$check\$
begin
  if exists(select from supabase_migrations.schema_migrations where version='$version' and sha256 <> '$hash')
  then raise exception 'Zmieniła się migracja $version'; end if;
end \$check\$;
select not exists(select from supabase_migrations.schema_migrations where version='$version') as pending \gset
\if :pending
SQL
if [[ -n $control ]]; then
  sed '1s/^\xef\xbb\xbf//; /^begin;$/d; /^commit;$/d' "$file"
else
  sed '1s/^\xef\xbb\xbf//' "$file"
fi
printf '\n'
cat <<SQL
insert into supabase_migrations.schema_migrations(version,sha256) values ('$version','$hash');
\endif
commit;
SQL

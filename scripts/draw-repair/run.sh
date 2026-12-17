#!/usr/bin/env bash
# Strumień dla psql -X -v ON_ERROR_STOP=1. Domyślnie kończy się ROLLBACK.
set -euo pipefail
file=${1:?Podaj plik porównania}
mode=${2:-preview}
snapshot=$(mktemp)
trap 'rm -f -- "$snapshot"' EXIT
cp "$file" "$snapshot"
batch=$(sha256sum < "$snapshot" | cut -d' ' -f1)
case $mode in
  preview) finish=rollback ;;
  apply|undo) [[ ${3:-} == "$batch" ]] || { echo "Niezgodny SHA-256" >&2; exit 1; }; finish=commit ;;
  *) exit 2 ;;
esac
echo '\set ON_ERROR_STOP on'
echo "\\set batch $batch"
if [[ $mode == undo ]]; then echo '\set undo true'; else echo '\set undo false'; fi
cat <<'SQL'
begin;
create temp table plan (key text,id bigint,date timestamptz not null,before jsonb not null,after jsonb not null,result jsonb not null,primary key(key,id)) on commit drop;
create temp table encoded(data text) on commit drop;
\copy encoded from stdin
SQL
base64 -w0 < "$snapshot"
echo
echo '\.'
cat <<'SQL'
insert into plan select v.* from encoded, lateral regexp_split_to_table(trim(trailing E'\n' from convert_from(decode(data,'base64'),'UTF8')), E'\n') x,
 lateral jsonb_populate_record(null::plan,x::jsonb) v;
SQL
cat "$(dirname "$0")/repair.sql"
echo "$finish;"

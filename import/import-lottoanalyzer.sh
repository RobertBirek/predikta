#!/usr/bin/env bash
set -euo pipefail

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-15434}"
PGUSER="${PGUSER:-postgres}"
PGDATABASE="${PGDATABASE:-postgres}"
export PGPASSWORD="${PGPASSWORD:-Ao9ZYiG/U9XrLMfbiVvnLhiNDcayHivh8+8cpePCELE=}"

EXPORT_DIR="/opt/predikta/import/lotto-export"
RESULTS_CSV="$EXPORT_DIR/draw_results.csv.gz"
TIERS_CSV="$EXPORT_DIR/prize_tiers.csv.gz"

PSQL="psql -w -h $PGHOST -p $PGPORT -U $PGUSER -d $PGDATABASE"

echo "=== Phase 1: Create staging tables ==="
$PSQL <<'SQL'
-- Staging for draw_results (mirrors CSV columns)
DROP TABLE IF EXISTS staging_draw_results;
CREATE TABLE staging_draw_results (
  old_id                 uuid PRIMARY KEY,
  old_game_id            uuid NOT NULL,
  draw_date              date NOT NULL,
  draw_system_id         bigint,
  main_numbers           integer[],
  special_numbers        integer[] DEFAULT '{}',
  jackpot_amount         numeric,
  is_jackpot_won         boolean DEFAULT false,
  source                 text,
  created_at             timestamptz,
  updated_at             timestamptz,
  draw_time              text,
  multiplier_value       numeric
);

-- Staging for prize_tiers
DROP TABLE IF EXISTS staging_prize_tiers;
CREATE TABLE staging_prize_tiers (
  old_id            uuid PRIMARY KEY,
  old_draw_result_id uuid NOT NULL,
  tier_label        text,
  tier_code         text,
  winners_count     bigint,
  prize_amount      numeric,
  created_at        timestamptz,
  region            text
);

-- Game UUID mapping (LottoAnalyzer → Predikta)
DROP TABLE IF EXISTS staging_game_map;
CREATE TABLE staging_game_map (
  analyzer_id uuid PRIMARY KEY,
  predikta_id uuid NOT NULL
);
INSERT INTO staging_game_map VALUES
  ('05435fea-8c9b-4c16-a3d9-15606cca7589', '11111111-1111-1111-1111-111111111001'), -- Lotto
  ('0ae88be6-5a6a-4b65-895f-907d7077cbfd', '11111111-1111-1111-1111-111111111002'), -- Eurojackpot
  ('ece644d7-f847-4314-9493-e0a157225a7e', '11111111-1111-1111-1111-111111111003'), -- Mini Lotto
  ('a56f4a95-a3ed-4185-bf4a-80617bc49a39', '11111111-1111-1111-1111-111111111004'), -- Multi Multi
  ('b3111c25-61cf-4d39-9f3b-dee49312bd25', '11111111-1111-1111-1111-111111111005'), -- Ekstra Pensja
  ('7bba8956-d02c-44a3-9191-04d64a5370df', '11111111-1111-1111-1111-111111111006'), -- Lotto Plus
  ('6ce0151a-ccf9-4486-9e86-dab8cc4f6aac', '11111111-1111-1111-1111-111111111007'), -- Ekstra Premia
  ('17dcb0b9-f62f-411f-a37c-94e674a9920d', '11111111-1111-1111-1111-111111111008'), -- Kaskada
  ('1ab41890-5ee6-4069-a8c7-2805d52593fa', '11111111-1111-1111-1111-111111111009'), -- Keno
  ('fc357415-09da-418e-b6c7-0de1681219b9', '11111111-1111-1111-1111-111111111010'); -- Szybkie 600
SQL

echo "=== Phase 2: Clear existing draw data ==="
$PSQL <<'SQL'
-- Delete dependent data first (ordering matters)
DELETE FROM draw_ai_explanations;
DELETE FROM draw_result_tiers;
DELETE FROM draw_results;
SQL

echo "=== Phase 3: COPY draw_results CSV into staging ==="
gunzip -c "$RESULTS_CSV" | $PSQL -c "
COPY staging_draw_results(
  old_id, old_game_id, draw_date, draw_system_id, main_numbers,
  special_numbers, jackpot_amount, is_jackpot_won, source,
  created_at, updated_at, draw_time, multiplier_value
)
FROM STDIN WITH (FORMAT csv, HEADER true);
"

echo "=== Phase 4: Insert mapped data into draw_results ==="
$PSQL <<'SQL'
WITH mapped AS (
  SELECT
    sdr.old_id,
    sdr.old_game_id,
    sdr.draw_system_id,
    sdr.main_numbers,
    sdr.special_numbers,
    sdr.draw_date,
    sdr.draw_time,
    sdr.source,
    sdr.created_at,
    sdr.updated_at,
    sgm.predikta_id AS game_id
  FROM staging_draw_results sdr
  JOIN staging_game_map sgm ON sgm.analyzer_id = sdr.old_game_id
  WHERE sdr.main_numbers IS NOT NULL
    AND array_length(sdr.main_numbers, 1) > 0
    AND sdr.draw_system_id IS NOT NULL
)
INSERT INTO draw_results (
  game_id, draw_system_id, draw_date, main_numbers, special_numbers,
  source_type, source_ref, dedupe_key, raw_payload, synced_at, created_at, updated_at
)
SELECT
  game_id,
  draw_system_id,
  -- Combine draw_date (date) + draw_time (interval) into timestamptz
  (draw_date + CASE
    WHEN draw_time ~ '^\d{2}:\d{2}' THEN (draw_time::interval)
    ELSE '20:00:00'::interval
  END) AT TIME ZONE 'Europe/Warsaw' AS draw_date_tz,
  main_numbers,
  COALESCE(special_numbers, '{}'),
  'import',
  'lottoanalyzer-export',
  (SELECT key FROM draw_games dg WHERE dg.id = game_id) || '-' || draw_system_id,
  '{}'::jsonb,
  NOW(),
  COALESCE(created_at, NOW()),
  COALESCE(updated_at, NOW())
FROM mapped
ON CONFLICT (game_id, draw_system_id) DO NOTHING;

-- Report
SELECT COUNT(*)::text || ' draw_results imported' FROM draw_results;
SQL

echo "=== Phase 5: Create old→new ID mapping for prize tiers ==="
$PSQL <<'SQL'
DROP TABLE IF EXISTS staging_id_map;
CREATE TABLE staging_id_map AS
SELECT sdr.old_id AS old_draw_result_id, dr.id AS new_draw_result_id
FROM staging_draw_results sdr
JOIN draw_results dr ON dr.dedupe_key = (
  SELECT key FROM draw_games dg WHERE dg.id = (
    SELECT predikta_id FROM staging_game_map WHERE analyzer_id = sdr.old_game_id
  )
) || '-' || sdr.draw_system_id;
SQL

echo "=== Phase 6: COPY prize_tiers CSV into staging ==="
gunzip -c "$TIERS_CSV" | $PSQL -c "
COPY staging_prize_tiers(
  old_id, old_draw_result_id, tier_label, tier_code, winners_count, prize_amount, created_at, region
)
FROM STDIN WITH (FORMAT csv, HEADER true);
"

echo "=== Phase 7: Insert prize tiers into draw_result_tiers ==="
$PSQL <<'SQL'
INSERT INTO draw_result_tiers (
  draw_result_id, tier_code, tier_label, winners_count, prize_amount, currency, created_at
)
SELECT
  sim.new_draw_result_id,
  spt.tier_code,
  spt.tier_label,
  spt.winners_count,
  spt.prize_amount,
  'PLN',
  COALESCE(spt.created_at, NOW())
FROM staging_prize_tiers spt
JOIN staging_id_map sim ON sim.old_draw_result_id = spt.old_draw_result_id
ON CONFLICT (draw_result_id, tier_code) DO NOTHING;

SELECT COUNT(*)::text || ' prize tiers imported' FROM draw_result_tiers;
SQL

echo "=== Phase 8: Clean up staging tables ==="
$PSQL <<'SQL'
DROP TABLE IF EXISTS staging_draw_results;
DROP TABLE IF EXISTS staging_prize_tiers;
DROP TABLE IF EXISTS staging_game_map;
DROP TABLE IF EXISTS staging_id_map;
SQL

echo ""
echo "=== Import complete! ==="
$PSQL -c "
SELECT dg.key, dg.name, COUNT(dr.id)::int AS results,
  MIN(dr.draw_date)::date AS first_draw,
  MAX(dr.draw_date)::date AS last_draw
FROM draw_games dg
LEFT JOIN draw_results dr ON dr.game_id = dg.id
GROUP BY dg.key, dg.name, dg.ui_order
ORDER BY dg.ui_order;
"

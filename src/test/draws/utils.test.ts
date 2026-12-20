import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  csvCell,
  generateNumbers,
  getNextDrawDate,
  parseCSV,
  generateStatisticalPick,
} from "@/features/domains/draws/utils";

it("łączy po dwie liczby z grup najczęstszych i najrzadszych niezależnie od kolejności", () => {
  const frequencies = Array.from({ length: 24 }, (_, i) => ({ number: i + 1, count: (i + 6) % 24 }));
  const result = generateStatisticalPick(frequencies, 4, "balanced");
  const counts = result.map((n) => frequencies[n - 1].count);
  expect(counts.filter((n) => n < 6)).toHaveLength(2);
  expect(counts.filter((n) => n >= 18)).toHaveLength(2);
});

describe("draws — generateNumbers", () => {
  it("returns empty array for count = 0", () => expect(generateNumbers(0, 1, 10)).toEqual([]));
  it("returns empty for negative count", () => expect(generateNumbers(-1, 1, 10)).toEqual([]));
  it("returns empty when min > max", () => expect(generateNumbers(5, 10, 1)).toEqual([]));
  it("returns empty when count > pool", () => expect(generateNumbers(11, 1, 10)).toEqual([]));
  it("generates correct count sorted", () => {
    const r = generateNumbers(6, 1, 49);
    expect(r).toHaveLength(6);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThan(r[i - 1]);
  });
  it("numbers within min-max range", () => {
    for (const n of generateNumbers(3, 10, 20)) {
      expect(n).toBeGreaterThanOrEqual(10);
      expect(n).toBeLessThanOrEqual(20);
    }
  });
  it("no duplicates", () => {
    const r = generateNumbers(10, 1, 10);
    expect(new Set(r).size).toBe(r.length);
  });
  it("all numbers when count = pool", () => expect(generateNumbers(5, 1, 5)).toEqual([1, 2, 3, 4, 5]));
  it("single number", () => expect(generateNumbers(1, 7, 7)).toEqual([7]));
  it("special numbers separate range", () => {
    for (const n of generateNumbers(2, 1, 10)) expect(n).toBeLessThanOrEqual(10);
    for (const n of generateNumbers(2, 1, 5)) expect(n).toBeLessThanOrEqual(5);
  });
  it("handles large pool efficiently", () => {
    const r = generateNumbers(6, 1, 90);
    expect(r).toHaveLength(6);
    expect(new Set(r).size).toBe(6);
  });
  it("handles Eurojackpot style (5/50 + 2/12)", () => {
    const main = generateNumbers(5, 1, 50);
    const special = generateNumbers(2, 1, 12);
    expect(main).toHaveLength(5);
    expect(special).toHaveLength(2);
    expect(new Set(main).size).toBe(5);
    expect(new Set(special).size).toBe(2);
  });
});

describe("draws — getNextDrawDate", () => {
  it("returns the nearest upcoming schedule", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T12:00:00Z"));

    try {
      const next = getNextDrawDate(
        [
          { day_of_week: 5, draw_time: "20:00" },
          { day_of_week: 1, draw_time: "20:00" },
        ],
        "Europe/Warsaw",
      );

      expect(next?.time).toBe("20:00");
      expect(next?.date).toBeInstanceOf(Date);
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports interval-based schedules on the same day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T10:05:00Z"));

    try {
      const next = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "Europe/Warsaw",
      );

      expect(next?.time).toBe("12:06");
      expect(next?.date).toBeInstanceOf(Date);
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses the provided timezone instead of the process timezone", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T10:05:00Z"));

    try {
      const warsaw = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "Europe/Warsaw",
      );
      const utc = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "UTC",
      );

      expect(warsaw?.time).toBe("12:06");
      expect(utc?.time).toBe("10:06");
    } finally {
      vi.useRealTimers();
    }
  });

  it("rolls interval schedules to the next week after the end time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T23:55:00Z"));

    try {
      const now = new Date("2026-06-26T23:55:00Z");
      const next = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "Europe/Warsaw",
      );

      expect(next?.time).toBe("06:34");
      expect(next?.date.getTime() ?? 0).toBeGreaterThan(now.getTime());
    } finally {
      vi.useRealTimers();
    }
  });

  it("treats partial interval metadata as a standard single draw", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T12:05:00Z"));

    try {
      const next = getNextDrawDate([{ day_of_week: 5, draw_time: "20:00", end_time: "23:54" }], "Europe/Warsaw");

      expect(next?.time).toBe("20:00");
    } finally {
      vi.useRealTimers();
    }
  });

  it("treats the current interval slot as the nearest draw for the first 30 seconds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T10:06:10Z"));

    try {
      const next = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "Europe/Warsaw",
      );

      expect(next?.time).toBe("12:06");
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves to the next interval slot after 30 seconds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-26T10:06:31Z"));

    try {
      const next = getNextDrawDate(
        [{ day_of_week: 5, draw_time: "06:34", end_time: "23:54", interval_minutes: 4 }],
        "Europe/Warsaw",
      );

      expect(next?.time).toBe("12:10");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("draws — parseCSV", () => {
  it("returns empty for empty", () => {
    const r = parseCSV("");
    expect(r.headers).toEqual([]);
    expect(r.rows).toEqual([]);
  });
  it("returns empty for whitespace", () => {
    const r = parseCSV("  \n\n  ");
    expect(r.headers).toEqual([]);
    expect(r.rows).toEqual([]);
  });
  it("parses comma CSV", () => {
    const r = parseCSV("A,B,C\n1,2,3");
    expect(r.headers).toEqual(["A", "B", "C"]);
    expect(r.rows).toEqual([["1", "2", "3"]]);
  });
  it("parses semicolon CSV", () => {
    const r = parseCSV("A;B;C\n1;2;3");
    expect(r.rows[0]).toEqual(["1", "2", "3"]);
  });
  it("handles quoted commas", () => {
    const r = parseCSV('a,b\n"1,2",3');
    expect(r.rows[0][0]).toBe("1,2");
  });
  it("trims whitespace", () => {
    const r = parseCSV(" A , B \n 1 , 2 ");
    expect(r.headers).toEqual(["A", "B"]);
  });
  it("keeps comma-separated numbers inside semicolon CSV", () => {
    expect(parseCSV("id;date;numbers\n1;2026-01-01;1,2,3,4,5,6").rows[0][2]).toBe("1,2,3,4,5,6");
    expect(parseCSV('x;y\n1;2\n"bad;3').invalidLines).toEqual([3]);
  });
  it("filters mismatched rows", () => {
    const r = parseCSV("A,B,C\n1,2,3\n4,5");
    expect(r.rows).toHaveLength(1);
  });
  it("handles header-only", () => expect(parseCSV("A,B").rows).toEqual([]));
  it("handles trailing newlines", () => {
    const r = parseCSV("A,B\n1,2\n\n");
    expect(r.rows).toHaveLength(1);
  });
  it("handles draw results format", () => {
    const r = parseCSV("game,id,date,nums\nlotto,1001,2024-01-01,1 5 12 34 45");
    expect(r.rows[0]).toEqual(["lotto", "1001", "2024-01-01", "1 5 12 34 45"]);
  });
});

describe("draws — seed data contracts", () => {
  const seedSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260625120000_seed_draws_data.sql"),
    "utf8",
  );

  it("contains 5 games", () => {
    const names = ["Lotto", "Mini Lotto", "Eurojackpot", "Multi Multi", "Ekstra Pensja"];
    for (const name of names) expect(seedSql).toContain(name);
  });

  it("has correct Lotto parameters", () => {
    expect(seedSql).toContain("6, 1, 49");
  });

  it("has correct Eurojackpot parameters", () => {
    expect(seedSql).toContain("5, 1, 50");
    expect(seedSql).toContain("2, 1, 12");
  });

  it("has correct Mini Lotto parameters", () => {
    expect(seedSql).toContain("Mini Lotto");
    expect(seedSql).toContain("5, 1, 42");
  });

  it("has correct Multi Multi parameters", () => {
    expect(seedSql).toContain("Multi Multi");
    expect(seedSql).toContain("10, 1, 80");
  });

  it("has correct Ekstra Pensja parameters", () => {
    expect(seedSql).toContain("Ekstra Pensja");
    expect(seedSql).toContain("5, 1, 35");
    expect(seedSql).toContain("1, 1, 4");
  });

  it("has 145+ draw results across all games", () => {
    const insertBlocks = seedSql.match(/insert into public\.draw_results/g);
    expect(insertBlocks).not.toBeNull();
    // 6 insert blocks = Lotto x2 (60), Eurojackpot (30), Mini Lotto (30), Multi Multi (15), Ekstra Pensja (10)
    expect(insertBlocks!.length).toBeGreaterThanOrEqual(5);
    // Each row has a gen_random_uuid() call
    const rows = seedSql.match(/gen_random_uuid\(\)::text/g)?.length ?? 0;
    expect(rows).toBeGreaterThanOrEqual(145);
  });

  it("has schedules for each game", () => {
    expect(seedSql).toContain("draw_game_schedules");
  });

  it("is idempotent (ON CONFLICT DO NOTHING)", () => {
    expect(seedSql).toContain("on conflict");
  });

  it("uses real game names for display", () => {
    const neutralKeys = seedSql.match(/'[a-z_]+'/g) ?? [];
    const hasNeutralKeys = neutralKeys.some((k) => k.includes("lotto") || k.includes("euro") || k.includes("multi"));
    expect(hasNeutralKeys).toBe(true);
  });
});

describe("draws — statistics computation migration", () => {
  const statsSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260625121000_draws_statistics_computation.sql"),
    "utf8",
  );

  it("defines compute_draw_statistics function", () => {
    expect(statsSql).toContain("compute_draw_statistics");
  });

  it("defines compute_all_draw_statistics function", () => {
    expect(statsSql).toContain("compute_all_draw_statistics");
  });

  it("computes frequency_main and frequency_special", () => {
    expect(statsSql).toContain("frequency_main");
    expect(statsSql).toContain("frequency_special");
  });

  it("computes hot and cold numbers", () => {
    expect(statsSql).toContain("hot_numbers");
    expect(statsSql).toContain("cold_numbers");
  });

  it("includes summary_json", () => {
    expect(statsSql).toContain("summary_json");
  });

  it("handles empty results gracefully", () => {
    expect(statsSql).toContain("total_draws = 0");
  });

  it("uses SECURITY DEFINER", () => {
    expect(statsSql).toContain("security definer");
  });
});

describe("draws — OpenAPI core migration", () => {
  const coreSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260626200000_draws_openapi_phase1_core.sql"),
    "utf8",
  );

  it("resolves schedule game ids from draw_games.key instead of hardcoded UUID literals", () => {
    expect(coreSql).toContain("join public.draw_games games on games.key = schedule.game_key");
    expect(coreSql).not.toContain("11111111-1111-1111-1111-111111111006'::uuid, 2, '21:40'::time");
  });

  it("keeps final schedule seeds for kaskada and daily ekstra premia", () => {
    expect(coreSql).toContain("('ekstra_premia', 0, '22:00'::time, null::time, null::integer)");
    expect(coreSql).toContain("('kaskada', 0, '14:00'::time, null::time, null::integer)");
    expect(coreSql).toContain("('kaskada', 0, '21:40'::time, null::time, null::integer)");
  });
});

describe("draws — schedule repair migration", () => {
  const repairSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260626213000_draws_schedule_repairs.sql"),
    "utf8",
  );

  it("adds interval schedule support and repairs Keno/Szybkie 600", () => {
    expect(repairSql).toContain("add column if not exists end_time time");
    expect(repairSql).toContain("add column if not exists interval_minutes integer");
    expect(repairSql).toContain("select 'keno', day_of_week, '06:34'::time, '23:54'::time, 4");
    expect(repairSql).toContain("select 'szybkie_600', day_of_week, '06:36'::time, '23:52'::time, 4");
    expect(repairSql).toContain("where not exists (");
    expect(repairSql).toContain("games.key = 'kaskada' and schedules.draw_time = '22:00'::time");
  });
});

describe("draws — schedule constraints migration", () => {
  const constraintsSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260626220000_draws_schedule_constraints.sql"),
    "utf8",
  );

  it("adds interval consistency constraints", () => {
    expect(constraintsSql).toContain("draw_game_schedules_interval_pair_check");
    expect(constraintsSql).toContain("draw_game_schedules_interval_positive_check");
    expect(constraintsSql).toContain("draw_game_schedules_interval_end_after_start_check");
  });

  it("protects against duplicate schedule slots", () => {
    expect(constraintsSql).toContain("create unique index if not exists idx_draw_game_schedules_unique_slot");
    expect(constraintsSql).toContain("coalesce(interval_minutes, -1)");
  });

  it("deduplicates historical schedule rows before adding the unique index", () => {
    expect(constraintsSql).toContain("row_number() over");
    expect(constraintsSql).toContain("and ranked.rn > 1");
  });
});

describe("draws — schedule index repair migration", () => {
  const repairIndexSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260626223000_draws_schedule_index_repair.sql"),
    "utf8",
  );

  it("re-deduplicates and recreates the unique schedule index for already-applied environments", () => {
    expect(repairIndexSql).toContain("row_number() over");
    expect(repairIndexSql).toContain("create unique index if not exists idx_draw_game_schedules_unique_slot");
  });
});

describe("draws — schema migration", () => {
  const schemaSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260624200000_domain_draws_schema.sql"),
    "utf8",
  );

  const requiredTables = [
    "draw_games",
    "draw_game_schedules",
    "draw_results",
    "draw_result_tiers",
    "draw_stats_snapshots",
    "generated_sets",
    "user_draw_journal",
    "user_draw_favorites",
    "user_draw_transactions",
    "draw_imports",
    "draw_sync_jobs",
    "draw_ai_explanations",
  ];

  for (const table of requiredTables) {
    it(`creates table ${table}`, () => {
      expect(schemaSql).toContain(`create table if not exists public.${table}`);
    });
  }

  it("enables RLS on all main tables", () => {
    const rlsMatches = schemaSql.match(/enable row level security/gi);
    expect(rlsMatches?.length).toBeGreaterThanOrEqual(12);
  });

  it("creates indexes for common queries", () => {
    const indexMatches = schemaSql.match(/create index if not exists/g);
    expect(indexMatches?.length).toBeGreaterThanOrEqual(7);
  });

  it("defines is_admin_or_super_admin helper", () => {
    expect(schemaSql).toContain("is_admin_or_super_admin");
  });
});

describe("draws — utils module", () => {
  it("generateNumbers produces valid 20z80 style (Multi Multi)", () => {
    const r = generateNumbers(20, 1, 80);
    expect(r).toHaveLength(20);
    expect(new Set(r).size).toBe(20);
    expect(r[r.length - 1]).toBeLessThanOrEqual(80);
    expect(r[0]).toBeGreaterThanOrEqual(1);
  });

  it("parseCSV handles spaces in numbers", () => {
    const r = parseCSV("col1,col2,col3\n1 2 3,4 5 6,7 8 9");
    expect(r.rows[0]).toEqual(["1 2 3", "4 5 6", "7 8 9"]);
  });
});

it("chroni komórki eksportu przed rozdzieleniem tytułu i interpretacją formuł", () => {
  expect(csvCell('Tytuł; "Lotto"')).toBe('"Tytuł; ""Lotto"""');
  expect(csvCell("  =1+1")).toBe("'  =1+1");
  expect(csvCell("2026-07-01")).toBe("2026-07-01");
});

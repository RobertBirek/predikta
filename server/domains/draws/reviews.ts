import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../../backups/errors";
import { validResult } from "./validation";
import { getLottoApiGameType } from "./lotto-openapi";
import { evidence } from "./review-evidence";

const action = "draws.correction.review";
const fields = "id,game_id,draw_date,draw_system_id,main_numbers,special_numbers";
type Result = {
  id: string;
  game_id: string;
  draw_date: string;
  draw_system_id: number;
  main_numbers: number[];
  special_numbers: number[];
};
type Review = { reason: string; draw_results: Result & { draw_games: { key: string; name: string } } };
type Decision = {
  id: string;
  entity_id: string;
  created_at: string;
  details: { decision: string; version: string; game: string; number: number; before: number[]; after: number[] };
};
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
function unavailable(): never {
  throw new ApiError(503, "review_failed", "Nie udało się potwierdzić kompletności danych kontroli.");
}
function conflict(): never {
  throw new ApiError(409, "review_changed", "Stan zgłoszenia się zmienił. Odśwież listę i sprawdź dane.");
}
export function compareReview({ reason, draw_results: r }: Review) {
  const { key, name } = r.draw_games;
  const snapshot = evidence[key + ":" + r.draw_system_id];
  const matched =
    reason === "historical" &&
    snapshot &&
    Date.parse(snapshot[0]) === Date.parse(r.draw_date) &&
    !r.special_numbers.length &&
    [...r.main_numbers].sort((a, b) => a - b).join(" ") === snapshot[2];
  const proposal = matched ? snapshot[3].split(" ").map(Number) : [];
  const eligible =
    !!matched && key === "keno" && snapshot[4] && validResult("Keno", proposal, []) && snapshot[2] !== snapshot[3];
  const version = digest([
    r.id,
    key,
    r.draw_system_id,
    r.draw_date,
    r.main_numbers,
    r.special_numbers,
    reason,
    snapshot,
  ]);
  return {
    id: r.id,
    game: name,
    key,
    number: r.draw_system_id,
    date: r.draw_date,
    main: r.main_numbers,
    special: r.special_numbers,
    reason,
    eligible,
    version,
    evidence: matched
      ? {
          apiDate: snapshot[1],
          archive: proposal,
          second: snapshot[4],
          api: (snapshot[5] ?? snapshot[2]).split(" ").map(Number),
        }
      : null,
  };
}
async function pages<T>(
  read: (from: number) => PromiseLike<{ data: unknown[] | null; count: number | null; error: unknown }>,
) {
  const rows: T[] = [];
  let total: number | undefined;
  do {
    const { error, data, count } = await read(rows.length);
    if (error || !data || count == null || (total != null && count !== total) || (!data.length && count > 0))
      unavailable();
    total = count;
    rows.push(...(data as T[]));
  } while (rows.length < total);
  if (rows.length !== total) unavailable();
  return rows;
}
const selection = "result_id,reason,draw_results!inner(" + fields + ",draw_games!inner(name,key))";
export async function reviewQueue(client: SupabaseClient) {
  const [reviews, history, summary] = await Promise.all([
    pages<Review>((from) =>
      client
        .from("draw_result_reviews")
        .select(selection, { count: "exact" })
        .order("result_id")
        .range(from, from + 249),
    ),
    pages<Decision>((from) =>
      client
        .from("audit_logs")
        .select("id,entity_id,created_at,details", { count: "exact" })
        .eq("action", action)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + 249),
    ),
    client
      .from("draw_games")
      .select("key,name,draw_stats_snapshots(total_draws,date_from,date_to,computed_at),draw_results(" + fields + ")")
      .eq("is_active", true)
      .order("name")
      .order("computed_at", { referencedTable: "draw_stats_snapshots", ascending: false })
      .limit(1, { referencedTable: "draw_stats_snapshots" })
      .order("draw_date", { referencedTable: "draw_results", ascending: false })
      .limit(100, { referencedTable: "draw_results" }),
  ]);
  if (summary.error || !summary.data) unavailable();
  const items = reviews.map(compareReview);
  if (
    new Set(items.map((i) => i.id)).size !== items.length ||
    new Set(history.map((h) => h.id)).size !== history.length
  )
    unavailable();
  const games = (
    summary.data as unknown as {
      key: string;
      name: string;
      draw_stats_snapshots: { total_draws: number; date_from: string; date_to: string }[];
      draw_results: Result[];
    }[]
  ).map((g) => {
    const type = getLottoApiGameType(g.key);
    const invalid = type
      ? g.draw_results.filter((r) => !validResult(type, r.main_numbers, r.special_numbers)).map((r) => r.draw_system_id)
      : null;
    return {
      key: g.key,
      name: g.name,
      stats: g.draw_stats_snapshots[0] ?? null,
      checked: g.draw_results.length,
      invalid,
      latest: g.draw_results[0]?.draw_date ?? null,
    };
  });
  return { items, history, games };
}

export async function decideReview(client: SupabaseClient, userId: string, body: Record<string, unknown>) {
  const { id, decision, previous } = body;
  if (
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !["approve", "hold", "reject"].includes(String(decision)) ||
    typeof decision !== "string" ||
    body.confirmed !== true
  )
    throw new ApiError(400, "validation_error", "Nieprawidłowa decyzja lub brak potwierdzenia.");
  const [review, last] = await Promise.all([
    client.from("draw_result_reviews").select(selection).eq("result_id", id).maybeSingle(),
    client
      .from("audit_logs")
      .select("id,details")
      .eq("action", action)
      .eq("entity_id", id)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1)
      .maybeSingle(),
  ]);
  if (review.error || last.error) unavailable();
  if (!review.data || (last.data?.id ?? null) !== previous) conflict();
  const item = compareReview(review.data as unknown as Review);
  if (
    item.version !== body.version ||
    (last.data?.details.version === item.version && last.data.details.decision === decision)
  )
    conflict();
  if (decision === "approve" && !item.eligible)
    throw new ApiError(409, "insufficient_evidence", "Brak dwóch zgodnych archiwów dla korekty.");
  // Ta sama poprzednia decyzja wyznacza jeden klucz. Równoległe żądania konkurują o ten sam PK.
  const hash = digest([action, id, previous]).slice(0, 32);
  const { error } = await client.from("audit_logs").insert({
    id: hash,
    user_id: userId,
    action,
    entity_type: "draw_results",
    entity_id: id,
    details: {
      decision,
      previous,
      version: item.version,
      game: item.game,
      number: item.number,
      before: item.main,
      after: item.evidence?.archive ?? [],
      evidence_date: item.evidence
        ? item.key === "keno" && item.main.length === 19
          ? "2026-12-19"
          : "2026-12-17"
        : null,
    },
  });
  if (error?.code === "23505") conflict();
  if (error) unavailable();
  return { saved: true };
}

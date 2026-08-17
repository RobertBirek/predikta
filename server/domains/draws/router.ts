import type { IncomingMessage, ServerResponse } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@supabase/supabase-js";
import { readLimitedJsonBody } from "../../api/body";
import { applyCorsHeaders } from "../../bootstrap/cors";
import { RuntimeConfigStore } from "../../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../../bootstrap/types";
import { ApiError, toApiError } from "../../backups/errors";
import { parseBearerToken } from "../../backups/utils";
import { assertDrawsPermission } from "./permissions";
import {
  fetchLottoDrawResultsForDate,
  fetchLottoEurojackpotPrizes,
  fetchLottoGenericPrizes,
  fetchLottoGameInfo,
  fetchLottoGameJackpot,
  fetchLottoHighestWins,
  fetchLottoKenoPrizes,
  fetchLottoMultiMultiPrizes,
  fetchLottoSzybkie600Prizes,
  getLottoApiGameType,
  supportsLottoGenericPrizes,
  type LottoApiGameType,
} from "./lotto-openapi";

const ROUTE_PREFIX = "/api/draws";

function normalizePath(req: IncomingMessage): string {
  return new URL(req.url ?? "/", "http://localhost").pathname;
}

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadRuntimeConfig(): Promise<BootstrapRuntimeConfig> {
  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(500, "resource_not_found", "Brak załadowanej konfiguracji runtime.");
  }
  return runtimeConfig;
}

async function resolveAuth(req: IncomingMessage, runtimeConfig: BootstrapRuntimeConfig): Promise<string> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) {
    throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacyjnego.");
  }

  const authClient = createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) {
    throw new ApiError(401, "unauthorized", "Nieprawidłowy token.");
  }

  return data.user.id;
}

type DrawsDbError = { message?: string } | null;
type DrawsDbResponse<T> = { data: T | null; error: DrawsDbError; count?: number | null };
type DrawsDbQuery<T = unknown> = PromiseLike<DrawsDbResponse<T>> & {
  select: (columns?: string, options?: Record<string, unknown>) => DrawsDbQuery<T>;
  insert: (payload: unknown, options?: Record<string, unknown>) => DrawsDbQuery<T>;
  update: (payload: unknown, options?: Record<string, unknown>) => DrawsDbQuery<T>;
  upsert: (payload: unknown, options?: Record<string, unknown>) => DrawsDbQuery<T>;
  eq: (column: string, value: unknown) => DrawsDbQuery<T>;
  gte: (column: string, value: unknown) => DrawsDbQuery<T>;
  lte: (column: string, value: unknown) => DrawsDbQuery<T>;
  order: (column: string, options?: Record<string, unknown>) => DrawsDbQuery<T>;
  limit: (count: number) => DrawsDbQuery<T>;
  range: (from: number, to: number) => DrawsDbQuery<T>;
  single: () => Promise<DrawsDbResponse<T>>;
  maybeSingle: () => Promise<DrawsDbResponse<T>>;
};

function fromDraws<T = unknown>(client: SupabaseClient, table: string): DrawsDbQuery<T> {
  return client.from(table as never) as unknown as DrawsDbQuery<T>;
}

function rpcDraws<T = unknown>(
  client: SupabaseClient,
  fn: string,
  args?: Record<string, unknown>,
): Promise<DrawsDbResponse<T>> {
  return client.rpc(fn as never, args as never) as unknown as Promise<DrawsDbResponse<T>>;
}

type SyncGameRow = { id: string; key: string; name: string };
type DrawGameKeyRow = { id: string; key: string };
type ImportRecordRow = { id: string };
type SyncJobRow = { id: string; job_type?: string | null };
type DrawResultSyncRow = {
  id: string;
  draw_system_id: number;
  draw_date: string;
  main_numbers?: number[] | null;
  special_numbers?: number[] | null;
  source_type?: string | null;
  source_ref?: string | null;
};
type DrawDateRow = { draw_date: string | null };
type DrawScheduleDayRow = { day_of_week: number };

// ---- Handlers ----

async function _handleListDrawGames(
  _req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const { data, error } = await client.from("draw_games").select("*").order("ui_order").order("name");

  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(_req, res, 200, { games: data });
}

async function _handleListDrawResults(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const url = new URL(req.url!, "http://localhost");
  const gameId = url.searchParams.get("game_id");
  const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
  const offset = Number(url.searchParams.get("offset")) || 0;

  let query = client
    .from("draw_results")
    .select("*, draw_result_tiers(*)")
    .order("draw_date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (gameId) {
    query = query.eq("game_id", gameId);
  }

  const { data, error, count } = await query;
  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(req, res, 200, { results: data, total: count });
}

async function _handleGetDrawStatistics(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const url = new URL(req.url!, "http://localhost");
  const gameId = url.searchParams.get("game_id");
  const type = url.searchParams.get("type") || "frequency";

  if (!gameId) {
    throw new ApiError(400, "validation_error", "Brak parametru game_id.");
  }

  const { data, error } = await client
    .from("draw_stats_snapshots")
    .select("*")
    .eq("game_id", gameId)
    .eq("snapshot_type", type)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(req, res, 200, { snapshot: data });
}

async function handleGenerateSet(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const gameId = body.game_id as string;
  const mode = (body.mode as string) || "random";
  const filters = body.filters || {};

  if (!gameId) {
    throw new ApiError(400, "validation_error", "Brak pola game_id.");
  }

  const { data: game, error: gameErr } = await client.from("draw_games").select("*").eq("id", gameId).maybeSingle();

  if (gameErr || !game) {
    throw new ApiError(404, "resource_not_found", "Nie znaleziono gry.");
  }

  const mainNumbers = generateNumbers(game.main_numbers_count, game.main_numbers_min, game.main_numbers_max);

  const specialNumbers =
    game.special_numbers_count > 0
      ? generateNumbers(game.special_numbers_count, game.special_numbers_min!, game.special_numbers_max!)
      : [];

  // Mode-specific filtering could be applied here (hot, cold, balanced etc.)
  // Currently uses cryptographically random selection.

  const { data: set, error: insertErr } = await client
    .from("generated_sets")
    .insert({
      game_id: gameId,
      user_id: userId,
      generation_mode: mode,
      main_numbers: mainNumbers,
      special_numbers: specialNumbers,
      filters_json: filters,
      ai_used: false,
      disclaimer_shown: true,
    })
    .select()
    .single();

  if (insertErr) throw new ApiError(500, "validation_error", insertErr.message);
  writeJson(req, res, 201, { set });
}

async function handleListUserJournal(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
): Promise<void> {
  const url = new URL(req.url!, "http://localhost");
  const gameId = url.searchParams.get("game_id");
  const status = url.searchParams.get("status");
  const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
  const offset = Number(url.searchParams.get("offset")) || 0;

  let query = client
    .from("user_draw_journal")
    .select("*")
    .eq("user_id", userId)
    .order("play_date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (gameId) query = query.eq("game_id", gameId);
  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(req, res, 200, { entries: data });
}

async function handleCreateJournalEntry(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);

  if (!body.game_id || !body.title || !body.main_numbers) {
    throw new ApiError(400, "validation_error", "Brak wymaganych pól: game_id, title, main_numbers.");
  }

  const { data, error } = await client
    .from("user_draw_journal")
    .insert({
      user_id: userId,
      game_id: body.game_id,
      title: body.title,
      main_numbers: body.main_numbers,
      special_numbers: body.special_numbers || [],
      play_date: body.play_date || null,
      cost: body.cost || null,
      win_amount: body.win_amount || null,
      status: body.status || "draft",
      tags: body.tags || [],
      notes: body.notes || null,
    })
    .select()
    .single();

  if (error) throw new ApiError(500, "validation_error", error.message);
  writeJson(req, res, 201, { entry: data });
}

type DrawAiExplanationSourceKind = "result" | "generated_set";

async function callAiRuntime(
  runtimeConfig: BootstrapRuntimeConfig,
  token: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const endpoint = `${serverSupabaseUrl(runtimeConfig).replace(/\/+$/, "")}/functions/v1/ai-runtime`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: runtimeConfig.anon_key,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const raw = await response.text();
  let payload: Record<string, unknown> = {};
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      payload = { error: raw };
    }
  }

  if (!response.ok || payload.success === false) {
    const errorMessage =
      typeof payload.error === "string" ? payload.error : "Nie udało się wygenerować wyjaśnienia AI.";
    const errorCode = typeof payload.error_code === "string" ? payload.error_code : "ai_runtime_failed";
    throw new ApiError(response.status || 500, errorCode, errorMessage);
  }

  return payload;
}

function buildDrawAiPrompt(input: {
  kind: DrawAiExplanationSourceKind;
  game: { name: string; key: string; main_numbers_count: number; special_numbers_count: number };
  source: Record<string, unknown>;
}): { prompt: string; messages: Array<{ role: "system" | "user" | "assistant"; content: string }> } {
  const prompt = JSON.stringify(
    {
      kind: input.kind,
      game: input.game,
      source: input.source,
      requirements: [
        "Pisz po polsku, neutralnie i edukacyjnie.",
        "Nie obiecuj skuteczności ani wygranych.",
        "Zawsze przypomnij, że to analiza pomocnicza, a wynik losowania pozostaje losowy.",
        "Użyj zwięzłych akapitów lub listy punktowanej.",
      ],
    },
    null,
    2,
  );

  return {
    prompt,
    messages: [
      {
        role: "system",
        content:
          "Jesteś neutralnym asystentem edukacyjnym dla modułu analiz losowań. Nie składaj obietnic skuteczności, nie sugeruj przewagi nad losowością i zakończ odpowiedź krótkim disclaimerem.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  };
}

async function handleCreateDrawAiExplanation(
  req: IncomingMessage,
  res: ServerResponse,
  runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
  authToken: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const kind = body.kind as DrawAiExplanationSourceKind | undefined;
  const sourceId = body.source_id as string | undefined;

  if (body.consent_given !== true) {
    throw new ApiError(400, "validation_error", "AI wymaga zgody użytkownika przed wysłaniem kontekstu.");
  }

  if (!kind || !sourceId || !["result", "generated_set"].includes(kind)) {
    throw new ApiError(400, "validation_error", "Brak wymaganych pól: kind, source_id.");
  }

  await assertDrawsPermission(client, userId, "ai.runtime.invoke");

  const sourceQuery =
    kind === "result"
      ? await client
          .from("draw_results")
          .select("id, game_id, draw_system_id, draw_date, main_numbers, special_numbers, draw_result_tiers(*)")
          .eq("id", sourceId)
          .maybeSingle()
      : await client
          .from("generated_sets")
          .select("id, game_id, generation_mode, main_numbers, special_numbers, filters_json, created_at")
          .eq("id", sourceId)
          .eq("user_id", userId)
          .maybeSingle();

  const sourceError = sourceQuery.error;
  const source = sourceQuery.data as Record<string, unknown> | null;

  if (sourceError) {
    throw new ApiError(500, "resource_not_found", sourceError.message);
  }

  if (!source) {
    throw new ApiError(404, "resource_not_found", "Nie znaleziono źródła do wyjaśnienia AI.");
  }

  const gameId = source.game_id as string | undefined;
  if (!gameId) {
    throw new ApiError(500, "resource_not_found", "Brak powiązania ze źródłem gry.");
  }

  const { data: game, error: gameError } = await client
    .from("draw_games")
    .select("id, key, name, main_numbers_count, special_numbers_count")
    .eq("id", gameId)
    .maybeSingle();

  if (gameError || !game) {
    throw new ApiError(404, "resource_not_found", "Nie znaleziono gry dla wyjaśnienia AI.");
  }

  const { prompt, messages } = buildDrawAiPrompt({ kind, game, source });
  const aiResult = await callAiRuntime(runtimeConfig, authToken, {
    action: "invoke",
    category: "chat",
    messages,
    params: { temperature: 0.35 },
    metadata: {
      module: "draws",
      source_kind: kind,
      source_id: sourceId,
      game_id: game.id,
    },
    idempotency_key: `draws-ai:${userId}:${kind}:${sourceId}`,
  });

  const explanation = typeof aiResult.output === "string" ? aiResult.output : "";
  if (!explanation) {
    throw new ApiError(500, "ai_runtime_failed", "AI nie zwróciło treści odpowiedzi.");
  }

  const insertPayload = {
    user_id: userId,
    game_id: game.id,
    draw_result_id: kind === "result" ? source.id : null,
    generated_set_id: kind === "generated_set" ? source.id : null,
    provider: typeof aiResult.provider_id === "string" ? aiResult.provider_id : null,
    model: typeof aiResult.model_id === "string" ? aiResult.model_id : null,
    prompt,
    explanation,
    disclaimer_shown: true,
    consent_given: true,
  };

  const { data: row, error: insertError } = await client
    .from("draw_ai_explanations")
    .insert(insertPayload)
    .select("*")
    .single();

  if (insertError) {
    throw new ApiError(500, "validation_error", insertError.message);
  }

  const { error: auditError } = await client.rpc(
    "log_audit_event_as" as never,
    {
      _actor_id: userId,
      _action: "draws.ai_explanation.created",
      _entity_type: "draw_ai_explanations",
      _entity_id: row.id,
      _details: {
        game_id: game.id,
        source_kind: kind,
        draw_result_id: kind === "result" ? source.id : null,
        generated_set_id: kind === "generated_set" ? source.id : null,
        provider: aiResult.provider_id ?? null,
        model: aiResult.model_id ?? null,
        consent_given: true,
        disclaimer_shown: true,
      },
      _ip_address: req.socket.remoteAddress ?? null,
    } as never,
  );

  if (auditError) {
    throw new ApiError(500, "audit_write_failed", auditError.message);
  }

  writeJson(req, res, 201, {
    explanation: row,
    ai: {
      provider_id: aiResult.provider_id ?? null,
      model_id: aiResult.model_id ?? null,
      usage: aiResult.usage ?? null,
    },
  });
}

async function handleDeleteJournalEntry(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
): Promise<void> {
  const entryId = normalizePath(req).split("/").pop();
  if (!entryId) throw new ApiError(400, "validation_error", "Brak ID wpisu.");

  const { error } = await client.from("user_draw_journal").delete().eq("id", entryId).eq("user_id", userId);

  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(req, res, 200, { deleted: true });
}

async function handleListSyncJobs(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const url = new URL(req.url!, "http://localhost");
  const gameId = url.searchParams.get("game_id");

  let query = client.from("draw_sync_jobs").select("*").order("created_at", { ascending: false }).limit(50);

  if (gameId) query = query.eq("game_id", gameId);

  const { data, error } = await query;
  if (error) throw new ApiError(500, "resource_not_found", error.message);
  writeJson(req, res, 200, { jobs: data });
}

async function handleImportDraws(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const gameId = body.game_id as string;
  const fileName = (body.file_name as string) || "import.csv";
  const rows = body.rows as string[][];
  const mapping = body.mapping as {
    draw_system_id: number;
    draw_date: number;
    main_numbers: number;
    special_numbers?: number;
    source_type?: number;
  };

  if (
    !gameId ||
    !rows?.length ||
    mapping?.draw_system_id === undefined ||
    mapping?.draw_date === undefined ||
    mapping?.main_numbers === undefined
  ) {
    throw new ApiError(
      400,
      "validation_error",
      "Brak wymaganych pól: game_id, rows, mapping (draw_system_id, draw_date, main_numbers).",
    );
  }

  // Validate game exists
  const { data: game, error: gameErr } = await fromDraws<DrawGameKeyRow>(client, "draw_games")
    .select("id,key")
    .eq("id", gameId)
    .maybeSingle();
  if (gameErr || !game) throw new ApiError(404, "resource_not_found", "Gra nie istnieje.");

  const sourceType =
    mapping.source_type !== undefined && rows[0]?.[mapping.source_type]
      ? undefined // will be read per row
      : "csv_import";

  // Create import record
  const { data: importRecord, error: importErr } = await fromDraws<ImportRecordRow>(client, "draw_imports")
    .insert({
      user_id: userId,
      game_id: gameId,
      import_type: "csv_results",
      file_name: fileName,
      status: "processing",
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (importErr) throw new ApiError(500, "validation_error", importErr.message ?? "Nie udało się utworzyć importu.");
  if (!importRecord) throw new ApiError(500, "validation_error", "Nie udało się utworzyć importu.");

  const importId = importRecord.id;
  let created = 0;
  let skipped = 0;
  let errors = 0;
  const errorDetails: string[] = [];

  const parseNumbers = (val: string): number[] => {
    if (!val?.trim()) return [];
    const cleaned = val.trim().replace(/[|/\\-]/g, " ");
    return cleaned
      .split(/[\s,;]+/)
      .map(Number)
      .filter((n) => !isNaN(n));
  };

  const parseDate = (val: string): string | null => {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      const sysId = Number(row[mapping.draw_system_id]);
      const dateStr = row[mapping.draw_date];
      const mainStr = row[mapping.main_numbers];
      const specialStr = mapping.special_numbers !== undefined ? row[mapping.special_numbers] : "";

      if (isNaN(sysId) || !dateStr || !mainStr) {
        skipped++;
        errorDetails.push(`Wiersz ${i + 1}: brak wymaganych danych`);
        continue;
      }

      const drawDate = parseDate(dateStr);
      if (!drawDate) {
        skipped++;
        errorDetails.push(`Wiersz ${i + 1}: nieprawidłowa data "${dateStr}"`);
        continue;
      }

      const mainNumbers = parseNumbers(mainStr);
      if (mainNumbers.length === 0) {
        skipped++;
        errorDetails.push(`Wiersz ${i + 1}: nie można sparsować liczb głównych "${mainStr}"`);
        continue;
      }

      const specialNumbers = parseNumbers(specialStr);
      const rowSourceType =
        mapping.source_type !== undefined && row[mapping.source_type] ? row[mapping.source_type] : sourceType;

      const dedupeKey = `${game.key}-${sysId}`;

      const { error: insertErr } = await fromDraws(client, "draw_results").upsert(
        {
          game_id: gameId,
          draw_system_id: sysId,
          draw_date: drawDate,
          main_numbers: mainNumbers,
          special_numbers: specialNumbers,
          source_type: rowSourceType,
          dedupe_key: dedupeKey,
          raw_payload: { imported_by: userId, file: fileName },
          synced_at: new Date().toISOString(),
        },
        { onConflict: "game_id,draw_system_id" },
      );

      if (insertErr) {
        skipped++;
        errorDetails.push(`Wiersz ${i + 1}: błąd zapisu — ${insertErr.message}`);
      } else {
        created++;
      }
    } catch (error: unknown) {
      errors++;
      errorDetails.push(`Wiersz ${i + 1}: ${error instanceof Error ? error.message : "nieznany błąd"}`);
    }
  }

  // Update import record
  await fromDraws(client, "draw_imports")
    .update({
      status: "completed",
      processed_count: created,
      error_count: errors + skipped,
      summary_json: {
        created,
        skipped,
        errors,
        total: rows.length,
        error_details: errorDetails.slice(0, 50),
      },
      finished_at: new Date().toISOString(),
    })
    .eq("id", importId);

  // Auto-compute statistics
  await rpcDraws(client, "compute_draw_statistics", { p_game_id: gameId, p_snapshot_type: "frequency" });

  writeJson(req, res, 200, {
    import_id: importId,
    created,
    skipped,
    errors,
    total: rows.length,
  });
}

// ---- Sync handler ----

const DEFAULT_DRAW_SYNC_LOOKBACK_DAYS = 30;
const DEFAULT_DRAW_SYNC_MAX_RANGE_DAYS = 31;

function parseOptionalDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toUtcNoon(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0));
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function getDrawSyncMaxRangeDays(): number {
  const configured = Number(process.env.DRAW_SYNC_MAX_RANGE_DAYS);
  if (Number.isInteger(configured) && configured > 0) {
    return configured;
  }
  return DEFAULT_DRAW_SYNC_MAX_RANGE_DAYS;
}

function getInclusiveUtcDaySpan(start: Date, end: Date): number {
  const startMs = toUtcNoon(start).getTime();
  const endMs = toUtcNoon(end).getTime();
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

function assertValidSyncDateRange(params: {
  body: Record<string, unknown>;
  dateFrom: Date | null;
  dateTo: Date | null;
}): void {
  if (params.body.date_from && !params.dateFrom) {
    throw new ApiError(400, "validation_error", "Nieprawidłowa data date_from.");
  }

  if (params.body.date_to && !params.dateTo) {
    throw new ApiError(400, "validation_error", "Nieprawidłowa data date_to.");
  }

  if (params.dateFrom && params.dateTo) {
    assertSyncWindowWithinLimit(params.dateFrom, params.dateTo);
  }
}

function assertSyncWindowWithinLimit(start: Date, end: Date): void {
  if (start > end) {
    throw new ApiError(400, "validation_error", "date_from nie może być późniejsze niż date_to.");
  }

  const maxDays = getDrawSyncMaxRangeDays();
  const rangeDays = getInclusiveUtcDaySpan(start, end);
  if (rangeDays > maxDays) {
    throw new ApiError(
      400,
      "validation_error",
      `Zakres synchronizacji jest zbyt szeroki (${rangeDays} dni). Maksimum: ${maxDays} dni.`,
    );
  }
}

function isSameNumberArray(left: number[] = [], right: number[] = []): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function normalizeNumberArray(values: unknown): number[] {
  if (!Array.isArray(values)) return [];

  return [...new Set(values.map((value) => Number(value)).filter((value) => Number.isFinite(value)))].sort(
    (a, b) => a - b,
  );
}

function deriveApiDateWindow(
  latestDrawDate: string | null,
  dateFrom: Date | null,
  dateTo: Date | null,
): {
  start: Date;
  end: Date;
} {
  const today = toUtcNoon(new Date());
  const end = dateTo ? toUtcNoon(dateTo) : today;

  if (dateFrom) {
    return { start: toUtcNoon(dateFrom), end };
  }

  if (latestDrawDate) {
    const latest = new Date(latestDrawDate);
    if (!Number.isNaN(latest.getTime()) && latest <= end) {
      return { start: toUtcNoon(latest), end };
    }
  }

  return { start: toUtcNoon(addUtcDays(today, -DEFAULT_DRAW_SYNC_LOOKBACK_DAYS)), end };
}

function getLottoApiConfig(): { baseUrl: string; apiKey: string } {
  const apiKey = process.env.LOTTO_API_KEY?.trim() || process.env.LOTTO_OPENAPI_KEY?.trim() || "";
  if (!apiKey) {
    throw new ApiError(500, "missing_configuration", "Brak LOTTO_API_KEY w środowisku admincore-api.");
  }

  const baseUrl = process.env.LOTTO_API_BASE_URL?.trim() || "https://developers.lotto.pl";
  return { baseUrl, apiKey };
}

type SyncGameResult = {
  job_id: string | null;
  status: "completed" | "failed";
  created: number;
  updated: number;
  skipped: number;
  error: string | null;
};

type PrizeTierRow = {
  tierCode: string;
  tierLabel: string;
  winnersCount: number | null;
  prizeAmount: number | null;
};

function normalizeNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function createTierLabel(tierCode: string): string {
  return /^\d+$/.test(tierCode) ? `Stopień ${tierCode}` : tierCode;
}

function extractPrizeTierRows(value: unknown, fallbackTierCode?: string): PrizeTierRow[] {
  if (!value || typeof value !== "object") {
    // Format map równoległych (MultiMulti/Keno): { "1": liczba_wygranych, ... }
    // — wartość liczbowa z kluczem stopnia to liczba wygranych (bez kwoty).
    if (typeof value === "number" && fallbackTierCode) {
      return [
        {
          tierCode: fallbackTierCode,
          tierLabel: createTierLabel(fallbackTierCode),
          winnersCount: value,
          prizeAmount: null,
        },
      ];
    }
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => extractPrizeTierRows(entry, fallbackTierCode));
  }

  const record = value as Record<string, unknown>;
  const prizeAmount = normalizeNullableNumber(record.prizeValue ?? record.amountFixed ?? record.amount ?? record.value);
  const winnersCount = normalizeNullableNumber(record.prize ?? record.winnersCount ?? record.winners ?? record.count);

  if ((prizeAmount !== null || winnersCount !== null) && fallbackTierCode) {
    return [
      {
        tierCode: fallbackTierCode,
        tierLabel: createTierLabel(fallbackTierCode),
        winnersCount,
        prizeAmount,
      },
    ];
  }

  return Object.entries(record).flatMap(([key, nestedValue]) => extractPrizeTierRows(nestedValue, key));
}

/**
 * MultiMulti i Keno zwracają `prizes` jako mapę stopień → liczba wygranych
 * (liczby, nie obiekty), a `prizesValues` (jeśli obecne) jako mapę stopień → kwota.
 */
function extractParallelPrizeTierRows(payload: unknown): PrizeTierRow[] {
  const entries = Array.isArray(payload) ? payload : [];
  const rows: PrizeTierRow[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (!record.prizes || typeof record.prizes !== "object") continue;

    const prizes = record.prizes as Record<string, unknown>;
    const values =
      record.prizesValues && typeof record.prizesValues === "object"
        ? (record.prizesValues as Record<string, unknown>)
        : null;

    for (const [tierCode, winners] of Object.entries(prizes)) {
      rows.push({
        tierCode,
        tierLabel: createTierLabel(tierCode),
        winnersCount: normalizeNullableNumber(winners),
        prizeAmount: values ? normalizeNullableNumber(values[tierCode]) : null,
      });
    }
  }

  return rows;
}

async function fetchPrizeRowsForGameType(params: {
  gameType: LottoApiGameType;
  drawSystemId: number;
  baseUrl: string;
  apiKey: string;
}): Promise<PrizeTierRow[]> {
  if (supportsLottoGenericPrizes(params.gameType)) {
    const prizes = await fetchLottoGenericPrizes({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      drawType: params.gameType as Exclude<LottoApiGameType, "EuroJackpot" | "MultiMulti" | "Keno" | "Szybkie600">,
      drawSystemId: params.drawSystemId,
    });

    return (prizes ?? []).flatMap((row) =>
      Object.entries(row.prizes ?? {}).flatMap(([tierCode, prizeValue]) => extractPrizeTierRows(prizeValue, tierCode)),
    );
  }

  if (params.gameType === "EuroJackpot") {
    const payload = await fetchLottoEurojackpotPrizes({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      drawSystemId: params.drawSystemId,
    });
    return extractPrizeTierRows(payload?.prizes ?? payload);
  }

  if (params.gameType === "MultiMulti") {
    const payload = await fetchLottoMultiMultiPrizes({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      drawSystemId: params.drawSystemId,
    });
    return extractParallelPrizeTierRows(payload);
  }

  if (params.gameType === "Keno") {
    const payload = await fetchLottoKenoPrizes({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      drawSystemId: params.drawSystemId,
    });
    return extractParallelPrizeTierRows(payload);
  }

  if (params.gameType === "Szybkie600") {
    const payload = await fetchLottoSzybkie600Prizes({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      drawSystemId: params.drawSystemId,
    });
    return extractPrizeTierRows(payload?.map((entry) => entry.prizes ?? entry));
  }

  return [];
}

async function syncPrizeRowsForResult(params: {
  client: SupabaseClient;
  gameType: LottoApiGameType;
  drawResultId: string;
  drawSystemId: number;
  baseUrl: string;
  apiKey: string;
}): Promise<number> {
  const tiers = await fetchPrizeRowsForGameType(params);

  for (const tier of tiers) {
    const { error } = await fromDraws(params.client, "draw_result_tiers").upsert(
      {
        draw_result_id: params.drawResultId,
        tier_code: tier.tierCode,
        tier_label: tier.tierLabel,
        winners_count: tier.winnersCount,
        prize_amount: tier.prizeAmount,
        currency: "PLN",
      },
      { onConflict: "draw_result_id,tier_code" },
    );

    if (error) {
      throw new ApiError(500, "validation_error", error.message ?? "Nie udało się zapisać stopni wygranych.");
    }
  }

  return tiers.length;
}

async function loadSyncGames(
  client: SupabaseClient,
  gameId?: string,
): Promise<Array<{ id: string; key: string; name: string }>> {
  if (gameId) {
    const { data: game, error } = await fromDraws<SyncGameRow>(client, "draw_games")
      .select("id,key,name")
      .eq("id", gameId)
      .maybeSingle();

    if (error) {
      throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać gry.");
    }

    if (!game) {
      throw new ApiError(404, "resource_not_found", "Gra nie istnieje.");
    }

    return [game];
  }

  const { data: games, error } = await fromDraws<SyncGameRow[]>(client, "draw_games")
    .select("id,key,name")
    .eq("is_active", true)
    .order("ui_order")
    .order("name");

  if (error) {
    throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać listy gier.");
  }

  return games ?? [];
}

async function _createAuxSyncJob(params: {
  client: SupabaseClient;
  gameId: string;
  jobType: string;
  dateFrom?: Date | null;
  dateTo?: Date | null;
  recordsCreated?: number;
  recordsUpdated?: number;
  recordsSkipped?: number;
  errorMessage?: string | null;
  logsJson?: unknown[];
}) {
  await fromDraws(params.client, "draw_sync_jobs").insert({
    game_id: params.gameId,
    job_type: params.jobType,
    trigger_type: "manual",
    status: params.errorMessage ? "failed" : "completed",
    date_from: params.dateFrom?.toISOString() ?? null,
    date_to: params.dateTo?.toISOString() ?? null,
    attempts_count: 1,
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
    error_message: params.errorMessage ?? null,
    logs_json: params.logsJson ?? [],
    records_created: params.recordsCreated ?? 0,
    records_updated: params.recordsUpdated ?? 0,
    records_skipped: params.recordsSkipped ?? 0,
  });
}

async function createAggregateSyncJob(params: {
  client: SupabaseClient;
  jobType: string;
  dateFrom?: Date | null;
  dateTo?: Date | null;
}) {
  const { data, error } = await fromDraws<SyncJobRow>(params.client, "draw_sync_jobs")
    .insert({
      game_id: null,
      job_type: params.jobType,
      trigger_type: "manual",
      status: "running",
      date_from: params.dateFrom?.toISOString() ?? null,
      date_to: params.dateTo?.toISOString() ?? null,
      attempts_count: 1,
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new ApiError(500, "validation_error", error?.message ?? "Nie udało się utworzyć joba sync.");
  }

  return data.id;
}

async function finishAggregateSyncJob(params: {
  client: SupabaseClient;
  jobId: string;
  status: "completed" | "failed";
  recordsCreated?: number;
  recordsUpdated?: number;
  recordsSkipped?: number;
  errorMessage?: string | null;
  logsJson?: unknown[];
}) {
  await fromDraws(params.client, "draw_sync_jobs")
    .update({
      status: params.status,
      records_created: params.recordsCreated ?? 0,
      records_updated: params.recordsUpdated ?? 0,
      records_skipped: params.recordsSkipped ?? 0,
      error_message: params.errorMessage ?? null,
      logs_json: params.logsJson ?? [],
      finished_at: new Date().toISOString(),
    })
    .eq("id", params.jobId);
}

async function handleSyncPrizes(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const requestedDateFrom = parseOptionalDate(body.date_from);
  const requestedDateTo = parseOptionalDate(body.date_to);

  assertValidSyncDateRange({ body, dateFrom: requestedDateFrom, dateTo: requestedDateTo });

  const effectiveDateTo = toUtcNoon(requestedDateTo ?? new Date());
  const effectiveDateFrom = toUtcNoon(
    requestedDateFrom ?? addUtcDays(effectiveDateTo, -DEFAULT_DRAW_SYNC_LOOKBACK_DAYS),
  );
  assertSyncWindowWithinLimit(effectiveDateFrom, effectiveDateTo);

  const games = await loadSyncGames(client, typeof body.game_id === "string" ? body.game_id : undefined);
  const { baseUrl, apiKey } = getLottoApiConfig();
  const jobId = await createAggregateSyncJob({
    client,
    jobType: "prizes_sync",
    dateFrom: effectiveDateFrom,
    dateTo: effectiveDateTo,
  });

  const totals = {
    games_processed: 0,
    results_processed: 0,
    tier_rows_upserted: 0,
    results_skipped: 0,
    failed: 0,
  };

  try {
    for (const game of games) {
      const gameType = getLottoApiGameType(game.key);
      if (!gameType) {
        totals.failed += 1;
        continue;
      }

      const { data: results, error } = await fromDraws<DrawResultSyncRow[]>(client, "draw_results")
        .select("id,draw_system_id,draw_date")
        .eq("game_id", game.id)
        .gte("draw_date", effectiveDateFrom.toISOString())
        .lte("draw_date", effectiveDateTo.toISOString())
        .order("draw_date", { ascending: false });

      if (error) {
        throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać wyników losowań.");
      }

      totals.games_processed += 1;

      for (const result of results ?? []) {
        if (typeof result.draw_system_id !== "number") {
          totals.results_skipped += 1;
          continue;
        }

        totals.results_processed += 1;
        totals.tier_rows_upserted += await syncPrizeRowsForResult({
          client,
          gameType,
          drawResultId: result.id,
          drawSystemId: result.draw_system_id,
          baseUrl,
          apiKey,
        });
      }
    }

    await finishAggregateSyncJob({
      client,
      jobId,
      status: totals.failed > 0 ? "failed" : "completed",
      recordsUpdated: totals.tier_rows_upserted,
      recordsSkipped: totals.results_skipped,
      errorMessage: totals.failed > 0 ? `${totals.failed} gier nie przetworzono.` : null,
      logsJson: games.map((game) => ({ game_key: game.key, kind: "prizes" })),
    });
  } catch (error) {
    await finishAggregateSyncJob({
      client,
      jobId,
      status: "failed",
      recordsUpdated: totals.tier_rows_upserted,
      recordsSkipped: totals.results_skipped,
      errorMessage: error instanceof Error ? error.message : "Nieznany błąd sync-prizes.",
      logsJson: games.map((game) => ({ game_key: game.key, kind: "prizes" })),
    });
    throw error;
  }

  writeJson(req, res, 200, {
    status: totals.failed > 0 ? "completed_with_errors" : "completed",
    totals,
  });
}

const LOTTO_JACKPOT_GAME_TYPES = new Set<LottoApiGameType>([
  "Lotto",
  "EuroJackpot",
  "MultiMulti",
  "MiniLotto",
  "Kaskada",
  "Keno",
  "EkstraPensja",
  "EkstraPremia",
  "Szybkie600",
  "ZakladySpecjalne",
]);

async function handleSyncJackpots(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const requestedDateFrom = parseOptionalDate(body.date_from);
  const requestedDateTo = parseOptionalDate(body.date_to);
  assertValidSyncDateRange({ body, dateFrom: requestedDateFrom, dateTo: requestedDateTo });
  const games = await loadSyncGames(client, typeof body.game_id === "string" ? body.game_id : undefined);
  const { baseUrl, apiKey } = getLottoApiConfig();
  const jobId = await createAggregateSyncJob({
    client,
    jobType: "jackpots_sync",
    dateFrom: requestedDateFrom,
    dateTo: requestedDateTo,
  });

  const totals = {
    games_processed: 0,
    game_infos_upserted: 0,
    jackpot_snapshots_upserted: 0,
    failed: 0,
  };

  try {
    for (const game of games) {
      const gameType = getLottoApiGameType(game.key);
      if (!gameType) {
        totals.failed += 1;
        continue;
      }

      const supportsJackpot = LOTTO_JACKPOT_GAME_TYPES.has(gameType);

      let info = null;
      let jackpot = null;
      const nowIso = new Date().toISOString();

      try {
        info = await fetchLottoGameInfo({ baseUrl, apiKey, gameType });
      } catch {
        // continue with info=null
      }

      if (supportsJackpot) {
        try {
          jackpot = await fetchLottoGameJackpot({ baseUrl, apiKey, gameType });
        } catch {
          // continue with jackpot=null
        }
      }

      const snapshotAt = jackpot?.closestDraw ?? jackpot?.nextDrawDate ?? null;

      const { error: gameInfoError } = await fromDraws(client, "draw_game_infos").upsert({
        game_id: game.id,
        external_game_type: gameType,
        coupon_price_text: info?.couponPrice ?? null,
        draws_label: info?.draws ?? null,
        next_draw_at: info?.nextDrawDate ?? jackpot?.nextDrawDate ?? jackpot?.closestDraw ?? null,
        closest_prize_value: info?.closestPrizeValue ?? null,
        closest_prize_pool_type: info?.closestPrizePoolType ?? null,
        play_site_path: info?.playSitePath ?? null,
        raw_payload: { info, jackpot },
        synced_at: nowIso,
      });

      if (gameInfoError) {
        throw new ApiError(
          500,
          "validation_error",
          gameInfoError.message ?? "Nie udało się zapisać informacji o grze.",
        );
      }

      if (snapshotAt || jackpot?.jackpotValue != null || jackpot?.jackpotPlusValue != null) {
        const { error: jackpotError } = await fromDraws(client, "draw_jackpot_snapshots").upsert(
          {
            game_id: game.id,
            snapshot_at: snapshotAt ?? nowIso,
            next_draw_at: jackpot?.nextDrawDate ?? jackpot?.closestDraw ?? info?.nextDrawDate ?? null,
            jackpot_value: jackpot?.jackpotValue ?? null,
            jackpot_plus_value: jackpot?.jackpotPlusValue ?? null,
            source_ref: `lotto.pl:${gameType}`,
            raw_payload: { info, jackpot },
          },
          { onConflict: "game_id,snapshot_at" },
        );

        if (jackpotError) {
          throw new ApiError(
            500,
            "validation_error",
            jackpotError.message ?? "Nie udało się zapisać snapshotu jackpotu.",
          );
        }

        totals.jackpot_snapshots_upserted += 1;
      }

      totals.games_processed += 1;
      totals.game_infos_upserted += 1;
    }

    await finishAggregateSyncJob({
      client,
      jobId,
      status: totals.failed > 0 ? "failed" : "completed",
      recordsCreated: totals.jackpot_snapshots_upserted,
      recordsUpdated: totals.game_infos_upserted,
      errorMessage: totals.failed > 0 ? `${totals.failed} gier nie przetworzono.` : null,
      logsJson: games.map((game) => ({ game_key: game.key, kind: "jackpots" })),
    });
  } catch (error) {
    await finishAggregateSyncJob({
      client,
      jobId,
      status: "failed",
      recordsCreated: totals.jackpot_snapshots_upserted,
      recordsUpdated: totals.game_infos_upserted,
      errorMessage: error instanceof Error ? error.message : "Nieznany błąd sync-jackpots.",
      logsJson: games.map((game) => ({ game_key: game.key, kind: "jackpots" })),
    });
    throw error;
  }

  writeJson(req, res, 200, {
    status: totals.failed > 0 ? "completed_with_errors" : "completed",
    totals,
  });
}

async function handleSyncHighestWins(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const requestedDateFrom = parseOptionalDate(body.date_from);
  const requestedDateTo = parseOptionalDate(body.date_to);
  assertValidSyncDateRange({ body, dateFrom: requestedDateFrom, dateTo: requestedDateTo });
  const games = await loadSyncGames(client, typeof body.game_id === "string" ? body.game_id : undefined);
  const gameTypeEntries = games
    .map((game) => ({ game, gameType: getLottoApiGameType(game.key) }))
    .filter((entry): entry is { game: { id: string; key: string; name: string }; gameType: LottoApiGameType } =>
      Boolean(entry.gameType),
    );
  const { baseUrl, apiKey } = getLottoApiConfig();
  const jobId = await createAggregateSyncJob({
    client,
    jobType: "highest_wins_sync",
    dateFrom: requestedDateFrom,
    dateTo: requestedDateTo,
  });

  const totals = {
    games_processed: gameTypeEntries.length,
    highest_wins_upserted: 0,
    failed: 0,
  };

  if (!gameTypeEntries.length) {
    await finishAggregateSyncJob({
      client,
      jobId,
      status: "completed",
      recordsUpdated: 0,
      logsJson: [],
    });
    writeJson(req, res, 200, { status: "completed", totals });
    return;
  }

  try {
    const highestWins = await fetchLottoHighestWins({
      baseUrl,
      apiKey,
      games: gameTypeEntries.map((entry) => entry.gameType),
    });
    const gameIdByType = new Map(gameTypeEntries.map((entry) => [entry.gameType, entry.game.id]));

    for (const item of highestWins?.items ?? []) {
      const externalGameType = typeof item.gameType === "string" ? item.gameType : null;
      if (!externalGameType) {
        totals.failed += 1;
        continue;
      }

      const rank = typeof item.rank === "string" ? item.rank : null;
      const winDateUtc = typeof item.winDateUtc === "string" ? item.winDateUtc : null;
      const amountFixed = typeof item.amountFixed === "number" ? item.amountFixed : null;
      const sourceRef = [
        "lotto.pl",
        externalGameType,
        winDateUtc ?? "unknown",
        amountFixed ?? "unknown",
        rank ?? "na",
        typeof item.place === "string" ? item.place : "no-place",
        typeof item.address === "string" ? item.address : "no-address",
      ].join(":");

      const { error } = await fromDraws(client, "draw_highest_wins").upsert(
        {
          game_id: gameIdByType.get(externalGameType as LottoApiGameType) ?? null,
          external_game_type: externalGameType,
          win_date_utc: winDateUtc,
          amount_fixed: amountFixed,
          bonus: typeof item.bonus === "number" ? item.bonus : null,
          place: typeof item.place === "string" ? item.place : null,
          address: typeof item.address === "string" ? item.address : null,
          rank,
          source_ref: sourceRef,
          raw_payload: item,
        },
        { onConflict: "source_ref" },
      );

      if (error) {
        throw new ApiError(500, "validation_error", error.message ?? "Nie udało się zapisać największej wygranej.");
      }

      totals.highest_wins_upserted += 1;
    }

    await finishAggregateSyncJob({
      client,
      jobId,
      status: totals.failed > 0 ? "failed" : "completed",
      recordsUpdated: totals.highest_wins_upserted,
      errorMessage: totals.failed > 0 ? `${totals.failed} rekordów highest wins pominięto.` : null,
      logsJson: gameTypeEntries.map((entry) => ({
        game_key: entry.game.key,
        game_type: entry.gameType,
        kind: "highest_wins",
      })),
    });
  } catch (error) {
    await finishAggregateSyncJob({
      client,
      jobId,
      status: "failed",
      recordsUpdated: totals.highest_wins_upserted,
      errorMessage: error instanceof Error ? error.message : "Nieznany błąd sync-highest-wins.",
      logsJson: gameTypeEntries.map((entry) => ({
        game_key: entry.game.key,
        game_type: entry.gameType,
        kind: "highest_wins",
      })),
    });
    throw error;
  }

  writeJson(req, res, 200, {
    status: totals.failed > 0 ? "completed_with_errors" : "completed",
    totals,
  });
}

async function syncDrawGame(params: {
  client: SupabaseClient;
  gameId: string;
  dateFrom?: Date | null;
  dateTo?: Date | null;
}): Promise<SyncGameResult> {
  const { client, gameId } = params;
  const requestedDateFrom = params.dateFrom ?? null;
  const requestedDateTo = params.dateTo ?? null;

  const { data: game } = await fromDraws<SyncGameRow>(client, "draw_games")
    .select("id,name,key")
    .eq("id", gameId)
    .maybeSingle();
  if (!game) throw new ApiError(404, "resource_not_found", "Gra nie istnieje.");

  const gameType = getLottoApiGameType(game.key);
  if (!gameType) {
    throw new ApiError(400, "validation_error", "Ta gra nie ma jeszcze mapowania do LOTTO OpenAPI.");
  }

  const { baseUrl, apiKey } = getLottoApiConfig();

  const { data: latestDraw } = await fromDraws<{ draw_date: string | null }>(client, "draw_results")
    .select("draw_date")
    .eq("game_id", gameId)
    .order("draw_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  const latestDrawDate = typeof latestDraw?.draw_date === "string" ? latestDraw.draw_date : null;
  const { start, end } = deriveApiDateWindow(latestDrawDate, requestedDateFrom, requestedDateTo);
  assertSyncWindowWithinLimit(start, end);

  const { data: job, error: jobErr } = await fromDraws<SyncJobRow>(client, "draw_sync_jobs")
    .insert({
      game_id: gameId,
      job_type: "results_sync",
      trigger_type: "manual",
      status: "running",
      date_from: start.toISOString(),
      date_to: end.toISOString(),
      attempts_count: 1,
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jobErr) throw new ApiError(500, "validation_error", jobErr.message ?? "Nie udało się utworzyć joba sync.");
  if (!job) throw new ApiError(500, "validation_error", "Nie udało się utworzyć joba sync.");

  const jobId = job.id;
  const nowIso = new Date().toISOString();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let errorMessage: string | null = null;
  const syncErrors: string[] = [];
  const prizeType = gameType as Exclude<typeof gameType, "EuroJackpot" | "MultiMulti" | "Keno" | "Szybkie600">;

  try {
    for (let cursor = start; cursor <= end; cursor = addUtcDays(cursor, 1)) {
      const dayIso = toUtcNoon(cursor).toISOString();
      const fetched = await fetchLottoDrawResultsForDate({
        baseUrl,
        apiKey,
        gameType,
        drawDateIso: dayIso,
      });

      if (!fetched.length) {
        continue;
      }

      for (const group of fetched) {
        const resultItems = group.results?.length ? group.results : [];

        for (const result of resultItems) {
          if (result.gameType && result.gameType !== gameType) {
            continue;
          }
          const drawSystemId = result.drawSystemId ?? group.drawSystemId;
          const drawDate = result.drawDate ?? group.drawDate ?? dayIso;
          const mainNumbers = normalizeNumberArray(result.resultsJson);
          const specialNumbers = normalizeNumberArray(result.specialResults);

          if (typeof drawSystemId !== "number" || !mainNumbers.length) {
            skipped++;
            syncErrors.push("Pominięto rekord bez drawSystemId lub liczb.");
            continue;
          }

          const { data: existing } = await fromDraws<DrawResultSyncRow>(client, "draw_results")
            .select("id, main_numbers, special_numbers, draw_date, source_type, source_ref")
            .eq("game_id", gameId)
            .eq("draw_system_id", drawSystemId)
            .maybeSingle();

          const payload = {
            game_id: gameId,
            draw_system_id: drawSystemId,
            draw_date: drawDate,
            main_numbers: mainNumbers,
            special_numbers: specialNumbers,
            source_type: "api_sync",
            source_ref: `lotto.pl:${gameType}`,
            dedupe_key: `${gameType}-${drawSystemId}`,
            raw_payload: {
              provider: "lotto.pl",
              source: "draw-results/by-date-per-game",
              game_type: gameType,
              group,
              result,
            },
            synced_at: nowIso,
          };

          const { data: saved, error: saveErr } = await fromDraws<{ id: string }>(client, "draw_results")
            .upsert(payload, { onConflict: "game_id,draw_system_id" })
            .select("id")
            .single();

          if (saveErr || !saved) {
            skipped++;
            syncErrors.push(
              `Nie udało się zapisać draw_system_id=${drawSystemId}: ${saveErr?.message ?? "brak danych"}`,
            );
            continue;
          }

          if (existing) {
            const sameDate = existing.draw_date === drawDate;
            const sameMain = isSameNumberArray(existing.main_numbers ?? [], mainNumbers);
            const sameSpecial = isSameNumberArray(existing.special_numbers ?? [], specialNumbers);
            const sameSource = existing.source_type === "api_sync" && existing.source_ref === `lotto.pl:${gameType}`;
            if (sameDate && sameMain && sameSpecial && sameSource) {
              skipped++;
            } else {
              updated++;
            }
          } else {
            created++;
          }

          if (supportsLottoGenericPrizes(gameType)) {
            try {
              await syncPrizeRowsForResult({
                client,
                gameType: prizeType,
                drawResultId: saved.id,
                drawSystemId,
                baseUrl,
                apiKey,
              });
            } catch (prizeError) {
              syncErrors.push(
                `Prizes dla draw_system_id=${drawSystemId}: ${prizeError instanceof Error ? prizeError.message : "nieznany błąd"}`,
              );
            }
          }
        }
      }
    }

    await fromDraws(client, "draw_sync_jobs")
      .update({
        status: "completed",
        records_created: created,
        records_updated: updated,
        records_skipped: skipped,
        logs_json: [
          {
            source: "lotto.pl",
            base_url: baseUrl,
            game_type: gameType,
            created,
            updated,
            skipped,
            date_from: start.toISOString(),
            date_to: end.toISOString(),
            errors: syncErrors.slice(0, 50),
          },
        ],
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    await rpcDraws(client, "compute_draw_statistics", { p_game_id: gameId, p_snapshot_type: "frequency" });
  } catch (err: unknown) {
    errorMessage = err instanceof Error ? err.message : "Nieznany błąd sync";
    await fromDraws(client, "draw_sync_jobs")
      .update({
        status: "failed",
        error_message: errorMessage,
        records_created: created,
        records_updated: updated,
        records_skipped: skipped,
        logs_json: [
          {
            source: "lotto.pl",
            base_url: baseUrl,
            game_type: gameType,
            created,
            updated,
            skipped,
            date_from: start.toISOString(),
            date_to: end.toISOString(),
            errors: syncErrors.slice(0, 50),
            error: errorMessage,
          },
        ],
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
  }

  return {
    job_id: jobId,
    status: errorMessage ? "failed" : "completed",
    created,
    updated,
    skipped,
    error: errorMessage,
  };
}

async function handleCheckGaps(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const { data: games, error: gamesErr } = await fromDraws<SyncGameRow[]>(client, "draw_games")
    .select("id,name,key")
    .eq("is_active", true)
    .order("name");

  if (gamesErr) throw new ApiError(500, "resource_not_found", gamesErr.message ?? "Nie udało się pobrać listy gier.");

  const results: Array<{
    game_id: string;
    game_name: string;
    first_date: string | null;
    last_date: string | null;
    total_draws: number;
    schedule_count: number;
    gap_days: number;
  }> = [];

  for (const game of games ?? []) {
    const { data: draws, error: drawsErr } = await fromDraws<DrawDateRow[]>(client, "draw_results")
      .select("draw_date")
      .eq("game_id", game.id)
      .order("draw_date", { ascending: true });

    if (drawsErr) continue;

    const drawDates = (draws ?? [])
      .map((d) => {
        const dateStr = d.draw_date ?? "";
        return dateStr.slice(0, 10);
      })
      .filter(Boolean);
    const uniqueDates = [...new Set(drawDates)].sort();

    const firstDate: string | null = uniqueDates.length > 0 ? (uniqueDates[0] as string) : null;
    const lastDate: string | null = uniqueDates.length > 0 ? (uniqueDates[uniqueDates.length - 1] as string) : null;

    // Count expected draws based on schedule
    const { data: schedules } = await fromDraws<DrawScheduleDayRow[]>(client, "draw_game_schedules")
      .select("day_of_week")
      .eq("game_id", game.id)
      .eq("is_active", true);

    const scheduleDays = new Set((schedules ?? []).map((s) => s.day_of_week));

    let expectedDraws = 0;
    if (firstDate && lastDate && scheduleDays.size > 0) {
      const start = new Date(firstDate);
      const end = new Date(lastDate);
      const cursor = new Date(start);
      while (cursor <= end) {
        if (scheduleDays.has(cursor.getDay())) expectedDraws++;
        cursor.setDate(cursor.getDate() + 1);
      }
    }

    const gapDays = Math.max(0, expectedDraws - uniqueDates.length);

    results.push({
      game_id: game.id,
      game_name: game.name,
      first_date: firstDate,
      last_date: lastDate,
      total_draws: uniqueDates.length,
      schedule_count: expectedDraws,
      gap_days: gapDays,
    });
  }

  writeJson(req, res, 200, { games: results });
}

async function handleGapAnalysis(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const gameId = body.game_id as string | undefined;

  if (!gameId) {
    throw new ApiError(400, "validation_error", "Brak parametru game_id.");
  }

  const { data: result, error } = await rpcDraws(client, "compute_draw_gaps", { p_game_id: gameId });

  if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się wykonać analizy luk.");

  writeJson(req, res, 200, { gaps: result });
}

async function handleSyncCurrent(
  req: IncomingMessage,
  res: ServerResponse,
  _runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const requestedDateFrom = parseOptionalDate(body.date_from);
  const requestedDateTo = parseOptionalDate(body.date_to);

  assertValidSyncDateRange({ body, dateFrom: requestedDateFrom, dateTo: requestedDateTo });

  const { data: games, error } = await fromDraws<SyncGameRow[]>(client, "draw_games")
    .select("id,name,key")
    .eq("is_active", true)
    .order("ui_order")
    .order("name");

  if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać listy gier.");

  const results: Array<SyncGameResult & { game_id: string; game_name: string; game_key: string }> = [];
  const totals = { created: 0, updated: 0, skipped: 0, failed: 0 };

  for (const game of games ?? []) {
    try {
      const result = await syncDrawGame({
        client,
        gameId: game.id,
        dateFrom: requestedDateFrom,
        dateTo: requestedDateTo,
      });
      totals.created += result.created;
      totals.updated += result.updated;
      totals.skipped += result.skipped;
      if (result.status === "failed") totals.failed += 1;
      results.push({
        game_id: game.id,
        game_name: game.name,
        game_key: game.key,
        ...result,
      });
    } catch (syncError) {
      const message = syncError instanceof Error ? syncError.message : "Nieznany błąd sync";
      totals.failed += 1;
      results.push({
        game_id: game.id,
        game_name: game.name,
        game_key: game.key,
        job_id: null,
        status: "failed",
        created: 0,
        updated: 0,
        skipped: 0,
        error: message,
      });
    }
  }

  writeJson(req, res, 200, {
    status: totals.failed > 0 ? "completed_with_errors" : "completed",
    totals,
    results,
  });
}

async function handleTriggerSync(
  req: IncomingMessage,
  res: ServerResponse,
  runtimeConfig: BootstrapRuntimeConfig,
  client: SupabaseClient,
  _userId: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const gameId = body.game_id as string;
  const requestedDateFrom = parseOptionalDate(body.date_from);
  const requestedDateTo = parseOptionalDate(body.date_to);

  if (!gameId) {
    throw new ApiError(400, "validation_error", "Brak parametru game_id.");
  }

  assertValidSyncDateRange({ body, dateFrom: requestedDateFrom, dateTo: requestedDateTo });

  const result = await syncDrawGame({
    client,
    gameId,
    dateFrom: requestedDateFrom,
    dateTo: requestedDateTo,
  });

  writeJson(req, res, 200, result);
}

// ---- Helpers ----

function generateNumbers(count: number, min: number, max: number): number[] {
  const pool: number[] = [];
  for (let i = min; i <= max; i++) pool.push(i);

  const result: number[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool[idx]);
    pool.splice(idx, 1);
  }

  return result.sort((a, b) => a - b);
}

// ---- Router entry point ----

async function handleDreamNumbers(
  req: IncomingMessage,
  res: ServerResponse,
  runtimeConfig: BootstrapRuntimeConfig,
  userId: string,
  authToken: string,
): Promise<void> {
  const body = await readLimitedJsonBody(req);
  const keywords = typeof body.keywords === "string" ? body.keywords.trim() : "";

  if (!keywords) {
    throw new ApiError(400, "validation_error", "Brak słów kluczowych.");
  }

  if (body.consent_given !== true) {
    throw new ApiError(400, "validation_error", "Wymagana zgoda na użycie AI.");
  }

  const payload = await callAiRuntime(runtimeConfig, authToken, {
    action: "invoke",
    category: "draws_dream",
    messages: [
      {
        role: "system",
        content:
          'Jesteś sennikiem liczb. Na podstawie podanych słów kluczowych ze snu wybierz 6 liczb z zakresu 1-49, które tradycyjnie kojarzą się z tymi symbolami (według polskich senników). Odpowiedz JSON: {"numbers": [6 liczb], "narrative": "krótkie wyjaśnienie w języku polskim (2-3 zdania)"}. Nie używaj tych samych liczb co poprzednio. Zawsze podaj inny zestaw.',
      },
      { role: "user", content: keywords },
    ],
    params: { temperature: 0.9 },
    metadata: { user_id: userId, source: "dream_numbers" },
  });

  const result = payload.result as Record<string, unknown> | undefined;
  const candidates = (result?.candidates ?? result?.choices ?? []) as Array<Record<string, unknown>>;
  const message = (candidates?.[0]?.message ?? candidates?.[0]?.delta ?? {}) as Record<string, unknown>;
  const rawContent = typeof message.content === "string" ? message.content : "";
  const jsonStr = rawContent
    .replace(/```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  let parsed: { numbers?: number[]; narrative?: string } = {};

  try {
    parsed = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    throw new ApiError(500, "ai_runtime_failed", "Nie udało się zinterpretować odpowiedzi AI.");
  }

  const numbers = (parsed.numbers ?? []).slice(0, 6);
  if (numbers.length < 3) {
    throw new ApiError(500, "ai_runtime_failed", "AI nie zwróciło wystarczającej liczby numerów.");
  }

  writeJson(req, res, 200, { numbers, narrative: parsed.narrative ?? "" });
}

export async function handleDrawsApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);

  if (!path.startsWith(ROUTE_PREFIX)) {
    return false;
  }

  applyCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    const runtimeConfig = await loadRuntimeConfig();
    const serviceClient = createServiceClient(runtimeConfig);
    const anonClient = createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const route = path.slice(ROUTE_PREFIX.length).replace(/\/$/, "") || "/";

    // Public read endpoints (anon client, RLS-enforced)
    if (req.method === "GET" && route === "/games") {
      const { data, error } = await fromDraws(anonClient, "draw_games").select("*").order("name");
      if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać listy gier.");
      writeJson(req, res, 200, { games: data });
      return true;
    }

    if (req.method === "GET" && route === "/results") {
      const url = new URL(req.url!, "http://localhost");
      const gameId = url.searchParams.get("game_id");
      const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
      const offset = Number(url.searchParams.get("offset")) || 0;
      let query = fromDraws(anonClient, "draw_results")
        .select("*", { count: "exact" })
        .order("draw_date", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) query = query.eq("game_id", gameId);
      const { data, error, count } = await query;
      if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać wyników.");
      writeJson(req, res, 200, { results: data, total: count });
      return true;
    }

    if (req.method === "GET" && route === "/statistics") {
      const url = new URL(req.url!, "http://localhost");
      const gameId = url.searchParams.get("game_id");
      const type = url.searchParams.get("type") || "frequency";
      if (!gameId) throw new ApiError(400, "validation_error", "Brak parametru game_id.");
      const { data, error } = await fromDraws(anonClient, "draw_stats_snapshots")
        .select("*")
        .eq("game_id", gameId)
        .eq("snapshot_type", type)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się pobrać statystyk.");
      writeJson(req, res, 200, { snapshot: data });
      return true;
    }

    // Auth-required endpoints
    const userId = await resolveAuth(req, runtimeConfig);
    const authToken = parseBearerToken(req.headers.authorization);

    if (req.method === "POST" && route === "/generate") {
      await handleGenerateSet(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/ai/explanations") {
      if (!authToken) {
        throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacyjnego.");
      }
      await handleCreateDrawAiExplanation(req, res, runtimeConfig, serviceClient, userId, authToken);
      return true;
    }

    if (req.method === "POST" && route === "/ai/dream-numbers") {
      if (!authToken) {
        throw new ApiError(401, "unauthorized", "Brak tokenu autoryzacyjnego.");
      }
      await assertDrawsPermission(serviceClient, userId, "ai.runtime.invoke");
      await handleDreamNumbers(req, res, runtimeConfig, userId, authToken);
      return true;
    }

    if (req.method === "GET" && route === "/journal") {
      await handleListUserJournal(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/journal") {
      await handleCreateJournalEntry(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "DELETE" && route.startsWith("/journal/")) {
      await handleDeleteJournalEntry(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "GET" && route === "/sync-jobs") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleListSyncJobs(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/compute-statistics") {
      await assertDrawsPermission(serviceClient, userId, "draws.manage");
      const body = await readLimitedJsonBody(req);
      const gameId = body.game_id as string;

      if (!gameId) throw new ApiError(400, "validation_error", "Brak parametru game_id.");

      const { error } = await rpcDraws(serviceClient, "compute_draw_statistics", {
        p_game_id: gameId,
        p_snapshot_type: "frequency",
      });

      if (error) throw new ApiError(500, "resource_not_found", error.message ?? "Nie udało się obliczyć statystyk.");
      writeJson(req, res, 200, { ok: true, message: "Statystyki zostały obliczone." });
      return true;
    }

    if (req.method === "POST" && route === "/gap-analysis") {
      await assertDrawsPermission(serviceClient, userId, "draws.read");
      await handleGapAnalysis(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/import") {
      await assertDrawsPermission(serviceClient, userId, "draws.import");
      await handleImportDraws(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "GET" && route === "/check-gaps") {
      await assertDrawsPermission(serviceClient, userId, "draws.manage");
      await handleCheckGaps(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "GET" && route === "/sync-health") {
      const { data: jobs, error: jobsErr } = await fromDraws<SyncJobRow[]>(serviceClient, "draw_sync_jobs")
        .select("job_type,game_id,status,records_created,records_updated,started_at,finished_at,error_message")
        .order("created_at", { ascending: false })
        .limit(50);

      if (jobsErr) throw new ApiError(500, "resource_not_found", jobsErr.message ?? "Nie udało się pobrać jobów sync.");

      const latestByType = new Map<string, unknown>();
      for (const job of jobs ?? []) {
        const jobType = job.job_type ?? "unknown";
        if (!latestByType.has(jobType)) latestByType.set(jobType, job);
      }

      writeJson(req, res, 200, {
        games: { total: 10, with_results: null },
        latest_jobs: Object.fromEntries(latestByType),
        last_updated: new Date().toISOString(),
      });
      return true;
    }

    if (req.method === "POST" && route === "/sync-current") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleSyncCurrent(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/sync-prizes") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleSyncPrizes(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/sync-jackpots") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleSyncJackpots(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/sync-highest-wins") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleSyncHighestWins(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    if (req.method === "POST" && route === "/trigger-sync") {
      await assertDrawsPermission(serviceClient, userId, "draws.sync");
      await handleTriggerSync(req, res, runtimeConfig, serviceClient, userId);
      return true;
    }

    res.setHeader("Allow", "GET, POST, DELETE, OPTIONS");
    writeJson(req, res, 405, { error: "Method not allowed" });
    return true;
  } catch (error) {
    const apiError = toApiError(error);
    writeJson(req, res, apiError.status, {
      error: apiError.message,
      code: apiError.code,
    });
    return true;
  }
}

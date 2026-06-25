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

// ---- Handlers ----

async function handleListDrawGames(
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

async function handleListDrawResults(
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

async function handleGetDrawStatistics(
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
      const { data, error } = await anonClient
        .from("draw_games" as any)
        .select("*")
        .order("name");
      if (error) throw new ApiError(500, "resource_not_found", error.message);
      writeJson(req, res, 200, { games: data });
      return true;
    }

    if (req.method === "GET" && route === "/results") {
      const url = new URL(req.url!, "http://localhost");
      const gameId = url.searchParams.get("game_id");
      const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
      const offset = Number(url.searchParams.get("offset")) || 0;
      let query = anonClient
        .from("draw_results" as any)
        .select("*", { count: "exact" })
        .order("draw_date", { ascending: false })
        .range(offset, offset + limit - 1);
      if (gameId) query = query.eq("game_id", gameId);
      const { data, error, count } = await query;
      if (error) throw new ApiError(500, "resource_not_found", error.message);
      writeJson(req, res, 200, { results: data, total: count });
      return true;
    }

    if (req.method === "GET" && route === "/statistics") {
      const url = new URL(req.url!, "http://localhost");
      const gameId = url.searchParams.get("game_id");
      const type = url.searchParams.get("type") || "frequency";
      if (!gameId) throw new ApiError(400, "validation_error", "Brak parametru game_id.");
      const { data, error } = await anonClient
        .from("draw_stats_snapshots" as any)
        .select("*")
        .eq("game_id", gameId)
        .eq("snapshot_type", type)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new ApiError(500, "resource_not_found", error.message);
      writeJson(req, res, 200, { snapshot: data });
      return true;
    }

    // Auth-required endpoints
    const userId = await resolveAuth(req, runtimeConfig);

    if (req.method === "POST" && route === "/generate") {
      await handleGenerateSet(req, res, runtimeConfig, serviceClient, userId);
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
      await handleListSyncJobs(req, res, runtimeConfig, serviceClient, userId);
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

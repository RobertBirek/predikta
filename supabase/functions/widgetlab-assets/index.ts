import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";

import { corsPreflight, jsonResponse as sharedJsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import {
  AuthError,
  getRequestIp,
  requireAdminRole,
  requireAuthenticatedUser,
} from "../_shared/auth.ts";

const jsonResponse = sharedJsonResponse;

const assetTypeSchema = z.enum(["widget", "theme", "font", "icon", "section", "page"]);
const requestSchema = z.object({
  action: z.enum(["healthcheck", "catalog", "import_asset", "list_imported_assets"]),
}).passthrough();

const catalogSchema = z.object({
  asset_type: assetTypeSchema.optional(),
  search: z.string().trim().max(120).optional().default(""),
  limit: z.number().int().min(1).max(100).optional().default(20),
  offset: z.number().int().min(0).max(10_000).optional().default(0),
});

const importSchema = z.object({
  asset_type: assetTypeSchema,
  source_id: z.string().trim().min(1).max(120),
});

const importedAssetsSchema = z.object({
  asset_type: assetTypeSchema.optional(),
  search: z.string().trim().max(120).optional().default(""),
  limit: z.number().int().min(1).max(100).optional().default(50),
  offset: z.number().int().min(0).max(10_000).optional().default(0),
});

type WidgetLabAssetType = z.infer<typeof assetTypeSchema>;

type WidgetLabCatalogItem = {
  id: string;
  type: WidgetLabAssetType;
  slug: string;
  name: string;
  description?: string;
  status?: string | null;
  category?: string | null;
  tags?: string[];
  updated_at?: string | null;
  metadata?: Record<string, unknown>;
};

type ImportedAssetRow = {
  id: string;
  source_type: WidgetLabAssetType;
  source_id: string;
  source_updated_at: string | null;
  imported_at: string;
};

function readOptionalEnv(name: string): string | null {
  const value = Deno.env.get(name)?.trim();
  return value ? value : null;
}

function getWidgetLabConfig() {
  const endpoint = readOptionalEnv("WIDGETLAB_ADMINCORE_ASSETS_URL");
  const token = readOptionalEnv("WIDGETLAB_ADMINCORE_TOKEN");
  if (!endpoint || !token) {
    throw new Error("Integracja WidgetLab nie jest skonfigurowana.");
  }
  return { endpoint, token };
}

async function callWidgetLab(body: Record<string, unknown>) {
  const { endpoint, token } = getWidgetLabConfig();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-AdminCore-Token": token,
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error("WidgetLab zwrocil nieprawidlowy JSON.");
    }
  }

  if (!response.ok) {
    const error = payload && typeof payload === "object" && "error" in payload
      ? String((payload as { error: unknown }).error)
      : `WidgetLab API zwrocilo HTTP ${response.status}`;
    throw new Error(error);
  }

  return payload as Record<string, unknown>;
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, 50);
}

async function writeAuditLog(
  adminClient: ReturnType<typeof createServiceClient>,
  actorId: string,
  action: string,
  entityId: string,
  requestIp: string | null,
  details: Record<string, unknown>,
) {
  await adminClient.rpc("log_audit_event_as", {
    _actor_id: actorId,
    _action: action,
    _entity_type: "ui_component_assets",
    _entity_id: entityId,
    _details: details,
    _ip_address: requestIp,
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return corsPreflight();
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new AuthError("Unauthorized", 401);
    }

    const callerClient = createCallerClient(authHeader);
    const actor = await requireAuthenticatedUser(callerClient);
    await requireAdminRole(callerClient, actor.id);

    const payload = requestSchema.parse(await req.json());
    const adminClient = createServiceClient();

    if (payload.action === "healthcheck") {
      const configured = Boolean(readOptionalEnv("WIDGETLAB_ADMINCORE_ASSETS_URL") && readOptionalEnv("WIDGETLAB_ADMINCORE_TOKEN"));
      if (!configured) {
        return jsonResponse({ ok: false, configured: false, error: "Integracja WidgetLab nie jest skonfigurowana." });
      }
      const data = await callWidgetLab({ action: "healthcheck" });
      return jsonResponse({ ok: true, configured: true, widgetlab: data });
    }

    if (payload.action === "catalog") {
      const input = catalogSchema.parse(payload);
      const remote = await callWidgetLab({
        action: "catalog",
        asset_type: input.asset_type,
        search: input.search,
        limit: input.limit,
        offset: input.offset,
      });
      const items = Array.isArray(remote.items) ? remote.items as WidgetLabCatalogItem[] : [];
      const total = typeof remote.total === "number" ? remote.total : items.length;
      const limit = typeof remote.limit === "number" ? remote.limit : input.limit;
      const offset = typeof remote.offset === "number" ? remote.offset : input.offset;

      const { data: importedRows, error } = await adminClient
        .from("ui_component_assets")
        .select("id, source_type, source_id, source_updated_at, imported_at")
        .eq("source", "widgetlab");

      if (error) {
        throw new Error(`Nie udalo sie pobrac lokalnych importow: ${error.message}`);
      }

      const importedByKey = new Map(
        ((importedRows ?? []) as ImportedAssetRow[]).map((row) => [`${row.source_type}:${row.source_id}`, row]),
      );

      const enriched = items.map((item) => {
        const imported = importedByKey.get(`${item.type}:${item.id}`);
        const sourceUpdatedAt = item.updated_at ?? null;
        return {
          ...item,
          imported: Boolean(imported),
          imported_at: imported?.imported_at ?? null,
          has_update: Boolean(imported && sourceUpdatedAt && imported.source_updated_at && sourceUpdatedAt > imported.source_updated_at),
        };
      });

      return jsonResponse({ items: enriched, total, limit, offset });
    }

    if (payload.action === "list_imported_assets") {
      const input = importedAssetsSchema.parse(payload);
      let query = adminClient
        .from("ui_component_assets")
        .select("*", { count: "exact" })
        .eq("source", "widgetlab")
        .order("imported_at", { ascending: false })
        .range(input.offset, input.offset + input.limit - 1);

      if (input.asset_type) {
        query = query.eq("source_type", input.asset_type);
      }

      if (input.search) {
        const escaped = input.search.replace(/[%_]/g, "\\$&");
        query = query.or(`name.ilike.%${escaped}%,source_slug.ilike.%${escaped}%,description.ilike.%${escaped}%`);
      }

      const { data, error, count } = await query;
      if (error) {
        throw new Error(`Nie udalo sie pobrac importowanych assetow: ${error.message}`);
      }

      return jsonResponse({
        items: data ?? [],
        total: count ?? data?.length ?? 0,
        limit: input.limit,
        offset: input.offset,
      });
    }

    const input = importSchema.parse(payload);
    const remote = await callWidgetLab({
      action: "export_asset",
      asset_type: input.asset_type,
      source_id: input.source_id,
    });

    const asset = remote.asset as Record<string, unknown> | undefined;
    if (!asset || typeof asset !== "object") {
      throw new Error("WidgetLab nie zwrocil assetu do importu.");
    }

    const meta = (asset.metadata && typeof asset.metadata === "object" && !Array.isArray(asset.metadata))
      ? asset.metadata as Record<string, unknown>
      : {};
    const rowPayload = {
      source: "widgetlab",
      source_type: input.asset_type,
      source_id: String(asset.id ?? input.source_id),
      source_slug: String(asset.slug ?? input.source_id),
      source_updated_at: typeof asset.updated_at === "string" ? asset.updated_at : null,
      name: String(asset.name ?? asset.slug ?? input.source_id),
      description: typeof asset.description === "string" ? asset.description : "",
      status: typeof asset.status === "string" ? asset.status : null,
      category: typeof asset.category === "string" ? asset.category : null,
      tags: normalizeTags(asset.tags),
      payload_json: asset.payload ?? asset,
      metadata_json: meta,
      imported_by: actor.id,
      imported_at: new Date().toISOString(),
    };

    const { data, error } = await adminClient
      .from("ui_component_assets")
      .upsert(rowPayload, { onConflict: "source,source_type,source_id" })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Nie udalo sie zapisac assetu WidgetLab: ${error.message}`);
    }

    try {
      await writeAuditLog(adminClient, actor.id, "widgetlab_asset.imported", data.id, getRequestIp(req), {
        actor_id: actor.id,
        source_type: input.asset_type,
        source_id: rowPayload.source_id,
        source_slug: rowPayload.source_slug,
      });
    } catch {
      // Audit is best-effort.
    }

    if (input.asset_type === "section") {
      try {
        const sectionPayload = asset as Record<string, unknown>;
        const mapping = sectionPayload?.admincore_mapping as Record<string, unknown> | undefined;
        await adminClient.from("landing_section_templates").upsert({
          name: mapping?.template_name ?? sectionPayload?.name ?? rowPayload.source_slug,
          description: typeof sectionPayload?.description === "string" ? sectionPayload.description : "",
          section_type: typeof sectionPayload?.section_type === "string" ? sectionPayload.section_type : "hero",
          content: sectionPayload?.content && typeof sectionPayload.content === "object" ? sectionPayload.content : {},
          source_widgetlab_asset_id: sectionPayload?.id ?? rowPayload.source_id,
          source_widgetlab_slug: rowPayload.source_slug,
        }, { onConflict: "source_widgetlab_asset_id" });
      } catch {
        // Best-effort template materialization.
      }
    }

    if (input.asset_type === "page") {
      try {
        const pagePayload = asset as Record<string, unknown>;
        const pageMeta = pagePayload?.page_meta as Record<string, unknown> | undefined;
        await adminClient.from("landing_page_templates").upsert({
          name: pageMeta?.template_name ?? pagePayload?.name ?? rowPayload.source_slug,
          slug: String(pageMeta?.slug ?? rowPayload.source_slug),
          description: typeof pagePayload?.description === "string" ? pagePayload.description : "",
          sections: Array.isArray(pagePayload?.sections) ? pagePayload.sections : [],
          metadata: pageMeta ?? {},
          source_widgetlab_asset_id: pagePayload?.id ?? rowPayload.source_id,
          source_widgetlab_slug: rowPayload.source_slug,
        }, { onConflict: "source_widgetlab_asset_id" });
      } catch {
        // Best-effort template materialization.
      }
    }

    return jsonResponse({ asset: data, exported: asset });
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonResponse({ error: error.message }, error.status);
    }

    if (error instanceof z.ZodError) {
      return jsonResponse({ error: error.issues[0]?.message ?? "Nieprawidlowe dane" }, 400);
    }

    const message = error instanceof Error ? error.message : "Internal server error";
    return jsonResponse({ error: message }, 500);
  }
});

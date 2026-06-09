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

const looseObjectSchema = z.record(z.string(), z.unknown());
const themeIdSchema = z.string().uuid({ message: "Pole id musi byc poprawnym UUID" });

const requestSchema = z.object({
  action: z.enum(["list_themes", "save_theme", "delete_theme", "set_default_theme"]),
}).passthrough();

const saveThemeSchema = z.object({
  id: themeIdSchema.optional(),
  name: z.string().trim().min(1, { message: "Nazwa motywu jest wymagana" }).max(120),
  description: z.string().trim().max(300).optional().default(""),
  tokens_json: looseObjectSchema,
  border_radius: z.string().trim().min(1).max(32),
  box_shadow: z.string().trim().min(1).max(120),
  typography_json: looseObjectSchema.optional().nullable(),
  spacing_json: looseObjectSchema.optional().nullable(),
  overrides_json: looseObjectSchema.optional().nullable(),
});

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
    _entity_type: "branding_themes",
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
    const requestIp = getRequestIp(req);

    if (payload.action === "list_themes") {
      const { data, error } = await adminClient
        .from("branding_themes")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        throw new Error(`Nie udalo sie pobrac motywow: ${error.message}`);
      }

      return jsonResponse({ themes: data ?? [] });
    }

    if (payload.action === "save_theme") {
      const input = saveThemeSchema.parse(payload);
      const upsertPayload = {
        name: input.name,
        description: input.description,
        tokens_json: input.tokens_json,
        border_radius: input.border_radius,
        box_shadow: input.box_shadow,
        typography_json: input.typography_json ?? {},
        spacing_json: input.spacing_json ?? {},
        overrides_json: input.overrides_json ?? {},
      };

      if (input.id) {
        const { data, error } = await adminClient
          .from("branding_themes")
          .update(upsertPayload)
          .eq("id", input.id)
          .select("*")
          .single();

        if (error) {
          throw new Error(`Nie udalo sie zaktualizowac motywu: ${error.message}`);
        }

        await writeAuditLog(adminClient, actor.id, "branding_theme.updated", data.id, requestIp, {
          actor_id: actor.id,
          theme_name: data.name,
        });

        return jsonResponse({ theme: data });
      }

      const { data, error } = await adminClient
        .from("branding_themes")
        .insert({ ...upsertPayload, is_default: false })
        .select("*")
        .single();

      if (error) {
        throw new Error(`Nie udalo sie zapisac motywu: ${error.message}`);
      }

      await writeAuditLog(adminClient, actor.id, "branding_theme.created", data.id, requestIp, {
        actor_id: actor.id,
        theme_name: data.name,
      });

      return jsonResponse({ theme: data }, 201);
    }

    if (payload.action === "delete_theme") {
      const { id } = z.object({ id: themeIdSchema }).parse(payload);

      const { data: existing, error: existingError } = await adminClient
        .from("branding_themes")
        .select("id, name")
        .eq("id", id)
        .single();

      if (existingError) {
        throw new Error(`Nie udalo sie pobrac motywu: ${existingError.message}`);
      }

      const { error } = await adminClient
        .from("branding_themes")
        .delete()
        .eq("id", id);

      if (error) {
        throw new Error(`Nie udalo sie usunac motywu: ${error.message}`);
      }

      await writeAuditLog(adminClient, actor.id, "branding_theme.deleted", id, requestIp, {
        actor_id: actor.id,
        theme_name: existing.name,
      });

      return jsonResponse({ ok: true });
    }

    const { id } = z.object({ id: themeIdSchema }).parse(payload);

    const { error: resetError } = await adminClient
      .from("branding_themes")
      .update({ is_default: false })
      .eq("is_default", true);

    if (resetError) {
      throw new Error(`Nie udalo sie zresetowac domyslnego motywu: ${resetError.message}`);
    }

    const { data, error } = await adminClient
      .from("branding_themes")
      .update({ is_default: true })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Nie udalo sie ustawic motywu domyslnego: ${error.message}`);
    }

    await writeAuditLog(adminClient, actor.id, "branding_theme.default_set", data.id, requestIp, {
      actor_id: actor.id,
      theme_name: data.name,
    });

    return jsonResponse({ theme: data });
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

import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import {
  dispatchToWebhook,
  type DispatchAdminClient,
  type WebhookRow,
} from "../_shared/dispatchWebhook.ts";

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }
  return {};
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return corsPreflight();
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const supabaseAdmin = createServiceClient();
    const callerClient = createCallerClient(authHeader);

    const {
      data: { user },
      error: authErr,
    } = await callerClient.auth.getUser();

    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id);
    const isAdmin = roles?.some(
      (roleRow: { role: string }) => roleRow.role === "admin" || roleRow.role === "super_admin",
    );
    if (!isAdmin) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    const body = await req.json();
    const event = typeof body?.event === "string" ? body.event.trim() : "";
    const webhookId = typeof body?.webhook_id === "string" ? body.webhook_id : null;
    const payload = asRecord(body?.payload);

    if (!event) {
      return jsonResponse({ error: "event is required" }, 400);
    }

    const { data: eventDefinition, error: eventError } = await supabaseAdmin
      .from("webhook_events")
      .select("code")
      .eq("code", event)
      .eq("is_active", true)
      .maybeSingle();

    if (eventError) {
      return jsonResponse({ error: eventError.message }, 500);
    }

    if (!eventDefinition) {
      return jsonResponse({ error: "webhook_event_not_found", code: "webhook_event_not_found" }, 404);
    }

    let matching: WebhookRow[] = [];

    if (webhookId) {
      const { data: targetWebhook, error: targetErr } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("id", webhookId)
        .maybeSingle();

      if (targetErr) {
        return jsonResponse({ error: targetErr.message }, 400);
      }

      if (!targetWebhook) {
        return jsonResponse({ error: "Webhook nie istnieje" }, 404);
      }

      matching = [targetWebhook as unknown as WebhookRow];
    } else {
      const { data: webhooks, error: listError } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("is_active", true);

      if (listError) {
        return jsonResponse({ error: listError.message }, 500);
      }

      matching = ((webhooks ?? []) as WebhookRow[]).filter((webhook) => {
        const subscribedEvents = Array.isArray(webhook.events) ? webhook.events : [];
        return subscribedEvents.includes(event);
      });
    }

    const functionStartedAt = Date.now();
    const results = await Promise.all(
      matching.map((webhook) =>
        dispatchToWebhook({
          supabaseAdmin: supabaseAdmin as unknown as DispatchAdminClient,
          webhook,
          event,
          payload,
          functionStartedAt,
        }),
      ),
    );

    await supabaseAdmin.from("audit_logs").insert({
      user_id: user.id,
      action: webhookId ? "webhook.test_dispatched" : "webhook.dispatched",
      entity_type: "webhook",
      entity_id: webhookId,
      details: {
        event,
        dispatched: results.length,
        success_count: results.filter((result) => result.success).length,
      },
    });

    return jsonResponse({ dispatched: results.length, results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return jsonResponse({ error: message }, 500);
  }
});

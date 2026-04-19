import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function hmacSign(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    .then(key => crypto.subtle.sign("HMAC", key, enc.encode(payload)))
    .then(sig => Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join(""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const callerClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authErr } = await callerClient.auth.getUser();
    if (authErr || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id);
    const isAdmin = roles?.some(r => r.role === "admin" || r.role === "super_admin");
    if (!isAdmin) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });

    const { event, payload, webhook_id } = await req.json();
    if (!event) return new Response(JSON.stringify({ error: "event is required" }), { status: 400, headers: corsHeaders });

    const { data: eventDefinition, error: eventError } = await supabaseAdmin
      .from("webhook_events")
      .select("code")
      .eq("code", event)
      .eq("is_active", true)
      .maybeSingle();

    if (eventError) {
      return new Response(JSON.stringify({ error: eventError.message }), { status: 500, headers: corsHeaders });
    }

    if (!eventDefinition) {
      return new Response(
        JSON.stringify({ error: "webhook_event_not_found", code: "webhook_event_not_found" }),
        { status: 404, headers: corsHeaders },
      );
    }

    let matching: any[] = [];

    if (webhook_id) {
      const { data: targetWebhook, error: targetErr } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("id", webhook_id)
        .maybeSingle();

      if (targetErr) {
        return new Response(JSON.stringify({ error: targetErr.message }), { status: 400, headers: corsHeaders });
      }

      if (!targetWebhook) {
        return new Response(JSON.stringify({ error: "Webhook nie istnieje" }), { status: 404, headers: corsHeaders });
      }

      matching = [targetWebhook];
    } else {
      const { data: webhooks } = await supabaseAdmin
        .from("webhooks")
        .select("*")
        .eq("is_active", true);

      matching = (webhooks || []).filter((w: any) => {
        const events = w.events || [];
        return events.includes(event);
      });
    }

    const results = await Promise.allSettled(
      matching.map(async (w: any) => {
        const body = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (w.secret) headers["X-Webhook-Signature"] = await hmacSign(w.secret, body);

        let status = 0;
        let responseBody = "";
        let success = false;
        try {
          const resp = await fetch(w.url, { method: "POST", headers, body, signal: AbortSignal.timeout(10000) });
          status = resp.status;
          responseBody = (await resp.text()).slice(0, 1000);
          success = resp.ok;
        } catch (e: any) {
          responseBody = e.message || "Network error";
        }

        await supabaseAdmin.from("webhook_logs").insert({
          webhook_id: w.id, event, payload: payload || {}, response_status: status || null, response_body: responseBody, success,
        });
        return { webhook_id: w.id, success, status, response_body: responseBody };
      }),
    );

    await supabaseAdmin.from("audit_logs").insert({
      user_id: user.id,
      action: webhook_id ? "webhook.test_dispatched" : "webhook.dispatched",
      entity_type: "webhook",
      entity_id: webhook_id ?? null,
      details: {
        event,
        dispatched: results.length,
      },
    });

    return new Response(JSON.stringify({ dispatched: results.length, results }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});

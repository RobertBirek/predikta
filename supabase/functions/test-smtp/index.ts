import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user } } = await caller.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", user.id);
    const isSuperAdmin = roles?.some((r) => r.role === "super_admin");
    if (!isSuperAdmin) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });

    const { data: smtp, error: smtpErr } = await admin
      .from("smtp_settings")
      .select("host, port, is_active")
      .limit(1)
      .maybeSingle();

    if (smtpErr) throw smtpErr;

    if (!smtp?.is_active) {
      return new Response(JSON.stringify({ success: false, message: "SMTP jest wyłączony." }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!smtp.host || !smtp.port) {
      return new Response(JSON.stringify({ success: false, message: "Brak hosta lub portu SMTP." }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    let conn: Deno.TcpConn | null = null;
    try {
      conn = await Deno.connect({ hostname: smtp.host, port: smtp.port, transport: "tcp" });
      conn.close();

      await admin.from("audit_logs").insert({
        user_id: user.id,
        action: "settings.smtp_tested",
        entity_type: "smtp_settings",
        details: { host: smtp.host, port: smtp.port, result: "connected" },
      });

      return new Response(JSON.stringify({ success: true, message: "Połączenie TCP z serwerem SMTP działa." }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    } catch (e: any) {
      if (conn) conn.close();
      await admin.from("audit_logs").insert({
        user_id: user.id,
        action: "settings.smtp_tested",
        entity_type: "smtp_settings",
        details: { host: smtp.host, port: smtp.port, result: "failed", error: e?.message ?? "unknown" },
      });
      return new Response(JSON.stringify({ success: false, message: `Błąd połączenia: ${e?.message ?? "unknown"}` }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: corsHeaders });
  }
});

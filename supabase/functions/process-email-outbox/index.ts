// Worker kolejki e-mail: przetwarza wsadami wiadomości z public.email_outbox.
// Wyzwalany cyklicznie przez pg_cron (przez pg_net). Dostęp WYŁĄCZNIE dla wywołań
// z kluczem service_role (nagłówek Authorization == SERVICE_ROLE_KEY) — zwykli
// użytkownicy nie mogą uruchomić workera, mimo że router przepuszcza ważny JWT.

import { jsonResponse } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { sendMail } from "../_shared/smtpMailer.ts";

const BATCH_SIZE = 25;

type OutboxRow = {
  id: string;
  to_email: string;
  subject: string;
  body_text: string;
  body_html: string | null;
  attempts: number;
  max_attempts: number;
};

Deno.serve(async (req) => {
  const auth = req.headers.get("Authorization") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!serviceKey || auth !== `Bearer ${serviceKey}`) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  try {
    const admin = createServiceClient();

    const { data: batch, error } = await admin.rpc("claim_email_batch", { _limit: BATCH_SIZE });
    if (error) throw error;
    const rows = (batch ?? []) as OutboxRow[];

    let sent = 0;
    let failed = 0;
    for (const row of rows) {
      const res = await sendMail(admin, {
        to: row.to_email,
        subject: row.subject,
        text: row.body_text,
        html: row.body_html ?? undefined,
      });

      if (res.sent) {
        await admin.from("email_outbox").update({
          status: "sent",
          sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("id", row.id);
        sent++;
      } else {
        // attempts zostało już zinkrementowane przy claim → decyzja o finalnym 'failed'
        const status = row.attempts >= row.max_attempts ? "failed" : "pending";
        await admin.from("email_outbox").update({
          status,
          last_error: res.reason ?? "send_failed",
          updated_at: new Date().toISOString(),
        }).eq("id", row.id);
        failed++;
      }
    }

    return jsonResponse({ processed: rows.length, sent, failed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    return jsonResponse({ error: message }, 500);
  }
});

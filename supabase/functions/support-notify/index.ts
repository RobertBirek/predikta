// Powiadomienia e-mail helpdesku (SMTP).
// Wywoływane przez panel admina po odpowiedzi lub zmianie statusu zgłoszenia.
// BEZPIECZEŃSTWO: caller musi mieć uprawnienie support.manage; adres odbiorcy
// (właściciela zgłoszenia) ustalany jest serwerowo z bazy — klient nie podaje
// dowolnego adresata. Wysyłka jest best-effort (nie blokuje powiadomień in-app).

import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { sendMail } from "../_shared/smtpMailer.ts";

type Kind = "reply" | "status";

const STATUS_LABEL: Record<string, string> = {
  open: "Otwarte",
  pending: "Oczekuje",
  resolved: "Rozwiązane",
  closed: "Zamknięte",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const caller = createCallerClient(authHeader);
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401);

    const { data: canManage } = await caller.rpc("has_permission", {
      _user_id: user.id,
      _permission: "support.manage",
    });
    if (canManage !== true) return jsonResponse({ error: "Forbidden" }, 403);

    const body = await req.json().catch(() => null) as { ticket_id?: string; kind?: Kind; status?: string } | null;
    const ticketId = body?.ticket_id;
    const kind: Kind = body?.kind === "status" ? "status" : "reply";
    if (!ticketId) return jsonResponse({ error: "ticket_id wymagane" }, 400);

    const admin = createServiceClient();

    const { data: ticket, error: ticketError } = await admin
      .from("support_tickets")
      .select("id, subject, user_id, status")
      .eq("id", ticketId)
      .maybeSingle();
    if (ticketError) throw ticketError;
    if (!ticket) return jsonResponse({ error: "Zgłoszenie nie istnieje" }, 404);

    const { data: ownerData, error: ownerError } = await admin.auth.admin.getUserById(ticket.user_id);
    if (ownerError) throw ownerError;
    const email = ownerData?.user?.email;
    if (!email) return jsonResponse({ sent: false, reason: "owner_no_email" });

    const subject = `[Helpdesk] Zgłoszenie: ${ticket.subject}`;
    const statusLabel = STATUS_LABEL[String(body?.status ?? ticket.status)] ?? String(ticket.status);
    const text = kind === "status"
      ? `Status Twojego zgłoszenia „${ticket.subject}” został zmieniony na: ${statusLabel}.\n\n`
        + `Zaloguj się do panelu i otwórz sekcję Pomoc, aby zobaczyć szczegóły.`
      : `Otrzymałeś nową odpowiedź obsługi w zgłoszeniu „${ticket.subject}”.\n\n`
        + `Zaloguj się do panelu i otwórz sekcję Pomoc, aby przeczytać i odpowiedzieć.`;

    const result = await sendMail(admin, { to: email, subject, text });

    await admin.from("audit_logs").insert({
      user_id: user.id,
      action: "support.email_notified",
      entity_type: "support_ticket",
      entity_id: ticket.id,
      details: { kind, sent: result.sent, reason: result.reason ?? null },
    });

    return jsonResponse(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    return jsonResponse({ sent: false, reason: message }, 500);
  }
});

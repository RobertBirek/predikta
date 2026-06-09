// Powiadomienia e-mail helpdesku (SMTP).
// Wywoływane przez panel admina po odpowiedzi lub zmianie statusu zgłoszenia.
// BEZPIECZEŃSTWO: caller musi mieć uprawnienie support.manage; adres odbiorcy
// (właściciela zgłoszenia) ustalany jest serwerowo z bazy — klient nie podaje
// dowolnego adresata. Wysyłka jest best-effort (nie blokuje powiadomień in-app).

import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { sendMail } from "../_shared/smtpMailer.ts";

type Kind = "reply" | "status" | "new_ticket";

const STATUS_LABEL: Record<string, string> = {
  open: "Otwarte",
  pending: "Oczekuje",
  resolved: "Rozwiązane",
  closed: "Zamknięte",
};

const MAX_STAFF_RECIPIENTS = 50;

type RenderedEmail = { subject: string; text: string; html?: string };

/** Podstawia zmienne {{klucz}} w treści szablonu. */
function applyVars(input: string, vars: Record<string, string>): string {
  return input.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => vars[key] ?? "");
}

/**
 * Ładuje aktywny szablon e-mail po kodzie i renderuje zmienne.
 * Zwraca null, gdy szablon nie istnieje lub jest nieaktywny (wtedy używany jest fallback inline).
 */
async function renderTemplate(
  admin: ReturnType<typeof createServiceClient>,
  code: string,
  vars: Record<string, string>,
): Promise<RenderedEmail | null> {
  const { data: tpl } = await admin
    .from("email_templates")
    .select("subject, html_body, plain_text_body, is_active")
    .eq("code", code)
    .maybeSingle();
  if (!tpl || tpl.is_active !== true) return null;

  const subject = applyVars(String(tpl.subject ?? ""), vars).trim();
  const text = applyVars(String(tpl.plain_text_body ?? ""), vars);
  const html = applyVars(String(tpl.html_body ?? ""), vars).trim();
  if (!subject || !text.trim()) return null;
  return { subject, text, html: html || undefined };
}

/** Adresy e-mail obsługi (użytkownicy z uprawnieniem support.manage). */
async function resolveStaffEmails(admin: ReturnType<typeof createServiceClient>): Promise<string[]> {
  const { data: perm } = await admin.from("permissions").select("id").eq("code", "support.manage").maybeSingle();
  if (!perm?.id) return [];

  const { data: rolePerms } = await admin.from("role_permissions").select("role").eq("permission_id", perm.id);
  const roles = (rolePerms ?? []).map((r) => r.role);
  if (roles.length === 0) return [];

  const { data: userRoles } = await admin.from("user_roles").select("user_id").in("role", roles);
  const userIds = [...new Set((userRoles ?? []).map((u) => u.user_id))].slice(0, MAX_STAFF_RECIPIENTS);

  const emails: string[] = [];
  for (const id of userIds) {
    const { data } = await admin.auth.admin.getUserById(id);
    const email = data?.user?.email;
    if (email) emails.push(email);
  }
  return [...new Set(emails)];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const caller = createCallerClient(authHeader);
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => null) as { ticket_id?: string; kind?: Kind; status?: string } | null;
    const ticketId = body?.ticket_id;
    const kind: Kind = body?.kind === "status" ? "status" : body?.kind === "new_ticket" ? "new_ticket" : "reply";
    if (!ticketId) return jsonResponse({ error: "ticket_id wymagane" }, 400);

    const admin = createServiceClient();

    const { data: ticket, error: ticketError } = await admin
      .from("support_tickets")
      .select("id, subject, user_id, status")
      .eq("id", ticketId)
      .maybeSingle();
    if (ticketError) throw ticketError;
    if (!ticket) return jsonResponse({ error: "Zgłoszenie nie istnieje" }, 404);

    // Uprawnienia: reply/status wymagają support.manage; new_ticket może wywołać
    // właściciel zgłoszenia (zwykły użytkownik nie ma support.manage) lub obsługa.
    const { data: canManage } = await caller.rpc("has_permission", {
      _user_id: user.id,
      _permission: "support.manage",
    });
    if (kind === "new_ticket") {
      if (canManage !== true && user.id !== ticket.user_id) return jsonResponse({ error: "Forbidden" }, 403);
    } else if (canManage !== true) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    // --- new_ticket: powiadom obsługę -----------------------------------------
    if (kind === "new_ticket") {
      const staffEmails = (await resolveStaffEmails(admin)).filter((e) => e); // adresaci serwerowo

      const { data: reqData } = await admin.auth.admin.getUserById(ticket.user_id);
      const requester = reqData?.user?.email ?? ticket.user_id;
      const vars = { subject: ticket.subject, requester };

      const tpl = await renderTemplate(admin, "support_new_ticket", vars);
      const subject = tpl?.subject ?? `[Helpdesk] Nowe zgłoszenie: ${ticket.subject}`;
      const text = tpl?.text ?? (`Wpłynęło nowe zgłoszenie do obsługi.\n\n`
        + `Temat: ${ticket.subject}\nZgłaszający: ${requester}\n\n`
        + `Zaloguj się do panelu administracyjnego i otwórz Helpdesk, aby odpowiedzieć.`);
      const html = tpl?.html;

      let sentCount = 0;
      const reasons: string[] = [];
      for (const to of staffEmails) {
        const r = await sendMail(admin, { to, subject, text, html });
        if (r.sent) sentCount++;
        else if (r.reason) reasons.push(r.reason);
      }

      await admin.from("audit_logs").insert({
        user_id: user.id,
        action: "support.email_notified",
        entity_type: "support_ticket",
        entity_id: ticket.id,
        details: { kind, recipients: staffEmails.length, sent: sentCount, reasons: [...new Set(reasons)] },
      });

      return jsonResponse({ sent: sentCount > 0, recipients: staffEmails.length, sent_count: sentCount });
    }

    // --- reply/status: powiadom zgłaszającego ---------------------------------
    const { data: ownerData, error: ownerError } = await admin.auth.admin.getUserById(ticket.user_id);
    if (ownerError) throw ownerError;
    const email = ownerData?.user?.email;
    if (!email) return jsonResponse({ sent: false, reason: "owner_no_email" });

    const statusLabel = STATUS_LABEL[String(body?.status ?? ticket.status)] ?? String(ticket.status);
    const vars = { subject: ticket.subject, status: statusLabel };

    const tpl = await renderTemplate(admin, kind === "status" ? "support_status" : "support_reply", vars);
    const subject = tpl?.subject ?? `[Helpdesk] Zgłoszenie: ${ticket.subject}`;
    const text = tpl?.text ?? (kind === "status"
      ? `Status Twojego zgłoszenia „${ticket.subject}” został zmieniony na: ${statusLabel}.\n\n`
        + `Zaloguj się do panelu i otwórz sekcję Pomoc, aby zobaczyć szczegóły.`
      : `Otrzymałeś nową odpowiedź obsługi w zgłoszeniu „${ticket.subject}”.\n\n`
        + `Zaloguj się do panelu i otwórz sekcję Pomoc, aby przeczytać i odpowiedzieć.`);
    const html = tpl?.html;

    const result = await sendMail(admin, { to: email, subject, text, html });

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

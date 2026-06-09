// Powiadomienia e-mail (SMTP) dla modułów: subskrypcje, RODO, konta, ogłoszenia.
// Jedna funkcja z rejestrem zdarzeń — każde ma: wymagane uprawnienie (guard),
// serwerowe ustalenie adresata(ów) (klient nie podaje dowolnych adresów) oraz
// edytowalny szablon z public.email_templates (fallback inline). Best-effort.

import { corsPreflight, jsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { sendMail } from "../_shared/smtpMailer.ts";
import { renderTemplate, type RenderedEmail } from "../_shared/emailTemplate.ts";

type AdminClient = ReturnType<typeof createServiceClient>;

type Event =
  | "subscription_granted"
  | "subscription_revoked"
  | "data_request_status"
  | "account_status"
  | "announcement_published";

const PERMISSION: Record<Event, string> = {
  subscription_granted: "subscriptions.manage",
  subscription_revoked: "subscriptions.manage",
  data_request_status: "compliance.manage",
  account_status: "users.status.update",
  announcement_published: "announcements.manage",
};

const DATA_REQUEST_TYPE: Record<string, string> = { export: "Eksport danych", erasure: "Usunięcie danych" };
const DATA_REQUEST_STATUS: Record<string, string> = {
  pending: "Oczekuje", processing: "W realizacji", completed: "Zrealizowany", rejected: "Odrzucony",
};

const MAX_BROADCAST = 200;

async function emailOf(admin: AdminClient, userId: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

async function emailsOf(admin: AdminClient, userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds)].slice(0, MAX_BROADCAST);
  const out: string[] = [];
  for (const id of ids) {
    const email = await emailOf(admin, id);
    if (email) out.push(email);
  }
  return [...new Set(out)];
}

/** Adresaci ogłoszenia wg jego audience (all / role / group), z limitem MAX_BROADCAST. */
async function announcementRecipients(admin: AdminClient, ann: {
  audience: string; target_roles: string[] | null; target_group_ids: string[] | null;
}): Promise<string[]> {
  if (ann.audience === "all") {
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: MAX_BROADCAST });
    return (data?.users ?? []).map((u) => u.email).filter((e): e is string => !!e);
  }
  if (ann.audience === "role" && (ann.target_roles?.length ?? 0) > 0) {
    const { data } = await admin.from("user_roles").select("user_id").in("role", ann.target_roles!);
    return emailsOf(admin, (data ?? []).map((r) => r.user_id));
  }
  if (ann.audience === "group" && (ann.target_group_ids?.length ?? 0) > 0) {
    const { data } = await admin.from("user_groups").select("user_id").in("group_id", ann.target_group_ids!);
    return emailsOf(admin, (data ?? []).map((r) => r.user_id));
  }
  return [];
}

/** Zwraca treść z szablonu lub fallback inline. */
async function compose(admin: AdminClient, code: string, vars: Record<string, string>, fallback: RenderedEmail): Promise<RenderedEmail> {
  return (await renderTemplate(admin, code, vars)) ?? fallback;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight();

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const caller = createCallerClient(authHeader);
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return jsonResponse({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const event = String(body?.event ?? "") as Event;
    if (!(event in PERMISSION)) return jsonResponse({ error: "Nieznane zdarzenie" }, 400);

    const { data: allowed } = await caller.rpc("has_permission", { _user_id: user.id, _permission: PERMISSION[event] });
    if (allowed !== true) return jsonResponse({ error: "Forbidden" }, 403);

    const admin = createServiceClient();
    let recipients: string[] = [];
    let email: RenderedEmail;

    if (event === "subscription_granted" || event === "subscription_revoked") {
      const userId = String(body?.user_id ?? "");
      const plan = String(body?.plan ?? "");
      if (!userId) return jsonResponse({ error: "user_id wymagane" }, 400);
      const to = await emailOf(admin, userId);
      recipients = to ? [to] : [];
      email = event === "subscription_granted"
        ? await compose(admin, "subscription_granted", { plan }, {
            subject: "Plan został przyznany",
            text: `Przyznano Ci plan: ${plan}. Zaloguj się do panelu, aby zobaczyć szczegóły.`,
          })
        : await compose(admin, "subscription_revoked", { plan }, {
            subject: "Plan został odebrany",
            text: `Twój plan ${plan} został odebrany. W razie pytań skontaktuj się z obsługą.`,
          });
    } else if (event === "data_request_status") {
      const requestId = String(body?.request_id ?? "");
      if (!requestId) return jsonResponse({ error: "request_id wymagane" }, 400);
      const { data: dr } = await admin.from("data_requests").select("user_id, type, status").eq("id", requestId).maybeSingle();
      if (!dr) return jsonResponse({ error: "Wniosek nie istnieje" }, 404);
      const to = await emailOf(admin, dr.user_id);
      recipients = to ? [to] : [];
      const typeLabel = DATA_REQUEST_TYPE[String(dr.type)] ?? String(dr.type);
      const statusLabel = DATA_REQUEST_STATUS[String(dr.status)] ?? String(dr.status);
      email = await compose(admin, "data_request_status", { type: typeLabel, status: statusLabel }, {
        subject: "Aktualizacja wniosku RODO",
        text: `Status Twojego wniosku (${typeLabel}) został zmieniony na: ${statusLabel}.`,
      });
    } else if (event === "account_status") {
      const userId = String(body?.user_id ?? "");
      const status = String(body?.status ?? "");
      if (!userId) return jsonResponse({ error: "user_id wymagane" }, 400);
      const to = await emailOf(admin, userId);
      recipients = to ? [to] : [];
      email = status === "active"
        ? await compose(admin, "account_activated", {}, {
            subject: "Twoje konto zostało aktywowane",
            text: "Twoje konto zostało aktywowane. Możesz się teraz zalogować.",
          })
        : await compose(admin, "account_deactivated", {}, {
            subject: "Twoje konto zostało dezaktywowane",
            text: "Twoje konto zostało dezaktywowane. Skontaktuj się z administratorem.",
          });
    } else { // announcement_published
      const announcementId = String(body?.announcement_id ?? "");
      if (!announcementId) return jsonResponse({ error: "announcement_id wymagane" }, 400);
      const { data: ann } = await admin
        .from("announcements")
        .select("title, body, audience, target_roles, target_group_ids, is_active")
        .eq("id", announcementId)
        .maybeSingle();
      if (!ann) return jsonResponse({ error: "Ogłoszenie nie istnieje" }, 404);
      if (ann.is_active !== true) return jsonResponse({ sent: false, reason: "announcement_inactive" });
      recipients = await announcementRecipients(admin, ann);
      email = await compose(admin, "announcement_published", { title: ann.title, body: ann.body ?? "" }, {
        subject: `[Ogłoszenie] ${ann.title}`,
        text: `${ann.title}\n\n${ann.body ?? ""}`,
      });
    }

    let sentCount = 0;
    const reasons: string[] = [];
    for (const to of recipients) {
      const r = await sendMail(admin, { to, subject: email.subject, text: email.text, html: email.html });
      if (r.sent) sentCount++;
      else if (r.reason) reasons.push(r.reason);
    }

    await admin.from("audit_logs").insert({
      user_id: user.id,
      action: "module.email_notified",
      entity_type: "email",
      entity_id: event,
      details: { event, recipients: recipients.length, sent: sentCount, reasons: [...new Set(reasons)] },
    });

    return jsonResponse({ sent: sentCount > 0, recipients: recipients.length, sent_count: sentCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    return jsonResponse({ sent: false, reason: message }, 500);
  }
});

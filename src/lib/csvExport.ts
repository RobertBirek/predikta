import type { AdminUser } from "./adminUsersApi";

function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
) {
  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportUsersToCsv(users: AdminUser[]) {
  const headers = ["Email", "Imię", "Nazwisko", "Role", "Status", "Grupy", "Firma", "Telefon", "Data rejestracji"];

  const rows = users.map((u) => [
    u.email,
    u.profile?.first_name || "",
    u.profile?.last_name || "",
    u.roles.join(", "),
    u.profile?.deleted_at ? "Usunięty" : u.profile?.account_status || "",
    u.groups.map((g) => g.name).join(", "),
    u.profile?.company_name || "",
    u.profile?.phone || "",
    new Date(u.created_at).toLocaleDateString("pl-PL"),
  ]);

  downloadCsv(`uzytkownicy_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportAuditLogsToCsv(
  logs: Array<{
    created_at: string;
    user_id: string | null;
    action: string;
    entity_type?: string | null;
    entity_id?: string | null;
    ip_address?: string | null;
    details?: unknown;
  }>,
) {
  const headers = ["Data", "User ID", "Akcja", "Encja", "Entity ID", "IP", "Szczegóły"];
  const rows = logs.map((log) => [
    new Date(log.created_at).toLocaleString("pl-PL"),
    log.user_id ?? "System",
    log.action,
    log.entity_type || "",
    log.entity_id || "",
    log.ip_address || "",
    JSON.stringify(log.details ?? {}),
  ]);

  downloadCsv(`audit_log_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportWebhookLogsToCsv(
  logs: Array<{
    created_at: string;
    webhook_id: string;
    event: string;
    response_status: number | null;
    success: boolean;
  }>,
) {
  const headers = ["Data", "Webhook ID", "Event", "Status HTTP", "Sukces"];
  const rows = logs.map((log) => [
    new Date(log.created_at).toLocaleString("pl-PL"),
    log.webhook_id,
    log.event,
    log.response_status ?? "",
    log.success ? "Tak" : "Nie",
  ]);

  downloadCsv(`webhook_logs_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

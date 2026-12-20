import { supabase } from "@/integrations/supabase/client";

export const MASKED_SECRET_VALUE = "********";

export type MaskedSmtpSettings = {
  id: string;
  host: string | null;
  port: number | null;
  username: string | null;
  encryption_type: string | null;
  sender_name: string | null;
  sender_email: string | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
  password_display: string;
};

export type WebhookSafe = {
  id: string;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type MaintenanceStatus = {
  enabled: boolean;
  message?: string;
};

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Brak aktywnej sesji użytkownika.");
  }
  return token;
}

async function requestSecurity(path: string, options: RequestInit = {}) {
  const token = await getAccessToken();
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  const text = await response.text();
  const payload: Record<string, unknown> = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`);
  }
  return payload;
}

function normalizeWebhookEvents(events: unknown): string[] {
  if (!Array.isArray(events)) {
    return [];
  }

  return events.filter((event): event is string => typeof event === "string");
}

export function sanitizeSmtpSettingsRow(row: Record<string, unknown>): MaskedSmtpSettings {
  return {
    id: String(row.id ?? ""),
    host: (row.host as string | null | undefined) ?? null,
    port: (row.port as number | null | undefined) ?? null,
    username: (row.username as string | null | undefined) ?? null,
    encryption_type: (row.encryption_type as string | null | undefined) ?? null,
    sender_name: (row.sender_name as string | null | undefined) ?? null,
    sender_email: (row.sender_email as string | null | undefined) ?? null,
    is_active: Boolean(row.is_active),
    created_at: (row.created_at as string | null | undefined) ?? null,
    updated_at: (row.updated_at as string | null | undefined) ?? null,
    password_display: MASKED_SECRET_VALUE,
  };
}

export function sanitizeWebhookRow(row: Record<string, unknown>): WebhookSafe {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    url: String(row.url ?? ""),
    events: normalizeWebhookEvents(row.events),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function getMaskedSmtpSettings(): Promise<MaskedSmtpSettings | null> {
  const { data, error } = await supabase.from("smtp_settings_safe").select("*").limit(1).maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return sanitizeSmtpSettingsRow(data as Record<string, unknown>);
}

export async function listWebhooks(): Promise<WebhookSafe[]> {
  const { data, error } = await supabase
    .from("webhooks")
    .select("id, name, url, events, is_active, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => sanitizeWebhookRow(row as Record<string, unknown>));
}

export async function getWebhook(webhookId: string): Promise<WebhookSafe | null> {
  const { data, error } = await supabase
    .from("webhooks")
    .select("id, name, url, events, is_active, created_at, updated_at")
    .eq("id", webhookId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return sanitizeWebhookRow(data as Record<string, unknown>);
}

export async function createWebhook(input: {
  name: string;
  url: string;
  secret_ref: string;
  events: string[];
  is_active: boolean;
}): Promise<void> {
  await requestSecurity("/api/security/webhooks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateWebhook(
  webhookId: string,
  input: {
    name: string;
    url: string;
    secret_ref?: string;
    events: string[];
    is_active: boolean;
  },
): Promise<void> {
  await requestSecurity(`/api/security/webhooks/${webhookId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteWebhook(webhookId: string): Promise<void> {
  await requestSecurity(`/api/security/webhooks/${webhookId}`, {
    method: "DELETE",
  });
}

export async function toggleWebhook(webhookId: string, isActive: boolean): Promise<void> {
  await requestSecurity(`/api/security/webhooks/${webhookId}/toggle`, {
    method: "POST",
    body: JSON.stringify({ is_active: isActive }),
  });
}

export async function toggleAuthProvider(providerId: string, isEnabled: boolean): Promise<void> {
  await requestSecurity(`/api/security/auth-providers/${providerId}/toggle`, {
    method: "POST",
    body: JSON.stringify({ is_enabled: isEnabled }),
  });
}

export async function updateMfaSetting(key: string, value: boolean) {
  const { enabled, admins, all } = await requestSecurity("/api/security/mfa", {
    method: "POST",
    body: JSON.stringify({ key, value }),
  });
  if (
    typeof enabled !== "boolean" ||
    typeof admins !== "boolean" ||
    typeof all !== "boolean" ||
    (!enabled && (admins || all))
  ) {
    throw new Error("Nieprawidłowa odpowiedź serwera MFA.");
  }
  return { enabled, admins, all };
}

export async function updateMaintenanceMode(enabled: boolean, message?: string): Promise<void> {
  await requestSecurity("/api/security/maintenance", {
    method: "POST",
    body: JSON.stringify({ enabled, message: message || "" }),
  });
}

export async function getMaintenanceStatus(): Promise<MaintenanceStatus> {
  const response = await fetch("/api/security/maintenance", {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
    },
  });

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as MaintenanceStatus & { error?: unknown }) : { enabled: false };
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`);
  }

  return {
    enabled: payload.enabled === true,
    message: typeof payload.message === "string" ? payload.message : "",
  };
}

export async function toggleRolePermission(role: string, permissionId: string, enabled: boolean): Promise<void> {
  await requestSecurity("/api/security/role-permissions/toggle", {
    method: "POST",
    body: JSON.stringify({ role, permission_id: permissionId, enabled }),
  });
}

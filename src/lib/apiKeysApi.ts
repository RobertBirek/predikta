import { supabase } from "@/integrations/supabase/client";

export type ApiKeyScope = "read" | "write" | "admin";

export type ApiKeySafe = {
  id: string;
  owner_user_id: string;
  name: string;
  key_prefix: string;
  scopes: ApiKeyScope[];
  is_active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ApiKeyMutationResult = {
  api_key: ApiKeySafe;
  secret?: string;
};

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Brak aktywnej sesji użytkownika.");
  return token;
}

async function requestApiKeys<T>(path: string, options: RequestInit = {}): Promise<T> {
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
  const payload = text ? JSON.parse(text) as { error?: unknown } : {};
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`);
  }
  return payload as T;
}

export async function listApiKeys(): Promise<ApiKeySafe[]> {
  const payload = await requestApiKeys<{ api_keys: ApiKeySafe[] }>("/api/api-keys");
  return payload.api_keys;
}

export async function createApiKey(input: {
  name: string;
  scopes: ApiKeyScope[];
  owner_user_id?: string;
  expires_at?: string | null;
}): Promise<ApiKeyMutationResult> {
  return requestApiKeys<ApiKeyMutationResult>("/api/api-keys", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateApiKey(apiKeyId: string, input: {
  name?: string;
  scopes?: ApiKeyScope[];
  is_active?: boolean;
  expires_at?: string | null;
}): Promise<ApiKeyMutationResult> {
  return requestApiKeys<ApiKeyMutationResult>(`/api/api-keys/${apiKeyId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function rotateApiKey(apiKeyId: string): Promise<ApiKeyMutationResult> {
  return requestApiKeys<ApiKeyMutationResult>(`/api/api-keys/${apiKeyId}/rotate`, {
    method: "POST",
  });
}

export async function revokeApiKey(apiKeyId: string): Promise<ApiKeyMutationResult> {
  return requestApiKeys<ApiKeyMutationResult>(`/api/api-keys/${apiKeyId}`, {
    method: "DELETE",
  });
}

export async function verifyApiKey(apiKey: string): Promise<{
  valid: boolean;
  key_id?: string;
  owner_user_id?: string;
  key_prefix?: string;
  scopes?: ApiKeyScope[];
}> {
  const response = await fetch("/api/api-keys/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: apiKey }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Błąd API (${response.status})`);
  }
  return payload;
}

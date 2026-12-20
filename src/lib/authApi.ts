import { supabase } from "@/integrations/supabase/client";

type AuthSession = {
  access_token: string;
  refresh_token: string;
};

type AuthApiResponse<T> = T & {
  session?: AuthSession | null;
};

export async function requestAuthApi<T>(
  path: string,
  body: Record<string, unknown>,
  token?: string,
): Promise<AuthApiResponse<T>> {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as AuthApiResponse<T> & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "Nie udało się wykonać operacji uwierzytelniania.");
  }

  return payload;
}

async function storeSession(session: AuthSession | null | undefined): Promise<void> {
  if (!session) {
    return;
  }

  const { error } = await supabase.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });

  if (error) {
    throw error;
  }
}

export async function loginViaApi(input: { email: string; password: string }) {
  const payload = await requestAuthApi<{ user: { id: string } | null }>("login", input);
  await storeSession(payload.session);
  return payload;
}

export async function registerViaApi(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  ageConfirmed: boolean;
  birthDate: string;
  origin?: string;
  acceptedLegalDocuments?: Array<{ document_key: string; version: string; accepted_at?: string }>;
}) {
  const payload = await requestAuthApi<{ user: { id: string } | null }>("register", {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    password: input.password,
    ageConfirmed: input.ageConfirmed,
    birthDate: input.birthDate,
    origin: input.origin,
    acceptedLegalDocuments: input.acceptedLegalDocuments ?? [],
  });
  await storeSession(payload.session);
  return payload;
}

export async function forgotPasswordViaApi(input: { email: string; redirectTo?: string }) {
  return requestAuthApi<{ success: true }>("forgot-password", input);
}

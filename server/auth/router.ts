import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { isAdult } from "../../src/lib/adult";
import { z } from "zod";

import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

import { readLimitedJsonBody } from "../api/body";
import { ApiError, toApiError } from "../backups/errors";
import { parseBearerToken } from "../backups/utils";
import { applyCorsHeaders } from "../bootstrap/cors";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";
import type { BootstrapRuntimeConfig } from "../bootstrap/types";
import { claimRateLimit } from "../lib/rateLimit";
import { writeRateLimitExceededResponse } from "../lib/rateLimitResponse";
import { getRequestIp } from "../lib/requestIp";

type AuthProfileState = {
  account_status?: string | null;
  deleted_at?: string | null;
};

function normalizePath(req: IncomingMessage): string {
  return new URL(req.url ?? "/", "http://localhost").pathname;
}

function writeJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  applyCorsHeaders(req, res);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, "validation_error", `Brak pola ${field}.`);
  }
  return value.trim();
}

async function loadRuntimeConfig(): Promise<BootstrapRuntimeConfig> {
  const runtimeConfig = await new RuntimeConfigStore().load();
  if (!runtimeConfig) {
    throw new ApiError(503, "missing_runtime_config", "Brak aktywnej konfiguracji runtime.");
  }
  return runtimeConfig;
}

function createAuthClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.anon_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function createServiceClient(runtimeConfig: BootstrapRuntimeConfig): SupabaseClient {
  return createClient(serverSupabaseUrl(runtimeConfig), runtimeConfig.service_role_key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function readSessionPolicy(config: BootstrapRuntimeConfig, token: string) {
  const client = createClient(serverSupabaseUrl(config), config.anon_key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error, status } = await client.rpc("get_session_policy");
  if (status === 401) throw new ApiError(401, "unauthorized", "Sesja wygasła.");
  if (status === 403) throw new ApiError(403, "forbidden", "Odmowa dostępu.");
  if (
    error ||
    typeof data?.required !== "boolean" ||
    typeof data?.enabled !== "boolean" ||
    typeof data?.verified !== "boolean" ||
    typeof data?.age_required !== "boolean" ||
    (data.required && !data.enabled)
  ) {
    throw new ApiError(503, "policy_unavailable", "Nie udało się sprawdzić wymagań sesji.");
  }
  return data;
}

// API korzystające z service_role musi sprawdzić politykę w kontekście
// podpisanego JWT, zanim przekaże żądanie do modułu wykonującego operację.
export async function requireSessionPolicy(req: IncomingMessage): Promise<void> {
  const token = parseBearerToken(req.headers.authorization);
  if (!token || req.method === "OPTIONS") return;
  const path = normalizePath(req);
  if (
    [
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/forgot-password",
      "/api/auth/confirm-age",
      "/api/auth/contact",
      "/api/auth/newsletter",
      "/api/auth/newsletter/confirm",
      "/api/api-keys/verify",
      "/api/bootstrap/status",
    ].includes(path)
  )
    return;
  const data = await readSessionPolicy(await loadRuntimeConfig(), token);
  if (data.age_required) throw new ApiError(403, "age_confirmation_required", "Potwierdź pełnoletność.");
  if (data.required && !data.verified) throw new ApiError(403, "mfa_required", "Potwierdź sesję kodem TOTP.");
}

function isLoginAllowed(profile: AuthProfileState | null | undefined): boolean {
  return Boolean(profile) && !profile?.deleted_at && profile?.account_status === "active";
}

async function applyAuthRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  runtimeConfig: BootstrapRuntimeConfig,
  bucket: string,
  key: string,
  windowSeconds: number,
  maxRequests: number,
): Promise<boolean> {
  const serviceClient = createServiceClient(runtimeConfig);
  const result = await claimRateLimit(serviceClient, { bucket, key, windowSeconds, maxRequests });
  if (!result.allowed) {
    writeRateLimitExceededResponse(
      req,
      res,
      result.retryAfterSeconds,
      `Zbyt wiele prób. Spróbuj ponownie za ${result.retryAfterSeconds} s.`,
    );
    return false;
  }

  return true;
}

function appBaseUrl(req: IncomingMessage): string {
  if (process.env.NODE_ENV === "production") {
    const configured = process.env.APP_BASE_URL?.trim();
    if (!configured) {
      throw new ApiError(503, "app_base_url_missing", "APP_BASE_URL jest wymagany w production.");
    }
    return configured.replace(/\/+$/, "");
  }

  if (process.env.APP_BASE_URL?.trim()) {
    return process.env.APP_BASE_URL.trim().replace(/\/+$/, "");
  }

  const proto = req.headers["x-forwarded-proto"] ?? "http";
  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost";
  return `${Array.isArray(proto) ? proto[0] : proto}://${Array.isArray(host) ? host[0] : host}`;
}

function appUrl(req: IncomingMessage, relativePath = ""): string {
  const baseUrl = appBaseUrl(req);
  if (!relativePath) {
    return baseUrl;
  }

  return `${baseUrl}${relativePath.startsWith("/") ? relativePath : `/${relativePath}`}`;
}

type PublishedLegalDocument = {
  id: string;
  document_key: string;
  version: string;
  is_required: boolean;
};

type AcceptedLegalDocumentInput = {
  document_key: string;
  version: string;
  accepted_at?: string;
};

function acceptedLegalDocumentsFromBody(body: Record<string, unknown>): AcceptedLegalDocumentInput[] {
  const raw = Array.isArray(body.acceptedLegalDocuments)
    ? body.acceptedLegalDocuments
    : Array.isArray(body.accepted_legal_documents)
      ? body.accepted_legal_documents
      : [];

  return raw
    .filter((item): item is AcceptedLegalDocumentInput => {
      if (!item || typeof item !== "object") {
        return false;
      }

      const candidate = item as Record<string, unknown>;
      return (
        typeof candidate.document_key === "string" &&
        candidate.document_key.trim().length > 0 &&
        typeof candidate.version === "string" &&
        candidate.version.trim().length > 0
      );
    })
    .map((item) => ({
      document_key: item.document_key.trim(),
      version: item.version.trim(),
      ...(typeof item.accepted_at === "string" && item.accepted_at.trim()
        ? { accepted_at: item.accepted_at.trim() }
        : {}),
    }));
}

async function loadRequiredLegalDocuments(serviceClient: SupabaseClient): Promise<PublishedLegalDocument[]> {
  const { data, error } = await serviceClient
    .from("legal_documents")
    .select("id, document_key, version, is_required, published_at, status")
    .eq("status", "published")
    .order("published_at", { ascending: false });

  if (error) {
    throw new ApiError(500, "legal_documents_read_failed", error.message);
  }

  const latestByKey = new Map<string, PublishedLegalDocument>();
  for (const row of (data ?? []) as Array<PublishedLegalDocument & { published_at: string | null }>) {
    if (!latestByKey.has(row.document_key)) {
      latestByKey.set(row.document_key, row);
    }
  }

  return [...latestByKey.values()].filter((row) => row.is_required);
}

function validateAcceptedLegalDocuments(
  requiredDocuments: PublishedLegalDocument[],
  acceptedDocuments: AcceptedLegalDocumentInput[],
): void {
  if (requiredDocuments.length === 0) {
    return;
  }

  if (acceptedDocuments.length !== requiredDocuments.length) {
    throw new ApiError(400, "legal_documents_not_accepted", "Musisz zaakceptować aktualne wersje dokumentów prawnych.");
  }

  const acceptedByKey = new Map(acceptedDocuments.map((doc) => [doc.document_key, doc]));
  for (const requiredDocument of requiredDocuments) {
    const acceptedDocument = acceptedByKey.get(requiredDocument.document_key);
    if (!acceptedDocument || acceptedDocument.version !== requiredDocument.version) {
      throw new ApiError(
        400,
        "legal_documents_not_accepted",
        "Musisz zaakceptować aktualne wersje dokumentów prawnych.",
      );
    }
  }
}

async function storeLegalDocumentAcceptances(
  req: IncomingMessage,
  serviceClient: SupabaseClient,
  userId: string,
  acceptedDocuments: AcceptedLegalDocumentInput[],
  requiredDocuments: PublishedLegalDocument[],
): Promise<void> {
  if (requiredDocuments.length === 0) {
    return;
  }

  const acceptedByKey = new Map(acceptedDocuments.map((doc) => [doc.document_key, doc]));
  const now = new Date().toISOString();
  const rows = requiredDocuments.map((document) => {
    const acceptedDocument = acceptedByKey.get(document.document_key);
    return {
      user_id: userId,
      document_id: document.id,
      document_key: document.document_key,
      version: document.version,
      accepted_at: acceptedDocument?.accepted_at ?? now,
      accepted_ip: getRequestIp(req),
      user_agent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
    };
  });

  const { error } = await serviceClient.from("legal_document_acceptances").upsert(rows, {
    onConflict: "user_id,document_key,version",
  });

  if (error) {
    throw new ApiError(500, "legal_document_acceptance_write_failed", error.message);
  }
}

async function storeRegistrationAgeAttestation(
  req: IncomingMessage,
  serviceClient: SupabaseClient,
  userId: string,
): Promise<void> {
  const requestIp = getRequestIp(req);
  const { error } = await serviceClient.from("registration_age_attestations").insert({
    user_id: userId,
    attested_at: new Date().toISOString(),
    attested_ip: requestIp === "unknown" ? null : requestIp,
    user_agent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  });

  if (error) {
    throw new ApiError(500, "age_attestation_write_failed", error.message);
  }
}

async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const runtimeConfig = await loadRuntimeConfig();
  if (!(await applyAuthRateLimit(req, res, runtimeConfig, "auth.login", `ip:${getRequestIp(req)}`, 600, 5))) {
    return;
  }

  const body = await readLimitedJsonBody(req);
  const email = requiredString(body.email, "email");
  const password = requiredString(body.password, "password");

  const authClient = createAuthClient(runtimeConfig);
  const serviceClient = createServiceClient(runtimeConfig);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data.user || !data.session) {
    throw new ApiError(401, "login_failed", error?.message ?? "Nie udało się zalogować.");
  }

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("account_status, deleted_at")
    .eq("user_id", data.user.id)
    .single();
  if (profileError) {
    throw new ApiError(400, "profile_lookup_failed", profileError.message);
  }

  if (!isLoginAllowed(profile)) {
    await authClient.auth.signOut();
    throw new ApiError(403, "account_inactive", "Twoje konto nie jest aktywne. Skontaktuj się z administratorem.");
  }

  writeJson(req, res, 200, { user: data.user, session: data.session });
}

async function handleRegister(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const runtimeConfig = await loadRuntimeConfig();
  if (!(await applyAuthRateLimit(req, res, runtimeConfig, "auth.register", `ip:${getRequestIp(req)}`, 3600, 3))) {
    return;
  }

  const body = await readLimitedJsonBody(req);
  const email = requiredString(body.email, "email");
  const password = requiredString(body.password, "password");
  const firstName = requiredString(body.firstName ?? body.first_name, "firstName");
  const lastName = requiredString(body.lastName ?? body.last_name, "lastName");
  const acceptedLegalDocuments = acceptedLegalDocumentsFromBody(body as Record<string, unknown>);

  const authClient = createAuthClient(runtimeConfig);
  const serviceClient = createServiceClient(runtimeConfig);
  const requiredLegalDocuments = await loadRequiredLegalDocuments(serviceClient);
  validateAcceptedLegalDocuments(requiredLegalDocuments, acceptedLegalDocuments);
  if (body.ageConfirmed !== true || !isAdult(body.birthDate)) {
    throw new ApiError(400, "age_confirmation_required", "Potwierdź, że masz ukończone 18 lat.");
  }

  const { data, error } = await authClient.auth.signUp({
    email,
    password,
    options: {
      data: {
        first_name: firstName,
        last_name: lastName,
        accepted_legal_documents: acceptedLegalDocuments,
      },
      emailRedirectTo: appUrl(req),
    },
  });

  if (error) {
    throw new ApiError(400, "register_failed", error.message);
  }

  if (data.user) {
    await storeLegalDocumentAcceptances(
      req,
      serviceClient,
      data.user.id,
      acceptedLegalDocuments,
      requiredLegalDocuments,
    );
    await storeRegistrationAgeAttestation(req, serviceClient, data.user.id);
  }

  writeJson(req, res, 200, { user: data.user, session: data.session });
}

async function handleForgotPassword(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const runtimeConfig = await loadRuntimeConfig();
  if (
    !(await applyAuthRateLimit(req, res, runtimeConfig, "auth.forgot_password", `ip:${getRequestIp(req)}`, 3600, 3))
  ) {
    return;
  }

  const body = await readLimitedJsonBody(req);
  const email = requiredString(body.email, "email");

  const authClient = createAuthClient(runtimeConfig);
  const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo: appUrl(req, "/reset-password") });
  if (error) {
    throw new ApiError(400, "forgot_password_failed", error.message);
  }

  writeJson(req, res, 200, { success: true });
}

async function handleConfirmAge(req: IncomingMessage, res: ServerResponse) {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) throw new ApiError(401, "unauthorized", "Wymagane logowanie.");
  const config = await loadRuntimeConfig();
  const { data, error } = await createAuthClient(config).auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, "unauthorized", "Sesja wygasła.");
  if (!(await applyAuthRateLimit(req, res, config, "auth.confirm_age", data.user.id, 600, 5))) return;
  const body = await readLimitedJsonBody(req);
  if (body.ageConfirmed !== true || !isAdult(body.birthDate)) {
    throw new ApiError(400, "age_confirmation_required", "Potwierdź, że masz ukończone 18 lat.");
  }
  const policy = await readSessionPolicy(config, token);
  if (!policy.age_required) return writeJson(req, res, 200, { ok: true });
  const result = await createServiceClient(config)
    .from("registration_age_attestations")
    .upsert({ user_id: data.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
  if (result.error) {
    throw new ApiError(503, "age_attestation_write_failed", "Nie udało się potwierdzić wieku.");
  }
  writeJson(req, res, 200, { ok: true });
}

async function requireErasureMfa(service: SupabaseClient, auth: SupabaseClient["auth"], token: string, user: User) {
  // process_account_erasure only admits super_admin, so either policy applies.
  const keys = ["mfa_enforced_for_all", "mfa_enforced_for_admins"];
  const unavailable = new ApiError(503, "mfa_unavailable", "Nie udało się sprawdzić wymagań MFA.");
  const { data: settings, error } = await service.from("app_settings").select("key, value").in("key", keys);
  if (
    error ||
    !Array.isArray(settings) ||
    settings.length !== keys.length ||
    !keys.every((key) => settings.some((row) => row?.key === key)) ||
    settings.some((row) => !keys.includes(row?.key) || ![true, false, "true", "false"].includes(row.value))
  ) {
    throw unavailable;
  }
  if (!settings.some(({ value }) => value === true || value === "true")) return;

  const required = new ApiError(403, "mfa_required", "Wymagane potwierdzenie sesji kodem TOTP.");
  if (!user.factors?.some((factor) => factor.factor_type === "totp" && factor.status === "verified")) {
    throw required;
  }
  const assurance = await auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (assurance.error || !assurance.data) throw unavailable;
  if (assurance.data.currentLevel !== "aal2") throw required;
}

async function handleErasure(req: IncomingMessage, res: ServerResponse) {
  const token = parseBearerToken(req.headers.authorization);
  if (!token) throw new ApiError(401, "unauthorized", "Wymagane logowanie.");
  const body = await readLimitedJsonBody(req);
  const rid = requiredString(body.requestId, "requestId");
  if (body.confirm !== true || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(rid)) {
    throw new ApiError(400, "validation_error", "Wymagane potwierdzenie i identyfikator wniosku.");
  }
  const config = await loadRuntimeConfig();
  const { auth } = createAuthClient(config);
  const { data, error } = await auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, "unauthorized", "Sesja wygasła.");
  const actor = data.user.id;
  const service = createServiceClient(config);
  await requireErasureMfa(service, auth, token, data.user);
  const prepare = await service.rpc("process_account_erasure", { actor, rid, finalize: false });
  if (prepare.error?.code === "42501") {
    throw new ApiError(403, "forbidden", "Brak uprawnień lub niedostępny wniosek.");
  }
  if (prepare.error?.code === "23514") {
    throw new ApiError(409, "storage_review", "Przed usunięciem konta zweryfikuj własność plików współdzielonych.");
  }
  const plan = prepare.data;
  if (prepare.error || typeof plan?.user_id !== "string" || !Array.isArray(plan.avatars)) {
    throw new ApiError(500, "erasure_failed", "Nie udało się przygotować usunięcia konta.");
  }
  // Only delete paths returned by the authorized DB operation, never from the HTTP body.
  const paths: string[] = plan.avatars;
  if (
    paths.some(
      (path) =>
        typeof path !== "string" ||
        !path.startsWith(`${plan.user_id}/`) ||
        path.split("/").some((part) => !part || part === "." || part === ".."),
    )
  ) {
    throw new ApiError(409, "storage_review", "Pliki wymagają ręcznej weryfikacji.");
  }
  for (let i = 0; i < paths.length; i += 100) {
    const result = await service.storage.from("avatars").remove(paths.slice(i, i + 100));
    if (result.error) throw new ApiError(502, "storage_failed", "Nie usunięto wszystkich awatarów. Ponów operację.");
  }
  const result = await service.rpc("process_account_erasure", { actor, rid, finalize: true });
  if (result.error || result.data?.erased !== true) {
    throw new ApiError(
      409,
      "erasure_incomplete",
      "Nie zakończono usuwania. Sprawdź pozostałe pliki i powiązania konta.",
    );
  }
  writeJson(req, res, 200, { erased: true });
}

const emailAddress = z.string().trim().max(254).email().toLowerCase();
const messageSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailAddress.or(z.literal("")),
  subject: z.string().trim().max(200).default(""),
  message: z.string().trim().min(1).max(10000),
});

async function handlePublicForm(req: IncomingMessage, res: ServerResponse, path: string) {
  const config = await loadRuntimeConfig();
  if (!(await applyAuthRateLimit(req, res, config, path, `ip:${getRequestIp(req)}`, 600, 10))) return;
  const body = await readLimitedJsonBody(req);
  const db = createServiceClient(config);
  const invalid = new ApiError(400, "invalid_form", "Sprawdź dane formularza lub link potwierdzający.");
  const failed = new ApiError(503, "submission_failed", "Nie udało się zapisać zgłoszenia.");
  if (path === "/api/auth/contact") {
    const form = messageSchema.safeParse(body);
    if (!form.success) throw invalid;
    const { error } = await db.from("contact_submissions").insert(form.data);
    if (error) throw failed;
  } else if (path === "/api/auth/newsletter") {
    const email = emailAddress.safeParse(body.email);
    if (!email.success) throw invalid;
    const base = process.env.APP_BASE_URL?.trim();
    if (!base || !/^https?:\/\//i.test(base)) throw failed;
    const { error } = await db.rpc("request_newsletter", {
      _email: email.data,
      _token: randomUUID(),
      _origin: new URL(base).origin,
    });
    if (error) throw failed;
  } else {
    const token = z.string().uuid().safeParse(body.token);
    if (!token.success) throw invalid;
    const { data, error } = await db.rpc("confirm_newsletter", { _token: token.data });
    if (error) throw failed;
    if (data !== true) throw invalid;
  }
  writeJson(req, res, 200, { ok: true });
}

export async function handleAuthApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = normalizePath(req);
  if (!path.startsWith("/api/auth")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    writeJson(req, res, 200, { ok: true });
    return true;
  }

  try {
    if (
      req.method === "POST" &&
      ["/api/auth/newsletter", "/api/auth/newsletter/confirm", "/api/auth/contact"].includes(path)
    ) {
      await handlePublicForm(req, res, path);
      return true;
    }

    if (req.method === "POST" && path === "/api/auth/erase-account") {
      await handleErasure(req, res);
      return true;
    }

    if (req.method === "POST" && path === "/api/auth/confirm-age") {
      await handleConfirmAge(req, res);
      return true;
    }

    if (req.method === "POST" && path === "/api/auth/login") {
      await handleLogin(req, res);
      return true;
    }

    if (req.method === "POST" && path === "/api/auth/register") {
      await handleRegister(req, res);
      return true;
    }

    if (req.method === "POST" && path === "/api/auth/forgot-password") {
      await handleForgotPassword(req, res);
      return true;
    }

    writeJson(req, res, 404, { error: "Nie znaleziono endpointu auth.", code: "not_found" });
    return true;
  } catch (error: unknown) {
    const apiError = toApiError(error);
    writeJson(req, res, apiError.status, {
      error: apiError.message,
      code: apiError.code,
    });
    return true;
  }
}

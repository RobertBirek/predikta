import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockClaimRateLimit = vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
const mockReadLimitedJsonBody = vi.fn();
const mockSignUp = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockCreateClient = vi.fn();

vi.mock("../../../server/lib/rateLimit", () => ({
  claimRateLimit: (...args: unknown[]) => mockClaimRateLimit(...args),
}));

vi.mock("../../../server/api/body", () => ({
  readLimitedJsonBody: (...args: unknown[]) => mockReadLimitedJsonBody(...args),
}));

vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: "seed_default",
      supabase_url: "https://example.supabase.co",
      anon_key: "anon-key",
      service_role_key: "service-role-key",
      schema_version: "1",
    });
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { handleAuthApiRequest } from "../../../server/auth/router";

function createReq(path: string, body?: Record<string, unknown>): IncomingMessage {
  return {
    method: "POST",
    url: path,
    headers: {
      origin: "https://malicious.example",
      "user-agent": "Vitest",
    },
    socket: { remoteAddress: "127.0.0.1" },
    body,
  } as unknown as IncomingMessage;
}

function createRes() {
  let body = "";
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === "string" ? value : value ? value.toString("utf8") : "";
      return undefined;
    }),
  } as unknown as ServerResponse;

  return { res, getBody: () => body };
}

function createThenableResult<T>(result: T) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.order = vi.fn(() => Promise.resolve(result));
  chain.limit = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(() => Promise.resolve(result));
  chain.upsert = vi.fn(() => Promise.resolve(result));
  chain.insert = vi.fn(() => Promise.resolve(result));
  return chain;
}

function createSupabaseMocks() {
  const legalDocumentsResult = {
    data: [
      {
        id: "terms-1",
        document_key: "terms",
        version: "1.0.0",
        is_required: true,
        status: "published",
        published_at: "2026-06-20T00:00:00.000Z",
      },
      {
        id: "security-1",
        document_key: "security_policy",
        version: "2.0.0",
        is_required: true,
        status: "published",
        published_at: "2026-06-20T00:00:00.000Z",
      },
    ],
    error: null,
  };

  const legalDocumentsQuery = createThenableResult(legalDocumentsResult);
  const legalAcceptancesResult = { data: null, error: null };
  const legalAcceptancesQuery = createThenableResult(legalAcceptancesResult);
  const ageAttestationsResult = { data: null, error: null };
  const ageAttestationsQuery = createThenableResult(ageAttestationsResult);

  const serviceClient = {
    rpc: vi.fn(),
    from: vi.fn((table: string) => {
      if (table === "legal_documents") {
        return legalDocumentsQuery;
      }
      if (table === "legal_document_acceptances") {
        return legalAcceptancesQuery;
      }
      if (table === "registration_age_attestations") {
        return ageAttestationsQuery;
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  const authClient = {
    rpc: vi.fn().mockResolvedValue({
      data: { enabled: true, required: true, verified: false, age_required: true },
      error: null,
    }),
    auth: {
      signUp: mockSignUp,
      resetPasswordForEmail: mockResetPasswordForEmail,
      getUser: vi.fn(),
    },
    from: vi.fn(),
  };

  mockCreateClient.mockImplementation((url: string, key: string) => {
    if (key === "anon-key") {
      return authClient;
    }
    if (key === "service-role-key") {
      return serviceClient;
    }
    throw new Error(`Unexpected key: ${key}`);
  });

  return { authClient, serviceClient, legalDocumentsQuery, legalAcceptancesQuery, ageAttestationsQuery };
}

describe("handleAuthApiRequest security", () => {
  it.each([
    ["2020-01-02", true, 400],
    ["2000-02-29", false, 400],
    ["2001-02-29", true, 400],
    ["2000-02-29", true, 200],
  ] as const)("OAuth: data %s, oświadczenie %s → %s", async (birthDate, ageConfirmed, status) => {
    const { authClient, ageAttestationsQuery } = createSupabaseMocks();
    authClient.auth.getUser.mockResolvedValue({ data: { user: { id: "session-owner" } }, error: null });
    mockReadLimitedJsonBody.mockResolvedValue({ userId: "other", birthDate, ageConfirmed });
    const req = createReq("/api/auth/confirm-age");
    req.headers.authorization = "Bearer oauth-token";
    const { res, getBody } = createRes();
    await handleAuthApiRequest(req, res);
    expect(res.statusCode).toBe(status);
    expect(getBody()).not.toContain(birthDate);
    if (status === 200) {
      expect(authClient.auth.getUser).toHaveBeenCalledWith("oauth-token");
      expect(ageAttestationsQuery.upsert).toHaveBeenCalledWith(
        { user_id: "session-owner" },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
    } else expect(ageAttestationsQuery.upsert).not.toHaveBeenCalled();
  });

  it("odmawia oświadczenia bez zalogowanego użytkownika", async () => {
    const { ageAttestationsQuery } = createSupabaseMocks();
    const { res } = createRes();
    await handleAuthApiRequest(createReq("/api/auth/confirm-age"), res);
    expect(res.statusCode).toBe(401);
    expect(ageAttestationsQuery.upsert).not.toHaveBeenCalled();
  });
  it.each([
    [{ status: 403, error: { code: "42501" } }, 403],
    [{ data: null, error: null }, 503],
    [{ data: { enabled: false, required: false, verified: false, age_required: false }, error: null }, 200],
  ] as const)("OAuth: brak wymogu lub niedostępna polityka nie tworzy zbędnego wpisu: %j", async (result, status) => {
    const { authClient, ageAttestationsQuery } = createSupabaseMocks();
    authClient.auth.getUser.mockResolvedValue({ data: { user: { id: "session-owner" } }, error: null });
    authClient.rpc.mockResolvedValueOnce(result);
    mockReadLimitedJsonBody.mockResolvedValue({ birthDate: "2000-02-29", ageConfirmed: true });
    const req = createReq("/api/auth/confirm-age");
    req.headers.authorization = "Bearer oauth-token";
    const { res } = createRes();
    await handleAuthApiRequest(req, res);
    expect(res.statusCode).toBe(status);
    expect(ageAttestationsQuery.upsert).not.toHaveBeenCalled();
  });
  it("nie potwierdza nieznanego tokenu newslettera", async () => {
    const { serviceClient } = createSupabaseMocks();
    serviceClient.rpc.mockResolvedValue({ data: false, error: null });
    mockReadLimitedJsonBody.mockResolvedValue({ token: crypto.randomUUID() });
    const { res } = createRes();
    await handleAuthApiRequest(createReq("/api/auth/newsletter/confirm"), res);
    expect(res.statusCode).toBe(400);
  });

  it("wysyła do kolejki tylko serwerowy token i nie zwraca go klientowi", async () => {
    const { serviceClient } = createSupabaseMocks();
    serviceClient.rpc.mockResolvedValue({ data: null, error: null });
    mockReadLimitedJsonBody.mockResolvedValue({ email: "Test@example.org", token: "client" });
    vi.stubEnv("APP_BASE_URL", "https://app.example.org");
    const { res, getBody } = createRes();
    await handleAuthApiRequest(createReq("/api/auth/newsletter"), res);
    vi.unstubAllEnvs();
    expect(res.statusCode).toBe(200);
    expect(serviceClient.rpc).toHaveBeenCalledWith("request_newsletter", {
      _token: expect.stringMatching(/^[0-9a-f-]{36}$/),
      _email: "test@example.org",
      _origin: "https://app.example.org",
    });
    expect(JSON.parse(getBody())).toEqual({ ok: true });
  });
  const totp = { factor_type: "totp", status: "verified" };
  const admins = { key: "mfa_enforced_for_admins", value: "true" };
  const all = { key: "mfa_enforced_for_all", value: true };

  it.each([
    { settings: [admins, { ...all, value: false }], level: "aal1", factors: [totp], status: 403 },
    { settings: [all, { ...admins, value: false }], level: "aal1", factors: [totp], status: 403 },
    { settings: [all, admins], level: "aal2", factors: [{ ...totp, status: "unverified" }], status: 403 },
    { settings: [admins, all], level: "aal2", factors: [{ ...totp, factor_type: "phone" }], status: 403 },
    { settings: [admins, all], level: null, factors: [totp], status: 403 },
    { settings: [all, admins], level: "error", factors: [totp], status: 503 },
    { settings: null, level: "aal2", factors: [totp], status: 503 },
    { settings: [{ ...all, value: "invalid" }], level: "aal1", factors: [], status: 503 },
    { settings: [], level: "aal1", factors: [], status: 503 },
    { settings: [{ ...admins, value: false }], level: "aal1", factors: [], status: 503 },
    { settings: [admins, all], level: "aal2", factors: [totp], status: 200 },
    {
      settings: [
        { ...admins, value: "false" },
        { ...all, value: false },
      ],
      level: "aal1",
      factors: [totp],
      status: 200,
    },
  ])("erasure MFA: $settings, $level, $factors → $status", async ({ settings, level, factors, status }) => {
    const req = createReq("/api/auth/erase-account");
    req.headers.authorization = "Bearer actor-token";
    mockReadLimitedJsonBody.mockResolvedValue({
      requestId: "00000000-0000-4000-8000-000000000001",
      confirm: true,
      aal: "aal2",
    });
    const getAuthenticatorAssuranceLevel = vi.fn().mockResolvedValue({
      data: { currentLevel: level === "error" ? "aal2" : level, nextLevel: "aal2" },
      error: level === "error" ? new Error("unavailable") : null,
    });
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { user_id: "owner", avatars: ["owner/avatar.webp"] } })
      .mockResolvedValueOnce({ data: { erased: true } });
    const remove = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "actor", factors } } }),
        mfa: { getAuthenticatorAssuranceLevel },
      },
      from: () => ({
        select: () => ({
          in: async () => ({
            data: settings,
            error: settings ? null : new Error("unavailable"),
          }),
        }),
      }),
      rpc,
      storage: { from: () => ({ remove }) },
    });
    const { res, getBody } = createRes();
    await handleAuthApiRequest(req, res);
    expect(res.statusCode).toBe(status);
    expect(rpc).toHaveBeenCalledTimes(status === 200 ? 2 : 0);
    expect(remove).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    if (status !== 200) expect(JSON.parse(getBody()).code).toBe(status === 403 ? "mfa_required" : "mfa_unavailable");
    if (status === 200 && level === "aal2") expect(getAuthenticatorAssuranceLevel).toHaveBeenCalledWith("actor-token");
  });

  it.each(["denied", "storage", "success"])(
    "erasure uses the verified actor and request only: %s",
    async (scenario) => {
      const requestId = "00000000-0000-4000-8000-000000000001";
      const req = createReq("/api/auth/erase-account");
      req.headers.authorization = "Bearer session";
      mockReadLimitedJsonBody.mockResolvedValue({ requestId, confirm: true, userId: "forged" });
      const rpc = vi
        .fn()
        .mockResolvedValueOnce(
          scenario === "denied"
            ? { error: { code: "42501" } }
            : { data: { user_id: "owner", avatars: ["owner/avatar.webp"] } },
        )
        .mockResolvedValueOnce({ data: { erased: true } });
      const remove = vi.fn().mockResolvedValue({ error: scenario === "storage" ? new Error("failed") : null });
      mockCreateClient.mockReturnValue({
        auth: { getUser: async () => ({ data: { user: { id: "actor" } } }) },
        from: () => ({
          select: () => ({
            in: async () => ({
              data: [
                { ...admins, value: false },
                { ...all, value: false },
              ],
              error: null,
            }),
          }),
        }),
        rpc,
        storage: { from: () => ({ remove }) },
      });
      const { res } = createRes();
      await handleAuthApiRequest(req, res);
      expect(rpc).toHaveBeenNthCalledWith(1, "process_account_erasure", {
        actor: "actor",
        rid: requestId,
        finalize: false,
      });
      expect(remove).toHaveBeenCalledTimes(scenario === "denied" ? 0 : 1);
      expect(rpc).toHaveBeenCalledTimes(scenario === "success" ? 2 : 1);
      expect(res.statusCode).toBe(scenario === "success" ? 200 : scenario === "denied" ? 403 : 502);
    },
  );
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_BASE_URL", "https://app.example.com");
    mockReadLimitedJsonBody.mockReset();
    mockSignUp.mockReset();
    mockResetPasswordForEmail.mockReset();
    mockCreateClient.mockReset();
  });

  it("rejects register when required legal documents are missing", async () => {
    createSupabaseMocks();
    mockReadLimitedJsonBody.mockResolvedValue({
      email: "jan@example.com",
      password: "secret",
      firstName: "Jan",
      lastName: "Kowalski",
      origin: "https://malicious.example/register",
      acceptedLegalDocuments: [{ document_key: "terms", version: "1.0.0" }],
    });

    const req = createReq("/api/auth/register");
    const { res, getBody } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(getBody())).toMatchObject({
      code: "legal_documents_not_accepted",
    });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("rejects register without an age confirmation before creating a user", async () => {
    createSupabaseMocks();
    mockReadLimitedJsonBody.mockResolvedValue({
      email: "jan@example.com",
      password: "secret",
      firstName: "Jan",
      lastName: "Kowalski",
      acceptedLegalDocuments: [
        { document_key: "terms", version: "1.0.0" },
        { document_key: "security_policy", version: "2.0.0" },
      ],
    });

    const req = createReq("/api/auth/register");
    const { res, getBody } = createRes();

    await handleAuthApiRequest(req, res);

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(getBody())).toMatchObject({ code: "age_confirmation_required" });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it.each([undefined, "2020-01-01", "2001-02-29"])(
    "odrzuca nieprawidłową datę lub niepełnoletność: %s",
    async (birthDate) => {
      mockSignUp.mockResolvedValue({ data: { user: null }, error: null });
      createSupabaseMocks();
      mockReadLimitedJsonBody.mockResolvedValue({
        email: "jan@example.org",
        firstName: "Jan",
        lastName: "Test",
        password: "unused",
        ageConfirmed: true,
        birthDate,
        acceptedLegalDocuments: [
          { document_key: "terms", version: "1.0.0" },
          { document_key: "security_policy", version: "2.0.0" },
        ],
      });
      const { res } = createRes();
      await handleAuthApiRequest(createReq("/api/auth/register"), res);
      expect(res.statusCode).toBe(400);
      expect(mockSignUp).not.toHaveBeenCalled();
    },
  );

  it("stores legal acceptances and uses the server base url on register", async () => {
    const { legalAcceptancesQuery, ageAttestationsQuery } = createSupabaseMocks();
    mockSignUp.mockResolvedValue({
      data: {
        user: { id: "user-1" },
        session: null,
      },
      error: null,
    });
    mockReadLimitedJsonBody.mockResolvedValue({
      email: "jan@example.com",
      password: "secret",
      firstName: "Jan",
      lastName: "Kowalski",
      ageConfirmed: true,
      birthDate: "2000-02-29",
      origin: "https://malicious.example/register",
      acceptedLegalDocuments: [
        { document_key: "terms", version: "1.0.0", accepted_at: "2026-06-20T00:00:00.000Z" },
        { document_key: "security_policy", version: "2.0.0", accepted_at: "2026-06-20T00:00:00.000Z" },
      ],
    });

    const req = createReq("/api/auth/register");
    const { res } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "jan@example.com",
        password: "secret",
        options: expect.objectContaining({
          emailRedirectTo: "https://app.example.com",
        }),
      }),
    );
    expect(legalAcceptancesQuery.upsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          user_id: "user-1",
          document_key: "terms",
          version: "1.0.0",
          user_agent: "Vitest",
          accepted_ip: "127.0.0.1",
        }),
        expect.objectContaining({
          user_id: "user-1",
          document_key: "security_policy",
          version: "2.0.0",
          user_agent: "Vitest",
          accepted_ip: "127.0.0.1",
        }),
      ]),
      { onConflict: "user_id,document_key,version" },
    );
    expect(ageAttestationsQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: "user-1",
        attested_ip: "127.0.0.1",
        user_agent: "Vitest",
      }),
    );
  });

  it("uses the server reset-password url regardless of client redirectTo", async () => {
    createSupabaseMocks();
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
    mockReadLimitedJsonBody.mockResolvedValue({
      email: "jan@example.com",
      redirectTo: "https://malicious.example/reset-password",
    });

    const req = createReq("/api/auth/forgot-password");
    const { res } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(mockResetPasswordForEmail).toHaveBeenCalledWith("jan@example.com", {
      redirectTo: "https://app.example.com/reset-password",
    });
  });
});

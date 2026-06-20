import type { IncomingMessage, ServerResponse } from 'node:http';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockClaimRateLimit = vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
const mockReadLimitedJsonBody = vi.fn();
const mockSignUp = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockCreateClient = vi.fn();

vi.mock('../../../server/lib/rateLimit', () => ({
  claimRateLimit: (...args: unknown[]) => mockClaimRateLimit(...args),
}));

vi.mock('../../../server/api/body', () => ({
  readLimitedJsonBody: (...args: unknown[]) => mockReadLimitedJsonBody(...args),
}));

vi.mock('../../../server/bootstrap/runtime-config-store', () => ({
  RuntimeConfigStore: class {
    load = vi.fn().mockResolvedValue({
      initialized_at: new Date().toISOString(),
      initialization_mode: 'seed_default',
      supabase_url: 'https://example.supabase.co',
      anon_key: 'anon-key',
      service_role_key: 'service-role-key',
      schema_version: '1',
    });
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { handleAuthApiRequest } from '../../../server/auth/router';

function createReq(path: string, body?: Record<string, unknown>): IncomingMessage {
  return {
    method: 'POST',
    url: path,
    headers: {
      origin: 'https://malicious.example',
      'user-agent': 'Vitest',
    },
    socket: { remoteAddress: '127.0.0.1' },
    body,
  } as unknown as IncomingMessage;
}

function createRes() {
  let body = '';
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === 'string' ? value : value ? value.toString('utf8') : '';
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
        id: 'terms-1',
        document_key: 'terms',
        version: '1.0.0',
        is_required: true,
        status: 'published',
        published_at: '2026-06-20T00:00:00.000Z',
      },
      {
        id: 'security-1',
        document_key: 'security_policy',
        version: '2.0.0',
        is_required: true,
        status: 'published',
        published_at: '2026-06-20T00:00:00.000Z',
      },
    ],
    error: null,
  };

  const legalDocumentsQuery = createThenableResult(legalDocumentsResult);
  const legalAcceptancesResult = { data: null, error: null };
  const legalAcceptancesQuery = createThenableResult(legalAcceptancesResult);

  const serviceClient = {
    rpc: vi.fn(),
    from: vi.fn((table: string) => {
      if (table === 'legal_documents') {
        return legalDocumentsQuery;
      }
      if (table === 'legal_document_acceptances') {
        return legalAcceptancesQuery;
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  const authClient = {
    auth: {
      signUp: mockSignUp,
      resetPasswordForEmail: mockResetPasswordForEmail,
      getUser: vi.fn(),
    },
    from: vi.fn(),
  };

  mockCreateClient.mockImplementation((url: string, key: string) => {
    if (key === 'anon-key') {
      return authClient;
    }
    if (key === 'service-role-key') {
      return serviceClient;
    }
    throw new Error(`Unexpected key: ${key}`);
  });

  return { authClient, serviceClient, legalDocumentsQuery, legalAcceptancesQuery };
}

describe('handleAuthApiRequest security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('APP_BASE_URL', 'https://app.example.com');
    mockReadLimitedJsonBody.mockReset();
    mockSignUp.mockReset();
    mockResetPasswordForEmail.mockReset();
    mockCreateClient.mockReset();
  });

  it('rejects register when required legal documents are missing', async () => {
    createSupabaseMocks();
    mockReadLimitedJsonBody.mockResolvedValue({
      email: 'jan@example.com',
      password: 'secret',
      firstName: 'Jan',
      lastName: 'Kowalski',
      origin: 'https://malicious.example/register',
      acceptedLegalDocuments: [{ document_key: 'terms', version: '1.0.0' }],
    });

    const req = createReq('/api/auth/register');
    const { res, getBody } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(getBody())).toMatchObject({
      code: 'legal_documents_not_accepted',
    });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('stores legal acceptances and uses the server base url on register', async () => {
    const { legalAcceptancesQuery } = createSupabaseMocks();
    mockSignUp.mockResolvedValue({
      data: {
        user: { id: 'user-1' },
        session: null,
      },
      error: null,
    });
    mockReadLimitedJsonBody.mockResolvedValue({
      email: 'jan@example.com',
      password: 'secret',
      firstName: 'Jan',
      lastName: 'Kowalski',
      origin: 'https://malicious.example/register',
      acceptedLegalDocuments: [
        { document_key: 'terms', version: '1.0.0', accepted_at: '2026-06-20T00:00:00.000Z' },
        { document_key: 'security_policy', version: '2.0.0', accepted_at: '2026-06-20T00:00:00.000Z' },
      ],
    });

    const req = createReq('/api/auth/register');
    const { res } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(mockSignUp).toHaveBeenCalledWith(expect.objectContaining({
      email: 'jan@example.com',
      password: 'secret',
      options: expect.objectContaining({
        emailRedirectTo: 'https://app.example.com',
      }),
    }));
    expect(legalAcceptancesQuery.upsert).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          user_id: 'user-1',
          document_key: 'terms',
          version: '1.0.0',
          user_agent: 'Vitest',
          accepted_ip: '127.0.0.1',
        }),
        expect.objectContaining({
          user_id: 'user-1',
          document_key: 'security_policy',
          version: '2.0.0',
          user_agent: 'Vitest',
          accepted_ip: '127.0.0.1',
        }),
      ]),
      { onConflict: 'user_id,document_key,version' },
    );
  });

  it('uses the server reset-password url regardless of client redirectTo', async () => {
    createSupabaseMocks();
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
    mockReadLimitedJsonBody.mockResolvedValue({
      email: 'jan@example.com',
      redirectTo: 'https://malicious.example/reset-password',
    });

    const req = createReq('/api/auth/forgot-password');
    const { res } = createRes();

    const handled = await handleAuthApiRequest(req, res);

    expect(handled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(mockResetPasswordForEmail).toHaveBeenCalledWith('jan@example.com', {
      redirectTo: 'https://app.example.com/reset-password',
    });
  });
});

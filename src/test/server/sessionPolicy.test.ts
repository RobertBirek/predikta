import type { IncomingMessage, ServerResponse } from "node:http";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), backups: vi.fn(), createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../../../server/bootstrap/runtime-config-store", () => ({
  RuntimeConfigStore: class {
    load = async () => ({ anon_key: "anon", supabase_url: "http://localhost" });
  },
}));
vi.mock("../../../server/backups/router", () => ({ handleBackupsApiRequest: mocks.backups }));
import { handleApiRequest } from "../../../server/api/router";

const policy = { enabled: true, required: true, verified: false, age_required: false };
const req = {
  method: "POST",
  url: "/api/backups/create",
  headers: { authorization: "Bearer session" },
} as IncomingMessage;
const res = { setHeader: vi.fn(), end: vi.fn() } as unknown as ServerResponse;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.createClient.mockReturnValue({ rpc: mocks.rpc });
  mocks.backups.mockResolvedValue(true);
});

it.each([
  [policy, 403],
  [{ ...policy, verified: true, age_required: true }, 403],
  [{ required: false }, 503],
  [null, 503],
] as const)("API odmawia przed uruchomieniem operacji uprzywilejowanej: %j", async (data, status) => {
  mocks.rpc.mockResolvedValue({ data, error: null });
  expect(await handleApiRequest(req, res)).toBe(true);
  expect(res.statusCode).toBe(status);
  expect(mocks.backups).not.toHaveBeenCalled();
});

it("API używa tokenu bieżącej sesji i po AAL2 wywołuje dalsze sprawdzanie uprawnień", async () => {
  mocks.rpc.mockResolvedValue({ data: { ...policy, verified: true }, error: null });
  expect(await handleApiRequest(req, res)).toBe(true);
  expect(mocks.createClient).toHaveBeenCalledWith(
    expect.any(String),
    "anon",
    expect.objectContaining({ global: { headers: { Authorization: "Bearer session" } } }),
  );
  expect(mocks.rpc).toHaveBeenCalledWith("get_session_policy");
  expect(mocks.backups).toHaveBeenCalledOnce();
});

it("API nie traktuje sesji bez AAL ani nagłówka harmonogramu jako potwierdzenia MFA", async () => {
  const denied = { status: 403, error: { code: "42501" }, data: null };
  mocks.rpc.mockResolvedValueOnce(denied);
  await handleApiRequest(req, res);
  expect(res.statusCode).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledOnce();
  mocks.rpc.mockResolvedValueOnce({ data: policy, error: null });
  const headers: IncomingMessage["headers"] = { ...req.headers, "x-draw-trigger": "cron" };
  await handleApiRequest({ method: req.method, url: req.url, headers } as IncomingMessage, res);
  expect(res.statusCode).toBe(403);
  expect(mocks.backups).not.toHaveBeenCalled();
});

it("Edge: ważna tożsamość z AAL1 nie upoważnia do korzystania z service_role", async () => {
  const module = "../../../supabase/functions/_shared/auth.ts";
  const { requireAuthenticatedUser } = await import(module);
  const caller = { auth: { getUser: async () => ({ data: { user: { id: "actor" } } }) }, rpc: mocks.rpc };
  mocks.rpc
    .mockResolvedValueOnce({ data: policy, error: null })
    .mockResolvedValueOnce({ data: { ...policy, verified: true }, error: null })
    .mockResolvedValueOnce({ data: null, error: { code: "missing" } });
  await expect(requireAuthenticatedUser(caller)).rejects.toMatchObject({ status: 403 });
  await expect(requireAuthenticatedUser(caller)).resolves.toEqual({ id: "actor" });
  await expect(requireAuthenticatedUser(caller)).rejects.toMatchObject({ status: 403 });
});

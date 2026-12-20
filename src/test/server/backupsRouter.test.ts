import type { IncomingMessage, ServerResponse } from "node:http";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../server/backups/errors";
import { BackupsService } from "../../../server/backups/service";

const mockReadLimitedJsonBody = vi.fn();
const mockRequireAdminContext = vi.fn();
const mockRequireRestoreDrillWorkerContext = vi.fn();
const mockClaimRateLimit = vi.fn();

vi.mock("../../../server/api/body", () => ({
  readLimitedJsonBody: (...args: unknown[]) => mockReadLimitedJsonBody(...args),
}));

vi.mock("../../../server/backups/auth", () => ({
  requireAdminContext: (...args: unknown[]) => mockRequireAdminContext(...args),
  requireRestoreDrillWorkerContext: (...args: unknown[]) => mockRequireRestoreDrillWorkerContext(...args),
}));

vi.mock("../../../server/lib/rateLimit", () => ({
  claimRateLimit: (...args: unknown[]) => mockClaimRateLimit(...args),
}));

import { handleBackupsApiRequest } from "../../../server/backups/router";

function createReq(path: string, headers: Record<string, string> = {}): IncomingMessage {
  return { method: "POST", url: path, headers } as unknown as IncomingMessage;
}

function createRes(): { res: ServerResponse; getBody: () => string } {
  let body = "";
  const res = {
    statusCode: 0,
    setHeader: vi.fn(),
    end: vi.fn((value?: string | Buffer | null) => {
      body = typeof value === "string" ? value : value ? value.toString("utf8") : "";
    }),
  } as unknown as ServerResponse;

  return { res, getBody: () => body };
}

describe("backups restore drill report route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReadLimitedJsonBody.mockResolvedValue({
      status: "succeeded",
      run_id: "0123456789abcdef0123456789abcdef",
      backup_id_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      stage: "cleanup",
      duration_ms: 42_000,
      cleanup_result: "success",
    });
    mockClaimRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mockRequireAdminContext.mockRejectedValue(new ApiError(403, "forbidden", "Admin required."));
  });

  it.each([undefined, "wrong-token"])("odrzuca raport workera bez poprawnego tokenu", async (token) => {
    mockRequireRestoreDrillWorkerContext.mockRejectedValue(
      new ApiError(401, "unauthorized", "Nieprawidłowy token restore drill."),
    );
    const { res, getBody } = createRes();

    await handleBackupsApiRequest(
      createReq("/api/backups/drills/report", token ? { "x-restore-drill-token": token } : {}),
      res,
    );

    expect(res.statusCode).toBe(401);
    expect(JSON.parse(getBody())).toMatchObject({ code: "unauthorized" });
    expect(mockRequireAdminContext).not.toHaveBeenCalled();
  });

  it("przyjmuje raport wyłącznie przez kontekst workera", async () => {
    const serviceClient = {};
    const reportRestoreDrill = vi.spyOn(BackupsService.prototype, "reportRestoreDrill").mockResolvedValue();
    mockRequireRestoreDrillWorkerContext.mockResolvedValue({ serviceClient });
    const { res, getBody } = createRes();

    await handleBackupsApiRequest(
      createReq("/api/backups/drills/report", { "x-restore-drill-token": "correct-token" }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(getBody())).toEqual({ success: true });
    expect(mockRequireAdminContext).not.toHaveBeenCalled();
    expect(reportRestoreDrill).toHaveBeenCalledWith({
      status: "succeeded",
      runId: "0123456789abcdef0123456789abcdef",
      backupIdHash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      stage: "cleanup",
      durationMs: 42_000,
      cleanupResult: "success",
      serviceClient,
    });
  });

  it("nadal wymaga administratora dla pozostałych endpointów backupu", async () => {
    mockRequireAdminContext.mockRejectedValue(new ApiError(401, "unauthorized", "Brak tokenu autoryzacji."));
    const { res, getBody } = createRes();

    await handleBackupsApiRequest(createReq("/api/backups/create"), res);

    expect(res.statusCode).toBe(401);
    expect(JSON.parse(getBody())).toMatchObject({ code: "unauthorized" });
    expect(mockRequireRestoreDrillWorkerContext).not.toHaveBeenCalled();
  });
});

describe("backups create route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClaimRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mockRequireAdminContext.mockResolvedValue({
      userId: "00000000-0000-4000-8000-000000000001",
      appVersion: "test",
      currentSchemaVersion: "20260822000000",
      serviceClient: {},
    });
  });

  it("przekazuje scratch full restore profile do tworzenia backupu", async () => {
    mockReadLimitedJsonBody.mockResolvedValue({ restore_profile: "scratch_full_v1" });
    const createBackup = vi.spyOn(BackupsService.prototype, "createBackup").mockResolvedValue({ backup: {} as never });
    const { res } = createRes();

    await handleBackupsApiRequest(createReq("/api/backups/create"), res);

    expect(res.statusCode).toBe(200);
    expect(createBackup).toHaveBeenCalledWith(
      expect.objectContaining({ restoreProfile: "scratch_full_v1" }),
      expect.anything(),
    );
  });

  it("odrzuca nieznany restore profile przed utworzeniem backupu", async () => {
    mockReadLimitedJsonBody.mockResolvedValue({ restore_profile: "unsupported_v1" });
    const createBackup = vi.spyOn(BackupsService.prototype, "createBackup").mockResolvedValue({ backup: {} as never });
    const { res, getBody } = createRes();

    await handleBackupsApiRequest(createReq("/api/backups/create"), res);

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(getBody())).toMatchObject({ code: "invalid_restore_profile" });
    expect(createBackup).not.toHaveBeenCalled();
  });

  it("domyslnie przekazuje runtime live profile, gdy pole jest pominiete", async () => {
    mockReadLimitedJsonBody.mockResolvedValue({});
    const createBackup = vi.spyOn(BackupsService.prototype, "createBackup").mockResolvedValue({ backup: {} as never });
    const { res } = createRes();

    await handleBackupsApiRequest(createReq("/api/backups/create"), res);

    expect(res.statusCode).toBe(200);
    expect(createBackup).toHaveBeenCalledWith(
      expect.objectContaining({ restoreProfile: "runtime_live_v1" }),
      expect.anything(),
    );
  });
  it("ręczne żądanie nie oznaczy kopii jako utworzonej przez harmonogram", async () => {
    mockReadLimitedJsonBody.mockResolvedValue({ source_kind: "scheduled" });
    const createBackup = vi.spyOn(BackupsService.prototype, "createBackup").mockResolvedValue({ backup: {} as never });
    const { res } = createRes();
    await handleBackupsApiRequest(createReq("/api/backups/create"), res);
    expect(res.statusCode).toBe(403);
    expect(createBackup).not.toHaveBeenCalled();
  });
});

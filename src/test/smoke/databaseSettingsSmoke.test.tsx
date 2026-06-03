import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DatabaseSettingsPage from "@/pages/admin/settings/DatabaseSettingsPage";

const mockUseUserRole = vi.fn();
const mockListBackups = vi.fn();
const mockListRestoreJobs = vi.fn();
const mockFetchBootstrapStatus = vi.fn();

vi.mock("@/hooks/useUserRole", () => ({
  useUserRole: () => mockUseUserRole(),
}));

vi.mock("@/lib/backupsApi", () => ({
  createBackup: vi.fn(),
  deleteBackup: vi.fn(),
  downloadBackupArchive: vi.fn(),
  getRestoreJob: vi.fn(),
  listRestoreJobs: () => mockListRestoreJobs(),
  listBackups: () => mockListBackups(),
  setDefaultBackup: vi.fn(),
  startRestore: vi.fn(),
  startRestoreFromUpload: vi.fn(),
  uploadBackupArchive: vi.fn(),
}));

vi.mock("@/lib/bootstrapApi", () => ({
  fetchBootstrapStatus: () => mockFetchBootstrapStatus(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(),
    },
  },
}));

describe("DatabaseSettingsPage smoke", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchBootstrapStatus.mockResolvedValue({
      status: "ready",
      active_connection: {
        supabase_url: "https://example.supabase.co",
        initialized_at: "2026-06-02T09:00:00.000Z",
      },
    });
    mockListRestoreJobs.mockResolvedValue({ jobs: [] });
  });

  it("pokazuje zwykłemu adminowi tylko read-only przegląd połączenia", async () => {
    mockUseUserRole.mockReturnValue({
      isSuperAdmin: false,
      loading: false,
    });
    mockListBackups.mockResolvedValue({ backups: [] });

    render(<DatabaseSettingsPage />);

    await waitFor(() => expect(screen.getByText("Przegląd")).toBeInTheDocument());
    expect(screen.getByText(/backup i restore wymagają roli super_admin/i)).toBeInTheDocument();
    expect(screen.queryByText("Kopie zapasowe")).toBeNull();
    expect(screen.queryByText("Przywracanie")).toBeNull();
    expect(screen.queryByText("Migracja")).toBeNull();
    expect(screen.queryByText("Utwórz backup")).toBeNull();
    expect(screen.queryByText("Załaduj seed")).toBeNull();
  });

  it("pokazuje backup i restore dla super_admin bez zakładki migracji", async () => {
    mockUseUserRole.mockReturnValue({
      isSuperAdmin: true,
      loading: false,
    });
    mockListBackups.mockResolvedValue({ backups: [] });

    render(<DatabaseSettingsPage />);

    await waitFor(() => expect(screen.getByText("Kopie zapasowe")).toBeInTheDocument());
    expect(screen.getByText("Przywracanie")).toBeInTheDocument();
    expect(screen.queryByText("Migracja")).toBeNull();
    expect(screen.getAllByText("Utwórz backup").length).toBeGreaterThan(0);
  });
});

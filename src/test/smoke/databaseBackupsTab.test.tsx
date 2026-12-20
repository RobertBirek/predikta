import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DatabaseBackupsTab } from "@/pages/admin/settings/database/DatabaseBackupsTab";

vi.mock("@/pages/admin/settings/database/BackupDetailsSheet", () => ({
  BackupDetailsSheet: ({ backup, onRestore }: { backup: { id: string } | null; onRestore: (id: string) => void }) => {
    if (!backup) return null;

    return (
      <button type="button" onClick={() => onRestore(backup.id)}>
        Przywróć z tego backupu
      </button>
    );
  },
}));

vi.mock("@/features/shared/ui/ConfirmDialog", () => ({
  ConfirmDialog: ({
    open,
    title,
    confirmLabel,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    confirmLabel?: string;
    onConfirm: () => void | Promise<void>;
  }) => {
    if (!open) return null;

    return (
      <div role="dialog" aria-label={title}>
        <p>{title}</p>
        <button
          type="button"
          onClick={() => {
            void onConfirm();
          }}
        >
          {confirmLabel ?? "Potwierdź"}
        </button>
      </div>
    );
  },
}));

const backup = {
  id: "backup-1",
  name: "runtime-backup.tar.gz",
  created_at: "2026-06-02T09:00:00.000Z",
  size_bytes: 1024,
  app_version: "1.0.0",
  db_schema_version: "2026.06.02",
  compatibility: "compatible" as const,
  is_default_template: false,
};

describe("DatabaseBackupsTab", () => {
  it("blokuje usunięcie aktywnego szablonu", () => {
    render(
      <DatabaseBackupsTab
        backups={[{ ...backup, is_default_template: true }]}
        loading={false}
        onExport={vi.fn()}
        exporting={false}
        onDownload={vi.fn()}
        onDelete={vi.fn()}
        onRestore={vi.fn()}
      />,
    );
    expect(screen.getByTitle("Usuń")).toBeDisabled();
  });
  it("wymaga potwierdzenia przed restore z panelu szczegółów backupu", async () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);

    render(
      <DatabaseBackupsTab
        backups={[backup]}
        loading={false}
        onExport={vi.fn()}
        exporting={false}
        onDownload={vi.fn()}
        onDelete={vi.fn()}
        onRestore={onRestore}
      />,
    );

    fireEvent.click(screen.getByText("runtime-backup.tar.gz"));
    fireEvent.click(await screen.findByRole("button", { name: /przywróć z tego backupu/i }));

    expect(onRestore).not.toHaveBeenCalled();
    expect(await screen.findByText("Przywrócić dane z backupu?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Przywróć" }));

    await waitFor(() => {
      expect(onRestore).toHaveBeenCalledTimes(1);
    });
    expect(onRestore).toHaveBeenCalledWith("backup-1");
  });
});

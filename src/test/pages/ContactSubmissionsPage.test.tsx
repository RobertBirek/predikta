import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContactSubmissionsPage from "@/pages/admin/ContactSubmissionsPage";
import { markAsRead } from "@/features/contact/api";

const stub = vi.hoisted(() => ({
  permission: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/hooks/useHasPermission", () => ({ useHasPermission: stub.permission }));
vi.mock("@/features/shared/helpers/messages", () => ({ notify: stub }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ order: async () => ({ data: [{ id: "a", is_read: false, created_at: "2026-01-01" }] }) }),
      update: stub.update,
    }),
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  stub.permission.mockImplementation((code) => ({ allowed: code === "settings.manage" }));
  stub.update.mockReturnValue({ eq: stub.eq });
});
const action = "Oznacz jako przeczytane";
it("sam odczyt ukrywa akcję", async () => {
  stub.permission.mockReturnValue({ allowed: false });
  render(
    <MemoryRouter>
      <ContactSubmissionsPage />
    </MemoryRouter>,
  );
  await screen.findByText("Nowe");
  expect(screen.queryByRole("button", { name: action })).toBeNull();
  expect(stub.update).not.toHaveBeenCalled();
});
const row = { id: "a", is_read: true };
it.each([
  { name: "odmowa", data: null, error: { message: "denied" } },
  { name: "zero", data: [] },
  { name: "inne ID", data: [{ ...row, id: "b" }] },
  { name: "wiele", data: [row, row] },
  { name: "brak zmiany", data: [{ ...row, is_read: false }] },
  { name: "ok", data: [row] },
])("API i widok — $name", async (result) => {
  stub.eq.mockReturnValue({ ...result, select: async () => result });
  const ok = result.name === "ok";
  if (ok) await expect(markAsRead("a")).resolves.toBeUndefined();
  else await expect(markAsRead("a")).rejects.toBeDefined();
  expect(stub.eq).toHaveBeenCalledWith("id", "a");
  render(
    <MemoryRouter>
      <ContactSubmissionsPage />
    </MemoryRouter>,
  );
  await screen.findByText("Nowe");
  fireEvent.click(screen.getByRole("button", { name: action }));
  await waitFor(() => expect(ok ? stub.success : stub.error).toHaveBeenCalledOnce());
  expect(ok ? stub.error : stub.success).not.toHaveBeenCalled();
  expect(screen.getByText(ok ? "Przeczytane" : "Nowe")).toBeInTheDocument();
});

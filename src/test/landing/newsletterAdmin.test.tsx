import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import NewsletterPage from "@/pages/admin/NewsletterPage";

vi.mock("@/features/shared/ui/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/features/newsletter/api", () => ({
  fetchSubscribers: async () =>
    [
      { id: "1", email: "pending@example.org", is_active: true, is_confirmed: false },
      { id: "2", email: "active@example.org", is_active: true, is_confirmed: true },
      { id: "3", email: "inactive@example.org", is_active: false, is_confirmed: true },
    ].map((row) => ({ ...row, created_at: "2026-01-01" })),
}));

it("pokazuje aktywność dopiero po potwierdzeniu adresu", async () => {
  render(<NewsletterPage />);
  const row = async (email: string) => within((await screen.findByText(email)).closest("tr")!);
  const pending = await row("pending@example.org");
  expect(pending.getByText("Oczekuje na potwierdzenie")).toBeVisible();
  expect(pending.queryByRole("switch", { checked: true })).toBeNull();
  expect((await row("active@example.org")).getByRole("switch")).toBeChecked();
  expect((await row("inactive@example.org")).getByRole("switch")).not.toBeChecked();
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const templatesData = [
  {
    id: "tpl-1",
    name: "Hero Proof Bar",
    description: "Sekcja z WidgetLab",
    section_type: "hero",
    content: { title: "Test" },
    source_widgetlab_asset_id: "sec-1",
    source_widgetlab_slug: "hero-proof-bar",
  },
  {
    id: "tpl-2",
    name: "Features Grid",
    section_type: "features",
    content: {},
    source_widgetlab_asset_id: null,
    source_widgetlab_slug: null,
  },
];

const mockFrom = vi.hoisted(() => {
  const impl = vi.fn((table: string) => ({
    select: vi.fn(() => ({
      order: vi.fn(async () => {
        if (table === "landing_section_templates") {
          return { data: templatesData, error: null };
        }
        return { data: [], error: null };
      }),
    })),
  }));
  return impl;
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mockFrom },
}));

import AddSectionDialog from "@/features/landing/components/AddSectionDialog";

const mockSelect = vi.fn();

describe("AddSectionDialog", () => {
  it("renders the templates tab in the tab list", () => {
    render(
      <AddSectionDialog
        open
        onOpenChange={() => undefined}
        onSelect={mockSelect}
      />,
    );

    expect(screen.getByRole("tab", { name: /Szablony/i })).toBeInTheDocument();
  });

  it("loads templates when templates tab is clicked", async () => {
    const user = userEvent.setup();
    render(
      <AddSectionDialog
        open
        onOpenChange={() => undefined}
        onSelect={mockSelect}
        onSelectTemplate={mockSelect}
      />,
    );

    await user.click(screen.getByRole("tab", { name: /Szablony/i }));

    await waitFor(() => {
      expect(mockFrom).toHaveBeenCalledWith("landing_section_templates");
    });
  });

  it("calls onSelectTemplate when a template is clicked", async () => {
    const handler = vi.fn();
    const user = userEvent.setup();
    render(
      <AddSectionDialog
        open
        onOpenChange={() => undefined}
        onSelect={mockSelect}
        onSelectTemplate={handler}
      />,
    );

    await user.click(screen.getByRole("tab", { name: /Szablony/i }));

    const button = await screen.findByText("Hero Proof Bar");
    await user.click(button.closest("button")!);

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tpl-1", name: "Hero Proof Bar" }),
    );
  });
});

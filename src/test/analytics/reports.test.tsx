import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import PageStatisticsPage from "@/pages/admin/PageStatisticsPage";
import SectionAnalyticsPage from "@/pages/admin/SectionAnalyticsPage";

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://example.invalid", "test", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (...args) => fetch(...args) },
    }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function openReport(Page: typeof PageStatisticsPage) {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Page />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

it("pokazuje łączną liczbę odsłon, kliknięć i unikalnych sesji z bazy, także poza pierwszą stroną", async () => {
  const rows = [
    { page: null, views: 117, clicks: 72, sessions: 39 },
    ...Array.from({ length: 51 }, (_, i) => ({
      page: `/blog/${i}`,
      views: i === 50 ? 17 : 2,
      clicks: i === 50 ? 22 : 1,
      sessions: 2,
    })),
  ];
  vi.stubGlobal("fetch", async (input: string) => {
    const params = new URL(input).searchParams;
    const start = Number(params.get("offset") ?? 0);
    return Response.json(rows.slice(start, start + Number(params.get("limit") ?? 51)));
  });
  openReport(PageStatisticsPage);
  expect(await screen.findByText("39")).toBeInTheDocument();
  expect(screen.getByText("117")).toBeInTheDocument();
  expect(screen.getByText("72")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /pokaż więcej/i }));
  expect(await screen.findByText("/blog/50")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /pokaż więcej/i })).not.toBeInTheDocument();
});

it("pobiera do raportu tylko identyfikatory i nazwy sekcji, bez treści i danych dostępowych", async () => {
  const columns = new Set<string>();
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/landing_sections")) {
      columns.add(url.searchParams.get("select") ?? "*");
      return Response.json([{ id: "s", section_type: "test", page: "home" }]);
    }
    return Response.json([{ section_id: "s", views: 12, clicks: 6 }]);
  });
  openReport(SectionAnalyticsPage);
  expect(await screen.findAllByText("12")).toHaveLength(1);
  expect(columns).toEqual(new Set(["id,page,section_type"]));
});

it.each([PageStatisticsPage, SectionAnalyticsPage])(
  "%#: po błędzie pozwala odświeżyć raport i pomija diagnostykę",
  async (Page) => {
    let failed = true;
    vi.stubGlobal("fetch", async (input: string) => {
      if (failed) return Response.json({ message: "private diagnostics" }, { status: 403 });
      if (String(input).includes("landing_sections"))
        return Response.json([{ id: "s", section_type: "hero", page: "home" }]);
      if (String(input).includes("section_counts")) return Response.json([{ section_id: "s", views: 17, clicks: 3 }]);
      return Response.json([
        { page: null, views: 17, clicks: 3, sessions: 6 },
        { page: "/", views: 17, clicks: 3, sessions: 6 },
      ]);
    });
    openReport(Page);
    expect(await screen.findByRole("alert")).not.toHaveTextContent("private diagnostics");
    failed = false;
    fireEvent.click(screen.getByRole("button", { name: /ponów/i }));
    expect(await screen.findByText("17")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  },
);

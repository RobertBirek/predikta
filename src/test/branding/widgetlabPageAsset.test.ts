import { describe, expect, it } from "vitest";

import { mapWidgetLabPageToTemplate } from "@/lib/widgetlabPageTemplateMapper";
import type { WidgetLabExportedAsset } from "@/lib/widgetlabAssetsApi";

describe("mapWidgetLabPageToTemplate", () => {
  it("maps a page export to landing_page_templates payload", () => {
    const exported: WidgetLabExportedAsset = {
      id: "page-1", type: "page", slug: "product-landing", name: "Strona produktowa",
      description: "Pełna strona produktu",
      payload: {
        sections: [
          { section_type: "hero", content: { title: "Produkt X" } },
          { section_type: "features", content: { items: ["A", "B"] } },
        ],
        page_meta: { slug: "product-landing", description: "Pełna strona produktu" },
      },
    };

    expect(mapWidgetLabPageToTemplate(exported)).toMatchObject({
      name: "Strona produktowa",
      slug: "product-landing",
      sections: [{ section_type: "hero" }, { section_type: "features" }],
      source_widgetlab_asset_id: "page-1",
    });
  });

  it("rejects non-page asset types", () => {
    const exported: WidgetLabExportedAsset = {
      id: "s-1", type: "section", slug: "hero", name: "Hero", payload: {},
    };
    expect(() => mapWidgetLabPageToTemplate(exported)).toThrow("nie jest stroną");
  });

  it("handles missing page_meta gracefully", () => {
    const exported: WidgetLabExportedAsset = {
      id: "page-2", type: "page", slug: "minimal", name: "Minimal",
      payload: {},
    };
    const result = mapWidgetLabPageToTemplate(exported);
    expect(result.slug).toBe("minimal");
    expect(result.sections).toEqual([]);
  });
});

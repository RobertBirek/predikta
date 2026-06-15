import { describe, expect, it } from "vitest";

import { mapWidgetLabSectionToTemplate } from "@/lib/widgetlabSectionTemplateMapper";
import type { WidgetLabExportedAsset } from "@/lib/widgetlabAssetsApi";

describe("mapWidgetLabSectionToTemplate", () => {
  it("maps a WidgetLab section export into a landing_section_templates payload", () => {
    const exported: WidgetLabExportedAsset = {
      id: "section-1",
      type: "section",
      slug: "hero-proof-bar",
      name: "Hero Proof Bar",
      description: "Sekcja hero z paskiem statystyk",
      payload: {
        schema_version: "1.0",
        section_type: "hero",
        content: { title: "Buduj panel szybciej", ctaLabel: "Umów demo" },
        admincore_mapping: {
          import_target: "landing_section_template",
          template_name: "Hero Proof Bar",
        },
      },
    };

    expect(mapWidgetLabSectionToTemplate(exported)).toMatchObject({
      name: "Hero Proof Bar",
      section_type: "hero",
      content: { title: "Buduj panel szybciej", ctaLabel: "Umów demo" },
      source_widgetlab_asset_id: "section-1",
      source_widgetlab_slug: "hero-proof-bar",
    });
  });

  it("rejects non-section asset types", () => {
    const exported: WidgetLabExportedAsset = {
      id: "theme-1",
      type: "theme",
      slug: "atelier-ivory",
      name: "Atelier Ivory",
      payload: {},
    };

    expect(() => mapWidgetLabSectionToTemplate(exported)).toThrow("nie jest sekcją");
  });

  it("falls back to exported slug as section_type when payload lacks section_type", () => {
    const exported: WidgetLabExportedAsset = {
      id: "sec-2",
      type: "section",
      slug: "custom-section",
      name: "Custom",
      payload: {
        content: { text: "Hello" },
      },
    };

    expect(mapWidgetLabSectionToTemplate(exported)).toMatchObject({
      section_type: "hero",
      source_widgetlab_asset_id: "sec-2",
    });
  });

  it("handles empty content gracefully", () => {
    const exported: WidgetLabExportedAsset = {
      id: "sec-3",
      type: "section",
      slug: "empty",
      name: "Empty",
      payload: {},
    };

    const result = mapWidgetLabSectionToTemplate(exported);
    expect(result.content).toEqual({});
    expect(result.name).toBe("Empty");
  });

  it("uses template_name from admincore_mapping when available", () => {
    const exported: WidgetLabExportedAsset = {
      id: "sec-4",
      type: "section",
      slug: "cta-bar",
      name: "CTA Bar",
      payload: {
        section_type: "cta",
        admincore_mapping: {
          import_target: "landing_section_template",
          template_name: "Niestandardowy CTA",
        },
      },
    };

    expect(mapWidgetLabSectionToTemplate(exported).name).toBe("Niestandardowy CTA");
  });
});

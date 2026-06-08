import { describe, expect, it } from "vitest";

import { exportedAssetToTheme, type WidgetLabExportedAsset } from "@/lib/widgetlabAssetsApi";

describe("exportedAssetToTheme", () => {
  it("normalizuje wyeksportowany motyw WidgetLab do schematu importera AdminCore", () => {
    const exported: WidgetLabExportedAsset = {
      id: "theme-1",
      type: "theme",
      slug: "atelier-ivory",
      name: "Atelier Ivory",
      payload: {
        name: "Atelier Ivory",
        slug: "atelier-ivory",
        description: "Theme z WidgetLab",
        theme_type: "paired",
        tokens: {
          colors: {
            primary: "#7c3aed",
            background: "#fffaf4",
          },
          dark: {
            colors: {
              primary: "#a78bfa",
              background: "#111827",
            },
          },
        },
      },
    };

    expect(exportedAssetToTheme(exported)).toMatchObject({
      schema_version: "1.1",
      name: "Atelier Ivory",
      slug: "atelier-ivory",
      theme_type: "paired",
      source_type: "widgetlab",
      tokens: {
        colors: {
          primary: "#7c3aed",
          background: "#fffaf4",
        },
      },
    });
  });

  it("ignoruje assety inne niż theme", () => {
    expect(exportedAssetToTheme({
      id: "widget-1",
      type: "widget",
      slug: "alert",
      name: "Alert",
      payload: {},
    })).toBeNull();
  });
});

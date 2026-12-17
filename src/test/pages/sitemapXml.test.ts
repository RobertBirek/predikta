// @vitest-environment jsdom
import { it, expect } from "vitest";
import { sitemapXml } from "../../../server/api/sitemap";

it("publikuje poprawny XML z zakodowanymi segmentami ścieżki i opcjonalną datą", () => {
  const xml = sitemapXml("https://example.test", [
    { slug: "a/b & c", updated_at: null },
    { slug: "drugi", updated_at: "2026-12-17T10:00:00Z" },
  ]);
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelectorAll("url")).toHaveLength(7);
  expect(doc.querySelectorAll("loc")[5].textContent).toBe("https://example.test/blog/a%2Fb%20%26%20c");
  expect(doc.querySelectorAll("lastmod")).toHaveLength(1);
  expect(doc.querySelector("lastmod")?.textContent).toBe("2026-12-17");
});

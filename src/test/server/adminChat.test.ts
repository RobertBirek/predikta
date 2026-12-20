import { expect, it, vi } from "vitest";
import { adminChat, parseFields, textFields } from "@/features/ai-providers/adminChat";
import { invokeAiRuntime } from "@/lib/aiProvidersApi";
vi.mock("@/lib/aiProvidersApi", () => ({ invokeAiRuntime: vi.fn() }));
it.each(["seo", "section", "translation"] as const)("reads output for %s", async (source) => {
  vi.mocked(invokeAiRuntime).mockResolvedValueOnce({ success: true, output: " tekst " });
  expect(await adminChat(source, "abc", true)).toBe("tekst");
  expect(invokeAiRuntime).toHaveBeenCalledWith(
    expect.objectContaining({
      category: "chat",
      input: "abc",
      metadata: { source },
      consent_given: true,
      idempotency_key: expect.any(String),
    }),
  );
});
it("wymaga zgody na przekazanie treści administracyjnych", async () => {
  vi.mocked(invokeAiRuntime).mockClear();
  await expect(adminChat("translation", "treść", false)).rejects.toThrow(/zgod/i);
  expect(invokeAiRuntime).not.toHaveBeenCalled();
});
it("limits changes to known text fields", () => {
  expect(textFields({ ctaLink: { type: "text" }, title: { type: "text" }, items: { type: "array" } })).toEqual([
    "title",
  ]);
  expect(parseFields('{"title":"Test"}', ["title"])).toEqual({ title: "Test" });
  for (const bad of ['{"title":1}', '{"title":"<script>"}', "{}", "[]", "null", "oops", '{"title":"a","link":"x"}'])
    expect(() => parseFields(bad, ["title"])).toThrow();
});

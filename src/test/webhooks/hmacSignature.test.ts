import { describe, expect, it } from "vitest";

import { buildWebhookSignatureHeader, computeWebhookHmac } from "@/lib/webhookHmac";
import {
  buildWebhookSignatureHeader as edgeBuildWebhookSignatureHeader,
  computeWebhookHmac as edgeComputeWebhookHmac,
} from "../../../supabase/functions/_shared/webhookHmac";

async function computeExpectedSignature(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  const hex = Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `sha256=${hex}`;
}

describe("Webhook HMAC signature", () => {
  it("T-19: generuje deterministyczny HMAC-SHA256 dla payload i secret", async () => {
    const payload = '{"event":"user.created"}';
    const secret = "my-secret";

    const expected = await computeExpectedSignature(secret, payload);
    const actual = await computeWebhookHmac(secret, payload);

    expect(actual).toBe(expected);
  });

  it("T-19: header X-Webhook-Signature ma format sha256=<hex>", async () => {
    const header = await buildWebhookSignatureHeader("another-secret", '{"x":1}');

    expect(header).toMatch(/^sha256=[a-f0-9]{64}$/);
  });

  it("T-19: bez secret header nie jest dodawany", async () => {
    await expect(buildWebhookSignatureHeader(null, '{"event":"user.created"}')).resolves.toBeNull();
    await expect(buildWebhookSignatureHeader("   ", '{"event":"user.created"}')).resolves.toBeNull();
  });

  describe("T-19b: parytet implementacji browser ↔ edge function", () => {
    const samples: Array<{ name: string; secret: string; payload: string }> = [
      { name: "prosty payload ASCII", secret: "my-secret", payload: '{"event":"user.created"}' },
      { name: "pusty payload", secret: "secret", payload: "" },
      { name: "znaki UTF-8 (PL/emoji)", secret: "tajny-🔑", payload: '{"msg":"żółć 🚀"}' },
      { name: "długi payload", secret: "k".repeat(64), payload: "x".repeat(4096) },
      { name: "secret z białymi znakami w środku", secret: "a b\tc", payload: '{"a":1,"b":[1,2,3]}' },
    ];

    for (const sample of samples) {
      it(`computeWebhookHmac zgodne dla: ${sample.name}`, async () => {
        const browser = await computeWebhookHmac(sample.secret, sample.payload);
        const edge = await edgeComputeWebhookHmac(sample.secret, sample.payload);
        expect(browser).toBe(edge);
        expect(browser).toMatch(/^sha256=[a-f0-9]{64}$/);
      });

      it(`buildWebhookSignatureHeader zgodne dla: ${sample.name}`, async () => {
        const browser = await buildWebhookSignatureHeader(sample.secret, sample.payload);
        const edge = await edgeBuildWebhookSignatureHeader(sample.secret, sample.payload);
        expect(browser).toBe(edge);
      });
    }

    it("oba helpery zwracają null dla pustego/whitespace secret", async () => {
      for (const secret of [null, undefined, "", "   ", "\t\n"]) {
        const browser = await buildWebhookSignatureHeader(secret as string | null, '{"x":1}');
        const edge = await edgeBuildWebhookSignatureHeader(secret as string | null, '{"x":1}');
        expect(browser).toBeNull();
        expect(edge).toBeNull();
      }
    });
  });
});

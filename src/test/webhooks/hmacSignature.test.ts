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
});

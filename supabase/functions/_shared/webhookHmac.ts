// HMAC-SHA256 helpers for webhook signature header (X-Webhook-Signature).
// Single source of truth shared by edge functions. Keep in sync with
// `src/lib/webhookHmac.ts` (browser-side helper used in tests/UI).

function toHex(input: ArrayBuffer): string {
  return Array.from(new Uint8Array(input))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeWebhookHmac(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return `sha256=${toHex(signature)}`;
}

export async function buildWebhookSignatureHeader(
  secretOrNull: string | null | undefined,
  payload: string,
): Promise<string | null> {
  const secret = typeof secretOrNull === "string" ? secretOrNull.trim() : "";
  if (!secret) {
    return null;
  }
  return computeWebhookHmac(secret, payload);
}

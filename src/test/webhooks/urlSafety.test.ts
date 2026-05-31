import { describe, expect, it } from "vitest";

import { evaluateWebhookUrlSafety } from "../../../supabase/functions/_shared/dispatchWebhook";

describe("Webhook URL SSRF guard", () => {
  it("T-SSRF-01: dopuszcza publiczne adresy https", () => {
    for (const url of [
      "https://hooks.example.com/abc",
      "https://api.partner.io/webhooks?token=1",
      "http://example.test/hook",
      "https://8.8.8.8/notify",
    ]) {
      expect(evaluateWebhookUrlSafety(url).allowed, url).toBe(true);
    }
  });

  it("T-SSRF-02: blokuje loopback i localhost", () => {
    for (const url of ["http://localhost/x", "http://127.0.0.1/x", "https://127.5.5.5/x", "http://[::1]/x"]) {
      expect(evaluateWebhookUrlSafety(url).allowed, url).toBe(false);
    }
  });

  it("T-SSRF-03: blokuje adresy prywatne i link-local (metadata)", () => {
    for (const url of [
      "http://10.0.0.5/x",
      "http://192.168.1.10/x",
      "http://172.16.0.1/x",
      "http://172.31.255.255/x",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.64.0.1/x",
    ]) {
      expect(evaluateWebhookUrlSafety(url).allowed, url).toBe(false);
    }
  });

  it("T-SSRF-04: blokuje wewnętrzne nazwy usług i niedozwolone schematy", () => {
    expect(evaluateWebhookUrlSafety("http://kong:8000/x").allowed).toBe(false); // single-label host
    expect(evaluateWebhookUrlSafety("http://db/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("http://service.internal/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("http://printer.local/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("file:///etc/passwd").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("gopher://x/y").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("not a url").allowed).toBe(false);
  });

  it("T-SSRF-05: blokuje adresy IPv6 prywatne, dopuszcza publiczne", () => {
    expect(evaluateWebhookUrlSafety("http://[fc00::1]/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("http://[fe80::1]/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("http://[::ffff:10.0.0.1]/x").allowed).toBe(false);
    expect(evaluateWebhookUrlSafety("http://[2606:4700:4700::1111]/x").allowed).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { isBlockedIp, validateUrlSyntax } from "@/lib/security/ssrf";
import {
  createIdempotencyKey,
  createUnsubscribeToken,
  maskSecret,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@/lib/security/crypto";
import { buildComplianceFooter, neutralizeCsvCell, sanitizeUntrustedText } from "@/lib/security/sanitize";

describe("Security, SSRF Protection & Compliance Helpers", () => {
  it("blocks private, loopback, link-local, metadata, and IPv6 local addresses", () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("10.0.0.5")).toBe(true);
    expect(isBlockedIp("172.16.10.2")).toBe(true);
    expect(isBlockedIp("192.168.1.1")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("::1")).toBe(true);
    expect(isBlockedIp("fd00::1")).toBe(true);
    expect(isBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
    expect(isBlockedIp("93.184.216.34")).toBe(false);
  });

  it("blocks non-HTTP schemes and dangerous hostnames", () => {
    expect(validateUrlSyntax("file:///etc/passwd").allowed).toBe(false);
    expect(validateUrlSyntax("http://localhost:3000").allowed).toBe(false);
    expect(validateUrlSyntax("http://metadata.google.internal/computeMetadata/v1/").allowed).toBe(false);
    expect(validateUrlSyntax("https://user:pass@example.com").allowed).toBe(false);
    expect(validateUrlSyntax("https://example.com").allowed).toBe(true);
  });

  it("signs and verifies HMAC-SHA256 webhook payloads", () => {
    const payload = JSON.stringify({ event: "outreach.dispatched" });
    const sig = signWebhookPayload(payload, "my-secret");
    expect(verifyWebhookSignature(payload, "my-secret", sig)).toBe(true);
    expect(verifyWebhookSignature(payload, "wrong-secret", sig)).toBe(false);
    expect(maskSecret("sk_live_1234567890abcd")).toBe("sk_l...abcd");
  });

  it("generates deterministic idempotency keys and unsubscribe tokens", () => {
    const a = createIdempotencyKey(["cmp1", "ld1", "email", "HI@EX.COM"]);
    const b = createIdempotencyKey(["cmp1", "ld1", "email", "hi@ex.com"]);
    expect(a).toBe(b);
    expect(createUnsubscribeToken("ld1", "a@b.com")).toHaveLength(24);
  });

  it("sanitizes untrusted HTML, neutralizes CSV injection, and builds compliance footers", () => {
    expect(sanitizeUntrustedText("<script>alert(1)</script>Hello <b>World</b>")).toBe("Hello World");
    expect(neutralizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    const footer = buildComplianceFooter({
      senderName: "Sabhyam",
      senderOrg: "LeadForge",
      physicalAddress: "Gurugram, IN",
      region: "EU_GDPR",
      unsubscribeToken: "abc123",
    });
    expect(footer).toContain("GDPR Art. 6(1)(f)");
    expect(footer).toContain("abc123");
  });
});

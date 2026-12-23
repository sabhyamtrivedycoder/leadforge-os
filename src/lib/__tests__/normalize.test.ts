import { describe, expect, it } from "vitest";
import {
  classifyEmailSyntax,
  findDuplicateLead,
  inferComplianceRegion,
  normalizeDomain,
  normalizePhone,
  tokenSortRatio,
} from "@/lib/engine/normalize";

describe("Normalization & Fuzzy Deduplication", () => {
  it("normalizes URLs and emails to apex domains", () => {
    expect(normalizeDomain("https://www.AcmeCorp.co.uk/about?ref=1")).toBe("acmecorp.co.uk");
    expect(normalizeDomain("john.doe@Sub.Example.COM")).toBe("sub.example.com");
    expect(normalizeDomain("WWW.SITE.IO.")).toBe("site.io");
    expect(normalizeDomain("-")).toBeNull();
  });

  it("classifies email syntax, role inboxes, free webmail, and disposables", () => {
    expect(classifyEmailSyntax("bad-email").status).toBe("syntax_invalid");
    expect(classifyEmailSyntax("temp@mailinator.com").status).toBe("disposable");
    expect(classifyEmailSyntax("owner@gmail.com").status).toBe("free_webmail");
    expect(classifyEmailSyntax("info@acme.io").status).toBe("role_based");
    expect(classifyEmailSyntax("maya@acme.io").status).toBe("unknown");
  });

  it("normalizes phone numbers safely", () => {
    expect(normalizePhone("+91%2098110%2044210")).toBe("+919811044210");
    expect(normalizePhone("123")).toBeNull();
  });

  it("detects exact domain, exact email, and fuzzy company duplicates", () => {
    const existing = [
      { id: "1", company_name: "Acme Solar Solutions Inc", canonical_domain: "acmesolar.io", email: "hi@acmesolar.io" },
    ];
    expect(
      findDuplicateLead({ company_name: "Different", canonical_domain: "https://www.acmesolar.io/x" }, existing)?.reason
    ).toBe("exact_domain");
    expect(
      findDuplicateLead({ company_name: "Different", email: "HI@acmesolar.io" }, existing)?.reason
    ).toBe("exact_email");
    expect(tokenSortRatio("Acme Solar Solutions Pvt Ltd", "Solar Solutions Acme")).toBeGreaterThan(0.95);
    expect(
      findDuplicateLead({ company_name: "Solar Solutions Acme Ltd" }, existing)?.reason
    ).toBe("fuzzy_company_name");
    expect(
      findDuplicateLead({ company_name: "Completely Unrelated Bakery", canonical_domain: "bakery.org" }, existing)
    ).toBeNull();
  });

  it("infers compliance regions accurately", () => {
    expect(inferComplianceRegion("Gurugram, India")).toBe("IN_DPDP");
    expect(inferComplianceRegion("Miami, FL, USA")).toBe("US_CAN_SPAM");
    expect(inferComplianceRegion("Berlin, Germany")).toBe("EU_GDPR");
    expect(inferComplianceRegion("Singapore")).toBe("GLOBAL");
  });
});

import type { ComplianceRegion } from "@/lib/types";

export function sanitizeUntrustedText(input: string | null | undefined, maxLength = 400): string {
  if (!input) return "";
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildComplianceFooter(options: {
  senderName: string;
  senderOrg: string;
  physicalAddress: string;
  region: ComplianceRegion;
  unsubscribeToken: string;
}): string {
  const unsubUrl = `https://localhost:3000/api/suppression?token=${options.unsubscribeToken}`;
  const regionLine =
    options.region === "EU_GDPR"
      ? "Lawful basis: B2B legitimate interest (GDPR Art. 6(1)(f)). Reply STOP to erase or opt out."
      : options.region === "IN_DPDP"
        ? "Contact sourced from public business listings. Withdraw permission anytime under DPDP Act guidelines."
        : "Commercial outreach notice per CAN-SPAM Act.";

  return [
    "---",
    `${options.senderName} | ${options.senderOrg}`,
    options.physicalAddress || "Physical mailing address configured in Settings",
    regionLine,
    `Unsubscribe (RFC 8058 one-click): ${unsubUrl}`,
  ].join("\n");
}

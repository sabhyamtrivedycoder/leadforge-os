import crypto from "node:crypto";

export function createId(prefix = "id"): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function createIdempotencyKey(parts: Array<string | number | null | undefined>): string {
  const normalized = parts.map((p) => String(p ?? "").trim().toLowerCase()).join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function signWebhookPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyWebhookSignature(payload: string, secret: string, signature: string): boolean {
  const expected = signWebhookPayload(payload, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createUnsubscribeToken(leadId: string, email: string): string {
  return crypto
    .createHash("sha256")
    .update(`unsub:${leadId}:${email.toLowerCase()}:leadforge`)
    .digest("hex")
    .slice(0, 24);
}

export function maskSecret(value: string | null | undefined): string {
  if (!value || !value.trim()) return "";
  const trimmed = value.trim();
  if (trimmed.length <= 8) return "********";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

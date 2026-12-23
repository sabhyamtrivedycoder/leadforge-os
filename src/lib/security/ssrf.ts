import dns from "node:dns/promises";
import net from "node:net";

export interface UrlValidationResult {
  allowed: boolean;
  reason?: string;
  normalizedUrl?: string;
  hostname?: string;
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return -1;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidrV4(ip: string, base: string, maskBits: number): boolean {
  const ipNum = ipv4ToInt(ip);
  const baseNum = ipv4ToInt(base);
  if (ipNum < 0 || baseNum < 0) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

export function isBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  if (!cleaned) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const mappedPrefix = "::ffff:";
  if (cleaned.startsWith(mappedPrefix)) {
    return isBlockedIp(cleaned.slice(mappedPrefix.length));
  }

  const version = net.isIP(cleaned);
  if (version === 4) {
    return (
      inCidrV4(cleaned, "0.0.0.0", 8) ||
      inCidrV4(cleaned, "10.0.0.0", 8) ||
      inCidrV4(cleaned, "100.64.0.0", 10) ||
      inCidrV4(cleaned, "127.0.0.0", 8) ||
      inCidrV4(cleaned, "169.254.0.0", 16) ||
      inCidrV4(cleaned, "172.16.0.0", 12) ||
      inCidrV4(cleaned, "192.0.0.0", 24) ||
      inCidrV4(cleaned, "192.0.2.0", 24) ||
      inCidrV4(cleaned, "192.168.0.0", 16) ||
      inCidrV4(cleaned, "198.18.0.0", 15) ||
      inCidrV4(cleaned, "198.51.100.0", 24) ||
      inCidrV4(cleaned, "203.0.113.0", 24) ||
      inCidrV4(cleaned, "224.0.0.0", 4) ||
      inCidrV4(cleaned, "240.0.0.0", 4)
    );
  }

  if (version === 6) {
    if (cleaned === "::1" || cleaned === "::") return true;
    // fc00::/7 Unique local address
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true;
    // fe80::/10 Link-local
    if (
      cleaned.startsWith("fe8") ||
      cleaned.startsWith("fe9") ||
      cleaned.startsWith("fea") ||
      cleaned.startsWith("feb")
    ) {
      return true;
    }
    // Multicast ff00::/8
    if (cleaned.startsWith("ff")) return true;
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.azure.com",
  "169.254.169.254",
]);

export function validateUrlSyntax(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { allowed: false, reason: "Empty URL" };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && !/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { allowed: false, reason: "Malformed URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { allowed: false, reason: `Disallowed protocol: ${parsed.protocol}` };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    return { allowed: false, reason: `Blocked hostname: ${hostname}` };
  }

  if (net.isIP(hostname) && isBlockedIp(hostname)) {
    return { allowed: false, reason: `Blocked private or loopback IP: ${hostname}` };
  }

  if (parsed.username || parsed.password) {
    return { allowed: false, reason: "URL credentials are not allowed" };
  }

  return {
    allowed: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export async function validateSafeRemoteUrl(rawUrl: string): Promise<UrlValidationResult> {
  const syntax = validateUrlSyntax(rawUrl);
  if (!syntax.allowed || !syntax.hostname || !syntax.normalizedUrl) {
    return syntax;
  }

  if (net.isIP(syntax.hostname)) {
    if (isBlockedIp(syntax.hostname)) {
      return { allowed: false, reason: `Blocked IP literal: ${syntax.hostname}` };
    }
    return syntax;
  }

  try {
    const records = await dns.lookup(syntax.hostname, { all: true, verbatim: true });
    if (records.length === 0) {
      return { allowed: false, reason: `DNS resolved no addresses for ${syntax.hostname}` };
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        return {
          allowed: false,
          reason: `DNS resolved to blocked private/loopback IP (${rec.address})`,
        };
      }
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code || "ENOTFOUND";
    return { allowed: false, reason: `DNS lookup failed (${code})` };
  }

  return syntax;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  url: string;
  body: string;
  byteLength: number;
  ttfbMs: number;
  error?: string;
  sslError?: string;
}

export async function safeFetchText(
  rawUrl: string,
  options: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number; userAgent?: string } = {}
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBytes = options.maxBytes ?? 1_500_000;
  const maxRedirects = options.maxRedirects ?? 4;
  const userAgent =
    options.userAgent ?? "LeadForgeOS-AuditBot/1.0 (+https://localhost/leadforge-os; research-audit)";

  let currentUrl = rawUrl;
  const start = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateSafeRemoteUrl(currentUrl);
    if (!check.allowed || !check.normalizedUrl) {
      return {
        ok: false,
        status: 0,
        url: currentUrl,
        body: "",
        byteLength: 0,
        ttfbMs: Date.now() - start,
        error: check.reason || "Blocked by SSRF guard",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(check.normalizedUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        },
      });

      const ttfbMs = Date.now() - start;

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            ok: false,
            status: response.status,
            url: check.normalizedUrl,
            body: "",
            byteLength: 0,
            ttfbMs,
            error: "Redirect without Location header",
          };
        }
        currentUrl = new URL(location, check.normalizedUrl).toString();
        continue;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const text = await response.text();
        const capped = text.slice(0, maxBytes);
        return {
          ok: response.ok,
          status: response.status,
          url: check.normalizedUrl,
          body: capped,
          byteLength: Buffer.byteLength(capped, "utf8"),
          ttfbMs,
        };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          const remaining = maxBytes - total;
          if (remaining <= 0) {
            await reader.cancel();
            break;
          }
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          total += slice.byteLength;
          if (total >= maxBytes) {
            await reader.cancel();
            break;
          }
        }
      }

      const body = Buffer.concat(chunks).toString("utf8");
      return {
        ok: response.ok,
        status: response.status,
        url: check.normalizedUrl,
        body,
        byteLength: total,
        ttfbMs,
      };
    } catch (err) {
      const errorObj = err as Error & { cause?: { code?: string }; code?: string };
      const code = errorObj?.cause?.code || errorObj?.code || errorObj?.name || "FETCH_ERROR";
      const isSsl = /CERT|SSL|TLS|UNABLE_TO_VERIFY/i.test(String(code) + " " + String(errorObj?.message));
      return {
        ok: false,
        status: 0,
        url: check.normalizedUrl,
        body: "",
        byteLength: 0,
        ttfbMs: Date.now() - start,
        error: String(code),
        sslError: isSsl ? String(code) : undefined,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    status: 0,
    url: currentUrl,
    body: "",
    byteLength: 0,
    ttfbMs: Date.now() - start,
    error: "Too many redirects",
  };
}

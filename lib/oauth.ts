import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

/** OAuth 2.0 helpers. Tokens/codes are random; only SHA-256 hashes are stored. */

export function randomToken(prefix: string): string {
  return prefix + randomBytes(32).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newClientId(): string {
  return "museos-client-" + randomBytes(18).toString("base64url");
}

/** Issuer origin, honoring the proxy headers Vercel sets. */
export function originOf(req: NextRequest): string {
  const host =
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const proto =
    req.headers.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export function isValidRedirectUri(uri: string): boolean {
  if (uri.length > 500 || /[#\s]/.test(uri)) return false;
  try {
    const url = new URL(uri);
    if (url.protocol === "https:") return Boolean(url.hostname);
    if (url.protocol === "http:") {
      return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
    }
    return false;
  } catch {
    return false;
  }
}

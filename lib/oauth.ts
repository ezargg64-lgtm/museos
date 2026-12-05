import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

export { isValidRedirectUri, randomToken, sha256Hex } from "./security.mjs";

/** OAuth 2.0 helpers. Tokens/codes are random; only SHA-256 hashes are stored. */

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

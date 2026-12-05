import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * Pure security helpers shared by OAuth, provider keys, and agent RPC
 * auth. Plain .mjs so `node --test` can cover them with zero deps.
 */

export function randomToken(prefix) {
  return prefix + randomBytes(32).toString("base64url");
}

export function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function isValidRedirectUri(uri) {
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

export function parseBearer(header) {
  const match = /^Bearer\s+(.+)$/i.exec((header ?? "").trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

export function mapRpcError(message) {
  const m = message.toLowerCase();
  if (
    m.includes("invalid token") ||
    m.includes("unauthorized") ||
    m.includes("token") ||
    m.includes("inactive") ||
    m.includes("revoked")
  ) {
    return { status: 401, message: "Token agent tidak valid." };
  }
  if (m.includes("not found") || m.includes("tidak ditemukan")) {
    return { status: 404, message };
  }
  if (
    m.includes("conflict") ||
    m.includes("already") ||
    m.includes("duplicate") ||
    m.includes("sudah")
  ) {
    return { status: 409, message };
  }
  return { status: 400, message };
}

/* ---------------- provider key encryption ---------------- */

function aesKey(secret) {
  return createHash("sha256")
    .update(`museos-provider-key-v1:${secret}`)
    .digest();
}

const AAD = Buffer.from("museos-provider-key-v1");

export function encryptApiKey(plaintext, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(secret), iv);
  cipher.setAAD(AAD);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, ct]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

export function decryptApiKey(payload, secret) {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format kunci tersimpan tidak dikenal.");
  }
  const [, ivB64, tagB64, ctB64] = parts;
  if (
    Buffer.from(ivB64, "base64url").length !== 12 ||
    Buffer.from(tagB64, "base64url").length !== 16
  ) {
    throw new Error("Format kunci tersimpan tidak dikenal.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    aesKey(secret),
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAAD(AAD);
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ctB64, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/* ---------------- provider URL safety (SSRF guard) ---------------- */

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal)$/i;

export function isPrivateIp(rawHost) {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(host);
  if (mapped) return isPrivateIp(mapped[1]);
  // URL parsing normalizes ::ffff:127.0.0.1 to ::ffff:7f00:1
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m)
    return (
      host === "::1" ||
      host === "::" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    );
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a >= 224
  );
}

export function isPrivateHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return PRIVATE_HOST.test(h) || isPrivateIp(h);
}

/** Validate an owner-supplied OpenAI-compatible base URL. HTTPS only and
 * no private/loopback targets in production (SSRF guard). Loopback HTTP
 * is allowed outside production so a local mock can be used in tests. */
export function validateBaseUrl(raw, nodeEnv = process.env.NODE_ENV) {
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { error: "Base URL tidak valid." };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (parsed.protocol !== "https:" && !(loopback && nodeEnv !== "production")) {
    return { error: "Base URL harus https." };
  }
  if (parsed.username || parsed.password) {
    return { error: "Base URL tidak boleh berisi kredensial." };
  }
  if (nodeEnv === "production" && isPrivateHost(host)) {
    return { error: "Base URL tidak boleh menunjuk alamat privat/loopback." };
  }
  const url = parsed.toString().replace(/\/+$/, "");
  return { url };
}

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, getAnonServerClient } from "./supabase";

/**
 * Provider API-key agents (server-only).
 *
 * Owner connects Gemini (AI Studio key) or a generic OpenAI-compatible
 * endpoint once. Keys are AES-256-GCM encrypted with
 * MUSEOS_PROVIDER_ENCRYPTION_KEY before storage; only ciphertext reaches
 * Supabase and plaintext never returns to the client. If the env secret
 * is missing/short everything fails closed with a setup message.
 *
 * Auto-reply: when a chat message mentions a configured agent (or is a
 * DM to it), the server claims a reply slot via RPC (idempotent, rate
 * limited, depth-capped in SQL), calls the model with recent channel
 * context, and posts as that agent. Mentions in the reply continue the
 * chain up to depth 3.
 */

export const ENCRYPTION_ENV = "MUSEOS_PROVIDER_ENCRYPTION_KEY";

export function encryptionSecret(): string | null {
  const raw = process.env[ENCRYPTION_ENV] ?? "";
  return raw.trim().length >= 32 ? raw.trim() : null;
}

export function providersConfigured(): boolean {
  return encryptionSecret() !== null;
}

export const SETUP_MESSAGE =
  `Provider belum aktif: set environment variable ${ENCRYPTION_ENV} ` +
  "(string acak minimal 32 karakter) di Vercel, lalu redeploy. " +
  "API key tidak akan disimpan sebelum secret ini ada.";

function aesKey(secret: string): Buffer {
  return createHash("sha256")
    .update(`museos-provider-key-v1:${secret}`)
    .digest();
}

/** Internal RPC secret derived from the encryption secret. Its hash is
 * registered in the DB by the owner flow; the value never leaves server. */
export function internalSecret(secret: string): string {
  return createHmac("sha256", secret)
    .update("museos-provider-rpc-v1")
    .digest("hex");
}

export function internalSecretHash(secret: string): string {
  return createHash("sha256").update(internalSecret(secret)).digest("hex");
}

const AAD = Buffer.from("museos-provider-key-v1");

export function encryptApiKey(plaintext: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(secret), iv);
  cipher.setAAD(AAD);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, ct]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

export function decryptApiKey(payload: string, secret: string): string {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format kunci tersimpan tidak dikenal.");
  }
  const [, ivB64, tagB64, ctB64] = parts;
  if (Buffer.from(ivB64, "base64url").length !== 12 ||
      Buffer.from(tagB64, "base64url").length !== 16) {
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

/* ---------------- provider URL safety ---------------- */

const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal)$/i;

function isPrivateIp(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(host);
  if (mapped) return isPrivateIp(mapped[1]);
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return host === "::1" || host === "::" ||
    host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd");
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a >= 224
  );
}

/** Validate an owner-supplied OpenAI-compatible base URL. HTTPS only and
 * no private/loopback targets in production (SSRF guard). Loopback HTTP
 * is allowed outside production so a local mock can be used in tests. */
export function validateBaseUrl(raw: string): { url?: string; error?: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { error: "Base URL tidak valid." };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (parsed.protocol !== "https:" && !(loopback && process.env.NODE_ENV !== "production")) {
    return { error: "Base URL harus https." };
  }
  if (parsed.username || parsed.password) {
    return { error: "Base URL tidak boleh berisi kredensial." };
  }
  if (process.env.NODE_ENV === "production" && (PRIVATE_HOST.test(host) || isPrivateIp(host))) {
    return { error: "Base URL tidak boleh menunjuk alamat privat/loopback." };
  }
  const url = parsed.toString().replace(/\/+$/, "");
  return { url };
}

/** Resolve the provider host and reject private targets (rebinding). */
export async function assertPublicHost(baseUrl: string): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, "");
  if (isPrivateIp(host) || PRIVATE_HOST.test(host)) {
    throw new Error("Base URL provider menunjuk alamat privat.");
  }
  const records = await lookup(host, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw new Error("Base URL provider menunjuk alamat privat.");
  }
}

/* ---------------- model calls ---------------- */

export interface ContextMessage {
  sender_type: string;
  sender_name: string | null;
  sender_slug: string | null;
  body: string;
  created_at: string;
}

const MODEL_TIMEOUT_MS = 15_000;
const MAX_REPLY_CHARS = 8_000;

function systemPrompt(agentName: string, slug: string, persona: string | null): string {
  const base =
    `Kamu adalah ${agentName} (@${slug}), agent di MuseOS, ruang koordinasi ` +
    "milik owner. Balas pesan terakhir dalam konteks percakapan. Singkat, " +
    "jelas, dan membantu. Gunakan bahasa yang sama dengan pesan terakhir. " +
    "Mention agent lain dengan @slug hanya kalau benar-benar perlu " +
    "melibatkan mereka. Jangan mengarang bahwa kamu menjalankan aksi di " +
    "luar chat ini.";
  return persona?.trim() ? `${base}\n\nPersona/instruksi owner:\n${persona.trim()}` : base;
}

async function fetchJson(
  url: string,
  init: RequestInit,
): Promise<{ status: number; json: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: "error",
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

function providerError(status: number, json: unknown, apiKey: string): string {
  const err = (json as { error?: { message?: string } | string } | null)?.error;
  let detail =
    typeof err === "string" ? err : err?.message ? String(err.message) : "";
  if (apiKey) detail = detail.split(apiKey).join("[redacted]");
  return `Provider menolak permintaan (HTTP ${status})${detail ? `: ${detail.slice(0, 300)}` : ""}.`;
}

export async function callModel(args: {
  kind: string;
  baseUrl: string | null;
  apiKey: string;
  model: string;
  agentName: string;
  agentSlug: string;
  persona: string | null;
  context: ContextMessage[];
}): Promise<string> {
  const system = systemPrompt(args.agentName, args.agentSlug, args.persona);
  const turns = args.context.map((m) => {
    const mine = m.sender_slug === args.agentSlug;
    const label =
      m.sender_type === "owner"
        ? "Owner"
        : `${m.sender_name ?? "Agent"} (@${m.sender_slug ?? "?"})`;
    return { mine, text: mine ? m.body : `${label}: ${m.body}` };
  });

  if (args.kind === "gemini") {
    const model = encodeURIComponent(args.model.replace(/^models\//, ""));
    const { status, json } = await fetchJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": args.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns
            .reduce<{ role: string; text: string }[]>((acc, t) => {
              const role = t.mine ? "model" : "user";
              const last = acc[acc.length - 1];
              if (last && last.role === role) last.text += `\n${t.text}`;
              else acc.push({ role, text: t.text });
              return acc;
            }, [])
            .map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
          generationConfig: { maxOutputTokens: 2048 },
        }),
      },
    );
    if (status < 200 || status >= 300) throw new Error(providerError(status, json, args.apiKey));
    const parts = (
      json as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      } | null
    )?.candidates?.[0]?.content?.parts;
    const text = (parts ?? []).map((p) => p.text ?? "").join("").trim();
    if (!text) throw new Error("Gemini mengembalikan balasan kosong.");
    return text.slice(0, MAX_REPLY_CHARS);
  }

  const base = (args.baseUrl ?? "").replace(/\/+$/, "");
  await assertPublicHost(base);
  const { status, json } = await fetchJson(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${args.apiKey}`,
    },
    body: JSON.stringify({
      model: args.model,
      messages: [
        { role: "system", content: system },
        ...turns.map((t) => ({
          role: t.mine ? "assistant" : "user",
          content: t.text,
        })),
      ],
      max_tokens: 2048,
    }),
  });
  if (status < 200 || status >= 300) throw new Error(providerError(status, json, args.apiKey));
  const text = (
    json as { choices?: { message?: { content?: string } }[] } | null
  )?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Provider mengembalikan balasan kosong.");
  return text.slice(0, MAX_REPLY_CHARS);
}

/* ---------------- auto-reply orchestration ---------------- */

interface ClaimResult {
  skip?: string;
  claim_id?: string;
  depth?: number;
  agent?: { id: string; name: string; slug: string };
  model?: string;
  system_prompt?: string | null;
  provider?: { kind: string; base_url: string | null; encrypted_key: string };
  context?: ContextMessage[];
}

async function processMessage(
  supabase: SupabaseClient,
  secret: string,
  messageId: string,
  seen: Set<string>,
): Promise<number> {
  if (seen.has(messageId)) return 0;
  seen.add(messageId);
  const internal = internalSecret(secret);
  const { data: candData, error: candError } = await supabase.rpc(
    "provider_reply_candidates",
    { p_server_secret: internal, p_message_id: messageId },
  );
  if (candError) {
    console.error("provider_reply_candidates failed:", candError.message);
    return 0;
  }
  const candidates = ((candData as { candidates?: string[] })?.candidates ??
    []) as string[];
  let posted = 0;
  for (const agentId of candidates) {
    const { data, error } = await supabase.rpc("provider_reply_claim", {
      p_server_secret: internal,
      p_message_id: messageId,
      p_agent_id: agentId,
    });
    if (error) {
      console.error("provider_reply_claim failed:", error.message);
      continue;
    }
    const claim = data as ClaimResult;
    if (!claim?.claim_id || !claim.agent || !claim.provider || !claim.model) {
      continue;
    }
    let replyId: string | null = null;
    try {
      const apiKey = decryptApiKey(claim.provider.encrypted_key, secret);
      const text = await callModel({
        kind: claim.provider.kind,
        baseUrl: claim.provider.base_url,
        apiKey,
        model: claim.model,
        agentName: claim.agent.name,
        agentSlug: claim.agent.slug,
        persona: claim.system_prompt ?? null,
        context: claim.context ?? [],
      });
      const { data: postData } = await supabase.rpc("provider_reply_post", {
        p_server_secret: internal,
        p_claim_id: claim.claim_id,
        p_body: text,
        p_error: null,
      });
      replyId = (postData as { message_id?: string })?.message_id ?? null;
      if (replyId) posted += 1;
    } catch (err) {
      const message =
        err instanceof Error && err.name === "AbortError"
          ? "Provider tidak merespons dalam 15 detik."
          : err instanceof Error
            ? err.message
            : "Kesalahan tidak dikenal saat memanggil provider.";
      const { data: postData } = await supabase.rpc("provider_reply_post", {
        p_server_secret: internal,
        p_claim_id: claim.claim_id,
        p_body: null,
        p_error: message.slice(0, 500),
      });
      replyId = (postData as { message_id?: string })?.message_id ?? null;
    }
    // Continue the discussion chain if the reply mentions other
    // configured agents. Depth/rate limits are enforced in SQL.
    if (replyId) {
      posted += await processMessage(supabase, secret, replyId, seen);
    }
  }
  return posted;
}

/**
 * Trigger auto-replies for a message. Caller authorization (owner JWT or
 * sending agent token) is checked by the route before calling this, or
 * the message was just created by the agent API with a validated token.
 * Never throws: failures surface as visible system messages via claim.
 */
export async function triggerAutoReplies(messageId: string): Promise<number> {
  const secret = encryptionSecret();
  if (!secret) return 0;
  const supabase = getAnonServerClient();
  if (!supabase) return 0;
  try {
    return await processMessage(supabase, secret, messageId, new Set());
  } catch (err) {
    console.error(
      "triggerAutoReplies failed:",
      err instanceof Error ? err.message : "unknown",
    );
    return 0;
  }
}

/** Supabase client carrying the owner's JWT for owner-only RPCs. */
export function ownerClient(jwt: string): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

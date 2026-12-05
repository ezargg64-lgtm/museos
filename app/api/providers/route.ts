import { NextResponse, type NextRequest } from "next/server";
import { asString, bearerToken, readJsonBody } from "@/lib/agent-rpc";
import {
  SETUP_MESSAGE,
  encryptApiKey,
  encryptionSecret,
  internalSecretHash,
  ownerClient,
  providersConfigured,
  assertPublicHost,
  validateBaseUrl,
} from "@/lib/providers";

/**
 * Owner-only provider connections. The API key arrives once over HTTPS,
 * is AES-GCM encrypted here, and only ciphertext is stored. Responses
 * contain masked metadata only (name/kind/base_url/last4).
 */

function fail(status: number, error: string) {
  return NextResponse.json(
    { ok: false, error, configured: providersConfigured() },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(req: NextRequest) {
  const jwt = bearerToken(req);
  if (!jwt) return fail(401, "Login owner wajib ada.");
  const supabase = ownerClient(jwt);
  if (!supabase) return fail(500, "Konfigurasi Supabase belum diisi di server.");
  // Keep the internal RPC secret hash in sync with the env secret so
  // auto-reply keeps working after an env rotation + redeploy.
  const secret = encryptionSecret();
  if (secret) {
    await supabase.rpc("provider_register_server_secret", {
      p_secret_hash: internalSecretHash(secret),
    });
  }
  const { data, error } = await supabase.rpc("provider_list");
  if (error) {
    return fail(
      error.message.includes("unauthorized") ? 403 : 400,
      error.message.includes("unauthorized")
        ? "Hanya owner yang bisa melihat provider."
        : `Gagal memuat provider: ${error.message}`,
    );
  }
  return NextResponse.json(
    { ok: true, configured: providersConfigured(), providers: data ?? [] },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const jwt = bearerToken(req);
  if (!jwt) return fail(401, "Login owner wajib ada.");
  const secret = encryptionSecret();
  if (!secret) return fail(503, SETUP_MESSAGE);
  const body = await readJsonBody(req);
  const name = asString(body.name)?.trim();
  const kind = asString(body.kind);
  const apiKey = asString(body.api_key)?.trim();
  if (!name) return fail(400, "Nama provider wajib diisi.");
  if (kind !== "gemini" && kind !== "openai_compatible") {
    return fail(400, "Jenis provider tidak dikenal.");
  }
  if (!apiKey || apiKey.length < 8 || apiKey.length > 500) {
    return fail(400, "API key tidak valid.");
  }
  let baseUrl: string | null = null;
  if (kind === "openai_compatible") {
    const raw = asString(body.base_url);
    if (!raw) return fail(400, "Base URL wajib diisi untuk provider OpenAI-compatible.");
    const checked = validateBaseUrl(raw);
    if (checked.error || !checked.url) return fail(400, checked.error ?? "Base URL tidak valid.");
    baseUrl = checked.url;
    try {
      await assertPublicHost(baseUrl);
    } catch (err) {
      return fail(400, err instanceof Error ? err.message : "Base URL tidak aman.");
    }
  }
  const supabase = ownerClient(jwt);
  if (!supabase) return fail(500, "Konfigurasi Supabase belum diisi di server.");

  // Register the internal RPC secret hash first so auto-reply can run.
  const { error: regError } = await supabase.rpc(
    "provider_register_server_secret",
    { p_secret_hash: internalSecretHash(secret) },
  );
  if (regError) {
    return fail(
      regError.message.includes("unauthorized") ? 403 : 400,
      regError.message.includes("unauthorized")
        ? "Hanya owner yang bisa menambah provider."
        : `Gagal menyiapkan provider: ${regError.message}`,
    );
  }
  const { data, error } = await supabase.rpc("provider_create", {
    p_name: name.slice(0, 80),
    p_kind: kind,
    p_base_url: baseUrl,
    p_encrypted_key: encryptApiKey(apiKey, secret),
    p_key_last4: apiKey.slice(-4),
  });
  if (error) return fail(400, `Gagal menyimpan provider: ${error.message}`);
  return NextResponse.json(
    { ok: true, configured: true, provider: data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(req: NextRequest) {
  const jwt = bearerToken(req);
  if (!jwt) return fail(401, "Login owner wajib ada.");
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return fail(400, "Parameter id wajib ada.");
  const supabase = ownerClient(jwt);
  if (!supabase) return fail(500, "Konfigurasi Supabase belum diisi di server.");
  const { error } = await supabase.rpc("provider_delete", { p_id: id });
  if (error) {
    return fail(
      error.message.includes("unauthorized") ? 403 : 400,
      error.message.includes("unauthorized")
        ? "Hanya owner yang bisa menghapus provider."
        : `Gagal menghapus provider: ${error.message}`,
    );
  }
  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}

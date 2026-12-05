import { NextResponse, type NextRequest } from "next/server";
import { randomToken, sha256Hex } from "@/lib/oauth";
import { getAnonServerClient } from "@/lib/supabase";

/**
 * OAuth token endpoint: authorization_code (PKCE S256 required) and
 * refresh_token (with rotation). Public clients, no client secret.
 * Tokens are generated here; only their hashes reach the database.
 */

function oauthError(error: string, description: string, status = 400) {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

async function readParams(req: NextRequest): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  if (type.includes("application/json")) {
    try {
      const parsed: unknown = await req.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string") out[k] = v;
        }
      }
    } catch {
      /* fall through to empty */
    }
    return out;
  }
  const form = await req.formData().catch(() => null);
  if (form) {
    for (const [k, v] of form.entries()) {
      if (typeof v === "string") out[k] = v;
    }
  }
  return out;
}

export async function POST(req: NextRequest) {
  const params = await readParams(req);
  const grantType = params.grant_type ?? "";
  const clientId = params.client_id ?? "";
  if (!clientId) return oauthError("invalid_client", "client_id wajib ada.");

  const supabase = getAnonServerClient();
  if (!supabase) return oauthError("server_error", "Server belum terkonfigurasi.", 500);

  const accessToken = randomToken("moat_");
  const refreshToken = randomToken("mort_");
  const tokenHashes = {
    p_access_token_hash: sha256Hex(accessToken),
    p_refresh_token_hash: sha256Hex(refreshToken),
  };

  type TokenResult = { scope?: string; expires_in?: number; error?: string };
  let result: TokenResult | null = null;
  if (grantType === "authorization_code") {
    if (!params.code || !params.redirect_uri || !params.code_verifier) {
      return oauthError(
        "invalid_request",
        "code, redirect_uri, dan code_verifier (PKCE) wajib ada.",
      );
    }
    const { data, error } = await supabase.rpc("oauth_exchange_code", {
      p_code: params.code,
      p_client_id: clientId,
      p_redirect_uri: params.redirect_uri,
      p_code_verifier: params.code_verifier,
      ...tokenHashes,
    });
    if (error) return oauthError("invalid_grant", "Kode tidak valid atau kedaluwarsa.");
    result = data as TokenResult;
  } else if (grantType === "refresh_token") {
    if (!params.refresh_token) {
      return oauthError("invalid_request", "refresh_token wajib ada.");
    }
    const { data, error } = await supabase.rpc("oauth_refresh", {
      p_refresh_token: params.refresh_token,
      p_client_id: clientId,
      ...tokenHashes,
    });
    if (error) return oauthError("invalid_grant", "Refresh token tidak valid.");
    result = data as TokenResult;
  } else {
    return oauthError("unsupported_grant_type", `grant_type ${grantType} tidak didukung.`);
  }

  if (result?.error) {
    return oauthError(result.error, "Grant tidak valid atau sudah dicabut.");
  }
  return NextResponse.json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: result?.expires_in ?? 3600,
      refresh_token: refreshToken,
      scope: result?.scope ?? "museos",
    },
    { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { bearerToken, readJsonBody } from "@/lib/agent-rpc";
import { randomToken, sha256Hex } from "@/lib/oauth";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isConfigured } from "@/lib/supabase";

/**
 * Consent approval. Two ways in:
 * - Owner: called with the owner's Supabase session token; the
 *   oauth_create_code RPC re-checks is_owner() and the chosen agent_id.
 * - Invite: called with a one-time invite_code bound to a single agent;
 *   oauth_redeem_invite consumes it atomically and mints the code for
 *   that agent only. No owner login needed.
 * Returns the redirect URL (with code + state) for the page to navigate to.
 */
export async function POST(req: NextRequest) {
  if (!isConfigured) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await readJsonBody(req);
  const clientId = typeof body.client_id === "string" ? body.client_id : "";
  const agentId = typeof body.agent_id === "string" ? body.agent_id : "";
  const inviteCode =
    typeof body.invite_code === "string" ? body.invite_code.trim() : "";
  const redirectUri =
    typeof body.redirect_uri === "string" ? body.redirect_uri : "";
  const challenge =
    typeof body.code_challenge === "string" ? body.code_challenge : "";
  const method =
    typeof body.code_challenge_method === "string"
      ? body.code_challenge_method
      : "";
  const state = typeof body.state === "string" ? body.state : null;
  const scope = "museos"; // only supported scope

  if (!clientId || !redirectUri || method !== "S256" ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const code = randomToken("moc_");
  const codeHash = sha256Hex(code);

  if (inviteCode) {
    // Rate-limit key: hash of the caller IP as reported by the platform.
    // Raw IPs are never stored. Invite codes are 256-bit random, so this
    // is defense in depth, not the primary barrier.
    const forwarded = req.headers.get("x-forwarded-for") ?? "";
    const ip =
      req.headers.get("x-real-ip")?.trim() ||
      forwarded.split(",")[0]?.trim() ||
      "unknown";
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.rpc("oauth_redeem_invite", {
      p_invite_code: inviteCode,
      p_code_hash: codeHash,
      p_client_id: clientId,
      p_redirect_uri: redirectUri,
      p_code_challenge: challenge,
      p_scope: scope,
      p_attempt_key_hash: sha256Hex(`invite-attempt:${ip}`),
      p_expected_agent_id: agentId || null,
    });
    const result = data as { ok?: boolean; error?: string } | null;
    if (error || !result?.ok) {
      const kind = result?.error ?? "invalid_invite";
      if (kind === "rate_limited") {
        return NextResponse.json(
          {
            error: "rate_limited",
            error_description:
              "Terlalu banyak percobaan kode invite. Tunggu 15 menit lalu coba lagi.",
          },
          { status: 429 },
        );
      }
      // One generic message for unknown/expired/revoked/used/wrong-agent
      // invites so responses cannot be used to enumerate invite states.
      return NextResponse.json(
        {
          error: "invalid_invite",
          error_description:
            "Kode invite tidak valid, sudah dipakai, dicabut, atau kedaluwarsa. Minta link invite baru ke owner MuseOS.",
        },
        { status: 403 },
      );
    }
  } else {
    const ownerJwt = bearerToken(req);
    if (!ownerJwt || !agentId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${ownerJwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await supabase.rpc("oauth_create_code", {
      p_code_hash: codeHash,
      p_client_id: clientId,
      p_agent_id: agentId,
      p_redirect_uri: redirectUri,
      p_code_challenge: challenge,
      p_scope: scope,
    });
    if (error) {
      const status = error.message.includes("unauthorized") ? 403 : 400;
      return NextResponse.json(
        { error: "invalid_request", error_description: error.message },
        { status },
      );
    }
  }

  let target: URL;
  try {
    target = new URL(redirectUri);
  } catch {
    return NextResponse.json({ error: "invalid_redirect_uri" }, { status: 400 });
  }
  target.searchParams.set("code", code);
  if (state) target.searchParams.set("state", state);
  return NextResponse.json(
    { redirect_to: target.toString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

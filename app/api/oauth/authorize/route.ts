import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { bearerToken, readJsonBody } from "@/lib/agent-rpc";
import { randomToken, sha256Hex } from "@/lib/oauth";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isConfigured } from "@/lib/supabase";

/**
 * Consent approval. Called by the /oauth/authorize page with the owner's
 * Supabase session token; the oauth_create_code RPC re-checks is_owner().
 * Returns the redirect URL (with code + state) for the page to navigate to.
 */
export async function POST(req: NextRequest) {
  const ownerJwt = bearerToken(req);
  if (!ownerJwt || !isConfigured) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await readJsonBody(req);
  const clientId = typeof body.client_id === "string" ? body.client_id : "";
  const agentId = typeof body.agent_id === "string" ? body.agent_id : "";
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

  if (!clientId || !agentId || !redirectUri || method !== "S256" ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${ownerJwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const code = randomToken("moc_");
  const { error } = await supabase.rpc("oauth_create_code", {
    p_code_hash: sha256Hex(code),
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

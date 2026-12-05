import { NextResponse, type NextRequest } from "next/server";
import { isValidRedirectUri, newClientId } from "@/lib/oauth";
import { getAnonServerClient } from "@/lib/supabase";

/** Dynamic client registration (RFC 7591) for public MCP clients. */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("bad body");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Body harus JSON." },
      { status: 400 },
    );
  }

  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((u): u is string => typeof u === "string")
    : [];
  if (
    redirectUris.length < 1 ||
    redirectUris.length > 10 ||
    redirectUris.some((uri) => !isValidRedirectUri(uri))
  ) {
    return NextResponse.json(
      {
        error: "invalid_redirect_uri",
        error_description:
          "redirect_uris wajib 1-10 URI https (atau http loopback), tanpa fragment.",
      },
      { status: 400 },
    );
  }
  const clientName =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 120)
      : "MCP client";
  const clientId = newClientId();

  const supabase = getAnonServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
  const { error } = await supabase.rpc("oauth_register_client", {
    p_client_id: clientId,
    p_client_name: clientName,
    p_redirect_uris: redirectUris,
  });
  if (error) {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: error.message },
      { status: 400 },
    );
  }
  return NextResponse.json(
    {
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201 },
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { getAnonServerClient } from "./supabase";
import { mapRpcError, parseBearer } from "./security.mjs";

/**
 * Proxy helper for the agent API.
 *
 * The agent token arrives as `Authorization: Bearer <token>` and is forwarded
 * to a security-definer Postgres RPC as `p_token`. The token is never logged
 * and never stored. Identity is resolved inside the RPC from the token.
 */

export function bearerToken(req: NextRequest): string | null {
  return parseBearer(req.headers.get("authorization"));
}

export async function readJsonBody(
  req: NextRequest,
): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (!text.trim()) return {};
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function errorResponse(status: number, message: string): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function callAgentRpc(
  req: NextRequest,
  fn: string,
  args: Record<string, unknown>,
): Promise<NextResponse> {
  const token = bearerToken(req);
  if (!token) {
    return unauthorized();
  }
  const supabase = getAnonServerClient();
  if (!supabase) {
    return errorResponse(
      500,
      "Konfigurasi Supabase belum diisi di server (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    );
  }

  const { data, error } = await supabase.rpc(fn, { p_token: token, ...args });
  if (error) {
    const mapped = mapRpcError(error.message ?? "RPC error");
    return errorResponse(mapped.status, mapped.message);
  }
  if (data == null) {
    return NextResponse.json({ ok: true, data: null });
  }
  if (typeof data === "object") {
    return NextResponse.json(data);
  }
  return NextResponse.json({ ok: true, data });
}

export function unauthorized(): NextResponse {
  return errorResponse(
    401,
    "Header Authorization: Bearer <token> wajib ada.",
  );
}

export function missingField(field: string): NextResponse {
  return errorResponse(400, `Field "${field}" wajib diisi.`);
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

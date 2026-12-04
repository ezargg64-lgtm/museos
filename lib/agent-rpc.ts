import { NextResponse, type NextRequest } from "next/server";
import { getAnonServerClient } from "./supabase";

/**
 * Proxy helper for the agent API.
 *
 * The agent token arrives as `Authorization: Bearer <token>` and is forwarded
 * to a security-definer Postgres RPC as `p_token`. The token is never logged
 * and never stored. Identity is resolved inside the RPC from the token.
 */

export function bearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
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

function mapRpcError(message: string): { status: number; message: string } {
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

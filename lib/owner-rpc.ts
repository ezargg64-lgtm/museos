import { NextResponse, type NextRequest } from "next/server";
import { getAnonServerClient } from "./supabase";
import { parseBearer } from "./security.mjs";

/**
 * Owner approval proxy. The owner approval secret arrives as
 * `Authorization: Bearer <secret>` and is forwarded to a
 * security-definer Postgres RPC as `p_secret`, where only its
 * SHA-256 hash is stored. The secret is never logged or stored here.
 */

function errorResponse(status: number, message: string): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function callOwnerRpc(
  req: NextRequest,
  fn: string,
  args: Record<string, unknown>,
): Promise<NextResponse> {
  const secret = parseBearer(req.headers.get("authorization"));
  if (!secret) {
    return errorResponse(401, "Header Authorization: Bearer <secret> wajib ada.");
  }
  const supabase = getAnonServerClient();
  if (!supabase) {
    return errorResponse(
      500,
      "Konfigurasi Supabase belum diisi di server (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    );
  }
  const { data, error } = await supabase.rpc(fn, { p_secret: secret, ...args });
  if (error) {
    const message = error.message ?? "";
    if (message.includes("invalid_owner_secret")) {
      return errorResponse(401, "Secret approval owner tidak valid.");
    }
    if (message.includes("approval_not_pending")) {
      return errorResponse(409, "Approval tidak ditemukan atau sudah diputuskan/kedaluwarsa.");
    }
    if (message.includes("invalid_decision")) {
      return errorResponse(400, "Decision harus 'approved' atau 'rejected'.");
    }
    return errorResponse(400, "Permintaan approval gagal.");
  }
  if (data == null) return NextResponse.json({ ok: true, data: null });
  if (typeof data === "object") return NextResponse.json(data);
  return NextResponse.json({ ok: true, data });
}

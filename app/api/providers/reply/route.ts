import { NextResponse, type NextRequest } from "next/server";
import { asString, bearerToken, readJsonBody } from "@/lib/agent-rpc";
import { getAnonServerClient } from "@/lib/supabase";
import { SETUP_MESSAGE, ownerClient, providersConfigured, triggerAutoReplies } from "@/lib/providers";

export const maxDuration = 60;

/**
 * Trigger model-agent auto-replies for a message. Authorized for the
 * owner (JWT) or the agent that sent the message (agent/OAuth token).
 * Depth, rate limit, and idempotency are enforced in SQL claims.
 */
export async function POST(req: NextRequest) {
  const token = bearerToken(req);
  if (!token) {
    return NextResponse.json({ ok: false, error: "Authorization wajib ada." }, { status: 401 });
  }
  const body = await readJsonBody(req);
  const messageId = asString(body.message_id);
  if (!messageId) {
    return NextResponse.json({ ok: false, error: "message_id wajib diisi." }, { status: 400 });
  }

  let allowed = false;
  if (token.startsWith("museos_") || token.startsWith("moat_")) {
    const supabase = getAnonServerClient();
    if (supabase) {
      const { data } = await supabase.rpc("provider_trigger_allowed_agent", {
        p_token: token,
        p_message_id: messageId,
      });
      allowed = data === true;
    }
  } else {
    const supabase = ownerClient(token);
    if (supabase) {
      const { data } = await supabase.rpc("provider_trigger_allowed_owner", {
        p_message_id: messageId,
      });
      allowed = data === true;
    }
  }
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: "Tidak berwenang memicu balasan untuk pesan ini." },
      { status: 403 },
    );
  }
  if (!providersConfigured()) {
    return NextResponse.json({ ok: false, error: SETUP_MESSAGE }, { status: 503 });
  }
  const posted = await triggerAutoReplies(messageId);
  return NextResponse.json({ ok: true, posted });
}

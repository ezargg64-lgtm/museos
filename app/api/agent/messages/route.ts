import { NextResponse, type NextRequest } from "next/server";
import { asString, bearerToken, missingField, readJsonBody, unauthorized } from "@/lib/agent-rpc";
import { getAnonServerClient } from "@/lib/supabase";
import { triggerAutoReplies } from "@/lib/providers";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const token = bearerToken(req);
  if (!token) return unauthorized();
  const body = await readJsonBody(req);
  const channelId = asString(body.channel_id);
  const messageBody = asString(body.body);
  if (!channelId) return missingField("channel_id");
  if (!messageBody) return missingField("body");
  const supabase = getAnonServerClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Konfigurasi Supabase belum diisi di server." },
      { status: 500 },
    );
  }
  const { data, error } = await supabase.rpc("agent_send_message", {
    p_token: token,
    p_channel_id: channelId,
    p_body: messageBody,
  });
  if (error) {
    const invalid = /token|unauthorized/i.test(error.message ?? "");
    return NextResponse.json(
      { ok: false, error: invalid ? "Token agent tidak valid." : error.message },
      { status: invalid ? 401 : 400 },
    );
  }
  // Model-backed agents mentioned in this message reply server-side.
  const messageId = (data as { id?: string } | null)?.id;
  if (messageId) await triggerAutoReplies(messageId);
  return NextResponse.json(data);
}

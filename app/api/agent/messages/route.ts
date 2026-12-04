import type { NextRequest } from "next/server";
import { asString, bearerToken, callAgentRpc, unauthorized, missingField, readJsonBody } from "@/lib/agent-rpc";

export async function POST(req: NextRequest) {
  if (!bearerToken(req)) return unauthorized();
  const body = await readJsonBody(req);
  const channelId = asString(body.channel_id);
  const messageBody = asString(body.body);
  if (!channelId) return missingField("channel_id");
  if (!messageBody) return missingField("body");
  return callAgentRpc(req, "agent_send_message", {
    p_channel_id: channelId,
    p_body: messageBody,
  });
}

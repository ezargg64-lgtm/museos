import type { NextRequest } from "next/server";
import { asString, bearerToken, callAgentRpc, unauthorized, missingField, readJsonBody } from "@/lib/agent-rpc";

export async function POST(req: NextRequest) {
  if (!bearerToken(req)) return unauthorized();
  const body = await readJsonBody(req);
  const actionType = asString(body.action_type);
  const summary = asString(body.summary);
  if (!actionType) return missingField("action_type");
  if (!summary) return missingField("summary");
  return callAgentRpc(req, "agent_create_approval", {
    p_task_id: asString(body.task_id),
    p_action_type: actionType,
    p_summary: summary,
    p_details: body.details ?? null,
    p_target: asString(body.target),
    p_risk_level: asString(body.risk_level) ?? "normal",
  });
}

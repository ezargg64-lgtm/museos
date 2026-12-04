import type { NextRequest } from "next/server";
import { asString, bearerToken, callAgentRpc, unauthorized, missingField, readJsonBody } from "@/lib/agent-rpc";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) return missingField("id");
  if (!bearerToken(req)) return unauthorized();
  const body = await readJsonBody(req);
  const result = asString(body.result);
  if (!result) return missingField("result");
  return callAgentRpc(req, "agent_task_complete", {
    p_task_id: id,
    p_result: result,
  });
}

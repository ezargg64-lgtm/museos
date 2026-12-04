import type { NextRequest } from "next/server";
import { callAgentRpc, missingField } from "@/lib/agent-rpc";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) return missingField("id");
  return callAgentRpc(req, "agent_get_approval", { p_approval_id: id });
}

import type { NextRequest } from "next/server";
import { callAgentRpc, missingField } from "@/lib/agent-rpc";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) return missingField("id");
  return callAgentRpc(req, "agent_event_ack", { p_event_id: id });
}

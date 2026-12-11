import type { NextRequest } from "next/server";
import { callAgentRpc } from "@/lib/agent-rpc";

/** Read a task + its events. Head sees all; others only their own (RPC). */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return callAgentRpc(req, "agent_get_task", { p_task_id: id });
}

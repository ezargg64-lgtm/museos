import type { NextRequest } from "next/server";
import { callAgentRpc } from "@/lib/agent-rpc";

export async function POST(req: NextRequest) {
  return callAgentRpc(req, "agent_claim_next_task", {});
}

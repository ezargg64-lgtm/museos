import type { NextRequest } from "next/server";
import { callAgentRpc } from "@/lib/agent-rpc";

/** Head agent only (enforced in the RPC): list agents and online status. */
export async function GET(req: NextRequest) {
  return callAgentRpc(req, "agent_list_agents", {});
}

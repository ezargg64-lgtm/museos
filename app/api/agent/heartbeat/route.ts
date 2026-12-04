import type { NextRequest } from "next/server";
import { asString, callAgentRpc, readJsonBody } from "@/lib/agent-rpc";

export async function POST(req: NextRequest) {
  const body = await readJsonBody(req);
  return callAgentRpc(req, "agent_heartbeat", {
    p_runtime_status: asString(body.runtime_status) ?? "idle",
    p_machine_label: asString(body.machine_label),
    p_version: asString(body.version),
  });
}

import type { NextRequest } from "next/server";
import { callAgentRpc } from "@/lib/agent-rpc";

export async function GET(req: NextRequest) {
  const raw = Number(req.nextUrl.searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(raw)
    ? Math.min(100, Math.max(1, Math.floor(raw)))
    : 20;
  return callAgentRpc(req, "agent_events", { p_limit: limit });
}

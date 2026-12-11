import type { NextRequest } from "next/server";
import {
  asString,
  bearerToken,
  callAgentRpc,
  missingField,
  readJsonBody,
  unauthorized,
} from "@/lib/agent-rpc";

/** Head agent only (enforced in the RPC): dispatch a task to another agent. */
export async function POST(req: NextRequest) {
  if (!bearerToken(req)) return unauthorized();
  const body = await readJsonBody(req);
  const title = asString(body.title);
  const instructions = asString(body.instructions);
  if (!title) return missingField("title");
  if (!instructions) return missingField("instructions");
  return callAgentRpc(req, "agent_create_task", {
    p_title: title,
    p_instructions: instructions,
    p_assigned_agent_slug: asString(body.assigned_agent_slug),
    p_assigned_division: asString(body.assigned_division),
    p_priority: asString(body.priority) ?? "normal",
  });
}

import type { NextRequest } from "next/server";
import { asString, missingField, readJsonBody } from "@/lib/agent-rpc";
import { callOwnerRpc } from "@/lib/owner-rpc";

// Decide one pending approval: { decision: "approved" | "rejected", note? }.
// Owner approval secret required (Bearer). Lets the owner approve from
// chat through the head agent instead of opening the dashboard.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) return missingField("id");
  const body = await readJsonBody(req);
  const decision = asString(body.decision);
  if (!decision) return missingField("decision");
  return callOwnerRpc(req, "owner_decide_approval", {
    p_approval_id: id,
    p_decision: decision,
    p_note: asString(body.note),
  });
}

import type { NextRequest } from "next/server";
import { callOwnerRpc } from "@/lib/owner-rpc";

// List pending approvals. Owner approval secret required (Bearer).
export async function GET(req: NextRequest) {
  return callOwnerRpc(req, "owner_list_pending_approvals", {});
}

import { NextResponse, type NextRequest } from "next/server";
import { originOf } from "@/lib/oauth";

export function GET(req: NextRequest) {
  const issuer = originOf(req);
  return NextResponse.json({
    resource: `${issuer}/api/mcp`,
    authorization_servers: [issuer],
    scopes_supported: ["museos"],
    bearer_methods_supported: ["header"],
  });
}

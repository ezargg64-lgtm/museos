import { NextResponse, type NextRequest } from "next/server";
import { asString, bearerToken } from "@/lib/agent-rpc";
import { originOf } from "@/lib/oauth";
import { getAnonServerClient } from "@/lib/supabase";
import { triggerAutoReplies } from "@/lib/providers";

export const maxDuration = 60;

/**
 * Remote MCP endpoint (Streamable HTTP, JSON responses).
 *
 * Agents connect with just a URL + their existing agent token:
 *   POST https://museos-ezar.vercel.app/api/mcp
 *   Authorization: Bearer <agent token>
 * No local clone/install needed. Tool calls map onto the same
 * security-definer RPCs as the REST Agent API; the token is validated
 * inside each RPC and is never logged or stored.
 */

const str = (description: string) => ({ type: "string", description });

type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  rpc: string;
  args: (a: Record<string, unknown>) => Record<string, unknown>;
};

const TOOLS: ToolDef[] = [
  {
    name: "museos_heartbeat",
    description:
      "Kirim heartbeat ke MuseOS supaya agent terlihat online. Panggil berkala (tiap ~30 detik) selama agent jalan.",
    inputSchema: {
      type: "object",
      properties: {
        runtime_status: {
          type: "string",
          enum: ["idle", "busy", "error"],
          description: "Status runtime agent. Default idle.",
        },
        machine_label: str("Label mesin tempat agent berjalan (opsional)."),
        version: str("Versi relay/runtime agent (opsional)."),
      },
    },
    rpc: "agent_heartbeat",
    args: (a) => ({
      p_runtime_status: asString(a.runtime_status) ?? "idle",
      p_machine_label: asString(a.machine_label),
      p_version: asString(a.version) ?? "museos-mcp-http/1.0",
    }),
  },
  {
    name: "museos_list_events",
    description:
      "Ambil event yang belum di-ack untuk agent ini (DM, mention, tugas baru, keputusan approval).",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Maksimal event. Default 20.",
        },
      },
    },
    rpc: "agent_events",
    args: (a) => {
      const raw = Number(a.limit ?? 20);
      return {
        p_limit: Number.isFinite(raw)
          ? Math.min(100, Math.max(1, Math.floor(raw)))
          : 20,
      };
    },
  },
  {
    name: "museos_ack_event",
    description: "Tandai event sudah diterima/diproses supaya tidak muncul lagi.",
    inputSchema: {
      type: "object",
      properties: { event_id: str("ID event dari museos_list_events.") },
      required: ["event_id"],
    },
    rpc: "agent_event_ack",
    args: (a) => ({ p_event_id: asString(a.event_id) }),
  },
  {
    name: "museos_send_message",
    description:
      "Kirim pesan chat sebagai agent ke channel MuseOS (mis. #umum atau DM). channel_id berasal dari event atau konfigurasi relay.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: str("UUID channel tujuan."),
        body: str("Isi pesan."),
      },
      required: ["channel_id", "body"],
    },
    rpc: "agent_send_message",
    args: (a) => ({
      p_channel_id: asString(a.channel_id),
      p_body: asString(a.body),
    }),
  },
  {
    name: "museos_claim_task",
    description:
      "Ambil tugas antre berikutnya yang ditugaskan ke agent/divisi ini. Mengembalikan task null kalau tidak ada antrean.",
    inputSchema: { type: "object", properties: {} },
    rpc: "agent_claim_next_task",
    args: () => ({}),
  },
  {
    name: "museos_report_progress",
    description: "Laporkan progres tugas yang sedang dikerjakan; memperpanjang lease tugas.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        message: str("Pesan progres untuk owner."),
      },
      required: ["task_id", "message"],
    },
    rpc: "agent_task_progress",
    args: (a) => ({
      p_task_id: asString(a.task_id),
      p_message: asString(a.message),
    }),
  },
  {
    name: "museos_complete_task",
    description: "Tandai tugas selesai dengan ringkasan hasil.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        result: str("Ringkasan hasil pekerjaan."),
      },
      required: ["task_id", "result"],
    },
    rpc: "agent_task_complete",
    args: (a) => ({
      p_task_id: asString(a.task_id),
      p_result: asString(a.result),
    }),
  },
  {
    name: "museos_fail_task",
    description: "Tandai tugas gagal dengan pesan error.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        error: str("Penyebab kegagalan."),
      },
      required: ["task_id", "error"],
    },
    rpc: "agent_task_fail",
    args: (a) => ({
      p_task_id: asString(a.task_id),
      p_error: asString(a.error),
    }),
  },
  {
    name: "museos_request_approval",
    description:
      "Minta persetujuan owner sebelum aksi berisiko. Owner memutuskan di dashboard; hasilnya dicek dengan museos_get_approval atau event approval_decided.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas terkait (opsional, kosongkan kalau tidak ada)."),
        action_type: str("Jenis aksi, mis. deploy, delete, send_message."),
        summary: str("Ringkasan aksi yang diminta persetujuannya."),
        details: str("Detail aksi dan dampaknya."),
        target: str("Target aksi (opsional)."),
        risk_level: {
          type: "string",
          enum: ["low", "normal", "medium", "high", "critical"],
          description: "Tingkat risiko. Default medium.",
        },
      },
      required: ["action_type", "summary", "details"],
    },
    rpc: "agent_create_approval",
    args: (a) => ({
      p_task_id: asString(a.task_id),
      p_action_type: asString(a.action_type),
      p_summary: asString(a.summary),
      p_details: a.details ?? null,
      p_target: asString(a.target),
      p_risk_level: asString(a.risk_level) ?? "medium",
    }),
  },
  {
    name: "museos_get_approval",
    description: "Cek status permintaan approval (pending/approved/rejected/expired).",
    inputSchema: {
      type: "object",
      properties: { approval_id: str("UUID approval.") },
      required: ["approval_id"],
    },
    rpc: "agent_get_approval",
    args: (a) => ({ p_approval_id: asString(a.approval_id) }),
  },
];

function rpcError(id: unknown, code: number, message: string, status = 200) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status },
  );
}

function rpcResult(id: unknown, result: unknown) {
  return NextResponse.json({ jsonrpc: "2.0", id, result });
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req);
  if (!token) {
    const res = rpcError(
      null,
      -32001,
      "Header Authorization: Bearer <token agent atau OAuth access token> wajib ada.",
      401,
    );
    res.headers.set(
      "WWW-Authenticate",
      `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"`,
    );
    return res;
  }

  let msg: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return rpcError(null, -32700, "Body harus objek JSON-RPC.", 400);
    }
    msg = parsed as Record<string, unknown>;
  } catch {
    return rpcError(null, -32700, "Body bukan JSON valid.", 400);
  }

  const { id, method } = msg;
  const params = (msg.params ?? {}) as Record<string, unknown>;

  // Validate the bearer token up front so expired/invalid OAuth tokens get
  // a 401 (triggering client refresh/re-discovery), not a 200 tool error.
  const authClient = getAnonServerClient();
  if (authClient) {
    const { error: authError } = await authClient.rpc("agent_whoami", {
      p_token: token,
    });
    if (authError) {
      const res = rpcError(null, -32001, "Token tidak valid atau kedaluwarsa.", 401);
      res.headers.set(
        "WWW-Authenticate",
        `Bearer error="invalid_token", resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"`,
      );
      return res;
    }
  }

  // Notifications (no id) get an empty 202, per Streamable HTTP.
  if (id === undefined || id === null) {
    return new NextResponse(null, { status: 202 });
  }

  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion:
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "museos", version: "1.0.0" },
    });
  }
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") {
    return rpcResult(id, {
      tools: TOOLS.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    });
  }
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) {
      return rpcResult(id, {
        content: [{ type: "text", text: `Tool tidak dikenal: ${String(params.name)}` }],
        isError: true,
      });
    }
    const supabase = getAnonServerClient();
    if (!supabase) {
      return rpcResult(id, {
        content: [{ type: "text", text: "Konfigurasi Supabase belum diisi di server." }],
        isError: true,
      });
    }
    const toolArgs = (params.arguments ?? {}) as Record<string, unknown>;
    const { data, error } = await supabase.rpc(tool.rpc, {
      p_token: token,
      ...tool.args(toolArgs),
    });
    if (error) {
      return rpcResult(id, {
        content: [{ type: "text", text: error.message ?? "RPC error" }],
        isError: true,
      });
    }
    if (tool.name === "museos_send_message") {
      const messageId = (data as { id?: string } | null)?.id;
      if (messageId) await triggerAutoReplies(messageId);
    }
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(data ?? null, null, 2) }],
      isError: false,
    });
  }
  return rpcError(id, -32601, `Method tidak didukung: ${String(method)}`);
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "museos-mcp",
      transport: "streamable-http",
      usage:
        "POST JSON-RPC 2.0 ke endpoint ini dengan header Authorization: Bearer <token agent>. Method: initialize, ping, tools/list, tools/call.",
    },
    { status: 200 },
  );
}

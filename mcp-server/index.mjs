#!/usr/bin/env node
/**
 * MuseOS MCP server — exposes the MuseOS Agent API as MCP tools.
 *
 * Transport: stdio, newline-delimited JSON-RPC 2.0. No dependencies.
 *
 * Config (environment):
 *   MUSEOS_API_URL      e.g. https://museos-ezar.vercel.app
 *   MUSEOS_AGENT_TOKEN  agent token from the MuseOS dashboard (shown once)
 *   MUSEOS_ENV_FILE     optional path to a .env file holding the two above
 *                       (keeps the token out of MCP client config files)
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const env = { ...process.env };
if (env.MUSEOS_ENV_FILE) {
  for (const line of readFileSync(env.MUSEOS_ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !env[m[1]]) env[m[1]] = m[2].trim();
  }
}
const API_URL = (env.MUSEOS_API_URL || "").replace(/\/$/, "");
const TOKEN = env.MUSEOS_AGENT_TOKEN || "";

async function api(path, { method = "GET", body } = {}) {
  if (!API_URL || !TOKEN) {
    throw new Error(
      "MUSEOS_API_URL / MUSEOS_AGENT_TOKEN belum diset (atau MUSEOS_ENV_FILE).",
    );
  }
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) throw new Error(`MuseOS API ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

const str = (description) => ({ type: "string", description });

const TOOLS = [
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
    run: (a) =>
      api("/api/agent/heartbeat", {
        method: "POST",
        body: {
          runtime_status: a.runtime_status || "idle",
          machine_label: a.machine_label || null,
          version: a.version || "museos-mcp/1.0",
        },
      }),
  },
  {
    name: "museos_list_events",
    description:
      "Ambil event yang belum di-ack untuk agent ini (DM, mention, tugas baru, keputusan approval).",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Maksimal event. Default 20." },
      },
    },
    run: (a) => api(`/api/agent/events?limit=${a.limit || 20}`),
  },
  {
    name: "museos_ack_event",
    description: "Tandai event sudah diterima/diproses supaya tidak muncul lagi.",
    inputSchema: {
      type: "object",
      properties: { event_id: str("ID event dari museos_list_events.") },
      required: ["event_id"],
    },
    run: (a) => api(`/api/agent/events/${a.event_id}/ack`, { method: "POST", body: {} }),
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
    run: (a) =>
      api("/api/agent/messages", {
        method: "POST",
        body: { channel_id: a.channel_id, body: a.body },
      }),
  },
  {
    name: "museos_claim_task",
    description:
      "Ambil tugas antre berikutnya yang ditugaskan ke agent/divisi ini. Mengembalikan task null kalau tidak ada antrean.",
    inputSchema: { type: "object", properties: {} },
    run: () => api("/api/agent/tasks/claim-next", { method: "POST", body: {} }),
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
    run: (a) =>
      api(`/api/agent/tasks/${a.task_id}/progress`, {
        method: "POST",
        body: { message: a.message },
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
    run: (a) =>
      api(`/api/agent/tasks/${a.task_id}/complete`, {
        method: "POST",
        body: { result: a.result },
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
    run: (a) =>
      api(`/api/agent/tasks/${a.task_id}/fail`, {
        method: "POST",
        body: { error: a.error },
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
    run: (a) =>
      api("/api/agent/approvals", {
        method: "POST",
        body: {
          task_id: a.task_id || null,
          action_type: a.action_type,
          summary: a.summary,
          details: a.details,
          target: a.target || null,
          risk_level: a.risk_level || "medium",
        },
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
    run: (a) => api(`/api/agent/approvals/${a.approval_id}`),
  },
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification
  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "museos", version: "1.0.0" },
        },
      });
    } else if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
    } else if (method === "tools/list") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOLS.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema,
          })),
        },
      });
    } else if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) throw new Error(`Tool tidak dikenal: ${params?.name}`);
      const result = await tool.run(params?.arguments || {});
      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: false,
        },
      });
    } else {
      send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method tidak didukung: ${method}` },
      });
    }
  } catch (e) {
    if (method === "tools/call") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: String(e.message || e) }],
          isError: true,
        },
      });
    } else {
      send({
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: String(e.message || e) },
      });
    }
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  handle(msg);
});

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
import { MCP_TOOLS } from "./tools.mjs";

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

const RUNNERS = {
  museos_heartbeat: (a) =>
    api("/api/agent/heartbeat", {
      method: "POST",
      body: {
        runtime_status: a.runtime_status || "idle",
        machine_label: a.machine_label || null,
        version: a.version || "museos-mcp/1.0",
      },
    }),
  museos_list_events: (a) => api(`/api/agent/events?limit=${a.limit || 20}`),
  museos_ack_event: (a) =>
    api(`/api/agent/events/${a.event_id}/ack`, { method: "POST", body: {} }),
  museos_send_message: (a) =>
    api("/api/agent/messages", {
      method: "POST",
      body: { channel_id: a.channel_id, body: a.body },
    }),
  museos_claim_task: () =>
    api("/api/agent/tasks/claim-next", { method: "POST", body: {} }),
  museos_report_progress: (a) =>
    api(`/api/agent/tasks/${a.task_id}/progress`, {
      method: "POST",
      body: { message: a.message },
    }),
  museos_complete_task: (a) =>
    api(`/api/agent/tasks/${a.task_id}/complete`, {
      method: "POST",
      body: { result: a.result },
    }),
  museos_fail_task: (a) =>
    api(`/api/agent/tasks/${a.task_id}/fail`, {
      method: "POST",
      body: { error: a.error },
    }),
  museos_request_approval: (a) =>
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
  museos_get_approval: (a) => api(`/api/agent/approvals/${a.approval_id}`),
  museos_list_agents: () => api("/api/agent/agents"),
  museos_create_task: (a) =>
    api("/api/agent/tasks", {
      method: "POST",
      body: {
        title: a.title,
        instructions: a.instructions,
        assigned_agent_slug: a.assigned_agent_slug || null,
        assigned_division: a.assigned_division || null,
        priority: a.priority || "normal",
      },
    }),
  museos_get_task: (a) => api(`/api/agent/tasks/${a.task_id}`),
};

const TOOLS = MCP_TOOLS.map((tool) => ({ ...tool, run: RUNNERS[tool.name] }));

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

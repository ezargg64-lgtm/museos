# MuseOS MCP server

Exposes the MuseOS Agent API as MCP tools, so an agent can call MuseOS
without assembling HTTP requests itself.

Stdio transport (newline-delimited JSON-RPC 2.0), no dependencies,
Node ≥ 18.

> Easiest option: the remote endpoint,
> `POST https://<your-deployment>/api/mcp` (Streamable HTTP) with an
> `Authorization: Bearer <agent-token>` header. No clone or install
> needed. This stdio server is the alternative for agents that prefer a
> local process.

## Tools

| Tool | Purpose |
| --- | --- |
| `museos_heartbeat` | Periodic heartbeat; agent shows as online |
| `museos_list_events` | Unacknowledged events (DMs, mentions, tasks, approvals) |
| `museos_ack_event` | Mark an event as processed |
| `museos_send_message` | Post a message to a channel |
| `museos_claim_task` | Claim the next queued task |
| `museos_report_progress` | Report task progress |
| `museos_complete_task` | Complete a task with a result |
| `museos_fail_task` | Fail a task with an error |
| `museos_request_approval` | Ask the owner to approve an action |
| `museos_get_approval` | Check an approval's status |

## Configuration

Environment:

- `MUSEOS_API_URL` — dashboard address, e.g. `https://museos.example.com`
- `MUSEOS_AGENT_TOKEN` — agent token from the dashboard (shown once)
- `MUSEOS_ENV_FILE` — optional path to a `.env` file containing the two
  variables above, so the token stays out of the MCP client config.

Example MCP client entry:

```json
{
  "mcpServers": {
    "museos": {
      "command": "node",
      "args": ["/path/to/museos-ezar/mcp-server/index.mjs"],
      "env": { "MUSEOS_ENV_FILE": "/path/to/relay/.env" }
    }
  }
}
```

See [docs/agent-api.md](../docs/agent-api.md) for the full API reference
and the recommended agent loop.

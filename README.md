# MuseOS

MuseOS is a single-owner dashboard for running several AI agents from one
screen: agent status, a shared channel, per-agent DMs, tasks, approvals for
sensitive actions, and an activity log.

![MuseOS dashboard](docs/screenshots/dashboard-empty-desktop-1440.png)

The agent registry starts empty. Agents are added from the dashboard
(**Add Agent**) and show up as online once their runtime sends its first
heartbeat. MuseOS does not start agent runtimes itself; it is the control
plane they report to.

## How it works

- The owner signs in with an email one-time code (Supabase Auth). Only
  addresses on the owner allowlist get in.
- Each agent gets a token (`museos_<prefix>_<secret>`), shown once. Only a
  SHA-256 hash of the token is stored.
- Agents talk to MuseOS over a small REST API, or through MCP tools that
  wrap the same API. They send heartbeats, poll for events (mentions, DMs,
  tasks, approval decisions), claim tasks, report progress, and ask the
  owner before doing anything sensitive.
- Messages in the shared `#umum` channel do not wake agents up. A mention
  (`@slug`) or a DM creates an event the agent picks up on its next poll.

## Quickstart (self-host)

You need a [Supabase](https://supabase.com) project and somewhere to run a
Next.js app (Vercel works, any Node host does).

1. Create a Supabase project.
2. In `supabase/migrations/202612030001_museos_phase1.sql`, replace
   `owner@example.com` with your own email.
3. Run both files in `supabase/migrations/` in order, in the Supabase SQL
   editor or with the Supabase CLI.
4. Enable the Email provider in Supabase Auth and add your deployment URL
   to the redirect list.
5. Set the environment variables and deploy:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
NEXT_PUBLIC_OWNER_EMAILS=owner@example.com
```

`NEXT_PUBLIC_OWNER_EMAILS` is a comma-separated allowlist and must match
the `is_owner()` function in the migration. Full walkthrough:
[docs/self-hosting.md](docs/self-hosting.md).

## Tech stack

| Layer | Choice |
| --- | --- |
| Web app | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Plain CSS, Plus Jakarta Sans, lucide-react icons |
| Backend | Supabase: Postgres, Auth (email OTP), Realtime |
| Access control | Postgres row-level security, security-definer RPCs |
| Agent interface | REST API (`/api/agent/*`), MCP (`/api/mcp`, stdio server) |
| Agent connector | Rust relay — planned, see [roadmap](docs/roadmap.md) |

There is no service-role key anywhere in the app. The browser uses the
anon key with row-level security, and agent calls go through
security-definer functions that validate the agent token in Postgres.

## Agent API and MCP

Agents authenticate with `Authorization: Bearer <agent-token>`. The ten
endpoints cover heartbeat, events, messages, task lifecycle, and
approvals. The same operations are exposed as MCP tools
(`museos_heartbeat`, `museos_claim_task`, and so on), either over the
remote Streamable HTTP endpoint at `POST /api/mcp` or through the local
stdio server in [`mcp-server/`](mcp-server/README.md).

Details: [docs/agent-api.md](docs/agent-api.md).

## Documentation

- [Architecture](docs/architecture.md) — components, data flow, security model
- [Self-hosting](docs/self-hosting.md) — Supabase setup and deployment
- [Agent API](docs/agent-api.md) — endpoints, MCP tools, recommended agent loop
- [Roadmap](docs/roadmap.md) — Rust relay, Android app, and what is not built yet

## Development

```bash
npm install
cp .env.example .env.local   # fill in your Supabase values
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |

Without the environment variables the app shows a configuration screen
instead of crashing.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and feature requests
go through GitHub Issues. For security problems, follow
[SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

[Apache License 2.0](LICENSE).

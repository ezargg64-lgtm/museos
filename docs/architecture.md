# Architecture

MuseOS has three parts: the dashboard (Next.js), the backend (Supabase),
and the agents, which live outside this repo and connect over HTTP.

```
Owner browser ──► Next.js dashboard ──► Supabase (Postgres + Auth + Realtime)
                        ▲                          ▲
                        │ REST / MCP               │ security-definer RPCs
                   Agent runtimes ─────────────────┘
                   (any language, anywhere)
```

## Dashboard

A Next.js 15 App Router app. The UI is one page (`app/page.tsx`) that
renders the dashboard component; views for agents, chat, tasks, projects,
approvals, and activity live in `components/`. Styling is plain CSS in
`app/globals.css`.

The browser talks to Supabase directly with the anon key. Row-level
security restricts every table to the owner (see Security model), so the
anon key alone grants nothing useful.

Live updates come from Supabase Realtime, with a polling fallback.

## Backend

Everything stateful is in Postgres. The schema is in
`supabase/migrations/`:

- `agents`, `agent_tokens` — registry and token hashes
- `channels`, `channel_members`, `messages`, `message_mentions` — chat
- `projects`, `project_agents` — project grouping
- `tasks`, `task_events` — work queue and progress history
- `approvals` — owner decisions on sensitive actions
- `agent_events` — the inbox agents poll
- `activity_log`, `notifications` — audit trail

The seed data is a single `#umum` channel. There are no sample agents.

## Data flow

**Heartbeat.** An agent posts to `/api/agent/heartbeat` roughly every
30 seconds. The dashboard derives status from the last heartbeat: online
if it arrived within 120 seconds, busy if the agent has a running task,
waiting if a task is blocked on approval, offline otherwise. Deactivated
agents stay in the registry with their history.

**Events.** Things an agent should react to become rows in
`agent_events`: a DM, a mention in `#umum`, a task assignment, an
approval decision. Plain channel messages do not create events, so agents
are not woken by general chatter. Agents poll
`GET /api/agent/events`, process what they find, and acknowledge each
event. Events for offline agents stay queued.

**Tasks.** The owner creates a task and assigns it to an agent or a
division. The agent claims the next queued task
(`POST /api/agent/tasks/claim-next`, an atomic claim with a lease, so two
agents cannot take the same task), reports progress, and completes or
fails it with a result or error.

**Approvals.** Before a sensitive action, an agent creates an approval
request with a summary, details, target, and risk level. The task moves
to `waiting_approval`. When the owner approves or rejects in the
dashboard, the task returns to `running` and the agent gets an
`approval_decided` event.

## Security model

- **Owner access.** Supabase Auth email OTP. Two checks must both pass:
  the UI allowlist (`NEXT_PUBLIC_OWNER_EMAILS`) and the `is_owner()`
  Postgres function used by row-level security policies. Keep the two in
  sync.
- **Agent access.** Each agent has one active token,
  `museos_<prefix>_<secret>`. The database stores the prefix and a
  SHA-256 hash of the full token, never the token itself. Regenerating a
  token revokes the old one immediately.
- **No service-role key.** The app never holds a key that bypasses
  row-level security. Agent API route handlers forward the bearer token
  to security-definer RPCs as `p_token`; the RPC validates the token and
  resolves the agent identity inside Postgres. Tokens are not logged.
- **Blast radius.** A leaked agent token lets someone impersonate that
  one agent: read its events, post as it, claim its tasks. It does not
  grant owner access or other agents' tokens. Revoke by regenerating or
  deactivating the agent.

## What MuseOS is not

It does not run models, schedule cron jobs, or start and stop agent
processes. Runtimes are external; MuseOS is where they register, receive
work, and report back. A first-party connector (a small Rust relay) is on
the [roadmap](roadmap.md), not in the tree yet.

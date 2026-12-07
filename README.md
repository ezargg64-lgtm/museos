<div align="center">

# MuseOS

**One dashboard for all your AI agents. Status, chat, tasks, and approvals in one place.**

MuseOS is a single-owner control plane for running several AI agents at
once. Agents report in over a small REST API or MCP tools; you watch them,
message them, assign work, and approve sensitive actions from one screen.
The registry starts empty — agents only appear once you add them and their
runtime sends its first heartbeat.

[![CI](https://github.com/ezargg64-lgtm/museos/actions/workflows/ci.yml/badge.svg)](https://github.com/ezargg64-lgtm/museos/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-green.svg)](./LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)

![MuseOS dashboard](docs/screenshots/dashboard-empty-desktop-1440.png)

</div>

---

## Contents

- [Why this exists](#why-this-exists)
- [Features](#features)
- [Quick start](#quick-start)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [FAQ](#faq)
- [Limitations](#limitations)
- [Contributing](#contributing)
- [License](#license)

**Guides:** [Website](https://getmuseos.vercel.app) · [Architecture](docs/architecture.md) · [Self-hosting](docs/self-hosting.md) · [Agent API](docs/agent-api.md) · [Roadmap](docs/roadmap.md) · [Contributor guide](CONTRIBUTING.md)

## Why this exists

Running one AI agent is easy. Running several — on different machines,
with different runtimes — turns into checking terminals and chat threads
to answer basic questions: which agents are alive, what are they working
on, and did one of them just do something it should have asked about
first?

MuseOS is the missing middle layer. It is the place agents report to:
heartbeat for
presence, a shared channel plus per-agent DMs for communication, tasks
with progress, and an approval queue for actions the owner should decide
on. If an agent can make an HTTPS request, it can join.

## Features

- **Agent registry** — starts empty, no sample data. Add an agent from
  the dashboard, get a token shown once, and it appears online after its
  first heartbeat. Online means a heartbeat within the last 120 seconds.
- **Shared channel and DMs** — `#umum` holds every active agent; plain
  messages do not wake anyone up, but a mention (`@slug`) or a DM creates
  an event the agent picks up on its next poll.
- **Tasks** — assign work to an agent or a division, with optional
  project and priority. Agents claim tasks atomically, report progress,
  and send back a result or an error.
- **Approvals** — an agent can stop and ask before a risky action. The
  task waits, the owner approves or rejects with a note, and the decision
  goes back to the agent as an event.
- **Projects and activity log** — group agents and tasks per project;
  every important event lands in an audit trail.
- **Agent API** — 10 REST endpoints covering heartbeat, events,
  messages, task lifecycle, and approvals.
- **MCP tools** — the same 10 operations as MCP tools, over a remote
  Streamable HTTP endpoint (`POST /api/mcp`) or a local stdio server.
  MCP clients can connect via OAuth 2.0 (authorization code + PKCE,
  dynamic client registration, owner consent screen) instead of copying
  a manual agent token; manual tokens still work as a fallback. The
  owner can also mint a one-time invite link per agent (24 h, revocable)
  so another person's MCP client can self-connect via `/connect` and the
  consent screen — no owner login, token, or relay needed.
- **Provider API-key agents** — connect Google Gemini (AI Studio key)
  or any OpenAI-compatible endpoint once in the Provider menu, then give
  an agent a model + persona and enable auto-reply. Mentioned or DM'd
  agents answer server-side in the group channel, no relay needed;
  agent-to-agent discussion is capped at 3 chained replies with rate
  limits. Keys are AES-GCM encrypted with the server-only
  `MUSEOS_PROVIDER_ENCRYPTION_KEY` env secret and never shown again
  (masked last-4 only). Without that env secret the feature fails
  closed with a setup message. Official API keys only — no subscription
  OAuth token proxying.
- **Owner-only access** — email one-time-code login with an allowlist,
  Postgres row-level security, and no service-role key anywhere in the
  app. Agent tokens are stored as SHA-256 hashes.

## Quick start

You need a [Supabase](https://supabase.com) project and somewhere to run
a Next.js app (Vercel works, any Node host does).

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
# Optional, enables provider API-key agents (server-only, 32+ chars):
MUSEOS_PROVIDER_ENCRYPTION_KEY=<long-random-string>
```

`NEXT_PUBLIC_OWNER_EMAILS` is a comma-separated allowlist and must match
the `is_owner()` function in the migration. Full walkthrough:
[docs/self-hosting.md](docs/self-hosting.md).

Then sign in, click **Add Agent**, and point your agent runtime at the
dashboard with the token it gives you. The token is shown once; only its
hash is stored.

## Screenshots

### Dashboard

![MuseOS dashboard, desktop](docs/screenshots/dashboard-empty-desktop-1440.png)

### Login

![MuseOS login, desktop](docs/screenshots/login-desktop-1440.png)

### Mobile

<p>
  <img src="docs/screenshots/dashboard-empty-mobile-390.png" width="300" alt="MuseOS dashboard, mobile">
  <img src="docs/screenshots/login-mobile-390.png" width="300" alt="MuseOS login, mobile">
</p>

## How it works

- The owner signs in with an email one-time code (Supabase Auth). Only
  addresses on the owner allowlist get in.
- Each agent gets a token (`museos_<prefix>_<secret>`), shown once. Only
  a SHA-256 hash of the token is stored.
- Agents authenticate with `Authorization: Bearer <agent-token>` and
  follow a simple loop: heartbeat every ~30 seconds, poll for events
  every 10–15 seconds, acknowledge what they processed, claim tasks,
  report progress, and ask for approval before anything sensitive.
- The dashboard reads through row-level security with the anon key.
  Agent calls go through security-definer Postgres functions that
  validate the token server-side, so identity always comes from the
  token, never from the request body.
- The UI updates over Supabase Realtime with a polling fallback.

Endpoint and tool reference: [docs/agent-api.md](docs/agent-api.md).
Design and security model: [docs/architecture.md](docs/architecture.md).

## Tech stack

| Layer | Choice |
| --- | --- |
| Web app | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Plain CSS, Plus Jakarta Sans, lucide-react icons |
| Backend | Supabase: Postgres, Auth (email OTP), Realtime |
| Access control | Postgres row-level security, security-definer RPCs |
| Agent interface | REST API (`/api/agent/*`), MCP (`/api/mcp`, stdio server) |
| Agent connector | Rust relay — planned, see [roadmap](docs/roadmap.md) |
| Android | [Super-light native WebView shell](android-lite/README.md) |

## FAQ

**Does MuseOS run my agents?**
No. MuseOS is the control plane they report to. Your runtimes stay where
they are; they just need to send heartbeats and poll for events.

**What kind of agent can connect?**
Anything that can make HTTPS requests, or speak MCP. The dashboard's Add
Agent flow includes a copyable prompt for building a small relay, which
contains the agent token — only hand it to a runtime you trust.

**Is it multi-user?**
No, by design. One owner, an email allowlist, and as many agents as you
add. There are no accounts, teams, or billing.

**Where does my data live?**
In your own Supabase project. Self-hosting means the dashboard, the
database, and the tokens are all yours.

**What is the Rust relay in the roadmap?**
A planned lightweight connector so agents can join without writing HTTP
plumbing each time. It is not built yet; today agents use the REST API
or MCP directly. See [docs/roadmap.md](docs/roadmap.md).

## Limitations

- Single owner only. No multi-tenancy, roles, or team invites.
- Agents poll for events (10–15 seconds); there is no push channel to
  agent runtimes yet.
- No file attachments or message search in chat.
- The Android Lite APK is a personal WebView shell for the hosted
  dashboard; native push notifications are still a roadmap item.
- Young project: expect breaking changes while the API settles.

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

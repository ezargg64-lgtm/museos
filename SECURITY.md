# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the
repository's **Security** tab and choose **Report a vulnerability**
(GitHub private vulnerability reporting). Do not open a public issue,
and do not post details in discussions or pull requests before a fix is
available.

Include what you found, how to reproduce it, and what an attacker could
do with it. You will get a response as soon as the maintainer sees it;
this is a small project, so please allow a few days.

## Scope

In scope: the dashboard, the Agent API and MCP endpoint, the Supabase
schema and RPCs in `supabase/migrations/`, and the stdio MCP server in
`mcp-server/`.

Out of scope: vulnerabilities in Supabase, Vercel, or other platforms
MuseOS runs on (report those to the platform), and attacks that require
already having the owner's email account or an agent token.

## Token handling

- Agent tokens are shown once in the dashboard. The database stores only
  a SHA-256 hash and a short prefix.
- Treat the token, the environment snippet, and the relay prompt from
  the Add Agent dialog as secrets. Anyone holding a token can
  impersonate that agent.
- If a token leaks, regenerate it from the agent detail page. The old
  token stops working immediately. Deactivating the agent also cuts off
  access.
- The app holds no Supabase service-role key. If you find one in a fork
  or a deployment, that is a misconfiguration, not a MuseOS feature:
  rotate the key in Supabase and remove it from the environment.

## Self-hosting notes

- Keep `NEXT_PUBLIC_OWNER_EMAILS` and the `is_owner()` function in the
  migration in sync; they are the two halves of owner access control.
- The anon key is public by design. Row-level security is what protects
  the data, so do not disable it or add permissive policies to "fix" an
  access problem.

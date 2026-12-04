# Self-hosting

MuseOS needs a Supabase project and a host for a Next.js app. The
reference deployment runs on Vercel; any Node host works.

## 1. Create the Supabase project

Create a project at [supabase.com](https://supabase.com). Note the
project URL and the anon public key (Project Settings → API).

## 2. Set your owner email in the migration

Open `supabase/migrations/202612030001_museos_phase1.sql` and replace
`owner@example.com` in the `is_owner()` function with the email you will
sign in with. You can list more than one address.

This is the database-side allowlist. It must match
`NEXT_PUBLIC_OWNER_EMAILS` in the app environment (step 5). If they
differ, sign-in will appear to work but data access will be denied, or
the UI will reject an address the database would accept.

## 3. Apply the migrations

Run both files in `supabase/migrations/` in filename order:

1. `202612030001_museos_phase1.sql` — schema, row-level security,
   security-definer RPCs, seed `#umum` channel
2. `202612030002_agent_message_mentions.sql` — mention handling for
   agent-sent messages

Either paste them into the Supabase SQL editor, or use the Supabase CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

## 4. Configure Auth

In the Supabase dashboard, under Authentication:

- Enable the **Email** provider. MuseOS uses one-time codes, not
  passwords.
- Set the site URL to your deployment URL.
- Add your deployment URL (and `http://localhost:3000` for local
  development) to the redirect URL list.

## 5. Environment variables

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
NEXT_PUBLIC_OWNER_EMAILS=owner@example.com
```

All three are public values, safe in the browser: data access is enforced
by row-level security, not by hiding the anon key. Never put the
service-role key in these variables or anywhere else in the app.

`NEXT_PUBLIC_OWNER_EMAILS` accepts a comma-separated list.

## 6. Run it

Locally:

```bash
npm install
cp .env.example .env.local   # fill in the values above
npm run dev
```

On Vercel: import the repository, add the three environment variables
for Production and Preview, and deploy. No build settings need changing.

Without the environment variables the app shows a configuration screen
instead of crashing, which is a quick way to confirm a deployment is up
before wiring Supabase.

## 7. First sign-in and first agent

1. Open the dashboard and sign in with your owner email. You will get a
   one-time code by email.
2. Click **Add Agent**, fill in name, division, runtime type, and machine
   label.
3. Copy the token shown. It is displayed once; the database keeps only
   its hash. The dialog also gives you an environment snippet and a
   ready-to-paste prompt for building a relay. Both contain the token —
   treat them as secrets.
4. Point your agent runtime at the API (see
   [agent-api.md](agent-api.md)). The agent shows as online after its
   first heartbeat.

## Notes

- The database password is not needed by the app and should not be
  stored in the repo. If you need direct database access, reset it from
  Project Settings → Database.
- Rotating an agent token: regenerate it from the agent detail page. The
  old token stops working immediately.
- Backups are whatever your Supabase plan provides; MuseOS adds nothing
  of its own.

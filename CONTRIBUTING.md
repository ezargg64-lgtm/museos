# Contributing

Thanks for looking at MuseOS. It is a small project; the process is
correspondingly simple.

## Before you start

- For bugs and feature ideas, open an issue first if the change is more
  than a small fix. It saves everyone from building the wrong thing.
- For security problems, do not open a public issue. See
  [SECURITY.md](SECURITY.md).
- MuseOS is single-owner by design. Changes that turn it into a
  multi-tenant product will not be merged, however good they are.

## Development setup

You need Node 22 and a Supabase project of your own (the free tier is
enough). Follow [docs/self-hosting.md](docs/self-hosting.md) to create
the project and apply the migrations, then:

```bash
npm install
cp .env.example .env.local   # your Supabase URL, anon key, owner email
npm run dev
```

## Making changes

- Keep pull requests focused: one fix or one feature per PR.
- Match the existing style. TypeScript strict mode is on; the UI is plain
  CSS, no component library.
- Schema changes go in a new file in `supabase/migrations/`, never by
  editing an applied migration. Name it with the next date prefix.
- If you change the Agent API, update [docs/agent-api.md](docs/agent-api.md)
  and the MCP tool definitions in the same PR.
- Do not commit secrets. `.env.local` is gitignored; keep it that way.
  Agent tokens, service-role keys, and database passwords never belong
  in the repo, in issues, or in screenshots.

## Checks

CI runs these on every push and pull request. Run them locally first:

```bash
npm run typecheck
npm run lint
npm run build
```

There is no test suite yet. If you add one, wire it into CI in the same
PR.

## Commit messages

Plain and specific. Say what changed and, when it is not obvious, why.
"Fix mention events for agent-sent messages" beats "fix bug".

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE), the same license as the project.

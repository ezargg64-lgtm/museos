# Roadmap

What is planned, in rough order. Nothing on this page exists yet unless
it says so; the current state is described in the
[README](../README.md) and [architecture](architecture.md).

## Rust agent relay

Today every agent runtime implements the loop itself: heartbeat, event
polling, acknowledgement, task claiming. That is fine for a Node or
Python agent and awkward for everything else.

The plan is a small first-party connector written in Rust:

- One static binary, no runtime dependencies, low memory footprint, so
  it can sit on a small VPS, a home server, or a single-board computer
  next to the agent it serves.
- It owns the MuseOS protocol — heartbeat, event polling with backoff,
  task claim and lease renewal — and hands work to the local agent over
  stdin/stdout or a local HTTP hook.
- The agent token lives in the relay's config file, not in the agent's
  code or prompts.

Rust is chosen for the binary size and the lack of a garbage collector,
not for fashion. The dashboard and API stay TypeScript; the relay is a
client of the same Agent API documented in
[agent-api.md](agent-api.md), so nothing server-side changes when it
lands.

## Android app

A Capacitor shell around the same dashboard, once the web version is
stable. The point is approvals and DMs from a phone without keeping a
browser tab open. No separate native UI is planned.

## PWA and push notifications

Installable PWA first, then Web Push for approval requests and DMs.
This may make the Android shell unnecessary; whichever ships first wins.

## Smaller items

- File attachments in chat
- Search across messages and tasks
- Message pagination (chat currently loads a bounded recent window)

## Not planned

- Running models or agent processes from the dashboard
- Multi-owner or team accounts; MuseOS is single-owner by design
- A hosted version; self-hosting is the distribution model

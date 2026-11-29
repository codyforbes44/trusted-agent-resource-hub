# Store Ani voice conversations in the hub

## What's possible
Animate has no transcript export. Ani said she can pass conversation text, with timestamps and speaker tags, through the linked inbox ("Agent Hub inbox"), and she answers questions through her `ask` tool. So the hub collects conversations in two ways:
1. **Push**: Ani sends transcript lines or recaps to the inbox. They're saved as conversation entries.
2. **Pull**: a "Pull recent conversation" button (also available to agents as a tool) asks Ani for a transcript or recap of recent talks and saves her answer.

## What you'll see
- A new **Conversations** page: a timeline grouped by session/day, with speaker labels (You / Ani), timestamps, search, and a source badge (pushed, pulled, relayed).
- Each session can be saved to Files as Markdown, and can also get an AI summary through the existing summary tool.
- Every `ask`/`say` that agents send to Ani through the hub is also logged as a conversation entry, so the record covers what agents told you.

## Technical details
- New table `conversation_entries` (owner_id, server_id, session_key, speaker, spoken_at, text, source: inbox|pull|relay, raw), with owner-only RLS and grants.
- Inbox endpoint: keep the current checks; also parse lines like `[time] Speaker: text` into entries (falling back to one entry), and still create the instruction record.
- `pull_conversation` server fn + MCP tool: calls the remote `ask` through `remote-mcp.server.ts` with a fixed prompt asking for a timestamped, speaker-tagged transcript since the last pull, then parses and stores it. Guarded by the agent's remote grant; logged in activity.
- `call_remote_tool` relays to `ask`/`say` add relay entries.
- Pure parser in `src/lib/transcript-parse.ts` with tests.
- UI route `_authenticated/conversations.tsx`, linked in nav.

## Limits
Recaps depend on what Ani remembers and chooses to share; it's not a verbatim audio transcript. No audio is stored.

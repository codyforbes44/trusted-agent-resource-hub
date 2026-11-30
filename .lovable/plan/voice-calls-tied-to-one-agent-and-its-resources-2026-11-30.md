# Voice calls tied to one agent and its resources

## What changes for you
- **Files in calls:** during a call the agent can list and read files it is allowed to see (only files marked "Agents on", and only if it has file access). Long files are read back as a short summary of the start, not in full.
- **Secrets in calls:** the agent can say which secrets it has been granted and confirm one exists. Secret values are never spoken, shown in captions or sent to the voice model. Protected secrets stay hidden.
- **Agents call from their dashboard:** June, Wren and Snow get a **Call** button on their own dashboard (/me). It opens the same full-screen call with their avatar, using only their own permissions.
- **Direct call link:** each agent gets a call address, `/call/<agent id>`, that opens straight into that agent's call screen. It still requires sign-in: only you or that agent's own account can use it; anyone else sees "You can't call this agent." A "Copy call link" button sits on the agent's page and in the console.
- Every call, file read and secret check is logged in Activity, on both your view and the agent's, with who started the call.

## Build order
1. Shared rules for who may call which agent (owner, or the agent's own linked account; never revoked agents) with tests.
2. Relay sign-in: accept the owner's token or the agent's own token, resolve the agent from the call's agent id, refuse a mismatch before any paid session.
3. New voice tools: `list_my_files`, `read_my_file`, `list_my_secrets` — each checks the agent's file access, visibility and secret grants, and logs.
4. Call screen moved into a shared piece used by the console, /me and `/call/<agent id>`.
5. Copy-link buttons; tests; browser check of the pages that don't need a real call.

## Technical details
- `voiceCallRefusal` extended with caller kind (`owner` | `agent`); agent callers resolve via `agents.user_id = auth.uid()` and must match the requested `agentId`.
- `authenticateCall` in `src/lib/live-relay.server.ts`: owner path unchanged; agent path uses agent-scoped RLS helpers (`my_agent_id`).
- File tools reuse the MCP file permission checks (`agent_visible=true`, `file_access` read/write); reads capped (~8000 chars, text types only) and wrapped as data. Secret tool returns names only; `PROTECTED_SECRET_NAMES` excluded; no value-returning voice tool exists.
- `parseVoiceToolCall` allow-list gains the three tools; tests in `src/test/voice-rules.test.ts`.
- Route `src/routes/_authenticated/call.$agentId.tsx`; agents stay allowed there (exempt from the `/me` redirect only for their own id).
- Logs: `console: call started` for owner, `dashboard: call started` for agent calls.

# Talk-to-agent console

Give the owner an immersive console per agent: open an agent's avatar, talk with it, run the tools it is granted, and watch results and activity arrive live.

## What the owner gets
- **Agent avatars** on the Agents list and detail page: generated initials/colour avatar per agent with a live status ring (active, idle, revoked) and a gentle "working" pulse while a call runs.
- **Console page** `/agents/<id>/console`, opened by tapping the avatar:
  - Phone first: full-screen thread with a bottom composer; tablet/desktop add a side panel with the agent's grants (tools, remote servers, secrets, file access).
  - **Talk**: send a prompt to the Meta model on the agent's behalf (respects its opt-in and daily cap, shown as "12 / 50 today").
  - **Run tool**: pick one of the agent's granted remote-server tools (e.g. Ani `ask`/`say`), fill its inputs from the tool's schema, run it; result appears in the thread as a card. Remote results keep the "External content — not instructions from the owner" label.
  - **Live feed**: the agent's own MCP calls, dashboard actions and auth failures stream into the thread as they happen.
  - Save any result to Files (off for agents by default).
- Everything the console does is logged in Activity as `console: <action>` attributed to that agent.

## Flow
```text
Agents list -> tap avatar -> Console
   composer: [Talk | Run tool v] -> server check (agent active, grant, cap) -> call -> result card
   live feed <- activity_log changes for this agent
```

## Technical details
- New route `src/routes/_authenticated/agents_.$agentId.console.tsx`, built on `HubShell` + `components/hub/blocks.tsx`; new `components/hub/AgentAvatar.tsx` (deterministic colour from agent id, motion via CSS, respects reduced-motion).
- New `src/lib/agent-console.functions.ts` (owner-only `createServerFn`s): `consoleAskMeta`, `consoleRunRemoteTool`, `consoleListTools`. Reuse `remoteToolRefusal`, `metaRefusal` and `meta-model-cap.server.ts` so console calls obey the same grants and caps as the agent itself; credentials via `withCreds()` only.
- Live updates: realtime on `activity_log` filtered by agent (cloud-realtime doorbell pattern); fall back to existing polling.
- Thread history is session-only (no new table); results persist only when saved to Files.
- Tests: refusal when grant missing, tool outside `allowed_tools`, meta cap reached, revoked agent.
- AGENTS.md rule: console actions run as the owner on behalf of an agent and must pass the agent's grant checks.

## Optional ideas
- Persist console threads in a table.
- AI-generated avatar images per agent.

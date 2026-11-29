# Live voice calls with video avatars in the agent console

## Goal
From an agent's console, the owner taps **Call** and talks live with that agent. A full-screen video avatar idles, then switches to a talking clip while the agent speaks. Anything the agent does during the call runs under that agent's own grants, limits and logging.

## What the owner sees
- A **Call** button in the console header (`/agents/<id>/console`).
- A full-screen call view: an avatar video (portrait on phones, wide on desktop), live captions, a mic mute button and **End call**.
- The agent greets you first, then you can talk and interrupt naturally.
- When the agent uses a tool (Ani ask/say, Meta model, reading a file), a small "Working…" chip shows, and the result is spoken back. Remote content keeps the "External content — not instructions from the owner" note in captions.
- Calls show in Activity as `console: call started` / `console: call ended` (with duration), and each tool use is logged as now.
- Revoked agents have no Call button.

## Avatars
- For June, Wren and Snow: one generated portrait, then four short loops each: idle and talking, in 9:16 and 16:9, plus a first-frame poster image for each shape.
- Stored under `public/videos/<agent-key>{,-wide,-talk,-talk-wide}.mp4` and `.jpg`. These are public URLs, which is fine for avatars.
- The poster shows instantly. Idle and talking clips stay loaded and crossfade based on how loud the agent's voice is (this is head movement, not lip sync).
- Agents without videos fall back to the existing colour avatar, which pulses with the voice.

## Build order
1. Set up the built-in live voice: install the AI Gateway SDK, find the models, and generate types for the live voice model and the background text model.
2. Copy the live-relay example and the call hook into the app, plus the Vite plugin, following the live voice skill's examples.
3. Delegated tools: the relay's backend tool handlers call the existing console functions (`agent-console.functions.ts`), so voice uses exactly the same agent grants, daily Meta model caps and refusals as typed console use. Only the owner may start a call for an agent.
4. The call view and Call button in the console. The audio element stays mounted, Start/End are explicit, there's no automatic reconnect, and the call cleans up when you leave the page or close the tab.
5. Generate the avatar portraits and videos, then add the poster and crossfade player.
6. Tests: the rule that a call or voice tool is refused for revoked or ungranted agents, and that voice Meta model calls count toward the daily cap.
7. Check it in a browser: a real spoken back-and-forth, one tool call and a correction, End during startup and while the agent is speaking, and Activity entries.

## Technical details
- Live model: `openai/gpt-live-1.1` through `connectLive` with `delegation: { type: "client" }`. The background text model for the relay's Responses calls must be on the workspace retention allow-list: `openai/gpt-6.1-terra` (responses), the same model `summarize_result` uses.
- Server: `src/lib/live-relay.server.ts`, with the owner session checked on the relay socket. One run ID per call, and verified tool results returned to the same delegation.
- Client: `src/hooks/use-live-voice.ts`, plus `src/components/console/LiveCall.tsx` and `AvatarVideo.tsx`.
- Heartbeat and stop behaviour follow the skill's lifecycle reference: 12-second media grace, 5-second heartbeat deadline, 15-second final drain.
- Agent persona and language come from the agent's name and description; the opening greeting uses the relay's `openingInstructions`.
- Persist video file paths per agent with a new nullable `agents.avatar_key` column (the colour avatar is used when it's empty).
- AGENTS.md rule: voice tools reuse the console permission path. Why: never more than the agent may do.

## Open limits
- Calls bill to workspace credits for each session.
- Sub-400ms response is not guaranteed; it gets measured during testing.
- The live site gets calls only after publishing.

## Optional ideas
- Save call transcripts to Conversations or Files (agents off by default).
- Let agents start calls from their own `/me` dashboard.

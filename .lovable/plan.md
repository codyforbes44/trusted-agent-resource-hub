# Fix the "l is not a function" crash on the live site

## What's confirmed
- The crash comes from React's effect-cleanup step in the live bundle: a screen effect handed back a value that is not a cleanup function, and React tried to call it while leaving or re-rendering the page.
- It fired while the agent console was loading its recent activity (the request for the last 30 entries), so the console page and the shared layout around it are the first suspects.
- A scan of the source and the live bundle found no obvious culprit (no async effects, no effect returning a promise), so the exact component is not yet pinned down.

## Steps
1. Reproduce in the preview signed in as the owner: open Agents, open an agent's console, start and end a voice call, then navigate away. Capture the full component trace from the development build, which names the component instead of minified letters.
2. Fix the effect that trace names so it returns nothing or a real cleanup function.
3. Rewrite the remaining one-line effects (Connect, API keys, Agent editor cap field, console auto-scroll, agent Connect) as block bodies, so none can accidentally return a value.
4. Re-run the same click path in the preview and confirm no error; run tests and build.
5. Publish so the live site gets the fix.

## Technical details
- Crash site: `commitHookEffectListUnmount` (minified `Hc`) calling `inst.destroy`, which is set to an effect's return value.
- Files likely touched: `src/routes/_authenticated/agents_.$agentId_.console.tsx`, `src/components/console/*`, `src/hooks/use-live-voice.ts`, `src/routes/_authenticated/{connect,api-keys}.tsx`, `src/routes/me/connect.tsx`, `src/components/hub/AgentEditor.tsx`.
- No data, permissions or schema changes.

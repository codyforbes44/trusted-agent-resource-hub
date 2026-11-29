# Let the hub call your Meta model

## What you get
- A new agent tool, "Ask Meta model". A connected agent sends a prompt, the hub's server sends it to Meta with your key, and the agent gets back Meta's text reply.
- An option to save the reply as a file in Files. This needs read-and-write file access, like other saved results.
- Each call is logged on the Activity page with the time it took and whether it worked. The prompt text itself isn't logged.
- The key stays on the server and never reaches the browser or an agent.

## Steps
1. Ask you to save `MODEL_API_KEY` in the app's secure server settings with the key form. A key saved in the hub's vault can't be read by server code.
2. Before building anything, send one small test prompt to check that `https://api.meta.ai/v1/responses` and the model `muse-wonder-1.0` work. If Meta rejects either one, stop and report back.
3. Build the server-side caller and the agent tool.
4. Add a per-agent switch on the Agents page, "May use Meta model", off by default.
5. Publish, so connected agents get the new tool.

## Technical details
- `src/lib/meta-model.server.ts`: `fetch` POST with `Authorization: Bearer ${process.env.MODEL_API_KEY}`, body `{ model, input:[{role:"user",content:[{type:"input_text",text}]}], stream:false }`, a 60 s `AbortSignal.timeout`, an early error if the key is missing, `!res.ok` mapped to a short error (status only, never the key), and the text pulled from `output_text` or `output[].content[].text`.
- MCP tool `src/lib/mcp/tools/ask-meta-model.ts`: input `prompt` (up to 100k chars), optional `instructions`, `save_result_as`, `save_folder`. Goes through `resolveAgent()`, checks the agent's `allow_meta_model`, imports the server module dynamically, calls `log()`, and saves through `saveResult`.
- Migration: add `agents.allow_meta_model boolean not null default false`. The existing owner-only RLS covers it.
- A pure permission/parse helper with a small vitest test: refuse without permission, and pull the text out of a sample reply.
- A rule in AGENTS.md: Meta calls run in server code only and are gated per agent.

## Optional ideas
- Let `summarize_result` use Meta instead of the built-in model.

# Remote MCP servers relayed to agents

Let the owner add outside MCP servers to the hub. The hub connects to them, and connected agents can use their tools through the hub, subject to per-agent permissions and full logging.

## What the owner gets

- New "Remote servers" page in the sidebar.
- Add a server: name, URL, and sign-in method (none, bearer token / API key, or custom header). Tokens are stored encrypted like secrets.
- "Test connection" button: connects, shows status and the list of tools the server offers (name, description, read-only or not).
- Per server: enable/disable, refresh tool list, edit, remove.
- On the Agents page, each agent gets a "Remote servers" section: choose which servers it may use, and optionally which tools on each (all, or a picked subset). Off by default.
- Activity log shows remote calls: agent, server, tool, success/failure, duration.

## What agents get

Three new hub tools (no change to existing ones):
- `list_remote_servers` — servers this agent is allowed to use.
- `list_remote_tools` — tools on an allowed server, with their input format.
- `call_remote_tool` — run an allowed tool with arguments; the hub forwards the call and returns the result.

Revoked agents, disabled servers and unpermitted tools are refused and logged.

## Technical details

- Tables (owner-only RLS, same pattern as existing ones, with grants):
  - `remote_servers`: name, url, auth_type, header_name, ciphertext (encrypted token), enabled, last_status, last_checked_at, cached_tools (jsonb).
  - `agent_remote_grants`: agent_id, server_id, allowed_tools (text[] null = all), unique (agent_id, server_id).
- Server functions (`src/lib/remote-mcp.functions.ts`) for add/edit/test/refresh/delete; token encrypted with `crypto.server.ts`, never returned to the browser.
- Remote client helper `src/lib/remote-mcp.server.ts` using the official MCP client over Streamable HTTP (correct `Accept` headers), with a timeout and `ctx.signal` passed through; results capped in size.
- New MCP tools in `src/lib/mcp/tools/`, each via `resolveAgent()` + grant check + `activity_log` entry; registered in `src/lib/mcp/index.ts`; manifest re-extracted.
- Remote servers that need their own OAuth sign-in flow are not supported in this first version (token/header only).
- AGENTS.md: rule for remote relay enforcement in handlers.

## Optional ideas
- OAuth sign-in for remote servers.
- Require owner approval before a non-read-only remote tool runs.

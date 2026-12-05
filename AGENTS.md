<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Single-owner app: the first signed-up user is recorded in `public.app_owner` by a trigger; every RLS policy requires `owner_id = auth.uid()` AND `is_owner()`. Why: one person owns all agent resources.
- Secret values are AES-GCM encrypted in server code (`src/lib/crypto.server.ts`) with the `VAULT_ENCRYPTION_KEY` secret; only `ciphertext` is stored. Never select `ciphertext` into the browser. Why: the database never holds plaintext.
- MCP server lives in `src/lib/mcp/` (one tool per file). Agents are identified by OAuth `client_id` (auto-registered in `agents` on first call); every handler goes through `resolveAgent()` for revocation checks and writes `activity_log`. Why: per-agent permissions on top of the owner's RLS.
- Agent permissions (file_access, secret_grants, agent_visible) are enforced in MCP handlers, since the token acts as the owner under RLS. Why: RLS cannot distinguish agents.
- Sign-in is email/password at `/login`, which must honour the `next` param (OAuth consent return). Protected pages live under `src/routes/_authenticated/`.
- WebMCP browser tools are read/filter only and wrapped with `runWebMCPTool`.
- Remote MCP relay: owner-added servers live in `remote_servers` (token encrypted in `ciphertext`, never selected into the browser); per-agent access in `agent_remote_grants` (`allowed_tools` null = all). The hub calls remote servers from server code (`src/lib/remote-mcp.server.ts`) and MCP handlers enforce grants + log every call. Why: agents never see remote credentials and RLS cannot distinguish agents.
- Sending stored files to remote servers (`call_remote_tool` `files`) is gated by `agent_remote_grants.allow_files` plus the agent file permissions, checked in `src/lib/mcp/file-forward-rules.ts` and logged per file; files over the inline limit go as short-lived signed URLs. Saving a remote result (`save_result_as`) needs write file access. Why: files leave the hub only with explicit per-agent, per-server consent.
- AI summaries (`summarize_result`) call the Lovable AI Gateway from `src/lib/summarize.server.ts` (dynamic import in the handler) with a model on the workspace retention allow-list; output is saved as a Markdown file via `saveResult`. Why: keep gateway calls server-only and reuse file write permissions.
- Remote OAuth (`remote-oauth.server.ts`): discovery + DCR + PKCE; verifier encrypted in `oauth_pending`, single-use `oauth_state_hash` at `/api/public/remote-oauth/callback`; tokens encrypted in `oauth_ciphertext`, never in the browser. Why: remote sign-in without exposing tokens.
- Inbox `/api/public/inbox/$serverId` must verify the Bearer secret against `inbox_secret_hash` before any write, cap size/rate, and return no data; agents read via `list_instructions` only with `allow_instructions`. Why: public endpoint, untrusted caller.
- Companion conversations live in `conversation_entries` (source inbox|pull|relay); text is parsed by `src/lib/transcript-parse.ts` and stored via `conversations.server.ts`. Inbox posts, `pull_conversation` / the Pull button (remote `ask`) and relayed `ask`/`say` calls all feed it. Why: Animate's mobile app is audio-only and exposes no transcript export.
- Meta model calls (`ask_meta_model`) run only in server code (`src/lib/meta-model.server.ts`) with the `MODEL_API_KEY` project secret, gated per agent by `agents.allow_meta_model`. Why: the key never reaches agents or the browser.
- Agent accounts: an agent may sign in with its own account, linked via `agents.user_id`. Non-owner callers resolve through `resolveAgentAccount` (never auto-registered) and act for the owner under agent-scoped RLS built on security-definer helpers (`my_agent_id`, `agent_owner_id`, `my_file_access`, `my_agent_server_ids`, `my_secret_ids`); handlers still enforce every permission. Why: activity and access tie to each agent's own identity.
- `/zapier` reuses the remote-server relay (OAuth, per-agent grants) and the inbox for Zap events; Zapier is the remote server named "Zapier". Why: one permission path.
- Agent-account tokens get a `client_id` claim (`agent:<email>`) from `public.custom_access_token_hook` (only for non-revoked `agents.user_id` links; returns claims unchanged on any error) so `requireOAuthClientClaim` stays on. Why: agents sign in as themselves without weakening the MCP check.
- `/mcp` 401/403s are logged by `mcpAuthLogMiddleware` (`src/start.ts`): JWKS-checked, classified (`mcp-auth-rules.ts`), capped, into `mcp_auth_failures`; header `x-hub-mcp-build` = `MCP_BUILD_MARKER` (bump on changes). Never store tokens. Why: owner sees failed connections.
- Secrets in `PROTECTED_SECRET_NAMES` (`src/lib/secret-rules.ts`, e.g. MODEL_API_KEY) are denied and logged by `get_secret` regardless of grants, and their grant checkbox is disabled. Why: server-only keys never reach agents.
- Agent dashboard `/me` (agents redirected from `_authenticated`): agent-scoped RLS; reveal reuses `getSecretForAgent`; logs `dashboard: <action>`. Why: agents never open the owner's hub.
- Owner and agent pages share `HubShell` + `components/hub/blocks.tsx`; destructive actions confirm. Why: one mobile-first layout.
- `remote_servers` credential columns aren't granted to `authenticated`; server code loads them via `withCreds()` after a user-scoped read proves access. Why: no signed-in user reads credentials.
- Owner console (`agent-console.functions.ts`) acts for one agent with its grants/caps, logs `console: <action>`. Why: never more than the agent may do.
- Live voice (`/api/live`, `live-relay.server.ts`): `voiceCallRefusal` (owner, or agent's own account, non-revoked) before a paid session; tools reuse `agent-console.server.ts`. Avatars `public/videos/<avatar_key>*`. Why: voice never exceeds grants.
- Hub API keys: full owner access via `POST /api/public/hub` (`hub-api.server.ts`), not `/mcp` (SDK is OAuth-only); hashes only, protected secrets denied, rate-limited, logged `api key: <name>`; a key's `agent_id` gets `last_seen_at` bumped per call. Why: OAuth-less scripts.
- REST services: `remote_servers.kind='rest'`; agents use `call_external_api`, gated by `allowed_methods` (null = all), pinned by `buildExternalUrl`. Why: one grant path.
- Island game (`/api/public/game/{moment,interaction,replies}`, `/game/panel`, owner page `/game`): public GET addresses verified by a game code (`k=`) whose SHA-256 is in `game_settings`; rules in `game-rules.ts`, server helpers in `game.server.ts`; visitors may only write guestbook/Ask Leila posts, capped per hour. Why: the game can't hold a key, so the code only reaches game data.

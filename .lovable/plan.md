# Remote servers: Google/OAuth sign-in and incoming instructions

Two additions to the Remote servers page:

1. Connect to servers that make you sign in through a login page, such as "Sign in with Google", instead of a pasted token.
2. Give each server a private inbox address, so the remote service can send instructions to the hub and your agents can pick them up.

## What you get

**Sign-in option**
- When you add or edit a server, a new sign-in method sits next to "None", "Bearer token" and "Custom header": **"Sign in with account (OAuth)"**.
- Click **Connect** and a sign-in window opens on the remote service. There you use whatever login it offers, such as Google, and approve access. The window then closes and the server shows "Connected as …" when the service reports who you are.
- The hub keeps that sign-in fresh by itself. If it runs out or you revoke it, the server shows "Sign-in needed" and a **Reconnect** button.
- **Disconnect** removes the stored sign-in.

**Incoming instructions**
- Each server gets an **Inbox** section. Turn it on to get a private address and a secret to paste into the remote service's settings, for example Animate's webhook setup for Ani.
- The remote service posts short messages to that address. Messages without the right secret are rejected.
- The Inbox shows each message with its time and whether an agent has read it. You can delete messages or turn the inbox off, which also makes the old secret stop working.
- On the Agents page, each remote server grant gets a "May read instructions from this server" switch. It is off by default.
- Agents get two new hub tools: `list_instructions`, for new messages from servers they're allowed, and `mark_instructions_read`. Both are logged in Activity.

## Limits

- The OAuth sign-in only works with servers that support standard MCP sign-in, which most hosted ones do, Animate included. Servers that only accept a Google account directly, with no MCP sign-in, are not supported.
- The inbox receives text messages only, up to 20 KB each. The hub does not act on them by itself: agents read and act on them.

## Technical details

- Migration:
  - `remote_servers`: add `oauth` to the allowed `auth_type` values, plus `oauth_meta jsonb` (authorization server endpoints, client_id from dynamic registration), `oauth_ciphertext` (encrypted access/refresh tokens and expiry), `oauth_account`, `inbox_enabled`, and `inbox_secret_hash`.
  - `agent_remote_grants.allow_instructions boolean default false`.
  - New table `remote_instructions` (owner_id, server_id, text, created_at, read_at, read_by_agent_id): owner-only RLS, grants, and an index on (server_id, created_at).
- OAuth (`src/lib/remote-oauth.server.ts` + `remote-oauth.functions.ts`): protected-resource metadata discovery, authorization-server metadata, dynamic client registration, PKCE (S256) with state stored encrypted in a short-lived signed cookie, and refresh before expiry. The callback route is `src/routes/api/remote-oauth/callback.ts`: it checks state and the owner session, then exchanges the code. Tokens never reach the browser. `RemoteSession.buildHeaders` uses the OAuth token, refreshes it on a 401, and retries once.
- Inbox endpoint `src/routes/api/public/inbox/$serverId.ts`: POST `{ text }`, verifies `Authorization: Bearer <secret>` against a SHA-256 hash with a timing-safe compare, validates with Zod, caps size and rate (50 per hour per server), and inserts with the admin client only after it verifies the caller. It returns no data.
- The secret is generated server-side, shown once, and can be rotated.
- MCP tools `list-instructions.ts` and `mark-instructions-read.ts` go through `resolveAgent()` with a grant and `allow_instructions` check and write to `activity_log`. Re-extract the manifest.
- UI: auth option, Connect/Reconnect/Disconnect and the Inbox panel in `remote-servers.tsx`; the switch in `agents.tsx`; `hub-queries.ts` updated, never selecting ciphertext or hash columns.
- AGENTS.md: rules for remote OAuth token storage and for verifying the inbox endpoint.
- Tests: inbox secret check (wrong or missing secret refused), instruction access rules (switch off or no grant refused), and token-expiry refresh decision.

## Optional ideas

- When a server offers a webhook-link tool (like Ani's `session_link_webhook`), the hub could call it automatically to register its inbox.
- A notification on the dashboard when new instructions arrive.

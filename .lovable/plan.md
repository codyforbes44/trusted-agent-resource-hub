# Full access API keys

Two directions: the hub issues keys so outside apps can use it, and the hub stores an outside service's key so it can call that service.

## What already exists
Remote servers already accept a pasted "Bearer token / API key" or custom header, but only for MCP servers. There is no way for a script or app to reach the hub without signing in through OAuth.

## Part 1 — Hub-issued API keys
- New "API keys" page (owner only): Create key, name it, pick an expiry (30 / 90 days / never), see last used, revoke.
- The full key is shown once at creation with a copy button and a warning; afterwards only its first characters show.
- A key gives full access: everything the owner can do through the hub's MCP tools (files, secrets including revealing values, remote tools, Meta model, activity). Protected server-only secrets such as MODEL_API_KEY stay blocked.
- Use: send `Authorization: Bearer hub_…` to the hub's MCP address. Every call is logged in Activity as "api key: <name>".
- Revoking takes effect on the next call. Destructive confirm on revoke.

## Part 2 — Connect outside services with their key
- Remote servers gain a second kind: "API (REST)" alongside "MCP server". Owner enters base URL, how the key is sent (Bearer, custom header or query parameter) and the key.
- New MCP tool `call_external_api` (method, path, body) lets granted agents call it; per-agent grants reuse the remote-server grant screen, with allowed methods (read-only GET, or all).
- The key is never shown to agents or the browser; requests are limited to the saved base URL; responses carry the untrusted external-content label and are size-capped.

## Technical details
- Table `hub_api_keys` (owner_id, name, prefix, key_hash sha-256, expires_at, last_used_at, revoked_at); owner-only RLS, hash never selected into the browser.
- `/mcp` auth: tokens starting `hub_` are checked against the hash server-side and resolve to a synthetic "API key" agent with full permissions; otherwise existing OAuth path unchanged. Rate limit per key.
- `remote_servers.kind` ('mcp' | 'rest') and `key_location` columns; `agent_remote_grants.allowed_methods`. REST calls in `src/lib/external-api.server.ts`, HTTPS only, no redirects off-host, private IPs blocked.
- Tests: key hashing/expiry/revocation rules, protected-secret block for API keys, REST path stays on base URL, method grant check.
- Manifest re-extracted (17 tools); republish needed.

## Optional ideas
- Scoped keys (read-only, files-only) instead of only full access.

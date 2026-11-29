# Agent Resource Hub

A private command center where you (the single owner) manage files, secrets and agent identities, and an MCP server that connected AI agents use to reach those resources under your rules.

## What you get

**Sign-in**
- Owner account with email and password. The first account created becomes the owner, and sign-up closes after that.

**Dashboard (home)**
- Counts of files, secrets, agents and recent agent calls.
- A live activity feed showing which agent did what, and when.
- Quick actions: upload a file, add a secret, connect a new agent.

**Files**
- Drag-and-drop upload, folders, search, preview (images, text, PDF), rename, delete.
- Per-file "agents can access" toggle.

**Secrets vault**
- Add, edit, rotate and delete named secrets. Values stay masked and can be revealed on request.
- Values are encrypted at rest.
- For each secret, choose which agents may read it. Agents can read only the secrets you granted them.

**Agents (identity)**
- Each AI client that connects appears as an agent card with its name, when it connected and when it was last active.
- Per-agent permissions: files (none / read / read and write), and which secrets it may read.
- Revoke an agent instantly.

**Activity log**
- Every agent tool call: the agent, the tool, the resource it touched, whether it succeeded, and the time. You can filter by agent or tool.

**Connect page**
- The MCP server address, plus copy-paste setup steps for Claude, ChatGPT, Cursor and other clients.

## Look and feel
A dark "mission control" design: near-black graphite with one electric-lime accent, a monospace font for data, a crisp sans-serif for headings, a dense left sidebar, and command-palette search (⌘K). It works well on phones, with a bottom tab bar.

## MCP tools agents get
- `whoami`: the agent's identity and permissions
- `list_files`, `read_file`, `upload_file`, `delete_file` (respecting each agent's file permission)
- `list_secrets`: names only, filtered to granted secrets
- `get_secret`: the value, only when that agent was granted that secret
- `list_activity`: the agent's own recent calls

Agents connect through OAuth: you approve each new agent on a consent screen in the app.

## Technical details
- Enable Lovable Cloud (database, auth, storage). Turn on email auth and the managed OAuth server, and add the consent route at `src/routes/[.]lovable.oauth.consent.tsx`.
- Tables: `agents` (oauth client_id, name, file_access, revoked, last_seen), `secrets` (name, encrypted value, using pgcrypto with a key from `generate_secret`), `secret_grants` (agent_id, secret_id), `files` (storage path, folder, size, mime, agent_visible), `activity_log`. RLS is owner-only, and every table gets GRANTs.
- Private storage bucket `agent-files`.
- MCP: `@lovable.dev/mcp-js` with `mcpPlugin()` at `/mcp`, title "Agent Resource Hub", name `agent-resource-hub`, and one tool per file in `src/lib/mcp/tools/`. Each handler validates the OAuth token, maps the client_id to the agent row (auto-created on first connect), checks revocation and grants, and logs to `activity_log`. Secret decryption runs server-side through a security-definer function that checks grants.
- WebMCP browser tools on the Files, Secrets (names only) and Activity screens, for reads and filters.
- Owner-only server functions for the UI. TanStack Query, with routes `/`, `/files`, `/secrets`, `/agents`, `/activity`, `/connect` and `/login`.
- Extract the MCP manifest. Publish so external agents can connect.

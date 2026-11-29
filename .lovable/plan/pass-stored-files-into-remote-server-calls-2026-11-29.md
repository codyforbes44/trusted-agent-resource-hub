# Pass stored files into remote server calls

Let a connected agent send one of your stored files to a remote MCP server tool by referring to it by name. The hub fetches the file itself, so the agent doesn't have to download it and paste it back in. You decide per agent and per server whether files can leave the hub this way.

## What you get

- On the Agents page, each remote server grant gets a new switch: "May send my files to this server". It is off by default.
- When it is on, the agent can send a file only if it could already read that file (file access is read or read/write, and the file is visible to agents).
- The Activity log shows each file sent: agent, server, tool, file name, size, and whether it worked.
- On the Remote servers page, each server shows a small "files allowed for N agents" note.

## What agents get

- `call_remote_tool` gets an optional `files` field: a list of `{ argument, file }` pairs. The hub puts the file contents into that argument before it forwards the call.
- Text files go in as plain text. Other files go in as base64 with their name and type.
- Refused with a clear message (and logged) when: the switch is off, the agent can't read the file, the file is hidden from agents, or the file is too big.

## Limits

- 10 MB per file and 20 MB per call, so calls stay within the server's limits.
- Files only go out to servers you turned on and granted. Remote servers still can't reach into the hub on their own.

## Technical details

- Migration: `agent_remote_grants.allow_files boolean not null default false`. Existing RLS and grants already cover it.
- New helper `src/lib/mcp/file-forward.ts`: resolves the file by name or id through the caller-scoped client, checks `file_access` and `agent_visible`, downloads from the `agent-files` bucket, and enforces size caps. It shares the checks with `read_file`.
- `call-remote-tool.ts`: extend the input schema, load `allow_files` in `loadGrantedServer`, inject the contents into the arguments, and log one `activity_log` row per file plus the call.
- UI: a switch in the remote grant section of `agents.tsx`, the count in `remote-servers.tsx`, and `allow_files` added to the queries in `hub-queries.ts`.
- Re-extract the MCP manifest; add an AGENTS.md rule that file forwarding is enforced in the handler.
- Test: a unit test for the permission checks (switch off, no file access, hidden file, too big → refused).

## Optional ideas

- Send a short-lived download link instead of the file contents, for large files.
- Let agents save a remote tool's result as a new stored file.

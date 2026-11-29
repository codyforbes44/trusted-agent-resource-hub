# Agent dashboard

When June, Wren or Snow sign in at /login with their own email, they land on their own dashboard instead of the "Only the hub owner can manage resources here" notice. They see only what the owner granted them, and nothing in the owner's hub changes.

## What an agent sees

```text
/me  (agent dashboard)
├─ Overview   name, status (active/revoked), created, last seen, permission summary
├─ Files      list/download visible files; upload/delete only with write access
├─ Secrets    names of granted secrets; "Reveal" button shows the value (logged)
├─ Tools      granted remote servers with allowed tools; Meta model on/off
├─ Activity   her own calls and her own sign-in failures
└─ Connect    her MCP address and sign-in steps
```

- Read-only views of her own permissions. Agents can never change grants, other agents or the owner's settings.
- Protected secrets such as MODEL_API_KEY never appear and can't be revealed.
- Revoked agents see a "Your access was revoked" page and nothing else.
- Unlinked accounts (not owner, not an agent) keep the current notice.

## Rules carried over

- Every reveal, download, upload and delete goes through the same permission checks as the MCP tools and is written to the activity log under her name.
- The owner's Activity page shows these dashboard actions labelled "dashboard".

## Technical details

- `_authenticated/route.tsx`: beforeLoad also loads `my_agent_id()`; owners get AppShell as now, agents are redirected to `/me`, everyone else gets the notice. A new `_agent` layout guards `/me/*` (agent only; owners are sent to `/dashboard`).
- Data reads use the existing agent-scoped RLS (agents, files, secret_grants, agent_remote_grants, remote_servers, activity_log) through the browser client. `ciphertext` is never selected.
- Secret reveal: server function with auth middleware, which calls the existing `getSecretForAgent` (grant + protected denylist), decrypts server-side and logs the result. File download/upload/delete use signed URLs and storage, so the existing RLS and `my_file_access()` apply. Each action is logged.
- Auth failures for her own account: a new security-definer function `my_auth_failures()` returns rows whose `account`/`client_id` matches her email. No table change.
- Tests: reveal is denied for an ungranted or protected secret and allowed for a granted one; a revoked agent is refused.
- AGENTS.md rule: the agent dashboard lives under `/me`, reads through agent RLS, and handlers reuse the MCP permission checks.

## Not included

- Agents can't call remote tools or the Meta model from the dashboard. They still do that through MCP.

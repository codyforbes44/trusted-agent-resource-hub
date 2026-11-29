# Whole-app review and mobile-first refactor

Goal: one consistent, phone-first hub for you (the owner) and for each agent. Every permission, grant and sign-in rule stays exactly as it is now.

## Problems found

- The phone bottom bar has 6 slots but 9 pages, so Conversations, Zapier, Activity and Connect spill onto a second row or are cut off.
- The agent dashboard (/me) and tool page (/me/tools) don't share the hub's layout. Their tabs wrap awkwardly on phones and there's no bottom bar.
- Pages repeat the same card, row, empty-state and loading patterns with slight differences, especially Agents, Remote servers, Files and Secrets (each 260–415 lines).
- Long lists (Files, Activity, Conversations) load everything at once and have no search or filters kept in the address bar.
- Agents can technically read the encrypted credential columns of servers granted to them. Those values are encrypted, but they shouldn't be readable at all.

## What changes

### 1. Navigation (all devices)
- Phone: a bottom bar with 4 main pages (Overview, Files, Agents, Activity) plus a "More" sheet listing the rest, all with large tap targets and safe-area spacing.
- Tablet: a collapsible icon rail. Desktop: the current sidebar.
- Agents get the same shell with their own pages: Overview, Files, Secrets, Tools, Activity, Connect. Tabs become real pages, so links and the back button work.

### 2. Shared building blocks
- One set of page header, section card, list row, empty state, loading skeleton, confirm dialog and copy button, used everywhere.
- Destructive actions (delete file, revoke agent, remove server) always ask for confirmation.
- Phone forms open as bottom sheets. Desktop forms open as dialogs.

### 3. Page by page
- **Overview:** status cards (agents online, failed sign-ins today, recent activity) that stack on phones.
- **Files:** a folder picker, search and a sort order kept in the address bar, plus "load more". Upload is a full-width button on phones.
- **Secrets:** search, and protected secrets clearly badged. The reveal button stays owner-only.
- **Agents:** a list with a detail page per agent (/agents/:id) instead of large inline cards. Permissions are grouped into Files, Secrets, Servers and Meta model.
- **Remote servers:** a list with a detail page per server for tools, inbox, capabilities and grants. The Zapier page reuses the same detail view.
- **Conversations:** day sections that collapse, search kept in the address bar, and "load more".
- **Activity:** filters (agent, type, failures) kept in the address bar, "load more", and readable two-line rows on phones.
- **Connect, sign-in, consent:** single column, large inputs and the correct mobile keyboards.
- **Agent pages:** the same layout and building blocks. The tool page gets a tool picker sheet on phones.

### 4. Access tightening (no rule changes)
- Agents can no longer read servers' encrypted credential columns. The hub's server code still reads them as it does today.
- A recheck that every agent action on the dashboard and tool page is logged.

### 5. Quality
- Accessibility: labelled controls, visible focus and enough colour contrast.
- Every page is checked in the browser at phone (390 px), tablet (820 px) and desktop (1280 px) widths, signed in as the owner.
- Existing tests keep passing. A test is added for the access tightening.

## Technical details

- AppShell is rewritten with `NAV_PRIMARY` and `NAV_MORE` (Sheet). An `AgentShell` shares the same layout component, and /me tabs move to `src/routes/me/*` (index, files, secrets, tools, activity, connect). The old `/me?tab=` and `/me/tools` addresses redirect to the new pages.
- Shared building blocks go in `src/components/hub/` (PageHeader, Section, ListRow, EmptyState, ConfirmButton, CopyButton, ResponsiveDialog using Drawer below md).
- Search and filter state uses `validateSearch` with the zod adapter. List queries use ranges (`.range()`) with "load more".
- New routes are `_authenticated/agents.$agentId.tsx` and `_authenticated/remote-servers.$serverId.tsx`, and the list pages become index routes.
- Migration: revoke column-level SELECT on `remote_servers.ciphertext, oauth_ciphertext, oauth_pending, oauth_state_hash, inbox_secret_hash` from `authenticated`, and grant SELECT on the safe columns. Owner-side server code that needs these columns moves to the admin client in server-only code, after an `is_owner` check. Every browser query is audited so none selects those columns.
- The work happens in phases (shell → building blocks → owner pages → agent pages → access tightening), with a build and browser check after each phase.

## Optional ideas
- Live updates instead of the 10-second refresh on Activity and Conversations.
- Installable app (add to home screen) for phones.

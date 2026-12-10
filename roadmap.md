# Roadmap — mobile-first refactor
- [x] Per-agent file ownership, account/storage isolation, and careful folder-name backfill (Snow 1; June 0; Wren 0; unassigned 0)
- [x] Scope MCP, forwarding, voice, dashboard files and owner directory/sharing controls
- [x] Directory tests, full 107-test suite, automatic production build, and exact backfill report
- [ ] Agent-directory signed-in browser verification — specific owner/agent session approval unavailable; no access rules weakened for testing
- [x] Snow-only Woody Ford Campaigns panel using the owner's existing file access
- [x] Campaign visibility tests, full 91-test suite, and automatic production-build result
- [ ] Snow campaign owner browser verification — blocked because owner-session approval is unavailable; requester account correctly denied owner access
- [x] Shared shell (phone bottom bar + More sheet, tablet rail, desktop sidebar)
- [x] Shared building blocks (Section, ListRow, ConfirmButton, CopyButton, ResponsiveDialog, LoadMore)
- [x] Agent pages as real routes under /me
- [x] Hide remote-server credential columns from signed-in users
- [x] Owner pages: Activity, Files, Secrets, Conversations (search/filters in URL, load more, confirms)
- [x] Owner pages: Agents and Remote servers detail pages
- [x] Overview, Connect, sign-in polish
- [x] Browser check at 390 / 820 / 1280 as owner

# Remote-content hardening
- [x] Label list_instructions and pull_conversation response text as untrusted external content
- [x] Default remote-created inbox, conversation, and knowledge files to agents-can-access off
- [x] Show external-content notes and clear file-sharing state in owner UI
- [x] Run security tests, full test suite, typecheck, and 16-tool manifest extraction
- [ ] Owner-session browser verification — blocked because specific-owner session approval is unavailable in this sandbox

# Meta model access controls
- [x] Add per-agent daily cap with default 50 and preserve existing access switches
- [x] Make every new-agent path explicitly opt out of Meta access
- [x] Enforce and log UTC-daily cap in ask_meta_model and the agent dashboard
- [x] Add usage display and owner cap control to the agent page
- [x] Run rule tests, 44-test suite, typecheck, and 16-tool MCP manifest extraction

# Gemini provider migration
- [ ] Switch summaries and voice transport to Google Gemini with existing server-only credentials
- [ ] Provide Gemini cron authentication without editing platform-generated modules; verify schedule usage
- [ ] Add integration/regression tests, run full suite, verify production build and provider calls

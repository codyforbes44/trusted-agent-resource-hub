# Roadmap — mobile-first refactor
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

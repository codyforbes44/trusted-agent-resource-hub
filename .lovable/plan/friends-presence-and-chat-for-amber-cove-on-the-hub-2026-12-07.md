# Friends, presence and chat for Amber Cove (on the Hub)

Visitors already reach the Hub panel with the game code and their name (`guest=`). This adds a Friends tab and a Chat tab to that panel, plus presence driven by the moments the game already sends.

## What visitors get
- **Friends tab**: list of friends with where each was last seen ("Miya — at the Commons, 3 min ago"), incoming/outgoing friend requests, Accept / Decline / Remove, and a "People on the island now" list to send requests from.
- **Chat tab**: one conversation per friend, newest at the bottom, updates live without reloading. Text only, short messages, rate-limited.
- **Presence**: every moment the game sends (arrived, check, scene changes) updates that visitor's place and time. "Online" means a moment in the last 5 minutes.
- Panel opens straight to a tab with `tab=friends` or `tab=chat` (and `with=<friend>` to open one conversation), so the game's Friends button can link there.

## What you (owner) get
- On the Island game page: a Friends & chat section showing visitor count, recent messages, and the ability to hide a message or block a visitor name.

## Visitor identity (important)
Names in the address can be typed by anyone holding the game code. To stop someone posing as "Miya":
- The first time a name opens the panel, the Hub issues a private visitor pass kept in that device's browser; that name is then claimed by that pass.
- Friend requests and chat require the pass. A claimed name opened on another device shows "This name is in use" until the owner releases it from the Island game page.
- Presence from game moments stays name-based (the game can't hold the pass), so it shows place only, never messages.

## Limits
- Works in a normal browser now; inside the game only once the Web View test passes.
- No voice/video, no Unity Friends/Vivox, no link to Hub agents, files or secrets.

## Technical details
- New tables (owner-scoped RLS, visitors never query directly; all access through server code checking the hashed game code): `game_visitors` (name, pass hash, last_scene, last_seen_at, blocked), `game_friendships` (requester, addressee, status pending|accepted|declined), `game_chat_messages` (from, to, body ≤500 chars, hidden).
- `moment.ts` upserts `game_visitors.last_scene/last_seen_at`.
- New server functions in `game-panel.functions.ts`: claim/verify pass, list friends+presence, send/respond/remove request, list/send messages; all rate-limited, rules in `game-rules.ts` with tests (pass required, only accepted friends can chat, blocked names refused, message length).
- Live updates via the cloud-realtime doorbell pattern (signal only, no message content broadcast), with polling fallback.
- `game.panel.tsx` tabs grow from 5 to 7 (`friends`, `chat`); tab bar scrolls on phones.
- Island game owner page: moderation section.
- AGENTS.md rule for visitor passes; tests + build; publish.

# Public game addresses on the Hub (taking over from cove.3bi.io)

## Goal
The island game loads Hub addresses instead of cove.3bi.io ones, with the same shape, so the Unity build only needs its base address and code swapped. Any key the Hub needs to reach other services (Zapier, Ani, cove) stays in the Hub's server code.

## Addresses (placeholders in caps)
```text
Moments       https://tah.3bi.io/api/public/game/moment?k=GAME_CODE&event=EVENT&guest=GUEST_NAME&scene=SCENE_NAME&note=NOTE
Interactions  https://tah.3bi.io/api/public/game/interaction?k=GAME_CODE&who=CHARACTER_NAME&guest=GUEST_NAME&scene=SCENE_NAME&said=WHAT_THEY_SAID
Pick up       https://tah.3bi.io/api/public/game/replies?k=GAME_CODE&guest=GUEST_NAME&scene=SCENE_NAME
Mark sent     https://tah.3bi.io/api/public/game/replies?k=GAME_CODE&ack=INTERACTION_ID
Panel         https://tah.3bi.io/game/panel?k=GAME_CODE&guest=GUEST_NAME&tab=news|guestbook|leila|replies|messages
Device check  https://tah.3bi.io/game/panel/check?k=GAME_CODE
```
Events: arrived, greeted, tour_finished, flight, villa_entered, outfit_changed, owner_unlocked. Spaces are written as %20.

## About "key-free"
Unity carries no API key or sign-in, but each address carries a game code (`k=`), as cove does. The code only identifies the game: it can log moments and interactions, read replies and open the panel, and nothing else. It can't touch files, secrets or agents. The owner can make a new code at any time, which retires the old one. A truly code-free address would let anyone on the internet post into the Hub, so it isn't offered.

## What the owner gets in the Hub
- A new **Game** page: the addresses with copy buttons, the code with a "Make new code" button, recent moments, and interactions waiting for a reply with a reply box.
- Panel content managed there too: news posts, guestbook entries (visitors sign them from the panel; the owner can hide any), Ask Leila answers and messages.
- Each moment and interaction is also logged to Activity and can feed the companion inbox (Ani/Leila) and Zapier, like other inbox events.

## Panel page
One page with five tabs (News, Guestbook, Leila, Replies, Messages), phone-first so it stays inside the game's web view. `tab=` picks the starting tab and `guest=` fills in the name. Guestbook signing and Ask Leila are the only things a visitor can write, and both are capped in length and rate.

## Moving off cove
1. Build and publish the Hub version.
2. Use Device check from the phone.
3. Swap the base address and code in Unity.
4. Keep cove running until the new build ships.
Copying cove's existing news, guestbook and replies is optional and needs an export from cove.

## Technical details
- Tables: `game_settings` (owner_id, code_hash, created_at), `game_moments`, `game_interactions` (status pending|replied|delivered, reply), `game_news`, `game_guestbook` (hidden flag), `game_messages`. All are owner-only RLS with grants. Public routes use the server-side admin client only after the code hash matches (timing-safe compare).
- Routes: `src/routes/api/public/game/{moment,interaction,replies}.ts` (GET, Zod-validated, size caps, per-code and per-IP rate limits, CORS for the web view, minimal JSON responses, no private data). The panel lives at `src/routes/game.panel.tsx` with data from server functions that check the code; it sends Cache-Control: no-store and noindex.
- Rules go in `src/lib/game-rules.ts` with tests: code check, event allow-list, caps, and acked replies never returned again.
- Owner page: `src/routes/_authenticated/game.tsx`, plus a HubShell nav entry.
- Zapier/companion fan-out reuses the existing inbox path, server-side.
- The custom domain tah.3bi.io must be live, or the addresses use the lovable.app address until it is.

## Optional ideas
- Forward each moment to cove.3bi.io as well during the switch-over, with cove's code held as a Hub secret.

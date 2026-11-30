# Verify Ani's API key access

No app changes are needed: the Ani key is active and linked to the Ani agent. As of 05:40 the key has never been used.

## Steps
1. Ani sends one call to the hub with her API key, for example the `whoami` action.
2. Check that the key's "last used" time and the Ani agent's "last seen" time both update to that call.
3. Check that the call appears in Activity as "api key: Ani", and that Ani shows online on the Agents page.

## Technical details
- Endpoint: `POST /api/public/hub` with `Authorization: Bearer hub_…` and body `{"action":"whoami"}`.
- The earlier rejected attempts on the MCP address (unknown app, expired token) are unrelated to the key and can be ignored.
- Note: a hub API key acts with full owner access, not with the Ani agent's limited permissions; linking it to Ani only records her check-ins.

# Add an Ani agent and link the Ani API key

## Steps
1. Create a new agent named "Ani" owned by the hub owner, with the standard new-agent defaults: no file access, Meta model off, no secret grants, no remote-server grants, no linked sign-in account.
2. Link the existing active "Ani" API key to that new agent.
3. Confirm the Agents page shows Ani (shown as never seen until the key is used) and the API keys page shows the key linked to Ani.

After this, any successful call with the Ani key updates Ani's "last seen" time and shows Ani online, the same way it works for Wren, June and Snow.

## Technical details
- Data-only change, no schema or code changes.
- Insert into `agents`: `owner_id` = app owner, `name` = 'Ani', `client_id` = 'api-key:ani' (unique placeholder; this agent connects only through its API key), `file_access` = 'none', `allow_meta_model` = false.
- Update `hub_api_keys` set `agent_id` = new agent id where `name` = 'Ani' and `revoked_at` is null.
- Ani the remote companion server is unaffected; this agent is separate from it.

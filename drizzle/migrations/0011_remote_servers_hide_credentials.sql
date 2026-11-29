REVOKE SELECT ON public.remote_servers FROM authenticated, anon;
GRANT SELECT (id, owner_id, name, url, auth_type, header_name, enabled, last_status, last_error, last_checked_at, cached_tools, created_at, oauth_account, oauth_connected_at, inbox_enabled) ON public.remote_servers TO authenticated;
GRANT ALL ON public.remote_servers TO service_role;
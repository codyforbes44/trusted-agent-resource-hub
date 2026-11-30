CREATE TABLE public.hub_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT (id, owner_id, name, prefix, expires_at, last_used_at, revoked_at, created_at) ON public.hub_api_keys TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.hub_api_keys TO authenticated;
GRANT ALL ON public.hub_api_keys TO service_role;
ALTER TABLE public.hub_api_keys ENABLE ROW LEVEL SECURITY;
CREATE INDEX hub_api_keys_owner_idx ON public.hub_api_keys (owner_id, created_at DESC);
CREATE POLICY "Owner selects keys" ON public.hub_api_keys FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "Owner inserts keys" ON public.hub_api_keys FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "Owner updates keys" ON public.hub_api_keys FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "Owner deletes keys" ON public.hub_api_keys FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));

ALTER TABLE public.remote_servers ADD COLUMN kind text NOT NULL DEFAULT 'mcp' CHECK (kind IN ('mcp','rest'));
ALTER TABLE public.remote_servers DROP CONSTRAINT IF EXISTS remote_servers_auth_type_check;
ALTER TABLE public.remote_servers ADD CONSTRAINT remote_servers_auth_type_check CHECK (auth_type IN ('none','bearer','header','query','oauth'));
GRANT SELECT (kind) ON public.remote_servers TO authenticated;

ALTER TABLE public.agent_remote_grants ADD COLUMN allowed_methods text[];
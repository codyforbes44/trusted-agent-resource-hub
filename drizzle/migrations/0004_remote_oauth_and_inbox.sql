ALTER TABLE public.remote_servers DROP CONSTRAINT IF EXISTS remote_servers_auth_type_check;
ALTER TABLE public.remote_servers ADD CONSTRAINT remote_servers_auth_type_check CHECK (auth_type IN ('none','bearer','header','oauth'));
ALTER TABLE public.remote_servers
  ADD COLUMN oauth_meta jsonb,
  ADD COLUMN oauth_ciphertext text,
  ADD COLUMN oauth_pending text,
  ADD COLUMN oauth_state_hash text,
  ADD COLUMN oauth_account text,
  ADD COLUMN oauth_connected_at timestamptz,
  ADD COLUMN inbox_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN inbox_secret_hash text;
CREATE INDEX remote_servers_oauth_state_idx ON public.remote_servers(oauth_state_hash);
ALTER TABLE public.agent_remote_grants ADD COLUMN allow_instructions boolean NOT NULL DEFAULT false;

CREATE TABLE public.remote_instructions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  server_id uuid NOT NULL REFERENCES public.remote_servers(id) ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  read_by_agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL
);
CREATE INDEX remote_instructions_server_idx ON public.remote_instructions(server_id, created_at);
CREATE INDEX remote_instructions_owner_idx ON public.remote_instructions(owner_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.remote_instructions TO authenticated;
GRANT ALL ON public.remote_instructions TO service_role;
ALTER TABLE public.remote_instructions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages remote instructions" ON public.remote_instructions FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE TABLE public.remote_servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL,
  url text NOT NULL,
  auth_type text NOT NULL DEFAULT 'none' CHECK (auth_type IN ('none','bearer','header')),
  header_name text,
  ciphertext text,
  enabled boolean NOT NULL DEFAULT true,
  last_status text,
  last_error text,
  last_checked_at timestamptz,
  cached_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.remote_servers TO authenticated;
GRANT ALL ON public.remote_servers TO service_role;
ALTER TABLE public.remote_servers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages remote servers" ON public.remote_servers FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

CREATE TABLE public.agent_remote_grants (
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  server_id uuid NOT NULL REFERENCES public.remote_servers(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  allowed_tools text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agent_id, server_id)
);
CREATE INDEX agent_remote_grants_server_idx ON public.agent_remote_grants(server_id);
CREATE INDEX agent_remote_grants_owner_idx ON public.agent_remote_grants(owner_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_remote_grants TO authenticated;
GRANT ALL ON public.agent_remote_grants TO service_role;
ALTER TABLE public.agent_remote_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages remote grants" ON public.agent_remote_grants FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
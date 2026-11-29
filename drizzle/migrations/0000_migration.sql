-- Single owner
CREATE TABLE public.app_owner (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  user_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_owner TO authenticated;
GRANT ALL ON public.app_owner TO service_role;
ALTER TABLE public.app_owner ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads own row" ON public.app_owner FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.app_owner WHERE user_id = auth.uid());
$$;
REVOKE EXECUTE ON FUNCTION public.is_owner() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owner_exists()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.app_owner);
$$;
GRANT EXECUTE ON FUNCTION public.owner_exists() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_owner_on_signup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.app_owner (id, user_id) VALUES (true, NEW.id) ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created_claim_owner
AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.claim_owner_on_signup();

-- Agents
CREATE TABLE public.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  client_id text NOT NULL,
  name text NOT NULL,
  file_access text NOT NULL DEFAULT 'read' CHECK (file_access IN ('none','read','write')),
  revoked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  UNIQUE (owner_id, client_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agents TO authenticated;
GRANT ALL ON public.agents TO service_role;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages agents" ON public.agents FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

-- Secrets
CREATE TABLE public.secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  ciphertext text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.secrets TO authenticated;
GRANT ALL ON public.secrets TO service_role;
ALTER TABLE public.secrets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages secrets" ON public.secrets FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

CREATE TABLE public.secret_grants (
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  secret_id uuid NOT NULL REFERENCES public.secrets(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agent_id, secret_id)
);
CREATE INDEX secret_grants_secret_idx ON public.secret_grants(secret_id);
CREATE INDEX secret_grants_owner_idx ON public.secret_grants(owner_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.secret_grants TO authenticated;
GRANT ALL ON public.secret_grants TO service_role;
ALTER TABLE public.secret_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages grants" ON public.secret_grants FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

-- Files
CREATE TABLE public.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL,
  folder text NOT NULL DEFAULT '',
  storage_path text NOT NULL UNIQUE,
  size_bytes bigint NOT NULL DEFAULT 0,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  agent_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX files_owner_created_idx ON public.files(owner_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.files TO authenticated;
GRANT ALL ON public.files TO service_role;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages files" ON public.files FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

-- Activity
CREATE TABLE public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL,
  agent_name text,
  tool text NOT NULL,
  resource text,
  ok boolean NOT NULL DEFAULT true,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_owner_created_idx ON public.activity_log(owner_id, created_at DESC);
CREATE INDEX activity_agent_idx ON public.activity_log(agent_id);
GRANT SELECT, INSERT, DELETE ON public.activity_log TO authenticated;
GRANT ALL ON public.activity_log TO service_role;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads activity" ON public.activity_log FOR SELECT TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner writes activity" ON public.activity_log FOR INSERT TO authenticated
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner clears activity" ON public.activity_log FOR DELETE TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
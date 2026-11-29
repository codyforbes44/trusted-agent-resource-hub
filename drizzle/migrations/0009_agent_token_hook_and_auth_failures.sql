CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claims jsonb;
  linked boolean;
  account text;
BEGIN
  BEGIN
    claims := event->'claims';
    IF claims IS NULL OR claims ? 'client_id' THEN
      RETURN event;
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.agents a
      WHERE a.user_id = (event->>'user_id')::uuid AND NOT a.revoked
    ) INTO linked;
    IF NOT linked THEN
      RETURN event;
    END IF;
    account := lower(coalesce(claims->>'email', event->>'user_id'));
    claims := jsonb_set(claims, '{client_id}', to_jsonb('agent:' || account));
    RETURN jsonb_set(event, '{claims}', claims);
  EXCEPTION WHEN OTHERS THEN
    RETURN event;
  END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;

CREATE TABLE public.mcp_auth_failures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  client_id text,
  account text,
  detail text
);
GRANT SELECT, DELETE ON public.mcp_auth_failures TO authenticated;
GRANT ALL ON public.mcp_auth_failures TO service_role;
ALTER TABLE public.mcp_auth_failures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads auth failures" ON public.mcp_auth_failures FOR SELECT TO authenticated USING ((SELECT public.is_owner()));
CREATE POLICY "owner clears auth failures" ON public.mcp_auth_failures FOR DELETE TO authenticated USING ((SELECT public.is_owner()));
CREATE INDEX mcp_auth_failures_created_idx ON public.mcp_auth_failures (created_at DESC);
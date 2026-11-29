CREATE OR REPLACE FUNCTION public.my_auth_failures()
RETURNS TABLE (id uuid, created_at timestamptz, reason text, client_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.id, f.created_at, f.reason, f.client_id
  FROM public.mcp_auth_failures f
  JOIN public.agents a ON a.user_id = auth.uid()
  JOIN auth.users u ON u.id = a.user_id
  WHERE lower(coalesce(f.account, '')) = lower(u.email)
     OR f.client_id = 'agent:' || lower(u.email)
     OR f.client_id = a.client_id
  ORDER BY f.created_at DESC
  LIMIT 200
$$;
REVOKE EXECUTE ON FUNCTION public.my_auth_failures() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_auth_failures() TO authenticated, service_role;
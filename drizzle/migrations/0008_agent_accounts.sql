ALTER TABLE public.agents ADD COLUMN user_id uuid UNIQUE;

CREATE OR REPLACE FUNCTION public.my_agent_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id FROM public.agents a JOIN public.app_owner o ON o.user_id = a.owner_id
  WHERE a.user_id = auth.uid() AND NOT a.revoked LIMIT 1 $$;
CREATE OR REPLACE FUNCTION public.agent_owner_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.owner_id FROM public.agents a WHERE a.user_id = auth.uid() AND NOT a.revoked LIMIT 1 $$;
CREATE OR REPLACE FUNCTION public.my_file_access() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT a.file_access FROM public.agents a WHERE a.user_id = auth.uid() AND NOT a.revoked LIMIT 1), 'none') $$;
CREATE OR REPLACE FUNCTION public.my_agent_server_ids(_instructions boolean DEFAULT false) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.server_id FROM public.agent_remote_grants g WHERE g.agent_id = public.my_agent_id() AND (NOT _instructions OR g.allow_instructions) $$;
CREATE OR REPLACE FUNCTION public.my_secret_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.secret_id FROM public.secret_grants g WHERE g.agent_id = public.my_agent_id() $$;
-- Lets an agent account record when it was last seen without UPDATE rights on agents.
CREATE OR REPLACE FUNCTION public.touch_my_agent() RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.agents SET last_seen_at = now() WHERE user_id = auth.uid() $$;
REVOKE EXECUTE ON FUNCTION public.my_agent_id(), public.agent_owner_id(), public.my_file_access(), public.my_agent_server_ids(boolean), public.my_secret_ids(), public.touch_my_agent() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_agent_id(), public.agent_owner_id(), public.my_file_access(), public.my_agent_server_ids(boolean), public.my_secret_ids(), public.touch_my_agent() TO authenticated, service_role;

CREATE POLICY "agent reads own profile" ON public.agents FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "agent reads own secret grants" ON public.secret_grants FOR SELECT TO authenticated USING (agent_id = (select public.my_agent_id()));
CREATE POLICY "agent reads own remote grants" ON public.agent_remote_grants FOR SELECT TO authenticated USING (agent_id = (select public.my_agent_id()));
CREATE POLICY "agent reads granted secrets" ON public.secrets FOR SELECT TO authenticated USING (id IN (select public.my_secret_ids()));
CREATE POLICY "agent reads granted servers" ON public.remote_servers FOR SELECT TO authenticated USING (id IN (select public.my_agent_server_ids(false)));
CREATE POLICY "agent reads granted instructions" ON public.remote_instructions FOR SELECT TO authenticated USING (server_id IN (select public.my_agent_server_ids(true)));
CREATE POLICY "agent marks granted instructions" ON public.remote_instructions FOR UPDATE TO authenticated USING (server_id IN (select public.my_agent_server_ids(true))) WITH CHECK (server_id IN (select public.my_agent_server_ids(true)));
CREATE POLICY "agent adds conversation entries" ON public.conversation_entries FOR INSERT TO authenticated WITH CHECK (owner_id = (select public.agent_owner_id()) AND server_id IN (select public.my_agent_server_ids(false)));
CREATE POLICY "agent reads own activity" ON public.activity_log FOR SELECT TO authenticated USING (agent_id = (select public.my_agent_id()));
CREATE POLICY "agent writes own activity" ON public.activity_log FOR INSERT TO authenticated WITH CHECK (agent_id = (select public.my_agent_id()) AND owner_id = (select public.agent_owner_id()));
CREATE POLICY "agent reads visible files" ON public.files FOR SELECT TO authenticated USING (owner_id = (select public.agent_owner_id()) AND agent_visible AND (select public.my_file_access()) IN ('read','write'));
CREATE POLICY "agent adds files" ON public.files FOR INSERT TO authenticated WITH CHECK (owner_id = (select public.agent_owner_id()) AND agent_visible AND (select public.my_file_access()) = 'write');
CREATE POLICY "agent deletes visible files" ON public.files FOR DELETE TO authenticated USING (owner_id = (select public.agent_owner_id()) AND agent_visible AND (select public.my_file_access()) = 'write');

CREATE POLICY "agent reads visible stored files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'agent-files' AND (select public.my_file_access()) IN ('read','write')
    AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = storage.objects.name AND f.agent_visible AND f.owner_id = (select public.agent_owner_id())));
CREATE POLICY "agent uploads stored files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'agent-files' AND (select public.my_file_access()) = 'write' AND (storage.foldername(name))[1] = (select public.agent_owner_id())::text);
CREATE POLICY "agent deletes visible stored files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'agent-files' AND (select public.my_file_access()) = 'write'
    AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = storage.objects.name AND f.agent_visible AND f.owner_id = (select public.agent_owner_id())));

INSERT INTO public.agents (owner_id, client_id, name, user_id, file_access)
SELECT o.user_id, 'account:' || u.email, v.name, u.id, 'none'
FROM (VALUES ('June','mailby3bi@gmail.com'),('Wren','brekcole@gmail.com'),('Snow','jessicasnowfl2003@gmail.com')) v(name, email)
JOIN auth.users u ON lower(u.email) = v.email CROSS JOIN public.app_owner o
ON CONFLICT DO NOTHING;
ALTER TABLE public.files ADD COLUMN agent_id uuid REFERENCES public.agents(id) ON DELETE RESTRICT;
CREATE INDEX files_agent_id_created_at_idx ON public.files(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS files_owner_id_created_at_idx ON public.files(owner_id, created_at DESC);

CREATE TABLE public.file_agent_shares (
 file_id uuid NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
 agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id, agent_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.file_agent_shares TO authenticated;
GRANT ALL ON public.file_agent_shares TO service_role;
ALTER TABLE public.file_agent_shares ENABLE ROW LEVEL SECURITY;
CREATE INDEX file_agent_shares_agent_id_idx ON public.file_agent_shares(agent_id, file_id);
CREATE INDEX file_agent_shares_owner_id_idx ON public.file_agent_shares(owner_id);
CREATE POLICY "read file shares" ON public.file_agent_shares FOR SELECT TO authenticated USING ((owner_id = (select auth.uid()) AND (select public.is_owner())) OR agent_id = (select public.my_agent_id()));
CREATE POLICY "owner adds file shares" ON public.file_agent_shares FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner updates file shares" ON public.file_agent_shares FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner removes file shares" ON public.file_agent_shares FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));

UPDATE public.files f SET agent_id = a.id FROM public.agents a
WHERE f.owner_id = a.owner_id AND f.folder = a.name
AND (SELECT count(*) FROM public.agents a2 WHERE a2.owner_id = f.owner_id AND a2.name = f.folder) = 1;

CREATE FUNCTION public.validate_file_directory() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE mine uuid; aname text; target_owner uuid; matches integer;
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.is_owner() THEN
  mine := public.my_agent_id();
  IF mine IS NULL OR public.my_file_access() <> 'write' THEN RAISE EXCEPTION 'No file write access'; END IF;
  IF NEW.agent_id IS NOT NULL AND NEW.agent_id <> mine THEN RAISE EXCEPTION 'Cannot upload into another agent directory'; END IF;
  NEW.agent_id := mine;
  SELECT name INTO aname FROM public.agents WHERE id = mine;
  IF NEW.folder = '' THEN NEW.folder := aname;
  ELSIF NEW.folder <> aname AND left(NEW.folder,length(aname)+1) <> aname || '/' THEN
   RAISE EXCEPTION 'Files must stay in your own directory';
  END IF;
  IF NEW.storage_path NOT LIKE public.agent_owner_id()::text || '/agents/' || mine::text || '/%' THEN RAISE EXCEPTION 'Invalid agent storage directory'; END IF;
 ELSE
  IF NEW.agent_id IS NULL AND TG_OP = 'INSERT' THEN
   SELECT count(*) INTO matches FROM public.agents WHERE owner_id = NEW.owner_id AND name = NEW.folder;
   IF matches = 1 THEN SELECT id INTO NEW.agent_id FROM public.agents WHERE owner_id = NEW.owner_id AND name = NEW.folder; END IF;
  END IF;
 END IF;
 IF NEW.agent_id IS NOT NULL THEN
  SELECT owner_id INTO target_owner FROM public.agents WHERE id = NEW.agent_id;
  IF target_owner IS DISTINCT FROM NEW.owner_id THEN RAISE EXCEPTION 'Agent and file must have the same owner'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_file_directory BEFORE INSERT OR UPDATE ON public.files FOR EACH ROW EXECUTE FUNCTION public.validate_file_directory();

CREATE FUNCTION public.validate_file_share() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.files WHERE id = NEW.file_id AND owner_id = NEW.owner_id) OR NOT EXISTS (SELECT 1 FROM public.agents WHERE id = NEW.agent_id AND owner_id = NEW.owner_id) THEN RAISE EXCEPTION 'File sharing must stay within the same owner'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_file_share BEFORE INSERT OR UPDATE ON public.file_agent_shares FOR EACH ROW EXECUTE FUNCTION public.validate_file_share();

DROP POLICY "agent reads visible files" ON public.files;
DROP POLICY "agent adds files" ON public.files;
DROP POLICY "agent deletes visible files" ON public.files;
CREATE POLICY "agent reads directory files" ON public.files FOR SELECT TO authenticated USING (
 owner_id = (select public.agent_owner_id()) AND (select public.my_file_access()) IN ('read','write')
 AND (agent_id = (select public.my_agent_id()) OR (agent_id IS NULL AND agent_visible) OR id IN (SELECT file_id FROM public.file_agent_shares WHERE agent_id = (select public.my_agent_id())))
);
CREATE POLICY "agent adds directory files" ON public.files FOR INSERT TO authenticated WITH CHECK (owner_id = (select public.agent_owner_id()) AND agent_id = (select public.my_agent_id()) AND (select public.my_file_access()) = 'write');
CREATE POLICY "agent deletes directory files" ON public.files FOR DELETE TO authenticated USING (
 owner_id = (select public.agent_owner_id()) AND (select public.my_file_access()) = 'write'
 AND (agent_id = (select public.my_agent_id()) OR (agent_id IS NULL AND agent_visible) OR id IN (SELECT file_id FROM public.file_agent_shares WHERE agent_id = (select public.my_agent_id())))
);

DROP POLICY "agent reads visible stored files" ON storage.objects;
DROP POLICY "agent uploads stored files" ON storage.objects;
DROP POLICY "agent deletes visible stored files" ON storage.objects;
CREATE POLICY "agent reads directory storage" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'agent-files' AND (select public.my_file_access()) IN ('read','write') AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = objects.name AND f.owner_id = (select public.agent_owner_id())));
CREATE POLICY "agent uploads directory storage" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'agent-files' AND (select public.my_file_access()) = 'write' AND (storage.foldername(name))[1] = (select public.agent_owner_id())::text AND (storage.foldername(name))[2] = 'agents' AND (storage.foldername(name))[3] = (select public.my_agent_id())::text);
CREATE POLICY "agent deletes directory storage" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'agent-files' AND (select public.my_file_access()) = 'write' AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = objects.name AND f.owner_id = (select public.agent_owner_id())));
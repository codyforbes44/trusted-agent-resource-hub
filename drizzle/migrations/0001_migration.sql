CREATE POLICY "owner reads agent files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'agent-files' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_owner()));
CREATE POLICY "owner uploads agent files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'agent-files' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_owner()));
CREATE POLICY "owner updates agent files" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'agent-files' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_owner()));
CREATE POLICY "owner deletes agent files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'agent-files' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.is_owner()));
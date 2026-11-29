CREATE TABLE public.conversation_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  server_id uuid NOT NULL REFERENCES public.remote_servers(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL,
  speaker text NOT NULL DEFAULT 'Ani',
  spoken_at timestamptz NOT NULL DEFAULT now(),
  text text NOT NULL,
  source text NOT NULL DEFAULT 'inbox' CHECK (source IN ('inbox','pull','relay')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_entries TO authenticated;
GRANT ALL ON public.conversation_entries TO service_role;
ALTER TABLE public.conversation_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages conversation entries" ON public.conversation_entries FOR ALL TO authenticated
  USING (owner_id = (select auth.uid()) AND (select public.is_owner()))
  WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX conversation_entries_owner_time_idx ON public.conversation_entries (owner_id, spoken_at desc);
CREATE INDEX conversation_entries_server_idx ON public.conversation_entries (server_id);
CREATE INDEX conversation_entries_batch_idx ON public.conversation_entries (batch_id);
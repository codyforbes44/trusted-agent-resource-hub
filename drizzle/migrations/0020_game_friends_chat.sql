CREATE TABLE public.game_visitors (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, name text NOT NULL, name_key text NOT NULL, pass_hash text, last_scene text, last_seen_at timestamptz, blocked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (owner_id, name_key));
GRANT SELECT, UPDATE, DELETE ON public.game_visitors TO authenticated;
GRANT ALL ON public.game_visitors TO service_role;
ALTER TABLE public.game_visitors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads game visitors" ON public.game_visitors FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner moderates game visitors" ON public.game_visitors FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner deletes game visitors" ON public.game_visitors FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_visitors_seen_idx ON public.game_visitors (owner_id, last_seen_at DESC);

CREATE TABLE public.game_friendships (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, requester_id uuid NOT NULL REFERENCES public.game_visitors(id) ON DELETE CASCADE, addressee_id uuid NOT NULL REFERENCES public.game_visitors(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (requester_id, addressee_id));
GRANT SELECT, DELETE ON public.game_friendships TO authenticated;
GRANT ALL ON public.game_friendships TO service_role;
ALTER TABLE public.game_friendships ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads game friendships" ON public.game_friendships FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner deletes game friendships" ON public.game_friendships FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_friendships_owner_idx ON public.game_friendships (owner_id);
CREATE INDEX game_friendships_addressee_idx ON public.game_friendships (addressee_id);

CREATE TABLE public.game_chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, from_id uuid NOT NULL REFERENCES public.game_visitors(id) ON DELETE CASCADE, to_id uuid NOT NULL REFERENCES public.game_visitors(id) ON DELETE CASCADE, body text NOT NULL, hidden boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, UPDATE, DELETE ON public.game_chat_messages TO authenticated;
GRANT ALL ON public.game_chat_messages TO service_role;
ALTER TABLE public.game_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads game chat" ON public.game_chat_messages FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner moderates game chat" ON public.game_chat_messages FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner deletes game chat" ON public.game_chat_messages FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_chat_owner_idx ON public.game_chat_messages (owner_id, created_at DESC);
CREATE INDEX game_chat_pair_idx ON public.game_chat_messages (from_id, to_id, created_at DESC);
CREATE INDEX game_chat_to_idx ON public.game_chat_messages (to_id);
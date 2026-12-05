CREATE TABLE public.game_settings (owner_id uuid PRIMARY KEY, code_hash text NOT NULL, code_hint text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_settings TO authenticated;
GRANT ALL ON public.game_settings TO service_role;
ALTER TABLE public.game_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages game settings" ON public.game_settings FOR ALL TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));

CREATE TABLE public.game_moments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, event text NOT NULL, guest text, scene text, note text, is_check boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, DELETE ON public.game_moments TO authenticated;
GRANT ALL ON public.game_moments TO service_role;
ALTER TABLE public.game_moments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads game moments" ON public.game_moments FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner clears game moments" ON public.game_moments FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_moments_owner_idx ON public.game_moments (owner_id, created_at DESC);

CREATE TABLE public.game_interactions (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, owner_id uuid NOT NULL, who text NOT NULL, guest text, scene text, said text NOT NULL, reply text, status text NOT NULL DEFAULT 'pending', replied_at timestamptz, delivered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, UPDATE, DELETE ON public.game_interactions TO authenticated;
GRANT ALL ON public.game_interactions TO service_role;
ALTER TABLE public.game_interactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads game interactions" ON public.game_interactions FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner replies game interactions" ON public.game_interactions FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE POLICY "owner deletes game interactions" ON public.game_interactions FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_interactions_owner_idx ON public.game_interactions (owner_id, created_at DESC);
CREATE INDEX game_interactions_pickup_idx ON public.game_interactions (owner_id, guest, status);

CREATE TABLE public.game_posts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, kind text NOT NULL, author text, body text NOT NULL, answer text, hidden boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_posts TO authenticated;
GRANT ALL ON public.game_posts TO service_role;
ALTER TABLE public.game_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner manages game posts" ON public.game_posts FOR ALL TO authenticated USING (owner_id = (select auth.uid()) AND (select public.is_owner())) WITH CHECK (owner_id = (select auth.uid()) AND (select public.is_owner()));
CREATE INDEX game_posts_owner_idx ON public.game_posts (owner_id, kind, created_at DESC);
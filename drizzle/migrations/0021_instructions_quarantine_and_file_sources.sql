-- Build D: Instructions page quarantine + file safe defaults.
--
-- NOT YET APPLIED to the live Supabase project. This migration must be
-- applied before the netlify-move/instructions-page branch can work against
-- the live database; until then the branch preview will error on the new
-- columns (remote_instructions.source / approved_at / approved_by,
-- files.source).
--
-- Secure default, deliberately: every EXISTING remote_instructions row is
-- external and starts quarantined (approved_at NULL), so agents stop seeing
-- existing Ani/Zapier instructions until the owner approves them on the new
-- Instructions page. Nothing is deleted.
--
-- Existing files keep their current agent_visible value (no file is hidden
-- or exposed by this migration); only the source tag is backfilled, and
-- only where the folder makes it unambiguous.

-- Instructions: manual (owner-entered, no server) vs external (a server).
ALTER TABLE public.remote_instructions ALTER COLUMN server_id DROP NOT NULL;
ALTER TABLE public.remote_instructions
  ADD COLUMN source text NOT NULL DEFAULT 'external' CHECK (source IN ('external', 'manual')),
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid;
ALTER TABLE public.remote_instructions
  ADD CONSTRAINT remote_instructions_source_server_check CHECK (
    (source = 'manual' AND server_id IS NULL)
    OR (source = 'external' AND server_id IS NOT NULL)
  );
CREATE INDEX remote_instructions_owner_approved_idx
  ON public.remote_instructions (owner_id, approved_at, created_at DESC);

-- Agent RLS: approved rows only. External rows still require the existing
-- per-server allow_instructions grant; manual owner rows are readable by the
-- owner's agents. Quarantined rows match no agent policy at all, so an agent
-- can neither read nor approve one, even by talking to PostgREST directly.
DROP POLICY IF EXISTS "agent reads granted instructions" ON public.remote_instructions;
DROP POLICY IF EXISTS "agent marks granted instructions" ON public.remote_instructions;
CREATE POLICY "agent reads granted instructions" ON public.remote_instructions FOR SELECT TO authenticated
  USING (
    approved_at IS NOT NULL
    AND (
      server_id IN (select public.my_agent_server_ids(true))
      OR (source = 'manual' AND owner_id = (select public.agent_owner_id()))
    )
  );
CREATE POLICY "agent marks granted instructions" ON public.remote_instructions FOR UPDATE TO authenticated
  USING (
    approved_at IS NOT NULL
    AND (
      server_id IN (select public.my_agent_server_ids(true))
      OR (source = 'manual' AND owner_id = (select public.agent_owner_id()))
    )
  )
  WITH CHECK (
    approved_at IS NOT NULL
    AND (
      server_id IN (select public.my_agent_server_ids(true))
      OR (source = 'manual' AND owner_id = (select public.agent_owner_id()))
    )
  );

-- Belt and braces: a signed-in non-owner (an agent account) may only change
-- the read markers. The owner and the service role (auth.uid() is null) are
-- unaffected, so inbox inserts and owner approvals keep working.
CREATE OR REPLACE FUNCTION public.guard_instruction_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_owner() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
       OR NEW.server_id IS DISTINCT FROM OLD.server_id
       OR NEW.text IS DISTINCT FROM OLD.text
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.source IS DISTINCT FROM OLD.source
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
      RAISE EXCEPTION 'agents may only mark instructions read';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS remote_instructions_guard_approval ON public.remote_instructions;
CREATE TRIGGER remote_instructions_guard_approval
  BEFORE UPDATE ON public.remote_instructions
  FOR EACH ROW EXECUTE FUNCTION public.guard_instruction_approval();

-- Files: where each file came from. New external/machine-created files are
-- inserted with agent_visible = false in code; manual owner uploads stay
-- visible. The column default keeps any unlisted insert path labelled manual.
ALTER TABLE public.files
  ADD COLUMN source text NOT NULL DEFAULT 'manual'
  CHECK (source IN ('manual', 'inbox', 'remote', 'conversation', 'agent', 'api'));
UPDATE public.files SET source = 'inbox' WHERE folder LIKE '% inbox';
UPDATE public.files SET source = 'conversation' WHERE folder = 'Conversations';
CREATE INDEX files_owner_source_idx ON public.files (owner_id, source);


import { supabase } from "@/integrations/supabase/client";

/** Record an owner action in the Activity log. The author is the signed-in
 *  owner's email (falling back to their id); created_at is the database
 *  timestamp, shown as an absolute date/time on the Activity page.
 *  The existing "owner writes activity" RLS policy allows this insert. */
export async function logOwnerAction(tool: string, resource: string | null, detail?: string) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Not signed in");
  const { error } = await supabase.from("activity_log").insert({
    owner_id: u.user.id,
    agent_id: null,
    agent_name: u.user.email ?? `owner ${u.user.id}`,
    tool,
    resource,
    ok: true,
    detail: detail ?? null,
  });
  if (error) throw error;
}

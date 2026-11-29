// Remote-server credential columns are not readable by signed-in users (column grants).
// Callers first load the row with the user's client (RLS proves access), then fetch credentials here.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type RemoteCreds = { ciphertext: string | null; oauth_meta: unknown; oauth_ciphertext: string | null };

export async function loadRemoteCreds(serverId: string): Promise<RemoteCreds> {
  const { data, error } = await supabaseAdmin
    .from("remote_servers")
    .select("ciphertext, oauth_meta, oauth_ciphertext")
    .eq("id", serverId)
    .single();
  if (error || !data) throw new Error("Remote server credentials not found.");
  return data;
}

/** Load credentials for a row the caller has already proven access to. */
export async function withCreds<T extends { id: string }>(row: T): Promise<T & RemoteCreds> {
  return { ...row, ...(await loadRemoteCreds(row.id)) };
}

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pullConversation, saveKnowledgeSummary } from "./conversations.server";
import { withCreds } from "./remote-creds.server";

export const pullConversationNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ serverId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isOwner } = await context.supabase.rpc("is_owner");
    if (!isOwner) throw new Error("Only the hub owner can do this.");
    const { data: row } = await context.supabase
      .from("remote_servers").select("id, url, auth_type, header_name").eq("id", data.serverId).maybeSingle();
    if (!row) throw new Error("Server not found.");
    const s = await withCreds(row);
    try {
      return { ok: true as const, ...(await pullConversation(context.supabase, context.userId, s)) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Pull failed.";
      console.error("pull conversation failed", msg);
      return { ok: false as const, error: msg.slice(0, 300) };
    }
  });

export const askKnowledgeSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ serverId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isOwner } = await context.supabase.rpc("is_owner");
    if (!isOwner) throw new Error("Only the hub owner can do this.");
    const { data: row } = await context.supabase
      .from("remote_servers").select("id, name, url, auth_type, header_name").eq("id", data.serverId).maybeSingle();
    if (!row) throw new Error("Server not found.");
    const s = await withCreds(row);
    try {
      return { ok: true as const, name: await saveKnowledgeSummary(context.supabase, context.userId, s) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Request failed.";
      console.error("knowledge summary failed", msg);
      return { ok: false as const, error: msg.slice(0, 300) };
    }
  });

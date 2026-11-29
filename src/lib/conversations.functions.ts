import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pullConversation, saveKnowledgeSummary } from "./conversations.server";

export const pullConversationNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ serverId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase
      .from("remote_servers").select("id, url, auth_type, header_name, ciphertext, oauth_meta, oauth_ciphertext").eq("id", data.serverId).maybeSingle();
    if (!s) throw new Error("Server not found.");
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
    const { data: s } = await context.supabase
      .from("remote_servers").select("id, name, url, auth_type, header_name, ciphertext, oauth_meta, oauth_ciphertext").eq("id", data.serverId).maybeSingle();
    if (!s) throw new Error("Server not found.");
    try {
      return { ok: true as const, name: await saveKnowledgeSummary(context.supabase, context.userId, s) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Request failed.";
      console.error("knowledge summary failed", msg);
      return { ok: false as const, error: msg.slice(0, 300) };
    }
  });

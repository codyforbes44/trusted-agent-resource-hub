import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { encryptSecret } from "./crypto.server";
import { RemoteSession, validateRemoteUrl } from "./remote-mcp.server";
import { withCreds } from "./remote-creds.server";

const authSchema = z.object({
  kind: z.enum(["mcp", "rest"]).default("mcp"),
  auth_type: z.enum(["none", "bearer", "header", "query", "oauth"]),
  header_name: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Names use letters, numbers, dashes and underscores.").optional(),
  token: z.string().max(8000).optional(),
});

export const saveRemoteServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(80), url: z.string().url().max(2000) }).and(authSchema).parse(d),
  )
  .handler(async ({ data, context }) => {
    const url = validateRemoteUrl(data.url);
    if ((data.auth_type === "header" || data.auth_type === "query") && !data.header_name) throw new Error("Enter the header or parameter name.");
    if (data.kind === "rest" && data.auth_type === "oauth") throw new Error("API services use a key, not account sign-in.");
    if (data.kind === "mcp" && data.auth_type === "query") throw new Error("MCP servers take the key as a token or header.");
    const patch: {
      name: string; url: string; kind: string; auth_type: string; header_name: string | null; ciphertext?: string | null;
    } = { name: data.name, url, kind: data.kind, auth_type: data.auth_type, header_name: data.auth_type === "header" || data.auth_type === "query" ? data.header_name ?? null : null };
    if (data.auth_type === "none" || data.auth_type === "oauth") patch.ciphertext = null;
    else if (data.token) patch.ciphertext = await encryptSecret(data.token);
    else if (!data.id) throw new Error("Enter the token or key for this server.");

    const q = data.id
      ? context.supabase.from("remote_servers").update(patch).eq("id", data.id).select("id").single()
      : context.supabase.from("remote_servers").insert({ ...patch, owner_id: context.userId }).select("id").single();
    const { data: row, error } = await q;
    if (error || !row) throw new Error(error?.code === "23505" ? "A server with that name already exists." : "Could not save server.");
    return { id: row.id };
  });

export const testRemoteServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isOwner } = await context.supabase.rpc("is_owner");
    if (!isOwner) throw new Error("Only the hub owner can do this.");
    const { data: row, error } = await context.supabase
      .from("remote_servers").select("id, url, kind, auth_type, header_name").eq("id", data.id).single();
    if (error || !row) throw new Error("Server not found.");
    if (row.kind === "rest") {
      // APIs have no tool list; a saved key is enough. Owner checks it with a real call from an agent.
      await context.supabase.from("remote_servers").update({ last_status: "ok", last_error: null, last_checked_at: new Date().toISOString(), cached_tools: [] }).eq("id", data.id);
      return { ok: true as const, toolCount: 0 };
    }
    const s = await withCreds(row);
    const now = new Date().toISOString();
    try {
      const session = await RemoteSession.open(s);
      const tools = await session.listTools();
      const cached = tools.map((t) => ({ name: t.name, description: t.description, readOnly: t.readOnly, inputSchema: JSON.parse(JSON.stringify(t.inputSchema ?? {})) }));
      await context.supabase.from("remote_servers")
        .update({ last_status: "ok", last_error: null, last_checked_at: now, cached_tools: cached }).eq("id", data.id);
      return { ok: true as const, toolCount: tools.length };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Connection failed.";
      console.error("remote mcp test failed", message);
      await context.supabase.from("remote_servers")
        .update({ last_status: "error", last_error: message.slice(0, 500), last_checked_at: now }).eq("id", data.id);
      return { ok: false as const, error: message };
    }
  });

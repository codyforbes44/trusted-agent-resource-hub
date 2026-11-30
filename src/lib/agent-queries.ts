import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isProtectedSecret } from "@/lib/secret-rules";

/** Reads for the agent's own dashboard; agent-scoped RLS limits every row. */
export const myAgentQuery = (userId: string) =>
  queryOptions({
    queryKey: ["me", "agent", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agents")
        .select("id, name, owner_id, client_id, file_access, revoked, allow_meta_model, created_at, last_seen_at, avatar_key")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
export type MyAgent = NonNullable<Awaited<ReturnType<NonNullable<ReturnType<typeof myAgentQuery>["queryFn"]>>>>;

export const mySecretsQuery = queryOptions({
  queryKey: ["me", "secrets"],
  queryFn: async () => {
    const { data, error } = await supabase.from("secrets").select("id, name, description, updated_at").order("name");
    if (error) throw error;
    return data.filter((s) => !isProtectedSecret(s.name));
  },
});

export const myFilesQuery = queryOptions({
  queryKey: ["me", "files"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("files")
      .select("id, name, folder, agent_id, storage_path, size_bytes, mime_type, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export type CachedTool = { name: string; description?: string };
export const myToolsQuery = queryOptions({
  queryKey: ["me", "tools"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("agent_remote_grants")
      .select("server_id, allowed_tools, allow_files, allow_instructions, remote_servers(name, last_status, cached_tools)");
    if (error) throw error;
    return data.flatMap((g) => {
      if (!g.remote_servers) return [];
      const all = (g.remote_servers.cached_tools ?? []) as CachedTool[];
      return [{
        serverId: g.server_id,
        name: g.remote_servers.name,
        allowFiles: g.allow_files,
        allowInstructions: g.allow_instructions,
        allTools: g.allowed_tools === null,
        tools: g.allowed_tools ? all.filter((t) => g.allowed_tools!.includes(t.name)) : all,
      }];
    });
  },
});

export const myActivityQuery = queryOptions({
  queryKey: ["me", "activity"],
  queryFn: async () => {
    const [calls, fails] = await Promise.all([
      supabase.from("activity_log").select("id, tool, resource, ok, detail, created_at").order("created_at", { ascending: false }).limit(300),
      supabase.rpc("my_auth_failures"),
    ]);
    if (calls.error) throw calls.error;
    const rows = [
      ...calls.data.map((c) => ({ id: c.id, at: c.created_at, ok: c.ok, label: c.tool, resource: c.resource, detail: c.detail, failure: false })),
      ...(fails.data ?? []).map((f) => ({ id: f.id, at: f.created_at, ok: false, label: `sign-in rejected: ${f.reason}`, resource: f.client_id, detail: null, failure: true })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at));
  },
  refetchInterval: 10_000,
});

export async function logDashboardAction(agent: MyAgent, tool: string, resource: string, ok = true) {
  await supabase.from("activity_log").insert({ owner_id: agent.owner_id, agent_id: agent.id, agent_name: agent.name, tool: `dashboard: ${tool}`, resource, ok });
}

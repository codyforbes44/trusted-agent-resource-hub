import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { META_MODEL_ACTIVITY_TOOLS, utcDayStart } from "@/lib/meta-model-rules";
import { loadSnowCampaign, SNOW_CAMPAIGN_FILE } from "@/lib/snow-campaign";

export const snowCampaignQuery = (agentId: string, agentName: string) => queryOptions({
  queryKey: ["files", "snow-campaign", agentId, agentName],
  queryFn: () => loadSnowCampaign(agentName, async () => {
    const { data, error } = await supabase.from("files")
      .select("id, name, folder, storage_path")
      .eq("id", SNOW_CAMPAIGN_FILE.id)
      .eq("folder", SNOW_CAMPAIGN_FILE.folder)
      .eq("name", SNOW_CAMPAIGN_FILE.name)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, async (storagePath) => {
    const { data, error } = await supabase.storage.from("agent-files").createSignedUrl(storagePath, 300);
    if (error || !data) return null;
    const response = await fetch(data.signedUrl);
    return response.ok ? response.text() : null;
  }),
});

async function fetchFiles() {
  const { data, error } = await supabase
    .from("files")
    .select("id, name, folder, agent_id, agents!files_agent_id_fkey(name), file_agent_shares(agent_id), storage_path, size_bytes, mime_type, agent_visible, source, created_at, updated_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type FileRow = Awaited<ReturnType<typeof fetchFiles>>[number];

export const filesQuery = queryOptions({ queryKey: ["files"], queryFn: fetchFiles });

async function fetchSecrets() {
  const { data, error } = await supabase
    .from("secrets")
    .select("id, name, description, created_at, updated_at, secret_grants(agent_id)")
    .order("name");
  if (error) throw error;
  return data;
}
export type SecretRow = Awaited<ReturnType<typeof fetchSecrets>>[number];
export const secretsQuery = queryOptions({ queryKey: ["secrets"], queryFn: fetchSecrets });

async function fetchAgents() {
  const { data, error } = await supabase
    .from("agents")
    .select("id, name, client_id, file_access, revoked, allow_meta_model, meta_model_daily_cap, avatar_key, created_at, last_seen_at, secret_grants(secret_id)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type AgentRow = Awaited<ReturnType<typeof fetchAgents>>[number];
export const agentsQuery = queryOptions({ queryKey: ["agents"], queryFn: fetchAgents });

export const metaModelUsageQuery = (agentId: string) => {
  const day = utcDayStart();
  return queryOptions({
    queryKey: ["meta-model-usage", agentId, day],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("activity_log")
        .select("id", { count: "exact", head: true })
        .eq("agent_id", agentId)
        .in("tool", [...META_MODEL_ACTIVITY_TOOLS])
        .gte("created_at", day);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 10_000,
  });
};

export const activityQuery = (limit = 200) =>
  queryOptions({
    queryKey: ["activity", limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activity_log")
        .select("id, agent_id, agent_name, tool, resource, ok, detail, created_at")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data;
    },
    refetchInterval: 10_000,
  });

export const authFailuresQuery = queryOptions({
  queryKey: ["auth-failures"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("mcp_auth_failures")
      .select("id, created_at, reason, client_id, account, detail")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    return data;
  },
  refetchInterval: 10_000,
});

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export type CachedRemoteTool = { name: string; description: string; readOnly: boolean };

async function fetchRemoteServers() {
  const { data, error } = await supabase
    .from("remote_servers")
    .select("id, name, url, kind, auth_type, header_name, enabled, last_status, last_error, last_checked_at, cached_tools, created_at, oauth_account, oauth_connected_at, inbox_enabled, agent_remote_grants(agent_id, allowed_tools, allowed_methods, allow_files, allow_instructions)")
    .order("name");
  if (error) throw error;
  return data.map((s) => ({ ...s, tools: (Array.isArray(s.cached_tools) ? s.cached_tools : []) as unknown as CachedRemoteTool[] }));
}
export type RemoteServerRow = Awaited<ReturnType<typeof fetchRemoteServers>>[number];
export const remoteServersQuery = queryOptions({ queryKey: ["remote-servers"], queryFn: fetchRemoteServers });

export const instructionsQuery = (serverId: string) =>
  queryOptions({
    queryKey: ["remote-instructions", serverId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("remote_instructions")
        .select("id, text, created_at, read_at")
        .eq("server_id", serverId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
    refetchInterval: 15_000,
  });

async function fetchAllInstructions() {
  const { data, error } = await supabase
    .from("remote_instructions")
    .select("id, server_id, source, text, created_at, read_at, read_by_agent_id, approved_at, approved_by, remote_servers(name), agents!remote_instructions_read_by_agent_id_fkey(name)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return data;
}
export type InstructionRow = Awaited<ReturnType<typeof fetchAllInstructions>>[number];

export const allInstructionsQuery = queryOptions({
  queryKey: ["remote-instructions", "all"],
  queryFn: fetchAllInstructions,
  refetchInterval: 15_000,
});

async function fetchConversations() {
  const { data, error } = await supabase
    .from("conversation_entries")
    .select("id, server_id, batch_id, speaker, spoken_at, text, source, remote_servers(name)")
    .order("spoken_at", { ascending: true })
    .limit(2000);
  if (error) throw error;
  return data;
}
export type ConversationRow = Awaited<ReturnType<typeof fetchConversations>>[number];
export const conversationsQuery = queryOptions({ queryKey: ["conversations"], queryFn: fetchConversations, refetchInterval: 15_000 });

/** Latest saved answer from the companion itself, per way it was saved. */
export const savedAnswersQuery = (serverId: string, speaker: string) =>
  queryOptions({
    queryKey: ["saved-answers", serverId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversation_entries")
        .select("id, source, text, spoken_at")
        .eq("server_id", serverId)
        .ilike("speaker", speaker)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const latest: Record<string, { text: string; spoken_at: string } | undefined> = {};
      for (const r of data) latest[r.source] ??= { text: r.text, spoken_at: r.spoken_at };
      return latest;
    },
    refetchInterval: 30_000,
  });

async function fetchHubApiKeys() {
  const { data, error } = await supabase
    .from("hub_api_keys")
    .select("id, name, prefix, expires_at, last_used_at, revoked_at, created_at, agent_id")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type HubApiKeyRow = Awaited<ReturnType<typeof fetchHubApiKeys>>[number];
export const hubApiKeysQuery = queryOptions({ queryKey: ["hub-api-keys"], queryFn: fetchHubApiKeys });

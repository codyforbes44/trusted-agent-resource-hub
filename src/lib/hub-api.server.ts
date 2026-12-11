// Hub-issued API keys: full owner access for outside apps via /api/public/hub.
// Keys are stored only as SHA-256 hashes; every call is rate-limited and logged as "api key: <name>".
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptSecret } from "./crypto.server";
import { sha256Hex } from "./remote-rules";
import { HUB_KEY_RATE_PER_MINUTE, hubKeyRefusal, looksLikeHubKey, type HubApiAction } from "./hub-api-rules";
import { isProtectedSecret } from "./secret-rules";
import { wrapUntrustedExternalContent } from "./remote-content";
import { agentStoragePath, agentUploadDirectory } from "./file-directory-rules";

export class HubApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type KeyCtx = { id: string; owner_id: string; name: string; expires_at: string | null; agent_id: string | null };

export async function authenticateHubKey(token: string | null): Promise<KeyCtx> {
  if (!looksLikeHubKey(token)) throw new HubApiError(401, "Send Authorization: Bearer hub_… with a hub API key.");
  const { data: row } = await supabaseAdmin
    .from("hub_api_keys").select("id, owner_id, name, expires_at, revoked_at, agent_id").eq("key_hash", await sha256Hex(token)).maybeSingle();
  const refusal = hubKeyRefusal(row);
  if (refusal || !row) throw new HubApiError(401, refusal ?? "Unknown API key.");
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await supabaseAdmin.from("activity_log").select("id", { count: "exact", head: true })
    .eq("owner_id", row.owner_id).eq("agent_name", `api key: ${row.name}`).gte("created_at", since);
  if ((count ?? 0) >= HUB_KEY_RATE_PER_MINUTE) throw new HubApiError(429, "Too many requests; slow down.");
  const now = new Date().toISOString();
  // A key linked to an agent counts as that agent checking in.
  await Promise.all([
    supabaseAdmin.from("hub_api_keys").update({ last_used_at: now }).eq("id", row.id),
    row.agent_id ? supabaseAdmin.from("agents").update({ last_seen_at: now }).eq("id", row.agent_id).eq("owner_id", row.owner_id) : null,
  ]);
  return row;
}

async function log(k: KeyCtx, action: string, resource: string | null, ok: boolean, detail?: string) {
  await supabaseAdmin.from("activity_log").insert({ owner_id: k.owner_id, agent_id: null, agent_name: `api key: ${k.name}`, tool: `api: ${action}`, resource, ok, detail: detail ?? null });
}

const MAX_FILE = 2 * 1024 * 1024;
const isText = (mime: string) => mime.startsWith("text/") || /json|xml|javascript|yaml|csv|markdown|sql/.test(mime);
const fileId = z.object({ file_id: z.string().uuid() });

async function loadServer(k: KeyCtx, name: string) {
  const { data } = await supabaseAdmin.from("remote_servers")
    .select("id, name, url, kind, auth_type, header_name, enabled, ciphertext, oauth_meta, oauth_ciphertext")
    .eq("owner_id", k.owner_id).eq("name", name).maybeSingle();
  if (!data) throw new HubApiError(404, `No remote server named "${name}".`);
  if (!data.enabled) throw new HubApiError(409, `"${name}" is turned off.`);
  return data;
}

export async function runHubAction(k: KeyCtx, action: HubApiAction, args: unknown, signal?: AbortSignal): Promise<unknown> {
  const owner = k.owner_id;
  switch (action) {
    case "whoami":
      await log(k, action, null, true);
      return { key: k.name, access: "full", expires_at: k.expires_at };
    case "list_files": {
      const { data } = await supabaseAdmin.from("files").select("id, name, folder, agent_id, mime_type, size_bytes, agent_visible, source, updated_at").eq("owner_id", owner).order("updated_at", { ascending: false }).limit(500);
      await log(k, action, null, true, `${data?.length ?? 0} files`);
      return { files: data ?? [] };
    }
    case "read_file": {
      const { file_id } = fileId.parse(args);
      const { data: f } = await supabaseAdmin.from("files").select("id, name, storage_path, mime_type, size_bytes").eq("owner_id", owner).eq("id", file_id).maybeSingle();
      if (!f) { await log(k, action, file_id, false, "Not found"); throw new HubApiError(404, "File not found."); }
      if (f.size_bytes > MAX_FILE) throw new HubApiError(413, "File is larger than 2 MB.");
      const { data: blob } = await supabaseAdmin.storage.from("agent-files").download(f.storage_path);
      if (!blob) throw new HubApiError(502, "Could not download the file.");
      await log(k, action, f.name, true);
      if (isText(f.mime_type)) return { name: f.name, mime_type: f.mime_type, text: await blob.text() };
      let bin = "";
      for (const b of new Uint8Array(await blob.arrayBuffer())) bin += String.fromCharCode(b);
      return { name: f.name, mime_type: f.mime_type, base64: btoa(bin) };
    }
    case "upload_file": {
      const a = z.object({
        name: z.string().min(1).max(200).regex(/^[^/\\]+$/), content: z.string().max(2_800_000),
        encoding: z.enum(["text", "base64"]).optional(), mime_type: z.string().max(100).optional(), folder: z.string().max(200).optional(),
        agent_visible: z.boolean().optional(),
        agent_id: z.string().uuid().optional(),
      }).parse(args);
      let body: Uint8Array;
      if (a.encoding === "base64") { const bin = atob(a.content); body = Uint8Array.from(bin, (c) => c.charCodeAt(0)); }
      else body = new TextEncoder().encode(a.content);
      if (body.byteLength > MAX_FILE) throw new HubApiError(413, "Files sent through the API are limited to 2 MB.");
      const mime = a.mime_type ?? (a.encoding === "base64" ? "application/octet-stream" : "text/plain");
      const { data: agent } = a.agent_id ? await supabaseAdmin.from("agents").select("id, name").eq("owner_id", owner).eq("id", a.agent_id).maybeSingle() : { data: null };
      if (a.agent_id && !agent) throw new HubApiError(404, "Agent not found.");
      const directory = agent ? agentUploadDirectory(agent, a.folder) : { agent_id: null, folder: a.folder ?? "" };
      const path = agent ? agentStoragePath(owner, agent.id, a.name) : `${owner}/${crypto.randomUUID()}-${a.name}`;
      const { error: upErr } = await supabaseAdmin.storage.from("agent-files").upload(path, body, { contentType: mime });
      if (upErr) throw new HubApiError(502, "Upload failed.");
      const { data: row, error } = await supabaseAdmin.from("files")
        .insert({ owner_id: owner, name: a.name, ...directory, storage_path: path, size_bytes: body.byteLength, mime_type: mime, agent_visible: a.agent_visible ?? false, source: "api" })
        .select("id").single();
      if (error || !row) throw new HubApiError(500, "Could not save file record.");
      await log(k, action, a.name, true, `${body.byteLength} B`);
      return { file_id: row.id };
    }
    case "delete_file": {
      const { file_id } = fileId.parse(args);
      const { data: f } = await supabaseAdmin.from("files").select("id, name, storage_path").eq("owner_id", owner).eq("id", file_id).maybeSingle();
      if (!f) throw new HubApiError(404, "File not found.");
      await supabaseAdmin.storage.from("agent-files").remove([f.storage_path]);
      await supabaseAdmin.from("files").delete().eq("id", f.id).eq("owner_id", owner);
      await log(k, action, f.name, true);
      return { deleted: f.id };
    }
    case "list_secrets": {
      const { data } = await supabaseAdmin.from("secrets").select("id, name, description, updated_at").eq("owner_id", owner).order("name");
      await log(k, action, null, true);
      return { secrets: (data ?? []).filter((s) => !isProtectedSecret(s.name)) };
    }
    case "get_secret": {
      const { name } = z.object({ name: z.string().min(1).max(128) }).parse(args);
      if (isProtectedSecret(name)) { await log(k, action, name, false, "Protected secret: never shared"); throw new HubApiError(403, "This secret is server-only and is never shared."); }
      const { data: s } = await supabaseAdmin.from("secrets").select("ciphertext").eq("owner_id", owner).eq("name", name).maybeSingle();
      if (!s) { await log(k, action, name, false, "Not found"); throw new HubApiError(404, "Secret not found."); }
      await log(k, action, name, true);
      return { name, value: await decryptSecret(s.ciphertext) };
    }
    case "list_activity": {
      const { limit } = z.object({ limit: z.number().int().min(1).max(200).optional() }).parse(args ?? {});
      const { data } = await supabaseAdmin.from("activity_log").select("created_at, agent_name, tool, resource, ok, detail").eq("owner_id", owner).order("created_at", { ascending: false }).limit(limit ?? 50);
      return { activity: data ?? [] };
    }
    case "list_remote_servers": {
      const { data } = await supabaseAdmin.from("remote_servers").select("name, kind, url, enabled, cached_tools").eq("owner_id", owner).order("name");
      await log(k, action, null, true);
      return { servers: (data ?? []).map((s) => ({ name: s.name, kind: s.kind, url: s.url, enabled: s.enabled, tools: Array.isArray(s.cached_tools) ? s.cached_tools.map((t) => (t as { name?: string }).name).filter(Boolean) : [] })) };
    }
    case "call_remote_tool": {
      const a = z.object({ server: z.string().min(1).max(80), tool: z.string().min(1).max(128), arguments: z.record(z.string(), z.unknown()).optional() }).parse(args);
      const s = await loadServer(k, a.server);
      if (s.kind === "rest") throw new HubApiError(400, `"${a.server}" is an API; use call_external_api.`);
      const { RemoteSession } = await import("./remote-mcp.server");
      const started = Date.now();
      try {
        const r = await (await RemoteSession.open(s, signal)).callTool(a.tool, a.arguments ?? {});
        await log(k, action, `${a.server}/${a.tool}`, !r.isError, `${Date.now() - started} ms`);
        return { is_error: r.isError, text: wrapUntrustedExternalContent(a.server, r.text) };
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Connection failed";
        await log(k, action, `${a.server}/${a.tool}`, false, msg.slice(0, 300));
        throw new HubApiError(502, `Remote call failed: ${msg}`);
      }
    }
    case "call_external_api": {
      const a = z.object({ server: z.string().min(1).max(80), method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]), path: z.string().max(2000), body: z.unknown().optional() }).parse(args);
      const s = await loadServer(k, a.server);
      if (s.kind !== "rest") throw new HubApiError(400, `"${a.server}" is an MCP server; use call_remote_tool.`);
      const { callExternalApi } = await import("./external-api.server");
      const resource = `${a.server} ${a.method} ${a.path.slice(0, 200)}`;
      try {
        const r = await callExternalApi(s, a.method, a.path, a.body, signal);
        await log(k, action, resource, r.ok, `HTTP ${r.status}`);
        return { status: r.status, content_type: r.contentType, text: wrapUntrustedExternalContent(a.server, r.text) };
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Request failed";
        await log(k, action, resource, false, msg.slice(0, 300));
        throw new HubApiError(502, `API request failed: ${msg}`);
      }
    }
  }
}

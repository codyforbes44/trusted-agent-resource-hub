// Minimal MCP Streamable HTTP client used to relay calls to the owner's remote servers.
import { decryptSecret } from "./crypto.server";
import { getAccessToken } from "./remote-oauth.server";

export type RemoteServerConn = {
  id?: string | undefined; url: string; auth_type: string; header_name: string | null; ciphertext: string | null;
  oauth_meta?: unknown; oauth_ciphertext?: string | null | undefined;
};
export type RemoteTool = { name: string; description: string; readOnly: boolean; inputSchema: unknown };

const TIMEOUT_MS = 25_000;
const MAX_RESULT_CHARS = 200_000;

async function buildHeaders(s: RemoteServerConn, forceRefresh = false): Promise<Record<string, string>> {
  const h: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (s.auth_type === "oauth") {
    h["Authorization"] = `Bearer ${await getAccessToken({ id: s.id, oauth_meta: s.oauth_meta, oauth_ciphertext: s.oauth_ciphertext ?? null }, forceRefresh)}`;
    return h;
  }
  if (s.auth_type !== "none" && s.ciphertext) {
    const token = await decryptSecret(s.ciphertext);
    if (s.auth_type === "bearer") h["Authorization"] = `Bearer ${token}`;
    else if (s.auth_type === "header" && s.header_name) h[s.header_name] = token;
  }
  return h;
}

type RpcMessage = { id?: number | string; result?: unknown; error?: { message?: string } };

async function readRpc(res: Response, id: number): Promise<RpcMessage | null> {
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (type.includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
      if (!data) continue;
      try {
        const msg = JSON.parse(data) as RpcMessage;
        if (msg.id === id) return msg;
      } catch { /* skip non-JSON events */ }
    }
    return null;
  }
  if (!text) return null;
  const parsed = JSON.parse(text) as RpcMessage | RpcMessage[];
  return Array.isArray(parsed) ? parsed.find((m) => m.id === id) ?? null : parsed;
}

export class RemoteSession {
  private sessionId: string | null = null;
  private nextId = 1;
  constructor(private s: RemoteServerConn, private headers: Record<string, string>, private signal?: AbortSignal) {}

  static async open(s: RemoteServerConn, signal?: AbortSignal) {
    const session = new RemoteSession(s, await buildHeaders(s), signal);
    await session.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "agent-resource-hub", version: "0.1.0" },
    });
    await session.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    return session;
  }

  private refreshed = false;

  private async post(body: unknown): Promise<Response> {
    const headers = { ...this.headers };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = this.signal ? AbortSignal.any([this.signal, timeout]) : timeout;
    const res = await fetch(this.s.url, { method: "POST", headers, body: JSON.stringify(body), signal });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    if (res.status === 401 && this.s.auth_type === "oauth" && !this.refreshed) {
      this.refreshed = true;
      this.headers = await buildHeaders(this.s, true);
      return this.post(body);
    }
    if (res.status === 401 || res.status === 403) throw new Error(`Remote server refused sign-in (HTTP ${res.status}).`);
    if (!res.ok && res.status !== 202) throw new Error(`Remote server error (HTTP ${res.status}).`);
    return res;
  }

  async request(method: string, params: unknown): Promise<unknown> {
    const id = this.nextId++;
    const res = await this.post({ jsonrpc: "2.0", id, method, params });
    const msg = await readRpc(res, id);
    if (!msg) throw new Error("Remote server sent no response.");
    if (msg.error) throw new Error(`Remote server: ${msg.error.message ?? "error"}`);
    return msg.result;
  }

  async listTools(): Promise<RemoteTool[]> {
    const out: RemoteTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = (await this.request("tools/list", cursor ? { cursor } : {})) as {
        tools?: { name: string; description?: string; inputSchema?: unknown; annotations?: { readOnlyHint?: boolean } }[];
        nextCursor?: string;
      };
      for (const t of r.tools ?? []) {
        out.push({ name: t.name, description: (t.description ?? "").slice(0, 1000), readOnly: t.annotations?.readOnlyHint === true, inputSchema: t.inputSchema ?? {} });
      }
      if (!r.nextCursor) break;
      cursor = r.nextCursor;
    }
    return out;
  }

  async callTool(name: string, args: Record<string, unknown>) {
    const r = (await this.request("tools/call", { name, arguments: args })) as {
      content?: { type: string; text?: string }[];
      isError?: boolean;
      structuredContent?: unknown;
    };
    const parts = (r.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : `[${c.type} content omitted]`));
    if (parts.length === 0 && r.structuredContent !== undefined) parts.push(JSON.stringify(r.structuredContent));
    let text = parts.join("\n");
    if (text.length > MAX_RESULT_CHARS) text = text.slice(0, MAX_RESULT_CHARS) + "\n[truncated by hub]";
    return { text, isError: r.isError === true };
  }
}

export function validateRemoteUrl(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("Remote server address must start with https://");
  return u.toString();
}

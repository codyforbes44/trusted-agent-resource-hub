// Store and pull Ani conversation entries. Server-only.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseTranscript } from "./transcript-parse";
import { RemoteSession } from "./remote-mcp.server";
import { remoteContentFileDefaults } from "./remote-content";

type Client = SupabaseClient<Database>;
export type Source = "inbox" | "pull" | "relay";

export const PULL_PROMPT =
  "Please share the transcript of our recent voice conversations that you have not already sent to the Agent Hub. Put one line per turn in the form `[ISO timestamp] Speaker: words`, using \"Cody\" for me and \"Ani\" for you. If you only have a recap, send the recap.";

/** Parse text and insert it as one batch. Returns the batch id and entry count. */
export async function storeTranscript(db: Client, ownerId: string, serverId: string, text: string, source: Source, fallbackSpeaker = "Ani") {
  const batch = crypto.randomUUID();
  const now = new Date();
  const entries = parseTranscript(text, fallbackSpeaker, now).slice(0, 500);
  if (!entries.length) return { batch, count: 0 };
  const rows = entries.map((e, i) => ({
    owner_id: ownerId, server_id: serverId, batch_id: batch, source,
    speaker: e.speaker.slice(0, 40), text: e.text.slice(0, 20_000),
    // Keep order inside a batch when no time was given.
    spoken_at: e.spoken_at ?? new Date(now.getTime() + i).toISOString(),
  }));
  const { error } = await db.from("conversation_entries").insert(rows);
  if (error) throw new Error("Could not store conversation.");
  return { batch, count: rows.length };
}

type Conn = Parameters<typeof RemoteSession.open>[0] & { id: string };

/** Ask the remote companion for recent conversation text and store it. */
export async function pullConversation(db: Client, ownerId: string, server: Conn, signal?: AbortSignal) {
  const session = await RemoteSession.open(server, signal);
  const r = await session.callTool("ask", { text: PULL_PROMPT });
  if (r.isError || !r.text.trim()) throw new Error(r.text || "Ani returned nothing.");
  return storeTranscript(db, ownerId, server.id, r.text, "pull");
}

export const KNOWLEDGE_PROMPT =
  "Please give me a dated summary of everything you know about me, organised under headings: preferences, ongoing projects, schedule and plans, people and relationships, goals, and recent conversations. Put the date you learned or last discussed each item in brackets, e.g. [2026-11-28]. Leave out passwords and other secrets.";

/** Ask the companion what it knows and save the answer as a Markdown file. */
export async function saveKnowledgeSummary(db: Client, ownerId: string, server: Conn & { name: string }) {
  const session = await RemoteSession.open(server);
  const r = await session.callTool("ask", { text: KNOWLEDGE_PROMPT });
  if (r.isError || !r.text.trim()) throw new Error(r.text || `${server.name} returned nothing.`);
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const name = `${server.name} knowledge summary ${day} ${now.toISOString().slice(11, 16).replace(":", "")}.md`;
  const body = new TextEncoder().encode(`# What ${server.name} knows — ${day}\n\n_Asked ${now.toISOString()}_\n\n${r.text}\n`);
  const path = `${ownerId}/${crypto.randomUUID()}-${name}`;
  const { error: upErr } = await db.storage.from("agent-files").upload(path, body, { contentType: "text/markdown" });
  if (upErr) throw new Error("Could not save the file.");
  const { error } = await db.from("files").insert({ owner_id: ownerId, name, folder: server.name, storage_path: path, size_bytes: body.byteLength, mime_type: "text/markdown", ...remoteContentFileDefaults("remote") });
  if (error) throw new Error("Could not save the file.");
  return name;
}

/** Save one inbox message as its own Markdown file in Files. */
export async function saveInboxFile(db: Client, ownerId: string, serverName: string, text: string) {
  const now = new Date();
  const stamp = now.toISOString().replace("T", " ").slice(0, 19).replace(/:/g, "");
  const name = `${serverName} message ${stamp}.md`;
  const body = new TextEncoder().encode(`# Message from ${serverName}\n\n_Received ${now.toISOString()}_\n\n${text}\n`);
  const path = `${ownerId}/${crypto.randomUUID()}-${name}`;
  const { error: upErr } = await db.storage.from("agent-files").upload(path, body, { contentType: "text/markdown" });
  if (upErr) throw new Error("Could not save the file.");
  const { error } = await db.from("files").insert({ owner_id: ownerId, name, folder: `${serverName} inbox`, storage_path: path, size_bytes: body.byteLength, mime_type: "text/markdown", ...remoteContentFileDefaults("inbox") });
  if (error) throw new Error("Could not save the file.");
}

import type { FunctionDeclaration } from "@google/genai/web";
import { z } from "zod";

const object = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const string = (description: string) => ({ type: "string", description });
export const geminiVoiceTools: FunctionDeclaration[] = [
  { name: "list_my_tools", description: "List this agent's granted remote tools and their schemas, and Meta model availability.", parametersJsonSchema: object() },
  { name: "list_my_files", description: "List only the files this agent may access.", parametersJsonSchema: object() },
  { name: "read_my_file", description: "Read a permitted text file by id or exact name.", parametersJsonSchema: object({ file: string("File id or exact name from list_my_files") }, ["file"]) },
  { name: "list_my_secrets", description: "List granted secret names only. Secret values are never available.", parametersJsonSchema: object() },
  { name: "ask_meta_model", description: "Ask the Meta model within this agent's permissions and daily cap.", parametersJsonSchema: object({ prompt: string("Full question") }, ["prompt"]) },
  { name: "call_remote_tool", description: "Run a granted remote tool. First use list_my_tools to learn the exact server, tool and arguments.", parametersJsonSchema: object({ server: string("Exact server name"), tool: string("Exact tool name"), arguments_json: string("Tool arguments as a JSON object string") }, ["server", "tool", "arguments_json"]) },
];

const audioSchema = z.object({
  data: z.string().min(4).max(32_768).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  mimeType: z.literal("audio/pcm;rate=16000"),
});
export function parseGeminiAudio(input: unknown) {
  const audio = audioSchema.parse(input);
  if (atob(audio.data).length % 2) throw new Error("Invalid PCM sample length");
  return audio;
}
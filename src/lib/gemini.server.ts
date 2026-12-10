// Use the web-standard SDK entry so the server also runs in the published worker.
import { GoogleGenAI } from "@google/genai/web";

export const GEMINI_TEXT_MODEL = "gemini-3.8-flash";
export const GEMINI_LIVE_MODEL = "gemini-4-live";

export function geminiClient(apiKey = process.env["GEMINI_API_KEY"]) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  return new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
}
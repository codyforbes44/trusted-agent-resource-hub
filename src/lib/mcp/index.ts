import { auth, defineMcp } from "@lovable.dev/mcp-js";
import whoami from "./tools/whoami";
import listFiles from "./tools/list-files";
import readFile from "./tools/read-file";
import uploadFile from "./tools/upload-file";
import deleteFile from "./tools/delete-file";
import listSecrets from "./tools/list-secrets";
import getSecret from "./tools/get-secret";
import listActivity from "./tools/list-activity";
import listRemoteServers from "./tools/list-remote-servers";
import listRemoteTools from "./tools/list-remote-tools";
import callRemoteTool from "./tools/call-remote-tool";
import summarizeResult from "./tools/summarize-result";
import listInstructions from "./tools/list-instructions";
import markInstructionsRead from "./tools/mark-instructions-read";
import pullConversation from "./tools/pull-conversation";
import askMetaModel from "./tools/ask-meta-model";
import callExternalApi from "./tools/call-external-api";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "agent-resource-hub",
  title: "Agent Resource Hub",
  version: "0.1.0",
  instructions:
    "Agent Resource Hub gives you the owner's files and secrets under per-agent permissions. Start with `whoami` to see your permissions, `list_files`/`read_file` for files, and `list_secrets`/`get_secret` for secrets you were granted. Use `list_remote_servers`, `list_remote_tools` and `call_remote_tool` to use remote MCP servers the owner relays to you, `call_external_api` for connected API services, and `summarize_result` to turn a result into a searchable summary file. Use `list_instructions` / `mark_instructions_read` for instructions remote services send to the hub, and `pull_conversation` to save a companion's recent voice conversation, and `ask_meta_model` to query the owner's Meta model if permitted. Every call is logged.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: [whoami, listFiles, readFile, uploadFile, deleteFile, listSecrets, getSecret, listActivity, listRemoteServers, listRemoteTools, callRemoteTool, summarizeResult, listInstructions, markInstructionsRead, pullConversation, askMetaModel, callExternalApi],
});

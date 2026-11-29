import type { ActivityRow } from "@/components/hub/ActivityList";

export type AuthFailureRow = { id: string; created_at: string; reason: string; client_id: string | null; account: string | null; detail: string | null };

export const UNIDENTIFIED = "Unidentified caller";

/** An MCP sign-in rejection shown as its own entry type in activity lists. */
export function authFailureToRow(f: AuthFailureRow): ActivityRow {
  return {
    id: `auth-${f.id}`,
    kind: "auth_failure",
    agent_name: f.client_id ?? f.account ?? UNIDENTIFIED,
    tool: f.reason,
    resource: f.client_id && f.account ? f.account : null,
    ok: false,
    detail: f.detail ?? "MCP sign-in rejected",
    created_at: f.created_at,
  };
}

/** Tool calls and sign-in rejections together, newest first. */
export function mergeActivity(calls: ActivityRow[], failures: AuthFailureRow[]): ActivityRow[] {
  return [...calls.map((c) => ({ ...c, kind: "call" as const })), ...failures.map(authFailureToRow)].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

/** Filters: agent matches the row's name; tool "auth" shows only rejections; another tool shows only calls with that tool. */
export function filterActivity(rows: ActivityRow[], agent: string | undefined, tool: string | undefined, authKey: string): ActivityRow[] {
  return rows.filter((r) => {
    if (agent && (r.agent_name ?? "Unknown agent") !== agent) return false;
    if (!tool) return true;
    if (tool === authKey) return r.kind === "auth_failure";
    return r.kind !== "auth_failure" && r.tool === tool;
  });
}

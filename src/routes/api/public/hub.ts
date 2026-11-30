import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/hub")({
  server: {
    handlers: {
      // Outside apps call: POST { "action": "...", "arguments": { ... } } with Authorization: Bearer hub_…
      POST: async ({ request }) => {
        const { HUB_API_ACTIONS } = await import("@/lib/hub-api-rules");
        const { bearerFrom } = await import("@/lib/remote-rules");
        const { authenticateHubKey, runHubAction, HubApiError } = await import("@/lib/hub-api.server");
        try {
          const key = await authenticateHubKey(bearerFrom(request.headers.get("authorization")));
          const raw = await request.text();
          if (raw.length > 3_000_000) return json(413, { error: "Request too large." });
          let body: unknown;
          try { body = JSON.parse(raw || "{}"); } catch { return json(400, { error: "Send JSON." }); }
          const parsed = z.object({ action: z.enum(HUB_API_ACTIONS), arguments: z.unknown().optional() }).safeParse(body);
          if (!parsed.success) return json(400, { error: `Unknown action. Use one of: ${HUB_API_ACTIONS.join(", ")}.` });
          return json(200, await runHubAction(key, parsed.data.action, parsed.data.arguments ?? {}, request.signal));
        } catch (e) {
          if (e instanceof HubApiError) return json(e.status, { error: e.message });
          if (e instanceof z.ZodError) return json(400, { error: "Invalid arguments.", issues: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
          console.error("hub api", e);
          return json(500, { error: "Something went wrong." });
        }
      },
    },
  },
});

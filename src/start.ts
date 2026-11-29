import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Logs every rejected /mcp request (reason only, never token values) for the owner's Activity page,
// and stamps /mcp responses with the build marker so the serving deployment can be identified.
const mcpAuthLogMiddleware = createMiddleware().server(async ({ next, request }) => {
  const result = await next();
  try {
    const path = new URL(request.url).pathname;
    if (path !== "/mcp" && !path.startsWith("/mcp/")) return result;
    const res = result.response;
    if (res.status === 401 || res.status === 403) {
      const { logRejectedMcpRequest } = await import("./lib/mcp-auth-log.server");
      await logRejectedMcpRequest(request.headers.get("authorization"), res.status);
    }
    const { MCP_BUILD_MARKER } = await import("./lib/mcp-auth-rules");
    const headers = new Headers(res.headers);
    headers.set("x-hub-mcp-build", MCP_BUILD_MARKER);
    return { ...result, response: new Response(res.body, { status: res.status, statusText: res.statusText, headers }) };
  } catch {
    // Logging must never change the response.
    return result;
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, mcpAuthLogMiddleware],
}));

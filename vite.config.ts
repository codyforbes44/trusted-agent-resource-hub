// Hand-rolled Vite config — replaces @lovable.dev/vite-tanstack-config (the
// Lovable preset) so the Hub builds and deploys without Lovable in the loop.
// It replicates, plugin for plugin, what the preset assembled outside the
// Lovable sandbox:
//
//   - tailwindcss, tsConfigPaths, tanstackStart, viteReact, nitro
//     (build-only), VITE_* env injection, "@" path alias, React/TanStack
//     dedupe, lightningcss CSS transformer.
//
// Deliberate differences from the preset:
//   - The deploy target is no longer pinned to Cloudflare. Nitro picks its
//     preset from the NITRO_PRESET env var (Netlify sets NITRO_PRESET=netlify),
//     falling back to Nitro's own default when the var is unset.
//   - No @tanstack/devtools-vite: it shipped as a dependency of the preset,
//     not of this app, and only affects the dev overlay. Add it as a direct
//     devDependency if the devtools panel is wanted back.
//   - No Lovable dev-only helpers (sandbox asset proxy, server-fn/SSR error
//     loggers, HMR gate) — they only served the Lovable editor/sandbox.
//   - No mcpPlugin() from @lovable.dev/mcp-js: at build time it only
//     regenerated src/routes/mcp.ts and
//     src/routes/[.well-known]/oauth-protected-resource.ts (both committed)
//     and inlined "?mcp-app" HTML imports (unused in src). The @lovable.dev/mcp-js
//     runtime library stays — the whole MCP tool layer is built on it.
//
// Never set ssr.external or resolve.external: the server bundle has no runtime
// module resolution, so the build fails. Never add compression
// (compressPublicAssets, vite-plugin-compression): hosting already compresses
// at the edge.
import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

import { liveVoiceDev } from "./live-vite-plugin";

export default defineConfig(({ command, mode }) => {
  const isDevBuild = command === "build" && mode === "development";

  // VITE_* env injection, as the preset did: inline the values from the
  // committed .env (public Supabase identifiers) as import.meta.env defines.
  const envDefine: Record<string, string> = {};
  for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), "VITE_"))) {
    envDefine[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  return {
    define: envDefine,
    ...(isDevBuild
      ? {
          environments: {
            client: { define: { "process.env.NODE_ENV": JSON.stringify("development") } },
          },
          esbuild: { keepNames: true },
        }
      : {}),
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"],
      ignoreOutdatedRequests: true,
    },
    server: { host: "::", port: 8080 },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        importProtection: {
          behavior: "error",
          client: {
            files: ["**/server/**"],
            specifiers: ["server-only"],
          },
        },
        // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
        // nitro/vite builds from this
        server: { entry: "server" },
      }),
      // Build-only, as in the preset. Preset comes from NITRO_PRESET.
      ...(command === "build" ? [nitro()] : []),
      viteReact(),
      // Dev-only Gemini live-voice relay (apply: "serve" — self-excludes from builds).
      liveVoiceDev(),
    ],
  };
});

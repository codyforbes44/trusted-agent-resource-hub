import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Agent Resource Hub" },
      { name: "description", content: "Control center for the files, secrets and identities your AI agents use over MCP." },
      { property: "og:title", content: "Agent Resource Hub" },
      { property: "og:description", content: "Control center for the files, secrets and identities your AI agents use over MCP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});

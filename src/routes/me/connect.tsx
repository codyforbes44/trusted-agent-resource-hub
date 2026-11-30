import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/hub/AppShell";
import { CopyButton, Section } from "@/components/hub/blocks";

export const Route = createFileRoute("/me/connect")({
  head: () => ({ meta: [{ title: "Connect · My agent dashboard" }] }),
  component: MyConnect,
});

function MyConnect() {
  const { email } = Route.useRouteContext();
  const [origin, setOrigin] = useState("https://trusted-agent-resource-hub.lovable.app");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const url = `${origin}/mcp`;
  return (
    <>
      <PageHeader eyebrow="Agent" title="Connect your assistant" description="Use the hub from your AI client with exactly the access shown on this dashboard." />
      <Section>
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            Add this MCP address to your AI client:
            <div className="mt-2 grid gap-2 rounded-md bg-muted p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <code className="min-w-0 break-all text-xs">{url}</code>
              <CopyButton text={url} label="Copy address" className="min-h-10" />
            </div>
          </li>
          <li>When the client opens a sign-in page, sign in as <span className="font-mono">{email}</span> and approve.</li>
          <li>You'll get the same files, secrets and tools listed here.</li>
        </ol>
      </Section>
    </>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/game/panel_/check")({
  validateSearch: (s: Record<string, unknown>): { k?: string } => (typeof s["k"] === "string" && s["k"] ? { k: s["k"] } : {}),
  head: () => ({ meta: [{ title: "Check this device" }, { name: "robots", content: "noindex" }] }),
  component: DeviceCheck,
});

function DeviceCheck() {
  const { k } = Route.useSearch();
  const [state, setState] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  const run = async () => {
    if (!k) return;
    setState("busy");
    try {
      const r = await fetch(`/api/public/game/moment?k=${encodeURIComponent(k)}&event=check`, { cache: "no-store" });
      setState(r.ok ? "ok" : "fail");
    } catch { setState("fail"); }
  };
  return (
    <main className="mx-auto max-w-md px-4 py-8 space-y-4">
      <h1 className="font-semibold">Check this device</h1>
      <p className="text-sm text-muted-foreground">Sends a test moment the way the game does. Checks are kept out of Activity.</p>
      <Button className="w-full" onClick={() => void run()} disabled={!k || state === "busy"}>Run check</Button>
      <p role="status" className="text-sm">
        {!k ? "This link is missing its game code." : state === "ok" ? "It got through. This device can reach the hub." : state === "fail" ? "It didn't get through. Check the code or the connection." : ""}
      </p>
    </main>
  );
}

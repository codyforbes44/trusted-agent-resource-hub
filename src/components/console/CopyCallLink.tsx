import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { callLink } from "./useAgentCall";

/** Copies the agent's direct call address. The link still needs the owner's or that agent's sign-in. */
export function CopyCallLink({ agentId, iconOnly }: { agentId: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(callLink(agentId));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  const Icon = copied ? Check : Link2;
  return (
    <Button type="button" variant="outline" size={iconOnly ? "icon" : "sm"} className="min-h-10 min-w-10" onClick={copy} aria-label="Copy call link" title="Copy call link">
      <Icon className="size-4" />
      {!iconOnly && (copied ? "Copied" : "Copy call link")}
    </Button>
  );
}

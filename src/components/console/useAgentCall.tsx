import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLiveVoice, type LiveEvent } from "@/hooks/use-live-voice";
import { LiveCall, type Caption, type ToolChip } from "./LiveCall";

type CallAgent = { id: string; name: string; revoked: boolean; last_seen_at: string | null; avatar_key: string | null };

/** One voice call for one agent id. Used by the owner console, the agent dashboard and the direct call page. */
export function useAgentCall(agent: CallAgent | null | undefined, opts: { onClose?: () => void } = {}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [tools, setTools] = useState<ToolChip[]>([]);
  const [thinking, setThinking] = useState(false);
  const [billed, setBilled] = useState<number | null>(null);
  const agentId = agent?.id ?? "";

  function onEvent(event: LiveEvent) {
    if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
      const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
      const delta = typeof event["delta"] === "string" ? event["delta"] : "";
      if (!delta) return;
      if (role === "assistant") setThinking(false);
      setCaptions((c) => {
        const last = c[c.length - 1];
        if (last && last.role === role) return [...c.slice(0, -1), { ...last, text: last.text + delta }];
        return [...c.slice(-20), { id: crypto.randomUUID(), role, text: delta.trimStart() }];
      });
    } else if (event.type === "gateway.session.created") {
      setBilled(15);
    } else if (event.type === "session.usage.updated" || event.type === "session.closed") {
      const s = event.usage?.seconds;
      if (typeof s === "number" && Number.isFinite(s)) setBilled(Math.max(15, Math.round(s)));
    } else if (event.type === "app.delegation.pending") {
      setThinking(true);
    } else if (event.type === "app.tool") {
      const ok = typeof event["ok"] === "boolean" ? event["ok"] : undefined;
      const label = typeof event["label"] === "string" ? event["label"] : "Tool";
      const external = typeof event["external"] === "string" ? event["external"] : undefined;
      setTools((t) => [...t.slice(-10), { id: crypto.randomUUID(), label, ...(ok !== undefined ? { ok } : {}), ...(external ? { external } : {}) }]);
    } else if (event.type === "app.closed") {
      setThinking(false);
      void qc.invalidateQueries({ queryKey: ["activity"] });
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["meta-model-usage", agentId] });
    }
  }

  const voice = useLiveVoice({
    onEvent,
    startPayload: async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in again to start a call.");
      return { token: data.session.access_token, agentId };
    },
  });

  function start() {
    setCaptions([]);
    setTools([]);
    setThinking(false);
    setBilled(null);
    setOpen(true);
    voice.start();
  }

  const busy = voice.status === "connecting" || voice.status === "connected" || voice.status === "stopping";
  const overlay = agent ? (
    <LiveCall
      agent={agent}
      voice={voice}
      open={open}
      onClose={() => {
        setOpen(false);
        opts.onClose?.();
      }}
      captions={captions}
      tools={tools}
      thinking={thinking}
      seconds={billed}
    />
  ) : null;
  return { start, busy, voice, overlay };
}

/** Absolute direct-call address for an agent. */
export function callLink(agentId: string) {
  return `${typeof window === "undefined" ? "" : window.location.origin}/call/${agentId}`;
}

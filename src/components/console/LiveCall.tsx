import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, PhoneOff, Volume2, Wrench } from "lucide-react";
import type { useLiveVoice } from "@/hooks/use-live-voice";
import { AvatarVideo } from "./AvatarVideo";
import { Button } from "@/components/ui/button";
import { EXTERNAL_CONTENT_NOTE } from "@/lib/remote-content";
import { cn } from "@/lib/utils";

type Voice = ReturnType<typeof useLiveVoice>;
type Agent = { id: string; name: string; revoked: boolean; last_seen_at: string | null; avatar_key: string | null };
export type Caption = { id: string; role: "user" | "assistant"; text: string };
export type ToolChip = { id: string; label: string; ok?: boolean; external?: string };

/** Watches the agent's voice level on the playing stream; true while it is audibly speaking. */
function useSpeaking(audio: HTMLAudioElement | null, active: boolean, captionPulse: number) {
  const [speaking, setSpeaking] = useState(false);
  const lastLoud = useRef(0);
  useEffect(() => {
    if (captionPulse) lastLoud.current = Math.max(lastLoud.current, performance.now() - 600);
  }, [captionPulse]);
  useEffect(() => {
    if (!active || !audio) return;
    let ctx: AudioContext | undefined;
    let analyser: AnalyserNode | undefined;
    let stream: MediaStream | null = null;
    let frame = 0;
    const buf = new Uint8Array(512);
    const tick = () => {
      const src = audio.srcObject instanceof MediaStream ? audio.srcObject : null;
      if (src && src !== stream && src.getAudioTracks().length) {
        stream = src;
        try {
          ctx ??= new AudioContext();
          analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          ctx.createMediaStreamSource(src).connect(analyser);
        } catch {
          analyser = undefined;
        }
      }
      if (analyser) {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        if (Math.sqrt(sum / buf.length) > 6) lastLoud.current = performance.now();
      }
      setSpeaking(performance.now() - lastLoud.current < 350);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      void ctx?.close();
      setSpeaking(false);
    };
  }, [audio, active]);
  return speaking;
}

const STATUS: Record<Voice["status"], string> = {
  idle: "Ready",
  connecting: "Connecting…",
  connected: "Live",
  stopping: "Ending…",
  closed: "Call ended",
};

export function LiveCall({
  agent,
  voice,
  open,
  onClose,
  captions,
  tools,
  thinking,
  seconds,
}: {
  agent: Agent;
  voice: Voice;
  open: boolean;
  onClose: () => void;
  captions: Caption[];
  tools: ToolChip[];
  thinking: boolean;
  seconds: number | null;
}) {
  const live = voice.status === "connecting" || voice.status === "connected";
  const speaking = useSpeaking(voice.audioRef.current, open && voice.status === "connected", captions.length);
  const recent = captions.slice(-3);
  const lastTool = tools[tools.length - 1];

  return (
    <>
      {/* Stays mounted for the whole call so playback never restarts. */}
      <audio ref={voice.audioRef} controls className="hidden" />
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Call with ${agent.name}`} className="fixed inset-0 z-50 flex flex-col bg-black text-white">
          <AvatarVideo agent={agent} speaking={speaking} />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-linear-to-b from-black/70 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-t from-black/90 via-black/50 to-transparent" />

          <header className="relative flex items-center justify-between gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold">{agent.name}</h2>
              <p className="flex items-center gap-1.5 text-xs text-white/75" role="status">
                <span className={cn("size-2 rounded-full", voice.status === "connected" ? "bg-primary motion-safe:animate-pulse" : "bg-white/40")} />
                {STATUS[voice.status]}
                {seconds !== null && ` · ${seconds}s elapsed`}
              </p>
            </div>
            {!live && (
              <Button variant="secondary" size="sm" onClick={onClose}>
                Close
              </Button>
            )}
          </header>

          <div className="relative mt-auto flex flex-col gap-3 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:mx-auto sm:w-full sm:max-w-2xl">
            {(thinking || lastTool) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {thinking && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 backdrop-blur">
                    <Loader2 className="size-3 animate-spin" /> Working…
                  </span>
                )}
                {lastTool && lastTool.ok !== undefined && (
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 backdrop-blur", lastTool.ok ? "bg-white/15" : "bg-destructive/40")}>
                    <Wrench className="size-3" /> {lastTool.label} {lastTool.ok ? "done" : "refused"}
                  </span>
                )}
                {lastTool?.external && <span className="text-white/70">{EXTERNAL_CONTENT_NOTE}</span>}
              </div>
            )}

            <div className="min-h-16 space-y-1 text-sm leading-relaxed" aria-live="polite">
              {recent.map((c) => (
                <p key={c.id} className={cn("break-words", c.role === "user" ? "text-white/65" : "text-white")}>
                  <span className="mr-1 text-[11px] font-medium uppercase tracking-wide text-white/50">{c.role === "user" ? "You" : agent.name}</span>
                  {c.text}
                </p>
              ))}
              {voice.status === "connecting" && <p className="text-white/70">Allow the microphone if your browser asks.</p>}
            </div>

            {voice.error && (
              <p role="alert" className="rounded-md bg-destructive/40 px-3 py-2 text-sm">
                {voice.error}
              </p>
            )}

            <div className="flex items-center justify-center gap-4">
              {voice.playbackBlocked && (
                <Button variant="secondary" className="min-h-12 rounded-full" onClick={voice.resumePlayback}>
                  <Volume2 className="size-4" /> Play voice
                </Button>
              )}
              <Button
                variant="secondary"
                className="size-14 rounded-full"
                aria-label={voice.muted ? "Unmute microphone" : "Mute microphone"}
                aria-pressed={voice.muted}
                disabled={voice.status !== "connected"}
                onClick={() => voice.setMuted(!voice.muted)}
              >
                {voice.muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
              </Button>
              {live ? (
                <Button variant="destructive" className="size-16 rounded-full" aria-label="End call" onClick={voice.stop}>
                  <PhoneOff className="size-6" />
                </Button>
              ) : (
                <Button className="min-h-14 rounded-full px-6" disabled={voice.status === "stopping"} onClick={voice.start}>
                  Call again
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

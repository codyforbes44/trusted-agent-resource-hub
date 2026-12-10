import { useCallback, useEffect, useRef, useState } from "react";
import { microphonePCM } from "@/lib/voice-pcm";

export type LiveEvent = {
  type: string;
  reason?: string;
  error?: { message?: string };
  usage?: { seconds?: number };
  finalized?: boolean;
  transport?: { type?: string; sdp?: string };
  [key: string]: unknown;
};

type LiveState = {
  status: "idle" | "connecting" | "connected" | "stopping" | "closed";
  error: string | null;
  hasConnected: boolean;
  finalized: boolean | null;
  muted: boolean;
  playbackBlocked: boolean;
};

const initialState: LiveState = {
  status: "idle",
  error: null,
  hasConnected: false,
  finalized: null,
  muted: false,
  playbackBlocked: false,
};

export function useLiveVoice(
  options: {
    url?: string;
    onEvent?: (event: LiveEvent) => void | Promise<void>;
    /** Extra fields for the first app.start message, e.g. the signed-in session token. */
    startPayload?: () => Promise<Record<string, unknown>>;
  } = {},
) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const controller = useRef<ReturnType<typeof createLiveVoice> | null>(null);
  const mounted = useRef(false);
  const latest = useRef(options);
  const [call, setCall] = useState(initialState);

  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const voice = controller.current;
      controller.current = null;
      voice?.stop();
    };
  }, []);

  const start = useCallback(() => {
    if (!mounted.current || controller.current) return;
    const audio = audioRef.current;
    if (!audio) {
      setCall((previous) => ({ ...previous, error: "Voice playback is not mounted." }));
      return;
    }
    let endpoint: URL;
    try {
      endpoint = new URL(latest.current.url ?? "/api/live", window.location.href);
      if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
      if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
    } catch {
      setCall((previous) => ({ ...previous, error: "Invalid voice connection URL." }));
      return;
    }
    const voice = createLiveVoice({
      url: endpoint.href,
      audio,
      startPayload: () => latest.current.startPayload?.() ?? Promise.resolve({}),
      onEvent(event) {
        if (!mounted.current || controller.current !== voice) return;
        if (event.type === "app.connected") {
          setCall((previous) => ({ ...previous, status: "connected", hasConnected: true }));
        } else if (event.type === "app.stopping") {
          setCall((previous) => ({ ...previous, status: "stopping", playbackBlocked: false }));
        } else if (event.type === "app.closed") {
          controller.current = null;
          setCall((previous) => ({
            ...previous,
            status: "closed",
            muted: false,
            playbackBlocked: false,
            finalized: event.finalized === true,
          }));
        } else if (event.type === "app.playback.blocked" || event.type === "app.playback.resumed") {
          setCall((previous) => ({ ...previous, playbackBlocked: event.type === "app.playback.blocked" }));
        } else if (["app.error", "gateway.error", "error"].includes(event.type)) {
          setCall((previous) => ({ ...previous, error: event.error?.message ?? "Voice request failed." }));
        }
        try {
          void Promise.resolve(latest.current.onEvent?.(event)).catch(() => {
            console.error("Live UI event handler failed");
          });
        } catch {
          console.error("Live UI event handler failed");
        }
      },
    });
    controller.current = voice;
    setCall({ ...initialState, status: "connecting" });
    void voice.start();
  }, []);

  const stop = useCallback(() => {
    controller.current?.stop();
  }, []);
  const setMuted = useCallback((muted: boolean) => {
    if (controller.current?.setMuted(muted)) setCall((previous) => ({ ...previous, muted }));
  }, []);
  const resumePlayback = useCallback(() => {
    void controller.current?.resumePlayback();
  }, []);

  return { ...call, audioRef, start, stop, setMuted, resumePlayback };
}

type LiveOptions = {
  url: string;
  audio: HTMLAudioElement;
  onEvent: (event: LiveEvent) => void;
  startPayload: () => Promise<Record<string, unknown>>;
};

export function createLiveVoice(options: LiveOptions) {
  let state: "idle" | "starting" | "active" | "stopping" | "closed" = "idle";
  let socket: WebSocket | undefined;
  let microphone: MediaStream | undefined;
  let context: AudioContext | undefined;
  let recorder: AudioWorkletNode | undefined;
  let destination: MediaStreamAudioDestinationNode | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let nextAudioTime = 0;
  let lastAck = 0;
  let muted = false;
  const sources = new Set<AudioBufferSourceNode>();

  function send(event: object) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 256 * 1024) throw new Error("Voice connection is too slow");
    socket.send(JSON.stringify(event));
  }
  function interruptAudio() {
    for (const source of sources) { try { source.stop(); } catch { /* Already stopped. */ } }
    sources.clear();
    nextAudioTime = context?.currentTime ?? 0;
  }
  function release() {
    if (state === "closed") return;
    state = "closed";
    clearInterval(heartbeat);
    clearTimeout(deadline);
    window.removeEventListener("pagehide", stop);
    recorder?.disconnect();
    if (recorder) recorder.port.onmessage = null;
    microphone?.getTracks().forEach((track) => track.stop());
    interruptAudio();
    options.audio.pause();
    options.audio.srcObject = null;
    void context?.close().catch(() => {});
    socket?.close();
    options.onEvent({ type: "app.closed", finalized: false });
  }
  function stop() {
    if (state === "stopping" || state === "closed") return;
    state = "stopping";
    options.onEvent({ type: "app.stopping" });
    try { send({ type: "session.close" }); } finally { release(); }
  }
  function fail(message: string) {
    if (state === "closed" || state === "stopping") return;
    options.onEvent({ type: "app.error", error: { message } });
    stop();
  }
  function setMuted(value: boolean) {
    if (state !== "active" && state !== "starting") return false;
    muted = value;
    microphone?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    return true;
  }
  async function resumePlayback() {
    if (state === "closed" || state === "stopping") return;
    try {
      await context?.resume();
      await options.audio.play();
      options.onEvent({ type: "app.playback.resumed" });
    } catch { options.onEvent({ type: "app.playback.blocked" }); }
  }
  function playAudio(data: unknown, mimeType: unknown) {
    if (state !== "active" || !context || !destination || typeof data !== "string" || typeof mimeType !== "string") return;
    const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? 24000);
    if (rate < 8000 || rate > 48000 || data.length > 512 * 1024) throw new Error("Invalid voice audio");
    const raw = atob(data);
    if (raw.length % 2) throw new Error("Invalid voice audio samples");
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const buffer = context.createBuffer(1, bytes.length / 2, rate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    if (nextAudioTime - context.currentTime > 15) throw new Error("Voice playback fell behind. Start a new call to retry.");
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    sources.add(source);
    source.onended = () => { sources.delete(source); source.disconnect(); };
    nextAudioTime = Math.max(nextAudioTime, context.currentTime);
    source.start(nextAudioTime);
    nextAudioTime += buffer.duration;
  }
  async function start() {
    if (state !== "idle") return;
    state = "starting";
    window.addEventListener("pagehide", stop);
    try {
      const ctx = new AudioContext({ sampleRate: 16000 });
      context = ctx;
      await ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (state !== "starting") { stream.getTracks().forEach((track) => track.stop()); return; }
      microphone = stream;
      stream.getAudioTracks().forEach((track) => { track.enabled = !muted; track.addEventListener("ended", stop); });
      await ctx.audioWorklet.addModule("/gemini-microphone.js");
      if (state !== "starting") return;
      destination = ctx.createMediaStreamDestination();
      options.audio.srcObject = destination.stream;
      void resumePlayback();
      recorder = new AudioWorkletNode(ctx, "gemini-microphone");
      ctx.createMediaStreamSource(stream).connect(recorder);
      // Keep the worklet processing without sending the microphone to the speakers.
      const silent = ctx.createGain();
      silent.gain.value = 0;
      recorder.connect(silent).connect(ctx.destination);
      recorder.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (state !== "active" || muted) return;
        try {
          const bytes = microphonePCM(data, ctx.sampleRate);
          const encoded = btoa(String.fromCharCode(...bytes));
          send({ type: "app.audio", data: encoded, mimeType: "audio/pcm;rate=16000" });
        } catch { fail("Microphone audio could not be sent."); }
      };
      const extra = await options.startPayload();
      if (state !== "starting") return;
      socket = new WebSocket(options.url);
      deadline = setTimeout(() => fail("Voice session did not start. Start a new call to retry."), 50_000);
      socket.onopen = () => {
        if (state !== "starting") return release();
        send({ ...extra, type: "app.start" });
      };
      socket.onmessage = ({ data }) => {
        try {
          const event: LiveEvent = JSON.parse(data);
          if (event.type === "app.connected" && state === "starting") {
            state = "active";
            clearTimeout(deadline);
            lastAck = Date.now();
            heartbeat = setInterval(() => {
              if (Date.now() - lastAck > 10_000) return fail("Voice control connection lost.");
              try { send({ type: "app.heartbeat" }); } catch { fail("Voice control connection failed."); }
            }, 1000);
          } else if (event.type === "app.heartbeat.ack") lastAck = Date.now();
          else if (event.type === "app.audio") playAudio(event["data"], event["mimeType"]);
          else if (event.type === "app.audio.interrupted") interruptAudio();
          else if (event.type === "session.closed") { options.onEvent(event); return release(); }
          else if (event.type === "app.error") { options.onEvent(event); return stop(); }
          options.onEvent(event);
        } catch { fail("Invalid voice event."); }
      };
      socket.onerror = () => fail("Voice connection failed.");
      socket.onclose = () => {
        if (state !== "closed" && state !== "stopping") options.onEvent({ type: "app.error", error: { message: "Voice connection closed. Start a new call to retry." } });
        release();
      };
    } catch { fail("Microphone or voice startup failed. Check microphone permission and try again."); }
  }
  return { start, stop, setMuted, resumePlayback };
}

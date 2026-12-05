import {
  type AudioPlayer,
  type AudioStatus,
  createAudioPlayer,
  type RecordingOptions,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { File as FsFile, Paths } from "expo-file-system";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { API_URL } from "../../api";
import { recordingMime, recordingToBase64 } from "../../lib/recording";
import { isMeaningfulTranscript, splitForSpeech, stripForSpeech } from "../../speech-text";
import { useWorkspace } from "../../workspace";
import {
  dbToLevel,
  METER_POLL_MS,
  openWebMeter,
  SILENCE_GIVE_UP_MS,
  SPEECH_DB,
  SPEECH_TAIL_MS,
  UTTERANCE_CAP_MS,
  type WebMeter,
} from "./meter";

export type Phase = "listening" | "transcribing" | "thinking" | "speaking" | "muted" | "error";
type SpeechCapabilities = { stt: string | null; tts: string | null };
/** A listening session; `abort()` stops it from the outside (mute, close, speak). */
type ListenSession = { aborted: boolean; stopVad?: () => void };
type Timer = ReturnType<typeof setInterval>;
/** Which failed step "Try again" restarts, if any. */
type ErrorRetry = "setup" | "listen";

const PHASE_LABEL: Record<Phase, string> = {
  listening: "Listening",
  transcribing: "Got it…",
  thinking: "Thinking",
  speaking: "Speaking",
  muted: "Muted",
  error: "Something's wrong",
};

const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

function deviceSpeechAvailable(): boolean {
  if (Platform.OS !== "web") return true;
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** The state the voice screen renders and the actions its controls call. */
export type VoiceLoop = {
  phase: Phase;
  label: string;
  level: number;
  transcript: string;
  reply: string;
  hint: string;
  error: ErrorRetry | null;
  muted: boolean;
  toggleMute: () => void;
  interrupt: () => void;
  end: () => void;
  retry: () => void;
};

/**
 * The hands-free conversation loop, split out of the voice screen: listen →
 * transcribe → agent → speak, then listen again. The screen renders only the
 * state and actions returned here.
 */
export function useVoiceLoop({
  onClose,
  onUtterance,
  lastReply,
  replying,
}: {
  onClose: () => void;
  onUtterance: (text: string) => void;
  lastReply?: string | null;
  replying: boolean;
}): VoiceLoop {
  const { api } = useWorkspace();
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [phase, setPhase] = useState<Phase>("listening");
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [hint, setHint] = useState("Connecting…");
  const [errorRetry, setErrorRetry] = useState<ErrorRetry | null>(null);
  const active = useRef(false);
  const phaseRef = useRef<Phase>("listening");
  const mutedRef = useRef(false);
  const listeningRef = useRef(false);
  const capsRef = useRef<SpeechCapabilities | null>(null);
  const onUtteranceRef = useRef(onUtterance);
  const lastReplyRef = useRef(lastReply);
  const replyingRef = useRef(replying);
  const prevReplying = useRef(replying);
  const emptyStreak = useRef(0);
  const sessionRef = useRef<ListenSession | null>(null);
  const webMeterRef = useRef<WebMeter | null>(null);
  const playbackRef = useRef<{ stopped: boolean }>({ stopped: false });
  const playerRef = useRef<AudioPlayer | null>(null);
  const pulseRef = useRef<Timer | null>(null);
  const watchdogRef = useRef<Timer | null>(null);
  const cacheFilesRef = useRef<FsFile[]>([]);
  const webUrlsRef = useRef<string[]>([]);
  onUtteranceRef.current = onUtterance;
  lastReplyRef.current = lastReply;
  replyingRef.current = replying;

  const go = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };
  const fail = (message: string, retryAs: ErrorRetry | null = "listen") => {
    active.current = false;
    setErrorRetry(retryAs);
    setHint(message);
    go("error");
  };

  function readLevelDb(): number | undefined {
    if (Platform.OS === "web") return webMeterRef.current?.db();
    return recorder.getStatus().metering ?? undefined;
  }
  function closeWebMeter() {
    webMeterRef.current?.close();
    webMeterRef.current = null;
  }
  function stopListening() {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    session.aborted = true;
    session.stopVad?.();
  }
  function startPulse() {
    stopPulse();
    pulseRef.current = setInterval(() => {
      setLevel(0.35 + 0.45 * Math.abs(Math.sin(Date.now() / 140)));
    }, 80);
  }
  function stopPulse() {
    if (pulseRef.current !== null) {
      clearInterval(pulseRef.current);
      pulseRef.current = null;
    }
  }
  function stopSpeaking() {
    playbackRef.current.stopped = true;
    const player = playerRef.current;
    if (player) {
      try {
        player.remove();
      } catch {
        /* already released */
      }
      playerRef.current = null;
    }
    void Speech.stop().catch(() => undefined);
    stopPulse();
    setLevel(0);
  }
  function cleanupAudio() {
    for (const url of webUrlsRef.current) URL.revokeObjectURL(url);
    webUrlsRef.current = [];
    for (const file of cacheFilesRef.current) {
      try {
        file.delete();
      } catch {
        /* best effort cache cleanup */
      }
    }
    cacheFilesRef.current = [];
  }
  /** Nothing was heard or the transcription failed: listen again, bailing out if it keeps failing. */
  function listenAgain(
    startedAt: number,
    why = "I didn't catch that. Talk whenever you're ready.",
  ) {
    if (!active.current) return;
    emptyStreak.current = Date.now() - startedAt < 800 ? emptyStreak.current + 1 : 0;
    if (emptyStreak.current >= 3) {
      fail(
        "I can't hear anything. Check that your microphone is allowed and working, then try again.",
      );
      return;
    }
    setHint(why);
    setTimeout(() => void listen(), emptyStreak.current ? 600 : 0);
  }

  async function bootstrap() {
    active.current = true;
    emptyStreak.current = 0;
    setHint("");
    setErrorRetry(null);
    let caps: SpeechCapabilities | null = null;
    try {
      caps =
        (await api.request<{ speech?: SpeechCapabilities }>("/api/capabilities")).speech ?? null;
    } catch (e) {
      fail(
        `Voice support could not be checked: ${e instanceof Error ? e.message : String(e)}`,
        "setup",
      );
      return;
    }
    if (!active.current) return;
    capsRef.current = caps;
    if (!caps || caps.stt == null) {
      fail(
        "Server speech-to-text is not configured. Set STT_PROVIDER on your OpenKitty server to use voice mode.",
        null,
      );
      return;
    }
    void listen();
  }

  async function listen() {
    if (!active.current || listeningRef.current) return;
    if (mutedRef.current) {
      go("muted");
      setHint("Your mic is off. Tap the mic to talk.");
      return;
    }
    listeningRef.current = true;
    try {
      go("listening");
      setTranscript("");
      setReply("");
      setHint("Go ahead, I'm listening.");
      setLevel(0);
      const startedAt = Date.now();
      const permission = await requestRecordingPermissionsAsync();
      if (!active.current) return;
      if (!permission.granted) {
        fail(
          "OpenKitty can't use your microphone. Allow microphone access for this app, then try again.",
        );
        return;
      }
      if (mutedRef.current) {
        go("muted");
        setHint("Your mic is off. Tap the mic to talk.");
        return;
      }
      const session: ListenSession = { aborted: false };
      sessionRef.current = session;
      if (Platform.OS === "web") webMeterRef.current = await openWebMeter();
      if (session.aborted || !active.current) {
        closeWebMeter();
        return;
      }
      if (mutedRef.current) {
        closeWebMeter();
        go("muted");
        setHint("Your mic is off. Tap the mic to talk.");
        return;
      }
      try {
        await recorder.prepareToRecordAsync(RECORDING_OPTIONS);
      } catch (e) {
        closeWebMeter();
        fail(`The microphone could not be started: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      if (session.aborted || !active.current) {
        // Stopped while preparing; the recorder is prepared but not recording.
        closeWebMeter();
        try {
          await recorder.stop();
        } catch {
          /* nothing was recorded */
        }
        return;
      }
      if (mutedRef.current) {
        closeWebMeter();
        go("muted");
        setHint("Your mic is off. Tap the mic to talk.");
        return;
      }
      recorder.record();
      let lastLoud = Date.now();
      let spoke = false;
      let outcome: "speech" | "silence" | "stopped" | null = null;
      let meter: Timer | undefined;
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = (result: "speech" | "silence" | "stopped") => {
          if (settled) return;
          settled = true;
          outcome = result;
          resolve();
        };
        session.stopVad = () => finish("stopped");
        meter = setInterval(() => {
          if (sessionRef.current !== session) return finish("stopped");
          const db = readLevelDb();
          setLevel(dbToLevel(db));
          const now = Date.now();
          if (db !== undefined && db > SPEECH_DB) {
            lastLoud = now;
            if (!spoke) {
              spoke = true;
              setHint("I'm hearing you…");
            }
          }
          if (now - startedAt >= UTTERANCE_CAP_MS) return finish("speech");
          if (spoke && now - lastLoud >= SPEECH_TAIL_MS) return finish("speech");
          if (!spoke && now - startedAt >= SILENCE_GIVE_UP_MS) return finish("silence");
        }, METER_POLL_MS);
      });
      if (meter !== undefined) clearInterval(meter);
      if (sessionRef.current === session) sessionRef.current = null;
      setLevel(0);
      closeWebMeter();
      try {
        if (recorder.isRecording) await recorder.stop();
      } catch {
        /* the recorder is already stopped */
      }
      if (!active.current || session.aborted) return;
      if (mutedRef.current) {
        go("muted");
        setHint("Your mic is off. Tap the mic to talk.");
        return;
      }
      if (outcome !== "speech") {
        if (outcome === "silence")
          listenAgain(Date.now(), "I didn't hear anything. Talk whenever you're ready.");
        return;
      }
      go("transcribing");
      setHint("");
      const uri = recorder.uri;
      if (!uri) return listenAgain(Date.now());
      let text = "";
      try {
        const audio = await recordingToBase64(uri);
        const result = await api.request<{ text: string }>("/api/voice/transcribe", {
          audio,
          mime: recordingMime(),
        });
        text = result.text;
      } catch {
        return listenAgain(Date.now(), "Sorry, that didn't come through. Try again?");
      }
      if (!active.current || session.aborted) return;
      // Silence often transcribes as a lone "." or " ": that is nothing heard,
      // not an utterance, so go back to listening as with an empty transcript.
      if (!isMeaningfulTranscript(text)) return listenAgain(Date.now());
      emptyStreak.current = 0;
      setTranscript(text.trim());
      onUtteranceRef.current(text.trim());
      go("thinking");
      setHint("");
      // If the turn never starts (for example the queue holds it), listen again.
      if (watchdogRef.current !== null) clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(() => {
        if (active.current && phaseRef.current === "thinking" && !replyingRef.current)
          void listen();
      }, 6000);
    } finally {
      listeningRef.current = false;
    }
  }

  /** Speak a reply, then listen again. */
  async function speak(say: string) {
    if (!active.current) return;
    stopListening();
    const playback = { stopped: false };
    playbackRef.current = playback;
    const clean = stripForSpeech(say).slice(0, 1200) || "Done.";
    const chunks = splitForSpeech(clean);
    setReply(clean);
    setHint("");
    const caps = capsRef.current;
    const serverTts = Boolean(caps?.tts && caps.tts !== "device");
    const canDevice = caps?.tts === "device" || (caps?.tts == null && deviceSpeechAvailable());
    if (!serverTts && !canDevice) {
      void listen();
      return;
    }
    go("speaking");
    startPulse();
    const progress = { played: false };
    try {
      if (serverTts) {
        try {
          await speakServerChunks(chunks, playback, progress);
        } catch (e) {
          if (playback.stopped || !active.current) return;
          if (!progress.played && canDevice) await speakDeviceChunks(chunks, playback);
          else
            setHint(`I couldn't speak that reply: ${e instanceof Error ? e.message : String(e)}`);
        }
      } else {
        await speakDeviceChunks(chunks, playback);
      }
    } finally {
      stopPulse();
      setLevel(0);
    }
    if (active.current && !playback.stopped) void listen();
  }

  function speakDeviceChunks(chunks: string[], playback: { stopped: boolean }): Promise<void> {
    return new Promise((resolve) => {
      let index = 0;
      const speakNext = () => {
        if (playback.stopped || index >= chunks.length) return resolve();
        const chunk = chunks[index++];
        const words = chunk.split(/\s+/).length;
        let settled = false;
        let guard: Timer | undefined;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(guard);
          speakNext();
        };
        // Some engines never fire onDone; time out based on the length of the text.
        guard = setTimeout(done, Math.max(5000, words * 700));
        Speech.speak(chunk, { rate: 1.05, onDone: done, onStopped: done, onError: done });
      };
      speakNext();
    });
  }

  async function speakServerChunks(
    chunks: string[],
    playback: { stopped: boolean },
    progress: { played: boolean },
  ): Promise<void> {
    let counter = 0;
    const prepareChunk = async (text: string): Promise<string> => {
      const response = await fetch(`${API_URL}/api/voice/speak`, {
        method: "POST",
        headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error(`the server returned ${response.status}`);
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(await response.blob());
        webUrlsRef.current.push(url);
        return url;
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const mime = response.headers.get("content-type") || "audio/mpeg";
      const file = new FsFile(
        Paths.cache,
        `voice-reply-${Date.now()}-${++counter}.${mime.includes("wav") ? "wav" : "mp3"}`,
      );
      file.write(bytes);
      cacheFilesRef.current.push(file);
      return file.uri;
    };
    // Chunk n+1 is generated on the server while chunk n plays.
    if (!chunks.length) return;
    let next = prepareChunk(chunks[0]);
    for (let index = 0; index < chunks.length; index++) {
      const uri = await next;
      if (index + 1 < chunks.length) {
        next = prepareChunk(chunks[index + 1]);
        next.catch(() => undefined); // prefetch failures surface when the chunk is awaited
      }
      if (playback.stopped) return;
      await playChunk(uri, playback);
      progress.played = true;
      if (playback.stopped) return;
    }
  }

  function playChunk(uri: string, playback: { stopped: boolean }): Promise<void> {
    return new Promise((resolve) => {
      const player = createAudioPlayer({ uri }, { updateInterval: 100 });
      playerRef.current = player;
      let finished = false;
      let lastActivity = Date.now();
      let poll: Timer | undefined;
      let subscription: { remove(): void } | undefined;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (poll !== undefined) clearInterval(poll);
        subscription?.remove();
        try {
          player.remove();
        } catch {
          /* already released */
        }
        if (playerRef.current === player) playerRef.current = null;
        resolve();
      };
      // The native players report the end as an event; the web player only
      // reports it through its live status, so poll that too.
      const ended = (status: AudioStatus) =>
        status.didJustFinish ||
        (status.isLoaded &&
          !status.playing &&
          !status.isBuffering &&
          status.duration > 0 &&
          status.currentTime > 0 &&
          status.currentTime >= status.duration - 0.15);
      subscription = player.addListener("playbackStatusUpdate", (status) => {
        if (ended(status)) finish();
      });
      poll = setInterval(() => {
        if (playback.stopped) return finish();
        const status = player.currentStatus;
        if (status.playing || status.currentTime > 0 || status.isBuffering)
          lastActivity = Date.now();
        if (ended(status)) return finish();
        if (Date.now() - lastActivity > 20000) return finish(); // stalled or failed to load
      }, 100);
      player.play();
    });
  }

  function interrupt() {
    stopSpeaking();
    setReply("");
    setHint("");
    void listen();
  }
  function toggleMute() {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (phaseRef.current === "listening" || phaseRef.current === "transcribing") {
        stopListening();
        go("muted");
        setHint("Your mic is off. Tap the mic to talk.");
      }
    } else if (phaseRef.current === "muted") {
      void listen();
    }
  }
  function retry() {
    if (errorRetry === "setup") {
      void bootstrap();
      return;
    }
    active.current = true;
    emptyStreak.current = 0;
    setHint("");
    void listen();
  }
  /** Ends the call: closing unmounts the loop, whose cleanup effect stops everything. */
  function end() {
    onClose();
  }

  // The reply is spoken when it finishes; then the conversation loops back to listening.
  useEffect(() => {
    const was = prevReplying.current;
    prevReplying.current = replying;
    if (!was || replying || !active.current) return;
    const text = lastReplyRef.current;
    if (text?.trim()) void speak(text);
    else {
      setHint("There was no reply to speak.");
      void listen();
    }
  }, [replying]);

  useEffect(() => {
    void setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(
      () => undefined,
    );
    void bootstrap();
    return () => {
      active.current = false;
      stopListening();
      stopSpeaking();
      closeWebMeter();
      if (watchdogRef.current !== null) clearTimeout(watchdogRef.current);
      try {
        if (recorder.isRecording) void recorder.stop();
      } catch {
        /* already stopped */
      }
      cleanupAudio();
    };
  }, []);

  return {
    phase,
    label: PHASE_LABEL[phase],
    level,
    transcript,
    reply,
    hint,
    error: errorRetry,
    muted,
    toggleMute,
    interrupt,
    end,
    retry,
  };
}

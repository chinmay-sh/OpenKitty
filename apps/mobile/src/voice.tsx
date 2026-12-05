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
import { Hand, type LucideIcon, Mic, MicOff, PhoneOff } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_URL } from "./api";
import { isMeaningfulTranscript, splitForSpeech, stripForSpeech } from "./speech-text";
import { Button, colors, Mascot, s } from "./ui";
import { useWorkspace } from "./workspace";

type Phase = "listening" | "transcribing" | "thinking" | "speaking" | "muted" | "error";
type SpeechCapabilities = { stt: string | null; tts: string | null };
/** A listening session; `abort()` stops it from the outside (mute, close, speak). */
type ListenSession = { aborted: boolean; stopVad?: () => void };
type Timer = ReturnType<typeof setInterval>;

const PHASE_LABEL: Record<Phase, string> = {
  listening: "Listening",
  transcribing: "Got it…",
  thinking: "Thinking",
  speaking: "Speaking",
  muted: "Muted",
  error: "Something's wrong",
};

// Voice-activity detection: metering (dBFS) above this counts as speech, the
// recording stops SPEECH_TAIL_MS after speech ends, listening restarts after
// SILENCE_GIVE_UP_MS with no speech at all, and one utterance never runs
// past UTTERANCE_CAP_MS.
const SPEECH_DB = -45;
const SPEECH_TAIL_MS = 1100;
const SILENCE_GIVE_UP_MS = 15000;
const UTTERANCE_CAP_MS = 30000;
const METER_POLL_MS = 100;

const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

const RING: Record<Phase, { color: string; tint: string }> = {
  listening: { color: "#2E9E5B", tint: "rgba(46, 158, 91, 0.14)" },
  transcribing: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  thinking: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  speaking: { color: colors.blueDark, tint: "rgba(20, 115, 200, 0.13)" },
  muted: { color: colors.muted, tint: "rgba(105, 113, 118, 0.1)" },
  error: { color: colors.danger, tint: "rgba(170, 74, 69, 0.12)" },
};

/** The web recorder reports no metering; a parallel mic stream and analyser fill in. */
type WebMeter = { db: () => number | undefined; close: () => void };
async function openWebMeter(): Promise<WebMeter | null> {
  if (Platform.OS !== "web") return null;
  const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  const AudioContextCtor = typeof window !== "undefined" ? window.AudioContext : undefined;
  if (!media?.getUserMedia || !AudioContextCtor) return null;
  try {
    const stream = await media.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const context = new AudioContextCtor();
    void context.resume().catch(() => undefined);
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    return {
      db: () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const value of data) peak = Math.max(peak, Math.abs(value - 128));
        return peak > 0 ? 20 * Math.log10(peak / 128) : -160;
      },
      close: () => {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        void context.close().catch(() => undefined);
      },
    };
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string" && result.includes(",")) {
        resolve(result.slice(result.indexOf(",") + 1));
      } else reject(new Error("the recording could not be read"));
    };
    reader.onerror = () => reject(new Error("the recording could not be read"));
    reader.readAsDataURL(blob);
  });
}

/** Reads a finished recording as base64 so it can be sent for transcription. */
export async function recordingToBase64(uri: string): Promise<string> {
  if (Platform.OS === "web") return await blobToBase64(await (await fetch(uri)).blob());
  return await new FsFile(uri).base64();
}

/** The recorder writes m4a (MPEG-4 audio) natively and webm on the web. */
export const recordingMime = () => (Platform.OS === "web" ? "audio/webm" : "audio/mp4");

/** Map a dBFS metering value to the 0–1 range shown by the level bars. */
function dbToLevel(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

function deviceSpeechAvailable(): boolean {
  if (Platform.OS !== "web") return true;
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function RoundIconButton({
  label,
  icon: Icon,
  onPress,
  danger,
  filled,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  danger?: boolean;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: danger ? "#E5484D" : filled ? colors.text : colors.card,
        shadowColor: "#18384B",
        shadowOpacity: 0.08,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <Icon size={23} strokeWidth={1.8} color={danger || filled ? "#FFF" : colors.text} />
    </Pressable>
  );
}

/** Hands-free voice call: listen → transcribe → agent → speak, then listen again. */
export function VoiceMode({
  onClose,
  onUtterance,
  lastReply,
  replying,
}: {
  onClose: () => void;
  onUtterance: (text: string) => void;
  lastReply?: string | null;
  replying: boolean;
}) {
  const { api } = useWorkspace();
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>("listening");
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [you, setYou] = useState("");
  const [reply, setReply] = useState("");
  const [hint, setHint] = useState("Connecting…");
  const [errorRetry, setErrorRetry] = useState<"setup" | "listen" | null>(null);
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
  const fail = (message: string, retry: "setup" | "listen" | null = "listen") => {
    active.current = false;
    setErrorRetry(retry);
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
  function retry(startedAt: number, why = "I didn't catch that. Talk whenever you're ready.") {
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
      setYou("");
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
          retry(Date.now(), "I didn't hear anything. Talk whenever you're ready.");
        return;
      }
      go("transcribing");
      setHint("");
      const uri = recorder.uri;
      if (!uri) return retry(Date.now());
      let text = "";
      try {
        const audio = await recordingToBase64(uri);
        const result = await api.request<{ text: string }>("/api/voice/transcribe", {
          audio,
          mime: recordingMime(),
        });
        text = result.text;
      } catch {
        return retry(Date.now(), "Sorry, that didn't come through. Try again?");
      }
      if (!active.current || session.aborted) return;
      // Silence often transcribes as a lone "." or " ": that is nothing heard,
      // not an utterance, so go back to listening as with an empty transcript.
      if (!isMeaningfulTranscript(text)) return retry(Date.now());
      emptyStreak.current = 0;
      setYou(text.trim());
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
  function retryFromError() {
    if (errorRetry === "setup") {
      void bootstrap();
      return;
    }
    active.current = true;
    emptyStreak.current = 0;
    setHint("");
    void listen();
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

  const ring = RING[phase];
  const ringScale = 1 + (phase === "listening" || phase === "speaking" ? level * 0.3 : 0);
  const busy = phase === "thinking" || phase === "transcribing";
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingHorizontal: 24,
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: Math.max(insets.bottom, 20),
        }}
      >
        <Text style={[s.small, { alignSelf: "center" }]}>Voice mode</Text>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 24 }}>
          <View
            style={{
              width: 250,
              height: 250,
              borderRadius: 125,
              borderWidth: 2,
              borderColor: ring.color,
              backgroundColor: ring.tint,
              alignItems: "center",
              justifyContent: "center",
              transform: [{ scale: ringScale }],
            }}
          >
            <Mascot size={160} variant="sky" />
          </View>
          <View accessible={false} style={[s.row, { gap: 5, alignItems: "flex-end", height: 23 }]}>
            {[0.6, 1, 0.75].map((factor) => (
              <View
                key={factor}
                style={{
                  width: 4,
                  height: 5 + Math.round(level * 18 * factor),
                  borderRadius: 2,
                  backgroundColor: ring.color,
                }}
              />
            ))}
          </View>
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="text"
            style={{
              fontSize: 13,
              fontWeight: "700",
              letterSpacing: 1.8,
              textTransform: "uppercase",
              color: colors.text,
            }}
          >
            {PHASE_LABEL[phase]}
          </Text>
          <View style={{ minHeight: 96, maxWidth: 460, alignItems: "center", gap: 10 }}>
            {busy && <ActivityIndicator color={colors.blueDark} />}
            {!!you && phase !== "speaking" && (
              <Text numberOfLines={3} style={[s.text, { textAlign: "center" }]}>
                You: “{you}”
              </Text>
            )}
            {!!reply && phase === "speaking" && (
              <Text
                numberOfLines={6}
                style={{ fontSize: 17, lineHeight: 26, color: colors.text, textAlign: "center" }}
              >
                {reply}
              </Text>
            )}
            {!!hint && (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  s.small,
                  { textAlign: "center" },
                  phase === "error" && { color: colors.danger },
                ]}
              >
                {hint}
              </Text>
            )}
            {phase === "error" && errorRetry && <Button onPress={retryFromError}>Try again</Button>}
          </View>
        </View>
        <View style={[s.row, { justifyContent: "center", gap: 16 }]}>
          <RoundIconButton
            label={muted ? "Unmute the microphone" : "Mute the microphone"}
            icon={muted ? MicOff : Mic}
            filled={!muted}
            onPress={toggleMute}
          />
          {phase === "speaking" && (
            <Button
              icon={Hand}
              onPress={interrupt}
              style={{ height: 58, borderRadius: 29, paddingHorizontal: 24 }}
            >
              Interrupt
            </Button>
          )}
          <RoundIconButton label="End voice mode" icon={PhoneOff} onPress={onClose} danger />
        </View>
      </View>
    </Modal>
  );
}

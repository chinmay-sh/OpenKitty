import { type AudioDataEvent, useAudioRecorder } from "@siteed/expo-audio-studio";
import { requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { API_URL, type FuseApi } from "./api";
import type { EngineAvailability } from "./dictation-engine";

/** What the server and this device offer for voice typing; read on each mic press. */
export async function loadEngineAvailability(api: FuseApi): Promise<EngineAvailability> {
  let speech: { stt?: string | null; live?: string | null } = {};
  try {
    speech = (await api.request<{ speech?: typeof speech }>("/api/capabilities")).speech ?? {};
  } catch {
    // Offline or an older server: only the phone's own recognizer can be counted on.
  }
  let phone = false;
  try {
    phone = ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {}
  return {
    // shortcut: the web build has no PCM streaming here; add an AudioWorklet path if web users want it.
    live: speech.live === "gemini" && Platform.OS !== "web",
    stt: !!speech.stt,
    phone,
  };
}

type Phase = "idle" | "connecting" | "listening" | "stopping";

/**
 * Voice typing through Gemini Live, relayed by the OpenKitty server: 16 kHz PCM
 * goes up in 100 ms chunks and words come back while you speak. onPartial always
 * receives the whole session transcript, like the phone recognizer's hook.
 * onUnavailable fires when the session fails before Gemini accepted it, so the
 * caller can fall back to another engine for this press.
 */
export function useGeminiLiveDictation({
  token,
  onPartial,
  onError,
  onUnavailable,
}: {
  token: string;
  onPartial: (transcript: string) => void;
  onError: (message: string) => void;
  onUnavailable: (message: string) => void;
}): { listening: boolean; toggle: () => void; cancel: () => void } {
  const recorder = useAudioRecorder();
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;
  const [listening, setListening] = useState(false);
  const phase = useRef<Phase>("idle");
  const socket = useRef<WebSocket | null>(null);
  const accepted = useRef(false);
  // VERBATIM transcription: each final is one segment to append; interims replace each other.
  const finalText = useRef("");
  const interimText = useRef("");
  const callbacks = useRef({ onPartial, onError, onUnavailable });
  callbacks.current = { onPartial, onError, onUnavailable };

  function publish() {
    callbacks.current.onPartial(
      [finalText.current.trim(), interimText.current.trim()].filter(Boolean).join(" "),
    );
  }

  async function stopMic() {
    try {
      await recorderRef.current.stopRecording();
    } catch {
      /* not recording */
    }
  }

  function reset() {
    phase.current = "idle";
    socket.current = null;
    finalText.current = "";
    interimText.current = "";
    setListening(false);
    void stopMic();
  }

  async function start() {
    phase.current = "connecting";
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      phase.current = "idle";
      callbacks.current.onError(
        "OpenKitty can't use your microphone. Allow microphone access for this app, then try again.",
      );
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
    accepted.current = false;
    const ws = new WebSocket(`${API_URL.replace(/^http/, "ws")}/api/voice/live`);
    socket.current = ws;
    const send = (payload: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };
    ws.onopen = async () => {
      send({ type: "auth", token });
      send({ type: "start" });
      // The server holds audio until Gemini is ready, so the first words are not lost.
      try {
        await recorder.startRecording({
          sampleRate: 16000,
          channels: 1,
          encoding: "pcm_16bit",
          interval: 100,
          output: { primary: { enabled: false } },
          onAudioStream: async (event: AudioDataEvent) => {
            if (typeof event.data === "string") send({ type: "audio", data: event.data });
          },
        });
      } catch (e) {
        ws.close();
        callbacks.current.onError(
          `The microphone could not be started: ${e instanceof Error ? e.message : String(e)}`,
        );
        return;
      }
      if (phase.current === "connecting") {
        phase.current = "listening";
        setListening(true);
      }
    };
    ws.onmessage = (event) => {
      if (socket.current !== ws) return;
      let message: { type?: string; text?: string; message?: string };
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.type === "ready") accepted.current = true;
      else if (message.type === "interim" && message.text) {
        interimText.current = message.text;
        publish();
      } else if (message.type === "final" && message.text) {
        finalText.current = `${finalText.current} ${message.text.trim()}`.trim();
        interimText.current = "";
        publish();
      } else if (message.type === "error") {
        const text = message.message || "Gemini Live stopped";
        if (accepted.current) callbacks.current.onError(text);
        else {
          reset();
          callbacks.current.onUnavailable(text);
        }
      }
    };
    ws.onerror = () => {
      if (socket.current !== ws) return;
      if (!accepted.current) {
        reset();
        callbacks.current.onUnavailable("Could not reach live voice typing on your server");
      }
    };
    ws.onclose = () => {
      if (socket.current === ws) reset();
    };
  }

  function toggle() {
    if (phase.current === "listening") {
      // Gemini sends the last final after audioStreamEnd; the server then closes the socket.
      phase.current = "stopping";
      setListening(false);
      void stopMic();
      socket.current?.send(JSON.stringify({ type: "stop" }));
    } else if (phase.current === "idle") void start();
  }

  /** Stops at once and keeps what was typed — used when the message is sent mid-dictation. */
  function cancel() {
    if (phase.current === "idle") return;
    const ws = socket.current;
    reset();
    ws?.close();
  }

  // Leaving the chat mid-dictation must not leave the microphone or the socket open.
  useEffect(
    () => () => {
      socket.current?.close();
      void stopMic();
    },
    [],
  );

  return { listening, toggle, cancel };
}

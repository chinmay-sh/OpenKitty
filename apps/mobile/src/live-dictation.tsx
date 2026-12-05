import {
  type ExpoSpeechRecognitionErrorCode,
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useEffect, useRef, useState } from "react";

/** The recognition language; OpenKitty's conversations are in English. */
const LANG = "en-US";
/** Errors that only mean "nothing was heard" (or a deliberate cancel) are not worth showing. */
const QUIET_ERRORS: ReadonlySet<ExpoSpeechRecognitionErrorCode> = new Set([
  "aborted",
  "no-speech",
  "speech-timeout",
]);

const PERMISSION_ERROR =
  "OpenKitty can't use speech recognition. Allow microphone (and speech recognition) access for this app, then try again.";

/**
 * Whether an error code means the device itself cannot run speech recognition,
 * so the caller should fall back to the server engine for this press.
 */
export function isDeviceRecognitionUnavailable(code: ExpoSpeechRecognitionErrorCode): boolean {
  return code === "service-not-allowed" || code === "language-not-supported";
}

/**
 * Gboard-style voice typing with the device's own speech recognizer (Android
 * SpeechRecognizer, iOS SFSpeechRecognizer, Web Speech API): one toggle starts
 * listening and hands every partial result to onPartial as it arrives; the next
 * toggle stops and keeps the text. onPartial always receives the whole session
 * transcript — finalized segments joined with the latest interim one — so the
 * caller can keep the text typed before the press in front of it.
 */
export function useLiveDictation({
  onPartial,
  onError,
  onRecording,
}: {
  onPartial: (transcript: string) => void;
  onError: (message: string, code: ExpoSpeechRecognitionErrorCode) => void;
  /** With `toggle({ keepAudio: true })`: the session's WAV file, once it ended normally. */
  onRecording?: (uri: string) => void;
}): {
  listening: boolean;
  toggle: (options?: { keepAudio?: boolean }) => void;
  cancel: () => void;
  available: boolean;
} {
  const [listening, setListening] = useState(false);
  // Whether the device exposes a speech recognizer; false means the caller should use the server.
  const [available] = useState(() => ExpoSpeechRecognitionModule.isRecognitionAvailable());
  // Continuous sessions run as segments: a final result closes one segment and
  // later partials start the next, so finals accumulate while the interim is replaced.
  const finalText = useRef("");
  const interimText = useRef("");
  // idle → listening → idle; a start or stop already in flight is ignored.
  const phase = useRef<"idle" | "starting" | "listening" | "stopping">("idle");
  const onPartialRef = useRef(onPartial);
  const onErrorRef = useRef(onError);
  const onRecordingRef = useRef(onRecording);
  onPartialRef.current = onPartial;
  onErrorRef.current = onError;
  onRecordingRef.current = onRecording;
  // The persisted audio of the current session, handed over when it ends (not when canceled).
  const audioUri = useRef<string | null>(null);

  function publish() {
    const transcript = [finalText.current.trim(), interimText.current.trim()]
      .filter(Boolean)
      .join(" ");
    onPartialRef.current(transcript);
  }

  useSpeechRecognitionEvent("result", (event) => {
    // A canceled press drops late results instead of typing them into the next message.
    if (phase.current === "idle") return;
    const transcript = (event.results[0]?.transcript ?? "").trim();
    if (!transcript) return;
    if (event.isFinal) {
      finalText.current = finalText.current ? `${finalText.current} ${transcript}` : transcript;
      interimText.current = "";
    } else interimText.current = transcript;
    publish();
  });

  // A final result with nothing significant withdraws the interim guess it replaced.
  useSpeechRecognitionEvent("nomatch", () => {
    if (phase.current === "idle" || !interimText.current) return;
    interimText.current = "";
    publish();
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (QUIET_ERRORS.has(event.error)) return;
    onErrorRef.current(describeError(event.error, event.message), event.error);
  });

  useSpeechRecognitionEvent("audioend", (event) => {
    if (phase.current !== "idle") audioUri.current = event.uri;
  });

  // The last event of every session, including after errors, stop() and abort().
  useSpeechRecognitionEvent("end", () => {
    const uri = phase.current === "idle" ? null : audioUri.current;
    audioUri.current = null;
    if (uri) onRecordingRef.current?.(uri);
    phase.current = "idle";
    finalText.current = "";
    interimText.current = "";
    setListening(false);
  });

  async function start(keepAudio: boolean) {
    phase.current = "starting";
    audioUri.current = null;
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        phase.current = "idle";
        onErrorRef.current(PERMISSION_ERROR, "not-allowed");
        return;
      }
      ExpoSpeechRecognitionModule.start({
        lang: LANG,
        interimResults: true,
        continuous: true,
        ...(keepAudio ? { recordingOptions: { persist: true } } : {}),
      });
      phase.current = "listening";
      setListening(true);
    } catch (e) {
      phase.current = "idle";
      onErrorRef.current(
        `Live voice typing could not start: ${e instanceof Error ? e.message : String(e)}`,
        "client",
      );
    }
  }

  function toggle(options?: { keepAudio?: boolean }) {
    if (phase.current === "listening") {
      // stop() asks the recognizer for a final result, which still arrives before "end".
      phase.current = "stopping";
      setListening(false);
      ExpoSpeechRecognitionModule.stop();
    } else if (phase.current === "idle") void start(!!options?.keepAudio);
    // Otherwise a start or stop is already in flight; nothing to toggle.
  }

  /** Stops immediately and keeps whatever was typed — used when the message is sent mid-dictation. */
  function cancel() {
    if (phase.current === "idle" || phase.current === "starting") return;
    phase.current = "idle";
    finalText.current = "";
    interimText.current = "";
    setListening(false);
    ExpoSpeechRecognitionModule.abort();
  }

  // Leaving the chat (or the app) mid-dictation must not leave the recognizer listening.
  useEffect(
    () => () => {
      if (phase.current !== "idle") ExpoSpeechRecognitionModule.abort();
    },
    [],
  );

  return { listening, toggle, cancel, available };
}

function describeError(code: ExpoSpeechRecognitionErrorCode, message: string): string {
  if (code === "not-allowed") return PERMISSION_ERROR;
  return `Live voice typing stopped: ${message}`;
}

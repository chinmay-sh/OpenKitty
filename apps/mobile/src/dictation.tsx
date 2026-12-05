import {
  type RecordingOptions,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { recordingMime, recordingToBase64 } from "./lib/recording";
import { isMeaningfulTranscript } from "./speech-text";
import { useWorkspace } from "./workspace";

const RECORDING_OPTIONS: RecordingOptions = RecordingPresets.HIGH_QUALITY;
/** One dictation never runs past this; the recording then stops and transcribes by itself. */
const MAX_DICTATION_MS = 60000;
type Timer = ReturnType<typeof setTimeout>;

/**
 * Turn a dictation failure into a message worth reading above the composer. The
 * server answers an unconfigured speech-to-text with a 503, whose text is kept.
 */
function describeDictationError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return /not configured/i.test(message)
    ? "Server speech-to-text is not configured. Set STT_PROVIDER on your OpenKitty server to dictate messages."
    : `Your dictation could not be transcribed: ${message}`;
}

/**
 * Press-to-type voice input for the composer: one toggle starts a recording, the
 * next toggle (or the 60-second cap) stops it, sends it to the server for
 * transcription and hands the text to onText — unless nothing was heard.
 */
export function useDictation({
  onText,
  onError,
}: {
  onText: (text: string) => void;
  onError: (message: string) => void;
}): { recording: boolean; transcribing: boolean; toggle: () => void } {
  const { api } = useWorkspace();
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  // idle → recording → transcribing → idle; a start or stop already in flight is ignored.
  const phase = useRef<"idle" | "starting" | "recording" | "stopping">("idle");
  const autoStop = useRef<Timer | null>(null);
  const onTextRef = useRef(onText);
  const onErrorRef = useRef(onError);
  onTextRef.current = onText;
  onErrorRef.current = onError;

  function clearAutoStop() {
    if (autoStop.current !== null) {
      clearTimeout(autoStop.current);
      autoStop.current = null;
    }
  }

  /** Stop the recorder and transcribe what was said; runs on the second toggle and on the cap. */
  async function stopAndTranscribe() {
    if (phase.current !== "recording") return;
    phase.current = "stopping";
    clearAutoStop();
    setRecording(false);
    try {
      if (recorder.isRecording) await recorder.stop();
    } catch {
      /* the recorder is already stopped */
    }
    const uri = recorder.uri;
    if (!uri) {
      // Stopped before anything was captured; there is nothing to transcribe.
      phase.current = "idle";
      return;
    }
    setTranscribing(true);
    try {
      const audio = await recordingToBase64(uri);
      const result = await api.request<{ text: string }>("/api/voice/transcribe", {
        audio,
        mime: recordingMime(),
      });
      // Silence often transcribes as a lone "."; that is nothing to type.
      if (isMeaningfulTranscript(result.text)) onTextRef.current(result.text.trim());
    } catch (e) {
      onErrorRef.current(describeDictationError(e));
    } finally {
      setTranscribing(false);
      phase.current = "idle";
    }
  }

  async function start() {
    phase.current = "starting";
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      phase.current = "idle";
      onErrorRef.current(
        "OpenKitty can't use your microphone. Allow microphone access for this app, then try again.",
      );
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(
      () => undefined,
    );
    try {
      await recorder.prepareToRecordAsync(RECORDING_OPTIONS);
    } catch (e) {
      phase.current = "idle";
      onErrorRef.current(
        `The microphone could not be started: ${e instanceof Error ? e.message : String(e)}`,
      );
      return;
    }
    recorder.record();
    phase.current = "recording";
    setRecording(true);
    autoStop.current = setTimeout(() => void stopAndTranscribe(), MAX_DICTATION_MS);
  }

  function toggle() {
    if (phase.current === "recording") void stopAndTranscribe();
    else if (phase.current === "idle") void start();
    // Otherwise a start, stop or transcription is already in flight; nothing to toggle.
  }

  // Leaving the chat (or the app) mid-dictation must not leave the microphone running.
  useEffect(
    () => () => {
      clearAutoStop();
      try {
        if (recorder.isRecording) void recorder.stop();
      } catch {
        /* already stopped */
      }
    },
    [recorder],
  );

  return { recording, transcribing, toggle };
}

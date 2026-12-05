import { Platform } from "react-native";

// Voice-activity detection: metering (dBFS) above this counts as speech, the
// recording stops SPEECH_TAIL_MS after speech ends, listening restarts after
// SILENCE_GIVE_UP_MS with no speech at all, and one utterance never runs
// past UTTERANCE_CAP_MS.
export const SPEECH_DB = -45;
export const SPEECH_TAIL_MS = 1100;
export const SILENCE_GIVE_UP_MS = 15000;
export const UTTERANCE_CAP_MS = 30000;
export const METER_POLL_MS = 100;

/** The web recorder reports no metering; a parallel mic stream and analyser fill in. */
export type WebMeter = { db: () => number | undefined; close: () => void };
export async function openWebMeter(): Promise<WebMeter | null> {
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

/** Map a dBFS metering value to the 0–1 range shown by the level bars. */
export function dbToLevel(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

/**
 * Which engine types what you say. "auto" picks the best one available:
 * Gemini Live when the server has a Gemini Live key, else the phone's recognizer
 * with a server transcription pass on top, else the phone alone, else the server alone.
 */
export type DictationEngine = "auto" | "gemini-live" | "phone-gemini" | "phone" | "server";
export type ResolvedEngine = Exclude<DictationEngine, "auto">;

export interface EngineAvailability {
  /** The server relays Gemini Live (GEMINI_LIVE_API_KEY is set). */
  live: boolean;
  /** The server has speech-to-text (STT_PROVIDER is set). */
  stt: boolean;
  /** This device has its own speech recognizer. */
  phone: boolean;
}

const ORDER: ResolvedEngine[] = ["gemini-live", "phone-gemini", "phone", "server"];

export const ENGINE_LABELS: Record<DictationEngine, string> = {
  auto: "Automatic",
  "gemini-live": "Gemini Live",
  "phone-gemini": "Phone + server pass",
  phone: "Phone only",
  server: "Server only",
};

export function parseEngine(value: string | null | undefined): DictationEngine {
  if (value === "server" || value === "phone" || value === "phone-gemini") return value;
  if (value === "gemini-live") return value;
  return "auto"; // includes the old "live" switch value
}

export function engineAvailable(engine: ResolvedEngine, a: EngineAvailability): boolean {
  if (engine === "gemini-live") return a.live;
  if (engine === "phone-gemini") return a.phone && a.stt;
  if (engine === "phone") return a.phone;
  return a.stt;
}

/**
 * The engine to use for this press. A chosen engine that is not available falls
 * back down the automatic order, and `fellBack` says so the app can tell the user.
 */
export function resolveEngine(
  choice: DictationEngine,
  a: EngineAvailability,
): { engine: ResolvedEngine | null; fellBack: boolean } {
  if (choice !== "auto" && engineAvailable(choice, a)) return { engine: choice, fellBack: false };
  const engine = ORDER.find((e) => engineAvailable(e, a)) ?? null;
  return { engine, fellBack: choice !== "auto" };
}

import { speak as deepgramSpeak, transcribe as deepgramTranscribe } from "./deepgram.ts";
import { speak as geminiSpeak, transcribe as geminiTranscribe } from "./gemini.ts";
import { speak as openAiSpeak, transcribe as openAiTranscribe } from "./openai-compatible.ts";

export type SpeechProvider = "openai-compatible" | "gemini" | "deepgram" | "device" | "off";

export interface SpeechConfig {
  provider: SpeechProvider;
  baseUrl: string;
  apiKey?: string;
  model: string;
  voice: string;
}

export class SpeechError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SpeechError";
  }
}

type RemoteProvider = Exclude<SpeechProvider, "device" | "off">;
type Profile = {
  baseUrl: string;
  baseUrlEnv?: string;
  apiKeyEnv: string[];
  sttModel: string;
  ttsModel: string;
  voice: string;
};

const profiles: Record<RemoteProvider, Profile> = {
  "openai-compatible": {
    baseUrl: "https://api.openai.com/v1",
    baseUrlEnv: "OPENAI_BASE_URL",
    apiKeyEnv: ["OPENAI_API_KEY"],
    sttModel: "gpt-4o-mini-transcribe",
    ttsModel: "gpt-4o-mini-tts",
    voice: "alloy",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    apiKeyEnv: ["GOOGLE_API_KEY", "GEMINI_API_KEY"],
    sttModel: "gemini-2.5-flash",
    ttsModel: "gemini-2.5-flash-preview-tts",
    voice: "Kore",
  },
  deepgram: {
    baseUrl: "https://api.deepgram.com/v1",
    apiKeyEnv: ["DEEPGRAM_API_KEY"],
    sttModel: "nova-3",
    ttsModel: "aura-2-thalia-en",
    voice: "",
  },
};

const providerNames = ["openai-compatible", "gemini", "deepgram", "device", "off"] as const;
const requestTimeoutMs = 60_000;
const maxAudioBytes = 25 * 1024 * 1024;
const maxTextLength = 4000;

export function speechConfigFromEnv(env: Record<string, string | undefined> = process.env): {
  stt: SpeechConfig;
  tts: SpeechConfig;
} {
  const openAiKey = env.OPENAI_API_KEY;
  return {
    stt: configFromEnv(env, "stt", openAiKey ? "openai-compatible" : "off"),
    tts: configFromEnv(env, "tts", openAiKey ? "openai-compatible" : "device"),
  };
}

export async function transcribe(
  cfg: SpeechConfig,
  audio: Uint8Array,
  mime: string,
  signal?: AbortSignal,
): Promise<string> {
  if (audio.byteLength === 0) throw new SpeechError("Speech audio is empty", 400);
  if (audio.byteLength > maxAudioBytes)
    throw new SpeechError("Speech audio exceeds the 25 MB limit", 413);
  switch (cfg.provider) {
    case "openai-compatible":
      return openAiTranscribe(cfg, audio, mime, signal);
    case "gemini":
      return geminiTranscribe(cfg, audio, mime, signal);
    case "deepgram":
      return deepgramTranscribe(cfg, audio, mime, signal);
    default:
      // "device" and "off" never reach a remote speech-to-text provider.
      throw new SpeechError("Speech-to-text is not configured", 503);
  }
}

export async function speak(
  cfg: SpeechConfig,
  text: string,
  voice?: string,
  signal?: AbortSignal,
): Promise<{ audio: Uint8Array; mime: string }> {
  if (!text) throw new SpeechError("Speech text is empty", 400);
  if (text.length > maxTextLength)
    throw new SpeechError("Speech text exceeds the 4000 character limit", 413);
  const effectiveVoice = voice || cfg.voice;
  switch (cfg.provider) {
    case "openai-compatible":
      return openAiSpeak(cfg, text, effectiveVoice, signal);
    case "gemini":
      return geminiSpeak(cfg, text, effectiveVoice, signal);
    case "deepgram":
      return deepgramSpeak(cfg, text, signal);
    case "device":
      throw new SpeechError("Text-to-speech runs on the device", 501);
    default:
      throw new SpeechError("Text-to-speech is not configured", 503);
  }
}

export function speechCapabilities(c: { stt: SpeechConfig; tts: SpeechConfig }): {
  stt: SpeechProvider | null;
  tts: SpeechProvider | null;
} {
  return {
    stt: c.stt.provider === "off" || c.stt.provider === "device" ? null : c.stt.provider,
    tts: c.tts.provider === "off" ? null : c.tts.provider,
  };
}

// Shared transport for the provider modules: one deadline and one error mapping.
export async function providerRequest(
  cfg: SpeechConfig,
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(requestTimeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) return response;
    // Provider error bodies can echo request headers; redact before capping the detail.
    const detail = redact(await response.text(), cfg.apiKey)
      .slice(0, 200)
      .trim();
    const summary = `${cfg.provider} speech request failed (${response.status})`;
    throw new SpeechError(detail ? `${summary}: ${detail}` : summary, 502);
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    if (timeout.aborted) throw new SpeechError(`${cfg.provider} speech request timed out`, 504);
    throw error;
  }
}

function configFromEnv(
  env: Record<string, string | undefined>,
  direction: "stt" | "tts",
  fallback: SpeechProvider,
): SpeechConfig {
  const prefix = direction === "stt" ? "STT" : "TTS";
  const provider = speechProvider(env[`${prefix}_PROVIDER`] || undefined, fallback);
  const profile = provider === "device" || provider === "off" ? undefined : profiles[provider];
  // STT_/TTS_ settings win; provider-shared vars such as OPENAI_BASE_URL are the fallback.
  const sharedBaseUrl = profile?.baseUrlEnv ? env[profile.baseUrlEnv] : undefined;
  const ownBaseUrl = env[`${prefix}_BASE_URL`];
  // A shared provider key only goes to that provider's own URL, never to an overridden host.
  const apiKey =
    env[`${prefix}_API_KEY`] ||
    (profile && !ownBaseUrl ? firstKey(env, profile.apiKeyEnv) : undefined);
  const model =
    env[`${prefix}_MODEL`] || (direction === "stt" ? profile?.sttModel : profile?.ttsModel);
  const voice = (direction === "tts" && env.TTS_VOICE) || profile?.voice;
  return {
    provider,
    baseUrl: (ownBaseUrl || sharedBaseUrl || profile?.baseUrl || "").replace(/\/+$/, ""),
    apiKey,
    model: model || "",
    voice: voice || "",
  };
}

function speechProvider(value: string | undefined, fallback: SpeechProvider): SpeechProvider {
  if (!value) return fallback;
  // Fail fast on a typo instead of silently losing speech support.
  if (!providerNames.includes(value as SpeechProvider)) {
    throw new SpeechError(
      `Unknown speech provider "${value}"; expected one of ${providerNames.join(", ")}`,
      400,
    );
  }
  return value as SpeechProvider;
}

function firstKey(env: Record<string, string | undefined>, names: string[]): string | undefined {
  for (const name of names) {
    const value = env[name];
    if (value) return value;
  }
  return undefined;
}

function redact(text: string, secret?: string): string {
  return secret ? text.replaceAll(secret, "[redacted]") : text;
}

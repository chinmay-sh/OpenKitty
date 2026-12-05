import { providerRequest, type SpeechConfig, SpeechError } from "./index.ts";

export async function transcribe(
  cfg: SpeechConfig,
  audio: Uint8Array,
  mime: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!cfg.apiKey) {
    throw new SpeechError("Set STT_API_KEY or DEEPGRAM_API_KEY for Deepgram speech-to-text", 503);
  }
  const response = await providerRequest(
    cfg,
    `${cfg.baseUrl}/listen?model=${encodeURIComponent(cfg.model)}&smart_format=true`,
    {
      method: "POST",
      headers: { Authorization: `Token ${cfg.apiKey}`, "Content-Type": mime },
      // DOM types demand an ArrayBuffer-backed view; fetch handles any Uint8Array.
      body: audio as Uint8Array<ArrayBuffer>,
    },
    signal,
  );
  const body = (await response.json()) as {
    results?: { channels?: { alternatives?: { transcript?: string }[] }[] };
  };
  return body.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "";
}

export async function speak(
  cfg: SpeechConfig,
  text: string,
  signal?: AbortSignal,
): Promise<{ audio: Uint8Array; mime: string }> {
  if (!cfg.apiKey) {
    throw new SpeechError("Set TTS_API_KEY or DEEPGRAM_API_KEY for Deepgram text-to-speech", 503);
  }
  // The TTS model name selects the voice, so no voice parameter is sent.
  const response = await providerRequest(
    cfg,
    `${cfg.baseUrl}/speak?model=${encodeURIComponent(cfg.model)}`,
    {
      method: "POST",
      headers: { Authorization: `Token ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    },
    signal,
  );
  return { audio: new Uint8Array(await response.arrayBuffer()), mime: "audio/mpeg" };
}

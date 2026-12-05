import { providerRequest, type SpeechConfig, SpeechError } from "./index.ts";

const fileExtensions: Record<string, string> = {
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
};

function authorization(cfg: SpeechConfig): Record<string, string> {
  // Self-hosted OpenAI-compatible servers may accept requests without a key.
  return cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {};
}

export async function transcribe(
  cfg: SpeechConfig,
  audio: Uint8Array,
  mime: string,
  signal?: AbortSignal,
): Promise<string> {
  const type = mime.split(";")[0].trim();
  // An extension-bearing filename lets the API identify containerless audio.
  const extension = fileExtensions[type] ?? type.split("/")[1] ?? "bin";
  const file = audio as Uint8Array<ArrayBuffer>;
  const form = new FormData();
  form.set("model", cfg.model);
  form.set("file", new Blob([file], { type }), `speech.${extension}`);
  const response = await providerRequest(
    cfg,
    `${cfg.baseUrl}/audio/transcriptions`,
    {
      method: "POST",
      headers: authorization(cfg),
      body: form,
    },
    signal,
  );
  const body = (await response.json()) as { text?: string };
  return (body.text ?? "").trim();
}

export async function speak(
  cfg: SpeechConfig,
  text: string,
  voice: string,
  signal?: AbortSignal,
): Promise<{ audio: Uint8Array; mime: string }> {
  const request = (format: "mp3" | "wav") =>
    providerRequest(
      cfg,
      `${cfg.baseUrl}/audio/speech`,
      {
        method: "POST",
        headers: { ...authorization(cfg), "Content-Type": "application/json" },
        body: JSON.stringify({ model: cfg.model, voice, input: text, response_format: format }),
      },
      signal,
    );
  try {
    const response = await request("mp3");
    return { audio: new Uint8Array(await response.arrayBuffer()), mime: "audio/mpeg" };
  } catch (error) {
    // Some models (e.g. Gemini TTS on OpenRouter) only return WAV/PCM; ask again in WAV.
    if (
      !(
        error instanceof SpeechError &&
        /response_format/i.test(error.message) &&
        /wav/i.test(error.message)
      )
    )
      throw error;
    const response = await request("wav");
    return { audio: new Uint8Array(await response.arrayBuffer()), mime: "audio/wav" };
  }
}

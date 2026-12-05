import { providerRequest, type SpeechConfig, SpeechError } from "./index.ts";

const transcribePrompt = "Transcribe this audio verbatim. Reply with only the transcript.";
// Gemini TTS returns raw 16-bit little-endian mono PCM at 24 kHz, so it gets a WAV header.
const sampleRate = 24000;
const channels = 1;
const bitsPerSample = 16;

export async function transcribe(
  cfg: SpeechConfig,
  audio: Uint8Array,
  mime: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!cfg.apiKey) {
    throw new SpeechError(
      "Set STT_API_KEY, GOOGLE_API_KEY, or GEMINI_API_KEY for Gemini speech-to-text",
      503,
    );
  }
  const response = await providerRequest(
    cfg,
    `${cfg.baseUrl}/models/${cfg.model}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: transcribePrompt },
              { inline_data: { mime_type: mime, data: Buffer.from(audio).toString("base64") } },
            ],
          },
        ],
      }),
    },
    signal,
  );
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return (body.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

export async function speak(
  cfg: SpeechConfig,
  text: string,
  voice: string,
  signal?: AbortSignal,
): Promise<{ audio: Uint8Array; mime: string }> {
  if (!cfg.apiKey) {
    throw new SpeechError(
      "Set TTS_API_KEY, GOOGLE_API_KEY, or GEMINI_API_KEY for Gemini text-to-speech",
      503,
    );
  }
  const response = await providerRequest(
    cfg,
    `${cfg.baseUrl}/models/${cfg.model}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    },
    signal,
  );
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[];
  };
  const data = body.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData
    ?.data;
  if (!data) throw new SpeechError("Gemini text-to-speech returned no audio", 502);
  return { audio: wav(Buffer.from(data, "base64")), mime: "audio/wav" };
}

function wav(pcm: Uint8Array): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE((sampleRate * channels * bitsPerSample) / 8, 28);
  header.writeUInt16LE((channels * bitsPerSample) / 8, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([header, pcm]);
}

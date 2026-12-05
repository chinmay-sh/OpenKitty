import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import {
  type SpeechConfig,
  SpeechError,
  speak,
  speechCapabilities,
  speechConfigFromEnv,
  transcribe,
} from "../apps/server/src/speech/index.ts";

const audio = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

const openAiStt: SpeechConfig = {
  provider: "openai-compatible",
  baseUrl: "https://api.openai.example/v1",
  apiKey: "test-openai-key",
  model: "gpt-4o-mini-transcribe",
  voice: "alloy",
};
const openAiTts: SpeechConfig = { ...openAiStt, model: "gpt-4o-mini-tts" };
const geminiStt: SpeechConfig = {
  provider: "gemini",
  baseUrl: "https://generativelanguage.example/v1beta",
  apiKey: "test-gemini-key",
  model: "gemini-2.5-flash",
  voice: "Kore",
};
const geminiTts: SpeechConfig = { ...geminiStt, model: "gemini-2.5-flash-preview-tts" };
const deepgramStt: SpeechConfig = {
  provider: "deepgram",
  baseUrl: "https://api.deepgram.example/v1",
  apiKey: "test-deepgram-key",
  model: "nova-3",
  voice: "",
};
const deepgramTts: SpeechConfig = { ...deepgramStt, model: "aura-2-thalia-en" };

// node:test restores the mocked fetch automatically when each test ends.
function mockFetch(
  t: TestContext,
  respond: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: { url: string; init?: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return respond(String(input), init);
  });
  return calls;
}

function speechErrorWith(status: number) {
  return (error: unknown) => {
    assert.ok(error instanceof SpeechError, `expected a SpeechError, got ${String(error)}`);
    assert.equal(error.status, status);
    return true;
  };
}

test("speechConfigFromEnv defaults to OpenAI when OPENAI_API_KEY is set", () => {
  const { stt, tts } = speechConfigFromEnv({ OPENAI_API_KEY: "secret-key" });
  assert.equal(stt.provider, "openai-compatible");
  assert.equal(stt.baseUrl, "https://api.openai.com/v1");
  assert.equal(stt.apiKey, "secret-key");
  assert.equal(stt.model, "gpt-4o-mini-transcribe");
  assert.equal(tts.provider, "openai-compatible");
  assert.equal(tts.model, "gpt-4o-mini-tts");
  assert.equal(tts.voice, "alloy");
});

test("speechConfigFromEnv disables STT and keeps device TTS without any keys", () => {
  const { stt, tts } = speechConfigFromEnv({});
  assert.equal(stt.provider, "off");
  assert.equal(tts.provider, "device");
  assert.deepEqual(speechCapabilities({ stt, tts }), { stt: null, tts: "device" });
});

test("OPENAI_BASE_URL is shared while STT_BASE_URL wins and trailing slashes are stripped", () => {
  const { stt, tts } = speechConfigFromEnv({
    OPENAI_API_KEY: "key",
    OPENAI_BASE_URL: "https://proxy.example/v1",
    STT_BASE_URL: "https://stt.example/v1/",
  });
  assert.equal(stt.baseUrl, "https://stt.example/v1");
  assert.equal(tts.baseUrl, "https://proxy.example/v1");
});

test("Groq overrides flow through the openai-compatible provider", () => {
  const { stt } = speechConfigFromEnv({
    STT_PROVIDER: "openai-compatible",
    STT_BASE_URL: "https://api.groq.com/openai/v1",
    STT_API_KEY: "gq-key",
    STT_MODEL: "whisper-large-v3-turbo",
  });
  assert.equal(stt.provider, "openai-compatible");
  assert.equal(stt.baseUrl, "https://api.groq.com/openai/v1");
  assert.equal(stt.apiKey, "gq-key");
  assert.equal(stt.model, "whisper-large-v3-turbo");
});

test("gemini config falls back from GOOGLE_API_KEY to GEMINI_API_KEY", () => {
  const google = speechConfigFromEnv({
    STT_PROVIDER: "gemini",
    GOOGLE_API_KEY: "google-key",
    GEMINI_API_KEY: "gemini-key",
  });
  assert.equal(google.stt.apiKey, "google-key");
  assert.equal(google.stt.baseUrl, "https://generativelanguage.googleapis.com/v1beta");
  assert.equal(google.stt.model, "gemini-2.5-flash");
  const gemini = speechConfigFromEnv({ STT_PROVIDER: "gemini", GEMINI_API_KEY: "gemini-key" });
  assert.equal(gemini.stt.apiKey, "gemini-key");
  assert.equal(speechConfigFromEnv({ STT_PROVIDER: "gemini" }).stt.apiKey, undefined);
});

test("deepgram config defaults its TTS model and reads DEEPGRAM_API_KEY", () => {
  const { tts } = speechConfigFromEnv({ TTS_PROVIDER: "deepgram", DEEPGRAM_API_KEY: "dg-key" });
  assert.equal(tts.provider, "deepgram");
  assert.equal(tts.baseUrl, "https://api.deepgram.com/v1");
  assert.equal(tts.apiKey, "dg-key");
  assert.equal(tts.model, "aura-2-thalia-en");
});

test("an unknown provider name fails fast instead of silently disabling speech", () => {
  assert.throws(() => speechConfigFromEnv({ STT_PROVIDER: "azure" }), /Unknown speech provider/);
});

test("openai-compatible transcribe posts multipart with a typed, named file", async (t) => {
  const calls = mockFetch(t, () => Response.json({ text: "hello world" }));
  const transcript = await transcribe(openAiStt, audio, "audio/webm");
  assert.equal(transcript, "hello world");
  const { url, init } = calls[0];
  assert.equal(url, "https://api.openai.example/v1/audio/transcriptions");
  assert.equal(init?.method, "POST");
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-openai-key");
  const form = init?.body as FormData;
  assert.ok(form instanceof FormData);
  assert.equal(form.get("model"), "gpt-4o-mini-transcribe");
  const file = form.get("file");
  assert.ok(file instanceof File);
  assert.equal(file.name, "speech.webm");
  assert.equal(file.type, "audio/webm");
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), audio);
});

test("openai-compatible transcribe maps mime types to file extensions", async (t) => {
  const calls = mockFetch(t, () => Response.json({ text: "" }));
  for (const [mime, extension] of [
    ["audio/mp4", "m4a"],
    ["audio/m4a", "m4a"],
    ["audio/webm", "webm"],
    ["audio/wav", "wav"],
    ["audio/mpeg", "mp3"],
    ["audio/ogg", "ogg"],
  ] as const) {
    await transcribe(openAiStt, audio, mime);
    const form = calls[calls.length - 1].init?.body as FormData;
    assert.equal((form.get("file") as File).name, `speech.${extension}`);
  }
});

test("openai-compatible omits Authorization when no key is configured", async (t) => {
  const calls = mockFetch(t, () => Response.json({ text: "hi" }));
  await transcribe({ ...openAiStt, apiKey: undefined }, audio, "audio/mp3");
  assert.equal(new Headers(calls[0].init?.headers).get("authorization"), null);
});

test("openai-compatible speak posts JSON and returns mp3 bytes", async (t) => {
  const mp3 = new Uint8Array([9, 9, 9, 9]);
  const calls = mockFetch(t, () => new Response(mp3));
  const result = await speak(openAiTts, "Hello there", undefined);
  assert.deepEqual(result.audio, mp3);
  assert.equal(result.mime, "audio/mpeg");
  const { url, init } = calls[0];
  assert.equal(url, "https://api.openai.example/v1/audio/speech");
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-openai-key");
  assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(init?.body)), {
    model: "gpt-4o-mini-tts",
    voice: "alloy",
    input: "Hello there",
    response_format: "mp3",
  });
  await speak(openAiTts, "hi", "fable");
  assert.equal(JSON.parse(String(calls[1].init?.body)).voice, "fable");
});

test("gemini transcribe sends inline base64 audio and joins part text", async (t) => {
  const calls = mockFetch(t, () =>
    Response.json({
      candidates: [{ content: { parts: [{ text: " Hello " }, { text: "world" }] } }],
    }),
  );
  const transcript = await transcribe(geminiStt, audio, "audio/webm");
  assert.equal(transcript, "Hello world");
  const { url, init } = calls[0];
  assert.equal(
    url,
    "https://generativelanguage.example/v1beta/models/gemini-2.5-flash:generateContent",
  );
  assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-gemini-key");
  assert.deepEqual(JSON.parse(String(init?.body)), {
    contents: [
      {
        role: "user",
        parts: [
          { text: "Transcribe this audio verbatim. Reply with only the transcript." },
          { inline_data: { mime_type: "audio/webm", data: Buffer.from(audio).toString("base64") } },
        ],
      },
    ],
  });
});

test("gemini speak returns PCM wrapped in a 24 kHz mono WAV header", async (t) => {
  const pcm = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  const calls = mockFetch(t, () =>
    Response.json({
      candidates: [
        { content: { parts: [{ inlineData: { data: Buffer.from(pcm).toString("base64") } }] } },
      ],
    }),
  );
  const result = await speak(geminiTts, "Hello", undefined);
  const wav = Buffer.from(result.audio);
  assert.equal(result.mime, "audio/wav");
  assert.equal(wav.length, 44 + pcm.length);
  assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(wav.readUInt32LE(4), 36 + pcm.length);
  assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE");
  assert.equal(wav.subarray(12, 16).toString("ascii"), "fmt ");
  assert.equal(wav.readUInt32LE(16), 16);
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(28), 48000);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.subarray(36, 40).toString("ascii"), "data");
  assert.equal(wav.readUInt32LE(40), pcm.length);
  assert.deepEqual(new Uint8Array(wav.subarray(44)), pcm);
  const body = JSON.parse(String(calls[0].init?.body));
  assert.equal(body.contents[0].parts[0].text, "Hello");
  assert.equal(body.generationConfig.responseModalities[0], "AUDIO");
  assert.equal(
    body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
    "Kore",
  );
  await speak(geminiTts, "hi", "Puck");
  const override = JSON.parse(String(calls[1].init?.body));
  assert.equal(
    override.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
    "Puck",
  );
});

test("deepgram transcribe posts raw audio with the mime as content type", async (t) => {
  const calls = mockFetch(t, () =>
    Response.json({
      results: { channels: [{ alternatives: [{ transcript: "deepgram heard this" }] }] },
    }),
  );
  const transcript = await transcribe(deepgramStt, audio, "audio/webm");
  assert.equal(transcript, "deepgram heard this");
  const { url, init } = calls[0];
  assert.equal(url, "https://api.deepgram.example/v1/listen?model=nova-3&smart_format=true");
  assert.equal(init?.method, "POST");
  assert.equal(new Headers(init?.headers).get("authorization"), "Token test-deepgram-key");
  assert.equal(new Headers(init?.headers).get("content-type"), "audio/webm");
  assert.deepEqual(init?.body, audio);
});

test("deepgram speak posts JSON text and returns mpeg bytes", async (t) => {
  const bytes = new Uint8Array([7, 7]);
  const calls = mockFetch(t, () => new Response(bytes));
  const result = await speak(deepgramTts, "Hello", undefined);
  assert.deepEqual(result.audio, bytes);
  assert.equal(result.mime, "audio/mpeg");
  const { url, init } = calls[0];
  assert.equal(url, "https://api.deepgram.example/v1/speak?model=aura-2-thalia-en");
  assert.equal(new Headers(init?.headers).get("authorization"), "Token test-deepgram-key");
  assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(String(init?.body)), { text: "Hello" });
});

test("non-2xx provider responses become 502 errors without the api key", async (t) => {
  const calls = mockFetch(t, () =>
    Response.json({ error: "Invalid key test-openai-key used" }, { status: 401 }),
  );
  await assert.rejects(transcribe(openAiStt, audio, "audio/webm"), (error: unknown) => {
    assert.ok(error instanceof SpeechError);
    assert.equal(error.status, 502);
    assert.match(error.message, /openai-compatible speech request failed \(401\)/);
    assert.ok(
      !error.message.includes("test-openai-key"),
      "the api key must never reach the message",
    );
    return true;
  });
  assert.equal(calls.length, 1);
});

test("provider error details are capped at 200 characters", async (t) => {
  mockFetch(t, () => new Response("x".repeat(300), { status: 500 }));
  await assert.rejects(speak(openAiTts, "Hello", undefined), (error: unknown) => {
    assert.ok(error instanceof SpeechError);
    assert.ok(error.message.includes("x".repeat(200)));
    assert.ok(!error.message.includes("x".repeat(201)));
    return true;
  });
});

test("empty or oversized inputs are rejected before any request", async (t) => {
  const calls = mockFetch(t, () => Response.json({ text: "" }));
  await assert.rejects(
    transcribe(openAiStt, new Uint8Array(0), "audio/webm"),
    speechErrorWith(400),
  );
  await assert.rejects(
    transcribe(openAiStt, new Uint8Array(25 * 1024 * 1024 + 1), "audio/webm"),
    speechErrorWith(413),
  );
  await assert.rejects(speak(openAiTts, "", undefined), speechErrorWith(400));
  await assert.rejects(speak(openAiTts, "x".repeat(4001), undefined), speechErrorWith(413));
  assert.equal(calls.length, 0);
});

test("device and off providers respond with explicit errors and no requests", async (t) => {
  const calls = mockFetch(t, () => Response.json({}));
  const { stt, tts } = speechConfigFromEnv({});
  await assert.rejects(transcribe(stt, audio, "audio/webm"), (error: unknown) => {
    assert.ok(error instanceof SpeechError);
    assert.equal(error.status, 503);
    assert.equal(error.message, "Speech-to-text is not configured");
    return true;
  });
  await assert.rejects(speak(tts, "Hello", undefined), (error: unknown) => {
    assert.ok(error instanceof SpeechError);
    assert.equal(error.status, 501);
    assert.equal(error.message, "Text-to-speech runs on the device");
    return true;
  });
  const offTts = speechConfigFromEnv({ TTS_PROVIDER: "off" }).tts;
  await assert.rejects(speak(offTts, "Hello", undefined), speechErrorWith(503));
  const deviceStt = speechConfigFromEnv({ STT_PROVIDER: "device" }).stt;
  await assert.rejects(transcribe(deviceStt, audio, "audio/webm"), speechErrorWith(503));
  assert.equal(calls.length, 0);
});

test("gemini and deepgram refuse to run without an api key", async () => {
  await assert.rejects(
    transcribe({ ...geminiStt, apiKey: undefined }, audio, "audio/webm"),
    (error: unknown) => {
      assert.ok(error instanceof SpeechError);
      assert.equal(error.status, 503);
      assert.match(error.message, /GEMINI_API_KEY/);
      return true;
    },
  );
  await assert.rejects(
    speak({ ...deepgramTts, apiKey: undefined }, "Hello", undefined),
    (error: unknown) => {
      assert.ok(error instanceof SpeechError);
      assert.equal(error.status, 503);
      assert.match(error.message, /DEEPGRAM_API_KEY/);
      return true;
    },
  );
});

test("the caller's abort signal propagates to the provider request", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error(`fetch aborted: ${String(init?.signal?.reason)}`)),
        );
      }),
  );
  const controller = new AbortController();
  const pending = transcribe(openAiStt, audio, "audio/webm", controller.signal);
  controller.abort("cancelled");
  await assert.rejects(pending, /fetch aborted: cancelled/);
});

test("speechCapabilities reports null only for unavailable directions", () => {
  const openAi = speechConfigFromEnv({ OPENAI_API_KEY: "k" });
  assert.deepEqual(speechCapabilities(openAi), {
    stt: "openai-compatible",
    tts: "openai-compatible",
  });
  const mixed = speechConfigFromEnv({
    OPENAI_API_KEY: "k",
    STT_PROVIDER: "device",
    TTS_PROVIDER: "off",
  });
  assert.deepEqual(speechCapabilities(mixed), { stt: null, tts: null });
});

test("a shared provider key is not sent to an overridden base URL", () => {
  const { stt } = speechConfigFromEnv({
    OPENAI_API_KEY: "sk-openai",
    STT_BASE_URL: "https://api.groq.com/openai/v1",
  });
  assert.equal(stt.apiKey, undefined);
  const groq = speechConfigFromEnv({
    OPENAI_API_KEY: "sk-openai",
    STT_BASE_URL: "https://api.groq.com/openai/v1",
    STT_API_KEY: "gsk-groq",
  });
  assert.equal(groq.stt.apiKey, "gsk-groq");
});

test("openai-compatible speak retries in WAV when the model only returns WAV", async (t) => {
  const wav = new Uint8Array([82, 73, 70, 70]);
  const calls = mockFetch(t, (_url, init) =>
    JSON.parse(String(init?.body)).response_format === "mp3"
      ? Response.json(
          { error: { message: 'response_format "mp3" is not supported. Supported: pcm, wav.' } },
          { status: 400 },
        )
      : new Response(wav),
  );
  const result = await speak(openAiTts, "Hello", "Kore");
  assert.equal(result.mime, "audio/wav");
  assert.deepEqual(result.audio, wav);
  assert.deepEqual(
    calls.map((call) => JSON.parse(String(call.init?.body)).response_format),
    ["mp3", "wav"],
  );
});

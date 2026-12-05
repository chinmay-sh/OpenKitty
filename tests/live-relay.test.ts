import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { WebSocketServer } from "ws";
import { createLiveRelay } from "../apps/server/src/speech/live.ts";

/** A stand-in for Gemini Live that echoes what the real service sends for transcription. */
async function fakeGemini() {
  const seen: Record<string, unknown>[] = [];
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  server.on("connection", (socket, request) => {
    seen.push({ url: request.url });
    socket.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      seen.push(message);
      if (message.setup) socket.send(JSON.stringify({ setupComplete: {} }));
      if (message.realtimeInput?.audio)
        socket.send(
          JSON.stringify({ serverContent: { interimInputTranscription: { text: "hello wor" } } }),
        );
      if (message.realtimeInput?.audioStreamEnd)
        socket.send(
          JSON.stringify({ serverContent: { inputTranscription: { text: "hello world" } } }),
        );
    });
  });
  const { port } = server.address() as AddressInfo;
  return { seen, endpoint: `ws://127.0.0.1:${port}/live`, close: () => server.close() };
}

function fakeClient() {
  const frames: Record<string, unknown>[] = [];
  let closed = false;
  return {
    frames,
    get closed() {
      return closed;
    },
    send: (data: string) => frames.push(JSON.parse(data)),
    close: () => {
      closed = true;
    },
  };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(check(), "condition not reached in time");
};

test("the relay authenticates, streams audio to Gemini Live and returns interim and final text", async () => {
  const gemini = await fakeGemini();
  const client = fakeClient();
  const metered: number[] = [];
  const relay = createLiveRelay(
    { apiKey: "g-key", model: "gemini-3.5-transcribe-live", endpoint: gemini.endpoint },
    client,
    {
      authorize: async (token) => {
        assert.equal(token, "Bearer app-token");
        return "local-user";
      },
      onAudioSeconds: (_owner, seconds) => metered.push(seconds),
    },
  );
  await relay.message(JSON.stringify({ type: "auth", token: "app-token" }));
  await relay.message(JSON.stringify({ type: "start" }));
  const pcm = Buffer.alloc(3200).toString("base64"); // 100 ms of 16 kHz PCM16
  await relay.message(JSON.stringify({ type: "audio", data: pcm }));
  await until(() => client.frames.some((f) => f.type === "interim"));
  await relay.message(JSON.stringify({ type: "stop" }));
  await until(() => client.frames.some((f) => f.type === "final"));
  await until(() => client.closed);

  assert.deepEqual(
    client.frames.map((f) => f.type),
    ["ready", "interim", "final", "done"],
  );
  assert.equal(client.frames[2].text, "hello world");
  assert.match(String(gemini.seen[0].url), /key=g-key/, "the key goes upstream, never to the app");
  const setup = gemini.seen[1] as { setup: Record<string, unknown> };
  assert.equal(setup.setup.model, "models/gemini-3.5-transcribe-live");
  assert.deepEqual(setup.setup.inputAudioTranscription, {});
  assert.ok(
    gemini.seen.some(
      (m) =>
        (m as { realtimeInput?: { audio?: { mimeType: string } } }).realtimeInput?.audio
          ?.mimeType === "audio/pcm;rate=16000",
    ),
  );
  assert.ok(Math.abs((metered[0] ?? 0) - 0.1) < 0.01, "100 ms of audio is metered");
  gemini.close();
});

test("the relay refuses unauthenticated or unconfigured sessions", async () => {
  const client = fakeClient();
  const relay = createLiveRelay({ apiKey: "k", model: "m", endpoint: "ws://127.0.0.1:1" }, client, {
    authorize: async () => {
      throw new Error("bad token");
    },
  });
  await relay.message(JSON.stringify({ type: "start" }));
  assert.equal(client.frames[0].type, "error");
  assert.match(String(client.frames[0].message), /Sign in/);

  const unconfigured = fakeClient();
  const relay2 = createLiveRelay({ model: "m", endpoint: "ws://127.0.0.1:1" }, unconfigured, {
    authorize: async () => "local-user",
  });
  await relay2.message(JSON.stringify({ type: "auth", token: "t" }));
  await relay2.message(JSON.stringify({ type: "start" }));
  assert.match(String(unconfigured.frames[0].message), /GEMINI_LIVE_API_KEY/);
  assert.equal(unconfigured.closed, true);
});

test("frames sent back to back are handled in order (start does not overtake auth)", async () => {
  const client = fakeClient();
  const relay = createLiveRelay({ model: "m", endpoint: "ws://127.0.0.1:1" }, client, {
    authorize: async () => {
      await new Promise((r) => setTimeout(r, 50));
      return "local-user";
    },
  });
  void relay.message(JSON.stringify({ type: "auth", token: "t" }));
  await relay.message(JSON.stringify({ type: "start" }));
  assert.match(String(client.frames[0].message), /GEMINI_LIVE_API_KEY/, "start ran after auth");
});

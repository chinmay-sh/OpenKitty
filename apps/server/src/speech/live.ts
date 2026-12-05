/**
 * Live voice typing through the Gemini Live API. The app streams 16 kHz PCM to OpenKitty over a
 * WebSocket and gets words back while it speaks; the Gemini key never leaves the server.
 * Protocol (JSON text frames):
 *   app → server: {type:"auth", token} then {type:"start"}, {type:"audio", data:<base64 PCM16>}…, {type:"stop"}
 *   server → app: {type:"ready"}, {type:"interim", text}, {type:"final", text}, {type:"done"}, {type:"error", message}
 */

export interface LiveConfig {
  apiKey?: string;
  model: string;
  /** Overridable for tests. */
  endpoint: string;
}

export function liveConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): LiveConfig {
  return {
    apiKey: env.GEMINI_LIVE_API_KEY?.trim() || undefined,
    model: env.GEMINI_LIVE_MODEL?.trim() || "gemini-3.5-transcribe-live",
    endpoint:
      "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
  };
}

/** One live session's sending side, as seen by the relay (any WebSocket-like object works). */
export interface LiveClient {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

const maxSessionMs = 10 * 60_000; // gemini-3.5-transcribe-live allows 10 minutes per session
const finalWaitMs = 3_000;

/**
 * Relays one app session to Gemini. Call `message()` for each frame from the app; the relay
 * replies through `client`. `authorize` checks the app's session token.
 */
export function createLiveRelay(
  config: LiveConfig,
  client: LiveClient,
  options: {
    authorize: (token: string) => Promise<string>;
    onAudioSeconds?: (owner: string, seconds: number) => void;
  },
) {
  let owner: string | undefined;
  let upstream: WebSocket | undefined;
  let ready = false;
  let finished = false;
  let audioBytes = 0;
  const pending: string[] = [];
  const reply = (payload: Record<string, unknown>) => {
    try {
      client.send(JSON.stringify(payload));
    } catch {
      // The app went away.
    }
  };
  const finish = (error?: string) => {
    if (finished) return;
    finished = true;
    clearTimeout(sessionTimer);
    if (error) reply({ type: "error", message: error });
    reply({ type: "done" });
    if (owner && audioBytes) options.onAudioSeconds?.(owner, audioBytes / 32_000);
    try {
      upstream?.close();
    } catch {}
    client.close(1000);
  };
  const sessionTimer = setTimeout(
    () => finish("Live voice typing stopped after 10 minutes"),
    maxSessionMs,
  );
  sessionTimer.unref?.();

  const toUpstream = (payload: Record<string, unknown>) => {
    const frame = JSON.stringify(payload);
    if (ready && upstream?.readyState === WebSocket.OPEN) upstream.send(frame);
    else pending.push(frame);
  };

  const start = () => {
    if (!config.apiKey)
      return finish("Live voice typing is not configured (set GEMINI_LIVE_API_KEY)");
    upstream = new WebSocket(`${config.endpoint}?key=${encodeURIComponent(config.apiKey)}`);
    upstream.addEventListener("open", () => {
      upstream?.send(
        JSON.stringify({
          setup: {
            model: `models/${config.model}`,
            generationConfig: { responseModalities: ["TEXT"] },
            inputAudioTranscription: {},
          },
        }),
      );
    });
    upstream.addEventListener("message", async (event) => {
      const raw = typeof event.data === "string" ? event.data : await new Blob([event.data]).text();
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(raw);
      } catch {
        return;
      }
      if ("setupComplete" in message) {
        ready = true;
        for (const frame of pending.splice(0)) upstream?.send(frame);
        reply({ type: "ready" });
        return;
      }
      const content = message.serverContent as
        | {
            interimInputTranscription?: { text?: string };
            inputTranscription?: { text?: string };
          }
        | undefined;
      const interim = content?.interimInputTranscription?.text;
      if (interim) reply({ type: "interim", text: interim });
      const final = content?.inputTranscription?.text;
      if (final) reply({ type: "final", text: final });
      if ("goAway" in message) finish("The live session ended; tap the mic to continue");
    });
    upstream.addEventListener("close", (event) => {
      if (!finished)
        finish(event.code === 1000 ? undefined : `Gemini Live closed the session (${event.code})`);
    });
    upstream.addEventListener("error", () => finish("Could not reach Gemini Live"));
  };

  const handle = async (raw: string) => {
    if (finished) return;
    let message: { type?: string; token?: string; data?: string };
    try {
      message = JSON.parse(raw);
    } catch {
      return finish("Invalid message");
    }
    if (!owner) {
      if (message.type !== "auth" || !message.token) return finish("Sign in first");
      try {
        owner = await options.authorize(`Bearer ${message.token}`);
      } catch {
        return finish("Sign in again");
      }
      return;
    }
    if (message.type === "start" && !upstream) return start();
    if (message.type === "audio" && typeof message.data === "string" && upstream) {
      audioBytes += Math.floor((message.data.length * 3) / 4);
      return toUpstream({
        realtimeInput: { audio: { data: message.data, mimeType: "audio/pcm;rate=16000" } },
      });
    }
    if (message.type === "stop") {
      // Flush: Gemini sends the last final transcription, then we close.
      toUpstream({ realtimeInput: { audioStreamEnd: true } });
      setTimeout(() => finish(), finalWaitMs).unref?.();
    }
  };
  // Frames are handled strictly in order: "start" must not overtake the async auth check.
  let queue = Promise.resolve();
  return {
    message(raw: string) {
      queue = queue.then(() => handle(raw));
      return queue;
    },
    /** The app disconnected. */
    close() {
      finish();
    },
  };
}

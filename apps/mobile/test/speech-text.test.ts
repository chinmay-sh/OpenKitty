import assert from "node:assert/strict";
import { test } from "node:test";
import { isMeaningfulTranscript, splitForSpeech, stripForSpeech } from "../src/speech-text.ts";

test("stripForSpeech removes Markdown, links, status lines and emoji", () => {
  assert.equal(
    stripForSpeech(">> searching the web\n**Done.** See [the docs](https://example.com) 🎉"),
    "Done. See the docs",
  );
  assert.equal(stripForSpeech("Plain reply, already fine."), "Plain reply, already fine.");
});

test("stripForSpeech leaves nothing to say when a reply is only symbols and emoji", () => {
  assert.equal(stripForSpeech(">>> \n# `*` | ✨✨"), "");
});

test("splitForSpeech speaks the first sentence alone", () => {
  const chunks = splitForSpeech("One moment. The rest of the reply follows here.");
  assert.equal(chunks[0], "One moment.");
  assert.equal(chunks.length, 2);
  assert.equal(chunks[1], "The rest of the reply follows here.");
});

test("splitForSpeech groups later sentences into ~180-character chunks", () => {
  const full = "This is a longer sentence. ".repeat(60).trim();
  const chunks = splitForSpeech(`Sure. ${full}`);
  assert.equal(chunks[0], "Sure.");
  for (const chunk of chunks.slice(1)) assert.ok(chunk.length <= 180, chunk);
  assert.equal(chunks.join(" "), `Sure. ${full}`);
});

test("splitForSpeech keeps an oversized sentence together instead of splitting it", () => {
  const long = "Word ".repeat(60).trim();
  const chunks = splitForSpeech(`${long}. Then done.`);
  assert.deepEqual(chunks, [`${long}.`, "Then done."]);
});

test("splitForSpeech returns no chunks for empty text", () => {
  assert.deepEqual(splitForSpeech(""), []);
  assert.deepEqual(splitForSpeech("   \n  "), []);
});

test("isMeaningfulTranscript accepts transcripts that contain a letter or digit", () => {
  assert.equal(isMeaningfulTranscript("Hello"), true);
  assert.equal(isMeaningfulTranscript("  order 2 pizzas "), true);
  assert.equal(isMeaningfulTranscript("naïve café… 你好"), true);
});

test("isMeaningfulTranscript rejects empty, whitespace and punctuation-only transcripts", () => {
  assert.equal(isMeaningfulTranscript(""), false);
  assert.equal(isMeaningfulTranscript("   \n\t"), false);
  assert.equal(isMeaningfulTranscript("."), false);
  assert.equal(isMeaningfulTranscript("… ?! —"), false);
  assert.equal(isMeaningfulTranscript("„“"), false);
});

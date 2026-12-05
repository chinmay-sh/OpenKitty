import assert from "node:assert/strict";
import { test } from "node:test";
import { tinyfishSearch } from "../apps/server/src/search.ts";

const args = {
  objective: "Find Node.js release info",
  search_queries: ["node lts", "node release"],
};

test("TinyFish search merges queries, de-duplicates URLs and keeps the citation shape", async (t) => {
  const calls: { url: string; key: string | null }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), key: new Headers(init?.headers).get("x-api-key") });
    return Response.json({
      query: url.searchParams.get("query"),
      results: [
        {
          position: 1,
          title: "Node.js",
          url: "https://nodejs.org/en",
          snippet: "Node.js LTS",
          site_name: "nodejs.org",
        },
        {
          position: 2,
          title: `Only for ${url.searchParams.get("query")}`,
          url: `https://example.com/${url.searchParams.get("query")?.replace(" ", "-")}`,
          snippet: "x",
          date: "2026-11-30",
        },
        { position: 3, title: "bad", url: "javascript:alert(1)" },
      ],
    });
  });
  const result = await tinyfishSearch("tf-key", args);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.key === "tf-key"));
  assert.ok(calls[0].url.includes("purpose=Find+Node.js+release+info"));
  assert.equal(result.provider, "tinyfish");
  assert.deepEqual(
    result.results.map((r) => r.url),
    ["https://nodejs.org/en", "https://example.com/node-lts", "https://example.com/node-release"],
  );
  assert.deepEqual(result.results[0].excerpts, ["Node.js LTS"]);
  assert.equal(result.results[1].publish_date, "2026-11-30");
  assert.match(result.warnings[0], /Dropped 2 invalid/);
});

test("TinyFish errors are explained without leaking the key", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("nope tf-secret", { status: 401 }));
  await assert.rejects(tinyfishSearch("tf-secret", args), (error: Error) => {
    assert.match(error.message, /API key was rejected/);
    assert.doesNotMatch(error.message, /tf-secret/);
    return true;
  });
});

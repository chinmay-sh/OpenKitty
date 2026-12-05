import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../apps/server/src/db.ts";
import { parseFrontmatter, parseGithubUrl, SkillsService } from "../apps/server/src/skills.ts";

test("frontmatter keeps plain, quoted and folded values", () => {
  assert.deepEqual(parseFrontmatter('---\nname: pdf\ndescription: "Make PDFs"\n---\nBody'), {
    name: "pdf",
    description: "Make PDFs",
  });
  assert.equal(
    parseFrontmatter("---\nname: x\ndescription: >\n  Line one\n  line two\n---\n").description,
    "Line one line two",
  );
  assert.deepEqual(parseFrontmatter("No frontmatter"), {});
});

test("GitHub links: repo, folder and SKILL.md; other hosts refused", () => {
  assert.deepEqual(parseGithubUrl("https://github.com/acme/skills"), {
    owner: "acme",
    repo: "skills",
    ref: undefined,
    path: "",
  });
  assert.deepEqual(parseGithubUrl("https://github.com/acme/skills/blob/main/pdf/SKILL.md"), {
    owner: "acme",
    repo: "skills",
    ref: "main",
    path: "pdf",
  });
  assert.throws(() => parseGithubUrl("https://evil.example/acme/skills"), /github\.com/);
});

test("imports each skill folder with its text files, skipping binaries and nested skills", async () => {
  const files: Record<string, string | Uint8Array<ArrayBuffer>> = {
    "skills/pdf/SKILL.md": "---\nname: pdf\ndescription: Make PDFs\n---\nUse scripts/make.py",
    "skills/pdf/scripts/make.py": "print('pdf')",
    "skills/pdf/a-schema.xsd": "<xs:schema/>",
    "skills/pdf/logo.png": new Uint8Array([137, 80, 0, 1]),
    "skills/pdf/forms/SKILL.md": "---\nname: pdf-forms\ndescription: Fill forms\n---\n",
    "skills/pdf/forms/fill.py": "print('fill')",
    "README.md": "not a skill",
  };
  const fetcher = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url === "https://api.github.com/repos/acme/kit")
      return Response.json({ default_branch: "main" });
    if (url.startsWith("https://api.github.com/repos/acme/kit/git/trees/main"))
      return Response.json({
        tree: Object.entries(files).map(([path, body]) => ({
          path,
          type: "blob",
          size: body.length,
        })),
      });
    const path = url.replace("https://raw.githubusercontent.com/acme/kit/main/", "");
    return path in files ? new Response(files[path]) : new Response("missing", { status: 404 });
  }) as typeof fetch;
  const store = await createStore();
  try {
    const skills = new SkillsService(store, fetcher);
    const result = await skills.importFromGithub("me", "https://github.com/acme/kit");
    assert.deepEqual(result.imported.map((skill) => skill.id).sort(), ["pdf", "pdf-forms"]);
    const pdf = await skills.get("me", "pdf");
    // Scripts come before bundled data even when the data sorts first.
    assert.deepEqual(
      pdf.files.map((file) => file.path),
      ["scripts/make.py", "a-schema.xsd"],
    );
    assert.deepEqual(result.skipped, ["skills/pdf/logo.png (binary)"]);
    assert.match(await skills.promptSection("me"), /pdf: Make PDFs/);
    await skills.setEnabled("me", "pdf", false);
    assert.doesNotMatch(await skills.promptSection("me"), /pdf: Make PDFs/);
    const only = await skills.importFromGithub("me", "https://github.com/acme/kit", ["forms"]);
    assert.deepEqual(
      only.imported.map((skill) => skill.id),
      ["pdf-forms"],
    );
    await assert.rejects(
      skills.importFromGithub("me", "https://github.com/acme/kit", ["nope"]),
      /Found: pdf, forms/,
    );
  } finally {
    await store.close();
  }
});

test("agent-saved skills get frontmatter and reject paths outside the folder", async () => {
  const store = await createStore();
  try {
    const skills = new SkillsService(store);
    const saved = await skills.save("me", {
      name: "Tip Splitter",
      description: "Split a bill",
      instructions: "Run split.py",
      files: [{ path: "split.py", content: "print(1)" }],
    });
    assert.equal(saved.id, "tip-splitter");
    assert.match(saved.instructions, /^---\nname: tip-splitter\ndescription: Split a bill\n---/);
    await assert.rejects(
      skills.save("me", {
        name: "bad",
        description: "x",
        instructions: "x",
        files: [{ path: "../escape.py", content: "" }],
      }),
    );
  } finally {
    await store.close();
  }
});

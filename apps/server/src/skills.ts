// Adapted from replit/amuse (Apache-2.0): agent/tools/code.ts save_tool (skills/<name>/SKILL.md),
// widened to Agent Skills imported from GitHub and run on the private computer.
import { z } from "zod";
import type { ComputerService } from "./computer.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

export interface SkillFile {
  path: string;
  content: string;
}
export interface Skill {
  id: string;
  name: string;
  description: string;
  /** The full SKILL.md, frontmatter included. */
  instructions: string;
  /** Other text files of the skill folder (scripts, references), paths relative to it. */
  files: SkillFile[];
  source: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}
export type SkillSummary = Omit<Skill, "instructions" | "files"> & { fileCount: number };

const limits = { skills: 50, files: 120, fileBytes: 200_000, skillBytes: 3_000_000 };
// Instructions and scripts matter more than bundled data (e.g. XML schemas), so they go first.
const importance = (path: string) =>
  /\.(md|txt|py|js|mjs|ts|sh|json|ya?ml|toml)$/i.test(path) ? 0 : 1;
const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
export const skillPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (path) => !path.startsWith("/") && !path.split("/").some((part) => !part || part === ".."),
    "Use a relative path inside the skill folder",
  );
export const saveSkillSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(1000),
  instructions: z.string().min(1).max(limits.fileBytes),
  files: z
    .array(z.object({ path: skillPathSchema, content: z.string().max(limits.fileBytes) }))
    .max(limits.files)
    .default([]),
});

/** Reads name and description from SKILL.md frontmatter, including folded (`>`/`|`) values. */
export function parseFrontmatter(markdown: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  const fields: Record<string, string> = {};
  if (!match) return fields;
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const field = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!field) continue;
    let value = field[2].trim();
    if (/^[>|][-+]?$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < lines.length && /^(\s+|$)/.test(lines[i + 1]) && lines[i + 1] !== "")
        block.push(lines[++i].trim());
      value = block.join(" ");
    }
    fields[field[1]] = value.replace(/^(["'])(.*)\1$/, "$2");
  }
  return fields;
}

/** Accepts github.com/<owner>/<repo>[/tree|blob/<ref>/<path>]; the ref is one path segment. */
export function parseGithubUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || !["github.com", "www.github.com"].includes(url.hostname))
    throw new AppError("Use a https://github.com/<owner>/<repo> link", 422);
  const [owner, repo, kind, ref, ...rest] = url.pathname.split("/").filter(Boolean);
  if (!owner || !repo) throw new AppError("Use a https://github.com/<owner>/<repo> link", 422);
  const path = kind === "tree" || kind === "blob" ? rest.join("/") : "";
  return {
    owner,
    repo: repo.replace(/\.git$/, ""),
    ref: kind === "tree" || kind === "blob" ? ref : undefined,
    // A link to a SKILL.md means its folder.
    path: path.replace(/(^|\/)SKILL\.md$/i, ""),
  };
}

const isText = (bytes: Uint8Array) => !bytes.subarray(0, 8000).includes(0);

/** Agent Skills (a folder with SKILL.md) the owner imported or the agent saved. */
export class SkillsService {
  constructor(
    private readonly db: Store,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async list(owner: string): Promise<SkillSummary[]> {
    return (await this.db.list<Skill>(owner, "skills"))
      .map(({ instructions: _, files, ...skill }) => ({ ...skill, fileCount: files.length }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async get(owner: string, name: string) {
    const skill = await this.db.get<Skill>(owner, "skills", slug(name));
    if (!skill) throw new AppError(`No skill named ${name}`, 404);
    return skill;
  }
  async setEnabled(owner: string, id: string, enabled: boolean) {
    const skill = await this.get(owner, id);
    return this.db.put(owner, "skills", { ...skill, enabled, updatedAt: new Date().toISOString() });
  }
  async remove(owner: string, id: string) {
    if (!(await this.db.take(owner, "skills", slug(id))))
      throw new AppError("Skill not found", 404);
  }
  /** One line per enabled skill for the system prompt; full instructions load on demand. */
  async promptSection(owner: string) {
    const skills = (await this.list(owner)).filter((skill) => skill.enabled);
    if (!skills.length) return "";
    return ` Skills you can use (call use_skill with the name to load its instructions before doing that kind of work): ${skills
      .map((skill) => `${skill.id}: ${skill.description.slice(0, 300)}`)
      .join("; ")}.`;
  }

  async save(owner: string, raw: z.input<typeof saveSkillSchema>, source = "Saved by the agent") {
    const input = saveSkillSchema.parse(raw);
    const id = slug(input.name);
    if (!id) throw new AppError("Give the skill a name with letters or numbers", 422);
    const size =
      input.instructions.length + input.files.reduce((sum, file) => sum + file.content.length, 0);
    if (size > limits.skillBytes) throw new AppError("This skill is larger than 3 MB", 413);
    // SKILL.md stays the source of truth: give an agent-written one frontmatter if it lacks it.
    const instructions = /^---\r?\n/.test(input.instructions)
      ? input.instructions
      : `---\nname: ${id}\ndescription: ${input.description.replace(/\n/g, " ")}\n---\n\n${input.instructions}`;
    const existing = await this.db.get<Skill>(owner, "skills", id);
    const now = new Date().toISOString();
    return this.db.put<Skill>(owner, "skills", {
      id,
      name: id,
      description: input.description,
      instructions,
      files: input.files.filter((file) => !/^SKILL\.md$/i.test(file.path)),
      source,
      enabled: existing?.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
  }

  private async github(url: string) {
    const response = await this.fetcher(url, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "OpenKitty" },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 404)
      throw new AppError("Repository or folder not found (it must be public)", 404);
    if (response.status === 403 || response.status === 429)
      throw new AppError("GitHub rate limit reached. Try again in an hour.", 429);
    if (!response.ok) throw new AppError(`GitHub returned ${response.status}`, 502);
    return response;
  }

  /** Imports every skill folder (one with SKILL.md) under a public GitHub repository path. */
  async importFromGithub(owner: string, link: string, names: string[] = []) {
    const target = parseGithubUrl(link);
    const api = `https://api.github.com/repos/${target.owner}/${target.repo}`;
    const ref =
      target.ref ??
      ((await (await this.github(api)).json()) as { default_branch: string }).default_branch;
    const tree = (await (
      await this.github(`${api}/git/trees/${encodeURIComponent(ref)}?recursive=1`)
    ).json()) as { tree: { path: string; type: string; size?: number }[]; truncated?: boolean };
    const prefix = target.path ? `${target.path}/` : "";
    const inside = (path: string) => !prefix || path === target.path || path.startsWith(prefix);
    const folders = tree.tree
      .filter((entry) => entry.type === "blob" && /(^|\/)SKILL\.md$/i.test(entry.path))
      .filter((entry) => inside(entry.path))
      .map((entry) => entry.path.replace(/\/?SKILL\.md$/i, ""));
    const wanted = new Set(names.map(slug));
    const chosen = folders.filter(
      (folder) => !wanted.size || wanted.has(slug(folder.split("/").at(-1) || target.repo)),
    );
    if (!chosen.length)
      throw new AppError(
        folders.length
          ? `None of those skills are in this repository. Found: ${folders.map((f) => f.split("/").at(-1) || target.repo).join(", ")}`
          : "No SKILL.md found at this link",
        404,
      );
    if (chosen.length > limits.skills)
      throw new AppError(
        `This link has ${chosen.length} skills; name the ones you want (at most ${limits.skills})`,
        422,
      );
    const raw = (path: string) =>
      `https://raw.githubusercontent.com/${target.owner}/${target.repo}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`;
    const imported: SkillSummary[] = [];
    const skipped: string[] = [];
    for (const folder of chosen) {
      const base = folder ? `${folder}/` : "";
      const nested = folders.filter((other) => other !== folder && other.startsWith(base));
      const entries = tree.tree
        .filter(
          (entry) =>
            entry.type === "blob" &&
            entry.path.startsWith(base) &&
            !/(^|\/)SKILL\.md$/i.test(entry.path.slice(base.length)) &&
            // Files of a nested skill belong to that skill.
            !nested.some((other) => entry.path.startsWith(`${other}/`)),
        )
        .sort((a, b) => importance(a.path) - importance(b.path) || (a.size ?? 0) - (b.size ?? 0));
      const instructions = await (await this.github(raw(`${base}SKILL.md`))).text();
      const files: SkillFile[] = [];
      let bytes = instructions.length;
      for (const entry of entries) {
        const size = entry.size ?? 0;
        if (
          files.length >= limits.files ||
          size > limits.fileBytes ||
          bytes + size > limits.skillBytes
        ) {
          skipped.push(`${folder}/${entry.path.slice(base.length)}`);
          continue;
        }
        const body = new Uint8Array(await (await this.github(raw(entry.path))).arrayBuffer());
        if (!isText(body)) {
          skipped.push(`${folder}/${entry.path.slice(base.length)} (binary)`);
          continue;
        }
        const content = new TextDecoder().decode(body);
        bytes += content.length;
        files.push({ path: entry.path.slice(base.length), content });
      }
      const meta = parseFrontmatter(instructions);
      const name = meta.name || folder.split("/").at(-1) || target.repo;
      const saved = await this.save(
        owner,
        {
          name,
          description: (meta.description || `Skill ${name}`).slice(0, 1000),
          instructions,
          files,
        },
        `https://github.com/${target.owner}/${target.repo}/tree/${ref}/${folder}`,
      );
      const { instructions: _, files: savedFiles, ...summary } = saved;
      imported.push({ ...summary, fileCount: savedFiles.length });
    }
    return { imported, skipped, truncatedListing: tree.truncated === true };
  }

  /** Copies a skill's files to /workspace/skills/<id>/ so its scripts can run there. */
  async installOnComputer(owner: string, computer: ComputerService, skill: Skill) {
    const root = `/workspace/skills/${skill.id}`;
    const made = new Set<string>();
    const write = async (path: string, content: string) => {
      const full = `${root}/${path}`;
      const folder = full.slice(0, full.lastIndexOf("/"));
      if (!made.has(folder)) {
        await computer.mkdir(owner, folder);
        made.add(folder);
      }
      await computer.write(owner, full, content);
    };
    await write("SKILL.md", skill.instructions);
    for (const file of skill.files) await write(file.path, file.content);
    return root;
  }
}

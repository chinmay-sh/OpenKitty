// Adapted from replit/amuse (Apache-2.0): agent/tools/internal.ts create_artifact / update_artifact.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

export interface ChatArtifact {
  id: string;
  kind: "html" | "markdown";
  title: string;
  content: string;
  threadId?: string;
  createdAt: string;
  updatedAt: string;
}

export const artifactGuide =
  "HTML must be one self-contained page: inline CSS and JS, no CDN scripts, external fonts, images or network requests (they are blocked). Embed images as data: URLs. Mobile-first, clean and readable.";
export const artifactInputSchema = z.object({
  kind: z.enum(["html", "markdown"]),
  title: z.string().trim().min(1).max(200),
  content: z.string().min(1).max(400_000),
});

/** Pages and documents the agent makes in chat; the app shows HTML in a sandboxed frame. */
export class ChatArtifacts {
  constructor(private readonly db: Store) {}

  async create(owner: string, input: z.input<typeof artifactInputSchema>, threadId?: string) {
    const now = new Date().toISOString();
    const artifact: ChatArtifact = {
      id: randomUUID(),
      ...artifactInputSchema.parse(input),
      ...(threadId ? { threadId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await this.db.put(owner, "chat-artifacts", artifact);
    return artifact;
  }
  async update(owner: string, id: string, patch: { title?: string; content: string }) {
    const artifact = await this.get(owner, id);
    const next: ChatArtifact = {
      ...artifact,
      title: patch.title?.trim() || artifact.title,
      content: artifactInputSchema.shape.content.parse(patch.content),
      updatedAt: new Date().toISOString(),
    };
    await this.db.put(owner, "chat-artifacts", next);
    return next;
  }
  async get(owner: string, id: string) {
    const artifact = await this.db.get<ChatArtifact>(owner, "chat-artifacts", id);
    if (!artifact) throw new AppError("Artifact not found", 404);
    return artifact;
  }
  async list(owner: string) {
    return (await this.db.list<ChatArtifact>(owner, "chat-artifacts"))
      .map(({ content: _, ...rest }) => rest)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async remove(owner: string, id: string) {
    if (!(await this.db.take(owner, "chat-artifacts", id)))
      throw new AppError("Artifact not found", 404);
  }
}

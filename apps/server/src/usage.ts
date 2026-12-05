// Adapted from replit/amuse (Apache-2.0): agent/usage.ts.
import { sql } from "kysely";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

export interface UsageDelta {
  tokensIn?: number;
  tokensOut?: number;
  audioSeconds?: number;
}

/** One unit ≈ 1k input tokens; output tokens cost 4×; ten seconds of audio is one unit. */
export function unitsFor({ tokensIn = 0, tokensOut = 0, audioSeconds = 0 }: UsageDelta) {
  return Math.ceil(tokensIn / 1000 + (tokensOut * 4) / 1000 + audioSeconds / 10);
}

/** Daily cap from OPENKITTY_DAILY_LIMIT (default 2000 units); 0 turns it off. */
export function dailyLimit(value = process.env.OPENKITTY_DAILY_LIMIT) {
  const parsed = Number(value?.trim() || 2000);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 2000;
}

// The day boundary follows the server's time zone (set TZ in Docker to match yours).
const today = (now = new Date()) => now.toLocaleDateString("en-CA");
function nextMidnight(now = new Date()) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next.toISOString();
}

/** Token counts from an AG-UI/TanStack usage field: an array of spec usages or a TokenUsage. */
export function usageTokens(usage: unknown): { tokensIn: number; tokensOut: number } {
  const items = Array.isArray(usage) ? usage : usage ? [usage] : [];
  let tokensIn = 0;
  let tokensOut = 0;
  for (const item of items as Record<string, unknown>[]) {
    tokensIn += Number(item.inputTokens ?? item.promptTokens ?? 0) || 0;
    tokensOut += Number(item.outputTokens ?? item.completionTokens ?? 0) || 0;
  }
  return { tokensIn, tokensOut };
}

export class Usage {
  constructor(
    private readonly store: Store,
    readonly limit = dailyLimit(),
  ) {}

  async record(owner: string, delta: UsageDelta) {
    const units = unitsFor(delta);
    const row = {
      owner,
      day: today(),
      units,
      tokens_in: Math.round(delta.tokensIn ?? 0),
      tokens_out: Math.round(delta.tokensOut ?? 0),
      audio_seconds: Math.round(delta.audioSeconds ?? 0),
    };
    if (!units && !row.tokens_in && !row.tokens_out && !row.audio_seconds) return;
    const increment = {
      units: sql<number>`usage.units + ${row.units}`,
      tokens_in: sql<number>`usage.tokens_in + ${row.tokens_in}`,
      tokens_out: sql<number>`usage.tokens_out + ${row.tokens_out}`,
      audio_seconds: sql<number>`usage.audio_seconds + ${row.audio_seconds}`,
    };
    const insert = this.store.db.insertInto("usage").values(row);
    await (this.store.dialect === "mysql"
      ? insert.onDuplicateKeyUpdate(increment)
      : insert.onConflict((c) => c.columns(["owner", "day"]).doUpdateSet(increment))
    ).execute();
  }

  async get(owner: string) {
    const row = await this.store.db
      .selectFrom("usage")
      .select("units")
      .where("owner", "=", owner)
      .where("day", "=", today())
      .executeTakeFirst();
    const used = Number(row?.units ?? 0);
    return {
      used,
      limit: this.limit,
      remaining: this.limit ? Math.max(0, this.limit - used) : null,
      percent: this.limit ? Math.min(100, Math.round((used / this.limit) * 100)) : 0,
      resetsAt: nextMidnight(),
    };
  }

  async exceeded(owner: string) {
    if (!this.limit) return false;
    return (await this.get(owner)).used >= this.limit;
  }

  async assertWithinLimit(owner: string) {
    if (await this.exceeded(owner))
      throw new AppError(
        `Today's usage limit is reached; it resets at ${new Date(nextMidnight()).toLocaleTimeString()}. Raise OPENKITTY_DAILY_LIMIT to allow more.`,
        429,
      );
  }

  /** Callbacks for one owner's model runs. */
  meter(owner: string) {
    return {
      before: () => this.assertWithinLimit(owner),
      record: (usage: unknown) => this.record(owner, usageTokens(usage)),
    };
  }
}

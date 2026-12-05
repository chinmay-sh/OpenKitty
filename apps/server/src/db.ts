import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import {
  type Generated,
  Kysely,
  MysqlDialect,
  PostgresDialect,
  type SqliteDatabase,
  SqliteDialect,
  sql,
} from "kysely";
import { type Migration, Migrator } from "kysely/migration";
import { createPool as createMysqlPool } from "mysql2";
import pg from "pg";
import { backgroundFailure } from "./log.ts";

export type Dialect = "sqlite" | "postgres" | "mysql";
type Data = Record<string, unknown>;

export interface Tables {
  records: {
    owner: string;
    kind: string;
    id: string;
    data: string;
    version: number;
    updated_at: number;
  };
  thread_events: {
    id: Generated<number>;
    thread_id: string;
    run_id: string;
    seq: number;
    event_json: string;
    created_at: number;
  };
  usage: {
    owner: string;
    day: string;
    units: number;
    tokens_in: number;
    tokens_out: number;
    audio_seconds: number;
  };
}

/** Postgres `jsonb @>` semantics: objects and arrays match as subsets, scalars (and null) by equality. */
export function contains(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected))
    return Array.isArray(actual) && expected.every((item) => actual.some((a) => contains(a, item)));
  if (expected !== null && typeof expected === "object") {
    if (actual === null || typeof actual !== "object" || Array.isArray(actual)) return false;
    return Object.entries(expected).every(
      ([key, value]) => Object.hasOwn(actual, key) && contains((actual as Data)[key], value),
    );
  }
  return actual === expected;
}

// Microsecond-ish and strictly increasing per process, so rapid writes keep their order.
let lastStamp = 0;
const stamp = () => (lastStamp = Math.max(Date.now() * 1000, lastStamp + 1));
const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class Store {
  constructor(
    readonly db: Kysely<Tables>,
    readonly dialect: Dialect,
  ) {}

  private find(owner: string, kind: string, id: string) {
    return this.db
      .selectFrom("records")
      .select(["data", "version"])
      .where("owner", "=", owner)
      .where("kind", "=", kind)
      .where("id", "=", id)
      .executeTakeFirst();
  }

  /** Optimistic read-modify-write: `change` returns the new document, or null to leave the row alone. */
  private async mutate<T>(
    owner: string,
    kind: string,
    id: string,
    change: (data: Data) => Data | null | Promise<Data | null>,
  ): Promise<T | null> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const row = await this.find(owner, kind, id);
      if (!row) return null;
      const next = await change(JSON.parse(row.data) as Data);
      if (!next) return null;
      const data = JSON.stringify(next);
      const result = await this.db
        .updateTable("records")
        .set({ data, version: row.version + 1, updated_at: stamp() })
        .where("owner", "=", owner)
        .where("kind", "=", kind)
        .where("id", "=", id)
        .where("version", "=", row.version)
        .executeTakeFirst();
      if (Number(result.numUpdatedRows) === 1) return JSON.parse(data) as T;
    }
    throw new Error(`Concurrent updates kept conflicting on ${kind}`);
  }

  async get<T = Data>(owner: string, kind: string, id: string): Promise<T | null> {
    const row = await this.find(owner, kind, id);
    return row ? (JSON.parse(row.data) as T) : null;
  }
  async list<T = Data>(owner: string, kind: string): Promise<T[]> {
    const rows = await this.db
      .selectFrom("records")
      .select("data")
      .where("owner", "=", owner)
      .where("kind", "=", kind)
      .orderBy("updated_at", "desc")
      .orderBy("id")
      .execute();
    return rows.map((row) => JSON.parse(row.data) as T);
  }
  private async listWhere<T>(owner: string, kind: string, field: string, value: string) {
    const path = `$.${field}`;
    const extracted =
      this.dialect === "postgres"
        ? sql<string>`(data::jsonb)->>${field}`
        : this.dialect === "mysql"
          ? sql<string>`JSON_UNQUOTE(JSON_EXTRACT(data, ${path}))`
          : sql<string>`CAST(json_extract(data, ${path}) AS TEXT)`;
    const rows = await this.db
      .selectFrom("records")
      .select("data")
      .where("owner", "=", owner)
      .where("kind", "=", kind)
      .where(extracted, "=", value)
      .orderBy("updated_at", "desc")
      .orderBy("id")
      .execute();
    return rows.map((row) => JSON.parse(row.data) as T);
  }
  listByGoalId<T = Data>(owner: string, kind: string, goalId: string): Promise<T[]> {
    return this.listWhere<T>(owner, kind, "goalId", goalId);
  }
  listByTaskId<T = Data>(owner: string, kind: string, taskId: string): Promise<T[]> {
    return this.listWhere<T>(owner, kind, "taskId", taskId);
  }
  listByStatus<T = Data>(owner: string, kind: string, status: string): Promise<T[]> {
    return this.listWhere<T>(owner, kind, "status", status);
  }
  /** Rows of one kind named by id, in the same order `list` returns them. */
  async listByIds<T = Data>(owner: string, kind: string, ids: readonly string[]): Promise<T[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .selectFrom("records")
      .select("data")
      .where("owner", "=", owner)
      .where("kind", "=", kind)
      .where("id", "in", [...ids])
      .orderBy("updated_at", "desc")
      .orderBy("id")
      .execute();
    return rows.map((row) => JSON.parse(row.data) as T);
  }
  async put<T extends { id: string }>(owner: string, kind: string, value: T): Promise<T> {
    const data = JSON.stringify(value);
    const updated_at = stamp();
    const insert = this.db
      .insertInto("records")
      .values({ owner, kind, id: value.id, data, version: 1, updated_at });
    const update = { data, updated_at, version: sql<number>`records.version + 1` };
    await (this.dialect === "mysql"
      ? insert.onDuplicateKeyUpdate(update)
      : insert.onConflict((conflict) =>
          conflict.columns(["owner", "kind", "id"]).doUpdateSet(update),
        )
    ).execute();
    return value;
  }
  async remove(owner: string, kind: string, id: string): Promise<void> {
    await this.db
      .deleteFrom("records")
      .where("owner", "=", owner)
      .where("kind", "=", kind)
      .where("id", "=", id)
      .execute();
  }
  compareAndSwap<T>(
    owner: string,
    kind: string,
    id: string,
    expected: Data,
    patch: Data,
  ): Promise<T | null> {
    return this.mutate<T>(owner, kind, id, (data) =>
      contains(data, expected) ? { ...data, ...patch } : null,
    );
  }
  // Update only the selected checkbox against the current row, preserving concurrent
  // additions, renames, reordering and other milestones' completion state.
  setMilestoneDone<T>(owner: string, goalId: string, milestoneId: string, done: boolean) {
    return this.mutate<T>(owner, "goals", goalId, (data) => {
      const milestones = data.milestones;
      const match = (item: unknown) => (item as Data | null)?.id === milestoneId;
      if (!Array.isArray(milestones) || !milestones.some(match)) return null;
      return {
        ...data,
        milestones: milestones.map((item) => (match(item) ? { ...item, done } : item)),
      };
    });
  }
  async insertIfAbsent<T extends { id: string }>(
    owner: string,
    kind: string,
    value: T,
  ): Promise<T | null> {
    const insert = this.db.insertInto("records").values({
      owner,
      kind,
      id: value.id,
      data: JSON.stringify(value),
      version: 1,
      updated_at: stamp(),
    });
    const result = await (this.dialect === "mysql"
      ? insert.ignore()
      : insert.onConflict((c) => c.doNothing())
    ).executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0) > 0 ? roundTrip(value) : null;
  }
  async scan<T>(kind: string): Promise<{ owner: string; value: T }[]> {
    const rows = await this.db
      .selectFrom("records")
      .select(["owner", "data"])
      .where("kind", "=", kind)
      .orderBy("updated_at", "asc")
      .execute();
    return rows.map((row) => ({ owner: row.owner, value: JSON.parse(row.data) as T }));
  }
  claim<T>(owner: string, id: string, status: string, now: string): Promise<T | null> {
    return this.mutate<T>(owner, "actions", id, async (action) => {
      if (action.status !== "awaiting_review" || typeof action.expiresAt !== "string") return null;
      if (!(Date.parse(action.expiresAt) > Date.parse(now))) return null;
      if (status === "executing" && action.taskId != null) {
        const task = await this.get<Data>(owner, "tasks", String(action.taskId));
        if (task?.status !== "running" && task?.status !== "waiting_approval") return null;
      }
      return { ...action, status };
    });
  }
  async recoverInterruptedActions(): Promise<void> {
    const patch = {
      status: "outcome_unknown",
      error:
        "Server restarted during execution. Check the provider before creating another action.",
    };
    for (const { owner, value } of await this.scan<Data>("actions"))
      if (value.status === "executing")
        await this.mutate(owner, "actions", String(value.id), (data) =>
          data.status === "executing" ? { ...data, ...patch } : null,
        );
  }
  async take<T>(owner: string, kind: string, id: string): Promise<T | null> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const row = await this.find(owner, kind, id);
      if (!row) return null;
      const result = await this.db
        .deleteFrom("records")
        .where("owner", "=", owner)
        .where("kind", "=", kind)
        .where("id", "=", id)
        .where("version", "=", row.version)
        .executeTakeFirst();
      if (Number(result.numDeletedRows) === 1) return JSON.parse(row.data) as T;
    }
    throw new Error(`Concurrent updates kept conflicting on ${kind}`);
  }
  close(): Promise<void> {
    return this.db.destroy();
  }
  async updateCredential(owner: string, connectionId: string, secret: string): Promise<boolean> {
    const updated = await this.mutate(owner, "credentials", "google", (data) =>
      data.connectionId === connectionId ? { ...data, secret } : null,
    );
    return updated !== null;
  }
}

/** Idle clients can be disconnected by a database restart; without a listener pg's `error` event crashes the process. */
export function createPool(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 5 });
  pool.on("error", (error) => backgroundFailure("postgres pool", error));
  return pool;
}

/** Kysely's SQLite driver over the built-in node:sqlite, so no native module is needed. */
function sqliteDatabase(path: string): SqliteDatabase {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000");
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  return {
    close: () => db.close(),
    prepare(text) {
      const statement = db.prepare(text);
      const args = (parameters: readonly unknown[]) => parameters as SQLInputValue[];
      return {
        reader: statement.columns().length > 0,
        all: (parameters) => statement.all(...args(parameters)),
        run: (parameters) => statement.run(...args(parameters)),
        iterate: (parameters) => statement.iterate(...args(parameters)),
      };
    },
  };
}

function migrations(dialect: Dialect): Record<string, Migration> {
  const text = dialect === "mysql" ? sql`longtext` : sql`text`;
  const key = "varchar(255)";
  return {
    "001_init": {
      async up(db: Kysely<unknown>) {
        await db.schema
          .createTable("records")
          .addColumn("owner", key, (c) => c.notNull())
          .addColumn("kind", key, (c) => c.notNull())
          .addColumn("id", key, (c) => c.notNull())
          .addColumn("data", text, (c) => c.notNull())
          .addColumn("version", "integer", (c) => c.notNull().defaultTo(1))
          .addColumn("updated_at", "bigint", (c) => c.notNull())
          .addPrimaryKeyConstraint("records_pk", ["owner", "kind", "id"])
          .execute();
        await db.schema
          .createIndex("records_kind_updated")
          .on("records")
          .columns(["kind", "updated_at"])
          .execute();
        await db.schema
          .createTable("thread_events")
          .addColumn(
            "id",
            dialect === "postgres" ? "bigserial" : dialect === "mysql" ? "bigint" : "integer",
            (c) => (dialect === "postgres" ? c.primaryKey() : c.primaryKey().autoIncrement()),
          )
          .addColumn("thread_id", key, (c) => c.notNull())
          .addColumn("run_id", key, (c) => c.notNull())
          .addColumn("seq", "integer", (c) => c.notNull())
          .addColumn("event_json", text, (c) => c.notNull())
          .addColumn("created_at", "bigint", (c) => c.notNull())
          .execute();
        await db.schema
          .createIndex("thread_events_replay")
          .on("thread_events")
          .columns(["thread_id", "id"])
          .execute();
        await db.schema
          .createTable("usage")
          .addColumn("owner", key, (c) => c.notNull())
          .addColumn("day", "varchar(10)", (c) => c.notNull())
          .addColumn("units", "integer", (c) => c.notNull().defaultTo(0))
          .addColumn("tokens_in", "integer", (c) => c.notNull().defaultTo(0))
          .addColumn("tokens_out", "integer", (c) => c.notNull().defaultTo(0))
          .addColumn("audio_seconds", "integer", (c) => c.notNull().defaultTo(0))
          .addPrimaryKeyConstraint("usage_pk", ["owner", "day"])
          .execute();
      },
    },
  };
}

/** Picks the dialect from DATABASE_URL: postgres://, mysql://, sqlite:<path>; unset means SQLite at `dataDir` (in memory when omitted). */
export function databaseTarget(options: { dataDir?: string; databaseUrl?: string }) {
  const url = options.databaseUrl?.trim();
  if (!url) return { dialect: "sqlite" as const, path: options.dataDir ?? ":memory:" };
  if (/^postgres(ql)?:\/\//i.test(url)) return { dialect: "postgres" as const, url };
  if (/^mysql:\/\//i.test(url)) return { dialect: "mysql" as const, url };
  if (/^(sqlite|file):/i.test(url))
    return { dialect: "sqlite" as const, path: url.replace(/^(sqlite|file):(\/\/)?/i, "") };
  throw new Error("DATABASE_URL must start with postgres://, mysql:// or sqlite:");
}

export async function createStore(
  options: { dataDir?: string; databaseUrl?: string } = {},
): Promise<Store> {
  const target = databaseTarget(options);
  let dialect: SqliteDialect | PostgresDialect | MysqlDialect;
  if (target.dialect === "postgres")
    dialect = new PostgresDialect({ pool: createPool(target.url) });
  else if (target.dialect === "mysql")
    dialect = new MysqlDialect({ pool: createMysqlPool({ uri: target.url, connectionLimit: 5 }) });
  else {
    if (target.path !== ":memory:")
      await mkdir(dirname(target.path), { recursive: true, mode: 0o700 });
    dialect = new SqliteDialect({ database: sqliteDatabase(target.path) });
  }
  const db = new Kysely<Tables>({ dialect });
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => migrations(target.dialect) },
  });
  const { error } = await migrator.migrateToLatest();
  if (error) {
    await db.destroy();
    throw error;
  }
  return new Store(db, target.dialect);
}

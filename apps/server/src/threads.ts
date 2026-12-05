import {
  type AbstractAgent,
  type BaseEvent,
  compactEvents,
  EventType,
  type Message,
} from "@ag-ui/client";
import {
  AgentRunner,
  type AgentRunnerConnectRequest,
  type AgentRunnerIsRunningRequest,
  type AgentRunnerRunRequest,
  type AgentRunnerStopRequest,
  finalizeRunEvents,
} from "@copilotkit/runtime/v2";
import { type Observable, ReplaySubject } from "rxjs";
import type { Store } from "./db.ts";
import { backgroundFailure } from "./log.ts";

export interface ThreadRecord {
  id: string;
  name: string | null;
  agentId: string;
  archived: boolean;
  isMain?: boolean;
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
}

/** The single self-hosted owner, used when an agent (e.g. a remote AG-UI agent) does not carry one. */
const defaultOwner = "local-user";

export function newThread(id: string, fields: Partial<ThreadRecord> = {}): ThreadRecord {
  const now = new Date().toISOString();
  return {
    id,
    name: null,
    agentId: "default",
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
}

function messageText(message: Message | undefined): string {
  const content = (message as { content?: unknown } | undefined)?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join(" ")
      .trim();
  return "";
}

const messageId = (event: BaseEvent) =>
  "messageId" in event && typeof event.messageId === "string" ? event.messageId : undefined;
const isTerminal = (event: BaseEvent) =>
  event.type === EventType.RUN_FINISHED || event.type === EventType.RUN_ERROR;

interface ActiveRun {
  runId: string;
  agent: AbstractAgent;
  subject: ReplaySubject<BaseEvent>;
  stopRequested: boolean;
}

/**
 * Adapted from @copilotkit/runtime's InMemoryAgentRunner (MIT): same run/connect/stop
 * semantics, but finished runs are stored in `thread_events` so history survives restarts.
 * shortcut: active runs live in this process, so run one API instance; move locks to the DB for more.
 */
export class SqlAgentRunner extends AgentRunner {
  private readonly active = new Map<string, ActiveRun>();

  constructor(private readonly store: Store) {
    super();
  }

  private async storedEvents(threadId: string, exceptRunId?: string) {
    let query = this.store.db
      .selectFrom("thread_events")
      .select(["run_id", "event_json"])
      .where("thread_id", "=", threadId);
    if (exceptRunId) query = query.where("run_id", "!=", exceptRunId);
    const rows = await query.orderBy("id").execute();
    return rows.map((row) => ({
      runId: row.run_id,
      event: JSON.parse(row.event_json) as BaseEvent,
    }));
  }

  /** Replace a run's rows with `events` in one transaction. */
  private async saveRun(threadId: string, runId: string, events: BaseEvent[]) {
    const now = Date.now();
    await this.store.db.transaction().execute(async (trx) => {
      await trx
        .deleteFrom("thread_events")
        .where("thread_id", "=", threadId)
        .where("run_id", "=", runId)
        .execute();
      if (events.length)
        await trx
          .insertInto("thread_events")
          .values(
            events.map((event, seq) => ({
              thread_id: threadId,
              run_id: runId,
              seq,
              event_json: JSON.stringify(event),
              created_at: now,
            })),
          )
          .execute();
    });
  }

  private async touchThread(owner: string, threadId: string, agentId: string, firstText: string) {
    const now = new Date().toISOString();
    await this.store.insertIfAbsent(owner, "threads", newThread(threadId, { agentId }));
    const thread = await this.store.get<ThreadRecord>(owner, "threads", threadId);
    const name = thread?.name ?? (firstText ? firstText.replace(/\s+/g, " ").slice(0, 60) : null);
    await this.store.compareAndSwap(
      owner,
      "threads",
      threadId,
      {},
      { lastRunAt: now, updatedAt: now, name },
    );
  }

  run(request: AgentRunnerRunRequest): Observable<BaseEvent> {
    const { threadId, agent, input } = request;
    if (this.active.has(threadId)) throw new Error("Thread already running");
    const subject = new ReplaySubject<BaseEvent>(Infinity);
    const run: ActiveRun = { runId: input.runId, agent, subject, stopRequested: false };
    this.active.set(threadId, run);
    const owner = (agent as { owner?: unknown }).owner;

    void (async () => {
      const events: BaseEvent[] = [];
      let interruption: string | undefined;
      try {
        const history = new Set<string>();
        for (const { event } of await this.storedEvents(threadId, input.runId)) {
          const id = messageId(event);
          if (id) history.add(id);
          if (event.type === EventType.RUN_STARTED)
            for (const message of (event as { input?: { messages?: Message[] } }).input?.messages ??
              [])
              history.add(message.id);
        }
        const fresh = input.messages?.filter((message) => !history.has(message.id));
        await this.touchThread(
          typeof owner === "string" ? owner : defaultOwner,
          threadId,
          agent.agentId ?? "default",
          messageText(fresh?.findLast((message) => message.role === "user")),
        );
        await agent.runAgent(input, {
          onEvent: ({ event }) => {
            if (event.type === EventType.RUN_STARTED) {
              const started = event as BaseEvent & { input?: unknown };
              if (!started.input)
                started.input = { ...input, ...(fresh ? { messages: fresh } : {}) };
              // Persist the user's turn right away so a crash mid-reply does not lose it.
              void this.saveRun(threadId, input.runId, [started]).catch((error) =>
                backgroundFailure("thread events", error),
              );
            }
            events.push(event);
            subject.next(event);
          },
        });
      } catch (error) {
        interruption = error instanceof Error ? error.message : String(error);
      }
      // finalizeRunEvents appends the closing events to `events` itself and returns them.
      for (const event of finalizeRunEvents(events, {
        stopRequested: run.stopRequested,
        ...(interruption !== undefined ? { interruptionMessage: interruption } : {}),
      }))
        subject.next(event);
      try {
        if (events.length) await this.saveRun(threadId, input.runId, compactEvents(events));
      } catch (error) {
        backgroundFailure("thread events", error);
      }
      // Removed only after saving, so a connect() that misses the live run still finds it stored.
      if (this.active.get(threadId) === run) this.active.delete(threadId);
      subject.complete();
    })();
    return subject.asObservable();
  }

  connect(request: AgentRunnerConnectRequest): Observable<BaseEvent> {
    const out = new ReplaySubject<BaseEvent>(Infinity);
    const live = this.active.get(request.threadId);
    void (async () => {
      const stored = await this.storedEvents(request.threadId, live?.runId);
      const events = stored.map((row) => row.event);
      // A run cut off by a restart has no terminal event: close it so clients stop waiting.
      const last = stored.at(-1);
      if (last && !isTerminal(last.event)) {
        const runEvents = stored.filter((row) => row.runId === last.runId).map((row) => row.event);
        const closing = finalizeRunEvents(runEvents, {
          stopRequested: false,
          interruptionMessage: "The server restarted before this reply finished.",
        });
        events.push(...closing);
        await this.saveRun(request.threadId, last.runId, compactEvents(runEvents));
      }
      const emitted = new Set<string>();
      for (const event of compactEvents(events)) {
        const id = messageId(event);
        if (id) emitted.add(id);
        out.next(event);
      }
      if (!live) return out.complete();
      live.subject.subscribe({
        next: (event) => {
          const id = messageId(event);
          if (!id || !emitted.has(id)) out.next(event);
        },
        complete: () => out.complete(),
        error: (error) => out.error(error),
      });
    })().catch((error) => out.error(error));
    return out.asObservable();
  }

  isRunning(request: AgentRunnerIsRunningRequest): Promise<boolean> {
    return Promise.resolve(this.active.has(request.threadId));
  }

  async stop(request: AgentRunnerStopRequest): Promise<boolean> {
    const run = this.active.get(request.threadId);
    if (!run || run.stopRequested) return false;
    if (request.runId !== undefined && request.runId !== run.runId) return false;
    run.stopRequested = true;
    try {
      run.agent.abortRun();
      return true;
    } catch (error) {
      backgroundFailure("stop run", error);
      run.stopRequested = false;
      return false;
    }
  }

  /** Stops a running thread and deletes its stored history. */
  async deleteThread(threadId: string) {
    await this.stop({ threadId });
    await this.store.db.deleteFrom("thread_events").where("thread_id", "=", threadId).execute();
  }
}

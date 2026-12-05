import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { FuseApi } from "../api";
import { useWorkspace } from "../workspace";

function newThreadId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export type Selection = { id: string; existing: boolean };
type Thread = { id: string; name: string | null; archived: boolean };

/** Thread list backed by the server's /api/threads routes (replaces CopilotKit Intelligence threads). */
export function useLocalThreads(api: FuseApi, enabled: boolean, limit: number) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(enabled);
  const [isFetchingMoreThreads, setFetchingMore] = useState(false);
  const [isMutating, setMutating] = useState(false);
  const [error, setError] = useState<Error>();
  const [fetchMoreError, setFetchMoreError] = useState<Error>();
  const page = useCallback(
    (from: string | null) =>
      api.request<{ threads: Thread[]; nextCursor: string | null }>(
        `/api/threads?includeArchived=true&limit=${limit}${from ? `&cursor=${from}` : ""}`,
      ),
    [api, limit],
  );
  const refetchThreads = useCallback(() => {
    setLoading(true);
    setError(undefined);
    page(null)
      .then((result) => {
        setThreads(result.threads);
        setCursor(result.nextCursor);
      })
      .catch((e) => setError(e instanceof Error ? e : new Error(String(e))))
      .finally(() => setLoading(false));
  }, [page]);
  useEffect(() => {
    if (enabled) refetchThreads();
  }, [enabled, refetchThreads]);
  async function update(id: string, patch: Partial<Thread>) {
    setMutating(true);
    try {
      const saved = await api.request<Thread>(`/api/threads/${id}`, patch, "PATCH");
      setThreads((items) => items.map((item) => (item.id === id ? saved : item)));
    } finally {
      setMutating(false);
    }
  }
  return {
    threads,
    isLoading,
    error,
    refetchThreads,
    isMutating,
    renameThread: (id: string, name: string) => update(id, { name }),
    archiveThread: (id: string) => update(id, { archived: true }),
    unarchiveThread: (id: string) => update(id, { archived: false }),
    deleteThread: async (id: string) => {
      setMutating(true);
      try {
        await api.request(`/api/threads/${id}`, undefined, "DELETE");
        setThreads((items) => items.filter((item) => item.id !== id));
      } finally {
        setMutating(false);
      }
    },
    hasMoreThreads: cursor !== null,
    isFetchingMoreThreads,
    fetchMoreError,
    fetchMoreThreads: () => {
      if (!cursor) return;
      setFetchingMore(true);
      setFetchMoreError(undefined);
      page(cursor)
        .then((result) => {
          setThreads((items) => [
            ...items,
            ...result.threads.filter((t) => !items.some((item) => item.id === t.id)),
          ]);
          setCursor(result.nextCursor);
        })
        .catch((e) => setFetchMoreError(e instanceof Error ? e : new Error(String(e))))
        .finally(() => setFetchingMore(false));
    },
  };
}
const ThreadContext = createContext<{
  enabled: boolean;
  selection: Selection;
  visited: Selection[];
  mainId: string;
  loading: boolean;
  error: string;
  retry: () => void;
  select: (selection: Selection) => void;
  start: () => void;
  forget: (id: string) => void;
  claimPrompt: (id: number) => boolean;
} | null>(null);
export function ThreadsProvider({ children }: { children: ReactNode }) {
  const { workspace, navigate, api } = useWorkspace();
  const handledPrompt = useRef(0);
  const enabled = workspace.runtime.richThreads === true;
  const [selection, setSelection] = useState<Selection>({ id: "local", existing: false });
  const [visited, setVisited] = useState<Selection[]>([]);
  const [mainId, setMainId] = useState("local");
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setLoading(true);
    setError("");
    void api
      .request<{ threadId: string; existing: boolean }>("/api/main-thread")
      .then((main) => {
        if (!active) return;
        const next = { id: main.threadId, existing: main.existing };
        setMainId(next.id);
        setSelection(next);
        setVisited([next]);
        setLoading(false);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [api, enabled, attempt]);
  function select(next: Selection) {
    setSelection(next);
    setVisited((items) => (items.some((item) => item.id === next.id) ? items : [...items, next]));
    navigate("chat");
  }
  return (
    <ThreadContext.Provider
      value={{
        claimPrompt: (id) => {
          if (handledPrompt.current === id) return false;
          handledPrompt.current = id;
          return true;
        },
        enabled,
        mainId,
        visited,
        loading,
        error,
        retry: () => setAttempt((n) => n + 1),
        selection,
        select,
        start: () => select({ id: newThreadId(), existing: false }),
        forget: (id) => {
          setVisited((items) => items.filter((item) => item.id !== id));
          if (selection.id === id) setSelection({ id: mainId, existing: true });
        },
      }}
    >
      {children}
    </ThreadContext.Provider>
  );
}
export function useFuseThread() {
  const context = useContext(ThreadContext);
  if (!context) throw new Error("Threads provider is unavailable");
  return context;
}

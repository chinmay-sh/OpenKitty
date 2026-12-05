import { type Href, router } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppState } from "react-native";
import type { Section, Workspace } from "../../../../packages/domain/src";
import { AgentWorkspaceProvider } from "../agent-workspace";
import { FuseApi } from "../api";
import { WorkspaceTools } from "../chat";
import { ChatArtifactTools } from "../chat-artifacts";
import { ComputerDraftProvider } from "../computer-drafts";
import { type Detail, WorkspaceContext } from "../workspace";
import { ThreadsProvider } from "./threads";

/**
 * Details opened with `open()` carry whole objects (a mail, a file, an action), which don't fit in
 * a URL. They wait here under a key, and the `/detail/[key]` screen reads them back.
 */
const details = new Map<string, Detail>();
let nextDetail = 0;
export function takeDetail(key: string) {
  return details.get(key);
}

/** Where each old section lives now: the five tabs, or a stack screen of its own. */
const sectionRoutes: Record<Section, Href> = {
  today: "/",
  chat: "/",
  activity: "/tasks",
  ideas: "/plans",
  goals: "/plans",
  apps: "/you",
  connections: "/you",
  // Mail and calendar have no screens of their own; the agent reaches them through Google.
  mail: "/you",
  calendar: "/you",
  files: "/files",
  browser: "/computer",
};

export type Prompt = { id: number; text: string };
const PromptContext = createContext<Prompt | undefined>(undefined);
/** The latest message handed to the chat with `ask()`, sent once by the open conversation. */
export function useChatPrompt() {
  return useContext(PromptContext);
}

/**
 * The signed-in workspace: the `/api/workspace` snapshot (refreshed when the app comes back to the
 * front), toasts, and the old `open()` / `navigate()` calls, which now push real screens.
 */
export function WorkspaceProvider({
  token,
  onSignOut,
  children,
  splash,
}: {
  token: string;
  onSignOut: () => void;
  children: (state: { toast: string; clearToast: () => void; prompt?: Prompt }) => ReactNode;
  /** Shown until the first snapshot arrives, with the load error and a retry, if any. */
  splash: (state: { error: string; retry: () => void }) => ReactNode;
}) {
  const api = useMemo(() => new FuseApi(token, onSignOut), [token, onSignOut]);
  const [workspace, setWorkspace] = useState<Workspace>();
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState<Prompt>();
  const refresh = useCallback(async () => {
    const snapshot = await api.request<Workspace>("/api/workspace");
    setWorkspace(snapshot);
    setError("");
  }, [api]);
  useEffect(() => {
    void refresh().catch((e) => setError(String(e)));
  }, [refresh]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh().catch((e) => setError(String(e)));
    });
    return () => listener.remove();
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(timer);
  }, [toast]);
  const navigate = useCallback((next: Section) => router.navigate(sectionRoutes[next]), []);
  const open = useCallback((detail: Detail) => {
    // The agent computer is a tab now, not a pop-up.
    if (detail.type === "computer") return router.navigate("/computer");
    if (detail.type === "notifications") return router.push("/notifications");
    if (detail.type === "task")
      return router.push({ pathname: "/task/[id]", params: { id: detail.taskId } });
    const key = String(++nextDetail);
    details.set(key, detail);
    router.push({ pathname: "/detail/[key]", params: { key } });
  }, []);
  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);
  const ask = useCallback((text: string) => {
    setPrompt({ id: Date.now(), text });
    router.navigate("/");
  }, []);
  if (!workspace)
    return splash({ error, retry: () => void refresh().catch((e) => setError(String(e))) });
  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        api,
        // Old screens read the section only to describe it to the agent; chat is the home tab.
        section: "chat",
        navigate,
        refresh,
        open,
        close,
        notify: setToast,
        ask,
      }}
    >
      <AgentWorkspaceProvider>
        <ComputerDraftProvider key={token}>
          <ThreadsProvider>
            {/* Headless renderers for the agent's tool calls; they draw nothing themselves. */}
            <WorkspaceTools />
            <ChatArtifactTools />
            <PromptContext.Provider value={prompt}>
              {children({ toast, clearToast: () => setToast(""), prompt })}
            </PromptContext.Provider>
          </ThreadsProvider>
        </ComputerDraftProvider>
      </AgentWorkspaceProvider>
    </WorkspaceContext.Provider>
  );
}

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { API_URL, checkSession, createSession, DEFAULT_API_URL, setApiUrl } from "../api";
import { loadSession, saveSession } from "../session-store";

interface SessionValue {
  token: string;
  /** False until the saved session has been checked at launch. */
  ready: boolean;
  busy: boolean;
  error: string;
  /** The server address shown in the sign-in form (the saved one, or the default). */
  server: string;
  connect: (accessKey: string | undefined, serverUrl?: string, quiet?: boolean) => Promise<void>;
  signOut: () => void;
}
const SessionContext = createContext<SessionValue | null>(null);
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession needs a SessionProvider");
  return value;
}

/** The device session: restores the saved one at launch, signs in, and signs out on a 401. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [server, setServer] = useState(DEFAULT_API_URL);
  const connect = useCallback(
    async (accessKey: string | undefined, serverUrl?: string, quiet = false) => {
      // The quiet keyless attempt runs behind the form, so a slow or wrong address never blocks it.
      if (!quiet) setBusy(true);
      setError("");
      try {
        if (serverUrl !== undefined) {
          setApiUrl(serverUrl);
          setServer(API_URL);
        }
        const session = await createSession(accessKey);
        await saveSession({ token: session.token, serverUrl: API_URL });
        setToken(session.token);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        // The keyless attempt at launch only works for local sample servers; a live server simply
        // shows the form instead of an error the person did not cause.
        if (!(quiet && /access key/i.test(message))) setError(message);
      } finally {
        if (!quiet) setBusy(false);
      }
    },
    [],
  );
  const signOut = useCallback(() => {
    setToken("");
    void saveSession({ serverUrl: API_URL });
  }, []);
  useEffect(() => {
    void (async () => {
      const saved = await loadSession();
      if (saved.serverUrl) {
        setApiUrl(saved.serverUrl);
        setServer(API_URL);
      }
      // Reuse the stored device session when the server still accepts it.
      if (saved.token && (await checkSession(saved.token))) {
        setToken(saved.token);
        setReady(true);
        return;
      }
      setReady(true);
      await connect(undefined, undefined, true);
    })();
  }, [connect]);
  return (
    <SessionContext.Provider value={{ token, ready, busy, error, server, connect, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}

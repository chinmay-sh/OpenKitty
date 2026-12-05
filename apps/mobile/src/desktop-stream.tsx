import { ExternalLink } from "lucide-react-native";
import { memo, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import BrowserConsole from "./BrowserConsole";
import { useWorkspace } from "./workspace";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Each URL request keeps the computer awake for 30 minutes; a visible stream repeats
// it every 2 minutes, for at most an hour.
const keepAwakeMs = 120000,
  keepAwakeLimitMs = 60 * 60000;

/** The live desktop stream URL of the running computer, kept fresh while shown. */
export function useDesktopStream(running: boolean) {
  const { api } = useWorkspace();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!running) return;
    let alive = true,
      loaded = false,
      retry: ReturnType<typeof setTimeout> | undefined,
      since = Date.now();
    const load = (force = false) => {
      if (!force && (AppState.currentState !== "active" || Date.now() - since > keepAwakeLimitMs))
        return;
      void api
        .request<{ url: string }>("/api/computer/desktop")
        .then((value) => {
          if (!alive) return;
          loaded = true;
          setUrl(value.url);
          setError("");
        })
        .catch((e) => {
          // A loaded stream survives a failed refresh; a first load shows the error and
          // retries shortly instead of waiting for the next refresh.
          if (!alive || loaded) return;
          setError(message(e));
          clearTimeout(retry);
          // Forced: until the first URL arrives, retry even while the app is hidden.
          retry = setTimeout(() => load(true), 5000);
        });
    };
    load(true);
    const interval = setInterval(load, keepAwakeMs);
    // Returning to the app (e.g. from the externally opened desktop) restarts the hour.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      since = Date.now();
      load();
    });
    return () => {
      alive = false;
      clearInterval(interval);
      clearTimeout(retry);
      subscription.remove();
    };
  }, [api, running]);
  return { url, error, setError };
}

/** Web embeds the stream; native opens it in the system browser. Memoized on its
 * props, so a parent re-render never remounts the VNC session. */
export const DesktopStream = memo(function DesktopStream({
  running,
  embed = true,
}: {
  running: boolean;
  /** False shows only the Open desktop button, also on web. */
  embed?: boolean;
}) {
  const embedded = embed && Platform.OS === "web";
  const { api } = useWorkspace();
  const c = usePalette();
  const { url, error, setError } = useDesktopStream(running && embedded);
  const [opening, setOpening] = useState(false);
  async function open() {
    setOpening(true);
    setError("");
    try {
      const target =
        embedded && url ? url : (await api.request<{ url: string }>("/api/computer/desktop")).url;
      await Linking.openURL(target);
    } catch (e) {
      setError(message(e));
    } finally {
      setOpening(false);
    }
  }
  return (
    <View className="gap-3">
      {!!error && (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      )}
      {embedded && !url && !error && <ActivityIndicator color={c.primary} />}
      {!!url && embed && Platform.OS === "web" && (
        <View className="overflow-hidden rounded-2xl border border-border bg-muted">
          <BrowserConsole url={url} title="Computer desktop" sandboxed />
        </View>
      )}
      {running && (!embedded || !!url) && (
        <Pressable
          accessibilityRole="button"
          disabled={opening}
          onPress={() => void open()}
          className={`min-h-12 flex-row items-center justify-center gap-2 rounded-xl px-4 active:opacity-80 ${
            Platform.OS !== "web" ? "bg-primary" : "bg-muted"
          } ${opening ? "opacity-50" : ""}`}
        >
          <ExternalLink
            size={18}
            color={Platform.OS !== "web" ? c.primaryForeground : c.foreground}
          />
          <Text
            className={`text-sm font-semibold ${
              Platform.OS !== "web" ? "text-primary-foreground" : "text-foreground"
            }`}
          >
            {opening ? "Opening…" : "Open desktop"}
          </Text>
        </Pressable>
      )}
    </View>
  );
});

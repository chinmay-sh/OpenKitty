import { Check, Globe2, Hand, RotateCw } from "lucide-react-native";
import { createContext, useContext, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, View } from "react-native";
import { z } from "zod";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import type { BrowserSession } from "../../../packages/domain/src";
import { useWorkspace } from "./workspace";

export const BrowserRunContext = createContext({ running: false, active: false });

const observationSchema = z.object({
  sessionId: z.string(),
  title: z.string(),
  url: z.url(),
});

function resultValue(result: unknown) {
  if (typeof result !== "string") return result;
  try {
    return JSON.parse(result);
  } catch {
    return undefined;
  }
}

function siteLabel(url: unknown) {
  if (typeof url !== "string") return "Opening a page";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Opening a page";
  }
}

/** A server tool result stays with the request that produced it, including on replay. */
export function BrowserToolCard({
  url,
  result,
  loading,
}: {
  url: unknown;
  result: unknown;
  loading: boolean;
}) {
  const c = usePalette();
  const { api, workspace, open } = useWorkspace();
  const { running, active } = useContext(BrowserRunContext);
  const working = loading && active;
  const value = resultValue(result);
  const observation = observationSchema.safeParse(value);
  const toolError = z.object({ error: z.string() }).safeParse(value);
  const sessionId = observation.success ? observation.data.sessionId : undefined;
  const current = workspace.browsers.find((browser) => browser.id === sessionId);
  const [browser, setBrowser] = useState<BrowserSession>();
  const [error, setError] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    async function connect() {
      setError("");
      setPreviewFailed(false);
      try {
        const session = await api.request<BrowserSession>(
          `/api/browsers/${encodeURIComponent(sessionId || "")}`,
        );
        if (active) setBrowser(session);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    }
    void connect();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void connect();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [api, sessionId, current?.updatedAt, retry]);

  const visited = observation.success ? observation.data : undefined;
  // A later turn can reuse the same browser. Never label that new page as an old source.
  const preview =
    browser?.status === "active" && browser.url === visited?.url && !previewFailed
      ? browser.previewUrl
      : undefined;
  const failure = toolError.success
    ? toolError.data.error
    : !loading && !visited
      ? "The browser did not return a page. Try your request again."
      : "";
  return (
    <View className="w-full max-w-[440px] gap-3 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <Globe2 size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text className="text-[15px] font-semibold text-foreground">Browser</Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {working
              ? "Reading the page…"
              : loading
                ? "Browsing paused"
                : failure
                  ? "Couldn’t read the page"
                  : siteLabel(visited?.url)}
          </Text>
        </View>
        {working ? (
          <ActivityIndicator size="small" color={c.primary} />
        ) : visited ? (
          <Check size={17} color={c.primary} accessibilityLabel="Page read" />
        ) : null}
      </View>
      {preview ? (
        <Image
          accessibilityLabel={`Browser preview: ${visited?.title}`}
          source={{ uri: api.url(preview) }}
          className="aspect-[1.7] w-full rounded-xl bg-muted"
          resizeMode="contain"
          onError={() => setPreviewFailed(true)}
        />
      ) : (
        <View className="gap-3 rounded-xl bg-muted p-4">
          <Text numberOfLines={2} className="text-sm font-medium text-foreground">
            {visited?.title || siteLabel(url)}
          </Text>
          {working ? (
            <View className="gap-2">
              {(["90%", "74%", "84%"] as const).map((width) => (
                <View key={width} style={{ width }} className="h-2 rounded bg-border" />
              ))}
            </View>
          ) : visited ? (
            <Text className="text-xs leading-4 text-muted-foreground">
              {browser && browser.url !== visited.url
                ? "Page visited. The browser has moved on."
                : browser?.status === "closed"
                  ? "Session saved. Take control to reopen it."
                  : browser?.status === "error"
                    ? "Session needs attention. Take control to reconnect."
                    : previewFailed
                      ? "Preview unavailable. You can still take control."
                      : "Connecting to the saved session…"}
            </Text>
          ) : null}
        </View>
      )}
      {failure || error ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{failure || error}</Text>
        </View>
      ) : null}
      {!loading && visited && (
        <Pressable
          accessibilityRole="button"
          disabled={!browser || running}
          onPress={() => browser && open({ type: "browser", browser })}
          className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80 ${!browser || running ? "opacity-50" : ""}`}
        >
          <Hand size={15} color={c.foreground} />
          <Text className="text-sm font-medium text-foreground">Take control</Text>
        </Pressable>
      )}
      {!!error && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setRetry((attempt) => attempt + 1)}
          className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
        >
          <RotateCw size={15} color={c.foreground} />
          <Text className="text-sm font-medium text-foreground">Reconnect preview</Text>
        </Pressable>
      )}
    </View>
  );
}

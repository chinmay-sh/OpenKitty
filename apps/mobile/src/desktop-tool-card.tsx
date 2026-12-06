import { Monitor, Play } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Image, Platform, Pressable, View } from "react-native";
import { z } from "zod";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import type { ComputerSnapshot } from "../../../packages/domain/src/computer";
import { useComputerDraft } from "./computer-drafts";
import { DesktopStream } from "./desktop-stream";
import { useWorkspace } from "./workspace";

const resultSchema = z.object({
  action: z.string().optional(),
  receiptId: z.string().optional(),
  error: z.string().optional(),
});
function parse(result: unknown) {
  if (typeof result !== "string") return undefined;
  try {
    const parsed = resultSchema.safeParse(JSON.parse(result));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** Chat card for the agent's use_desktop tool: the live desktop on web, the latest
 * screenshot on native, or an offline notice with Start when the computer is stopped. */
export function DesktopToolCard({
  result,
  live = false,
  loading,
}: {
  toolCallId: string;
  live?: boolean;
  result: unknown;
  loading: boolean;
}) {
  const c = usePalette();
  const { api, open } = useWorkspace();
  const [, setTab] = useComputerDraft("tab");
  const latest = live;
  const value = parse(result);
  const [snapshot, setSnapshot] = useState<ComputerSnapshot>();
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  // Older cards never ask for the stream, so a long thread mounts one VNC session.
  // Poll only the newest card, including changes from the Desktop tab and idle pauses.
  // `loading` re-checks after a step; `starting` prevents an older poll undoing Start.
  useEffect(() => {
    if (!latest || starting) return;
    let alive = true,
      pending = false;
    const refresh = async () => {
      if (pending || AppState.currentState !== "active") return;
      pending = true;
      try {
        const next = await api.request<ComputerSnapshot>("/api/computer");
        if (alive) {
          setSnapshot(next);
          setError("");
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      } finally {
        pending = false;
      }
    };
    void refresh();
    const watching = Platform.OS === "web" && snapshot?.status === "running";
    const interval = loading || watching ? setInterval(() => void refresh(), 5000) : undefined;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      alive = false;
      clearInterval(interval);
      subscription.remove();
    };
  }, [api, latest, loading, starting, snapshot?.status]);
  const running = snapshot?.status === "running";
  async function start() {
    setStarting(true);
    setError("");
    try {
      setSnapshot(await api.request<ComputerSnapshot>("/api/computer/start", {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  }
  return (
    <View className="w-full max-w-[640px] gap-3 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <Monitor size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text className="text-[15px] font-semibold text-foreground">Desktop</Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {loading
              ? "Using the desktop…"
              : value?.error
                ? "The desktop step failed"
                : (value?.action ?? "Desktop step")}
          </Text>
        </View>
        {loading && <ActivityIndicator size="small" color={c.primary} />}
      </View>
      {value?.error || error ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{value?.error || error}</Text>
        </View>
      ) : null}
      {latest && snapshot && !running ? (
        <View className="gap-2.5 rounded-xl bg-muted p-4">
          <Text className="text-xs leading-4 text-muted-foreground">
            The computer is offline. Start it to see the desktop; apps that were open are closed.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={starting}
            onPress={() => void start()}
            className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-primary py-3 active:opacity-80 ${starting ? "opacity-50" : ""}`}
          >
            <Play size={15} color={c.primaryForeground} />
            <Text className="text-sm font-semibold text-primary-foreground">
              {starting ? "Starting…" : "Start computer"}
            </Text>
          </Pressable>
        </View>
      ) : latest && running ? (
        Platform.OS === "web" ? (
          <DesktopStream running />
        ) : (
          <>
            {!!value?.receiptId && (
              <Image
                accessibilityLabel="Latest desktop screenshot"
                source={{
                  uri: api.url(`/api/computer/desktop/screenshot?receipt=${value.receiptId}`),
                  headers: { Authorization: `Bearer ${api.token}` },
                }}
                className="aspect-[1.6] w-full rounded-xl bg-muted"
                resizeMode="contain"
              />
            )}
            <DesktopStream running embed={false} />
          </>
        )
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setTab("Desktop");
          open({ type: "computer" });
        }}
        className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
      >
        <Monitor size={15} color={c.foreground} />
        <Text className="text-sm font-medium text-foreground">Open in Desktop tab</Text>
      </Pressable>
    </View>
  );
}

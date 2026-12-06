import { Globe2, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { useWorkspace } from "@/src/workspace";
import type { BrowserSession } from "../../../../../packages/domain/src";

/** One of the agent's browser sessions: a live preview and the way to take over. */
export function BrowserCard({
  browser,
  onDelete,
}: {
  browser: BrowserSession;
  /** Offers a Delete button next to the main action (the caller confirms first). */
  onDelete?: () => void;
}) {
  const { api, open } = useWorkspace();
  const c = usePalette();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [browser.previewUrl, browser.updatedAt]);
  const status =
    browser.status === "closed"
      ? "Session saved"
      : browser.status === "error"
        ? "Needs attention"
        : "Live";
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-3">
      <View className="flex-row items-center gap-3 px-1">
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-accent">
          <Globe2 size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text numberOfLines={1} className="text-[15px] font-semibold text-foreground">
            {browser.title || browser.url}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            {status} · {browser.url}
          </Text>
        </View>
      </View>
      {browser.previewUrl && browser.status === "active" && !failed ? (
        <Image
          accessibilityLabel={`Browser preview: ${browser.title}`}
          source={{ uri: api.url(browser.previewUrl) }}
          className="w-full rounded-xl bg-muted"
          style={{ aspectRatio: 1.6 }}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <View className="items-center gap-2 rounded-xl bg-muted p-6">
          <Globe2 size={26} color={c.mutedForeground} />
          <Text numberOfLines={2} className="text-center text-sm text-muted-foreground">
            {failed ? "Preview unavailable. Open the browser to reconnect." : browser.url}
          </Text>
        </View>
      )}
      <View className="flex-row gap-2">
        <Pressable
          accessibilityRole="button"
          onPress={() => open({ type: "browser", browser })}
          className="flex-1 items-center rounded-xl bg-primary py-3 active:opacity-80"
        >
          <Text className="text-sm font-semibold text-primary-foreground">
            {browser.status === "closed"
              ? "Reopen browser"
              : browser.status === "error"
                ? "Reconnect browser"
                : "Take control"}
          </Text>
        </Pressable>
        {onDelete && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete browser session ${browser.title || browser.url}`}
            onPress={onDelete}
            className="w-12 items-center justify-center rounded-xl bg-destructive/10 active:opacity-70"
          >
            <Trash2 size={17} color={c.destructive} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

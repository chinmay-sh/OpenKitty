import { Globe, Search } from "lucide-react-native";
import { useContext, useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import { z } from "zod";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { BrowserRunContext } from "./browser-tool-card";

/** The agent's web search, shown inside a chat reply: status and the sources it found. */

const resultSchema = z.object({
  results: z.array(z.object({ url: z.url({ protocol: /^https?$/ }), title: z.string().nullish() })),
  warnings: z.array(z.string()),
  truncated: z.boolean(),
});

export function SearchToolCard({ result, loading }: { result: unknown; loading: boolean }) {
  const c = usePalette();
  const { active } = useContext(BrowserRunContext);
  const [linkError, setLinkError] = useState("");
  let value = result;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = undefined;
    }
  }
  const error = z.object({ error: z.string() }).safeParse(value);
  const parsed = resultSchema.safeParse(value);
  const working = loading && active;
  const failure = error.success
    ? error.data.error
    : !loading && !parsed.success
      ? "Search did not return readable results."
      : "";
  const sources = parsed.success
    ? [...new Map(parsed.data.results.map((source) => [source.url, source])).values()]
    : [];
  const count = sources.length;
  return (
    <View className="w-full gap-2.5 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          {working ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <Search size={18} color={c.primary} />
          )}
        </View>
        <View className="flex-1">
          <Text numberOfLines={1} className="text-[15px] font-semibold text-foreground">
            {failure
              ? "Search failed"
              : working
                ? "Searching the web…"
                : loading
                  ? "Search stopped"
                  : count
                    ? `Found ${count} ${count === 1 ? "source" : "sources"}`
                    : "No sources found"}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            Web search
          </Text>
        </View>
      </View>
      {!loading && parsed.success && (
        <>
          {sources.map((source) => (
            <Pressable
              key={source.url}
              accessibilityRole="link"
              className="flex-row items-center gap-2.5 active:opacity-70"
              onPress={() => {
                setLinkError("");
                void Linking.openURL(source.url).catch(() =>
                  setLinkError("Could not open this source."),
                );
              }}
            >
              <View className="h-7 w-7 items-center justify-center rounded-lg bg-muted">
                <Globe size={14} color={c.mutedForeground} />
              </View>
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-medium text-foreground">
                  {source.title || source.url}
                </Text>
                <Text numberOfLines={1} className="text-xs text-muted-foreground">
                  {new URL(source.url).hostname}
                </Text>
              </View>
            </Pressable>
          ))}
          {parsed.data.truncated && (
            <Text className="text-xs text-muted-foreground">
              Some search results or excerpts were omitted.
            </Text>
          )}
          {[...new Set(parsed.data.warnings)].map((warning) => (
            <Text key={warning} className="text-xs text-muted-foreground">
              {warning}
            </Text>
          ))}
        </>
      )}
      {failure || linkError ? (
        <View accessibilityRole="alert">
          <Text className="text-xs leading-4 text-destructive">{failure || linkError}</Text>
        </View>
      ) : null}
    </View>
  );
}

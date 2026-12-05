import { ArrowDownToLine, Link2, Mail } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Linking, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Button, ButtonSpinner, ButtonText } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { useWorkspace } from "@/src/workspace";
import {
  RowHairline,
  type RowStagger,
  rowEntering,
  Section,
  tints,
  ValueRow,
} from "./settings-list";

function capabilityLabel(value: string) {
  const scope = value.split("/").at(-1) || value;
  const names: Record<string, string> = {
    "gmail.readonly": "Read Gmail",
    "gmail.send": "Send Gmail",
    "calendar.events.readonly": "Read calendar events",
    "calendar.calendarlist.readonly": "Read calendar list",
    "calendar.events": "Manage calendar events",
    "calendar.readonly": "Read calendars",
  };
  return names[scope] || scope;
}

/**
 * The Google connection, moved out of the ConnectionsScreen sheet into its own screen. The API
 * calls are unchanged: connect (read or write) via `/api/google/connect`, disconnect, and a
 * workspace refresh.
 */
export function GoogleConnection() {
  const { workspace: w, api, refresh, notify } = useWorkspace();
  const c = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function connect(capability: "read" | "write") {
    setBusy(true);
    setError("");
    try {
      const result = await api.request<{ url: string | null; connected?: boolean }>(
        "/api/google/connect",
        { capability },
      );
      if (result.url) {
        await Linking.openURL(result.url);
        notify("Finish connecting in your browser, then refresh your workspace.");
      } else {
        await refresh();
        notify("Local Google data is ready.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      await api.request("/api/google/disconnect", {});
      await refresh();
      notify("Google disconnected.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const google = w.connections.find((item) => item.id === "google");
  const connected = google?.status === "connected" || google?.status === "sample";
  const status =
    google?.account ??
    (connected ? (w.mode === "sample" ? "Local data" : "Connected") : "Not connected");
  return (
    <View className="gap-6">
      <Animated.View entering={FadeInDown.duration(380)}>
        <Text className="px-1 text-[15px] leading-6 text-muted-foreground">
          Bring Gmail and Google Calendar into your conversations. Choose read access, then enable
          sending and editing when you need it.
        </Text>
      </Animated.View>
      <Section title="Google account" delay={60}>
        <ValueRow icon={Mail} tint={tints.sky} label="Google" value={status} />
        <ChipsRow>
          {google?.capabilities.map((cap) => (
            <View key={cap} className="rounded-full bg-muted px-3 py-1.5">
              <Text className="text-[12px] font-semibold text-muted-foreground">
                {capabilityLabel(cap)}
              </Text>
            </View>
          ))}
          {!google?.capabilities.length && (
            <Text className="py-1 text-[13px] text-muted-foreground">
              No Google capabilities yet.
            </Text>
          )}
        </ChipsRow>
      </Section>
      <Animated.View entering={FadeInDown.delay(220).duration(420)} className="gap-3">
        <Button
          size="lg"
          className="h-12 rounded-xl"
          isDisabled={busy}
          onPress={() => void connect("read")}
        >
          {busy ? (
            <ButtonSpinner color={c.primaryForeground} />
          ) : (
            <Link2 size={16} color={c.primaryForeground} />
          )}
          <ButtonText className="text-base font-semibold">Connect Google</ButtonText>
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="h-12 rounded-xl"
          isDisabled={busy}
          onPress={() => void connect("write")}
        >
          <ButtonText className="text-base font-semibold">Enable sending & editing</ButtonText>
        </Button>
        {connected && (
          <Button
            variant="outline"
            size="lg"
            className="h-12 rounded-xl border-destructive"
            isDisabled={busy}
            onPress={() => void disconnect()}
          >
            {busy && <ButtonSpinner color={c.foreground} />}
            <ButtonText className="text-base font-semibold text-destructive">
              Disconnect Google
            </ButtonText>
          </Button>
        )}
        <Button
          variant="ghost"
          size="lg"
          className="h-12 rounded-xl"
          isDisabled={busy}
          onPress={() => void refresh().catch((e) => setError(String(e)))}
        >
          {busy ? (
            <ButtonSpinner color={c.foreground} />
          ) : (
            <ArrowDownToLine size={16} color={c.foreground} />
          )}
          <ButtonText className="text-base font-semibold">Refresh connections</ButtonText>
        </Button>
      </Animated.View>
      {!!error && (
        <Text accessibilityRole="alert" className="px-1 text-sm leading-5 text-destructive">
          {error}
        </Text>
      )}
    </View>
  );
}

function ChipsRow({ children, ...stagger }: RowStagger & { children: ReactNode }) {
  return (
    <Animated.View entering={rowEntering(stagger)}>
      <View className="flex-row flex-wrap gap-1.5 px-3.5 py-3.5">{children}</View>
      {!stagger.last && <RowHairline inset={14} />}
    </Animated.View>
  );
}

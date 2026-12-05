import { Mail, Search } from "lucide-react-native";
import { useContext } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { z } from "zod";
import { BrowserRunContext } from "./browser-tool-card";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import { useWorkspace } from "./workspace";

/** The agent's mail lookups inside a chat reply: inbox counts and the email it read. */

const messageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  sender: z.string(),
  from: z.string(),
  to: z.array(z.string()),
  subject: z.string(),
  body: z.string(),
  date: z.string(),
  unread: z.boolean(),
  label: z.string(),
  attachments: z.array(z.string()),
});

export function MailToolCard({
  result,
  loading,
  search = false,
}: {
  result: unknown;
  loading: boolean;
  search?: boolean;
}) {
  const c = usePalette();
  const { open } = useWorkspace();
  const { active } = useContext(BrowserRunContext);
  let value = result;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = undefined;
    }
  }
  const error = z.object({ error: z.string() }).safeParse(value);
  if (error.success)
    return (
      <View accessibilityRole="alert" className="p-3.5">
        <Text className="text-sm leading-5 text-destructive">{error.data.error}</Text>
      </View>
    );
  if (loading)
    return (
      <View className="flex-row items-center gap-2.5 p-3.5">
        {active ? (
          <ActivityIndicator size="small" color={c.primary} />
        ) : (
          <Mail size={16} color={c.mutedForeground} />
        )}
        <Text className="text-sm text-muted-foreground">
          {!active ? "Mail reading paused" : search ? "Checking your inbox…" : "Reading the email…"}
        </Text>
      </View>
    );
  if (search) {
    const parsed = z
      .object({ matches: z.array(z.object({ id: z.string() })), truncated: z.boolean() })
      .safeParse(value);
    if (!parsed.success)
      return (
        <View accessibilityRole="alert" className="p-3.5">
          <Text className="text-sm leading-5 text-destructive">
            The mailbox did not return readable results.
          </Text>
        </View>
      );
    const count = parsed.data.matches.length;
    return (
      <View className="flex-row items-center gap-2 p-3">
        <Search size={16} color={c.mutedForeground} />
        <Text className="text-sm text-muted-foreground">
          {count
            ? `Found ${parsed.data.truncated ? "at least " : ""}${count} ${count === 1 ? "email" : "emails"}`
            : "No matching emails"}
        </Text>
      </View>
    );
  }
  const parsed = z
    .object({ messages: z.array(messageSchema), truncated: z.boolean() })
    .safeParse(value);
  if (!parsed.success)
    return (
      <View accessibilityRole="alert" className="p-3.5">
        <Text className="text-sm leading-5 text-destructive">
          The email could not be displayed.
        </Text>
      </View>
    );
  const message = parsed.data.messages.at(-1);
  if (!message)
    return <Text className="p-3.5 text-sm text-muted-foreground">No messages in this thread.</Text>;
  return (
    <View className="w-full gap-2.5 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-center gap-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent">
          <Mail size={18} color={c.primary} />
        </View>
        <View className="flex-1">
          <Text numberOfLines={1} className="text-[15px] font-semibold text-foreground">
            {message.sender}
          </Text>
          <Text numberOfLines={1} className="text-xs text-muted-foreground">
            Email ·{" "}
            {parsed.data.messages.length === 1
              ? "1 message"
              : `${parsed.data.messages.length} messages`}
          </Text>
        </View>
      </View>
      <Text className="text-base font-semibold text-foreground">{message.subject}</Text>
      <Text numberOfLines={3} className="text-sm leading-5 text-muted-foreground">
        {message.body}
      </Text>
      {parsed.data.truncated && (
        <Text className="text-xs text-muted-foreground">Showing an excerpt of this thread.</Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() => open({ type: "mail", mail: message })}
        className="flex-row items-center gap-2 self-start rounded-xl bg-muted px-3.5 py-2.5 active:opacity-80"
      >
        <Mail size={15} color={c.foreground} />
        <Text className="text-sm font-medium text-foreground">Open email</Text>
      </Pressable>
    </View>
  );
}

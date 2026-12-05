import { useCopilotKit } from "@copilotkit/react-native/headless";
import { router, Stack } from "expo-router";
import {
  Archive,
  ArchiveRestore,
  Check,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Page } from "@/components/app/page";
import {
  Actionsheet,
  ActionsheetBackdrop,
  ActionsheetContent,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
  ActionsheetItem,
  ActionsheetItemText,
} from "@/components/ui/actionsheet";
import { Input, InputField } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useFuseThread, useLocalThreads } from "@/src/state/threads";
import { usePalette } from "@/src/theme/palette";
import { ErrorNotice } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";

type Pending =
  | { kind: "menu"; id: string; name: string; archived: boolean }
  | { kind: "rename"; id: string; name: string }
  | { kind: "delete"; id: string; name: string }
  | { kind: "clear" };

/** All conversations: the main chat, pinned, and side chats you can rename, archive or delete. */
export default function ChatsScreen() {
  const {
    enabled,
    selection,
    visited,
    mainId,
    loading,
    error: mainError,
    retry,
    select,
    start,
    forget,
  } = useFuseThread();
  const { api } = useWorkspace();
  const { copilotkit } = useCopilotKit();
  const c = usePalette();
  const threads = useLocalThreads(api, enabled, 20);
  const [archived, setArchived] = useState(false);
  const [pending, setPending] = useState<Pending>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function run(action: () => Promise<void>) {
    setError("");
    setPending(undefined);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  /**
   * Picking a chat opens it. Going back reuses the existing tabs (the Chats screen is pushed from
   * the chat header); never mount a second copy of them, or two chat views would register the
   * same conversation with CopilotKit, which throws.
   */
  function toChat() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }
  function openChat(id: string, existing = true) {
    // Leave first, then switch: changing the selection re-renders the navigator, and a back
    // request made in the same moment was being dropped (the chat ticked but stayed here).
    toChat();
    setTimeout(() => select({ id, existing }), 0);
  }
  const saved = threads.threads.filter((t) => t.id !== mainId && t.archived === archived);
  // Chats started in this app but not saved on the server yet.
  const unsaved = archived
    ? []
    : visited.filter((v) => v.id !== mainId && !threads.threads.some((t) => t.id === v.id));
  return (
    <Page>
      <Stack.Screen
        options={{
          title: "Chats",
          headerRight: enabled
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="New side chat"
                  hitSlop={8}
                  onPress={() => {
                    toChat();
                    setTimeout(start, 0);
                  }}
                  className="h-10 flex-row items-center gap-1 rounded-full bg-primary px-3.5"
                >
                  <Plus size={16} color={c.primaryForeground} />
                  <Text className="text-sm font-semibold text-primary-foreground">New</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <View className="gap-5">
        <ErrorNotice error={error || mainError} />
        {!enabled ? (
          <Row
            title="Main chat"
            detail="Saved in this workspace"
            pinned
            selected
            onPress={toChat}
          />
        ) : loading ? (
          mainError ? (
            <Pressable onPress={retry} className="self-start rounded-full bg-muted px-4 py-2">
              <Text className="text-sm font-medium text-foreground">Retry main chat</Text>
            </Pressable>
          ) : (
            <ActivityIndicator color={c.primary} />
          )
        ) : (
          <>
            <View className="overflow-hidden rounded-2xl border border-border bg-card">
              <Row
                title="Main chat"
                detail={notice || "Your ongoing conversation"}
                pinned
                selected={selection.id === mainId}
                onPress={() => openChat(mainId)}
                onMore={() => setPending({ kind: "clear" })}
                moreLabel="Main chat options"
              />
            </View>

            <View className="gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="ml-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Side chats
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setArchived(!archived)}
                  className="rounded-full bg-muted px-3 py-1.5"
                >
                  <Text className="text-xs font-medium text-foreground">
                    {archived ? "Show active" : "Archived"}
                  </Text>
                </Pressable>
              </View>
              {threads.isLoading && <ActivityIndicator color={c.primary} />}
              <ErrorNotice error={threads.error?.message} />
              {(saved.length > 0 || unsaved.length > 0) && (
                <View className="overflow-hidden rounded-2xl border border-border bg-card">
                  {unsaved.map((item, index) => (
                    <Row
                      key={item.id}
                      title={`Side chat ${index + 1}`}
                      detail="New conversation"
                      selected={selection.id === item.id}
                      divider={index > 0}
                      onPress={() => openChat(item.id, item.existing)}
                    />
                  ))}
                  {saved.map((thread, index) => (
                    <Row
                      key={thread.id}
                      title={thread.name || "Untitled conversation"}
                      selected={selection.id === thread.id}
                      divider={index > 0 || unsaved.length > 0}
                      onPress={() => openChat(thread.id)}
                      moreLabel={`Options for ${thread.name || "Untitled conversation"}`}
                      onMore={() =>
                        setPending({
                          kind: "menu",
                          id: thread.id,
                          name: thread.name || "Untitled conversation",
                          archived: !!thread.archived,
                        })
                      }
                    />
                  ))}
                </View>
              )}
              {!threads.isLoading && !threads.error && !saved.length && !unsaved.length && (
                <Text className="px-1 text-sm leading-5 text-muted-foreground">
                  {archived
                    ? "No archived conversations."
                    : "Start a side chat to keep a separate topic. Your main chat is always here, and your agent's memory is shared."}
                </Text>
              )}
              <ErrorNotice error={threads.fetchMoreError?.message} />
              {threads.hasMoreThreads && (
                <Pressable
                  accessibilityRole="button"
                  disabled={threads.isFetchingMoreThreads}
                  onPress={threads.fetchMoreThreads}
                  className="items-center rounded-2xl bg-muted py-3"
                >
                  {threads.isFetchingMoreThreads ? (
                    <ActivityIndicator color={c.primary} />
                  ) : (
                    <Text className="text-sm font-medium text-foreground">Load more</Text>
                  )}
                </Pressable>
              )}
            </View>
          </>
        )}
      </View>

      <Actionsheet isOpen={pending?.kind === "menu"} onClose={() => setPending(undefined)}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          {pending?.kind === "menu" && (
            <>
              <ActionsheetItem
                onPress={() => {
                  setName(pending.name);
                  setPending({ kind: "rename", id: pending.id, name: pending.name });
                }}
              >
                <Pencil size={18} color={c.foreground} />
                <ActionsheetItemText>Rename</ActionsheetItemText>
              </ActionsheetItem>
              <ActionsheetItem
                onPress={() => {
                  const { id, archived: isArchived } = pending;
                  void run(() =>
                    isArchived ? threads.unarchiveThread(id) : threads.archiveThread(id),
                  );
                }}
              >
                {pending.archived ? (
                  <ArchiveRestore size={18} color={c.foreground} />
                ) : (
                  <Archive size={18} color={c.foreground} />
                )}
                <ActionsheetItemText>
                  {pending.archived ? "Restore" : "Archive"}
                </ActionsheetItemText>
              </ActionsheetItem>
              <ActionsheetItem
                onPress={() => setPending({ kind: "delete", id: pending.id, name: pending.name })}
              >
                <Trash2 size={18} color={c.destructive} />
                <ActionsheetItemText className="text-destructive">Delete</ActionsheetItemText>
              </ActionsheetItem>
            </>
          )}
        </ActionsheetContent>
      </Actionsheet>

      <ConfirmDialog
        open={pending?.kind === "rename"}
        title="Rename conversation"
        confirm="Save"
        destructive={false}
        onCancel={() => setPending(undefined)}
        onConfirm={() => {
          if (pending?.kind !== "rename" || !name.trim()) return;
          const { id } = pending;
          void run(() => threads.renameThread(id, name.trim()));
        }}
      >
        <Input className="mt-3 h-12 rounded-xl">
          <InputField
            value={name}
            onChangeText={setName}
            placeholder="Conversation name"
            autoFocus
          />
        </Input>
      </ConfirmDialog>

      <ConfirmDialog
        open={pending?.kind === "delete"}
        title="Delete this conversation?"
        detail={
          pending?.kind === "delete"
            ? `"${pending.name}" and its messages will be deleted. This can't be undone.`
            : undefined
        }
        confirm="Delete"
        onCancel={() => setPending(undefined)}
        onConfirm={() => {
          if (pending?.kind !== "delete") return;
          const { id } = pending;
          void run(async () => {
            await threads.deleteThread(id);
            forget(id);
          });
        }}
      />

      <ConfirmDialog
        open={pending?.kind === "clear"}
        title="Clear the main chat?"
        detail="This removes its messages only. Saved memory, tasks and files stay."
        confirm="Clear messages"
        onCancel={() => setPending(undefined)}
        onConfirm={() =>
          void run(async () => {
            await api.request(`/api/threads/${mainId}/clear`, {});
            // The open chat keeps its messages in memory; empty it to match the server.
            copilotkit.getAgent(`openfuse-${mainId}`)?.setMessages([]);
            setNotice("Messages cleared");
          })
        }
      />
    </Page>
  );
}

function Row({
  title,
  detail,
  pinned,
  selected,
  divider,
  onPress,
  onMore,
  moreLabel,
}: {
  title: string;
  detail?: string;
  pinned?: boolean;
  selected?: boolean;
  divider?: boolean;
  onPress: () => void;
  onMore?: () => void;
  moreLabel?: string;
}) {
  const c = usePalette();
  return (
    <View className={divider ? "border-t border-border" : ""}>
      <View className="flex-row items-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${title}`}
          accessibilityState={{ selected }}
          onPress={onPress}
          className="flex-1 flex-row items-center gap-3 px-4 py-3.5 active:bg-muted"
        >
          <View
            className={`h-9 w-9 items-center justify-center rounded-xl ${pinned ? "bg-warm" : "bg-accent"}`}
          >
            {pinned ? (
              <Star size={17} color={c.warmForeground} />
            ) : (
              <MessageCircle size={17} color={c.primary} />
            )}
          </View>
          <View className="flex-1">
            <Text numberOfLines={1} className="text-[15px] font-medium text-foreground">
              {title}
            </Text>
            {!!detail && (
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {detail}
              </Text>
            )}
          </View>
          {selected && <Check size={18} color={c.primary} />}
        </Pressable>
        {!!onMore && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={moreLabel}
            onPress={onMore}
            hitSlop={6}
            className="mr-2 h-10 w-10 items-center justify-center rounded-full active:bg-muted"
          >
            <MoreHorizontal size={18} color={c.mutedForeground} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

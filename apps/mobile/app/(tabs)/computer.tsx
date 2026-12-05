import { router } from "expo-router";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  Globe2,
  Monitor,
  Plus,
  RefreshCw,
  Terminal,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, View } from "react-native";
import { BrowserCard } from "@/components/app/computer/browser-card";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Page } from "@/components/app/page";
import { Input, InputField } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { browserAddress } from "@/src/browser-address";
import { useComputerDraft } from "@/src/computer-drafts";
import { LinuxWorkspace } from "@/src/computer-workspace";
import { usePalette } from "@/src/theme/palette";
import { ErrorNotice } from "@/src/ui";
import { useWorkspace } from "@/src/workspace";
import type { BrowserSession } from "../../../../packages/domain/src";
import type { ComputerSnapshot } from "../../../../packages/domain/src/computer";

const tabIcons = { Browser: Globe2, Desktop: Monitor, Terminal, Files: FolderOpen } as const;

/** The agent's computer: its browser sessions, desktop, terminal and files, in one tab. */
export default function ComputerTab() {
  const { workspace, api, refresh, open } = useWorkspace();
  const c = usePalette();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useComputerDraft("tab");
  // Unknown until the first snapshot, so a remembered Desktop tab survives reopening.
  const [desktop, setDesktop] = useState<boolean>();
  const onSnapshot = useCallback((snapshot: ComputerSnapshot) => {
    // A transient provider error keeps the last known state instead of closing the tab.
    if (snapshot.status !== "error")
      setDesktop(snapshot.provider === "e2b-desktop" && snapshot.status === "running");
  }, []);
  // A remembered Desktop tab falls back to Terminal while the desktop is off; the draft keeps
  // "Desktop", so the tab returns by itself once the computer runs again.
  const shown = desktop === false && tab === "Desktop" ? "Terminal" : tab;
  const tabs = desktop
    ? (["Browser", "Desktop", "Terminal", "Files"] as const)
    : (["Browser", "Terminal", "Files"] as const);
  const available = workspace.connections.some(
    (conn) => conn.id === "browser" && conn.status === "connected",
  );
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => {
      if (AppState.currentState !== "active") return;
      void refresh().catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refresh]);
  async function openSession() {
    if (busy || !url.trim()) return;
    setBusy(true);
    setError("");
    try {
      const browser = await api.request<BrowserSession>("/api/browsers", {
        url: browserAddress(url),
      });
      await refresh();
      setUrl("");
      open({ type: "browser", browser });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const browsers = [...workspace.browsers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const live = browsers.filter((b) => b.status !== "closed");
  const saved = browsers.filter((b) => b.status === "closed");
  const [showSaved, setShowSaved] = useState(false);
  const [deleting, setDeleting] = useState<BrowserSession>();
  async function removeSession(browser: BrowserSession) {
    setDeleting(undefined);
    setError("");
    try {
      await api.request(`/api/browsers/${browser.id}`, undefined, "DELETE");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Page title="Computer">
      <View className="gap-5">
        <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent">
            <Monitor size={20} color={c.primary} />
          </View>
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <View className={`h-2 w-2 rounded-full ${available ? "bg-success" : "bg-border"}`} />
              <Text className="text-[15px] font-semibold text-foreground">
                {available ? "Online" : "Offline"}
              </Text>
            </View>
            <Text className="text-sm text-muted-foreground">
              {available
                ? "Your agent works here. Step in whenever you need."
                : "Start the browser worker to connect this computer."}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh computer"
            hitSlop={6}
            onPress={() =>
              void refresh()
                .then(() => setError(""))
                .catch((e) => setError(String(e)))
            }
            className="h-10 w-10 items-center justify-center rounded-full active:bg-muted"
          >
            <RefreshCw size={18} color={c.mutedForeground} />
          </Pressable>
        </View>

        <View accessibilityRole="tablist" className="flex-row rounded-xl bg-muted p-1">
          {tabs.map((item) => {
            const Icon = tabIcons[item];
            const selected = shown === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setTab(item)}
                className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg py-2 ${selected ? "bg-card" : ""}`}
              >
                <Icon size={15} color={selected ? c.foreground : c.mutedForeground} />
                <Text
                  className={`text-sm ${selected ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                >
                  {item}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ErrorNotice error={error} />

        {/* Kept mounted (hidden on Browser) so a running command and its output survive tab switches. */}
        <View style={{ display: shown === "Browser" ? "none" : "flex" }}>
          <LinuxWorkspace tab={shown === "Browser" ? "Terminal" : shown} onSnapshot={onSnapshot} />
        </View>

        {shown === "Browser" && (
          <View className="gap-4">
            <View className="gap-2">
              <Text className="text-sm font-medium text-foreground">Open a website</Text>
              <View className="flex-row items-center gap-2">
                <Input className="h-12 flex-1 rounded-xl">
                  <InputField
                    value={url}
                    onChangeText={setUrl}
                    placeholder="example.com"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    returnKeyType="go"
                    onSubmitEditing={() => void openSession()}
                  />
                </Input>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open a browser session"
                  disabled={!available || !url.trim() || busy}
                  onPress={() => void openSession()}
                  className={`h-12 w-12 items-center justify-center rounded-xl bg-primary ${!available || !url.trim() ? "opacity-40" : "active:opacity-80"}`}
                >
                  {busy ? (
                    <ActivityIndicator color={c.primaryForeground} />
                  ) : (
                    <Plus size={20} color={c.primaryForeground} />
                  )}
                </Pressable>
              </View>
            </View>
            {live.map((browser) => (
              <BrowserCard
                key={browser.id}
                browser={browser}
                onDelete={() => setDeleting(browser)}
              />
            ))}
            {saved.length > 0 && (
              <View className="gap-3">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSaved }}
                  onPress={() => setShowSaved(!showSaved)}
                  className="flex-row items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5 active:opacity-80"
                >
                  <View>
                    <Text className="text-[15px] font-medium text-foreground">
                      Saved sessions · {saved.length}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      Closed, with their logins kept. Unused ones are cleared after two weeks.
                    </Text>
                  </View>
                  {showSaved ? (
                    <ChevronDown size={18} color={c.mutedForeground} />
                  ) : (
                    <ChevronRight size={18} color={c.mutedForeground} />
                  )}
                </Pressable>
                {showSaved &&
                  saved.map((browser) => (
                    <BrowserCard
                      key={browser.id}
                      browser={browser}
                      onDelete={() => setDeleting(browser)}
                    />
                  ))}
              </View>
            )}
            <Text className="text-sm leading-5 text-muted-foreground">
              {browsers.length
                ? "Each chat has its own browser. Sessions keep their logins and downloads, and close after 30 idle minutes."
                : "Open a page here or ask your agent to research something. Its browsing sessions will appear here."}
            </Text>
          </View>
        )}

        {shown === "Files" && (
          <View className="gap-3">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Documents
            </Text>
            {workspace.files.map((file) => (
              <Pressable
                key={file.id}
                accessibilityRole="button"
                onPress={() => open({ type: "file", file })}
                className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-80"
              >
                <FileText size={18} color={c.primary} />
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-[15px] font-medium text-foreground">
                    {file.name}
                  </Text>
                  <Text className="text-xs text-muted-foreground">
                    {file.pageCount} pages · PDF
                  </Text>
                </View>
                <ChevronRight size={18} color={c.mutedForeground} />
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/files")}
              className="flex-row items-center justify-center gap-2 rounded-2xl border border-dashed border-border py-3.5 active:opacity-70"
            >
              <Plus size={16} color={c.foreground} />
              <Text className="text-sm font-medium text-foreground">Import a document</Text>
            </Pressable>
          </View>
        )}
      </View>
      <ConfirmDialog
        open={!!deleting}
        title="Delete this browser session?"
        detail="Its logins, cookies and downloads are removed. Saved PDFs you imported stay in Documents."
        confirm="Delete"
        onCancel={() => setDeleting(undefined)}
        onConfirm={() => deleting && void removeSession(deleting)}
      />
    </Page>
  );
}

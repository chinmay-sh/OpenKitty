import type { LucideIcon } from "lucide-react-native";
import {
  ArrowLeft,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Monitor,
  Play,
  Power,
  RefreshCw,
  Save,
  Terminal,
  Upload,
} from "lucide-react-native";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { Text } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import type { Artifact } from "../../../packages/domain/src";
import type {
  ComputerCommand,
  ComputerDirectory,
  ComputerSnapshot,
} from "../../../packages/domain/src/computer";
import { useComputerDraft } from "./computer-drafts";
import { DesktopStream } from "./desktop-stream";
import { timeLabel } from "./ui";
import { useWorkspace } from "./workspace";

const mono = Platform.select({ android: "monospace", ios: "Menlo", default: "monospace" });
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Btn({
  children,
  icon: Icon,
  primary,
  small,
  busy,
  disabled,
  onPress,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  primary?: boolean;
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  const off = disabled || busy;
  const color = primary ? c.primaryForeground : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-xl px-4 active:opacity-80 ${
        primary ? "bg-primary" : "bg-muted"
      } ${small ? "min-h-11" : "min-h-12"} ${off ? "opacity-50" : ""}`}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        Icon && <Icon size={18} color={color} />
      )}
      <Text
        className={`text-sm font-semibold ${primary ? "text-primary-foreground" : "text-foreground"}`}
      >
        {children}
      </Text>
    </Pressable>
  );
}

function Field({
  label,
  mono: useMono,
  tall,
  ...props
}: TextInputProps & { label: string; mono?: boolean; tall?: number }) {
  const c = usePalette();
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-medium text-muted-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.mutedForeground}
        className={`rounded-xl border border-input bg-card px-3.5 text-foreground ${
          props.multiline ? "py-3" : "h-12"
        }`}
        style={[
          useMono ? { fontFamily: mono } : null,
          tall ? { minHeight: tall, textAlignVertical: "top" } : null,
        ]}
        {...props}
      />
    </View>
  );
}

function ErrorText({ error }: { error: string }) {
  return error ? (
    <Text accessibilityRole="alert" className="text-sm text-destructive">
      {error}
    </Text>
  ) : null;
}

function EmptyState({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
}) {
  const c = usePalette();
  return (
    <View className="items-center gap-2 rounded-2xl bg-muted p-6">
      <Icon size={26} color={c.mutedForeground} />
      <Text className="text-center text-[15px] font-semibold text-foreground">{title}</Text>
      <Text className="text-center text-sm text-muted-foreground">{detail}</Text>
    </View>
  );
}

function Row({
  icon: Icon,
  title,
  detail,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 active:opacity-80"
    >
      <Icon size={20} color={c.mutedForeground} />
      <View className="flex-1">
        <Text numberOfLines={1} className="text-[15px] text-foreground">
          {title}
        </Text>
        {!!detail && <Text className="text-xs text-muted-foreground">{detail}</Text>}
      </View>
    </Pressable>
  );
}

export function LinuxWorkspace({
  tab,
  onSnapshot,
}: {
  tab: "Terminal" | "Files" | "Desktop";
  onSnapshot?: (snapshot: ComputerSnapshot) => void;
}) {
  const { api } = useWorkspace();
  const c = usePalette();
  const [snapshot, setSnapshot] = useState<ComputerSnapshot>();
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [command, setCommand] = useComputerDraft("command");
  const [cwd, setCwd] = useComputerDraft("cwd");
  const [executing, setExecuting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [editingCommand, setEditingCommand] = useState(false);
  const version = useRef(0);
  const polling = useRef(false);
  const mutations = useRef(0);
  const refresh = useCallback(async () => {
    if (polling.current || mutations.current) return;
    polling.current = true;
    const request = ++version.current;
    try {
      const next = await api.request<ComputerSnapshot>("/api/computer");
      if (request === version.current) {
        setSnapshot(next);
        setConnectionError("");
      }
    } catch (e) {
      if (request === version.current) setConnectionError(message(e));
    } finally {
      polling.current = false;
    }
  }, [api]);
  useEffect(() => {
    const poll = () => {
      if (AppState.currentState !== "active") return;
      void refresh();
    };
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") poll();
    });
    const watching = tab === "Desktop" && Platform.OS === "web" && snapshot?.status === "running";
    const active =
      executing || busy || snapshot?.commands.some((item) => item.status === "running");
    const interval = watching || active ? setInterval(poll, 5000) : undefined;
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [
    refresh,
    tab,
    executing,
    busy,
    snapshot?.status,
    snapshot?.commands.some((item) => item.status === "running"),
  ]);

  useEffect(
    () => () => {
      version.current++;
    },
    [refresh],
  );

  async function control(action: "start" | "stop") {
    if (busy) return;
    setBusy(true);
    setError("");
    mutations.current++;
    const operation = ++version.current;
    try {
      const next = await api.request<ComputerSnapshot>(`/api/computer/${action}`, {});
      if (operation === version.current) setSnapshot(next);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      mutations.current--;
      void refresh();
    }
  }
  async function run() {
    if (!command.trim() || executing || busy) return;
    const sent = command;
    setExecuting(true);
    setError("");
    mutations.current++;
    const operation = ++version.current;
    try {
      const result = await api.request<ComputerCommand>("/api/computer/commands", {
        command: sent,
        cwd,
      });
      if (operation === version.current)
        setSnapshot((current) =>
          current
            ? {
                ...current,
                commands: [result, ...current.commands.filter((item) => item.id !== result.id)],
              }
            : current,
        );
      setCommand((current) => (current === sent ? "" : current));
      setEditingCommand(false);
    } catch (e) {
      setError(message(e));
    } finally {
      setExecuting(false);
      mutations.current--;
      void refresh();
    }
  }
  useEffect(() => {
    if (snapshot) onSnapshot?.(snapshot);
  }, [snapshot, onSnapshot]);
  const running = snapshot?.status === "running";
  const commandRunning = executing || snapshot?.commands.some((item) => item.status === "running");
  const retryRefresh = () =>
    void refresh()
      .then(() => setError(""))
      .catch((e) => setError(message(e)));
  return (
    <View className="gap-4">
      <View className="gap-3 rounded-2xl border border-border bg-card p-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent">
            <Terminal size={20} color={c.primary} />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-semibold text-foreground">Your Linux workspace</Text>
            <Text className="text-sm text-muted-foreground">
              {running
                ? "Running · files persist when stopped"
                : snapshot?.status === "stopped"
                  ? "Stopped · your files are saved"
                  : snapshot?.status === "unconfigured"
                    ? "Set up the computer to get started"
                    : snapshot?.status === "error"
                      ? "Connection needs attention"
                      : "Connecting…"}
            </Text>
          </View>
          {!snapshot && !error && <ActivityIndicator color={c.primary} />}
        </View>
        {!!snapshot?.message && (
          <Text className="text-xs text-muted-foreground">{snapshot.message}</Text>
        )}
        {snapshot?.enabled && (
          <View className="flex-row flex-wrap gap-2">
            {running ? (
              <Btn icon={Power} busy={busy} onPress={() => void control("stop")}>
                Stop computer
              </Btn>
            ) : (
              <Btn primary icon={Play} busy={busy} onPress={() => void control("start")}>
                Start computer
              </Btn>
            )}
            <Btn icon={RefreshCw} disabled={busy} onPress={retryRefresh}>
              Refresh
            </Btn>
          </View>
        )}
      </View>
      <ErrorText error={error || connectionError} />
      {!snapshot && !!(error || connectionError) && (
        <Btn onPress={retryRefresh}>Retry connection</Btn>
      )}
      {snapshot?.enabled && (
        <>
          <View style={{ display: tab === "Terminal" ? "flex" : "none", gap: 16 }}>
            {editingCommand || command.length > 0 || snapshot.commands.length === 0 ? (
              <View className="gap-3 rounded-2xl border border-border bg-card p-4">
                <Field
                  label="Working directory"
                  value={cwd}
                  onChangeText={setCwd}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
                <Field
                  label="Command"
                  value={command}
                  onChangeText={setCommand}
                  placeholder="pwd"
                  multiline
                  maxLength={16000}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  smartInsertDelete={false}
                  keyboardType="ascii-capable"
                  mono
                  tall={80}
                />
                {/[‘’“”]/.test(command) && (
                  <Btn
                    small
                    onPress={() =>
                      setCommand((text) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'))
                    }
                  >
                    Use straight quotes
                  </Btn>
                )}
                <Btn
                  primary
                  icon={Play}
                  busy={!!commandRunning}
                  disabled={!running || !command.trim() || busy}
                  onPress={() => void run()}
                >
                  Run command
                </Btn>
                <Text className="text-xs leading-[18px] text-muted-foreground">
                  {snapshot.network === "enabled"
                    ? snapshot.provider === "e2b-desktop"
                      ? "Runs on your computer with internet access. Start GUI apps with >/dev/null 2>&1 & to open them on the Desktop tab."
                      : "Runs on your computer with full internet access."
                    : snapshot.network === "allowlist"
                      ? "Runs on your computer. Internet is limited to GitHub, PyPI, npm and hosts you allowed."
                      : "Runs on your computer. Network access is off. Use Browser for the web."}
                </Text>
              </View>
            ) : (
              <Btn
                primary
                icon={Terminal}
                disabled={!running || busy || !!commandRunning}
                onPress={() => setEditingCommand(true)}
              >
                New command
              </Btn>
            )}
            {!!commandRunning && (
              <Text className="text-sm text-muted-foreground">
                Working… The result will appear here. Stop the computer to end running commands.
              </Text>
            )}
            {snapshot.commands.length === 0 ? (
              <EmptyState
                icon={Terminal}
                title="Ready for your first command"
                detail="Run scripts, work with files, or ask your agent to create something here."
              />
            ) : (
              [...snapshot.commands]
                .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
                .slice(0, showHistory ? undefined : 5)
                .map((run) => <CommandReceipt key={run.id} run={run} />)
            )}
            {snapshot.commands.length > 5 && (
              <Btn small onPress={() => setShowHistory(!showHistory)}>
                {showHistory ? "Show recent commands" : "Earlier commands"}
              </Btn>
            )}
          </View>
          <View style={{ display: tab === "Files" ? "flex" : "none" }}>
            <ComputerFiles running={!!running} active={tab === "Files"} />
          </View>
          {snapshot.provider === "e2b-desktop" && tab === "Desktop" && (
            <ComputerDesktop running={!!running} />
          )}
        </>
      )}
    </View>
  );
}

// Live view of the computer's desktop, shared with the chat's desktop card.
function ComputerDesktop({ running }: { running: boolean }) {
  if (!running)
    return (
      <EmptyState
        icon={Monitor}
        title="Desktop is off"
        detail="Start the computer to see and control its desktop."
      />
    );
  return (
    <View className="gap-3">
      <DesktopStream running />
      <Text className="text-xs leading-[18px] text-muted-foreground">
        You and your agent share this desktop. Stopping the computer closes its apps; files in
        /workspace are kept. Opening the desktop keeps the computer awake for 30 minutes; keep this
        tab open or come back to the app to extend it. The link controls the desktop, so do not
        share it.
      </Text>
    </View>
  );
}

function CommandReceipt({ run }: { run: ComputerCommand }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <View className="gap-2.5 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center justify-between gap-2.5">
        <Text
          className={`text-xs font-semibold ${
            run.status === "succeeded"
              ? "text-success"
              : run.status === "running"
                ? "text-primary"
                : "text-destructive"
          }`}
        >
          {run.status.replace("_", " ")}
          {run.exitCode !== undefined ? ` · exit ${run.exitCode}` : ""}
        </Text>
        <Text className="text-xs text-muted-foreground">{timeLabel(run.startedAt)}</Text>
      </View>
      <View className="gap-1.5 rounded-xl bg-muted p-3">
        <Text
          selectable
          className="text-[13px] text-foreground"
          style={{ fontFamily: mono }}
        >{`$ ${run.command}`}</Text>
        <Text className="text-xs text-muted-foreground" style={{ fontFamily: mono }}>
          {run.cwd}
        </Text>
        {expanded && (
          <>
            {!!run.stdout && (
              <Text
                selectable
                className="text-xs text-foreground"
                style={{ fontFamily: mono, lineHeight: 19 }}
              >
                {run.stdout}
              </Text>
            )}
            {!!run.stderr && (
              <Text
                selectable
                className="text-xs text-destructive"
                style={{ fontFamily: mono, lineHeight: 19 }}
              >
                {run.stderr}
              </Text>
            )}
          </>
        )}
      </View>
      {expanded && (
        <>
          {!run.stdout && !run.stderr && run.status !== "running" && (
            <Text className="text-xs text-muted-foreground">No output</Text>
          )}
          {run.truncated && (
            <Text className="text-xs text-muted-foreground">
              Output reached the display limit. Write large results to a file.
            </Text>
          )}
        </>
      )}
      {!!(run.stdout || run.stderr) && (
        <Btn small onPress={() => setExpanded(!expanded)}>
          {expanded ? "Hide output" : "Show output"}
        </Btn>
      )}
    </View>
  );
}

function ComputerFiles({ running, active }: { running: boolean; active: boolean }) {
  const c = usePalette();
  const { api, workspace, open, refresh } = useWorkspace();
  const [path, setPath] = useComputerDraft("path");
  const [directory, setDirectory] = useState<ComputerDirectory>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [retry, setRetry] = useState(0);
  const [editor, setEditor] = useComputerDraft("editor");
  const [folder, setFolder] = useState<string>();
  const [importing, setImporting] = useState(false);
  const dirty = !!editor && (editor.text !== editor.saved || editor.path !== editor.savedPath);
  useEffect(() => {
    if (!active || !running) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError("");
    void api
      .request<ComputerDirectory>(`/api/computer/files?path=${encodeURIComponent(path)}`)
      .then((value) => {
        if (alive) setDirectory(value);
      })
      .catch((e) => {
        if (alive) setError(message(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, active, running, path, retry]);

  async function read(file: string) {
    if (busy || loading || !running) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const content = await api.request<{ path: string; text: string }>(
        "/api/computer/files/read",
        { path: file },
      );
      if (mounted.current) setEditor({ ...content, saved: content.text, savedPath: content.path });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function importDocument(file: Artifact) {
    if (busy || !running) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request("/api/computer/files/import", {
        fileId: file.id,
        path: `${path}/${file.name.replace(/[\\/]/g, "_")}`,
      });
      setImporting(false);
      setNotice("Document copied to your computer.");
      setRetry((value) => value + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function openPdf(path: string) {
    if (busy || !running) return;
    setBusy(true);
    setError("");
    try {
      const file = await api.request<Artifact>("/api/computer/files/export", { path });
      await refresh();
      if (mounted.current) open({ type: "file", file });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!editor || busy) return;
    const sent = editor;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request("/api/computer/files/write", { path: sent.path, text: sent.text });
      if (mounted.current)
        setEditor((current) =>
          current?.path === sent.path
            ? { ...current, saved: sent.text, savedPath: sent.path }
            : current,
        );
      setNotice("File saved to your computer.");
      setRetry((value) => value + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function mkdir() {
    if (!folder?.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.request("/api/computer/files/mkdir", { path: `${path}/${folder.trim()}` });
      setFolder(undefined);
      setRetry((value) => value + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-semibold text-foreground">Workspace files</Text>
        {(busy || loading) && <ActivityIndicator color={c.primary} />}
      </View>
      <Text selectable className="text-xs text-muted-foreground" style={{ fontFamily: mono }}>
        {editor?.path || path}
      </Text>
      <ErrorText error={error} />
      {!!notice && <Text className="text-xs text-success">{notice}</Text>}
      {!running && (
        <Text className="text-sm text-muted-foreground">
          Start the computer to browse or edit its saved files.
        </Text>
      )}
      {editor ? (
        <>
          <Field
            label="File path"
            value={editor.path}
            onChangeText={(value) => setEditor({ ...editor, path: value })}
            autoCorrect={false}
            autoCapitalize="none"
            mono
          />
          <Field
            label="File contents"
            value={editor.text}
            onChangeText={(value) => setEditor({ ...editor, text: value })}
            multiline
            autoCorrect={false}
            spellCheck={false}
            smartInsertDelete={false}
            keyboardType="ascii-capable"
            autoCapitalize="none"
            mono
            tall={240}
          />
          <View className="flex-row flex-wrap gap-2">
            <Btn
              primary
              icon={Save}
              busy={busy}
              disabled={!running || !editor.path.trim()}
              onPress={() => void save()}
            >
              Save file
            </Btn>
            <Btn
              disabled={busy}
              icon={ArrowLeft}
              onPress={() => {
                setEditor(undefined);
                setNotice("");
              }}
            >
              {dirty ? "Discard edits" : "Back to files"}
            </Btn>
          </View>
        </>
      ) : (
        <>
          <View className="flex-row flex-wrap gap-2">
            {path !== "/workspace" && (
              <Btn
                small
                disabled={busy}
                icon={ArrowLeft}
                onPress={() => setPath(path.slice(0, path.lastIndexOf("/")) || "/workspace")}
              >
                Up
              </Btn>
            )}
            <Btn
              small
              disabled={!running || busy}
              icon={FilePlus2}
              onPress={() => {
                setNotice("");
                setEditor({
                  path: `${path}/note-${Date.now()}.txt`,
                  text: "",
                  saved: "",
                  savedPath: "",
                });
              }}
            >
              New file
            </Btn>
            <Btn small disabled={!running || busy} icon={FolderPlus} onPress={() => setFolder("")}>
              New folder
            </Btn>
            <Btn
              small
              disabled={!running || busy}
              icon={RefreshCw}
              onPress={() => setRetry(retry + 1)}
            >
              Refresh files
            </Btn>
            <Btn
              small
              disabled={!running || busy}
              icon={Upload}
              onPress={() => setImporting(!importing)}
            >
              {importing ? "Hide documents" : "Copy a document here"}
            </Btn>
          </View>
          {importing && (
            <View className="gap-2 rounded-2xl border border-border bg-card p-4">
              <Text className="text-base font-semibold text-foreground">Choose a saved PDF</Text>
              <Text className="text-xs text-muted-foreground">
                Copies into this folder. A file with the same name will be replaced.
              </Text>
              {workspace.files.map((file) => (
                <Row
                  key={file.id}
                  icon={FileText}
                  title={file.name}
                  onPress={() => void importDocument(file)}
                />
              ))}
              {!workspace.files.length && (
                <Text className="text-sm text-muted-foreground">
                  Add a document from mail or Files first.
                </Text>
              )}
            </View>
          )}
          {folder !== undefined && (
            <View className="gap-3 rounded-2xl border border-border bg-card p-4">
              <Field
                label="Folder name"
                value={folder}
                onChangeText={setFolder}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View className="flex-row gap-2">
                <Btn
                  primary
                  disabled={!running || !folder.trim()}
                  busy={busy}
                  onPress={() => void mkdir()}
                >
                  Create folder
                </Btn>
                <Btn disabled={busy} onPress={() => setFolder(undefined)}>
                  Cancel
                </Btn>
              </View>
            </View>
          )}
          {running &&
            directory?.path === path &&
            directory.entries.map((entry) => (
              <Row
                key={entry.path}
                icon={entry.type === "directory" ? Folder : FileText}
                title={entry.name}
                detail={
                  entry.type === "directory"
                    ? "Folder"
                    : entry.type === "symlink"
                      ? "Symbolic link"
                      : `${Math.max(1, Math.ceil(entry.size / 1024))} KB`
                }
                onPress={() => {
                  if (busy || loading || !running) return;
                  if (entry.type === "directory") {
                    setNotice("");
                    setPath(entry.path);
                  } else if (/\.pdf$/i.test(entry.name)) void openPdf(entry.path);
                  else void read(entry.path);
                }}
              />
            ))}
          {running &&
            !busy &&
            !loading &&
            !error &&
            directory?.path === path &&
            directory.entries.length === 0 && (
              <EmptyState
                icon={Folder}
                title="A little space to create"
                detail="Add a file here, or ask your agent to make one in its workspace."
              />
            )}
        </>
      )}
    </View>
  );
}

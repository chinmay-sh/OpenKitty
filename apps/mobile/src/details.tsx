import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import {
  CalendarDays,
  Check,
  Clock3,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Globe2,
  Mail as MailIcon,
  Reply,
  RotateCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { Text as UIText } from "@/components/ui/text";
import { usePalette } from "@/src/theme/palette";
import {
  type ActionProposal,
  type Artifact,
  type BrowserSession,
  type CalendarEvent,
  type EmailDraft,
  type EventDraft,
  emailDraftSchema,
  eventDraftSchema,
  type Mail,
  type ProposalInput,
} from "../../../packages/domain/src";
import { DelegateSheet, NotificationsSheet, TaskDetail } from "./agent-ui";
import BrowserConsole from "./BrowserConsole";
import { browserAddress, browserSite } from "./browser-address";
import { ComputerSheet } from "./computer";
import DateTimeEditor from "./DateTimeEditor";
import { localDateTime, zonedInstant } from "./date-time";
import PdfReader from "./PdfReader";
import {
  Button,
  Card,
  CheckRow,
  Chip,
  colors,
  dateLabel,
  Empty,
  ErrorNotice,
  Field,
  LinkRow,
  resultSummary,
  SectionHeading,
  Sheet,
  s,
  timeLabel,
} from "./ui";
import { type Detail, useWorkspace } from "./workspace";
export function Details({ detail }: { detail: Detail }) {
  const { close, navigate } = useWorkspace();
  if (detail.type === "computer") return <ComputerSheet />;
  if (detail.type === "task") return <TaskDetail taskId={detail.taskId} />;
  if (detail.type === "delegate")
    return (
      <DelegateSheet
        key={`${detail.goalId}:${detail.milestoneId}`}
        goalId={detail.goalId}
        milestoneId={detail.milestoneId}
      />
    );
  if (detail.type === "notifications") return <NotificationsSheet />;
  if (detail.type === "mail") return <MailDetail mail={detail.mail} />;
  if (detail.type === "email") return <EmailEditor draft={detail.draft} />;
  if (detail.type === "event")
    return <EventEditor event={detail.event} draft={detail.draft} neighbors={detail.neighbors} />;
  if (detail.type === "file") return <FileDetail file={detail.file} />;
  if (detail.type === "review") return <ReviewDetail initial={detail.action} />;
  if (detail.type === "browser") return <BrowserDetail initial={detail.browser} />;
  return (
    <Sheet title="Your workspace" subtitle="A little room for everything." onClose={close}>
      {[
        { section: "mail" as const, title: "Mail", icon: MailIcon },
        { section: "calendar" as const, title: "Calendar", icon: CalendarDays },
        { section: "browser" as const, title: "Browser", icon: Globe2 },
        { section: "files" as const, title: "Files", icon: FileText },
        { section: "activity" as const, title: "Activity", icon: Clock3 },
        { section: "connections" as const, title: "Connections", icon: ShieldCheck },
      ].map((item) => (
        <LinkRow
          key={item.section}
          title={item.title}
          icon={item.icon}
          onPress={() => {
            navigate(item.section);
            close();
          }}
        />
      ))}
    </Sheet>
  );
}
function MailDetail({ mail: m }: { mail: Mail }) {
  const { workspace: w, api, refresh, open, close } = useWorkspace();
  const palette = usePalette();
  const [error, setError] = useState("");
  const [importing, setImporting] = useState("");
  async function importAttachment(reference: string) {
    setError("");
    setImporting(reference);
    try {
      const file = await api.request<Artifact>("/api/mail/import-attachment", { reference });
      await refresh();
      open({ type: "file", file });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting("");
    }
  }
  const [thread, setThread] = useState<Mail[]>([m]);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api
      .request<Mail[]>(`/api/mail/threads/${encodeURIComponent(m.threadId)}`)
      .then((items) => {
        if (active) setThread(items.sort((a, b) => a.date.localeCompare(b.date)));
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, m.threadId, retry]);
  return (
    <Sheet title={m.subject} onClose={close}>
      <View className="gap-4">
        <UIText className="text-xl font-semibold leading-7 text-foreground">{m.subject}</UIText>
        <UIText className="-mt-2 text-xs text-muted-foreground">
          {thread.length} message{thread.length === 1 ? "" : "s"} in this conversation
        </UIText>
        {loading && (
          <View className="flex-row items-center gap-2.5">
            <ActivityIndicator color={palette.primary} />
            <UIText className="text-sm text-muted-foreground">Loading the conversation…</UIText>
          </View>
        )}
        {thread.map((message) => (
          <View key={message.id} className="gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="flex-row items-start gap-3">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-accent">
                <UIText className="text-sm font-semibold text-primary">
                  {message.sender
                    .split(" ")
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </UIText>
              </View>
              <View className="flex-1 gap-0.5">
                <UIText className="text-[15px] font-semibold text-foreground">
                  {message.sender}
                </UIText>
                <UIText numberOfLines={1} className="text-xs text-muted-foreground">
                  {message.from} → {message.to.join(", ")}
                </UIText>
              </View>
              <UIText className="text-xs text-muted-foreground">
                {dateLabel(message.date)} · {timeLabel(message.date)}
              </UIText>
            </View>
            <UIText selectable className="text-[15px] leading-6 text-foreground">
              {message.body}
            </UIText>
            {message.attachments.map((id) => {
              const file = w.files.find((f) => f.id === id);
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  disabled={importing === id}
                  onPress={() => (file ? open({ type: "file", file }) : void importAttachment(id))}
                  className="flex-row items-center gap-3 rounded-xl bg-muted px-3.5 py-3 active:opacity-70"
                >
                  {importing === id ? (
                    <ActivityIndicator size="small" color={palette.primary} />
                  ) : (
                    <FileText size={17} color={palette.primary} />
                  )}
                  <View className="flex-1">
                    <UIText numberOfLines={1} className="text-sm font-medium text-foreground">
                      {file?.name ||
                        decodeURIComponent(id.split(":").slice(2).join(":")) ||
                        "Open attachment"}
                    </UIText>
                    {!!file && (
                      <UIText className="text-xs text-muted-foreground">
                        {file.pageCount} pages · PDF attachment
                      </UIText>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        {!!error && (
          <>
            <UIText accessibilityRole="alert" className="text-sm text-destructive">
              {error}
            </UIText>
            <ActionButton label="Reload conversation" onPress={() => setRetry(retry + 1)} />
          </>
        )}
        <ActionButton
          primary
          icon={<Reply size={17} color={palette.primaryForeground} />}
          label="Write a reply"
          onPress={() =>
            open({
              type: "email",
              draft: {
                to: [m.from],
                subject: /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`,
                body: "",
                cc: [],
                bcc: [],
                attachmentIds: [],
                threadId: m.threadId,
                replyToMessageId: m.id,
              },
            })
          }
        />
      </View>
    </Sheet>
  );
}
function EmailEditor({ draft }: { draft?: Partial<EmailDraft> & { id?: string } }) {
  const { workspace: w, api, refresh, open, close, notify } = useWorkspace();
  const palette = usePalette();
  const [to, setTo] = useState(draft?.to?.join(", ") || "");
  const [cc, setCc] = useState(draft?.cc?.join(", ") || "");
  const [bcc, setBcc] = useState(draft?.bcc?.join(", ") || "");
  const [subject, setSubject] = useState(draft?.subject || "");
  const [body, setBody] = useState(draft?.body || "");
  const [attachments, setAttachments] = useState(draft?.attachmentIds || []);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  function emails(value: string) {
    return value
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  async function save(review: boolean) {
    setBusy(review ? "review" : "draft");
    setError("");
    try {
      const parsed = emailDraftSchema.safeParse({
        to: emails(to),
        cc: emails(cc),
        bcc: emails(bcc),
        subject,
        body,
        attachmentIds: attachments,
        threadId: draft?.threadId,
        replyToMessageId: draft?.replyToMessageId,
      });
      if (!parsed.success)
        throw new Error(
          parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"),
        );
      if (review) {
        const action = await api.request<ActionProposal>("/api/actions", {
          kind: "email.send",
          data: parsed.data,
        });
        await refresh();
        open({ type: "review", action });
      } else {
        await api.request("/api/drafts", {
          ...parsed.data,
          ...(draft?.id ? { id: draft.id } : {}),
        });
        await refresh();
        notify("Draft saved in OpenKitty.");
        close();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <Sheet title={draft?.threadId ? "Reply" : "New message"} onClose={close}>
      <View className="gap-4">
        <UIText className="text-xs text-muted-foreground">
          From {w.profile.email} · saved privately in OpenKitty
        </UIText>
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          <ComposeLine
            label="To"
            value={to}
            onChangeText={setTo}
            placeholder="person@example.com"
            keyboardType="email-address"
          />
          <ComposeLine label="Cc" value={cc} onChangeText={setCc} placeholder="Optional" />
          <ComposeLine label="Bcc" value={bcc} onChangeText={setBcc} placeholder="Optional" />
          <ComposeLine
            label="Subject"
            value={subject}
            onChangeText={setSubject}
            placeholder="What's it about?"
            autoCapitalize="sentences"
          />
          <TextInput
            accessibilityLabel="Message"
            value={body}
            onChangeText={setBody}
            multiline
            placeholder="Start your message…"
            placeholderTextColor={palette.mutedForeground}
            className="border-t border-border px-4 py-3.5 text-[15px] leading-6 text-foreground"
            style={{ minHeight: 220, textAlignVertical: "top" }}
          />
        </View>
        {w.files.length > 0 && (
          <View className="gap-1 rounded-2xl border border-border bg-card p-4">
            <UIText className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Attachments
            </UIText>
            {w.files.map((f) => (
              <CheckRow
                key={f.id}
                checked={attachments.includes(f.id)}
                label={`${f.name} · ${Math.max(1, Math.round(f.size / 1024))} KB`}
                onPress={() =>
                  setAttachments(
                    attachments.includes(f.id)
                      ? attachments.filter((id) => id !== f.id)
                      : [...attachments, f.id],
                  )
                }
              />
            ))}
          </View>
        )}
        {!!error && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error}
          </UIText>
        )}
        <ActionButton
          primary
          busy={busy === "review"}
          disabled={!!busy}
          icon={<ShieldCheck size={17} color={palette.primaryForeground} />}
          label="Review email"
          onPress={() => void save(true)}
        />
        <ActionButton
          busy={busy === "draft"}
          disabled={!!busy}
          icon={<Save size={16} color={palette.foreground} />}
          label="Save draft"
          onPress={() => void save(false)}
        />
        <UIText className="text-xs leading-5 text-muted-foreground">
          You'll review the exact recipients, message, and attachments before anything is sent.
        </UIText>
      </View>
    </Sheet>
  );
}
/** One labelled line of the compose card (To, Cc, Subject…). */
function ComposeLine({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize = "none",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "email-address";
  autoCapitalize?: "none" | "sentences";
}) {
  const palette = usePalette();
  return (
    <View className="flex-row items-center gap-3 border-b border-border px-4 last:border-b-0">
      <UIText className="w-16 text-sm text-muted-foreground">{label}</UIText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.mutedForeground}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        className="flex-1 py-3.5 text-[15px] text-foreground"
      />
    </View>
  );
}
function EventEditor({
  event: e,
  draft,
  neighbors,
}: {
  event?: CalendarEvent;
  draft?: EventDraft;
  neighbors?: CalendarEvent[];
}) {
  const seed = e || draft;
  const { workspace: w, api, open, close, refresh } = useWorkspace();
  const palette = usePalette();
  const initialStart = new Date();
  initialStart.setMinutes(0, 0, 0);
  initialStart.setHours(initialStart.getHours() + 1);
  const [title, setTitle] = useState(seed?.title || "");
  const [start, setStart] = useState(seed?.start || initialStart.toISOString());
  const [end, setEnd] = useState(
    seed?.end || new Date(initialStart.getTime() + 3600000).toISOString(),
  );
  const [allDay, setAllDay] = useState(seed?.allDay || false);
  const [zone, setZone] = useState(
    seed?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [location, setLocation] = useState(seed?.location || "");
  const [description, setDescription] = useState(seed?.description || "");
  const [attendees, setAttendees] = useState(seed?.attendees.join(", ") || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const conflicts = (neighbors || w.events).filter(
    (item) =>
      item.id !== e?.id &&
      Date.parse(start) < Date.parse(item.end) &&
      Date.parse(end) > Date.parse(item.start),
  );
  async function propose(remove = false) {
    setBusy(true);
    setError("");
    try {
      let data: ProposalInput;
      if (remove && e) {
        data = {
          kind: "calendar.delete",
          data: { eventId: e.id, calendarId: e.calendarId, title: e.title },
        };
      } else {
        const parsed = eventDraftSchema.safeParse({
          calendarId: e?.calendarId || draft?.calendarId || "primary",
          title,
          start,
          end,
          allDay,
          timeZone: zone,
          location,
          description,
          attendees: attendees
            .split(/[,;\n]/)
            .map((a) => a.trim())
            .filter(Boolean),
        });
        if (!parsed.success)
          throw new Error(
            parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"),
          );
        data = e
          ? { kind: "calendar.update", data: { ...parsed.data, eventId: e.id } }
          : { kind: "calendar.create", data: parsed.data };
      }
      const action = await api.request<ActionProposal>("/api/actions", data);
      await refresh();
      open({ type: "review", action });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title={e ? "Edit event" : "New event"} onClose={close}>
      <View className="gap-4">
        <UIText className="text-sm text-muted-foreground">
          {e ? "Edit this event, then review your changes." : "Create an event in your calendar."}
        </UIText>
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Field
            label="Event title"
            value={title}
            onChangeText={setTitle}
            placeholder="What are you making time for?"
          />
          <CheckRow
            label="All-day event"
            checked={allDay}
            onPress={() => {
              try {
                if (!allDay) {
                  const local = localDateTime(start, zone);
                  const endDay = new Date(`${local.date}T12:00:00Z`);
                  endDay.setUTCDate(endDay.getUTCDate() + 1);
                  setStart(local.date);
                  setEnd(endDay.toISOString().slice(0, 10));
                } else {
                  setStart(zonedInstant(start, "09:00", zone));
                  setEnd(zonedInstant(start, "10:00", zone));
                }
                setAllDay(!allDay);
                setError("");
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : String(cause));
              }
            }}
          />
          <DateTimeEditor
            label="Starts"
            value={start}
            onChange={setStart}
            timeZone={zone}
            allDay={allDay}
          />
          <DateTimeEditor
            label="Ends"
            value={end}
            onChange={setEnd}
            timeZone={zone}
            allDay={allDay}
          />
          {allDay && (
            <Text style={[s.small, { marginBottom: 15 }]}>
              The end date is the day after the last day of your event.
            </Text>
          )}
          <Field
            label="Time zone"
            value={zone}
            onChangeText={setZone}
            placeholder="America/Los_Angeles"
          />
          <Field
            label="Location or meeting link"
            value={location}
            onChangeText={setLocation}
            placeholder="Optional"
          />
          <Field
            label="Attendees"
            value={attendees}
            onChangeText={setAttendees}
            placeholder="Email addresses, separated by commas"
          />
          <Field
            label="Notes"
            value={description}
            onChangeText={setDescription}
            multiline
            placeholder="Anything else to keep in mind?"
          />
        </View>
        {!!conflicts.length && (
          <View className="gap-1 rounded-2xl bg-warm p-4">
            <UIText className="text-[15px] font-semibold text-foreground">
              This time overlaps
            </UIText>
            {conflicts.map((c) => (
              <UIText key={c.id} className="text-sm text-warm-foreground">
                {c.title} · {timeLabel(c.start, c.timeZone)}–{timeLabel(c.end, c.timeZone)}
              </UIText>
            ))}
          </View>
        )}
        {!!error && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error}
          </UIText>
        )}
        <ActionButton
          primary
          busy={busy}
          icon={<ShieldCheck size={17} color={palette.primaryForeground} />}
          label={`Review ${e ? "changes" : "event"}`}
          onPress={() => void propose()}
        />
        {e && (
          <ActionButton
            danger
            disabled={busy}
            icon={<Trash2 size={16} color={palette.destructive} />}
            label="Review deletion"
            onPress={() => void propose(true)}
          />
        )}
      </View>
    </Sheet>
  );
}
/** Grants each action kind may receive, mirroring the server's grantOptions. */
const grantScopes: Record<ProposalInput["kind"], ("once" | "task" | "always")[]> = {
  "email.send": ["once"],
  "calendar.create": ["once", "task", "always"],
  "calendar.update": ["once", "task", "always"],
  "calendar.delete": ["once", "task"],
};
function ReviewDetail({ initial }: { initial: ActionProposal }) {
  const { workspace: w, api, refresh, close, open } = useWorkspace();
  const [local, setLocal] = useState(initial);
  const palette = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const action =
    local.status !== initial.status ? local : w.actions.find((a) => a.id === initial.id) || local;
  const d = action.data;
  const pending = action.status === "awaiting_review";
  const scopes = grantScopes[action.kind];
  const taskScope = scopes.includes("task") && action.taskId;
  const alwaysScope = scopes.includes("always");
  async function decide(decision: "approve" | "deny", grant?: "task" | "always") {
    setBusy(true);
    setError("");
    try {
      const result = await api.request<ActionProposal>(`/api/actions/${action.id}/decide`, {
        decision,
        hash: action.hash,
        ...(grant ? { grant } : {}),
      });
      setLocal(result);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function edit() {
    setBusy(true);
    setError("");
    try {
      let next: Detail;
      if (action.kind === "email.send")
        next = { type: "email", draft: emailDraftSchema.parse(action.data) };
      else {
        const draft = eventDraftSchema.parse(action.data);
        if (action.kind === "calendar.update") {
          const eventId = action.data.eventId;
          if (typeof eventId !== "string" || !eventId)
            throw new Error("The event reference is missing. Open the event in Calendar again.");
          next = { type: "event", event: { ...draft, id: eventId } };
        } else next = { type: "event", draft };
      }
      await api.request(`/api/actions/${action.id}/decide`, {
        decision: "deny",
        hash: action.hash,
      });
      await refresh();
      open(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const email = action.kind === "email.send";
  return (
    <Sheet title={pending ? "One last look" : action.title} onClose={close}>
      <View className="gap-5">
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-2xl bg-warm">
            <ShieldCheck size={20} color={palette.warmForeground} />
          </View>
          <View className="flex-1 gap-0.5">
            <UIText className="text-[17px] font-semibold text-foreground">{action.title}</UIText>
            <UIText className="text-xs text-muted-foreground">
              {action.kind.replace(".", " · ")} ·{" "}
              {w.mode === "sample"
                ? "stays in your local workspace"
                : "changes your connected account"}
            </UIText>
          </View>
          <View className={`rounded-full px-2.5 py-1 ${pending ? "bg-warm" : "bg-success/15"}`}>
            <UIText
              className={`text-xs font-medium capitalize ${pending ? "text-warm-foreground" : "text-success"}`}
            >
              {action.status.replace(/_/g, " ")}
            </UIText>
          </View>
        </View>

        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <ReviewLine label="Account" value={action.account || w.profile.email} />
          {email ? (
            <>
              <ReviewLine label="To" value={arrayText(d.to)} />
              {!!arrayText(d.cc) && <ReviewLine label="Cc" value={arrayText(d.cc)} />}
              {!!arrayText(d.bcc) && <ReviewLine label="Bcc" value={arrayText(d.bcc)} />}
              <ReviewLine label="Subject" value={String(d.subject || "")} />
              <View className="h-px bg-border" />
              <UIText selectable className="text-[15px] leading-6 text-foreground">
                {String(d.body || "")}
              </UIText>
              <View className="h-px bg-border" />
              <ReviewLine
                label="Attachments"
                value={
                  Array.isArray(d.attachmentIds) && d.attachmentIds.length
                    ? d.attachmentIds
                        .map((id) => {
                          const file = w.files.find((f) => f.id === id);
                          return `${file?.name || String(id)} · version ${String(id).slice(-8)}`;
                        })
                        .join("\n")
                    : "No attachments"
                }
              />
            </>
          ) : (
            <>
              <ReviewLine label="Event" value={String(d.title || "")} />
              {action.kind !== "calendar.delete" && (
                <>
                  <ReviewLine
                    label="Starts"
                    value={
                      d.allDay
                        ? String(d.start || "")
                        : `${dateLabel(String(d.start || ""), { year: "numeric", month: "short", day: "numeric", timeZone: String(d.timeZone || "UTC") })} · ${timeLabel(String(d.start || ""), String(d.timeZone || "UTC"))}`
                    }
                  />
                  <ReviewLine
                    label="Ends"
                    value={
                      d.allDay
                        ? `${String(d.end || "")} (exclusive)`
                        : `${dateLabel(String(d.end || ""), { year: "numeric", month: "short", day: "numeric", timeZone: String(d.timeZone || "UTC") })} · ${timeLabel(String(d.end || ""), String(d.timeZone || "UTC"))}`
                    }
                  />
                  <ReviewLine label="Time zone" value={String(d.timeZone || "")} />
                  <ReviewLine label="All day" value={d.allDay ? "Yes" : "No"} />
                  <ReviewLine label="Location" value={String(d.location || "None")} />
                  <ReviewLine label="Attendees" value={arrayText(d.attendees) || "Just you"} />
                  <ReviewLine label="Notes" value={String(d.description || "None")} />
                </>
              )}
              <ReviewLine label="Calendar" value={String(d.calendarId || "primary")} />
              <UIText className="text-xs leading-5 text-muted-foreground">
                {action.kind === "calendar.delete"
                  ? "This removes the event and may notify its attendees."
                  : "Attendees may receive an invitation or update from your connected calendar."}
              </UIText>
            </>
          )}
        </View>

        {!!(error || action.error) && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error || action.error}
          </UIText>
        )}
        {!!action.result && (
          <View className="rounded-2xl border border-success/30 bg-success/10 p-4">
            <UIText selectable className="text-[15px] leading-6 text-foreground">
              {resultSummary(action.result)}
            </UIText>
          </View>
        )}

        {pending ? (
          <View className="gap-3">
            <ActionButton
              primary
              busy={busy}
              icon={<Check size={18} color={palette.primaryForeground} />}
              label={
                w.mode === "sample"
                  ? "Approve locally"
                  : email
                    ? "Approve & send"
                    : "Approve change"
              }
              onPress={() => void decide("approve")}
            />
            {taskScope && (
              <ActionButton
                disabled={busy}
                label="Approve for this task"
                onPress={() => void decide("approve", "task")}
              />
            )}
            {alwaysScope && (
              <ActionButton
                disabled={busy}
                label={`Always allow ${action.kind === "calendar.create" ? "creating" : "updating"} calendar events`}
                onPress={() => void decide("approve", "always")}
              />
            )}
            <View className="flex-row gap-3">
              {action.kind !== "calendar.delete" && (
                <View className="flex-1">
                  <ActionButton
                    disabled={busy}
                    icon={<Edit3 size={16} color={palette.foreground} />}
                    label="Edit details"
                    onPress={() => void edit()}
                  />
                </View>
              )}
              <View className="flex-1">
                <ActionButton
                  disabled={busy}
                  icon={<X size={16} color={palette.destructive} />}
                  label="Don't proceed"
                  danger
                  onPress={() => void decide("deny")}
                />
              </View>
            </View>
            <UIText className="text-xs leading-5 text-muted-foreground">
              Review expires{" "}
              {new Date(action.expiresAt).toLocaleString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                timeZoneName: "short",
              })}
              . Your approval applies only to the details shown above.
              {email ? " Sending always asks." : ""}
            </UIText>
          </View>
        ) : (
          <ActionButton label="Done" onPress={close} />
        )}
      </View>
    </Sheet>
  );
}
function arrayText(value: unknown) {
  return Array.isArray(value) ? value.map(String).join(", ") : "";
}
function ReviewLine({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-1">
      <UIText className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </UIText>
      <UIText selectable className="text-[15px] leading-6 text-foreground">
        {value}
      </UIText>
    </View>
  );
}
function ActionButton({
  label,
  onPress,
  icon,
  primary,
  danger,
  busy,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  primary?: boolean;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-xl py-3.5 ${
        primary ? "bg-primary" : danger ? "bg-destructive/10" : "bg-muted"
      } ${busy || disabled ? "opacity-50" : "active:opacity-80"}`}
    >
      {busy ? <ActivityIndicator size="small" color={palette.primaryForeground} /> : icon}
      <UIText
        className={`text-[15px] font-semibold ${
          primary ? "text-primary-foreground" : danger ? "text-destructive" : "text-foreground"
        }`}
      >
        {label}
      </UIText>
    </Pressable>
  );
}
function FileDetail({ file: f }: { file: Artifact }) {
  const { api, refresh, open, close } = useWorkspace();
  const palette = usePalette();
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      (f.fields || [])
        .filter((field) => field.type !== "unsupported")
        .map((field) => [
          field.name,
          field.type === "checkbox" ? field.value === "true" || field.value === "Yes" : field.value,
        ]),
    ),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const url = api.url(f.url || `/api/files/${f.id}/content`);
  async function fill() {
    setBusy(true);
    setError("");
    try {
      const file = await api.request<Artifact>(`/api/files/${f.id}/fill`, { fields: values });
      await refresh();
      open({ type: "file", file });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    setError("");
    try {
      if (Platform.OS === "web") {
        await Linking.openURL(url);
        return;
      }
      const target = `${FileSystem.cacheDirectory}${f.id}.pdf`;
      await FileSystem.downloadAsync(url, target, {
        headers: { Authorization: `Bearer ${api.token}` },
      });
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(target, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
      else throw new Error("Sharing is not available on this device.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const label = (name: string) => name.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
  return (
    <Sheet title={f.name} onClose={close} wide>
      <View className="gap-4">
        <UIText className="text-xs text-muted-foreground">
          {f.pageCount} pages · {Math.max(1, Math.round(f.size / 1024))} KB · {f.source} · added{" "}
          {dateLabel(f.createdAt)}
          {f.parentId ? " · filled copy" : ""}
        </UIText>
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          <PdfReader url={url} token={api.token} pageCount={f.pageCount} />
        </View>
        <View className="flex-row gap-3">
          <View className="flex-1">
            <ActionButton
              icon={<Download size={16} color={palette.foreground} />}
              label={Platform.OS === "web" ? "Open / download" : "Save or share"}
              onPress={() => void share()}
            />
          </View>
          <View className="flex-1">
            <ActionButton
              icon={<Send size={16} color={palette.foreground} />}
              label="Attach to email"
              onPress={() => open({ type: "email", draft: { attachmentIds: [f.id] } })}
            />
          </View>
        </View>
        {f.fields && f.fields.length > 0 && (
          <View className="gap-3 rounded-2xl border border-border bg-card p-4">
            <UIText className="text-[15px] font-semibold text-foreground">Fill this form</UIText>
            <UIText className="text-sm leading-5 text-muted-foreground">
              Add your details below. Saving creates a new copy and keeps the original intact.
            </UIText>
            {f.fields.map((field) =>
              field.type === "unsupported" ? (
                <UIText key={field.name} className="text-sm text-muted-foreground">
                  {field.name} · this field type is not supported
                </UIText>
              ) : field.type === "checkbox" ? (
                <CheckRow
                  key={field.name}
                  checked={!!values[field.name]}
                  label={label(field.name)}
                  onPress={() => setValues({ ...values, [field.name]: !values[field.name] })}
                />
              ) : (
                <View key={field.name} className="gap-1.5">
                  <UIText className="text-sm font-medium text-foreground">
                    {label(field.name)}
                  </UIText>
                  <TextInput
                    accessibilityLabel={label(field.name)}
                    value={String(values[field.name] || "")}
                    onChangeText={(value) => setValues({ ...values, [field.name]: value })}
                    placeholderTextColor={palette.mutedForeground}
                    className="h-12 rounded-xl border border-input bg-background px-3.5 text-[15px] text-foreground"
                  />
                </View>
              ),
            )}
            <ActionButton
              primary
              busy={busy}
              icon={<Save size={16} color={palette.primaryForeground} />}
              label="Save filled copy"
              onPress={() => void fill()}
            />
          </View>
        )}
        {!!error && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error}
          </UIText>
        )}
      </View>
    </Sheet>
  );
}
function BrowserDetail({ initial }: { initial: BrowserSession }) {
  const { workspace: w, api, refresh, close, notify } = useWorkspace();
  const palette = usePalette();
  const [local, setLocal] = useState(initial);
  const [url, setUrl] = useState(initial.url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const latest = w.browsers.find((b) => b.id === initial.id);
  const browser = {
    ...(latest && latest.updatedAt > local.updatedAt ? latest : local),
    consoleUrl: local.consoleUrl,
    previewUrl: local.previewUrl,
  };
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api
      .request<BrowserSession>(`/api/browsers/${initial.id}`)
      .then((session) => {
        if (active) {
          setLocal(session);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [api, initial.id, retry]);
  async function importDownloads() {
    setBusy(true);
    setError("");
    try {
      const result = await api.request<{
        files: Artifact[];
        failures: { name: string; message: string }[];
      }>(`/api/browsers/${browser.id}/import-downloads`, {});
      await refresh();
      if (result.failures.length)
        setError(
          result.failures.map((failure) => `${failure.name}: ${failure.message}`).join("\n"),
        );
      const files = result.files;
      notify(
        files.length
          ? `${files.length} PDF download${files.length === 1 ? "" : "s"} added to Files.`
          : "No new PDF downloads in this session.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function mutate(end = false) {
    if (busy || loading) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.request<BrowserSession>(
        `/api/browsers/${browser.id}/${end ? "close" : browser.status === "closed" ? "reopen" : "navigate"}`,
        end ? {} : { url: browserAddress(url) },
      );
      setLocal(result);
      setUrl(result.url);
      await refresh();
      if (end) close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title={browserSite(browser.url)} onClose={close} wide>
      <View className="gap-4">
        <View className="flex-row items-center gap-2">
          <View className="h-12 flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-card px-3.5">
            <Globe2 size={16} color={palette.mutedForeground} />
            <TextInput
              accessibilityLabel="Website address"
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              onSubmitEditing={() => void mutate()}
              placeholderTextColor={palette.mutedForeground}
              className="flex-1 text-[15px] text-foreground"
            />
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={busy || loading || !url.trim()}
            onPress={() => void mutate()}
            className={`h-12 items-center justify-center rounded-xl bg-primary px-4 ${busy || loading || !url.trim() ? "opacity-50" : "active:opacity-80"}`}
          >
            {busy ? (
              <ActivityIndicator size="small" color={palette.primaryForeground} />
            ) : (
              <UIText className="text-sm font-semibold text-primary-foreground">
                {browser.status === "closed"
                  ? "Reopen"
                  : browser.status === "error"
                    ? "Reconnect"
                    : "Go"}
              </UIText>
            )}
          </Pressable>
        </View>
        <UIText className="-mt-2 text-xs capitalize text-muted-foreground">
          {browser.status} · updated {timeLabel(browser.updatedAt)}
        </UIText>
        {!!error && (
          <UIText accessibilityRole="alert" className="text-sm text-destructive">
            {error}
          </UIText>
        )}
        <View className="overflow-hidden rounded-2xl border border-border bg-card">
          {loading ? (
            <View className="items-center gap-3 p-10">
              {error ? (
                <ActionButton label="Retry connection" onPress={() => setRetry(retry + 1)} />
              ) : (
                <>
                  <ActivityIndicator color={palette.primary} />
                  <UIText className="text-sm text-muted-foreground">
                    Connecting to your browser…
                  </UIText>
                </>
              )}
            </View>
          ) : browser.status === "active" && browser.consoleUrl ? (
            <BrowserConsole url={api.url(browser.consoleUrl)} />
          ) : browser.status === "active" && browser.previewUrl ? (
            <Image
              source={{ uri: api.url(browser.previewUrl) }}
              className="bg-muted"
              style={{ width: "100%", height: 450 }}
              resizeMode="contain"
            />
          ) : (
            <View className="p-4">
              <Empty
                icon={Globe2}
                title={
                  browser.status === "closed"
                    ? "This session is closed"
                    : "Preview is not available"
                }
                detail={
                  browser.status === "closed"
                    ? "Your logins and downloads are saved. Reopen to continue where you left off."
                    : "Reconnect to continue with your saved browser profile."
                }
              />
            </View>
          )}
        </View>
        {!loading && (
          <View className="gap-3">
            {browser.status === "active" && browser.consoleUrl && (
              <ActionButton
                icon={<ExternalLink size={16} color={palette.foreground} />}
                label="Open browser in a window"
                onPress={() => void Linking.openURL(api.url(browser.consoleUrl || ""))}
              />
            )}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <ActionButton
                  disabled={busy}
                  icon={<RotateCw size={16} color={palette.foreground} />}
                  label="Refresh"
                  onPress={() => setRetry(retry + 1)}
                />
              </View>
              {browser.status !== "closed" && (
                <View className="flex-1">
                  <ActionButton
                    busy={busy}
                    icon={<Download size={16} color={palette.foreground} />}
                    label="Import PDFs"
                    onPress={() => void importDownloads()}
                  />
                </View>
              )}
            </View>
            {browser.status !== "closed" && (
              <ActionButton
                danger
                busy={busy}
                icon={<X size={16} color={palette.destructive} />}
                label="Close session"
                onPress={() => void mutate(true)}
              />
            )}
          </View>
        )}
      </View>
    </Sheet>
  );
}

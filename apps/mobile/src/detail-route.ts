import {
  type ActionProposal,
  type Artifact,
  type BrowserSession,
  type CalendarEvent,
  emailDraftSchema,
  eventDraftSchema,
  type Mail,
  type Workspace,
} from "../../../packages/domain/src";
import type { Detail } from "./workspace";

export type DetailParams = Record<string, string | undefined>;
type Lists = Pick<Workspace, "mail" | "files" | "browsers" | "actions">;

/**
 * Objects opened this session that the workspace snapshot may not hold yet (a file made a
 * moment ago, a mail from a search). After a reload a detail page falls back to the snapshot.
 */
const opened = new Map<string, unknown>();

/**
 * The `/detail/[type]` route of a detail: ids, or a small draft, in the URL, so the page
 * survives a reload. Null for details that are screens of their own (task, computer...).
 */
export function detailRoute(detail: Detail): { type: string; params: DetailParams } | null {
  const byId = (type: string, item: { id: string }) => {
    opened.set(`${type}:${item.id}`, item);
    return { type, params: { id: item.id } };
  };
  switch (detail.type) {
    case "mail":
      return byId("mail", detail.mail);
    case "file":
      return byId("file", detail.file);
    case "browser":
      return byId("browser", detail.browser);
    case "review":
      return byId("review", detail.action);
    case "delegate":
      return {
        type: "delegate",
        params: { goalId: detail.goalId, milestoneId: detail.milestoneId },
      };
    case "email":
      return { type: "email", params: { draft: json(detail.draft) } };
    case "event":
      return { type: "event", params: { event: json(detail.event), draft: json(detail.draft) } };
    default:
      return null;
  }
}

/** Rebuilds a detail from its route, newest data first; null when it can no longer be found. */
export function detailFromRoute(type: string, params: DetailParams, lists: Lists): Detail | null {
  const find = <T extends { id: string }>(kind: string, list: T[]) => {
    const id = params.id;
    if (!id) return undefined;
    return list.find((item) => item.id === id) ?? (opened.get(`${kind}:${id}`) as T | undefined);
  };
  switch (type) {
    case "mail": {
      const mail = find<Mail>("mail", lists.mail);
      return mail ? { type, mail } : null;
    }
    case "file": {
      const file = find<Artifact>("file", lists.files);
      return file ? { type, file } : null;
    }
    case "browser": {
      const browser = find<BrowserSession>("browser", lists.browsers);
      return browser ? { type, browser } : null;
    }
    case "review": {
      const action = find<ActionProposal>("review", lists.actions);
      return action ? { type, action } : null;
    }
    case "delegate":
      return {
        type,
        goalId: params.goalId || undefined,
        milestoneId: params.milestoneId || undefined,
      };
    case "email": {
      // URL text is not trusted: keep only a well-formed (partial) draft; the user still sends it.
      const draft = emailDraftSchema
        .partial()
        .extend({ id: emailDraftSchema.shape.threadId })
        .safeParse(parse(params.draft));
      return { type, draft: draft.success ? draft.data : undefined };
    }
    case "event": {
      const draft = eventDraftSchema.safeParse(parse(params.draft));
      const event = eventDraftSchema.safeParse(parse(params.event));
      const id = (parse(params.event) as { id?: unknown } | undefined)?.id;
      return {
        type,
        draft: draft.success ? draft.data : undefined,
        event:
          event.success && typeof id === "string"
            ? ({ ...event.data, id } satisfies CalendarEvent)
            : undefined,
      };
    }
    default:
      return null;
  }
}

function json(value: unknown) {
  return value === undefined ? undefined : JSON.stringify(value);
}
function parse(value: string | undefined): unknown {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

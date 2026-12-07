import { type BaseEvent, EventType } from "@ag-ui/core";
import { Observable } from "rxjs";

type Schema = { required?: string[]; properties?: Record<string, unknown> };
/** Catalog component name → its props JSON schema, as the app sends it in forwardedProps. */
export type RenderUICatalog = Record<string, Schema>;

export function renderUICatalog(forwardedProps: unknown): RenderUICatalog {
  const ui = (forwardedProps as { copilotkit?: { ui?: Record<string, unknown> } } | undefined)
    ?.copilotkit?.ui?.["1.0"] as
    | { inlineCatalogs?: { components?: Record<string, { props?: Schema }> }[] }
    | undefined;
  const catalog: RenderUICatalog = {};
  for (const inline of ui?.inlineCatalogs ?? [])
    for (const [name, entry] of Object.entries(inline.components ?? {}))
      catalog[name] = entry.props ?? {};
  return catalog;
}

/**
 * Models sometimes leave out a component's "component" type, so the card is rejected and the
 * reply ends with nothing on screen. Fill it in when exactly one catalog component has those props.
 */
export function repairRenderUIArgs(args: string, catalog: RenderUICatalog): string {
  let parsed: { operations?: unknown };
  try {
    parsed = JSON.parse(args);
  } catch {
    return args;
  }
  let changed = false;
  for (const op of Array.isArray(parsed.operations) ? parsed.operations : []) {
    for (const kind of ["createSurface", "updateComponents"]) {
      const components = (op as Record<string, { components?: unknown }>)?.[kind]?.components;
      for (const node of Array.isArray(components) ? components : []) {
        if (!node || typeof node !== "object" || "component" in node) continue;
        const keys = Object.keys(node).filter((key) => key !== "id");
        const matches = Object.entries(catalog).filter(
          ([, schema]) =>
            (schema.required ?? []).every((key) => keys.includes(key)) &&
            keys.every((key) => key in (schema.properties ?? {})),
        );
        if (matches.length !== 1) continue;
        (node as Record<string, unknown>).component = matches[0][0];
        changed = true;
      }
    }
  }
  return changed ? JSON.stringify(parsed) : args;
}

/** Holds each render_ui call's arguments until it ends, then passes them on repaired. */
export function repairRenderUI(
  source: Observable<BaseEvent>,
  catalog: RenderUICatalog,
): Observable<BaseEvent> {
  if (!Object.keys(catalog).length) return source;
  return new Observable((subscriber) => {
    const held = new Map<string, string>();
    const subscription = source.subscribe({
      next: (event) => {
        const id = (event as { toolCallId?: string }).toolCallId;
        if (event.type === EventType.TOOL_CALL_START) {
          if ((event as { toolCallName?: string }).toolCallName === "render_ui")
            held.set(id as string, "");
        } else if (event.type === EventType.TOOL_CALL_ARGS && id && held.has(id)) {
          held.set(id, (held.get(id) ?? "") + ((event as { delta?: string }).delta ?? ""));
          return;
        } else if (event.type === EventType.TOOL_CALL_END && id && held.has(id)) {
          const args = held.get(id) ?? "";
          held.delete(id);
          if (args)
            subscriber.next({
              type: EventType.TOOL_CALL_ARGS,
              toolCallId: id,
              delta: repairRenderUIArgs(args, catalog),
            } as BaseEvent);
        }
        subscriber.next(event);
      },
      error: (error) => subscriber.error(error),
      complete: () => subscriber.complete(),
    });
    return () => subscription.unsubscribe();
  });
}

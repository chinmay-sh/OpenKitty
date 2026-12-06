// These functions run inside the page via Playwright, which sends their source text: they must
// not reference anything outside their own bodies.

export const MAX_ELEMENTS = 200;
export const ELEMENT_SELECTOR =
  'a[href], button, input:not([type=hidden]), select, textarea, summary, [contenteditable=""], [contenteditable=true], [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=option], [role=combobox], [role=switch]';

export interface ElementInfo {
  role: string;
  name: string;
  password?: true;
  submits?: true;
  value?: string;
  checked?: boolean;
  options?: string[];
}

/** What the agent sees of one control. `submits` marks clicks that need the owner's approval. */
export function describeElement(el: Element): ElementInfo {
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute("type") ?? "").toLowerCase();
  const field = el as HTMLInputElement;
  const labels = field.labels ? Array.from(field.labels, (label) => label.innerText).join(" ") : "";
  const buttonValue =
    tag === "input" && ["submit", "button", "reset"].includes(type) ? field.value : "";
  const name = (
    el.getAttribute("aria-label") ||
    labels ||
    el.getAttribute("placeholder") ||
    (tag === "select" || tag === "textarea" ? "" : (el as HTMLElement).innerText) ||
    buttonValue ||
    el.getAttribute("title") ||
    el.getAttribute("name") ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const role =
    el.getAttribute("role") || (tag === "a" ? "link" : tag === "input" ? type || "text" : tag);
  const info: ElementInfo = { role, name };
  const form = (el as HTMLButtonElement).form;
  // Links only navigate; buttons and form controls can send, buy or apply.
  if (
    (tag === "button" && (type === "submit" || (!type && form))) ||
    (tag === "input" && ["submit", "image"].includes(type)) ||
    (tag !== "a" &&
      role !== "link" &&
      /\b(submit|send|apply|buy|purchase|pay|order|checkout|check out|confirm|place|post|publish|delete|remove|sign up|register|book|reserve|subscribe|transfer|donate)\b/i.test(
        name,
      ))
  )
    info.submits = true;
  if (type === "password") info.password = true;
  else if (
    (tag === "input" &&
      !["submit", "button", "reset", "checkbox", "radio", "image", "file"].includes(type)) ||
    tag === "textarea" ||
    tag === "select"
  )
    info.value = String(field.value ?? "").slice(0, 200);
  if (type === "checkbox" || type === "radio") info.checked = field.checked;
  if (tag === "select")
    info.options = Array.from((el as HTMLSelectElement).options)
      .slice(0, 30)
      .map((option) => option.text.trim().slice(0, 60));
  return info;
}

/**
 * Numbers the visible controls of one document and returns them with its text. Frames number
 * theirs with a prefix ("2.5"), so every ref on the page is unique.
 */
export function snapshotPage(
  describe: (el: Element) => ElementInfo,
  selector: string,
  limit: number,
  prefix = "",
) {
  for (const old of Array.from(document.querySelectorAll("[data-okitty-ref]")))
    old.removeAttribute("data-okitty-ref");
  const elements: (ElementInfo & { ref: string })[] = [];
  let more = false;
  for (const el of Array.from(document.querySelectorAll(selector))) {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (
      !box.width ||
      !box.height ||
      style.visibility === "hidden" ||
      style.display === "none" ||
      (el as HTMLButtonElement).disabled
    )
      continue;
    if (elements.length >= limit) {
      more = true;
      break;
    }
    const ref = prefix + String(elements.length + 1);
    el.setAttribute("data-okitty-ref", ref);
    elements.push({ ref, ...describe(el) });
  }
  const text = document.body?.innerText ?? "";
  return {
    url: location.href,
    title: document.title.slice(0, 300),
    text: text.slice(0, 100_000),
    truncated: text.length > 100_000,
    elements,
    moreElements: more,
  };
}

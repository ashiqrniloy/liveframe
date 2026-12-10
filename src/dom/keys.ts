/**
 * Shortcut keys in the browser (spec §11), shared by `/react` and `/dom`: a `keydown` on the surface's wrapper or
 * portal becomes a chord, the guards run, and the core picks and raises. No document-level listener is added.
 */
import { CHORD_KEYS, parseChord } from "../formats/keys.ts";
import type { SurfaceCore } from "../surface/index.ts";
import { owned } from "./focus.ts";

/** `KeyboardEvent.key` values with another chord name. */
const NAMED: Readonly<Record<string, string>> = {
  Enter: "enter",
  Escape: "escape",
  " ": "space",
  Backspace: "backspace",
  Delete: "delete",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};
const KEYS: ReadonlySet<string> = new Set(CHORD_KEYS);
const LETTER_OR_DIGIT = /^[a-z0-9]$/;
/** Input types a user types text into: a bare letter there is typing, not a shortcut. */
const TEXT_TYPES: ReadonlySet<string> = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
]);

/** Whether the browser runs on an Apple platform, where `mod` is Command. False without a `navigator`. */
export function applePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const data = (navigator as { userAgentData?: { platform?: string } }).userAgentData;
  return /mac|iphone|ipad|ipod/i.test(data?.platform || navigator.platform || "");
}

/** The chord's key: `key` when it names one, else the physical letter or digit of `code` (Alt on macOS, other layouts). */
function keyOf(event: Pick<KeyboardEvent, "key" | "code">): string | undefined {
  const lower = event.key.length === 1 ? event.key.toLowerCase() : undefined;
  if (lower !== undefined && LETTER_OR_DIGIT.test(lower)) return lower;
  const named = NAMED[event.key] ?? (/^F([1-9]|1[0-2])$/.test(event.key) ? event.key.toLowerCase() : undefined);
  if (named) return named;
  if (lower !== undefined && KEYS.has(lower)) return lower;
  const physical = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(event.code);
  return physical ? (physical[1] ?? physical[2] ?? "").toLowerCase() : undefined;
}

/**
 * The chord a `keydown` spells (spec §9, §11), or undefined when no chord can: Command is `mod` on Apple platforms and
 * Control is `ctrl` there; elsewhere Control is `mod` and the Windows or Super key spells nothing.
 */
export function chordOf(
  event: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
  options: { readonly apple: boolean },
): string | undefined {
  const key = keyOf(event);
  if (key === undefined) return undefined;
  const { apple } = options;
  if (!apple && event.metaKey) return undefined;
  if (apple && event.metaKey && event.ctrlKey) return undefined;
  const head = (apple ? event.metaKey : event.ctrlKey) ? "mod+" : event.ctrlKey ? "ctrl+" : "";
  const text = `${head}${event.altKey ? "alt+" : ""}${event.shiftKey ? "shift+" : ""}${key}`;
  return parseChord(text) ? text : undefined;
}

/** Whether typing in `element` produces text, so a chord with no `mod`, `ctrl` or `alt` belongs to it. */
function typesText(element: Element | null): boolean {
  if (!element) return false;
  if ((element as HTMLElement).isContentEditable) return true;
  const name = element.localName;
  if (name === "textarea" || name === "select") return true;
  return name === "input" && TEXT_TYPES.has((element as HTMLInputElement).type);
}

/** Whether the node's element is present in the surface and takes input: not disabled, `aria-disabled` or inert. */
function usable(element: Element | null, scope: readonly Element[]): boolean {
  if (!element || !scope.some((root) => root.contains(element))) return false;
  if (element.matches(":disabled") || element.getAttribute("aria-disabled") === "true") return false;
  return !element.closest("[inert]");
}

/** Whether `nodeId`'s element in `scope`'s root is present and usable as a shortcut target. */
export function usableShortcutTarget(nodeId: string, scope: readonly Element[], prefix: string): boolean {
  const root = scope[0]?.getRootNode() as Document | ShadowRoot | undefined;
  return usable(root?.getElementById(`${prefix}:${nodeId}`) ?? null, scope);
}

/** The innermost node whose element holds `target`, by its `domId` (`<prefix>:<node id>`). */
function focusedNode(target: Element | null, prefix: string): string | undefined {
  const element = target?.closest(`[id^="${prefix}:"]`);
  return element ? element.id.slice(prefix.length + 1) : undefined;
}

/**
 * Listens for shortcut chords on the wrapper and the portal (spec §11). A chord is skipped while composing or on a
 * repeat, from a text control when it has no `mod`, `ctrl` or `alt`, and when the picked node's element is disabled,
 * inert or absent. A chord that raised calls `preventDefault()`. Returns the function that stops listening.
 */
export function listenShortcuts(core: SurfaceCore, scope: readonly Element[], prefix: string): () => void {
  const apple = applePlatform();
  const listener = (event: Event) => {
    const keyboard = event as KeyboardEvent;
    if (!core.snapshot().shortcuts.length || keyboard.defaultPrevented) return;
    if (keyboard.isComposing || keyboard.repeat) return;
    const key = chordOf(keyboard, { apple });
    if (key === undefined) return;
    const target = keyboard.target instanceof Element ? keyboard.target : null;
    const origin = keyboard.composedPath?.()[0];
    const deepTarget = origin instanceof Element ? origin : target;
    // A chord typed in a surface nested in a slot is that surface's alone (spec §11).
    if (deepTarget && !owned(deepTarget, scope)) return;
    const chord = parseChord(key);
    if (chord && !chord.mod && !chord.ctrl && !chord.alt && typesText(deepTarget)) return;
    const allow = (nodeId: string) => usableShortcutTarget(nodeId, scope, prefix);
    const focused = focusedNode(target, prefix);
    // Control is both `mod` and `ctrl` off Apple platforms, so a `ctrl+` chord answers to it too (spec §10).
    const raised =
      core.shortcut(key, focused, allow) ||
      (!apple && chord?.mod === true && core.shortcut(`ctrl+${key.slice(4)}`, focused, allow));
    if (raised) keyboard.preventDefault();
  };
  for (const element of scope) element.addEventListener("keydown", listener);
  return () => {
    for (const element of scope) element.removeEventListener("keydown", listener);
  };
}

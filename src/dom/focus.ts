/**
 * Focus rules shared by `/react` and `/dom` (spec §11): focus continuity when an update removes the focused element,
 * and the tree's focus mark. Framework-free: each adapter calls these around its own commit.
 */
import type { UiTree } from "../index.ts";
import { isThenable } from "../internal.ts";
import type { SurfaceEvent } from "../surface/index.ts";

/** The surface's wrapper first, then its portal container. */
export type FocusScope = readonly (Element | null)[];

/**
 * The document or shadow root the surface is drawn in. Every lookup of the focused element or of an element by id
 * goes through it, so a surface mounted in a shadow root finds its own elements (spec §6.4, §11). Undefined while the
 * surface is not connected.
 */
export function rootOf(scope: FocusScope): Document | ShadowRoot | undefined {
  const root = scope.find(Boolean)?.getRootNode();
  return root && "activeElement" in root ? (root as Document | ShadowRoot) : undefined;
}

/**
 * Whether `element` belongs to this surface and not to a surface nested in one of its slots (spec §11): walking out,
 * through any shadow root, it meets one of `scope` before another surface's wrapper or portal (`data-lf-ds`).
 */
export function owned(element: Element, scope: FocusScope): boolean {
  for (let node: Element | null = element; node; ) {
    if (scope.includes(node)) return true;
    if (node.hasAttribute("data-lf-ds")) return false;
    node = node.parentElement ?? hostOf(node);
  }
  return false;
}

/** The shadow host of a shadow root's top element, else `null`. */
function hostOf(node: Element): Element | null {
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * Sequential focus navigation order (HTML, "tabindex processing"): the elements a Tab key may reach.
 * The snapshot only collects what matches inside the surface; whether a candidate is reachable
 * (not disabled, inert, hidden or unrendered) is checked after the update, on the rare path where
 * focus was lost, and only on the candidates tried. `tabIndex` already reads -1 for a div or an
 * anchor without `href`.
 */
const tabbableSelector =
  "a[href], area[href], button, input, select, textarea, iframe, object, embed, summary, [tabindex]";
// `Node.compareDocumentPosition` bitmasks.
const FOLLOWING = 4;
const PRECEDING = 2;

export function tabbableNow(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || element.hasAttribute("disabled")) return false;
  if (element.getAttribute("type") === "hidden" || element.closest("[inert]")) return false;
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return (
    style !== undefined &&
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    element.getClientRects().length > 0
  );
}

/** The elements inside `root` a Tab key may reach now, in document order. */
export function tabbables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(tabbableSelector)].filter(tabbableNow);
}

const isHTMLElement = (element: Element | null | undefined): element is HTMLElement =>
  !!element && "focus" in element && "tabIndex" in element;

export type FocusSnapshot = {
  /** The root the surface is drawn in, read before the update can disconnect `focused`. */
  readonly root: Document | ShadowRoot;
  readonly focused: HTMLElement;
  /** The focused text control's selection, put back when a move blurred it. */
  readonly selection: readonly [number, number] | undefined;
  readonly after: readonly HTMLElement[];
  readonly before: readonly HTMLElement[];
};

/**
 * Before an update: the focused element, when it is inside the surface, and the tabbable elements on either side.
 * One query over the wrapper and the portal container, with no style or layout read, so its cost does not depend
 * on the host page.
 */
export function focusSnapshot(
  scope: FocusScope,
  focused: Element | null | undefined = rootOf(scope)?.activeElement,
): FocusSnapshot | null {
  const root = rootOf(scope);
  if (!root || !isHTMLElement(focused)) return null;
  // Focus inside a surface nested in a slot is that surface's to keep, and its elements are never candidates here.
  if (!owned(focused, scope)) return null;
  // The wrapper precedes the portal container, so concatenation keeps document order.
  // Only a surface nested in the light DOM puts foreign elements in this query (a shadow root's stay out of it), so
  // candidates are checked one by one only when the root holds another surface's `data-lf-ds` element.
  const order = scope.flatMap((root) => {
    const found = [...(root?.querySelectorAll<HTMLElement>(tabbableSelector) ?? [])];
    return root?.querySelector("[data-lf-ds]") ? found.filter((element) => owned(element, scope)) : found;
  });
  // `order` is in tree order, where ancestors precede and descendants follow, so a focused element the selector matched
  // splits it at its own index. One the selector did not match (a `contenteditable`) is placed by comparing positions.
  const index = order.indexOf(focused);
  const after = index < 0 ? [] : order.slice(index + 1);
  const before = index < 0 ? [] : order.slice(0, index);
  if (index < 0)
    for (const element of order) {
      const position = focused.compareDocumentPosition(element);
      if (position & FOLLOWING) after.push(element);
      else if (position & PRECEDING) before.push(element);
    }
  const control = focused as Partial<HTMLInputElement>;
  let selection: [number, number] | undefined;
  try {
    if (typeof control.selectionStart === "number" && typeof control.selectionEnd === "number")
      selection = [control.selectionStart, control.selectionEnd];
  } catch {
    // An input type without a selection.
  }
  return { root, focused, selection, after, before };
}

/**
 * After the update: when the browser dropped focus with the removed element, focuses the nearest tabbable
 * successor, else the closest predecessor, else the wrapper. A connected element that a move blurred (an engine
 * without `moveBefore` re-inserts it) gets its focus and selection back, as React DOM does after a commit. A host or
 * a primitive that took focus during the update, inside the surface or not, stays where it is.
 */
export function restoreFocus(snapshot: FocusSnapshot | null, wrapper: HTMLElement | null): void {
  if (!snapshot) return;
  const { root, focused } = snapshot;
  // The document's focus: inside a shadow root it is the host while focus stays there, and the body once it is lost.
  const document = focused.ownerDocument;
  const active = document.activeElement;
  if (active && active !== document.body) return;
  if (focused.isConnected) {
    focused.focus({ preventScroll: true });
    const [start, end] = snapshot.selection ?? [];
    if (start !== undefined && end !== undefined && root.activeElement === focused)
      try {
        (focused as HTMLInputElement).setSelectionRange(start, end);
      } catch {
        // The control no longer has a selection.
      }
    return;
  }
  focusNearest(snapshot, wrapper);
}

/** Focuses the nearest tabbable successor of the snapshot's element, else its closest predecessor, else the wrapper. */
export function focusNearest(snapshot: FocusSnapshot, wrapper: HTMLElement | null): void {
  for (const candidate of [...snapshot.after, ...snapshot.before.slice().reverse()]) {
    if (!candidate.isConnected || !tabbableNow(candidate)) continue;
    candidate.focus({ preventScroll: true });
    if (candidate.matches(":focus")) return;
  }
  wrapper?.focus({ preventScroll: true });
}

/** Reports to the host's `onEvent`; a host's logger must never break rendering. */
export function notifyHost(onEvent: ((event: SurfaceEvent) => unknown) | undefined, event: SurfaceEvent): void {
  try {
    const settled = onEvent?.(Object.freeze(event));
    if (isThenable(settled)) settled.then(undefined, () => {});
  } catch {
    // Ignored, as the core ignores it.
  }
}

/**
 * Moves focus to the element of the tree's focus mark. The id resolves only to an element inside this
 * surface's wrapper or portal, so a mark can never reach another surface on the page (spec §11).
 */
export function moveFocus(
  nodeId: string,
  domIdPrefix: string,
  scope: FocusScope,
  onEvent: ((event: SurfaceEvent) => unknown) | undefined,
): void {
  const root = rootOf(scope);
  const target = root?.getElementById(`${domIdPrefix}:${nodeId}`);
  if (!isHTMLElement(target) || !scope.some((root) => root?.contains(target))) {
    notifyHost(onEvent, { type: "focus-missed", nodeId, reason: "no-element" });
    return;
  }
  target.focus({ preventScroll: false });
  const active = root?.activeElement ?? null;
  if (active !== target && !target.contains(active))
    notifyHost(onEvent, { type: "focus-missed", nodeId, reason: "not-focusable" });
}

/**
 * The focus mark's memory for one surface. Call it after each commit that draws an accepted tree (undefined while
 * nothing valid is drawn): it calls `move` once for a later revision of the same surface whose mark changed, and
 * never for the first tree a surface draws. Calling it again with the same tree does nothing.
 */
export function createFocusMark(): (
  tree: UiTree | undefined,
  focus: string | undefined,
  move: (nodeId: string) => void,
) => void {
  let applied: { readonly surfaceId: string; readonly focus: string | undefined } | undefined;
  return (tree, focus, move) => {
    if (!tree) return;
    const previous = applied;
    applied = { surfaceId: tree.surfaceId, focus };
    if (focus !== undefined && previous?.surfaceId === tree.surfaceId && previous.focus !== focus) move(focus);
  };
}

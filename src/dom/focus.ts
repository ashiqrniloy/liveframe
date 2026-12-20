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

/**
 * How many candidates an update's snapshot keeps on each side of the focused element. The walk stops there, so its
 * cost does not grow with the surface; a removal that takes every one of them falls back to the nearest surviving
 * ancestor (`focusNearest`).
 */
export const NEAR = 32;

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
  /** The candidates after the focused element, nearest first, and before it, in document order. */
  readonly after: readonly HTMLElement[];
  readonly before: readonly HTMLElement[];
  /** Set when a side held more than the snapshot kept: the focused element's ancestors inside the surface, nearest first. */
  readonly ancestors: readonly Element[] | undefined;
  /** The surface's wrapper and portal container. */
  readonly roots: readonly Element[];
};

/** The surface's own roots, the wrapper first. */
const rootsOf = (scope: FocusScope): Element[] => scope.filter((root): root is Element => !!root);

/** A surface nested in a slot: its elements are its own, never this surface's candidates (spec §11). */
const nested = (element: Element, roots: readonly Element[]) =>
  element.hasAttribute("data-lf-ds") && !roots.includes(element);

const candidate = (element: Element, roots: readonly Element[]): element is HTMLElement =>
  !roots.includes(element) && !nested(element, roots) && element.matches(tabbableSelector) && isHTMLElement(element);

/** The next element in document order across the surface's roots, without entering a nested surface. */
function following(element: Element, roots: readonly Element[]): Element | null {
  const child = nested(element, roots) ? null : element.firstElementChild;
  if (child) return child;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const index = roots.indexOf(node);
    if (index >= 0) {
      for (const root of roots.slice(index + 1)) if (root.firstElementChild) return root.firstElementChild;
      return null;
    }
    if (node.nextElementSibling) return node.nextElementSibling;
  }
  return null;
}

/** The previous element in document order across the surface's roots (ancestors precede), never a root itself. */
function preceding(element: Element, roots: readonly Element[]): Element | null {
  const deepest = (node: Element) => {
    while (!nested(node, roots) && node.lastElementChild) node = node.lastElementChild;
    return node;
  };
  const before = (index: number) => {
    for (const root of roots.slice(0, index).reverse())
      if (root.lastElementChild) return deepest(root.lastElementChild);
    return null;
  };
  const index = roots.indexOf(element);
  if (index >= 0) return before(index);
  if (element.previousElementSibling) return deepest(element.previousElementSibling);
  const parent = element.parentElement;
  if (!parent) return null;
  const parentIndex = roots.indexOf(parent);
  return parentIndex >= 0 ? before(parentIndex) : parent;
}

/** Up to `limit` candidates met by stepping from `start`, and whether more were left. */
function collect(
  start: Element,
  roots: readonly Element[],
  step: typeof following,
  limit: number,
): [HTMLElement[], boolean] {
  const found: HTMLElement[] = [];
  for (let node = step(start, roots); node; node = step(node, roots)) {
    if (!candidate(node, roots)) continue;
    if (found.length === limit) return [found, true];
    found.push(node);
  }
  return [found, false];
}

/**
 * Before an update: the focused element, when it is inside the surface, and up to `limit` tabbable candidates on
 * either side, found by walking out from it. No style or layout is read, and an update reads only the elements
 * between the focused element and its `NEAR` nearest candidates, so its cost depends on neither the host page nor
 * the surface's size. An overlay passes `Infinity`, since its opener's neighbours are needed long after.
 */
export function focusSnapshot(
  scope: FocusScope,
  focused: Element | null | undefined = rootOf(scope)?.activeElement,
  limit = NEAR,
): FocusSnapshot | null {
  const root = rootOf(scope);
  if (!root || !isHTMLElement(focused)) return null;
  // Focus inside a surface nested in a slot is that surface's to keep, and its elements are never candidates here.
  if (!owned(focused, scope)) return null;
  const roots = rootsOf(scope);
  // An element inside a shadow root of the surface's own is placed where its host is.
  let start: Element = focused;
  while (!roots.includes(start) && !roots.some((root) => root.contains(start))) {
    const host = hostOf(start);
    if (!host) break;
    start = host;
  }
  const [after, moreAfter] = collect(start, roots, following, limit);
  const [nearestBefore, moreBefore] = collect(start, roots, preceding, limit);
  let ancestors: Element[] | undefined;
  if (moreAfter || moreBefore) {
    ancestors = [];
    for (let node = start.parentElement; node && !roots.includes(node); node = node.parentElement) ancestors.push(node);
  }
  const control = focused as Partial<HTMLInputElement>;
  let selection: [number, number] | undefined;
  try {
    if (typeof control.selectionStart === "number" && typeof control.selectionEnd === "number")
      selection = [control.selectionStart, control.selectionEnd];
  } catch {
    // An input type without a selection.
  }
  return { root, focused, selection, after, before: nearestBefore.reverse(), ancestors, roots };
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

/**
 * Focuses the nearest tabbable successor of the snapshot's element, else its closest predecessor. When a side held
 * more than the snapshot kept and none of those is left, the first tabbable element in or after the nearest
 * ancestor still connected, else the last before it. Else the wrapper.
 */
export function focusNearest(snapshot: FocusSnapshot, wrapper: HTMLElement | null): void {
  if (tryFocus([...snapshot.after, ...snapshot.before.slice().reverse()])) return;
  const { ancestors, roots } = snapshot;
  if (ancestors) {
    // With none of its ancestors left, the removed element's place is somewhere in the surface: search all of it.
    const ancestor = ancestors.find((node) => node.isConnected);
    const from = ancestor ?? roots[0];
    if (from && tryFocus(walk(from, roots, following), ancestor)) return;
    if (ancestor && tryFocus(walk(ancestor, roots, preceding))) return;
  }
  wrapper?.focus({ preventScroll: true });
}

/** Candidates met by stepping from `start`, lazily. */
function* walk(start: Element, roots: readonly Element[], step: typeof following): Generator<HTMLElement> {
  for (let node = step(start, roots); node; node = step(node, roots)) if (candidate(node, roots)) yield node;
}

/** Focuses the first of `candidates` that takes focus now; `self` is tried first when given. */
function tryFocus(candidates: Iterable<HTMLElement>, self?: Element): boolean {
  if (self && candidate(self, []) && tryOne(self)) return true;
  for (const element of candidates) if (tryOne(element)) return true;
  return false;
}

function tryOne(element: HTMLElement): boolean {
  if (!element.isConnected || !tabbableNow(element)) return false;
  element.focus({ preventScroll: true });
  return element.matches(":focus");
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

/**
 * The overlay lifecycle for an implementation that draws its own dialog, popover or sheet (spec §11, design
 * O.1–O.9): initial focus and a focus trap, focus restoration, scroll lock, an inert background, dismissal by Escape
 * and outside press for the top overlay only, and an exit that plays out before the caller unmounts.
 *
 * Framework-free: a `/react` or a `/dom` primitive calls it on the element it drew into the surface's portal. It runs
 * no tree data and emits nothing: dismissal only calls the implementation's `onDismiss` (laws 1 and 4).
 */
import { type FocusSnapshot, focusNearest, focusSnapshot, tabbableNow, tabbables } from "./focus.ts";

export type OverlayOptions = {
  /** Trap focus, lock page scroll and make the background inert. Default true. */
  readonly modal?: boolean;
  /** The element focus returns to on close. Default: the element focused when the overlay opened. */
  readonly restoreFocus?: HTMLElement | undefined;
  /** Default: the first `[autofocus]` inside the content, else its first tabbable element, else the content. */
  readonly initialFocus?: HTMLElement | undefined;
  /** Which gestures call `onDismiss`. Both default true. */
  readonly dismiss?: { readonly escape?: boolean; readonly outsidePress?: boolean };
  /** Called when the top overlay is dismissed. The overlay stays open until the caller closes it. */
  readonly onDismiss?: (() => void) | undefined;
};

export type OverlayHandle = {
  /**
   * Releases focus, scroll lock and inertness now, marks the content `data-lf-exiting`, and resolves once its finite
   * animations and transitions have finished (at once under reduced motion). The caller then removes the content.
   */
  close(): Promise<void>;
};

type Open = { readonly content: HTMLElement; readonly portal: Element | null; readonly release: () => void };

const LIVE = "[data-lf-live]";
const EXITING = "data-lf-exiting";
/** Open overlays per root node, the top one last. */
const stacks = new WeakMap<Node, Open[]>();
/** Every open overlay, for `disposeOverlays`. */
const opened = new Set<Open>();
const inertCounts = new WeakMap<Element, number>();
const scrollLocks = new WeakMap<Document, { count: number; previous: string }>();

function makeInert(element: Element): boolean {
  const count = inertCounts.get(element);
  if (count === undefined) {
    // An element already inert by someone else stays theirs.
    if (!("inert" in element) || (element as HTMLElement).inert) return false;
    (element as HTMLElement).inert = true;
  }
  inertCounts.set(element, (count ?? 0) + 1);
  return true;
}

function releaseInert(element: Element): void {
  const count = (inertCounts.get(element) ?? 1) - 1;
  if (count > 0) inertCounts.set(element, count);
  else {
    inertCounts.delete(element);
    (element as HTMLElement).inert = false;
  }
}

function lockScroll(document: Document): void {
  const lock = scrollLocks.get(document);
  if (lock) lock.count++;
  else {
    const root = document.documentElement;
    scrollLocks.set(document, { count: 1, previous: root.style.overflow });
    root.style.overflow = "hidden";
  }
}

function unlockScroll(document: Document): void {
  const lock = scrollLocks.get(document);
  if (!lock) return;
  if (--lock.count > 0) return;
  scrollLocks.delete(document);
  document.documentElement.style.overflow = lock.previous;
}

/** The background a modal overlay inerts: the portal's siblings and its other children, except live regions. */
function background(content: HTMLElement, portal: Element | null): Element[] {
  // `parentNode` (not `parentElement`) so a portal inside a shadow root still sees its sibling wrapper.
  const parent = portal?.parentNode;
  const siblings =
    parent && "children" in parent ? [...(parent as ParentNode).children].filter((element) => element !== portal) : [];
  const others = portal ? [...portal.children].filter((element) => element !== content) : [];
  return [...siblings, ...others].filter((element) => !element.matches(LIVE));
}

/** Keeps Tab and Shift+Tab cycling among the content's tabbable elements. */
function trapTab(event: KeyboardEvent, content: HTMLElement, root: Document | ShadowRoot): void {
  const candidates = tabbables(content);
  const first = candidates[0];
  const last = candidates.at(-1);
  const active = root.activeElement;
  const inside = active !== null && content.contains(active);
  const target = !first || !last ? (inside ? undefined : content) : event.shiftKey ? last : first;
  const wraps = !first || !inside || active === (event.shiftKey ? first : last);
  if (!wraps) return;
  event.preventDefault();
  target?.focus();
}

/** Opens `content`, an element already drawn into the surface's portal, as an overlay. */
export function openOverlay(content: HTMLElement, options: OverlayOptions = {}): OverlayHandle {
  const { modal = true, dismiss = {}, onDismiss } = options;
  const root = content.getRootNode() as Document | ShadowRoot;
  const document = content.ownerDocument;
  const view = document.defaultView;
  const portal = content.parentElement;
  // Both adapters draw the portal container right after the surface's wrapper.
  const wrapper = portal?.hasAttribute("data-lf-portal") ? (portal.previousElementSibling as HTMLElement | null) : null;
  const opener = options.restoreFocus ?? (root.activeElement as HTMLElement | null) ?? undefined;
  const around = opener ? focusSnapshot([wrapper, portal], opener, Infinity) : null;
  // The exiting content is never a neighbour to return to.
  const outside = (element: HTMLElement) => !content.contains(element);
  const snapshot: FocusSnapshot | null = around && {
    ...around,
    after: around.after.filter(outside),
    before: around.before.filter(outside),
  };
  content.removeAttribute(EXITING);

  const stack = stacks.get(root) ?? [];
  stacks.set(root, stack);
  const isTop = () => stack.at(-1) === entry;

  function onKeyDown(event: Event) {
    const key = event as KeyboardEvent;
    if (!isTop() || key.defaultPrevented) return;
    if (key.key === "Escape" && dismiss.escape !== false) {
      key.preventDefault();
      onDismiss?.();
    } else if (key.key === "Tab" && modal) trapTab(key, content, root);
  }
  function onPointerDown(event: Event) {
    if (isTop() && dismiss.outsidePress !== false && !event.composedPath().includes(content)) onDismiss?.();
  }
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("pointerdown", onPointerDown, true);

  const inerted = modal ? background(content, portal).filter(makeInert) : [];
  if (modal) lockScroll(document);

  let released = false;
  const entry: Open = {
    content,
    portal,
    release() {
      if (released) return;
      released = true;
      opened.delete(entry);
      stack.splice(stack.indexOf(entry), 1);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("pointerdown", onPointerDown, true);
      for (const element of inerted) releaseInert(element);
      if (modal) unlockScroll(document);
      // After the commit that closed the overlay, which may also have removed the opener.
      queueMicrotask(() => {
        const active = root.activeElement;
        if (active && active !== document.body && !content.contains(active)) return;
        if (active && content.contains(active)) (active as HTMLElement).blur?.();
        if (opener?.isConnected && tabbableNow(opener)) opener.focus({ preventScroll: true });
        else if (snapshot) focusNearest(snapshot, wrapper);
      });
    },
  };
  stack.push(entry);
  opened.add(entry);

  const initial =
    options.initialFocus ??
    content.querySelector<HTMLElement>("[autofocus]") ??
    tabbables(content)[0] ??
    (content.hasAttribute("tabindex") ? content : Object.assign(content, { tabIndex: -1 }));
  initial.focus({ preventScroll: true });

  let closing: Promise<void> | undefined;
  return {
    close() {
      closing ??= exit();
      return closing;
    },
  };

  async function exit(): Promise<void> {
    entry.release();
    if (!view || view.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    content.setAttribute(EXITING, "");
    await new Promise((resolve) => view.requestAnimationFrame(resolve));
    const finite = content
      .getAnimations({ subtree: true })
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime ?? 0));
    await Promise.allSettled(finite.map((animation) => animation.finished));
  }
}

/**
 * Releases every overlay still open in `portal`: the adapters call it when a surface unmounts, so an implementation
 * that never closed its overlay leaves no scroll lock, inertness or listener behind.
 */
export function disposeOverlays(portal: Element): void {
  for (const overlay of [...opened]) if (overlay.portal === portal) overlay.release();
}

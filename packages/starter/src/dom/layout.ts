import type { Definition } from "@arnilo/liveframe";
import { valueVar } from "@arnilo/liveframe/css";
import {
  childKey,
  type DomImplementation,
  type DomNode,
  type DragNode,
  dragSource,
  dropTarget,
  implement,
  place,
  reorderable,
} from "@arnilo/liveframe/dom";
import { describeDrag, glyph, layoutRoles, layoutTags, type Semantics } from "../shared.ts";
import { Box, Grid, Inline, Scroll, Separator, Stack } from "../ui.definitions.gen.ts";

const appliedStyles = new WeakMap<Element, readonly string[]>();

/** Applies `node.style` while removing dropped properties and leaving helper-owned styles (`touch-action`, `transform`) intact. */
export function applyStyle(element: HTMLElement | SVGElement, style: Readonly<Record<string, string>>): void {
  const previous = appliedStyles.get(element);
  if (previous) {
    for (const key of previous) if (!(key in style)) element.style.removeProperty(key);
  }
  const keys = Object.keys(style);
  for (const key of keys) element.style.setProperty(key, style[key] ?? "");
  appliedStyles.set(element, keys);
}

/** Sets an attribute when `value` is defined and removes it otherwise. */
export function setAttr(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

/** Toggles a boolean data attribute (`""` when present, absent when false). */
export function setFlag(element: Element, name: string, active: boolean): void {
  if (active) element.setAttribute(name, "");
  else element.removeAttribute(name);
}

/** Updates or creates a decorative icon glyph span, returning `undefined` when `name` is absent. */
export function syncIconGlyph(
  doc: Document,
  existing: HTMLSpanElement | undefined,
  name: string | undefined,
  className: string,
): HTMLSpanElement | undefined {
  if (!name) return undefined;
  const span = existing ?? doc.createElement("span");
  span.setAttribute("aria-hidden", "true");
  span.className = className;
  span.setAttribute("data-icon", name);
  span.textContent = glyph(name);
  return span;
}

const formBound = new WeakSet<Element>();

/** Creates or updates a layout container whose tag follows `props.semantics`, preserving the element when the tag matches. */
function layoutElement(
  doc: Document,
  props: { readonly semantics?: Semantics | undefined; readonly label?: string | undefined },
  className: string,
  style: Readonly<Record<string, string>>,
  domId: string,
  element: Element | undefined,
): HTMLElement {
  const { semantics, label } = props;
  const tag = semantics ? layoutTags[semantics] : "div";
  const el = element && element.localName === tag ? (element as HTMLElement) : doc.createElement(tag);
  el.id = domId;
  el.className = className;
  applyStyle(el, style);
  setAttr(
    el,
    "role",
    semantics && semantics in layoutRoles ? layoutRoles[semantics as keyof typeof layoutRoles] : undefined,
  );
  setAttr(el, "aria-label", label || undefined);
  if (semantics === "form" && !formBound.has(el)) {
    formBound.add(el);
    el.addEventListener("submit", (event) => event.preventDefault());
  }
  return el;
}

type DragState = {
  latest: DomNode<Definition, unknown>;
  readonly proxy: DragNode;
  stopSource?: (() => void) | undefined;
  stopTarget?: (() => void) | undefined;
  stopReorder?: (() => void) | undefined;
  reorderIds: string;
  ownedTabIndex: boolean;
};

const dragStates = new WeakMap<Element, DragState>();

function dragStateFor(element: HTMLElement, node: DomNode<Definition, unknown>): DragState {
  let state = dragStates.get(element);
  if (!state) {
    const entry: DragState = {
      latest: node,
      proxy: {
        get domId() {
          return entry.latest.domId;
        },
        get emit() {
          return entry.latest.emit;
        },
        get announce() {
          return entry.latest.announce;
        },
        get drag() {
          return entry.latest.drag;
        },
        get drop() {
          return entry.latest.drop;
        },
      },
      reorderIds: "",
      ownedTabIndex: false,
    };
    state = entry;
    dragStates.set(element, state);
  }
  state.latest = node;
  return state;
}

function syncDragAndDrop(element: HTMLElement, node: DomNode<Definition, unknown>): DragState {
  const state = dragStateFor(element, node);
  const hasSource = node.drag !== undefined;
  const hasTarget = node.drop !== undefined;
  if (hasSource) {
    element.tabIndex = 0;
    state.ownedTabIndex = true;
    if (!state.stopSource) state.stopSource = dragSource(element, { node: state.proxy, describe: describeDrag });
  } else {
    if (state.ownedTabIndex) {
      element.removeAttribute("tabindex");
      state.ownedTabIndex = false;
    }
    state.stopSource?.();
    state.stopSource = undefined;
  }
  if (hasTarget) {
    if (!state.stopTarget) state.stopTarget = dropTarget(element, { node: state.proxy });
  } else {
    state.stopTarget?.();
    state.stopTarget = undefined;
  }
  return state;
}

function disposeDrag(element: Element): void {
  const state = dragStates.get(element);
  if (!state) return;
  state.stopSource?.();
  state.stopTarget?.();
  state.stopReorder?.();
  dragStates.delete(element);
}

/** Finds a direct or nested child by `domId` whether `container` is already connected or still detached on first draw. */
function findChildById(container: HTMLElement, domId: string): HTMLElement | null {
  const root = container.getRootNode();
  const found =
    "getElementById" in root
      ? (root as Document | ShadowRoot).getElementById(domId)
      : container.querySelector(`[id="${CSS.escape(domId)}"]`);
  return found instanceof HTMLElement && container.contains(found) ? found : null;
}

const boxRails = new WeakMap<Element, HTMLSpanElement>();

type ScrollState = {
  readonly viewport: HTMLElement;
  inner: HTMLDivElement | undefined;
  latest: {
    start: number;
    drawn: number;
    count: number;
    step: number;
    size: string | undefined;
    emit: DomNode<typeof Scroll>["emit"];
    bound: boolean;
  };
  stop?: (() => void) | undefined;
};

const scrollStates = new WeakMap<Element, ScrollState>();

/** Layout primitives for `/dom`: `box`, `stack`, `inline`, `grid`, `scroll`, `separator`. */
export const domLayout: DomImplementation[] = [
  implement(
    Box,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const el = layoutElement(doc, node.props, node.slot("root"), node.style, node.domId, element);
      let rail = boxRails.get(el);
      if (!rail) {
        rail = doc.createElement("span");
        rail.setAttribute("aria-hidden", "true");
        boxRails.set(el, rail);
      }
      rail.className = node.slot("rail");
      place(el, [rail, ...node.children]);
      syncDragAndDrop(el, node as unknown as DomNode<Definition, unknown>);
      return el;
    },
    { dispose: disposeDrag },
  ),
  implement(
    Stack,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const el = layoutElement(doc, node.props, node.slot("root"), node.style, node.domId, element);
      place(el, node.children);
      const state = syncDragAndDrop(el, node as unknown as DomNode<Definition, unknown>);
      const hasReorder = node.events.onReorder !== undefined;
      const ids = hasReorder ? node.items.map((item) => item.id).join("\n") : "";
      if (hasReorder) {
        if (!state.stopReorder || state.reorderIds !== ids) {
          state.stopReorder?.();
          state.reorderIds = ids;
          const items = () =>
            state.latest.items.flatMap((item) => {
              const found = findChildById(el, item.domId);
              const key = childKey(item.id);
              return found && key !== undefined ? [{ key, element: found }] : [];
            });
          for (const item of items()) if (item.element.tabIndex < 0) item.element.tabIndex = 0;
          state.stopReorder = reorderable(el, {
            node: state.proxy,
            event: "onReorder",
            items,
            describe: describeDrag,
          });
        }
      } else if (state.stopReorder) {
        state.stopReorder();
        state.stopReorder = undefined;
        state.reorderIds = "";
      }
      return el;
    },
    { dispose: disposeDrag },
  ),
  implement(Inline, (node, element) => {
    const el = layoutElement(node.portal.ownerDocument, node.props, node.slot("root"), node.style, node.domId, element);
    place(el, node.children);
    return el;
  }),
  implement(Grid, (node, element) => {
    const el = layoutElement(node.portal.ownerDocument, node.props, node.slot("root"), node.style, node.domId, element);
    place(el, node.children);
    return el;
  }),
  implement(
    Scroll,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      root.className = node.slot("root");
      applyStyle(root, node.style);
      let state = scrollStates.get(root);
      const size = node.props.itemCount === undefined ? undefined : node.props.itemSize;
      const count = node.props.itemCount ?? 0;
      const start = Math.min(node.props.itemStart ?? 0, count);
      const latest = {
        start,
        drawn: node.items.length,
        count,
        step: node.props.step ?? 20,
        size,
        emit: node.emit,
        bound: !!node.events.onRange,
      };
      if (!state) {
        const viewport = doc.createElement("section");
        viewport.tabIndex = 0;
        root.append(viewport);
        state = { viewport, inner: undefined, latest };
        scrollStates.set(root, state);
      } else {
        state.latest = latest;
      }
      const windowed = size !== undefined;
      const { viewport } = state;
      viewport.setAttribute("aria-label", node.props.label);
      viewport.className = node.slot("viewport");
      viewport.style.overflowX = node.props.axis === "vertical" ? "hidden" : "auto";
      viewport.style.overflowY = node.props.axis === "horizontal" ? "hidden" : "auto";
      viewport.style.overflowAnchor = windowed ? "none" : "";

      if (windowed) {
        if (!state.inner) state.inner = doc.createElement("div");
        const reserve = (rows: number) => `calc(${rows} * var(${valueVar(size)}))`;
        state.inner.style.paddingBlockStart = reserve(start);
        state.inner.style.paddingBlockEnd = reserve(Math.max(0, count - start - node.items.length));
        place(state.inner, node.children);
        place(viewport, [state.inner]);
        if (!state.stop) {
          let frame = 0;
          let reported = "";
          const view = doc.defaultView;
          const check = () => {
            frame = 0;
            const current = state.latest;
            const row = current.size
              ? Number.parseFloat(getComputedStyle(viewport).getPropertyValue(valueVar(current.size)))
              : 0;
            if (!current.bound || !(row > 0)) return;
            const first = Math.min(current.count, Math.floor(viewport.scrollTop / row));
            const end = Math.min(current.count, Math.ceil((viewport.scrollTop + viewport.clientHeight) / row));
            const near =
              (current.start > 0 && first < current.start + current.step) ||
              (current.start + current.drawn < current.count && end > current.start + current.drawn - current.step);
            const rangeKey = `${first}:${end}`;
            if (!near || rangeKey === reported) return;
            reported = rangeKey;
            void current.emit("onRange", { start: first, end });
          };
          const schedule = () => {
            if (!frame && view) frame = view.requestAnimationFrame(check);
          };
          viewport.addEventListener("scroll", schedule, { passive: true });
          schedule();
          state.stop = () => {
            viewport.removeEventListener("scroll", schedule);
            if (frame && view) view.cancelAnimationFrame(frame);
            frame = 0;
          };
        }
      } else {
        state.stop?.();
        state.stop = undefined;
        state.inner = undefined;
        place(viewport, node.children);
      }
      return root;
    },
    {
      dispose(element) {
        const state = scrollStates.get(element);
        state?.stop?.();
        scrollStates.delete(element);
      },
    },
  ),
  implement(Separator, (node, element) => {
    const el = (element as HTMLHRElement | undefined) ?? node.portal.ownerDocument.createElement("hr");
    el.className = node.slot("root");
    applyStyle(el, node.style);
    const orientation = node.props.orientation ?? "horizontal";
    setAttr(el, "aria-orientation", orientation === "vertical" ? "vertical" : undefined);
    return el;
  }),
];

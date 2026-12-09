/**
 * Drag, drop and reorder in the browser (spec §11), shared by `/react` and `/dom`: Pointer Events and a keyboard model
 * over the app's own primitive. The helpers hold behaviour only. They set `data-drag-lifted` and `data-drag-over`, a
 * `transform` while a drag is active and `touch-action: none` on what starts one, and they raise the node's own event
 * once, at the drop, so the core's and the host's checks apply (law 4). Each listens on its own element only.
 */
import { childKey, type Drag } from "../formats/drag.ts";
import type { Json } from "../formats/tree.ts";
import type { DropTarget } from "../surface/core.ts";
import type { Announce } from "../surface/implementation.ts";

export { childKey };

/**
 * One step of a drag, for the primitive's announcement text. `lifted` names the item's key (a drag source's: its
 * payload as text); `moved` the key it now precedes (empty at the end); `over` the hovered target's `domId`.
 */
export type DragStep =
  | { readonly type: "lifted"; readonly key: string }
  | { readonly type: "moved"; readonly key: string; readonly before: string }
  | { readonly type: "over"; readonly target: string | undefined }
  | { readonly type: "dropped" }
  | { readonly type: "cancelled" };

/** The primitive's text for a step, spoken through `node.announce`; undefined or empty speaks nothing. */
export type Describe = (step: DragStep) => string | undefined;

/** What a helper reads of a node: `/dom`'s `DomNode` and `/react`'s `ImplementationProps` both fit. */
export type DragNode = {
  readonly domId: string;
  readonly emit: (...args: never[]) => unknown;
  readonly announce: Announce;
  readonly drag?: Drag | undefined;
  readonly drop?: DropTarget | undefined;
};

/** One item of a reorderable collection: a child's key (`childKey(child.id)`) and the element drawn for it. */
export type ReorderItem = { readonly key: string; readonly element: HTMLElement };

export type ReorderableOptions = {
  /** The collection's node, which offers `event`. */
  readonly node: DragNode;
  /** The node's reorder event (role `reorder`). */
  readonly event: string;
  /** The items in drawn order; read when a drag starts. */
  readonly items: () => readonly ReorderItem[];
  readonly describe: Describe;
};

export type DragSourceOptions = {
  /** The source's node, which carries `drag`. */
  readonly node: DragNode;
  readonly describe: Describe;
  /** Where a pointer drag starts; the element itself when absent. */
  readonly handle?: HTMLElement;
};

export type DropTargetOptions = {
  /** The target's node, which carries `drop`. */
  readonly node: DragNode;
};

/** CSS pixels a press moves before it becomes a drag, for mouse, touch and pen alike. */
const THRESHOLD = 4;
const LIFTED = "data-drag-lifted";
const OVER = "data-drag-over";

type Target = { readonly element: HTMLElement; readonly node: DragNode };
/** Drop targets by surface (the `domId` prefix), so a drag never reaches another surface's target. */
const registry = new Map<string, Set<Target>>();
const surfaceOf = (node: DragNode) => node.domId.slice(0, node.domId.indexOf(":"));

/** Raises the node's event; a value the core refuses is already reported as `emit-rejected`. */
function raise(node: DragNode, event: string, value: Json): void {
  try {
    void (node.emit as (event: string, value: Json) => unknown)(event, value);
  } catch {}
}

function speak(node: DragNode, describe: Describe, step: DragStep): void {
  const text = describe(step);
  if (text) node.announce(text);
}

/** A pointer drag in progress, told where the pointer is relative to where the press began. */
type Gesture = {
  move(dx: number, dy: number, x: number, y: number): void;
  drop(): void;
  cancel(): void;
};

/**
 * Turns a primary press on `handle` into a gesture once it moves `THRESHOLD` pixels: `begin`, given the press, returns
 * the gesture, or undefined to leave the press alone. The pointer is captured only then, so a click inside is still a click. The click
 * that ends a drag is swallowed. Returns the function that stops listening and cancels a gesture in progress.
 */
function pressToDrag(
  handle: HTMLElement,
  begin: (event: PointerEvent, target: EventTarget | null) => Gesture | undefined,
): () => void {
  // Capture `event.target` during `pointerdown`: once the event bubbles past a shadow boundary, the browser
  // retargets `event.target` to the shadow host, so reading `press.down.target` later in `pointermove` would miss it.
  let press:
    | { readonly down: PointerEvent; readonly target: EventTarget | null; gesture?: Gesture | undefined }
    | undefined;
  let dragged = false;
  const down = (event: PointerEvent) => {
    if (press || !event.isPrimary || event.button !== 0) return;
    press = { down: event, target: event.target };
  };
  const move = (event: PointerEvent) => {
    if (press?.down.pointerId !== event.pointerId) return;
    const dx = event.clientX - press.down.clientX;
    const dy = event.clientY - press.down.clientY;
    if (!press.gesture) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      // A helper on an element inside took this press first: a source inside a reorderable item drags, not reorders.
      press.gesture = event.defaultPrevented ? undefined : begin(press.down, press.target);
      if (!press.gesture) {
        press = undefined;
        return;
      }
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {}
    }
    event.preventDefault();
    press.gesture.move(dx, dy, event.clientX, event.clientY);
  };
  const end = (event: PointerEvent) => {
    if (press?.down.pointerId !== event.pointerId) return;
    const { gesture } = press;
    press = undefined;
    if (!gesture) return;
    dragged = event.type === "pointerup";
    if (dragged) gesture.drop();
    else gesture.cancel();
  };
  const click = (event: MouseEvent) => {
    if (!dragged) return;
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !press?.gesture) return;
    event.preventDefault();
    const { gesture } = press;
    press = undefined;
    gesture.cancel();
  };
  handle.addEventListener("pointerdown", down);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("click", click, true);
  handle.addEventListener("keydown", cancelOnEscape);
  return () => {
    press?.gesture?.cancel();
    press = undefined;
    handle.removeEventListener("pointerdown", down);
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
    handle.removeEventListener("click", click, true);
    handle.removeEventListener("keydown", cancelOnEscape);
  };
}

/** Sets `touch-action: none` on each element and returns the function that puts the old values back. */
function holdTouch(elements: readonly HTMLElement[]): () => void {
  const before = elements.map((element) => element.style.touchAction);
  for (const element of elements) element.style.touchAction = "none";
  return () => {
    for (const [i, element] of elements.entries()) element.style.touchAction = before[i] ?? "";
  };
}

/** Translates each element by its offset, keeping the inline transform it had to restore. */
function shifted(elements: readonly HTMLElement[]) {
  const before = elements.map((element) => element.style.transform);
  return {
    move(element: HTMLElement, dx: number, dy: number) {
      const i = elements.indexOf(element);
      element.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : (before[i] ?? "");
    },
    restore() {
      for (const [i, element] of elements.entries()) element.style.transform = before[i] ?? "";
    },
  };
}

/** Whether a keydown is a plain press of one of the keys a drag answers to. */
const plain = (event: KeyboardEvent) =>
  !event.defaultPrevented && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey;
const isActivate = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";
/** -1 for Up or Left, 1 for Down or Right, else 0. */
const step = (event: KeyboardEvent) =>
  event.key === "ArrowUp" || event.key === "ArrowLeft"
    ? -1
    : event.key === "ArrowDown" || event.key === "ArrowRight"
      ? 1
      : 0;

/**
 * Makes `container`'s items reorderable (spec §11): a pointer drag, or Space or Enter on a focused item, arrow keys
 * and Space or Enter again. Escape cancels and restores the order. One drop raises `event` once with `{ moved, before
 * }`; a cancelled drag, or a drop where the item started, raises nothing. Items take `touch-action: none` when the
 * helper is called, so call it again when the items change. Returns the dispose function.
 */
export function reorderable(container: HTMLElement, options: ReorderableOptions): () => void {
  const { node, event, describe } = options;
  type Lift = {
    readonly keys: readonly string[];
    readonly elements: readonly HTMLElement[];
    readonly rects: readonly DOMRect[];
    readonly from: number;
    to: number;
    readonly shift: ReturnType<typeof shifted>;
  };
  let lift: Lift | undefined;
  const items = () => options.items();
  /** The keys in the order a drop would leave them. */
  const order = (current: Lift) => {
    const keys = current.keys.filter((_, i) => i !== current.from);
    keys.splice(current.to, 0, current.keys[current.from] as string);
    return keys;
  };
  const before = (current: Lift) => order(current)[current.to + 1] ?? "";
  /** Moves each item into the slot it takes in the new order; the pointer's item follows the pointer. */
  const draw = (current: Lift, pointer?: { readonly dx: number; readonly dy: number }) => {
    const slots = new Map(order(current).map((key, i) => [key, i]));
    for (const [i, element] of current.elements.entries()) {
      const own = current.rects[i] as DOMRect;
      const slot = current.rects[slots.get(current.keys[i] as string) as number] as DOMRect;
      if (pointer && i === current.from) current.shift.move(element, pointer.dx, pointer.dy);
      else current.shift.move(element, slot.left - own.left, slot.top - own.top);
    }
  };
  const start = (index: number): Lift | undefined => {
    const list = items();
    const item = list[index];
    if (!item || lift) return undefined;
    const elements = list.map((entry) => entry.element);
    lift = {
      keys: list.map((entry) => entry.key),
      elements,
      rects: elements.map((element) => element.getBoundingClientRect()),
      from: index,
      to: index,
      shift: shifted(elements),
    };
    item.element.setAttribute(LIFTED, "");
    speak(node, describe, { type: "lifted", key: item.key });
    return lift;
  };
  const finish = (drop: boolean) => {
    const current = lift;
    if (!current) return;
    lift = undefined;
    current.shift.restore();
    current.elements[current.from]?.removeAttribute(LIFTED);
    if (drop && current.to !== current.from) {
      speak(node, describe, { type: "dropped" });
      raise(node, event, { moved: current.keys[current.from] as string, before: before(current) });
    } else speak(node, describe, { type: "cancelled" });
  };
  const moveTo = (current: Lift, to: number) => {
    const next = Math.max(0, Math.min(current.keys.length - 1, to));
    if (next === current.to) return;
    current.to = next;
    speak(node, describe, { type: "moved", key: current.keys[current.from] as string, before: before(current) });
  };
  const keydown = (event: KeyboardEvent) => {
    if (!plain(event)) return;
    if (!lift) {
      if (!isActivate(event)) return;
      const index = items().findIndex((item) => item.element === event.target);
      if (index < 0 || !start(index)) return;
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" || isActivate(event)) {
      event.preventDefault();
      finish(event.key !== "Escape");
    } else if (step(event)) {
      event.preventDefault();
      moveTo(lift, lift.to + step(event));
      draw(lift);
    } else if (event.key === "Tab") finish(false);
  };
  const focusout = (event: FocusEvent) => {
    if (lift && event.target === lift.elements[lift.from]) finish(false);
  };
  const stopPress = pressToDrag(container, (_down, rawTarget) => {
    const target = rawTarget as Node | null;
    const index = items().findIndex((item) => target && item.element.contains(target));
    const current = index < 0 ? undefined : start(index);
    if (!current) return undefined;
    return {
      move(dx, dy, x, y) {
        let nearest = current.to;
        let distance = Number.POSITIVE_INFINITY;
        current.rects.forEach((rect, i) => {
          const d = Math.hypot(rect.left + rect.width / 2 - x, rect.top + rect.height / 2 - y);
          if (d < distance) [nearest, distance] = [i, d];
        });
        moveTo(current, nearest);
        draw(current, { dx, dy });
      },
      drop: () => finish(true),
      cancel: () => finish(false),
    };
  });
  const releaseTouch = holdTouch(items().map((item) => item.element));
  container.addEventListener("keydown", keydown);
  container.addEventListener("focusout", focusout);
  return () => {
    stopPress();
    finish(false);
    releaseTouch();
    container.removeEventListener("keydown", keydown);
    container.removeEventListener("focusout", focusout);
  };
}

/**
 * Registers `element` as a drop target of its node's surface (spec §11). A source of an accepted type dropped on it
 * raises the node's drop event with the source's payload. Returns the dispose function.
 */
export function dropTarget(element: HTMLElement, options: DropTargetOptions): () => void {
  const surface = surfaceOf(options.node);
  const target: Target = { element, node: options.node };
  const targets = registry.get(surface) ?? new Set<Target>();
  registry.set(surface, targets.add(target));
  return () => {
    targets.delete(target);
    if (!targets.size) registry.delete(surface);
    element.removeAttribute(OVER);
  };
}

/** The surface's targets that accept `drag`, in document order, other than the source and what it contains. */
function accepting(source: HTMLElement, node: DragNode, drag: Drag): Target[] {
  const found = [...(registry.get(surfaceOf(node)) ?? [])].filter(
    (target) => target.node.drop?.accepts.includes(drag.type) && !source.contains(target.element),
  );
  return found.sort((a, b) =>
    a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
}

/**
 * Makes `element` a drag source for its node's `drag` (spec §11): a pointer drag from `handle`, or Space or Enter on
 * the focused element, arrow keys between the accepting targets, and Space or Enter again. Escape cancels. A drop on
 * a target raises its drop event once with the payload; anywhere else raises nothing. Returns the dispose function.
 */
export function dragSource(element: HTMLElement, options: DragSourceOptions): () => void {
  const { node, describe } = options;
  const handle = options.handle ?? element;
  type Lift = {
    readonly drag: Drag;
    readonly targets: readonly Target[];
    over: Target | undefined;
    readonly shift: ReturnType<typeof shifted>;
  };
  let lift: Lift | undefined;
  const start = (): Lift | undefined => {
    const { drag } = node;
    if (!drag || lift) return undefined;
    lift = { drag, targets: accepting(element, node, drag), over: undefined, shift: shifted([element]) };
    element.setAttribute(LIFTED, "");
    speak(node, describe, { type: "lifted", key: String(drag.value) });
    return lift;
  };
  const hover = (current: Lift, target: Target | undefined) => {
    if (current.over === target) return;
    current.over?.element.removeAttribute(OVER);
    target?.element.setAttribute(OVER, "");
    current.over = target;
    speak(node, describe, { type: "over", target: target?.node.domId });
  };
  const finish = (drop: boolean) => {
    const current = lift;
    if (!current) return;
    lift = undefined;
    current.shift.restore();
    element.removeAttribute(LIFTED);
    current.over?.element.removeAttribute(OVER);
    const event = current.over?.node.drop?.event;
    if (drop && current.over && event) {
      speak(node, describe, { type: "dropped" });
      raise(current.over.node, event, current.drag.value);
    } else speak(node, describe, { type: "cancelled" });
  };
  const keydown = (event: KeyboardEvent) => {
    if (!plain(event)) return;
    if (!lift) {
      if (event.target !== element || !isActivate(event) || !start()) return;
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" || isActivate(event)) {
      event.preventDefault();
      finish(event.key !== "Escape");
    } else if (step(event)) {
      event.preventDefault();
      const { targets, over } = lift;
      const at = over ? targets.indexOf(over) : step(event) > 0 ? -1 : targets.length;
      hover(lift, targets[Math.max(0, Math.min(targets.length - 1, at + step(event)))]);
    } else if (event.key === "Tab") finish(false);
  };
  const focusout = (event: FocusEvent) => {
    if (lift && event.target === element) finish(false);
  };
  const stopPress = pressToDrag(handle, () => {
    const current = start();
    if (!current) return undefined;
    const rects = current.targets.map((target) => target.element.getBoundingClientRect());
    return {
      move(dx, dy, x, y) {
        current.shift.move(element, dx, dy);
        // The innermost target under the pointer: the last one in document order whose rect holds it.
        let hit: Target | undefined;
        rects.forEach((rect, i) => {
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) hit = current.targets[i];
        });
        hover(current, hit);
      },
      drop: () => finish(true),
      cancel: () => finish(false),
    };
  });
  const releaseTouch = holdTouch([handle]);
  element.addEventListener("keydown", keydown);
  element.addEventListener("focusout", focusout);
  return () => {
    stopPress();
    finish(false);
    releaseTouch();
    element.removeEventListener("keydown", keydown);
    element.removeEventListener("focusout", focusout);
  };
}

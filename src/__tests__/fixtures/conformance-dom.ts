// DOM implementations of the conformance fixture catalog, written as an app would write them on `/dom`, and the
// page options of `conformance-dom-client.ts`. Each `mode` is one broken subject a shared case must catch.
import {
  childKey,
  type DomImplementation,
  type DomNode,
  type DragNode,
  dragSource,
  dropTarget,
  implement,
  openOverlay,
  place,
  reorderable,
} from "../../dom/index.ts";
import {
  type Capabilities,
  type Definition,
  type IntentOrigin,
  type Json,
  type Result,
  validateCapabilities,
  validateDesignSystem,
  validateTheme,
} from "../../index.ts";
import {
  allButTwo,
  attachmentsResource,
  catalog,
  conformanceCapabilities,
  conformanceCatalog,
  manifest,
  widened,
  withPagedList,
} from "./conformance-intents.ts";
import agentHome from "./proof/agent-home.manifest.json" with { type: "json" };
import proofCapabilities from "./proof/capabilities.json" with { type: "json" };
import certifiedSystem from "./proof/certified.design-system.json" with { type: "json" };
import certifiedTheme from "./proof/certified.theme.json" with { type: "json" };
import rackSystem from "./proof/rack.design-system.json" with { type: "json" };
import rackTheme from "./proof/rack.theme.json" with { type: "json" };
import * as slots from "./slot-layout.tsx";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

/** What the `forward-local` subject sends to the host: the `setLocal` intents its buttons raise. */
export const forwarded: { intent: unknown; origin: IntentOrigin }[] = [];

type Node = DomNode<Definition, Record<string, Json>>;
const fallback = () => Object.assign(document.createElement("p"), { textContent: "Unavailable" });

/** Root slot class and style-prop declarations, written on every draw. */
function styled(element: HTMLElement, node: Node, mode: string): void {
  const root = node.slot("root");
  if (mode === "slot" && node.kind === "text") element.removeAttribute("class");
  else element.className = root;
  if (mode === "shorthand" && node.kind === "stack") {
    writeChanged(element, node.style);
    return;
  }
  element.removeAttribute("style");
  for (const [name, value] of Object.entries(node.style)) element.style.setProperty(name, value);
}
const written = new WeakMap<Element, Readonly<Record<string, string>>>();
/** The `shorthand` subject: writes `padding` and `padding-top`, and on an update only those that changed. */
function writeChanged(element: HTMLElement, style: Readonly<Record<string, string>>): void {
  const next: Record<string, string> = {};
  if (style["padding-inline-start"]) next.padding = style["padding-inline-start"];
  if (style["padding-block-start"]) next["padding-top"] = style["padding-block-start"];
  const last = written.get(element);
  for (const [name, value] of Object.entries(next)) if (last?.[name] !== value) element.style.setProperty(name, value);
  written.set(element, next);
}

/** The native form whose fields stay local until a submit, as the React fixture's `ObjectForm`. */
function form(node: Node, element: Element | undefined): Element {
  const root = (element as HTMLFormElement | undefined) ?? document.createElement("form");
  if (!element) {
    root.setAttribute("aria-label", "Commit fields");
    const reason = Object.assign(document.createElement("input"), { name: "reason", defaultValue: "initial" });
    const confirm = Object.assign(document.createElement("input"), { type: "checkbox", name: "confirm" });
    const label = (text: string, input: HTMLInputElement) => {
      const wrapper = document.createElement("label");
      wrapper.append(text, input);
      return wrapper;
    };
    const submit = Object.assign(document.createElement("button"), { type: "submit", textContent: "Submit fields" });
    root.append(label("Reason", reason), label("Confirm", confirm), submit);
    root.addEventListener("submit", (event) => {
      event.preventDefault();
      const fields = new FormData(root);
      node.emit("onSubmit", { reason: String(fields.get("reason") ?? ""), confirm: fields.has("confirm") });
    });
  }
  styled(root, node, "");
  return root;
}

/** A text field holding its own draft; it raises `onChange` with the draft on blur, bounded in code points. */
function textField(node: Node, element: Element | undefined, mode: string): Element {
  const input = (element as HTMLInputElement | undefined) ?? document.createElement("input");
  if (!element) {
    input.value = String(node.props.value ?? "");
    let last = input.value;
    input.addEventListener("input", () => {
      const max = node.props.maxLength;
      if (mode !== "utf16" && max !== undefined && Array.from(input.value).length > Number(max)) input.value = last;
      last = input.value;
    });
    input.addEventListener("blur", () => void node.emit("onChange", input.value));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") void node.emit("onCommit", input.value);
    });
  }
  if (mode === "no-dom-id") input.removeAttribute("id");
  else input.id = node.domId;
  input.setAttribute("aria-label", String(node.props.label));
  if (mode === "utf16" && node.props.maxLength !== undefined) input.maxLength = Number(node.props.maxLength);
  styled(input, node, mode);
  return input;
}

function button(node: Node, element: Element | undefined, mode: string): Element {
  const root = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
  if (!element) {
    root.type = "button";
    root.addEventListener("click", () => {
      if (mode === "forward-local" && node.events.onPress?.type === "setLocal")
        forwarded.push({
          intent: { type: "setLocal", label: node.props.label },
          origin: { surfaceId: "local", revision: 1, nodeId: node.domId, event: "onPress" },
        });
      if (node.events.onSelectionChange) node.emit("onSelectionChange", allButTwo);
      else node.emit(mode === "undeclared" ? "missing" : "onPress", mode === "wrong-value" ? "bad" : undefined);
    });
  }
  root.textContent = String(node.props.label);
  if (mode === "no-key-id") root.removeAttribute("id");
  else root.id = node.domId;
  root.toggleAttribute("data-selected", mode !== "selected" && Boolean(node.props.pressed));
  styled(root, node, mode);
  if (mode === "parts-no-class") root.removeAttribute("class");
  return root;
}

/**
 * A modal dialog drawn into the surface's portal on `openOverlay` alone: scroll lock, inert background, Escape and an
 * exit that plays out. The mutants break one part each: `scope` draws outside the portal, `no-lock` opens it modeless
 * and `instant-exit` removes it without waiting for the exit.
 */
type Overlay = { open: boolean; seen: boolean; close(): void };
const overlays = new WeakMap<Element, Overlay>();
function dialog(node: Node, element: Element | undefined, mode: string): Element {
  const root = (element as HTMLElement | undefined) ?? document.createElement("div");
  styled(root, node, mode);
  const state = overlays.get(root) ?? { open: false, seen: false, close() {} };
  overlays.set(root, state);
  // The `open` prop opens or closes it when it changes; Escape closes it locally.
  const open = Boolean(node.props.open);
  if (open !== state.seen) {
    state.seen = open;
    if (open && !state.open) {
      state.open = true;
      const backdrop = document.createElement("div");
      backdrop.className = node.slot("backdrop");
      const content = document.createElement("div");
      content.setAttribute("role", "dialog");
      content.tabIndex = -1;
      content.setAttribute("aria-label", String(node.props.label));
      content.append("Overlay content");
      backdrop.append(content);
      (mode === "scope" ? document.body : node.portal).append(backdrop);
      const handle = openOverlay(backdrop, {
        modal: mode !== "no-lock",
        initialFocus: content,
        onDismiss: () => state.close(),
      });
      state.close = () => {
        state.open = false;
        state.close = () => {};
        if (mode === "instant-exit") {
          void handle.close();
          backdrop.remove();
        } else void handle.close().then(() => backdrop.remove());
      };
    } else if (!open && state.open) state.close();
  }
  return root;
}

/** The node each drag element was last drawn for; the helpers read it through `latest`. */
const drawnDrags = new WeakMap<Element, Node>();
/** What tears down an element's drag helpers, called when the adapter disposes the element. */
const cleanups = new WeakMap<Element, () => void>();
function latest(root: Element): DragNode {
  const now = () => drawnDrags.get(root) as Node;
  return {
    get domId() {
      return now().domId;
    },
    get emit() {
      return now().emit;
    },
    get announce() {
      return now().announce;
    },
    get drag() {
      return now().drag;
    },
    get drop() {
      return now().drop;
    },
  };
}
const quiet = () => undefined;
const itemsOf = new WeakMap<Element, Map<string, HTMLElement>>();
/** A stack whose children reorder: each drawn in a focusable item. `no-reorder` draws them but never moves one. */
function sortable(node: Node, element: Element | undefined, mode: string): Element {
  const root = (element as HTMLElement | undefined) ?? document.createElement("div");
  drawnDrags.set(root, node);
  styled(root, node, mode);
  root.id = node.domId;
  const wrappers = itemsOf.get(root) ?? new Map<string, HTMLElement>();
  itemsOf.set(root, wrappers);
  const drawn = node.items.map((item) => {
    let wrapper = wrappers.get(item.id);
    if (!wrapper) {
      wrapper = Object.assign(document.createElement("div"), { tabIndex: 0 });
      wrapper.dataset.reorderItem = "";
      wrapper.dataset.key = childKey(item.id) ?? "";
      wrappers.set(item.id, wrapper);
    }
    place(wrapper, [item.render()]);
    return wrapper;
  });
  for (const [id, wrapper] of wrappers) if (!drawn.includes(wrapper)) wrappers.delete(id);
  place(root, drawn);
  if (!element && mode !== "no-reorder")
    cleanups.set(
      root,
      reorderable(root, {
        node: latest(root),
        event: "onReorder",
        items: () =>
          [...root.querySelectorAll<HTMLElement>(":scope > [data-reorder-item]")].map((wrapper) => ({
            key: wrapper.dataset.key ?? "",
            element: wrapper,
          })),
        describe: quiet,
      }),
    );
  return root;
}

/** Everything else: a box with its children and its `text`, a drag source or drop target when it declares one. */
function box(node: Node, element: Element | undefined, mode: string): Element {
  const root = (element as HTMLElement | undefined) ?? document.createElement("div");
  styled(root, node, mode);
  if ((node.drag || node.drop) && !element) {
    drawnDrags.set(root, node);
    const stops = [
      node.drag ? dragSource(root, { node: latest(root), describe: quiet }) : undefined,
      node.drop ? dropTarget(root, { node: latest(root) }) : undefined,
    ];
    if (node.drag) root.tabIndex = 0;
    root.toggleAttribute("data-drag-source", Boolean(node.drag));
    root.toggleAttribute("data-drop-target", Boolean(node.drop));
    cleanups.set(root, () => {
      for (const stop of stops) stop?.();
    });
  }
  if (drawnDrags.has(root)) drawnDrags.set(root, node);
  if (mode === "id" && node.kind === "hint") root.removeAttribute("id");
  else root.id = node.domId;
  let text = root.lastChild?.nodeType === 3 ? (root.lastChild as Text) : undefined;
  text ??= document.createTextNode("");
  text.data = typeof node.props.text === "string" ? node.props.text : "";
  const kept = stale.get(root) ?? new Map<string, Element>();
  if (mode === "stale-children" && node.kind === "stack") {
    // Keeps drawing children the renderer removed.
    for (const item of node.items) kept.set(item.id, item.render());
    stale.set(root, kept);
    place(root, [...kept.values(), text]);
  } else if (mode === "proxy-text" && node.kind === "stack")
    // Draws text children from their props instead of through the renderer, so a failed binding is ignored.
    place(root, [
      ...node.items.map((item) =>
        item.kind === "text"
          ? Object.assign(document.createElement("div"), { className: item.slot("root") })
          : item.render(),
      ),
      text,
    ]);
  else if (mode === "replace" && node.kind === "stack")
    // Draws copies of its children instead of the elements the renderer drew, so none survives a revision.
    place(root, [...node.children.map((child) => child.cloneNode(true)), text]);
  else place(root, [...node.children, text]);
  if (mode === "context" && node.kind === "stack" && !element) {
    // Re-creates its children when the scope changes, as a primitive reading the theme would.
    new MutationObserver(() => {
      for (const child of [...root.children]) child.replaceWith(child.cloneNode(true));
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-lf-theme"] });
  }
  return root;
}
const stale = new WeakMap<Element, Map<string, Element>>();

/** The node each `pagedList` element was last drawn for, so its `Widen` button writes through the current view. */
const drawnLists = new WeakMap<Element, Node>();
/**
 * Reads a page of its `rows` handle when first drawn, and another on `Load more`; draws each row's `title`, and its
 * stored `width` as `data-width`.
 */
function pagedList(node: Node, element: Element | undefined): Element {
  const root = (element as HTMLElement | undefined) ?? document.createElement("div");
  const width = (node.view?.value as { width?: unknown } | undefined)?.width;
  if (width === undefined) root.removeAttribute("data-width");
  else root.setAttribute("data-width", String(width));
  drawnLists.set(root, node);
  if (element) return element;
  styled(root, node, "");
  const list = document.createElement("ul");
  list.setAttribute("aria-label", String(node.props.label));
  const more = Object.assign(document.createElement("button"), { type: "button", textContent: "Load more" });
  root.append(list, more);
  const reader = node.resource("rows");
  let cursor: string | undefined;
  const load = () =>
    reader.read({ ...(cursor ? { cursor } : {}), limit: 20 }).then(
      (page) => {
        cursor = page.next;
        for (const row of page.rows)
          list.append(
            Object.assign(document.createElement("li"), { textContent: String((row as { title?: unknown }).title) }),
          );
      },
      () => {},
    );
  const widen = Object.assign(document.createElement("button"), { type: "button", textContent: "Widen" });
  widen.addEventListener("click", () => drawnLists.get(root)?.view?.set(widened));
  root.append(widen);
  more.addEventListener("click", load);
  void load();
  return root;
}

/** The node each `filePicker` element was last drawn for, so `Upload` raises through the current node. */
const drawnPickers = new WeakMap<Element, Node>();
/** Uploads a small text file through the app's uploader on `Upload`, then raises `onUpload` with its handle. */
function filePicker(node: Node, element: Element | undefined): Element {
  const root = (element as HTMLElement | undefined) ?? document.createElement("div");
  drawnPickers.set(root, node);
  if (element) return element;
  styled(root, node, "");
  const trigger = Object.assign(document.createElement("button"), { type: "button", textContent: "Upload" });
  trigger.addEventListener("click", () => {
    const current = drawnPickers.get(root);
    current?.upload(new Blob(["conformance"], { type: "text/plain" }), { resource: attachmentsResource }).then(
      (handle) => current.emit("onUpload", handle),
      () => {},
    );
  });
  root.append(trigger);
  return root;
}

export function domImplementations(mode = ""): DomImplementation[] {
  return conformanceCatalog(mode !== "no-rate").definitions.map((definition) =>
    implement<Definition, Record<string, Json>>(
      definition,
      (node, element) => {
        if (mode === "throw" && definition.kind === "button") throw new Error("Broken button");
        if (definition.kind === "stack" && node.props.semantics === "form") return form(node, element);
        if (definition.kind === "stack" && node.events.onReorder) return sortable(node, element, mode);
        if (definition.kind === "textField") return textField(node, element, mode);
        if (definition.kind === "button") return button(node, element, mode);
        if (definition.kind === "dialog") return dialog(node, element, mode);
        if (definition.kind === "pagedList") return pagedList(node, element);
        if (definition.kind === "filePicker") return filePicker(node, element);
        return box(node, element, mode);
      },
      {
        dispose: (element) => {
          overlays.get(element)?.close();
          cleanups.get(element)?.();
        },
      },
    ),
  );
}

export const domPageOptions = {
  catalog,
  capabilities: conformanceCapabilities,
  manifest,
  themes: [certifiedTheme, rackTheme].map((theme) => value(validateTheme(theme, catalog.vocabulary))),
  designSystems: [certifiedSystem, rackSystem].map((system) =>
    value(validateDesignSystem(withPagedList(system), { catalog, registry: {} })),
  ),
  fallback,
};

/**
 * The page options of the slot run (plan 053 Task 9a): the proof catalog with one slot kind, whose region draws what
 * the page's filler returns. `ignore-fill` is the subject that draws an empty region instead.
 */
export const domSlotPageOptions = {
  catalog: slots.catalog,
  capabilities: value(validateCapabilities(proofCapabilities)) as Capabilities,
  manifest: agentHome,
  themes: [certifiedTheme, rackTheme].map((theme) => value(validateTheme(theme, slots.catalog.vocabulary))),
  designSystems: [certifiedSystem, rackSystem].map((system) =>
    value(
      validateDesignSystem(
        { ...system, recipes: { ...system.recipes, "region.default.root.rest": {} } },
        { catalog: slots.catalog, registry: {} },
      ),
    ),
  ),
  fallback,
};

export const domSlotImplementations = (mode = ""): DomImplementation[] =>
  mode === "ignore-fill"
    ? slots.catalog.definitions.map((definition, i) =>
        definition.kind === "region"
          ? implement(definition, (node, element) => {
              const drawn = (element ?? document.createElement("div")) as HTMLElement;
              drawn.className = node.slot("root");
              return drawn;
            })
          : (slots.domImplementations[i] as DomImplementation),
      )
    : slots.domImplementations;

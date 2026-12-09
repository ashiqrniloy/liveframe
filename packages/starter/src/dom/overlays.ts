import {
  applePlatform,
  type DomImplementation,
  type DomItem,
  type DomNode,
  implement,
  type OverlayHandle,
  openOverlay,
  place,
} from "@arnilo/liveframe/dom";
import { ariaKeyShortcuts } from "@arnilo/liveframe/surface";
import { hostValue } from "../shared.ts";
import { Dialog, Menu, MenuItem, Popover, Select, Tooltip } from "../ui.definitions.gen.ts";
import { MenuItem as MenuItemV2 } from "../ui.v2.definitions.gen.ts";
import { applyStyle, setAttr, setFlag, syncIconGlyph } from "./layout.ts";

/** Positions a floating overlay element in `node.portal` anchored below (or above) `anchor`. */
function positionBelow(anchor: HTMLElement, floating: HTMLElement, gap = 4): void {
  const view = anchor.ownerDocument.defaultView;
  const rect = anchor.getBoundingClientRect();
  floating.style.position = "fixed";
  floating.style.minWidth = `${Math.round(rect.width)}px`;
  floating.style.left = `${Math.max(0, Math.round(rect.left))}px`;
  floating.style.top = `${Math.max(0, Math.round(rect.bottom + gap))}px`;
  if (!view) return;
  const box = floating.getBoundingClientRect();
  if (box.right > view.innerWidth) {
    floating.style.left = `${Math.max(0, Math.round(view.innerWidth - box.width - 8))}px`;
  }
  if (box.bottom > view.innerHeight && rect.top - box.height - gap >= 0) {
    floating.style.top = `${Math.max(0, Math.round(rect.top - box.height - gap))}px`;
  }
}

/** Moves focus among enabled items in a vertical list (`listbox` or `menu`). */
function moveListFocus(
  items: readonly HTMLElement[],
  current: Element | null,
  direction: "next" | "prev" | "first" | "last",
): HTMLElement | undefined {
  const enabled = items.filter((item) => item.getAttribute("aria-disabled") !== "true");
  if (enabled.length === 0) return undefined;
  let target: HTMLElement | undefined;
  if (direction === "first") target = enabled[0];
  else if (direction === "last") target = enabled.at(-1);
  else {
    const index = current instanceof HTMLElement ? enabled.indexOf(current) : -1;
    const step = direction === "next" ? 1 : -1;
    target =
      index === -1
        ? direction === "next"
          ? enabled[0]
          : enabled.at(-1)
        : enabled[(index + step + enabled.length) % enabled.length];
  }
  target?.focus({ preventScroll: true });
  return target;
}

type SelectOption = { readonly value: string; readonly label: string; readonly disabled?: boolean | undefined };
type SelectState = {
  readonly label: HTMLLabelElement;
  readonly trigger: HTMLButtonElement;
  readonly valueText: HTMLSpanElement;
  readonly value: ReturnType<typeof hostValue<string | null>>;
  latest: DomNode<typeof Select>;
  options: readonly SelectOption[];
  open: boolean;
  layer: HTMLDivElement | undefined;
  handle: OverlayHandle | undefined;
  close(): void;
  openList(focusEdge?: "first" | "last"): void;
  renderOptions(): void;
};
const selectStates = new WeakMap<Element, SelectState>();

type MenuState = {
  readonly trigger: HTMLButtonElement;
  latest: DomNode<typeof Menu>;
  open: boolean;
  layer: HTMLDivElement | undefined;
  list: HTMLDivElement | undefined;
  handle: OverlayHandle | undefined;
  close(): void;
  openMenu(focusEdge?: "first" | "last"): void;
  renderItems(): void;
};
const menuStates = new WeakMap<Element, MenuState>();

type PopoverState = {
  readonly trigger: HTMLButtonElement;
  latest: DomNode<typeof Popover>;
  open: boolean;
  layer: HTMLDivElement | undefined;
  handle: OverlayHandle | undefined;
  close(): void;
  openPopover(): void;
};
const popoverStates = new WeakMap<Element, PopoverState>();

type DialogState = {
  readonly open: ReturnType<typeof hostValue<boolean>>;
  latest: DomNode<typeof Dialog>;
  backdrop: HTMLDivElement | undefined;
  dialog: HTMLDivElement | undefined;
  title: HTMLHeadingElement | undefined;
  closeButton: HTMLButtonElement | undefined;
  handle: OverlayHandle | undefined;
  closingToken: number;
  mountOpen(): void;
  dismiss(fromUser: boolean): void;
  cleanup(): void;
};
const dialogStates = new WeakMap<Element, DialogState>();

type TooltipState = {
  readonly trigger: HTMLSpanElement;
  latest: DomNode<typeof Tooltip>;
  bubble: HTMLDivElement | undefined;
  open: boolean;
  show(): void;
  hide(): void;
};
const tooltipStates = new WeakMap<Element, TooltipState>();

function drawMenuItem(node: DomNode<typeof MenuItem>, element: Element | undefined): Element {
  const doc = node.portal.ownerDocument;
  const el = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
  el.id = node.domId;
  el.setAttribute("role", "menuitem");
  el.className = node.slot("root");
  applyStyle(el, node.style);
  const disabled = node.props.disabled ?? false;
  el.tabIndex = disabled ? -1 : 0;
  setFlag(el, "data-disabled", disabled);
  setAttr(el, "aria-disabled", disabled ? "true" : undefined);
  setAttr(el, "aria-keyshortcuts", ariaKeyShortcuts(node.keys, { apple: applePlatform() }));
  const icon = syncIconGlyph(doc, undefined, node.props.icon, node.slot("icon"));
  const label = doc.createElement("span");
  label.className = node.slot("label");
  label.textContent = node.props.label;
  place(el, icon ? [icon, label] : [label]);
  return el;
}

export const domMenuItem = implement(MenuItem, drawMenuItem);

/** `starter.ui@2` bindings for the overlay kinds whose definitions v2 narrows. */
export const domOverlaysV2Entries: readonly (readonly [DomImplementation, DomImplementation])[] = [
  [
    domMenuItem,
    implement(
      MenuItemV2,
      drawMenuItem as unknown as (n: DomNode<typeof MenuItemV2>, e: Element | undefined) => Element,
    ),
  ],
];

/** Populates a menu's listbox with elements for `items`, matching the React menu's slots, icons and shortcuts. */
function buildMenuItemElement(
  doc: Document,
  item: DomItem,
  apple: boolean,
  onActivate: (item: DomItem) => void,
): HTMLDivElement {
  const el = doc.createElement("div");
  el.id = item.domId;
  el.setAttribute("role", "menuitem");
  el.className = item.slot("root");
  applyStyle(el, item.style);
  const disabled = item.props.disabled === true;
  el.tabIndex = disabled ? -1 : 0;
  setFlag(el, "data-disabled", disabled);
  setAttr(el, "aria-disabled", disabled ? "true" : undefined);
  setAttr(el, "aria-keyshortcuts", ariaKeyShortcuts(item.keys, { apple }));
  const iconName = typeof item.props.icon === "string" ? item.props.icon : undefined;
  const icon = syncIconGlyph(doc, undefined, iconName, item.slot("icon"));
  const label = doc.createElement("span");
  label.className = item.slot("label");
  label.textContent = String(item.props.label ?? "");
  if (icon) el.append(icon);
  el.append(label);
  el.addEventListener("click", () => {
    if (!disabled) onActivate(item);
  });
  return el;
}

/** Overlay primitives for `/dom`: `select`, `menu`, `menuItem`, `popover`, `dialog`, `tooltip`. */
export const domOverlays: DomImplementation[] = [
  implement(
    Select,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      let state = selectStates.get(root);
      if (!state) {
        const label = doc.createElement("label");
        const trigger = doc.createElement("button");
        trigger.type = "button";
        const valueText = doc.createElement("span");
        trigger.append(valueText);
        root.append(label, trigger);
        const value = hostValue<string | null>(node.props.value ?? null);
        const entry: SelectState = {
          label,
          trigger,
          valueText,
          value,
          latest: node,
          options: node.props.options,
          open: false,
          layer: undefined,
          handle: undefined,
          close() {
            if (!entry.open) return;
            entry.open = false;
            entry.trigger.setAttribute("aria-expanded", "false");
            const layer = entry.layer;
            const handle = entry.handle;
            entry.layer = undefined;
            entry.handle = undefined;
            if (handle) {
              void handle.close().then(() => {
                if (entry.layer !== layer) layer?.remove();
              });
            } else {
              layer?.remove();
            }
          },
          renderOptions() {
            const list = entry.layer;
            if (!list) return;
            const d = entry.latest.portal.ownerDocument;
            const current = entry.value.get();
            const optionClass = entry.latest.slot("option");
            const nodes: HTMLDivElement[] = [];
            for (const opt of entry.options) {
              const item = d.createElement("div");
              const selected = opt.value === current;
              const disabled = opt.disabled ?? false;
              item.setAttribute("role", "option");
              item.className = optionClass;
              item.textContent = opt.label;
              item.tabIndex = disabled ? -1 : 0;
              item.setAttribute("aria-selected", selected ? "true" : "false");
              setFlag(item, "data-selected", selected);
              setFlag(item, "data-disabled", disabled);
              setAttr(item, "aria-disabled", disabled ? "true" : undefined);
              item.dataset.value = opt.value;
              item.addEventListener("click", () => {
                if (disabled) return;
                entry.value.set(opt.value);
                entry.valueText.textContent = opt.label;
                entry.close();
                void entry.latest.emit("onChange", opt.value);
              });
              nodes.push(item);
            }
            place(list, nodes);
          },
          openList(focusEdge) {
            if (entry.open || entry.latest.props.disabled) return;
            const d = entry.latest.portal.ownerDocument;
            const list = d.createElement("div");
            list.setAttribute("role", "listbox");
            list.setAttribute("aria-label", entry.latest.props.label);
            list.className = entry.latest.slot("list");
            entry.layer = list;
            entry.open = true;
            entry.trigger.setAttribute("aria-expanded", "true");
            entry.renderOptions();
            entry.latest.portal.append(list);
            positionBelow(entry.trigger, list);

            list.addEventListener("keydown", (event) => {
              const items = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
              const active = (list.getRootNode() as Document | ShadowRoot).activeElement;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveListFocus(items, active, "next");
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveListFocus(items, active, "prev");
              } else if (event.key === "Home") {
                event.preventDefault();
                moveListFocus(items, active, "first");
              } else if (event.key === "End") {
                event.preventDefault();
                moveListFocus(items, active, "last");
              } else if (event.key === "Enter" || event.key === " ") {
                if (
                  active instanceof HTMLElement &&
                  list.contains(active) &&
                  active.getAttribute("role") === "option"
                ) {
                  event.preventDefault();
                  active.click();
                }
              }
            });

            const items = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
            const selectedEl = items.find(
              (item) => item.getAttribute("aria-selected") === "true" && item.getAttribute("aria-disabled") !== "true",
            );
            const firstEnabled = items.find((item) => item.getAttribute("aria-disabled") !== "true");
            const lastEnabled = [...items].reverse().find((item) => item.getAttribute("aria-disabled") !== "true");
            const initialFocus =
              focusEdge === "last" ? lastEnabled : focusEdge === "first" ? firstEnabled : (selectedEl ?? firstEnabled);

            entry.handle = openOverlay(list, {
              modal: false,
              restoreFocus: entry.trigger,
              initialFocus,
              dismiss: { escape: true, outsidePress: true },
              onDismiss: () => entry.close(),
            });
          },
        };
        trigger.addEventListener("click", () => {
          if (entry.open) entry.close();
          else entry.openList();
        });
        trigger.addEventListener("keydown", (event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            entry.openList("first");
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            entry.openList("last");
          }
        });
        state = entry;
        selectStates.set(root, state);
      }
      state.latest = node;
      state.options = node.props.options;
      const [selected] = state.value.sync(node.props.value ?? null);
      const disabled = node.props.disabled ?? false;
      const labelId = `${node.domId}-label`;

      root.className = node.slot("root");
      applyStyle(root, node.style);
      state.label.id = labelId;
      state.label.className = node.slot("label");
      state.label.htmlFor = node.domId;
      state.label.textContent = node.props.label;
      state.trigger.id = node.domId;
      state.trigger.className = node.slot("trigger");
      state.trigger.disabled = disabled;
      state.trigger.setAttribute("aria-haspopup", "listbox");
      state.trigger.setAttribute("aria-expanded", state.open ? "true" : "false");
      state.trigger.setAttribute("aria-labelledby", labelId);
      setFlag(state.trigger, "data-disabled", disabled);
      const chosen = node.props.options.find((opt) => opt.value === selected);
      state.valueText.textContent = chosen?.label ?? "";

      if (disabled && state.open) state.close();
      else if (state.open && state.layer) {
        state.layer.className = node.slot("list");
        state.renderOptions();
      }
      return root;
    },
    {
      dispose(element) {
        const state = selectStates.get(element);
        if (!state) return;
        const layer = state.layer;
        state.open = false;
        state.layer = undefined;
        void state.handle?.close();
        state.handle = undefined;
        layer?.remove();
        selectStates.delete(element);
      },
    },
  ),
  implement(
    Menu,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      let state = menuStates.get(root);
      if (!state) {
        const trigger = doc.createElement("button");
        trigger.type = "button";
        root.append(trigger);
        const entry: MenuState = {
          trigger,
          latest: node,
          open: false,
          layer: undefined,
          list: undefined,
          handle: undefined,
          close() {
            if (!entry.open) return;
            entry.open = false;
            entry.trigger.setAttribute("aria-expanded", "false");
            const layer = entry.layer;
            const handle = entry.handle;
            entry.layer = undefined;
            entry.list = undefined;
            entry.handle = undefined;
            if (handle) {
              void handle.close().then(() => {
                if (entry.layer !== layer) layer?.remove();
              });
            } else {
              layer?.remove();
            }
          },
          renderItems() {
            const list = entry.list;
            if (!list) return;
            const d = entry.latest.portal.ownerDocument;
            const apple = applePlatform();
            const children = entry.latest.items.map((item) =>
              buildMenuItemElement(d, item, apple, (activated) => {
                entry.close();
                void activated.emit("onPress");
              }),
            );
            place(list, children);
          },
          openMenu(focusEdge) {
            if (entry.open || entry.latest.props.disabled) return;
            const d = entry.latest.portal.ownerDocument;
            const layer = d.createElement("div");
            layer.className = entry.latest.slot("content");
            layer.setAttribute("data-open", "");
            const list = d.createElement("div");
            list.setAttribute("role", "menu");
            list.setAttribute("aria-label", entry.latest.props.label);
            layer.append(list);
            entry.layer = layer;
            entry.list = list;
            entry.open = true;
            entry.trigger.setAttribute("aria-expanded", "true");
            entry.renderItems();
            entry.latest.portal.append(layer);
            positionBelow(entry.trigger, layer);

            list.addEventListener("keydown", (event) => {
              const items = [...list.querySelectorAll<HTMLElement>('[role="menuitem"]')];
              const active = (list.getRootNode() as Document | ShadowRoot).activeElement;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveListFocus(items, active, "next");
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveListFocus(items, active, "prev");
              } else if (event.key === "Home") {
                event.preventDefault();
                moveListFocus(items, active, "first");
              } else if (event.key === "End") {
                event.preventDefault();
                moveListFocus(items, active, "last");
              } else if (event.key === "Enter" || event.key === " ") {
                if (
                  active instanceof HTMLElement &&
                  list.contains(active) &&
                  active.getAttribute("role") === "menuitem"
                ) {
                  event.preventDefault();
                  active.click();
                }
              }
            });

            const items = [...list.querySelectorAll<HTMLElement>('[role="menuitem"]')];
            const firstEnabled = items.find((item) => item.getAttribute("aria-disabled") !== "true");
            const lastEnabled = [...items].reverse().find((item) => item.getAttribute("aria-disabled") !== "true");
            const initialFocus = focusEdge === "last" ? lastEnabled : (firstEnabled ?? list);

            entry.handle = openOverlay(layer, {
              modal: false,
              restoreFocus: entry.trigger,
              initialFocus,
              dismiss: { escape: true, outsidePress: true },
              onDismiss: () => entry.close(),
            });
          },
        };
        trigger.addEventListener("click", () => {
          if (entry.open) entry.close();
          else entry.openMenu();
        });
        trigger.addEventListener("keydown", (event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            entry.openMenu("first");
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            entry.openMenu("last");
          }
        });
        state = entry;
        menuStates.set(root, state);
      }
      state.latest = node;
      const disabled = node.props.disabled ?? false;
      root.className = node.slot("root");
      applyStyle(root, node.style);
      state.trigger.id = node.domId;
      state.trigger.className = node.slot("trigger");
      state.trigger.textContent = node.props.label;
      state.trigger.disabled = disabled;
      state.trigger.setAttribute("aria-haspopup", "menu");
      state.trigger.setAttribute("aria-expanded", state.open ? "true" : "false");
      setFlag(state.trigger, "data-disabled", disabled);

      if (disabled && state.open) state.close();
      else if (state.open && state.layer && state.list) {
        state.layer.className = node.slot("content");
        state.list.setAttribute("aria-label", node.props.label);
        state.renderItems();
      }
      return root;
    },
    {
      dispose(element) {
        const state = menuStates.get(element);
        if (!state) return;
        const layer = state.layer;
        state.open = false;
        state.layer = undefined;
        state.list = undefined;
        void state.handle?.close();
        state.handle = undefined;
        layer?.remove();
        menuStates.delete(element);
      },
    },
  ),
  domMenuItem,
  implement(
    Popover,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      let state = popoverStates.get(root);
      if (!state) {
        const trigger = doc.createElement("button");
        trigger.type = "button";
        root.append(trigger);
        const entry: PopoverState = {
          trigger,
          latest: node,
          open: false,
          layer: undefined,
          handle: undefined,
          close() {
            if (!entry.open) return;
            entry.open = false;
            entry.trigger.setAttribute("aria-expanded", "false");
            const layer = entry.layer;
            const handle = entry.handle;
            entry.layer = undefined;
            entry.handle = undefined;
            if (handle) {
              void handle.close().then(() => {
                if (entry.layer !== layer) layer?.remove();
              });
            } else {
              layer?.remove();
            }
          },
          openPopover() {
            if (entry.open) return;
            const d = entry.latest.portal.ownerDocument;
            const layer = d.createElement("div");
            layer.setAttribute("role", "dialog");
            layer.setAttribute("aria-label", entry.latest.props.label);
            layer.className = entry.latest.slot("content");
            layer.setAttribute("data-open", "");
            place(layer, entry.latest.children);
            entry.layer = layer;
            entry.open = true;
            entry.trigger.setAttribute("aria-expanded", "true");
            entry.latest.portal.append(layer);
            positionBelow(entry.trigger, layer);

            entry.handle = openOverlay(layer, {
              modal: false,
              restoreFocus: entry.trigger,
              dismiss: { escape: true, outsidePress: true },
              onDismiss: () => entry.close(),
            });
          },
        };
        trigger.addEventListener("click", () => {
          if (entry.open) entry.close();
          else entry.openPopover();
        });
        state = entry;
        popoverStates.set(root, state);
      }
      state.latest = node;
      root.className = node.slot("root");
      applyStyle(root, node.style);
      state.trigger.id = node.domId;
      state.trigger.className = node.slot("trigger");
      state.trigger.textContent = node.props.label;
      state.trigger.setAttribute("aria-haspopup", "dialog");
      state.trigger.setAttribute("aria-expanded", state.open ? "true" : "false");
      if (state.open && state.layer) {
        state.layer.className = node.slot("content");
        state.layer.setAttribute("aria-label", node.props.label);
        place(state.layer, node.children);
      }
      return root;
    },
    {
      dispose(element) {
        const state = popoverStates.get(element);
        if (!state) return;
        const layer = state.layer;
        state.open = false;
        state.layer = undefined;
        void state.handle?.close();
        state.handle = undefined;
        layer?.remove();
        popoverStates.delete(element);
      },
    },
  ),
  implement(
    Dialog,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
      let state = dialogStates.get(root);
      if (!state) {
        const openCell = hostValue(node.props.open ?? false);
        const entry: DialogState = {
          open: openCell,
          latest: node,
          backdrop: undefined,
          dialog: undefined,
          title: undefined,
          closeButton: undefined,
          handle: undefined,
          closingToken: 0,
          mountOpen() {
            const current = entry.latest;
            const d = current.portal.ownerDocument;
            if (!entry.backdrop) {
              const backdrop = d.createElement("div");
              const dialog = d.createElement("div");
              dialog.setAttribute("role", "dialog");
              dialog.setAttribute("aria-modal", "true");
              dialog.tabIndex = -1;
              const title = d.createElement("h2");
              const closeButton = d.createElement("button");
              closeButton.type = "button";
              closeButton.textContent = "Close";
              closeButton.addEventListener("click", () => entry.dismiss(true));
              backdrop.addEventListener("pointerdown", (event) => {
                if (event.target === backdrop) entry.dismiss(true);
              });
              backdrop.append(dialog);
              entry.backdrop = backdrop;
              entry.dialog = dialog;
              entry.title = title;
              entry.closeButton = closeButton;
            }
            const { backdrop, dialog, title, closeButton } = entry;
            if (!backdrop || !dialog || !title || !closeButton) return;
            entry.closingToken++;
            backdrop.removeAttribute("data-exiting");
            backdrop.className = current.slot("backdrop");
            dialog.className = current.slot("content");
            dialog.setAttribute("aria-label", current.props.label);
            title.className = current.slot("title");
            title.textContent = current.props.label;
            closeButton.className = current.slot("close");
            place(dialog, [title, ...current.children, closeButton]);
            if (backdrop.parentElement !== current.portal) current.portal.append(backdrop);
            if (!entry.handle) {
              entry.handle = openOverlay(backdrop, {
                modal: true,
                initialFocus: dialog,
                dismiss: { escape: true, outsidePress: false },
                onDismiss: () => entry.dismiss(true),
              });
            }
          },
          dismiss(fromUser) {
            if (!entry.open.get() && !entry.handle) return;
            entry.open.set(false);
            const handle = entry.handle;
            const backdrop = entry.backdrop;
            entry.handle = undefined;
            const token = ++entry.closingToken;
            if (backdrop && handle) {
              const view = backdrop.ownerDocument.defaultView;
              const reduced = !view || view.matchMedia("(prefers-reduced-motion: reduce)").matches;
              if (!reduced) backdrop.setAttribute("data-exiting", "");
              void handle.close().then(() => {
                if (entry.closingToken !== token) return;
                backdrop.removeAttribute("data-exiting");
                backdrop.remove();
              });
            } else {
              backdrop?.remove();
            }
            if (fromUser) void entry.latest.emit("onClose");
          },
          cleanup() {
            entry.closingToken++;
            const handle = entry.handle;
            const backdrop = entry.backdrop;
            entry.handle = undefined;
            entry.backdrop = undefined;
            entry.dialog = undefined;
            entry.title = undefined;
            entry.closeButton = undefined;
            void handle?.close();
            backdrop?.remove();
          },
        };
        state = entry;
        dialogStates.set(root, state);
      }
      state.latest = node;
      const [isOpen] = state.open.sync(node.props.open ?? false);
      root.className = node.slot("root");
      applyStyle(root, node.style);
      if (isOpen) state.mountOpen();
      else if (state.handle || state.backdrop?.isConnected) state.dismiss(false);
      return root;
    },
    {
      dispose(element) {
        const state = dialogStates.get(element);
        state?.cleanup();
        dialogStates.delete(element);
      },
    },
  ),
  implement(
    Tooltip,
    (node, element) => {
      const doc = node.portal.ownerDocument;
      const root = (element as HTMLSpanElement | undefined) ?? doc.createElement("span");
      let state = tooltipStates.get(root);
      if (!state) {
        const trigger = doc.createElement("span");
        trigger.tabIndex = 0;
        root.append(trigger);
        const entry: TooltipState = {
          trigger,
          latest: node,
          bubble: undefined,
          open: false,
          show() {
            if (entry.open) return;
            const d = entry.latest.portal.ownerDocument;
            const bubble = d.createElement("div");
            const tipId = `${entry.latest.domId}-tip`;
            bubble.id = tipId;
            bubble.setAttribute("role", "tooltip");
            bubble.className = entry.latest.slot("content");
            bubble.textContent = entry.latest.props.text;
            entry.bubble = bubble;
            entry.open = true;
            entry.trigger.setAttribute("aria-describedby", tipId);
            entry.latest.portal.append(bubble);
            positionBelow(entry.trigger, bubble, 6);
          },
          hide() {
            if (!entry.open) return;
            entry.open = false;
            entry.trigger.removeAttribute("aria-describedby");
            entry.bubble?.remove();
            entry.bubble = undefined;
          },
        };
        trigger.addEventListener("pointerenter", () => entry.show());
        trigger.addEventListener("pointerleave", () => entry.hide());
        trigger.addEventListener("focusin", () => entry.show());
        trigger.addEventListener("focusout", () => entry.hide());
        trigger.addEventListener("keydown", (event) => {
          if (event.key === "Escape") entry.hide();
        });
        state = entry;
        tooltipStates.set(root, state);
      }
      state.latest = node;
      root.className = node.slot("root");
      applyStyle(root, node.style);
      state.trigger.className = node.slot("trigger");
      place(state.trigger, node.children);
      if (state.open && state.bubble) {
        state.bubble.className = node.slot("content");
        state.bubble.textContent = node.props.text;
      }
      return root;
    },
    {
      dispose(element) {
        const state = tooltipStates.get(element);
        state?.hide();
        tooltipStates.delete(element);
      },
    },
  ),
];

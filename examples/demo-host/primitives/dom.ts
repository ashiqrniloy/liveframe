import type { Definition, Json } from "@arnilo/liveframe";
import { type DomNode, implement, openOverlay, place } from "@arnilo/liveframe/dom";
import { catalog } from "../app.ts";

type Layout = { semantics?: string; label?: string };
type Column = { key: string; label: string };

const tags: Record<string, string> = {
  section: "section",
  article: "article",
  aside: "aside",
  header: "header",
  footer: "footer",
  nav: "nav",
  list: "ul",
  listItem: "li",
  terms: "dl",
  term: "dt",
  detail: "dd",
};

function bind<P>(
  kind: string,
  draw: (node: DomNode<Definition, P>, element: Element | undefined) => Element,
  dispose?: (element: Element) => void,
) {
  const definition = catalog.definitions.find((entry) => entry.kind === kind);
  if (!definition) throw new Error(`Missing primitive: ${kind}`);
  return implement<Definition, P>(definition, draw, dispose ? { dispose } : undefined);
}

function styled(element: HTMLElement, node: DomNode<Definition, unknown>): void {
  element.className = node.slot("root");
  element.removeAttribute("style");
  for (const [name, value] of Object.entries(node.style)) element.style.setProperty(name, value);
}

function layout(node: DomNode<Definition, Layout>, element: Element | undefined): Element {
  const tag = (node.props.semantics && tags[node.props.semantics]) || "div";
  const el = element && element.localName === tag ? (element as HTMLElement) : document.createElement(tag);
  styled(el, node);
  if (node.props.label) el.setAttribute("aria-label", node.props.label);
  else el.removeAttribute("aria-label");
  place(el, node.children);
  return el;
}

const cell = (row: Json, key: string) => {
  const value =
    row !== null && typeof row === "object" && !Array.isArray(row)
      ? (row as { readonly [key: string]: Json })[key]
      : undefined;
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : "";
};

const dialogs = new WeakMap<Element, { open: boolean; seen: boolean; close(): void }>();

export const domImplementations = [
  bind<Layout>("box", layout),
  bind<Layout>("stack", layout),
  bind<Layout>("inline", layout),
  bind<{ name: string }>("region", (node, element) => {
    const el = (element as HTMLElement | undefined) ?? document.createElement("div");
    styled(el, node);
    el.setAttribute("data-region", node.props.name);
    const content = node.fill?.({ name: node.props.name });
    place(el, content ? [content] : []);
    return el;
  }),
  bind<{ text: string }>("text", (node, element) => {
    const el = (element as HTMLElement | undefined) ?? document.createElement("span");
    styled(el, node);
    el.textContent = node.props.text;
    return el;
  }),
  bind<{ text: string }>("hint", (node, element) => {
    const el = (element as HTMLElement | undefined) ?? document.createElement("p");
    el.id = node.domId;
    styled(el, node);
    el.textContent = node.props.text;
    return el;
  }),
  bind<{ text: string; level: number }>("heading", (node, element) => {
    const tag = `h${node.props.level}`;
    const el = element && element.localName === tag ? (element as HTMLElement) : document.createElement(tag);
    styled(el, node);
    el.textContent = node.props.text;
    return el;
  }),
  bind<{ label: string; disabled?: boolean; current?: boolean; pressed?: boolean }>("button", (node, element) => {
    const el = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
    if (!element) {
      el.type = "button";
      el.addEventListener("click", () => node.emit("onPress"));
    }
    el.id = node.domId;
    styled(el, node);
    el.disabled = node.props.disabled ?? false;
    if (node.props.current) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
    if (node.props.pressed === undefined) el.removeAttribute("aria-pressed");
    else el.setAttribute("aria-pressed", String(node.props.pressed));
    const label = (el.firstElementChild as HTMLSpanElement | null) ?? el.appendChild(document.createElement("span"));
    label.className = node.slot("label");
    label.textContent = node.props.label;
    return el;
  }),
  bind<{
    label: string;
    value?: string;
    placeholder?: string;
    multiline?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    maxLength?: number;
    describedBy?: string;
  }>("textField", (node, element) => {
    const root = (element as HTMLElement | undefined) ?? document.createElement("div");
    styled(root, node);
    let label = root.firstElementChild as HTMLLabelElement | null;
    if (!label) label = root.appendChild(document.createElement("label"));
    label.className = node.slot("label");
    label.htmlFor = node.domId;
    label.textContent = node.props.label;
    const tag = node.props.multiline ? "textarea" : "input";
    let field = root.children[1] as HTMLInputElement | HTMLTextAreaElement | undefined;
    if (!field || field.localName !== tag) {
      field?.remove();
      field = root.appendChild(document.createElement(tag));
      field.value = node.props.value ?? "";
      let last = field.value;
      field.addEventListener("input", () => {
        const max = node.props.maxLength;
        if (max !== undefined && Array.from(field?.value ?? "").length > max && field) field.value = last;
        last = field?.value ?? "";
      });
      field.addEventListener("blur", () => void node.emit("onChange", field?.value ?? ""));
      field.addEventListener("keydown", (event) => {
        const key = event as KeyboardEvent;
        if (key.key === "Enter" && !key.isComposing && (!node.props.multiline || key.ctrlKey)) {
          void node.emit("onChange", field?.value ?? "");
          void node.emit("onCommit", field?.value ?? "");
        }
      });
    }
    field.id = node.domId;
    field.className = node.slot("input");
    field.placeholder = node.props.placeholder ?? "";
    field.disabled = node.props.disabled ?? false;
    field.readOnly = node.props.readOnly ?? false;
    if (node.props.describedBy) field.setAttribute("aria-describedby", node.props.describedBy);
    else field.removeAttribute("aria-describedby");
    return root;
  }),
  bind<{ label: string; open?: boolean }>(
    "dialog",
    (node, element) => {
      const root = (element as HTMLElement | undefined) ?? document.createElement("div");
      styled(root, node);
      const state = dialogs.get(root) ?? { open: false, seen: false, close() {} };
      dialogs.set(root, state);
      const open = Boolean(node.props.open);
      if (open !== state.seen) {
        state.seen = open;
        if (open && !state.open) {
          state.open = true;
          const backdrop = document.createElement("div");
          backdrop.className = node.slot("backdrop");
          const dialog = document.createElement("div");
          dialog.className = node.slot("content");
          dialog.setAttribute("role", "dialog");
          dialog.setAttribute("aria-label", node.props.label);
          dialog.tabIndex = -1;
          const title = document.createElement("h2");
          title.className = node.slot("title");
          title.textContent = node.props.label;
          const body = document.createElement("div");
          place(body, node.children);
          const closeButton = document.createElement("button");
          closeButton.type = "button";
          closeButton.className = node.slot("close");
          closeButton.textContent = "Close";
          dialog.append(title, body, closeButton);
          backdrop.append(dialog);
          node.portal.append(backdrop);
          const handle = openOverlay(backdrop, {
            modal: true,
            initialFocus: dialog,
            onDismiss: () => {
              state.close();
              void node.emit("onClose");
            },
          });
          closeButton.addEventListener("click", () => {
            state.close();
            void node.emit("onClose");
          });
          state.close = () => {
            state.open = false;
            state.close = () => {};
            void handle.close().then(() => backdrop.remove());
          };
        } else if (!open && state.open) {
          state.close();
        }
      }
      return root;
    },
    (element) => dialogs.get(element)?.close(),
  ),
  bind<{ label: string; columns: Column[] }>("pagedTable", (node, element) => {
    const root = (element as HTMLElement | undefined) ?? document.createElement("div");
    styled(root, node);
    if (!element) {
      const table = document.createElement("table");
      table.setAttribute("aria-label", node.props.label);
      const head = table.createTHead().insertRow();
      for (const column of node.props.columns) {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = column.label;
        head.append(th);
      }
      const body = table.createTBody();
      root.append(table);
      void node
        .resource("rows")
        .read({ limit: 50 })
        .then((page) => {
          for (const row of page.rows) {
            const tr = body.insertRow();
            for (const column of node.props.columns) tr.insertCell().textContent = cell(row, column.key);
          }
        });
    }
    return root;
  }),
];

// Browser half of `dom-isolation-browser.test.ts`: `/dom` surfaces mounted into `#app`, with or without shadow
// isolation (spec §6.4). Every kind draws as the motion fixture's generic primitive: an element with the node's
// `domId`, its root slot class and style, its text, then its children. Text rows are tabbable.
import { createDomRenderer, type DomSurface, implement, place } from "../../dom/index.ts";
import { compileValidator, type UiTree } from "../../index.ts";
import manifest from "./proof/agent-home.manifest.json" with { type: "json" };
import tree from "./proof/agent-home.tree.json" with { type: "json" };
import capabilities from "./proof/capabilities.json" with { type: "json" };
import { catalog } from "./react-surface.tsx";

const errors: string[] = [];
window.addEventListener("error", (event) => errors.push(String(event.message)));

const { mount } = createDomRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    implement(definition, (node, element) => {
      const root = (element as HTMLElement | undefined) ?? document.createElement("div");
      root.id = node.domId;
      root.className = node.slot("root");
      if (node.kind === "text") root.tabIndex = 0;
      root.removeAttribute("style");
      for (const [name, value] of Object.entries(node.style)) root.style.setProperty(name, value);
      const text = typeof node.props.text === "string" ? node.props.text : "";
      const first = root.firstChild;
      if (first?.nodeType === 3) (first as Text).data = text;
      place(root, [first?.nodeType === 3 ? first : document.createTextNode(text), ...node.children]);
      return root;
    }),
  ),
});
const validator = compileValidator({ catalog, capabilities, manifest });

/** A stack of text rows, one per id, in order. */
function rows(ids: readonly string[], revision: number, focus?: string): UiTree {
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "isolation",
    revision,
    ...(focus ? { focus } : {}),
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: ids.map((id) => ({ id: `root/${id}`, kind: "text", props: { text: `Row ${id}` } })),
    },
  };
}

const app = document.getElementById("app");
if (!app) throw new Error("Missing #app");
let surface: DomSurface | undefined;
let revision = 1;
/** The root the surface draws in: the shadow root in shadow mode, else the document. */
const root = (): Document | ShadowRoot => app.shadowRoot ?? document;

type Mount = {
  readonly isolation?: "none" | "shadow";
  readonly sheets?: readonly string[];
  readonly designSystem?: string;
  /** Rows to draw; the agent-home tree when omitted. */
  readonly ids?: readonly string[];
};

declare global {
  interface Window {
    isolationTest: {
      mount(options: Mount): void;
      arrive(ids: readonly string[], focus?: string): void;
      /** Focuses the row's element; true when the surface's root reports it focused. */
      focus(id: string): boolean;
      /** The focused row's id, read through the surface's root, or `null`. */
      focused(): string | null;
      row(id: string): HTMLElement | null;
      /** Computed values of `properties` for every element the surface drew, in tree order. */
      styles(properties: readonly string[]): string[][];
      sheets(): { readonly document: number; readonly adopted: number; readonly shadow: number };
      errors(): string[];
    };
  }
}

window.isolationTest = {
  mount(options) {
    surface?.dispose();
    revision = 1;
    surface = mount(app, {
      validator,
      theme: { id: "certified", version: "1.0.0" },
      designSystem: { id: options.designSystem ?? "certified", version: "1.0.0" },
      onIntent: () => {},
      fallback: () => Object.assign(document.createElement("p"), { textContent: "Unavailable" }),
      ...(options.isolation ? { isolation: options.isolation } : {}),
      ...(options.sheets ? { sheets: options.sheets } : {}),
    });
    const result = surface.update(options.ids ? rows(options.ids, revision) : tree);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
  },
  arrive(ids, focus) {
    revision++;
    const result = surface?.update(rows(ids, revision, focus));
    if (result && !result.ok) throw new Error(JSON.stringify(result.errors));
  },
  focus(id) {
    const row = window.isolationTest.row(id);
    row?.focus();
    return !!row && root().activeElement === row;
  },
  focused() {
    const active = root().activeElement;
    const text = (active?.firstChild as Text | null | undefined)?.data;
    return text?.startsWith("Row ") ? text.slice(4) : null;
  },
  row(id) {
    // A row's own text is its first child; a stack's is empty.
    return (
      [...root().querySelectorAll<HTMLElement>(".lf_surface [id]")].find(
        (element) => (element.firstChild as Text | null)?.data === `Row ${id}`,
      ) ?? null
    );
  },
  styles(properties) {
    const drawn = [...root().querySelectorAll(".lf_surface, .lf_surface *")];
    return drawn.map((element) => {
      const style = getComputedStyle(element);
      return properties.map((property) => style.getPropertyValue(property));
    });
  },
  sheets() {
    return {
      document: document.styleSheets.length,
      adopted: document.adoptedStyleSheets.length,
      shadow: app.shadowRoot?.adoptedStyleSheets.length ?? 0,
    };
  },
  errors: () => errors,
};

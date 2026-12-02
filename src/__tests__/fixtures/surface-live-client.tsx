// Browser half of `surface-live-browser.test.ts`: the proof catalog under the certified theme and design system,
// drawn by either adapter. Every kind draws a `div` with its root slot, style and `data-node`; a dialog draws its
// children into the surface's portal and, when `open`, opens a modal overlay over them. `box` also takes `container`
// here, so a nested query container can be drawn inside an overlay.
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { baseCss, designSystemCss, themeCss } from "../../css/index.ts";
import {
  createDomRenderer,
  type DomNode,
  type DomSurface,
  implement as implementDom,
  openOverlay,
  place,
} from "../../dom/index.ts";
import {
  type Catalog,
  compileValidator,
  type DesignSystem,
  type Result,
  type Theme,
  type UiTree,
} from "../../index.ts";
import { createRenderer, type ImplementationProps, implement as implementReact } from "../../react/index.ts";
import type { SurfaceEvent } from "../../surface/index.ts";
import manifest from "./proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./proof/capabilities.json" with { type: "json" };
import rawCatalog from "./proof/catalog.json" with { type: "json" };
import system from "./proof/certified.design-system.json" with { type: "json" };
import theme from "./proof/certified.theme.json" with { type: "json" };

const proof = rawCatalog as Catalog;
const catalog: Catalog = {
  ...proof,
  definitions: proof.definitions.map((definition) =>
    definition.kind === "box" ? { ...definition, styleProps: [...definition.styleProps, "container"] } : definition,
  ),
};
const validator = compileValidator({ catalog, capabilities, manifest });
const identity = { id: "certified", version: "1.0.0" };
const css = (result: Result<string>) => {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
};
document.head.append(
  Object.assign(document.createElement("style"), {
    textContent: [
      css(baseCss(catalog)),
      css(themeCss(theme as unknown as Theme, catalog)),
      css(designSystemCss(system as unknown as DesignSystem, { catalog, registry: {} })),
    ].join("\n"),
  }),
);

const announcers = new Map<string, (message: string, options?: { priority?: "polite" | "assertive" }) => void>();
const events: SurfaceEvent[] = [];

function decorate(element: HTMLElement, node: Pick<DomNode, "id" | "slot" | "style">) {
  element.className = node.slot("root");
  element.setAttribute("data-node", node.id);
  for (const [name, value] of Object.entries(node.style)) element.style.setProperty(name, value);
}

const dom = createDomRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    implementDom(definition, (node, element) => {
      announcers.set(node.id, node.announce);
      const root = (element as HTMLElement | undefined) ?? document.createElement("div");
      decorate(root, node);
      if (node.kind !== "dialog") {
        place(root, [...node.children]);
        return root;
      }
      let content = node.portal.querySelector<HTMLElement>(`[data-content="${node.id}"]`);
      if (!content) {
        content = document.createElement("div");
        content.setAttribute("data-content", node.id);
        node.portal.append(content);
        if (node.props.open) openOverlay(content);
      }
      place(content, [...node.children]);
      return root;
    }),
  ),
});

/** The node id inside a `domId`: the adapters' prefixes hold no colon. */
const idOf = (domId: string) => domId.slice(domId.indexOf(":") + 1);

function Primitive(input: ImplementationProps) {
  announcers.set(idOf(input.domId), input.announce);
  return (
    <div className={input.slot("root")} style={input.style} data-node={idOf(input.domId)}>
      {input.children}
    </div>
  );
}
function Dialog(input: ImplementationProps & { readonly portal?: HTMLElement | undefined }) {
  const content = useRef<HTMLDivElement>(null);
  // The layer mounts with the portal, so a new portal is a reason to open it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: The portal is a key, not read.
  useLayoutEffect(() => {
    if (input.props.open && content.current) openOverlay(content.current);
  }, [input.props.open, input.portal]);
  const layer: ReactNode = (
    <div ref={content} data-content={idOf(input.domId)}>
      {input.children}
    </div>
  );
  return input.portal ? createPortal(layer, input.portal) : null;
}
const { Surface } = createRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    definition.kind === "dialog"
      ? implementReact(definition, Dialog, { portal: true })
      : implementReact(definition, Primitive),
  ),
});

let surface: DomSurface | undefined;
let reactRoot: Root | undefined;
window.live = {
  events,
  mount(adapter, tree) {
    const app = document.getElementById("app");
    if (!app) throw new Error("Missing #app");
    const common = {
      validator,
      theme: identity,
      designSystem: identity,
      onIntent: () => {},
      onEvent: (event: SurfaceEvent) => void events.push(event),
    };
    if (adapter === "dom") {
      surface = dom.mount(app, { ...common, fallback: () => document.createElement("p") });
      surface.update(tree);
    } else {
      reactRoot = createRoot(app);
      flushSync(() => reactRoot?.render(<Surface {...common} fallback={<p>Unavailable</p>} tree={tree} />));
    }
  },
  announce(nodeId, message, priority) {
    announcers.get(nodeId)?.(message, priority ? { priority } : undefined);
  },
  unmount() {
    surface?.dispose();
    flushSync(() => reactRoot?.unmount());
    surface = undefined;
    reactRoot = undefined;
  },
};

declare global {
  interface Window {
    live: {
      events: SurfaceEvent[];
      mount(adapter: "dom" | "react", tree: UiTree): void;
      announce(nodeId: string, message: string, priority?: "polite" | "assertive"): void;
      unmount(): void;
    };
  }
}

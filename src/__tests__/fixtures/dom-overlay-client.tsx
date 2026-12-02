// Browser half of `dom-overlay-browser.test.ts`: `openOverlay` on a hand-built surface, and through both adapters for
// the unmount leak case. Every kind draws a box with its text and children; a `text` whose text is "overlay" also
// opens a modal overlay in the portal and never closes it.
import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import {
  createDomRenderer,
  type DomSurface,
  disposeOverlays,
  implement as implementDom,
  openOverlay,
  place,
} from "../../dom/index.ts";
import type { UiTree } from "../../index.ts";
import { createRenderer, type ImplementationProps, implement as implementReact } from "../../react/index.ts";
import { catalog, surfaceProps, validator } from "./react-surface.tsx";

const tree: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "overlay",
  revision: 1,
  root: { id: "root", kind: "text", props: { text: "overlay" } },
};

function layer(): HTMLElement {
  return Object.assign(document.createElement("div"), { textContent: "Leaked overlay" });
}

const dom = createDomRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    implementDom(definition, (node, element) => {
      const root = (element as HTMLElement | undefined) ?? document.createElement("div");
      if (!element && node.props.text === "overlay") {
        const content = layer();
        node.portal.append(content);
        openOverlay(content);
      }
      place(root, [...node.children]);
      return root;
    }),
  ),
});

function Leaky({ portal }: ImplementationProps & { readonly portal?: HTMLElement | undefined }) {
  const content = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!portal || content.current) return;
    content.current = layer();
    portal.append(content.current);
    openOverlay(content.current);
  }, [portal]);
  return <div />;
}
const { Surface } = createRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) => implementReact(definition, Leaky, { portal: true })),
});

let surface: DomSurface | undefined;
let reactRoot: Root | undefined;
window.overlayTest = {
  openOverlay,
  disposeOverlays,
  mount(adapter) {
    const app = document.getElementById("app");
    if (!app) throw new Error("Missing #app");
    if (adapter === "dom") {
      surface = dom.mount(app, {
        validator,
        theme: surfaceProps.theme,
        designSystem: surfaceProps.designSystem,
        onIntent: () => {},
        fallback: () => document.createElement("p"),
      });
      surface.update(tree);
    } else {
      reactRoot = createRoot(app);
      flushSync(() => reactRoot?.render(<Surface {...surfaceProps} tree={tree} />));
    }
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
    overlayTest: {
      openOverlay: typeof openOverlay;
      disposeOverlays: typeof disposeOverlays;
      mount(adapter: "dom" | "react"): void;
      unmount(): void;
    };
  }
}

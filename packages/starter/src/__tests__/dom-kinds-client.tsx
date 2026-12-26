import { type Catalog, compileValidator, type Intent, type UiTree, validateCatalog } from "@arnilo/liveframe";
import { createDomRenderer, type DomSurface } from "@arnilo/liveframe/dom";
import { createRenderer } from "@arnilo/liveframe/react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { catalog } from "../catalog.ts";
import { designSystem } from "../design-system.ts";
import { domContent } from "../dom/content.ts";
import { domControls } from "../dom/controls.ts";
import { domLayout } from "../dom/layout.ts";
import { implementations } from "../implementations.tsx";
import { themes } from "../themes.ts";
import { capabilities, manifest } from "./host.ts";

const task8Kinds = new Set([
  "box",
  "stack",
  "inline",
  "grid",
  "scroll",
  "separator",
  "text",
  "hint",
  "heading",
  "icon",
  "image",
  "link",
  "button",
  "textField",
  "checkbox",
  "switch",
  "radioGroup",
  "radio",
  "slider",
  "progress",
  "dateField",
  "richText",
  "chart",
  "table",
  "tableRow",
  "tableCell",
  "meter",
  "upload",
]);

function filterCatalog({ structure: _wholeCatalogs, ...source }: Catalog): Catalog {
  // The table names every kind, so it goes when kinds go; the page's `styles()` keep the structure.
  const checked = validateCatalog({
    ...source,
    definitions: source.definitions.filter((def) => task8Kinds.has(def.kind)),
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
  return checked.value;
}

const testManifest = {
  ...manifest,
  state: {
    ...manifest.state,
    properties: {
      ...manifest.state.properties,
      range: {
        type: "object",
        properties: { start: { type: "integer", minimum: 0 }, end: { type: "integer", minimum: 0 } },
        required: ["start", "end"],
        additionalProperties: false,
      },
    },
  },
};

const filtered = filterCatalog(catalog);
const validator = compileValidator({ catalog: filtered, capabilities, manifest: testManifest });
const fullValidator = compileValidator({ catalog, capabilities, manifest: testManifest });

const domImplementations = [...domLayout, ...domContent, ...domControls];
const domRenderer = createDomRenderer({ catalog: filtered, implementations: domImplementations });
const { Surface } = createRenderer({ catalog, implementations });

const reactHost = document.createElement("div");
reactHost.id = "react-host";
const domHost = document.createElement("div");
domHost.id = "dom-host";
document.body.append(reactHost, domHost);

let reactRoot: Root | undefined;
let domSurface: DomSurface | undefined;
const recorded = { react: [] as Intent[], dom: [] as Intent[] };
let reactUploadCount = 0;
let domUploadCount = 0;

function mountBoth(treeJson: string, themeIndex = 0): void {
  const parsed = JSON.parse(treeJson) as UiTree;
  const theme = themes[themeIndex] ?? themes[0];
  if (!theme) throw new Error("Missing theme");

  recorded.react = [];
  recorded.dom = [];
  reactUploadCount = 0;
  domUploadCount = 0;

  // Remount fresh for each case so local control state never leaks across cases.
  if (reactRoot) {
    flushSync(() => reactRoot?.unmount());
    reactRoot = undefined;
  }
  domSurface?.dispose();
  domSurface = undefined;
  domHost.replaceChildren();

  reactRoot = createRoot(reactHost);
  flushSync(() => {
    reactRoot?.render(
      createElement(Surface, {
        tree: parsed,
        validator: fullValidator,
        theme,
        designSystem,
        fallback: createElement("p", null, "Unavailable"),
        onIntent(intent) {
          recorded.react.push(intent);
        },
        uploads: async (_file, { resource }) => ({ $handle: `uploaded-${++reactUploadCount}`, of: resource }),
      }),
    );
  });

  domSurface = domRenderer.mount(domHost, {
    validator,
    theme,
    designSystem,
    fallback: () => {
      const p = document.createElement("p");
      p.textContent = "Unavailable";
      return p;
    },
    onIntent(intent) {
      recorded.dom.push(intent);
    },
    uploads: async (_file, { resource }) => ({ $handle: `uploaded-${++domUploadCount}`, of: resource }),
  });
  domSurface.update(parsed);
}

function updateDom(treeJson: string): void {
  domSurface?.update(JSON.parse(treeJson) as UiTree);
}

declare global {
  interface Window {
    domKinds: {
      mountBoth(treeJson: string, themeIndex?: number): void;
      updateDom(treeJson: string): void;
      intents(): { react: Intent[]; dom: Intent[] };
    };
  }
}

window.domKinds = {
  mountBoth,
  updateDom,
  intents: () => ({ react: [...recorded.react], dom: [...recorded.dom] }),
};

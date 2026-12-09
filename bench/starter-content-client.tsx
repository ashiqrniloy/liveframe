// Browser half of `starter-content.bench.ts`: mounts the starter's largest fixture through `/react` and `/dom`
// (Task 8 kinds) so DOM mount cost is recorded beside React in a real engine.
import { type Catalog, compileValidator, type UiTree, validateCatalog } from "@arnilo/liveframe";
import { createDomRenderer } from "@arnilo/liveframe/dom";
import { createRenderer } from "@arnilo/liveframe/react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { catalog } from "../packages/starter/src/catalog.ts";
import { designSystem } from "../packages/starter/src/design-system.ts";
import { domContent } from "../packages/starter/src/dom/content.ts";
import { domControls } from "../packages/starter/src/dom/controls.ts";
import { domLayout } from "../packages/starter/src/dom/layout.ts";
import { implementations } from "../packages/starter/src/implementations.tsx";
import { themes } from "../packages/starter/src/themes.ts";
import { capabilities, manifest } from "../packages/starter/src/__tests__/host.ts";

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

function filterCatalog(source: Catalog): Catalog {
  const checked = validateCatalog({
    ...source,
    definitions: source.definitions.filter((def) => task8Kinds.has(def.kind)),
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
  return checked.value;
}

const filtered = filterCatalog(catalog);
const domValidator = compileValidator({ catalog: filtered, capabilities, manifest });
const reactValidator = compileValidator({ catalog, capabilities, manifest });
const { Surface } = createRenderer({ catalog, implementations });
const { mount } = createDomRenderer({
  catalog: filtered,
  implementations: [...domLayout, ...domContent, ...domControls],
});
const [theme] = themes;
if (!theme) throw new Error("Missing theme");

function measure(adapter: "react" | "dom", serialized: string, runs: number): number[] {
  const tree = JSON.parse(serialized) as UiTree;
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const host = document.createElement("div");
    document.body.append(host);
    if (adapter === "react") {
      const root = createRoot(host);
      const started = performance.now();
      flushSync(() =>
        root.render(
          createElement(Surface, {
            tree,
            validator: reactValidator,
            theme,
            designSystem,
            fallback: createElement("p", null, "Unavailable"),
            onIntent() {},
          }),
        ),
      );
      samples.push(performance.now() - started);
      flushSync(() => root.unmount());
    } else {
      const started = performance.now();
      const surface = mount(host, {
        validator: domValidator,
        theme,
        designSystem,
        fallback: () => Object.assign(document.createElement("p"), { textContent: "Unavailable" }),
        onIntent() {},
      });
      surface.update(tree);
      samples.push(performance.now() - started);
      surface.dispose();
    }
    host.remove();
  }
  return samples;
}

declare global {
  interface Window {
    starterContentBench: { measure: typeof measure };
  }
}

window.starterContentBench = { measure };

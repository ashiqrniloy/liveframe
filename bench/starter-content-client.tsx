// Browser half of `starter-content.bench.ts`: mounts the starter's largest fixtures through `/react` and `/dom`
// (full starter registry) so DOM mount cost is recorded beside React in a real engine.
import { compileValidator, type UiTree } from "@arnilo/liveframe";
import { createDomRenderer } from "@arnilo/liveframe/dom";
import { createRenderer } from "@arnilo/liveframe/react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { catalog, designSystem, domImplementations, themes } from "../packages/starter/src/dom/index.ts";
import { implementations } from "../packages/starter/src/implementations.tsx";
import { capabilities, manifest } from "../packages/starter/src/__tests__/host.ts";

const validator = compileValidator({ catalog, capabilities, manifest });
const { Surface } = createRenderer({ catalog, implementations });
const { mount } = createDomRenderer({ catalog, implementations: domImplementations });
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
            validator,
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
        validator,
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

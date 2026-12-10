// Browser half of `dom.bench.ts`: the same trees through `/react` and `/dom`, whose implementations draw the same
// elements (the parity fixture's generic structure), timed around each synchronous mount and update.
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { domImplementations, PROPS_ATTRIBUTE } from "../src/__tests__/fixtures/dom-renderer.ts";
import { catalog } from "../src/__tests__/fixtures/react-surface.tsx";
import * as slotted from "../src/__tests__/fixtures/slot-layout.tsx";
import capabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { createDomRenderer, openOverlay, reorderable } from "../src/dom/index.ts";
import { compileValidator, type UiTree } from "../src/index.ts";
import { createRenderer, implement } from "../src/react/index.ts";

const identity = { id: "certified", version: "1.0.0" };
const { Surface } = createRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    implement(definition, (input) => (
      <div className={input.slot("root")} style={input.style} {...{ [PROPS_ATTRIBUTE]: JSON.stringify(input.props) }}>
        {definition.slots
          .filter((slot) => slot !== "root")
          .map((slot) => (
            <span key={slot} className={input.slot(slot)} />
          ))}
        {input.children}
      </div>
    )),
  ),
});
const { mount } = createDomRenderer({ catalog, implementations: domImplementations(catalog) });

type Timings = { readonly mountMs: number[]; readonly patchMs: number[] };

/**
 * Mounts `trees[0]` on a fresh surface `runs` times, then applies the rest one revision at a time. A run's patch
 * sample is the mean over its revisions, timed as one span: one patch is below the coarse timers of WebKit and
 * Firefox (1 ms).
 */
function measure(
  adapter: "react" | "dom" | "shadow",
  manifest: unknown,
  trees: readonly UiTree[],
  runs: number,
): Timings {
  // Shadow mode adopts the page's own sheet text, constructed once by the renderer and shared by every run.
  const sheets = [document.querySelector("style")?.textContent ?? ""];
  const validator = compileValidator({ catalog, capabilities, manifest });
  const mountMs: number[] = [];
  const patchMs: number[] = [];
  const [first, ...rest] = trees as [UiTree, ...UiTree[]];
  for (let run = 0; run < runs; run++) {
    const host = document.createElement("div");
    document.body.append(host);
    if (adapter === "react") {
      const root = createRoot(host);
      const draw = (tree: UiTree) =>
        flushSync(() =>
          root.render(
            <Surface
              tree={tree}
              validator={validator}
              theme={identity}
              designSystem={identity}
              diagnostics={[]}
              fallback={<p>Unavailable</p>}
              onIntent={() => {}}
            />,
          ),
        );
      let started = performance.now();
      draw(first);
      mountMs.push(performance.now() - started);
      started = performance.now();
      for (const tree of rest) draw(tree);
      patchMs.push((performance.now() - started) / rest.length);
      root.unmount();
    } else {
      let started = performance.now();
      const surface = mount(host, {
        validator,
        theme: identity,
        designSystem: identity,
        onIntent: () => {},
        fallback: () => Object.assign(document.createElement("p"), { textContent: "Unavailable" }),
        ...(adapter === "shadow" ? { isolation: "shadow" as const, sheets } : {}),
      });
      surface.update(first);
      mountMs.push(performance.now() - started);
      started = performance.now();
      for (const tree of rest) surface.update(tree);
      patchMs.push((performance.now() - started) / rest.length);
      surface.dispose();
    }
    host.remove();
  }
  return { mountMs, patchMs };
}

/**
 * Opens and closes a modal overlay `runs` times in the portal of a `/dom` surface drawing `tree`, on a page with
 * `padding` extra elements outside the surface. `closeMs` is the synchronous release; the exit wait is a frame.
 */
async function overlay(manifest: unknown, tree: UiTree, runs: number, padding: number): Promise<Timings> {
  const validator = compileValidator({ catalog, capabilities, manifest });
  const pad = document.createElement("div");
  pad.append(...Array.from({ length: padding }, () => document.createElement("span")));
  const host = document.createElement("div");
  document.body.append(pad, host);
  const surface = mount(host, {
    validator,
    theme: identity,
    designSystem: identity,
    onIntent: () => {},
    fallback: () => document.createElement("p"),
  });
  surface.update(tree);
  const portal = host.querySelector<HTMLElement>("[data-lf-portal]");
  if (!portal) throw new Error("Missing portal");
  const openMs: number[] = [];
  const closeMs: number[] = [];
  for (let run = 0; run < runs; run++) {
    const content = document.createElement("div");
    content.innerHTML = "<button>One</button><button>Two</button>";
    portal.append(content);
    let started = performance.now();
    const handle = openOverlay(content);
    openMs.push(performance.now() - started);
    started = performance.now();
    const closed = handle.close();
    closeMs.push(performance.now() - started);
    await closed;
    content.remove();
  }
  surface.dispose();
  host.remove();
  pad.remove();
  return { mountMs: openMs, patchMs: closeMs };
}

/**
 * The reorder helper's cost per keyboard move over `count` items (plan 052 Task 5): one lift, then each arrow key moves
 * the lifted item one slot, which re-reads no layout and sets one transform per item. Escape ends each run.
 */
function reorder(count: number, moves: number, runs: number): number[] {
  const list = document.createElement("div");
  const items = Array.from({ length: count }, (_, i) => {
    const item = Object.assign(document.createElement("div"), { tabIndex: 0, textContent: `Item ${i}` });
    item.style.height = "24px";
    return { key: String(i), element: item };
  });
  list.append(...items.map((item) => item.element));
  document.body.append(list);
  const node = { domId: "bench:root/list", emit: () => undefined, announce: () => {} };
  const stop = reorderable(list, { node, event: "onReorder", items: () => items, describe: () => undefined });
  const press = (key: string) =>
    items[0]?.element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  const perMove: number[] = [];
  for (let run = 0; run < runs; run++) {
    press(" ");
    const started = performance.now();
    for (let move = 0; move < moves; move++) press("ArrowDown");
    perMove.push((performance.now() - started) / moves);
    press("Escape");
  }
  stop();
  list.remove();
  return perMove;
}

type SlotTimings = { readonly layoutMs: number[]; readonly siblingMs: number[] };

/**
 * Plan 053 Task 4: mounting a layout whose three slots each hold a surface, against the same three surfaces mounted as
 * siblings. The difference is the layout's own tree; a page without slot nodes does no new work.
 */
function slots(adapter: "react" | "dom", runs: number): SlotTimings {
  const trees = Object.fromEntries(slotted.SLOTS.map((name) => [name, slotted.slottedTree(name)]));
  const fallback = () => Object.assign(document.createElement("p"), { textContent: "Unavailable" });
  const layoutMs: number[] = [];
  const siblingMs: number[] = [];
  const time = (into: number[], draw: (host: HTMLElement) => () => void) => {
    const host = document.createElement("div");
    document.body.append(host);
    const started = performance.now();
    const dispose = draw(host);
    into.push(performance.now() - started);
    dispose();
    host.remove();
  };
  const reactSurface = (name: slotted.SlotName) => (
    <slotted.Surface
      key={name}
      tree={trees[name]}
      validator={slotted.slotValidators[name]}
      theme={identity}
      designSystem={identity}
      fallback={null}
      onIntent={() => {}}
    />
  );
  const domSurface = (name: slotted.SlotName, host: Element) => {
    const surface = domSlots.mount(host, {
      validator: slotted.slotValidators[name],
      theme: identity,
      designSystem: identity,
      onIntent: () => {},
      fallback,
    });
    surface.update(trees[name]);
    return surface;
  };
  for (let run = 0; run < runs; run++) {
    if (adapter === "react") {
      const draw = (page: ReactNode) => (host: HTMLElement) => {
        const root = createRoot(host);
        flushSync(() => root.render(page));
        return () => root.unmount();
      };
      time(layoutMs, draw(<slotted.Page layout={slotted.layoutTree()} slots={trees} record={() => {}} />));
      time(siblingMs, draw(<>{slotted.SLOTS.map(reactSurface)}</>));
    } else {
      time(layoutMs, (host) => {
        const nested: { dispose(): void }[] = [];
        const layout = domSlots.mount(host, {
          validator: slotted.layoutValidator,
          theme: identity,
          designSystem: identity,
          onIntent: () => {},
          fallback,
          fill: ({ name }) => {
            const holder = document.createElement("div");
            nested.push(domSurface(name as slotted.SlotName, holder));
            return holder;
          },
        });
        layout.update(slotted.layoutTree());
        return () => {
          for (const surface of nested) surface.dispose();
          layout.dispose();
        };
      });
      time(siblingMs, (host) => {
        const surfaces = slotted.SLOTS.map((name) => domSurface(name, host));
        return () => {
          for (const surface of surfaces) surface.dispose();
        };
      });
    }
  }
  return { layoutMs, siblingMs };
}
const domSlots = createDomRenderer({ catalog: slotted.catalog, implementations: slotted.domImplementations });

declare global {
  interface Window {
    domBench: {
      slots(adapter: "react" | "dom", runs: number): SlotTimings;
      production: boolean;
      measure(adapter: "react" | "dom" | "shadow", manifestJson: string, treesJson: string, runs: number): Timings;
      overlay(manifestJson: string, treeJson: string, runs: number, padding: number): Promise<Timings>;
      reorder(count: number, moves: number, runs: number): number[];
    };
  }
}

window.domBench = {
  production: process.env.NODE_ENV === "production",
  measure: (adapter, manifestJson, treesJson, runs) =>
    measure(adapter, JSON.parse(manifestJson), JSON.parse(treesJson), runs),
  overlay: (manifestJson, treeJson, runs, padding) =>
    overlay(JSON.parse(manifestJson), JSON.parse(treeJson), runs, padding),
  reorder,
  slots,
};

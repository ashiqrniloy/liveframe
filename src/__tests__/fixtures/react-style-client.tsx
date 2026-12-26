// Browser half of the style-prop tests in `react-browser.test.tsx`: draws stacks through `createRenderer`, one per
// style, and reads the sides and grid lines the engine computed.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { type Catalog, compileValidator, styleProps, type UiTree } from "../../index.ts";
import { createRenderer, type ImplementationProps, implement } from "../../react/index.ts";
import capabilities from "./proof/capabilities.json" with { type: "json" };
import proof from "./proof/catalog.json" with { type: "json" };

export type Style = Readonly<Record<string, unknown>>;
export type Computed = Readonly<Record<string, string>>;

const stack = {
  ...(proof as unknown as Catalog).definitions.find(({ kind }) => kind === "stack"),
  styleProps: [...styleProps],
} as Catalog["definitions"][number];
const catalog: Catalog = { ...(proof as unknown as Catalog), structure: {}, definitions: [stack] };
const empty = { type: "object", properties: {}, required: [], additionalProperties: false };
const validator = compileValidator({
  catalog,
  capabilities,
  manifest: {
    ...{ format: "liveframe-manifest/1", id: "styled", version: "1.0.0", catalogId: catalog.catalogId },
    ...{ params: empty, state: empty, initialState: {}, context: empty, sources: {}, actions: [] },
  },
});
const { Surface } = createRenderer({
  catalog,
  implementations: [
    implement(stack, (input: ImplementationProps) => (
      <div className={input.slot("root")} style={input.style} data-stack="">
        {input.children}
      </div>
    )),
  ],
});
const identity = { id: "certified", version: "1.0.0" };
const sides = ["padding", "margin"].flatMap((name) => ["top", "right", "bottom", "left"].map((s) => `${name}-${s}`));
const lines = ["row", "column"].flatMap((axis) => [`grid-${axis}-start`, `grid-${axis}-end`]);

/** Draws each step as a revision of one surface, a stack per style, and reads the last one. */
function draw(steps: readonly (readonly Style[])[], css = ""): Computed[] {
  const host = document.createElement("main");
  host.style.cssText = css;
  document.body.append(host);
  const root = createRoot(host);
  for (const [revision, styles] of steps.entries()) {
    const tree = {
      ...{ format: "liveframe/1", catalogId: catalog.catalogId, surfaceId: "styled", revision },
      root: {
        ...{ id: "root", kind: "stack", props: {} },
        children: styles.map((style, i) => ({ id: `root/${i}`, kind: "stack", props: {}, style })),
      },
    } as UiTree;
    const scope = { theme: identity, designSystem: identity };
    flushSync(() =>
      root.render(<Surface {...scope} tree={tree} validator={validator} onIntent={() => {}} fallback="Unavailable" />),
    );
  }
  const read = [...host.querySelectorAll("[data-stack] > [data-stack]")].map((element) => {
    const style = getComputedStyle(element);
    return Object.fromEntries([...sides, ...lines].map((name) => [name, style.getPropertyValue(name)]));
  });
  root.unmount();
  host.remove();
  return read;
}

declare global {
  interface Window {
    drawStyles: typeof draw;
  }
}
window.drawStyles = draw;

// Browser half of `css-csp-browser.test.ts`: under a strict style policy (no `style-src-attr`), which of today's
// style writes apply. The server-rendered surface is already in `#ssr`; this script hydrates it, renders the same
// tree with `/react` and `/dom`, and probes the raw writes each route could use.
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createDomRenderer } from "../../dom/index.ts";
import type { UiTree } from "../../index.ts";
import { domImplementations } from "./dom-renderer.ts";
import { catalog, identity, renderer, surfaceProps } from "./react-surface.tsx";

const { Surface } = renderer();
const tree: UiTree = JSON.parse(document.getElementById("tree")?.textContent ?? "null");
const settle = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
const stack = (root: Element) => root.querySelector<HTMLElement>("[class*=lf_stack_]") as HTMLElement;
// The tree sets `gap` scalar and `padding` responsive; an unapplied write leaves the initial value.
const applied = (element: HTMLElement) => {
  const style = getComputedStyle(element);
  return { gap: style.rowGap !== "normal", padding: style.paddingTop !== "0px" };
};
const probe = (setup: (element: HTMLElement) => void, className = "") => {
  const element = document.createElement("div");
  element.className = className;
  document.getElementById("raw")?.append(element);
  setup(element);
  return getComputedStyle(element).display === "inline";
};

async function run() {
  const ssr = document.getElementById("ssr") as HTMLElement;
  const serverAttributes = applied(stack(ssr));
  const hydration = hydrateRoot(ssr, <Surface {...surfaceProps} tree={tree} />);
  await settle();
  const hydrated = applied(stack(ssr));
  const patched = { ...tree, revision: 2, root: { ...tree.root, style: { ...tree.root.style, gap: "space.3" } } };
  flushSync(() => hydration.render(<Surface {...surfaceProps} tree={patched} />));
  const hydratedThenPatched = applied(stack(ssr));

  const react = document.getElementById("react") as HTMLElement;
  flushSync(() => createRoot(react).render(<Surface {...surfaceProps} tree={tree} />));
  await settle();
  const reactClient = applied(stack(react));

  const dom = document.getElementById("dom") as HTMLElement;
  createDomRenderer({ catalog, implementations: domImplementations(catalog) })
    .mount(dom, {
      ...surfaceProps,
      theme: identity,
      designSystem: identity,
      fallback: () => document.createElement("p"),
    })
    .update(tree);
  const domRoot = stack(dom);
  const domClient = applied(domRoot);
  // The fixture's outer element sets `display: contents` with `setAttribute("style", …)`.
  const domFixtureWrapper = getComputedStyle(domRoot.parentElement as HTMLElement).display === "contents";

  const constructed = new CSSStyleSheet();
  constructed.replaceSync(".probe-constructed{display:inline}");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, constructed];
  const nonced = document.querySelector<HTMLStyleElement>("style[nonce]")?.sheet as CSSStyleSheet;
  nonced.insertRule(".probe-insert{display:inline}", nonced.cssRules.length);
  const dynamic = document.createElement("style");
  dynamic.textContent = ".probe-dynamic{display:inline}";
  document.head.append(dynamic);
  const custom = document.createElement("div");
  custom.style.setProperty("--probe", "1");
  return {
    serverAttributes,
    hydrated,
    hydratedThenPatched,
    reactClient,
    domClient,
    domFixtureWrapper,
    setAttribute: probe((element) => element.setAttribute("style", "display:inline")),
    cssText: probe((element) => {
      element.style.cssText = "display:inline";
    }),
    styleProperty: probe((element) => {
      element.style.display = "inline";
    }),
    customProperty: custom.style.getPropertyValue("--probe") === "1",
    noncedSheet: probe(() => {}, "probe-nonced"),
    unnoncedSheet: probe(() => {}, "probe-unnonced"),
    dynamicSheet: probe(() => {}, "probe-dynamic"),
    constructedSheet: probe(() => {}, "probe-constructed"),
    insertRule: probe(() => {}, "probe-insert"),
  };
}

declare global {
  interface Window {
    cspTest: { run: typeof run };
    cspViolations: string[];
  }
}
window.cspTest = { run };

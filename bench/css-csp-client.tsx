// Browser half of `css-csp.bench.ts`: draws one route's output as nested elements inside a certified surface scope,
// times the mount through a forced layout, then toggles one node's `gap` the way that route would.
type Drawn = { c: string; s?: readonly (readonly [string, string])[]; k: Drawn[] };
type Payload = { root: Drawn; sheet: string };
type Target = { index: number; from: string; to: string };
type Route = "inline" | "atomic" | "per-node";

// The properties style props map to; compared across routes to prove the routes draw the same thing.
const PROPERTIES = [
  "row-gap",
  "align-items",
  "justify-content",
  "flex-wrap",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "width",
  "max-width",
  "height",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-bottom",
  "color",
  "background-color",
  "border-top-left-radius",
  "font-size",
  "font-family",
  "line-height",
  "position",
  "top",
  "content-visibility",
];
/** Must match the bench's hash. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

function draw(drawn: Drawn, order: HTMLElement[]): HTMLElement {
  const element = document.createElement("div");
  element.className = drawn.c;
  for (const [name, value] of drawn.s ?? []) element.style.setProperty(name, value);
  order.push(element);
  for (const child of drawn.k) element.append(draw(child, order));
  return element;
}

function measure(route: Route, json: string, target: Target, runs: number, patches: number) {
  const payload: Payload = JSON.parse(json);
  const mountMs: number[] = [];
  let wrapper = document.createElement("div");
  let order: HTMLElement[] = [];
  let sheet = new CSSStyleSheet();
  for (let run = 0; run <= runs; run++) {
    wrapper.remove();
    document.adoptedStyleSheets = [];
    order = [];
    const start = performance.now();
    if (route !== "inline") {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(payload.sheet);
      document.adoptedStyleSheets = [sheet];
    }
    wrapper = document.createElement("div");
    wrapper.className = "lf_surface lf_container";
    wrapper.setAttribute("data-lf-theme", "certified@1.0.0");
    wrapper.setAttribute("data-lf-ds", "certified@1.0.0");
    wrapper.style.width = "760px";
    wrapper.append(draw(payload.root, order));
    document.body.append(wrapper);
    void wrapper.offsetHeight;
    // The first run is a warm-up.
    if (run > 0) mountMs.push(performance.now() - start);
  }
  const computed = order
    .map((element) => {
      const style = getComputedStyle(element);
      return PROPERTIES.map((name) => style.getPropertyValue(name)).join(",");
    })
    .join("\n");

  const element = order[target.index] as HTMLElement;
  let toggle: (value: string, previous: string) => void;
  if (route === "inline") toggle = (value) => element.style.setProperty("gap", value);
  else if (route === "atomic")
    toggle = (value, previous) => {
      const atom = `lf_a_${hash(`gap:${value}`)}`;
      if (![...sheet.cssRules].some((rule) => (rule as CSSStyleRule).selectorText === `.${atom}`))
        sheet.insertRule(`.${atom}{gap:${value}}`, 0);
      element.classList.replace(`lf_a_${hash(`gap:${previous}`)}`, atom);
    };
  else {
    const cls = [...element.classList].find((name) => name.startsWith("lf_n_"));
    const rule = [...sheet.cssRules].find((entry) => (entry as CSSStyleRule).selectorText === `.${cls}`);
    toggle = (value) => (rule as CSSStyleRule).style.setProperty("gap", value);
  }
  const before = getComputedStyle(element).rowGap;
  toggle(target.to, target.from);
  if (getComputedStyle(element).rowGap === before) throw new Error(`${route}: the patch did not apply`);
  toggle(target.from, target.to);
  const start = performance.now();
  for (let i = 0; i < patches; i++) {
    const [value, previous] = i % 2 === 0 ? [target.to, target.from] : [target.from, target.to];
    toggle(value, previous);
    void wrapper.offsetHeight;
  }
  const patchMs = (performance.now() - start) / patches;
  wrapper.remove();
  document.adoptedStyleSheets = [];
  return { mountMs, patchMs, computed };
}

declare global {
  interface Window {
    cspBench: { measure: typeof measure };
  }
}
window.cspBench = { measure };

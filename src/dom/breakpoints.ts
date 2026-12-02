// Portal breakpoints (spec §6.4, §11), shared by `/react` and `/dom`. The portal stays a fixed, viewport-sized box
// for overlay positioning, so it cannot be the query container; the adapter measures the wrapper instead and names
// the matched breakpoints on the portal, where the design-system sheet's portal rules read them.
import { valueVar } from "../css/names.ts";

/** A breakpoint's installed width in CSS pixels, read from the variable the design-system sheet declares. */
function width(style: CSSStyleDeclaration, name: string, rem: () => number): number | undefined {
  const match = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(style.getPropertyValue(valueVar(name)).trim());
  if (!match) return undefined;
  return Number(match[1]) * (match[2] === "rem" ? rem() : 1);
}

/**
 * Observes `wrapper`'s width with one `ResizeObserver` and writes the names of the breakpoints it reaches,
 * space-separated, to `data-lf-bp` on `portal`, only when that set changes. The comparison is the `@container lf
 * (min-width: …)` one, so portal content draws what the wrapper's content draws. Returns the function that stops;
 * it leaves the attribute, which the adapter removes when the tree stops being responsive.
 */
export function observeBreakpoints(wrapper: Element, portal: Element, names: readonly string[]): () => void {
  const view = wrapper.ownerDocument.defaultView;
  if (!view || typeof view.ResizeObserver !== "function" || names.length === 0) return () => {};
  // Starts from what is written, so a new observer after a switch writes only a changed set, with no gap between.
  let written = portal.getAttribute("data-lf-bp") ?? "";
  const observer = new view.ResizeObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    // Read once the observation lands: the sheet, the root font size and the system may all have changed.
    const style = view.getComputedStyle(wrapper);
    const rem = () => Number.parseFloat(view.getComputedStyle(wrapper.ownerDocument.documentElement).fontSize);
    const reached = names.filter((name) => {
      const min = width(style, name, rem);
      return min !== undefined && entry.contentRect.width >= min;
    });
    const value = reached.join(" ");
    if (value === written) return;
    written = value;
    if (value) portal.setAttribute("data-lf-bp", value);
    else portal.removeAttribute("data-lf-bp");
  });
  observer.observe(wrapper);
  return () => observer.disconnect();
}

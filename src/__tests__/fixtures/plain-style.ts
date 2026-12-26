// The style props of a node at one width, for a renderer without CSS: the code `docs/renderer.md` shows, tested
// against the sheets in `native-values-browser.test.ts`.
import { type Catalog, type ResolvedDesign, styleProps } from "@arnilo/liveframe";

const isResponsive = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);

/** The breakpoints a container reaches, narrowest first. `width` is its content width and `rem` the root font size. */
export function reached(catalog: Catalog, { values }: ResolvedDesign, width: number, rem: number): string[] {
  const pixels = (name: string, root: number) => {
    const { value, unit } = values[name] as ResolvedDesign["values"][string];
    return unit === "rem" ? value * root : value;
  };
  // The order counts 1rem as 16px whatever the root size; the comparison does not.
  const order = [...catalog.vocabulary.breakpoints].sort((a, b) => pixels(a, 16) - pixels(b, 16) || a.localeCompare(b));
  const last = order.filter((name) => width >= pixels(name, rem)).at(-1);
  return last === undefined ? [] : order.slice(0, order.indexOf(last) + 1);
}

/** The props in the order they apply, so a later one wins where two set the same side. */
export function styleAt(style: Readonly<Record<string, unknown>>, breakpoints: readonly string[]): [string, unknown][] {
  const names = ["base", ...breakpoints];
  const responsive = styleProps.filter((prop) => isResponsive(style[prop]));
  const plain = Object.keys(style).filter((prop) => !isResponsive(style[prop]));
  return [
    ...responsive.map((prop): [string, unknown] => {
      const stated = style[prop] as Readonly<Record<string, unknown>>;
      return [prop, stated[names.filter((name) => Object.hasOwn(stated, name)).at(-1) as string]];
    }),
    ...plain.map((prop): [string, unknown] => [prop, style[prop]]),
  ];
}

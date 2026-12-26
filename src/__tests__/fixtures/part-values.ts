// Draws each part twice, once under the real sheets with its states set and once as a bare element that carries what
// `resolveDesign(…).part` returned, and lists every computed value that differs.
import type { Page } from "playwright";
import { baseCss, designSystemCss, slotClass, structureCss, themeCss } from "../../css/index.ts";
import { placeholderDeclarations, recipeDeclarations } from "../../css/recipe.ts";
import { declarations } from "../../css/structure.ts";
import { variantKeys } from "../../formats/axes.ts";
import { cascadeStates } from "../../formats/vocabulary.ts";
import { type Catalog, type DesignSystem, type ResolvedPart, resolveDesign, type Theme } from "../../index.ts";
import type { Random } from "./hostile-design.ts";
import { css } from "./structure.ts";

export type Setup = {
  readonly catalog: Catalog;
  readonly system: DesignSystem;
  readonly registry: Readonly<Record<string, DesignSystem>>;
};
/** `own` holds on the part and `around` on its root; for a root, on an outer root of the same recipe. */
export type Case = {
  readonly recipe: string;
  readonly slot: string;
  readonly own: readonly string[];
  readonly around: readonly string[];
  readonly density?: string | undefined;
};

/** Every state alone and every pair, plus `extra` larger sets, each on the part, on its root or split between them. */
export function partCases({ catalog }: Setup, from: Random, density: string | undefined, extra: number): Case[] {
  const states = cascadeStates(catalog.vocabulary).filter((state) => state !== "rest");
  const sets = [
    [],
    ...states.flatMap((a, i) => [[a], ...states.slice(i + 1).map((b) => [a, b])]),
    ...Array.from({ length: extra }, () => states.filter(() => from.chance(0.35))),
  ];
  return catalog.definitions.flatMap((definition) =>
    variantKeys(definition).flatMap((variant) =>
      definition.slots.flatMap((slot) =>
        sets.map((set): Case => {
          const place = from.pick(["own", "around", "split"]);
          const on = set.map(() => place === "own" || (place === "split" && from.chance(0.5)));
          return {
            recipe: `${definition.kind}.${variant}`,
            slot,
            own: set.filter((_, i) => on[i]),
            around: set.filter((_, i) => !on[i]),
            density,
          };
        }),
      ),
    ),
  );
}

const compared = [
  ...["background-color", "background-image", "color", "opacity", "box-shadow", "backdrop-filter", "translate"],
  ...["outline-color", "outline-width", "outline-offset", "outline-style", "scrollbar-color", "border-top-left-radius"],
  ...["top", "right", "bottom", "left"].flatMap((side) => [
    side,
    ...[`border-${side}-color`, `border-${side}-width`, `border-${side}-style`, `padding-${side}`],
  ]),
  ...["row-gap", "column-gap", "font-family", "font-size", "font-weight", "line-height", "letter-spacing"],
  ...["text-transform", "transition-duration", "transition-timing-function", "transition-property"],
  ...["animation-name", "animation-duration", "--lf-m", "--lf-p-tint", "--lf-p-ring"],
  ...["display", "flex-direction", "align-content", "align-items", "justify-content", "flex-wrap", "text-align"],
  ...["width", "height", "min-width", "max-width", "min-height", "max-height", "margin-top", "margin-bottom"],
  ...["grid-template-columns", "grid-template-rows", "grid-column-start", "grid-column-end", "grid-row-start"],
  ...["flex-grow", "flex-shrink", "flex-basis", "scrollbar-width", "text-wrap-style", "position"],
  ...["white-space", "overflow-x", "overflow-y", "text-overflow"],
];
const attributes: Readonly<Record<string, string>> = { hover: "hovered", active: "pressed", focus: "focus-visible" };

export async function partDifferences(
  page: Page,
  { catalog, system, registry }: Setup,
  theme: Theme,
  cases: readonly Case[],
): Promise<{ case: Case; property: string; sheet: string; value: string }[]> {
  const context = { catalog, registry };
  // Settled values: no entry motion, and an animation is compared by the name the catalog knows.
  const names = [...new Set(animationsOf(system, registry))].sort();
  const sheet = css(designSystemCss(system, context))
    .replace(/@starting-style\{(?:[^{}]*\{[^{}]*\})*\}/g, "")
    .replace(/@keyframes [^{]+\{(?:[^{}]*\{[^{}]*\})*\}/g, "")
    .replace(/lf_k_[0-9a-f]+_(\d+)/g, (_, index) => names[Number(index)] ?? "");
  const designs = new Map<string | undefined, ReturnType<typeof resolveDesign>>();
  const design = (density: string | undefined) => {
    const found = designs.get(density) ?? resolveDesign(system, { ...context, ...(density ? { density } : {}) });
    designs.set(density, found);
    return found;
  };
  const appStates = catalog.vocabulary.states ?? {};
  const set = (states: readonly string[]) =>
    states
      .filter((state) => state !== "alternate")
      .map((state) =>
        Object.hasOwn(appStates, state) ? appStates[state]?.attribute : `data-${attributes[state] ?? state}`,
      )
      .join(" ");
  const before = (states: readonly string[]) => (states.includes("alternate") ? "<i></i>" : "");

  const bodies = new Map<string, string>();
  const bare = (density: string | undefined, part: ResolvedPart): string => {
    const motions = Object.entries(design(density).motions).map(([name, { duration, easing, iterations }]) => [
      name,
      `${name} ${duration.value}${duration.unit} cubic-bezier(${easing.join(",")}) ${iterations}`,
    ]);
    const structure = Object.entries(declarations(part.structure)).map(([name, value]) => `${name}:${value}`);
    const body = [recipeDeclarations(part.recipe, Object.fromEntries(motions)), ...structure].filter(Boolean).join(";");
    const rule = `{${body}}|{${placeholderDeclarations(part.recipe)}}`;
    const name = bodies.get(rule) ?? `x${bodies.size}`;
    bodies.set(rule, name);
    return name;
  };
  const surface = (density: string | undefined, inside: string) =>
    `<div data-lf-ds="${system.id}@${system.version}" data-lf-theme="${theme.id}@${theme.version}" class="lf_surface"${density ? ` data-lf-density="${density}"` : ""}><section>${inside}</section></div>`;

  const real: string[] = [];
  const plain: string[] = [];
  for (const { recipe, slot, own, around, density } of cases) {
    const { part } = design(density);
    const [kind, variant] = recipe.split(".") as [string, string];
    const root = slotClass(kind, variant, "root");
    const values = bare(density, part(recipe, slot, own, around));
    const outer = bare(density, part(recipe, "root", around));
    const element = (cls: string, states: string) =>
      slot === "root" ? `<div class="${cls} t" ${states}></div>` : `<input placeholder=q class="${cls} t" ${states}>`;
    const nest = (cls: string, states: string, inner: string) =>
      surface(density, `${before(around)}<div class="${cls}" ${states}>${before(own)}${inner}</div>`);
    real.push(nest(root, set(around), element(slotClass(kind, variant, slot), set(own))));
    plain.push(nest(outer, "", element(values, "")));
  }
  const rules = [...bodies].map(([rule, name]) => {
    const [body, placeholder] = rule.split("|") as [string, string];
    return `.${name}${body}.${name}::placeholder${placeholder}`;
  });
  const sheets = [css(baseCss(catalog)), css(structureCss(catalog)), css(themeCss(theme, catalog)), sheet];
  await page.setContent(`<!doctype html><style>section{position:relative;width:300px;height:90px}</style>
    <style>${sheets.join("\n")}</style><style>${rules.join("\n")}</style>
    <main id="a">${real.join("")}</main><main id="b">${plain.join("")}</main>`);
  const found = await page.evaluate((properties) => {
    const [a, b] = ["#a .t", "#b .t"].map((selector) => [...document.querySelectorAll(selector)]) as [
      Element[],
      Element[],
    ];
    if (a.length !== b.length) throw new Error("The two pages differ in shape");
    return a.flatMap((element, index) => {
      const other = b[index] as Element;
      const [x, y] = [getComputedStyle(element), getComputedStyle(other)];
      const differs = properties.flatMap((property) => {
        const [sheet, value] = [x.getPropertyValue(property), y.getPropertyValue(property)];
        if (sheet === value) return [];
        // Properties that draw nothing here: a direction without a flex box, an inset of an unmoved box.
        const drawsNothing =
          (property === "flex-direction" && x.display === y.display && !y.display.includes("flex")) ||
          (property === "align-content" && x.display === y.display && !y.display.includes("grid")) ||
          (["top", "right", "bottom", "left"].includes(property) &&
            x.position === "relative" &&
            y.position === "relative" &&
            [sheet, value].every((inset) => inset === "auto" || inset === "0px"));
        return drawsNothing ? [] : [{ index, property, sheet, value }];
      });
      const [p, q] = [element, other].map((e) => getComputedStyle(e, "::placeholder").color) as [string, string];
      return p === q ? differs : [...differs, { index, property: "::placeholder color", sheet: p, value: q }];
    });
  }, compared);
  return found.map(({ index, ...difference }) => ({ case: cases[index] as Case, ...difference }));
}

/** The animations a system's recipes name at any density, as the sheet numbers its keyframes. */
function animationsOf(system: DesignSystem, registry: Setup["registry"]): string[] {
  const used: string[] = [];
  for (let current: DesignSystem | undefined = system; current; current = registry[current.extends ?? ""])
    for (const recipes of [current.recipes, ...Object.values(current.densities ?? {}).map((layer) => layer.recipes)])
      for (const recipe of Object.values(recipes ?? {})) if (recipe?.animation) used.push(recipe.animation);
  return used;
}

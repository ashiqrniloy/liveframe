import { type LiveframeError, LiveframeFailure } from "./errors.ts";
import { validateCatalog } from "./formats/catalog.ts";
import {
  type DesignSystem,
  type DesignSystemContext,
  type DesignValue,
  prepareDesignSystem,
  type RecipeKey,
  type ResolvedRecipe,
} from "./formats/design-system.ts";
import type { CubicBezier, MotionKeyframe } from "./formats/dtcg.ts";
import { sameJson } from "./formats/json.ts";
import { combineStates, resolveStructure, type StructureEntry } from "./formats/structure.ts";
import { cancelling, cascadeStates, densityError } from "./formats/vocabulary.ts";
import { cascadeRecipes, type ResolvedRecipes } from "./resolve.ts";

/** What one part looks like (`recipe`) and how it is built (`structure`). */
export type ResolvedPart = { readonly recipe: ResolvedRecipe; readonly structure: StructureEntry };

/** A design system as values, at one density, for a renderer that has no CSS (spec §6.4). */
export type ResolvedDesign = {
  /** Every space, radius, size and breakpoint name the catalog declares; breakpoints are the default density's. */
  readonly values: Readonly<Record<string, { readonly value: number; readonly unit: "px" | "rem" }>>;
  /** Every motion an `animation` can name, with its duration and easing names resolved. */
  readonly motions: Readonly<
    Record<
      string,
      {
        readonly keyframes: readonly MotionKeyframe[];
        readonly duration: { readonly value: number; readonly unit: "ms" | "s" };
        readonly easing: CubicBezier;
        readonly iterations: number | "infinite";
      }
    >
  >;
  /**
   * One part while states hold: `recipe` is a node context's `recipe`, `states` hold on the part itself and
   * `rootStates` on any root around it with the same `recipe`. An undeclared part or state throws. Results share
   * objects, so do not change them.
   */
  part(recipe: string, slot: string, states?: readonly string[], rootStates?: readonly string[]): ResolvedPart;
};

const sides = ["borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth"] as const;
type Draft = { -readonly [P in keyof ResolvedRecipe]: ResolvedRecipe[P] };

/**
 * The states that cancel hover and press in recipes. `pending` counts only when the design system styles it, so a
 * system without it draws what it did before the state existed; structure always counts both.
 */
export function recipeCancelling(system: {
  readonly recipes: object;
  readonly densities: Readonly<Record<string, { readonly recipes: object }>>;
}): readonly (typeof cancelling)[number][] {
  const styled = [system, ...Object.values(system.densities)].some(({ recipes }) =>
    Object.keys(recipes).some((key) => key.endsWith(".pending")),
  );
  return styled ? cancelling : cancelling.filter((state) => state !== "pending");
}

/** A recipe with its defaults written out, so that two which draw alike are equal; the placeholder is judged alone. */
function canonical({ placeholderColor: _own, ...recipe }: ResolvedRecipe): Record<string, unknown> {
  const result: Record<string, unknown> = recipe;
  if (recipe.backdropBlur !== undefined || recipe.backdropSaturate !== undefined) {
    result.backdropBlur = recipe.backdropBlur ?? { value: 0, unit: "px" };
    result.backdropSaturate = recipe.backdropSaturate ?? 1;
  }
  if (recipe.shadow !== undefined)
    result.shadow = [recipe.shadow].flat().map((layer) => ({ ...layer, inset: Boolean(layer.inset) }));
  if (recipe.extensions && !Object.keys(recipe.extensions).length) delete result.extensions;
  // A width alone draws solid; the sheet compares text, where the two forms meet only without sides and a radius.
  if (recipe.borderStyle === "solid" && recipe.borderWidth && !recipe.borderRadius && !sides.some((s) => recipe[s]))
    delete result.borderStyle;
  return result;
}

/** Whether a state draws what `rest` draws: the sheet then writes no rule, and an earlier state shows through. */
export const sameLook = (state: ResolvedRecipe, rest: ResolvedRecipe): boolean =>
  sameJson(canonical(state), canonical(rest));
const samePlaceholder = (state: ResolvedRecipe, rest: ResolvedRecipe): boolean =>
  sameJson(state.placeholderColor, rest.placeholderColor);

/** `recipe` drawn over `below`, as its declarations would cover those of `below`; the placeholder stays below's. */
function drawnOver(below: ResolvedRecipe, { placeholderColor: _own, ...recipe }: ResolvedRecipe): ResolvedRecipe {
  const kept: Draft = { ...below };
  const over: Draft = recipe;
  if (over.padding !== undefined) {
    delete kept.paddingX;
    delete kept.paddingY;
  }
  if (over.borderWidth !== undefined) for (const side of sides) delete kept[side];
  // A width without a style is solid.
  if (over.borderWidth !== undefined || sides.some((side) => over[side] !== undefined)) delete kept.borderStyle;
  if (over.backdropBlur !== undefined || over.backdropSaturate !== undefined) {
    delete kept.backdropBlur;
    delete kept.backdropSaturate;
  }
  // An opacity acts only through a colour that was stated with one.
  if (over.backgroundColor !== undefined) delete kept.backgroundOpacity;
  else if (kept.backgroundColor !== undefined && kept.backgroundOpacity === undefined) delete over.backgroundOpacity;
  const extensions = { ...kept.extensions, ...over.extensions };
  return { ...kept, ...over, ...(Object.keys(extensions).length ? { extensions } : {}) };
}

/**
 * The states that say something about a part, in the order a later one wins. `order` is `cascadeStates`; a state of
 * `guard` around the part cancels hover and press.
 */
export function winningStates(
  order: readonly string[],
  guard: readonly string[],
  slot: string,
  states: readonly string[],
  rootStates: readonly string[],
): readonly string[] {
  const quiet = guard.some((state) => states.includes(state) || rootStates.includes(state));
  // A root answers its own states; an outer root only cancels. A slot is `alternate` through its root alone.
  const holding = slot === "root" ? states : [...states.filter((state) => state !== "alternate"), ...rootStates];
  return order.filter(
    (state) => state !== "rest" && holding.includes(state) && !(quiet && (state === "hover" || state === "active")),
  );
}

type Dimension = ResolvedDesign["values"][string];
type Motion = ResolvedDesign["motions"][string];
/** The literal a design-value name stands for; a literal is itself. */
function literal<T>(values: Readonly<Record<string, DesignValue>>, value: unknown): T {
  return (typeof value === "string" ? values[value]?.value : value) as T;
}

/**
 * Resolves a design system and its catalog's structure to values, by the rules the sheets are written with. The
 * catalog and the system are validated first; invalid input or an undeclared density throws with install errors.
 */
export function resolveDesign(
  system: DesignSystem,
  context: DesignSystemContext & { readonly density?: string },
): ResolvedDesign {
  const checked = validateCatalog(context.catalog);
  if (!checked.ok) throw new LiveframeFailure(checked.errors);
  const catalog = checked.value;
  const { vocabulary } = catalog;
  const { density } = context;
  const undeclared: LiveframeError | undefined = density === undefined ? undefined : densityError(vocabulary, density);
  if (undeclared) throw new LiveframeFailure([undeclared]);
  const prepared = prepareDesignSystem(system, { ...context, catalog });
  if (!prepared.ok) throw new LiveframeFailure(prepared.errors);
  const { motions, densities } = prepared.value;
  // The default density, and one this system does not cover, have no layer of their own.
  const overlay = density === undefined ? undefined : densities[density];
  const layer = overlay ?? prepared.value;
  const base = cascadeRecipes(prepared.value, catalog);
  const table = overlay ? cascadeRecipes(overlay, catalog) : base;
  const tables = overlay ? [base, table] : [base];

  const order = cascadeStates(vocabulary);
  const recipeGuard = recipeCancelling(prepared.value);
  const built = new Map(resolveStructure(catalog).map((part) => [`${part.kind}.${part.variant}.${part.slot}`, part]));
  // The cascade fills every declared state of every part.
  const look = (from: ResolvedRecipes, key: string, state: string) =>
    from[`${key}.${state}` as RecipeKey] as ResolvedRecipe;
  /** With a density, a state is written when it differs from rest there or at the default density. */
  const differs = (key: string, state: string, same: typeof sameLook) =>
    tables.some((from) => !same(look(from, key, state), look(from, key, "rest")));

  return {
    values: Object.fromEntries([
      ...[...vocabulary.space, ...vocabulary.radius, ...vocabulary.size].map((name) => [
        name,
        literal<Dimension>(layer.values, name),
      ]),
      // Responsive rules are written once, at the default density's widths.
      ...vocabulary.breakpoints.map((name) => [name, literal<Dimension>(prepared.value.values, name)]),
    ]),
    motions: Object.fromEntries(
      Object.entries(motions).map(([name, motion]) => [
        name,
        {
          ...motion,
          duration: literal<Motion["duration"]>(layer.values, motion.duration),
          easing: literal<Motion["easing"]>(layer.values, motion.easing),
        },
      ]),
    ),
    part(recipe, slot, states = [], rootStates = []) {
      const key = `${recipe}.${slot}`;
      let drawn = look(table, key, "rest");
      if (!drawn) throw new Error(`Undeclared part: ${key}`);
      for (const state of [...states, ...rootStates])
        if (!order.includes(state)) throw new Error(`Undeclared state: ${state}`);
      const winning = (guard: readonly string[]) => winningStates(order, guard, slot, states, rootStates);
      for (const state of winning(recipeGuard)) {
        const stated = look(table, key, state);
        if (differs(key, state, sameLook)) drawn = drawnOver(drawn, stated);
        if (stated.placeholderColor !== undefined && differs(key, state, samePlaceholder))
          drawn = { ...drawn, placeholderColor: stated.placeholderColor };
      }
      const part = built.get(key);
      const said = (state: string) => (part && Object.hasOwn(part.states, state) ? [part.states[state]] : []);
      return {
        recipe: drawn,
        structure: part ? combineStates(part.rest, winning(cancelling).flatMap(said) as StructureEntry[]) : {},
      };
    },
  };
}

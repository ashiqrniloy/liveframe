import type { Result } from "../errors.ts";
import { variantKeys } from "../formats/axes.ts";
import type { Definition } from "../formats/catalog.ts";
import { validateCatalog } from "../formats/catalog.ts";
import {
  type DesignSystem,
  type DesignSystemContext,
  type DesignValue,
  prepareDesignSystem,
  type RecipeKey,
  type ResolvedRecipe,
} from "../formats/design-system.ts";
import type {
  ColourValue,
  CubicBezier,
  LinearGradient,
  MotionDefinition,
  MotionKeyframe,
  ShadowLayer,
} from "../formats/dtcg.ts";
import { colourProperties } from "../formats/fixed.ts";
import { catalogStates } from "../formats/vocabulary.ts";
import { sha256, utf8 } from "../pack/hash.ts";
import { cascadeRecipes } from "../resolve.ts";
import {
  forcedEdgeDeclarations,
  forcedGradientDeclarations,
  forcedPlaceholderDeclarations,
  forcedScrollbarDeclarations,
  forcedStateCue,
} from "./forced-colours.ts";
import { cssString, slotClass, valueVar } from "./names.ts";
import { placeholderDeclarations, recipeDeclarations } from "./recipe.ts";
import { nestedRules } from "./scope.ts";
import { responsiveRules } from "./style-props.ts";

/**
 * The custom properties the projection registers. A light-DOM sheet registers them with `@property`; a shadow tree
 * ignores `@property`, so `/dom`'s shadow mode registers the same list with `CSS.registerProperty` (spec §6.4).
 */
export const registeredProperties: readonly Readonly<{ name: string; syntax: string; inherits: boolean }>[] =
  Object.freeze([Object.freeze({ name: "--lf-m", syntax: "*", inherits: false })]);
const propertyRules = registeredProperties.map(
  ({ name, syntax, inherits }) => `@property ${name}{syntax:${cssString(syntax)};inherits:${inherits}}`,
);

export const stateSelectors = {
  rest: "",
  alternate: ":nth-child(even)",
  hover: "[data-hovered]",
  focus: ":focus-visible,[data-focus-visible],:has(:focus-visible)",
  active: ":active,[data-pressed]",
  open: "[open],[data-open],[data-expanded],[aria-expanded=true],:popover-open",
  selected: "[data-selected],[aria-selected=true],[aria-checked=true]",
  current: "[aria-current]:not([aria-current=false]),[data-current]",
  mixed: "[aria-checked=mixed],[aria-pressed=mixed],:indeterminate,[data-mixed]",
  pending: "[aria-busy=true],[data-pending]",
  readonly: "[aria-readonly=true],[readonly],[data-readonly]",
  invalid: ":user-invalid,[data-invalid],[aria-invalid=true]",
  disabled: ":disabled,[data-disabled],[aria-disabled=true]",
} as const;

/**
 * The selectors for one catalog, in source order: the library table with the app's states
 * between `invalid` and `disabled`, in declared order (spec §6.4). An app state selects on its
 * data attribute alone. A catalog without app states gets the library table itself.
 */
export function stateSelectorsFor(
  vocabulary: DesignSystemContext["catalog"]["vocabulary"],
): Readonly<Record<string, string>> {
  if (!vocabulary.states) return stateSelectors;
  const { disabled, ...before } = stateSelectors;
  const app = Object.entries(vocabulary.states).map(([name, state]) => [name, `[${state.attribute}]`]);
  return { ...before, ...Object.fromEntries(app), disabled };
}

/** The projection and conformance compare emitted declarations, including resolved defaults. */
export function stateDeclarations(
  recipe: Parameters<typeof recipeDeclarations>[0],
  rest: string,
  animations?: Readonly<Record<string, string>>,
) {
  const body = recipeDeclarations(recipe, animations);
  return body === rest ? undefined : body;
}

/**
 * The states that cancel hover and press: a disabled control does nothing, and neither does a
 * pending one. `pending` joins the list only when the design system styles it, so a system without
 * the new states projects exactly the CSS it did in 0.2.1.
 */
function suppressed(styled: ReadonlySet<string>): readonly string[] {
  return styled.has("pending") ? [stateSelectors.disabled, stateSelectors.pending] : [stateSelectors.disabled];
}

/** The selector of one slot in one state, from the slot itself or its root; the structure sheet shares it. */
export function selector(
  scope: string,
  cls: string,
  root: string,
  condition: string,
  guard: readonly string[],
  pseudo = "",
  rootOnly = false,
): string {
  // A slot's own hover/press must also be suppressed when its root is suppressed.
  const where = guard.map((state) => `:where(:not(${state})):where(:not(${root}:is(${state}) *))`).join("");
  const own = `${scope} ${cls}:where(${condition})${where}${pseudo}`;
  if (cls === root) return own;
  const fromRoot = `${scope} :where(${root}:is(${condition})) ${cls}${where}${pseudo}`;
  return rootOnly ? fromRoot : `${own},${fromRoot}`;
}

/**
 * Installed spacing, radius, size and breakpoint values as CSS custom properties. An adapter reads the breakpoint
 * widths from the wrapper to name the matched ones on the portal (spec §6.4).
 */
function tokenVariables(
  prepared: { readonly values: Readonly<Record<string, DesignValue>> },
  vocabulary: DesignSystemContext["catalog"]["vocabulary"],
): string[] {
  const names = [...vocabulary.space, ...vocabulary.radius, ...vocabulary.size, ...vocabulary.breakpoints].sort();
  return names.map((name) => {
    const token = prepared.values[name];
    if (
      token &&
      (token.kind === "spacing" || token.kind === "radius" || token.kind === "size" || token.kind === "breakpoint")
    )
      return `${valueVar(name)}:${token.value.value}${token.value.unit}`;
    return "";
  });
}

function unmodifiedColours(recipe: ResolvedRecipe): ResolvedRecipe {
  const colour = (value: ColourValue<number>) => (typeof value === "string" ? value : value.role);
  const layer = (value: ShadowLayer<number>): ShadowLayer<number> => ({ ...value, color: colour(value.color) });
  return Object.fromEntries(
    Object.entries(recipe).flatMap<[string, unknown]>(([property, value]) => {
      if (colourProperties.includes(property)) return [[property, colour(value as ColourValue<number>)]];
      if (property === "shadow")
        return [[property, Array.isArray(value) ? value.map(layer) : layer(value as ShadowLayer<number>)]];
      if (property === "backgroundGradient") {
        const grad = value as LinearGradient<number>;
        return [[property, { ...grad, stops: grad.stops.map((stop) => ({ ...stop, color: colour(stop.color) })) }]];
      }
      return [];
    }),
  );
}

type ResolvedTable = Readonly<Partial<Record<RecipeKey, ResolvedRecipe>>>;
type DensityResolved = {
  readonly scope: string;
  readonly resolved: ResolvedTable;
  readonly alphaSlots: ReadonlySet<string>;
  readonly animations: Readonly<Record<string, string>> | undefined;
};

function alphaSlotsOf(resolved: ResolvedTable): ReadonlySet<string> {
  return new Set(
    Object.entries(resolved)
      .filter(([, recipe]) =>
        Object.values(recipe ?? {}).some((value) => {
          if (!value || typeof value !== "object") return false;
          if (Array.isArray(value)) return value.some((layer) => typeof layer?.color === "object");
          if ("stops" in value && Array.isArray(value.stops))
            return value.stops.some((stop) => typeof stop?.color === "object");
          return "alpha" in value || ("color" in value && typeof value.color === "object");
        }),
      )
      .map(([key]) => key.slice(0, key.lastIndexOf("."))),
  );
}

/** Emits one `::placeholder` rule (plus `@media (hover:hover)` when `hover`). */
function pushPlaceholder(
  scope: string,
  cls: string,
  root: string,
  state: string,
  condition: string,
  body: string,
  recipe: ResolvedRecipe,
  rules: string[],
  reduced: string[],
  recoverAlpha: boolean,
  guard: readonly string[],
): void {
  const reducedBody = recoverAlpha ? placeholderDeclarations(unmodifiedColours(recipe)) : "";
  const suppressing = state === "hover" || state === "active" ? guard : [];
  const pseudo = "::placeholder";
  const targets = [
    state === "rest"
      ? `${scope} ${cls}${pseudo}`
      : selector(scope, cls, root, condition, suppressing, pseudo, state === "alternate"),
    ...(state === "hover" ? [`@media (hover:hover){${selector(scope, cls, root, ":hover", guard, pseudo)}`] : []),
  ];
  for (const [i, target] of targets.entries()) {
    const close = i === 0 ? "" : "}";
    rules.push(`${target}{${body}}${close}`);
    if (reducedBody) reduced.push(`${target}{${reducedBody}}${close}`);
  }
}

/** The `::placeholder` rules for one slot in one state; a state repeating the rest placeholder gets none. */
function placeholderRules(
  scope: string,
  cls: string,
  root: string,
  state: string,
  condition: string,
  recipe: ResolvedRecipe,
  restRecipe: ResolvedRecipe,
  rules: string[],
  reduced: string[],
  recoverAlpha: boolean,
  guard: readonly string[],
): string {
  const body = placeholderDeclarations(recipe);
  if (!body || (state !== "rest" && body === placeholderDeclarations(restRecipe))) return "";
  pushPlaceholder(scope, cls, root, state, condition, body, recipe, rules, reduced, recoverAlpha, guard);
  return body;
}

type SlotContext = {
  readonly key: `${string}.${string}.${string}`;
  readonly cls: string;
  readonly root: string;
  readonly state: string;
  readonly condition: string;
  readonly guard: readonly string[];
  readonly stateNames: readonly string[];
  readonly rules: string[];
  readonly forced: string[];
  readonly reduced: string[];
};

function hasPlaceholder(resolved: ResolvedTable, key: string, stateNames: readonly string[]): boolean {
  return stateNames.some((name) => resolved[`${key}.${name}` as RecipeKey]?.placeholderColor !== undefined);
}

function hasGradient(resolved: ResolvedTable, key: string, stateNames: readonly string[]): boolean {
  return stateNames.some((name) => resolved[`${key}.${name}` as RecipeKey]?.backgroundGradient !== undefined);
}

/** Emits a `rest` rule for the default scope or a differing density overlay. */
function pushRestRule(
  scope: string,
  slot: SlotContext,
  body: string,
  restRecipe: ResolvedRecipe,
  resolved: ResolvedTable,
  alphaSlots: ReadonlySet<string>,
  base?: { readonly restRecipe: ResolvedRecipe; readonly resolved: ResolvedTable },
): void {
  const { key, cls, stateNames, rules, forced, reduced } = slot;
  const reducedBody = alphaSlots.has(key) ? recipeDeclarations(unmodifiedColours(restRecipe)) : "";
  rules.push(`${scope} ${cls}{${body}}`);
  if (reducedBody) reduced.push(`${scope} ${cls}{${reducedBody}}`);
  const edge = forcedEdgeDeclarations(restRecipe);
  if (edge && (!base || edge !== forcedEdgeDeclarations(base.restRecipe))) forced.push(`${scope} ${cls}{${edge}}`);
  if (hasGradient(resolved, key, stateNames) && (!base || !hasGradient(base.resolved, key, stateNames)))
    forced.push(`${scope} ${cls}{${forcedGradientDeclarations}}`);
  if (restRecipe.scrollbarThumbColor !== undefined && (!base || base.restRecipe.scrollbarThumbColor === undefined))
    forced.push(`${scope} ${cls}{${forcedScrollbarDeclarations}}`);
  if (hasPlaceholder(resolved, key, stateNames) && (!base || !hasPlaceholder(base.resolved, key, stateNames)))
    forced.push(`${scope} ${cls}::placeholder{${forcedPlaceholderDeclarations}}`);
}

/** Emits a non-`rest` state rule (plus `@starting-style` / `@media (hover:hover)` as needed). */
function pushStateRule(
  scope: string,
  slot: SlotContext,
  body: string,
  rest: string,
  stateRecipe: ResolvedRecipe,
  restRecipe: ResolvedRecipe,
  alphaSlots: ReadonlySet<string>,
  emitForced: boolean,
): void {
  const { key, cls, root, state, condition, guard, rules, forced, reduced } = slot;
  const suppressing = state === "hover" || state === "active" ? guard : [];
  const reducedBody = alphaSlots.has(key) ? recipeDeclarations(unmodifiedColours(stateRecipe)) : "";
  const target = selector(scope, cls, root, condition, suppressing, "", state === "alternate");
  rules.push(`${target}{${body}}`);
  if (reducedBody) reduced.push(`${target}{${reducedBody}}`);
  const cue = forcedStateCue(state);
  if (emitForced && cue) forced.push(`${target}{${cue}}`);
  if (state === "open") pushOpenStarting(scope, slot, rest, restRecipe, Boolean(reducedBody));
  if (state === "hover") {
    const hoverTarget = selector(scope, cls, root, ":hover", guard);
    rules.push(`@media (hover:hover){${hoverTarget}{${body}}}`);
    if (reducedBody) reduced.push(`@media (hover:hover){${hoverTarget}{${reducedBody}}}`);
    if (emitForced && cue) forced.push(`@media (hover:hover){${hoverTarget}{${cue}}}`);
  }
}

function pushOpenStarting(
  scope: string,
  slot: SlotContext,
  rest: string,
  restRecipe: ResolvedRecipe,
  emitReduced: boolean,
): void {
  const target = selector(scope, slot.cls, slot.root, slot.condition, []);
  slot.rules.push(`@starting-style{${target}{${rest}}}`);
  if (emitReduced)
    slot.reduced.push(`@starting-style{${target}{${recipeDeclarations(unmodifiedColours(restRecipe))}}}`);
}

/** Emits density-scoped `::placeholder` rules whenever a covered density differs from default. */
function densityPlaceholderRules(
  slot: SlotContext,
  defaultPlaceholder: string,
  densities: readonly DensityResolved[],
): void {
  const { key, cls, root, state, condition, guard, rules, reduced } = slot;
  for (const density of densities) {
    const dRecipe = density.resolved[`${key}.${state}` as RecipeKey] ?? {};
    const dRestRecipe = density.resolved[`${key}.rest`] ?? {};
    const dBody = placeholderDeclarations(dRecipe);
    if (!dBody) continue;
    const compare = state === "rest" || defaultPlaceholder ? defaultPlaceholder : placeholderDeclarations(dRestRecipe);
    if (dBody !== compare)
      pushPlaceholder(
        density.scope,
        cls,
        root,
        state,
        condition,
        dBody,
        dRecipe,
        rules,
        reduced,
        density.alphaSlots.has(key),
        guard,
      );
  }
}

/** Emits density-scoped rules directly after the default rule whenever resolved declarations differ. */
function densitySlotRules(
  slot: SlotContext,
  rest: string,
  body: string | undefined,
  restRecipe: ResolvedRecipe,
  resolved: ResolvedTable,
  densities: readonly DensityResolved[],
): void {
  const { key, state } = slot;
  for (const density of densities) {
    const dRestRecipe = density.resolved[`${key}.rest`] ?? {};
    const dRest = recipeDeclarations(dRestRecipe, density.animations);
    const dStateRecipe = density.resolved[`${key}.${state}` as RecipeKey] ?? {};
    if (state === "rest") {
      if (dRest !== rest)
        pushRestRule(density.scope, slot, dRest, dRestRecipe, density.resolved, density.alphaSlots, {
          restRecipe,
          resolved,
        });
      else if (hasGradient(density.resolved, key, slot.stateNames) && !hasGradient(resolved, key, slot.stateNames))
        slot.forced.push(`${density.scope} ${slot.cls}{${forcedGradientDeclarations}}`);
      continue;
    }
    const dState = recipeDeclarations(dStateRecipe, density.animations);
    const dBody =
      body !== undefined
        ? dState === body
          ? undefined
          : dState
        : stateDeclarations(dStateRecipe, dRest, density.animations);
    if (dBody !== undefined)
      pushStateRule(
        density.scope,
        slot,
        dBody,
        dRest,
        dStateRecipe,
        dRestRecipe,
        density.alphaSlots,
        body === undefined,
      );
    else if (state === "open" && body !== undefined && dRest !== rest)
      pushOpenStarting(density.scope, slot, dRest, dRestRecipe, density.alphaSlots.has(key));
  }
}

/** The rules for one slot in one state, pushed into `rules` and `forced`, with any differing density rules after. */
function slotRules(
  scope: string,
  definition: Definition,
  variant: string,
  slotName: string,
  state: string,
  condition: string,
  resolved: ResolvedTable,
  rules: string[],
  forced: string[],
  reduced: string[],
  alphaSlots: ReadonlySet<string>,
  guard: readonly string[],
  stateNames: readonly string[],
  densities: readonly DensityResolved[],
  animations?: Readonly<Record<string, string>>,
): void {
  const key = `${definition.kind}.${variant}.${slotName}` as const;
  const root = `.${slotClass(definition.kind, variant, "root")}`;
  const cls = `.${slotClass(definition.kind, variant, slotName)}`;
  const slot: SlotContext = { key, cls, root, state, condition, guard, stateNames, rules, forced, reduced };
  const restRecipe = resolved[`${key}.rest`] ?? {};
  const stateRecipe = resolved[`${key}.${state}` as RecipeKey] ?? {};
  const rest = recipeDeclarations(restRecipe, animations);
  const body = state === "rest" ? rest : stateDeclarations(stateRecipe, rest, animations);
  const defaultPlaceholder = placeholderRules(
    scope,
    cls,
    root,
    state,
    condition,
    stateRecipe,
    restRecipe,
    rules,
    reduced,
    alphaSlots.has(key),
    guard,
  );
  if (densities.length) densityPlaceholderRules(slot, defaultPlaceholder, densities);
  if (body !== undefined) {
    if (state === "rest") pushRestRule(scope, slot, body, restRecipe, resolved, alphaSlots);
    else pushStateRule(scope, slot, body, rest, stateRecipe, restRecipe, alphaSlots, true);
  }
  if (densities.length) densitySlotRules(slot, rest, body, restRecipe, resolved, densities);
}

/** Every state × definition × variant × slot rule, in sorted order. */
function stateRules(
  scope: string,
  context: DesignSystemContext,
  resolved: ResolvedTable,
  rules: string[],
  forced: string[],
  reduced: string[],
  guard: readonly string[],
  densities: readonly DensityResolved[],
  animations?: Readonly<Record<string, string>>,
): void {
  const selectors = stateSelectorsFor(context.catalog.vocabulary);
  const stateNames = catalogStates(context.catalog.vocabulary);
  const alphaSlots = alphaSlotsOf(resolved);
  const definitions = [...context.catalog.definitions].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  for (const [state, condition] of Object.entries(selectors))
    for (const definition of definitions)
      for (const variant of [...variantKeys(definition)].sort())
        for (const slot of [...definition.slots].sort())
          slotRules(
            scope,
            definition,
            variant,
            slot,
            state,
            condition,
            resolved,
            rules,
            forced,
            reduced,
            alphaSlots,
            guard,
            stateNames,
            densities,
            animations,
          );
}

/**
 * The motion rules (spec §6.2): `--lf-m` never inherits, so a child without motion reads none; enter starts
 * from `opacity: 0` and an exiting element (kept by the renderer) ends there. Both apply only once the
 * renderer marks the surface with `data-lf-motion` after its first drawn tree. Empty when no root rest
 * recipe sets motion, so such a system projects exactly what it did in 0.3.0.
 */
function motionRules(
  system: DesignSystem,
  context: DesignSystemContext,
  resolved: Readonly<Partial<Record<RecipeKey, ResolvedRecipe>>>,
): { readonly used: boolean; readonly enter: string[]; readonly exit: string[] } {
  let used = false;
  const enter: string[] = [];
  const exit: string[] = [];
  const scope = `:where([data-lf-ds=${cssString(`${system.id}@${system.version}`)}][data-lf-motion])`;
  const definitions = [...context.catalog.definitions].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  for (const definition of definitions) {
    if (!definition.slots.includes("root")) continue;
    for (const variant of [...variantKeys(definition)].sort()) {
      const motion = resolved[`${definition.kind}.${variant}.root.rest` as RecipeKey]?.motion;
      if (motion === undefined || motion === "none") continue;
      used = true;
      if (motion === "move") continue;
      const target = `${scope} .${slotClass(definition.kind, variant, "root")}`;
      // A staying element the renderer re-inserted to reorder it (and its subtree) does not enter again.
      enter.push(`${target}:where(:not([data-lf-stay],[data-lf-stay] *))`);
      exit.push(`${target}:where([data-lf-exiting])`);
    }
  }
  return { used, enter, exit };
}

function frameDeclarations(frame: MotionKeyframe): string {
  const parts: string[] = [];
  if (frame.opacity !== undefined) parts.push(`opacity:${frame.opacity}`);
  if (frame.translateX !== undefined || frame.translateY !== undefined) {
    const x = frame.translateX ? `${frame.translateX.value}${frame.translateX.unit}` : "0";
    const y = frame.translateY ? `${frame.translateY.value}${frame.translateY.unit}` : "0";
    parts.push(`translate:${x} ${y}`);
  }
  if (frame.scale !== undefined) parts.push(`scale:${frame.scale}`);
  if (frame.rotate !== undefined) parts.push(`rotate:${frame.rotate}deg`);
  return parts.join(";");
}

function animationValuesFor(
  names: readonly string[],
  keyframeNames: Readonly<Record<string, string>>,
  motions: Readonly<Record<string, MotionDefinition>>,
  values: Readonly<Record<string, DesignValue>>,
): Readonly<Record<string, string>> {
  const result: Record<string, string> = Object.create(null);
  for (const name of names) {
    const motion = motions[name];
    const keyframeName = keyframeNames[name];
    if (!motion || !keyframeName) continue;
    const dur =
      typeof motion.duration === "string"
        ? (values[motion.duration]?.value as { readonly value: number; readonly unit: string })
        : motion.duration;
    const ease = typeof motion.easing === "string" ? (values[motion.easing]?.value as CubicBezier) : motion.easing;
    result[name] = `${keyframeName} ${dur.value}${dur.unit} cubic-bezier(${ease.join(",")}) ${motion.iterations}`;
  }
  return result;
}

/**
 * Emits one `@keyframes` rule per used motion, sorted by name, named `lf_k_<digest>_<i>` so document-global
 * names never collide across systems and never contain author text (spec §6.2, §6.4). Unused motions emit nothing.
 */
function keyframeRules(
  system: DesignSystem,
  motions: Readonly<Record<string, MotionDefinition>>,
  values: Readonly<Record<string, DesignValue>>,
  resolved: ResolvedTable,
  densityLayers: readonly {
    readonly resolved: ResolvedTable;
    readonly values: Readonly<Record<string, DesignValue>>;
  }[],
): {
  readonly keyframes: string[];
  readonly animations: Readonly<Record<string, string>> | undefined;
  readonly densityAnimations: readonly (Readonly<Record<string, string>> | undefined)[];
} {
  const used = new Set<string>();
  for (const table of [resolved, ...densityLayers.map((entry) => entry.resolved)])
    for (const recipe of Object.values(table)) if (recipe?.animation !== undefined) used.add(recipe.animation);
  if (!used.size)
    return { keyframes: [], animations: undefined, densityAnimations: densityLayers.map(() => undefined) };
  const names = [...used].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const digest = sha256(utf8(`${system.id}@${system.version}`)).slice(0, 8);
  const keyframeNames: Record<string, string> = Object.create(null);
  const keyframes: string[] = [];
  for (const [index, name] of names.entries()) {
    const motion = motions[name];
    if (!motion) continue;
    const generated = `lf_k_${digest}_${index}`;
    keyframeNames[name] = generated;
    const frames = motion.keyframes.map((frame) => `${frame.at}%{${frameDeclarations(frame)}}`).join("");
    keyframes.push(`@keyframes ${generated}{${frames}}`);
  }
  return {
    keyframes,
    animations: animationValuesFor(names, keyframeNames, motions, values),
    densityAnimations: densityLayers.map((layer) => animationValuesFor(names, keyframeNames, motions, layer.values)),
  };
}

/** Sorted breakpoint widths for the responsive layer. */
function breakpoints(
  prepared: { readonly values: Readonly<Record<string, DesignValue>> },
  vocabulary: DesignSystemContext["catalog"]["vocabulary"],
): { name: string; value: string; width: number }[] {
  return vocabulary.breakpoints
    .map((name) => {
      const token = prepared.values[name];
      if (token?.kind !== "breakpoint") throw new Error(`Missing installed breakpoint: ${name}`);
      return {
        name,
        value: `${token.value.value}${token.value.unit}`,
        // shortcut: mixed px/rem ordering assumes a 16px root; revisit for hosts with other root sizes.
        width: token.value.value * (token.value.unit === "rem" ? 16 : 1),
      };
    })
    .sort((a, b) => a.width - b.width || a.name.localeCompare(b.name));
}

/**
 * Projects installed values and resolved recipes without depending on a theme or host API. `nested` scopes each
 * descendant rule so it stops at a surface nested in a slot (spec §6.4); without it the sheet is unchanged.
 */
export function designSystemCss(
  system: DesignSystem,
  context: DesignSystemContext & { readonly nested?: boolean },
): Result<string> {
  const catalog = validateCatalog(context.catalog);
  if (!catalog.ok) return catalog;
  const prepared = prepareDesignSystem(system, context);
  if (!prepared.ok) return prepared;
  const resolved = cascadeRecipes(prepared.value, context.catalog);
  const dsAttr = `[data-lf-ds=${cssString(`${system.id}@${system.version}`)}]`;
  const scope = `:where(${dsAttr})`;
  const reducedAttr = `${dsAttr}[data-lf-transparency=reduced]`;
  const vocabulary = context.catalog.vocabulary;
  const coveredDensities = (vocabulary.densities ?? []).filter((name) => Object.hasOwn(prepared.value.densities, name));
  const densityLayers: {
    readonly scope: string;
    readonly resolved: ResolvedTable;
    readonly alphaSlots: ReadonlySet<string>;
    readonly values: Readonly<Record<string, DesignValue>>;
  }[] = [];
  for (const name of coveredDensities) {
    const layer = prepared.value.densities[name];
    if (!layer) continue;
    const table = cascadeRecipes(layer, context.catalog);
    densityLayers.push({
      scope: `:where(${dsAttr}[data-lf-density=${cssString(name)}])`,
      resolved: table,
      alphaSlots: alphaSlotsOf(table),
      values: layer.values,
    });
  }
  const keyframed = keyframeRules(system, prepared.value.motions, prepared.value.values, resolved, densityLayers);
  const densities: DensityResolved[] = densityLayers.map((entry, i) => ({
    scope: entry.scope,
    resolved: entry.resolved,
    alphaSlots: entry.alphaSlots,
    animations: keyframed.densityAnimations[i],
  }));
  const motion = motionRules(system, context, resolved);
  // `--lf-motion` lets the renderer ask the wrapper once whether this system moves anything at all.
  const defaultTokens = tokenVariables(prepared.value, vocabulary);
  const variables = [...defaultTokens, ...(motion.used ? ["--lf-motion:1"] : [])];
  const densityVars: string[] = [];
  for (const [i, name] of coveredDensities.entries()) {
    const layer = prepared.value.densities[name];
    const entry = densities[i];
    if (!layer || !entry) continue;
    const changed = tokenVariables(layer, vocabulary).filter((token, index) => token !== defaultTokens[index]);
    if (changed.length) densityVars.push(`${entry.scope}{${changed.join(";")}}`);
  }
  const rules = [...(motion.used ? propertyRules : []), `${scope}{${variables.join(";")}}`, ...densityVars];
  const forced: string[] = [];
  const reduced: string[] = [];
  const declared = new Set([
    ...Object.keys(prepared.value.recipes).map((key) => key.slice(key.lastIndexOf(".") + 1)),
    ...coveredDensities.flatMap((name) =>
      Object.keys(prepared.value.densities[name]?.recipes ?? {}).map((key) => key.slice(key.lastIndexOf(".") + 1)),
    ),
  ]);
  stateRules(scope, context, resolved, rules, forced, reduced, suppressed(declared), densities, keyframed.animations);
  // After every state rule, so a kept exiting element ends at `opacity: 0` whatever state it was in.
  if (motion.enter.length) rules.push(`@starting-style{${motion.enter.join(",")}{opacity:0}}`);
  if (motion.exit.length) rules.push(`${motion.exit.join(",")}{opacity:0}`);
  if (keyframed.keyframes.length) {
    rules.push(...keyframed.keyframes);
    rules.push(`@media (prefers-reduced-motion:reduce){${scope} *{animation:none !important}}`);
  }
  if (reduced.length) {
    const block = reduced.join("");
    rules.push(`@media (prefers-reduced-transparency:reduce){${block}}`);
    // The reduced-transparency attribute recovers exactly what the media query does: the same rules, scoped by it.
    rules.push(block.replaceAll(dsAttr, reducedAttr));
  }
  rules.push(responsiveRules(dsAttr, breakpoints(prepared.value, vocabulary)));
  rules.push(`@media (forced-colors:active){${forced.join("")}}`);
  const sheet = rules.join("\n");
  return { ok: true, value: context.nested ? nestedRules(sheet) : sheet };
}

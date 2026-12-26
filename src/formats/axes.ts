import type { Catalog, Definition } from "./catalog.ts";
import { isCatalogState } from "./vocabulary.ts";

/** Axes per kind, values per axis and combinations per kind (spec §5). */
export const maxAxes = 3;
export const maxAxisValues = 16;
export const maxCombinations = 256;
/** Combinations summed over every kind with axes: about 8 KB of CSS each, so a catalog's worst case is a few MB. */
export const maxCatalogCombinations = 512;

/** The separator between a variant and its axis values in a resolved key and a slot class. */
const separator = "__";

const keyToken = "[a-z][A-Za-z0-9-]*";
const axisPart = `${keyToken}:${keyToken}`;
/** `<kind>.<variant | * | axis:value[+axis:value...]>.<slot>.<state>`; `:` and `+` are not name characters. */
export const recipeKeyPattern = `^${keyToken}\\.(?:${keyToken}(?::${keyToken}(?:\\+${axisPart}){0,${maxAxes - 1}})?|\\*)\\.${keyToken}\\.${keyToken}$`;
/** 9 64-character tokens (kind, 3 axis:value pairs, slot, state) plus 3 dots, 3 colons and 2 pluses. */
export const recipeKeyMaxLength = 584;
const axisOverlayRegex = new RegExp(`^${axisPart}(?:\\+${axisPart}){0,${maxAxes - 1}}$`);

export type AxisPart = readonly [axis: string, value: string];
export type AxisOverlayCheck =
  | { readonly ok: true; readonly parts: readonly AxisPart[] }
  | { readonly ok: false; readonly kind: "invalid-document" | "unknown-name"; readonly message: string };

/** Parses `<axis>:<value>[+<axis>:<value>...]` (1 to `maxAxes` parts) by an anchored grammar. */
export function parseAxisOverlay(variant: string): readonly AxisPart[] | undefined {
  if (!axisOverlayRegex.test(variant)) return undefined;
  return variant.split("+").map((part) => {
    const colon = part.indexOf(":");
    return [part.slice(0, colon), part.slice(colon + 1)] as const;
  });
}

/** Checks a single or compound axis overlay against the definition's declared axes, values and order. */
export function checkAxisOverlay(definition: Pick<Definition, "axes" | "props">, variant: string): AxisOverlayCheck {
  const parts = parseAxisOverlay(variant);
  if (!parts) return { ok: false, kind: "invalid-document", message: "Invalid axis overlay key" };
  const declared = axisNames(definition);
  const seen = new Set<string>();
  let previous = -1;
  for (const [axis, value] of parts) {
    const index = declared.indexOf(axis);
    if (index < 0 || !axisValues(definition, axis).includes(value))
      return { ok: false, kind: "unknown-name", message: "Unknown recipe kind, variant, slot or state" };
    if (seen.has(axis)) return { ok: false, kind: "invalid-document", message: `Duplicate axis in overlay: ${axis}` };
    if (index < previous)
      return { ok: false, kind: "invalid-document", message: "Overlay axes must follow declared order" };
    seen.add(axis);
    previous = index;
  }
  return { ok: true, parts };
}

/** Checks that a `<kind>.<variant | * | axis overlay>.<slot>.<state>` key names what the catalog declares. */
export function checkRecipeKey(catalog: Catalog, key: string): AxisOverlayCheck {
  const [kind, variant = "", slot = "", state = ""] = key.split(".");
  const definition = catalog.definitions.find((d) => d.kind === kind);
  if (definition?.slots.includes(slot) && isCatalogState(catalog.vocabulary, state)) {
    if (variant.includes(":")) return checkAxisOverlay(definition, variant);
    if (variant === "*" || definition.variants.includes(variant)) return { ok: true, parts: [] };
  }
  return { ok: false, kind: "unknown-name", message: "Unknown recipe kind, variant, slot or state" };
}

/**
 * Every axis overlay segment matching `(axes, values)` in cascade order (spec §6.2):
 * single-axis in declared order, then two-part, then three-part, each in declared axis order.
 */
export function axisOverlays(axes: readonly string[], values: readonly string[]): string[] {
  const singles = axes.map((axis, i) => `${axis}:${values[i]}`);
  if (singles.length < 2) return singles;
  const overlays = [...singles];
  for (let i = 0; i < singles.length; i++)
    for (let j = i + 1; j < singles.length; j++) overlays.push(`${singles[i]}+${singles[j]}`);
  if (singles.length === 3) overlays.push(`${singles[0]}+${singles[1]}+${singles[2]}`);
  return overlays;
}

type Axes = NonNullable<Definition["axes"]>;

/** The axes of a definition in declared order, with the enum each one chooses from. */
export function axisNames(definition: Pick<Definition, "axes">): readonly string[] {
  return definition.axes ? Object.keys(definition.axes) : [];
}

function axisValues(definition: Pick<Definition, "props">, axis: string): readonly string[] {
  const schema = definition.props.properties[axis];
  return schema?.type === "string" && schema.enum ? schema.enum : [];
}

/** `primary__critical`: the variant followed by one value per axis, in declared order. */
export function joinVariant(variant: string, values: readonly string[]): string {
  return values.length ? `${variant}${separator}${values.join(separator)}` : variant;
}

/** Every tuple of axis values in declared axis order; one empty tuple for a kind without axes. */
export function axisCombinations(definition: Pick<Definition, "axes" | "props">): readonly (readonly string[])[] {
  let combinations: string[][] = [[]];
  for (const axis of axisNames(definition))
    combinations = combinations.flatMap((prefix) => axisValues(definition, axis).map((value) => [...prefix, value]));
  return combinations;
}

/**
 * Every variant key of a definition: the variants themselves for a kind without axes, otherwise one
 * key per (variant, axis values) combination. The key is what a resolved recipe and a slot class carry.
 */
export function variantKeys(definition: Pick<Definition, "variants" | "axes" | "props">): readonly string[] {
  if (!definition.axes) return definition.variants;
  const combinations = axisCombinations(definition);
  return definition.variants.flatMap((variant) => combinations.map((values) => joinVariant(variant, values)));
}

/** The axis values a node selects: its prop when present, else the axis default. */
export function nodeAxisValues(
  definition: Pick<Definition, "axes">,
  props: Readonly<Record<string, unknown>>,
): string[] {
  const axes: Axes = definition.axes ?? {};
  return Object.entries(axes).map(([axis, { default: fallback }]) => {
    const value = props[axis];
    return typeof value === "string" ? value : fallback;
  });
}

/** Combinations of a definition's axes: one axis at a time away from the defaults (conformance coverage). */
export function singleAxisKeys(definition: Pick<Definition, "variants" | "axes" | "props">): readonly string[] {
  const axes = definition.axes;
  if (!axes) return definition.variants;
  const defaults = Object.values(axes).map((axis) => axis.default);
  const alternatives = [defaults];
  for (const [index, axis] of Object.keys(axes).entries())
    for (const value of axisValues(definition, axis))
      if (value !== defaults[index]) alternatives.push(defaults.map((v, i) => (i === index ? value : v)));
  return definition.variants.flatMap((variant) => alternatives.map((values) => joinVariant(variant, values)));
}

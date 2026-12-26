import { at } from "../internal.ts";
import { arr, type Infer, int, type LanguageSchema, literal, record, str } from "../schema.ts";
import {
  axisCombinations,
  axisNames,
  axisOverlays,
  checkRecipeKey,
  joinVariant,
  recipeKeyMaxLength,
  recipeKeyPattern,
} from "./axes.ts";
import type { documentChecks } from "./capabilities.ts";
import type { Catalog } from "./catalog.ts";
import type { RecipeKey } from "./design-system.ts";
import { catalogStates } from "./vocabulary.ts";

const number = (integerDigits: number) => `(?:0|[1-9][0-9]{0,${integerDigits - 1}})(?:\\.[0-9]{1,4})?`;
const pixels = `${number(4)}px`;
const length = `${pixels}|${number(3)}(?:rem|em|%|vw|vh)`;
const track = `${pixels}|${number(3)}(?:rem|em)|${number(2)}fr|fit`;
/** A length, or one of the listed keywords; never CSS text. */
const text = (forms: string) => str({ maxLength: 16, pattern: `^(?:${forms})$` });
const size = text(`${length}|fit|fill`);
const extent = text(`${length}|fit|fill|value`);
const edge = text(`${length}|value`);
const tracks = arr(text(track), { minItems: 1, maxItems: 12 });
const span = { anyOf: [int({ minimum: 1, maximum: 12 }), literal("all")] } as const;
const share = { type: "number", minimum: 0, maximum: 100 } as const;
const space = str({ maxLength: 64, pattern: "^space\\.[a-z0-9-]+(\\.[a-z0-9-]+)*$" });

/** Every word of the table and the values it takes (spec §5); the vocabulary is closed. */
const words = {
  arrange: str({ maxLength: 6, enum: ["row", "column", "grid", "flow", "text"] }),
  hug: literal(true),
  align: str({ maxLength: 8, enum: ["start", "center", "end", "stretch", "baseline"] }),
  justify: str({ maxLength: 7, enum: ["start", "center", "end", "between", "around", "evenly"] }),
  wrap: str({ maxLength: 6, enum: ["wrap", "nowrap"] }),
  textAlign: str({ maxLength: 6, enum: ["start", "center", "end"] }),
  width: extent,
  height: extent,
  minWidth: size,
  maxWidth: size,
  minHeight: size,
  maxHeight: size,
  columns: tracks,
  rows: tracks,
  spanColumns: span,
  spanRows: span,
  grow: share,
  shrink: share,
  basis: text(pixels),
  place: str({ maxLength: 6, enum: ["over", "pinned"] }),
  top: edge,
  right: edge,
  bottom: edge,
  left: edge,
  holds: literal(true),
  lines: str({ maxLength: 3, enum: ["one", "cut"] }),
  overflow: str({ maxLength: 7, enum: ["visible", "clip", "scroll", "scrollX"] }),
  bar: literal(false),
  cover: literal(true),
  balance: literal(true),
  marginTop: space,
  marginBottom: space,
} as const;
const edges = ["top", "right", "bottom", "left"] as const;
const margins = ["marginTop", "marginBottom"] as const;

type WordValue<S> = S extends { readonly const: infer C }
  ? C
  : S extends { readonly anyOf: readonly (infer O)[] }
    ? WordValue<O>
    : S extends LanguageSchema
      ? Infer<S>
      : never;
/** How one part of a primitive is built in one state: arrangement, size, placement, overflow and lines (spec §5). */
export type StructureEntry = { readonly [W in keyof typeof words]?: WordValue<(typeof words)[W]> };
/** The optional `structure` table of a catalog, keyed as recipes are. */
export type Structure = Readonly<Partial<Record<RecipeKey, StructureEntry>>>;

const key = str({ maxLength: recipeKeyMaxLength, pattern: recipeKeyPattern });
export const structureSchema = {
  ...record(
    key.pattern,
    { type: "object", properties: words, additionalProperties: false, minProperties: 1 } as const,
    4096,
  ),
  propertyNames: key,
};

/** One drawn part: a kind, a variant with its axis values, and a slot. */
export type StructurePart = {
  readonly kind: string;
  /** The variant key a slot class carries (`primary__critical`). */
  readonly variant: string;
  readonly slot: string;
  readonly rest: StructureEntry;
  /** Only the states that say something, each with the words its own layers name. */
  readonly states: Readonly<Record<string, StructureEntry>>;
};
type Layer = readonly [key: string, entry: StructureEntry];

/** The entries of one part by state, in cascade order: `*`, the variant, then axis overlays (spec §6.2). */
function partLayers(
  table: Structure,
  kind: string,
  segments: readonly string[],
  slot: string,
  states: readonly string[],
): ReadonlyMap<string, readonly Layer[]> {
  const layers = new Map<string, Layer[]>();
  for (const state of states) {
    const found: Layer[] = [];
    for (const segment of segments) {
      const name = `${kind}.${segment}.${slot}.${state}` as RecipeKey;
      const entry = Object.hasOwn(table, name) ? table[name] : undefined;
      if (entry) found.push([name, entry]);
    }
    if (found.length) layers.set(state, found);
  }
  return layers;
}

/** What the keys of one kind's slot name, so that a visit asks only for entries that can exist. */
type Named = { readonly segments: Set<string>; readonly states: Set<string>; edge: boolean };

function namedSlots(table: Structure): ReadonlyMap<string, Named> {
  const slots = new Map<string, Named>();
  for (const [name, entry] of Object.entries(table)) {
    const [kind, segment, slot, state] = name.split(".") as [string, string, string, string];
    const named = slots.get(`${kind}.${slot}`) ?? { segments: new Set(), states: new Set(), edge: false };
    named.segments.add(segment);
    named.states.add(state);
    named.edge ||= edges.some((word) => entry?.[word] !== undefined);
    slots.set(`${kind}.${slot}`, named);
  }
  return slots;
}

type Visit = (kind: string, variant: string, slot: string, layers: ReadonlyMap<string, readonly Layer[]>) => void;

/**
 * Visits each part the table reaches, once per variant and combination of axis values. With `edgesOnly`, only slots
 * with an edge, and one of the variants no key names, because they are all built alike: a check then costs what the
 * table says and not what the catalog could draw.
 */
function visitParts(catalog: Catalog, visit: Visit, edgesOnly = false): void {
  const table = catalog.structure ?? {};
  const slots = namedSlots(table);
  const order = catalogStates(catalog.vocabulary);
  for (const definition of catalog.definitions) {
    const { kind } = definition;
    const axes = axisNames(definition);
    const combinations = axisCombinations(definition);
    for (const slot of definition.slots) {
      const named = slots.get(`${kind}.${slot}`);
      if (!named || (edgesOnly && !named.edge)) continue;
      const states = order.filter((state) => named.states.has(state));
      const alike = definition.variants.find((variant) => !named.segments.has(variant));
      const variants = edgesOnly
        ? definition.variants.filter((variant) => named.segments.has(variant) || variant === alike)
        : definition.variants;
      for (const variant of variants)
        for (const values of combinations) {
          const layers = partLayers(table, kind, ["*", variant, ...axisOverlays(axes, values)], slot, states);
          if (layers.size) visit(kind, joinVariant(variant, values), slot, layers);
        }
    }
  }
}

const merge = (layers: readonly Layer[] | undefined): StructureEntry =>
  Object.assign({}, ...(layers ?? []).map(([, entry]) => entry));

/** Checks names and relationships of a table whose shape is already valid. */
export function checkStructure(catalog: Catalog, c: ReturnType<typeof documentChecks>): void {
  if (!catalog.structure) return;
  const base = "/structure";
  for (const [name, entry] of Object.entries(catalog.structure)) {
    const checked = checkRecipeKey(catalog, name);
    if (!checked.ok) {
      const message = checked.kind === "unknown-name" ? "Unknown kind, variant, slot or state" : checked.message;
      c.reject(at(base, name), message, checked.kind);
    }
    for (const word of margins) {
      const value = entry?.[word];
      if (value !== undefined && !catalog.vocabulary.space.includes(value))
        c.reject(at(at(base, name), word), `Undeclared space: ${value}`, "unknown-name");
    }
  }
  if (c.errors.length) return;
  // An edge moves a placed part, so every part an entry reaches must be placed at rest or in that state.
  const reported = new Set<string>();
  visitParts(
    catalog,
    (_kind, _variant, _slot, layers) => {
      const placed = merge(layers.get("rest")).place;
      for (const [, found] of layers) {
        if (placed ?? merge(found).place) continue;
        for (const [name, entry] of found)
          for (const word of edges) {
            const pointer = at(at(base, name), word);
            if (entry[word] === undefined || reported.has(pointer)) continue;
            reported.add(pointer);
            c.reject(pointer, `${word} needs place on every part it reaches`);
          }
      }
    },
    true,
  );
}

/** The table resolved to one record per part (spec §5). The catalog must be valid. */
export function resolveStructure(catalog: Catalog): readonly StructurePart[] {
  const parts: StructurePart[] = [];
  visitParts(catalog, (kind, variant, slot, layers) => {
    const states: Record<string, StructureEntry> = {};
    for (const [state, found] of layers) if (state !== "rest") states[state] = merge(found);
    parts.push({ kind, variant, slot, rest: merge(layers.get("rest")), states });
  });
  return parts;
}

/** Words that say one thing together, so a state that names one of them states them all again (spec §6.4). */
export const together: Readonly<Record<"arrangement" | "placement" | "clipping", readonly (keyof StructureEntry)[]>> = {
  arrangement: ["arrange", "hug", "rows"],
  placement: ["cover", "place", "holds", ...edges],
  clipping: ["lines", "overflow"],
};

/** The words of a part while `states` hold, in the order in which a later one wins (spec §6.4). */
export function combineStates(rest: StructureEntry, states: readonly StructureEntry[]): StructureEntry {
  let words: StructureEntry = rest;
  for (const state of states) {
    const restated = Object.values(together)
      .filter((group) => group.some((word) => state[word] !== undefined))
      .flat();
    const kept = Object.entries(words).filter(([word]) => !(restated as string[]).includes(word));
    const again = Object.entries(rest).filter(([word]) => (restated as string[]).includes(word));
    words = { ...Object.fromEntries([...kept, ...again]), ...state };
  }
  return words;
}

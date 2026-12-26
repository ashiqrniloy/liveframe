// Random catalogs and design systems that reach every recipe property and structure word in every state, so that a
// rule nobody thought of shows as a difference. Seeded: a failure repeats.
import { cascadeStates } from "../../formats/vocabulary.ts";
import type { Catalog, DesignSystem } from "../../index.ts";
import proof from "./proof/catalog.json" with { type: "json" };
import certified from "./proof/certified.design-system.json" with { type: "json" };

export type Random = ReturnType<typeof random>;
export function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  return {
    chance: (share: number) => next() < share,
    pick: <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T,
  };
}

const roles = proof.vocabulary.colourRoles;
/** One recipe; `share` is how likely each property is. */
export function hostileRecipe({ chance, pick }: Random, share: number, rest: boolean): Record<string, unknown> {
  const size = (...from: number[]) => ({ value: pick(from), unit: pick(["px", "px", "rem"]) });
  const role = () => pick(roles.slice(0, 8));
  const colour = () => (chance(0.12) ? "none" : tint());
  const tint = () => (chance(0.25) ? { role: role(), alpha: pick([0, 0.25, 0.5, 1]) } : role());
  const layer = () => ({
    ...{ color: tint(), offsetX: size(0, 1), offsetY: size(-1, 2), blur: size(0, 4), spread: size(0, 1) },
    ...(chance(0.5) ? { inset: chance(0.5) } : {}),
  });
  const make: Record<string, () => unknown> = {
    backgroundColor: colour,
    textColor: tint,
    borderColor: colour,
    outlineColor: colour,
    borderWidth: () => size(0, 1, 3),
    borderTopWidth: () => size(0, 2),
    borderRightWidth: () => size(0, 2),
    borderBottomWidth: () => size(0, 2, 4),
    borderLeftWidth: () => size(2),
    borderRadius: () => size(0, 4),
    borderStyle: () => pick(["solid", "dashed", "none"]),
    padding: () => size(0, 1, 5),
    paddingX: () => size(2, 7),
    paddingY: () => size(3, 6),
    gap: () => size(0, 4),
    typography: () => pick(proof.vocabulary.typographyRoles),
    opacity: () => pick([0.3, 0.6, 1]),
    backgroundOpacity: () => pick([0, 0.4, 0.8, 1]),
    shadow: () => (chance(0.5) ? layer() : chance(0.2) ? [] : [layer()]),
    backdropBlur: () => size(0, 4),
    backdropSaturate: () => pick([1, 1.5]),
    transitionDuration: () => ({ value: pick([0, 100, 250]), unit: "ms" }),
    transitionTiming: () =>
      pick([
        [0, 0, 1, 1],
        [0.2, 0, 0, 1],
      ]),
    translateY: () => size(-1, 2),
    outlineWidth: () => size(1, 2),
    outlineOffset: () => size(-1, 2),
    outlineStyle: () => pick(["solid", "dashed"]),
    placeholderColor: colour,
    backgroundGradient: () => ({
      type: "linear",
      angle: pick([0, 90]),
      stops: [
        { color: colour(), at: 0 },
        { color: colour(), at: 100 },
      ],
    }),
    animation: () => pick(["spin", "pulse"]),
    extensions: () => ({
      ...(chance(0.6) ? { tint: pick([...roles.slice(0, 4), "none"]) } : {}),
      ...(chance(0.6) ? { ring: size(0, 3) } : {}),
    }),
  };
  const recipe = Object.fromEntries(
    Object.entries(make).flatMap(([name, value]) => (chance(share) ? [[name, value()]] : [])),
  );
  if (rest && chance(share)) Object.assign(recipe, { scrollbarThumbColor: colour(), scrollbarTrackColor: colour() });
  return recipe;
}

const edges = ["top", "right", "bottom", "left"];
function hostileEntry({ chance, pick }: Random, share: number, placed: boolean): Record<string, unknown> {
  const words: Record<string, readonly unknown[]> = {
    arrange: ["row", "column", "grid", "flow", "text"],
    hug: [true],
    align: ["start", "center", "end", "stretch"],
    justify: ["start", "end", "between"],
    wrap: ["wrap", "nowrap"],
    textAlign: ["start", "center"],
    width: ["10px", "fit", "fill", "value", "3em"],
    height: ["10px", "4rem"],
    minWidth: ["1px", "fill"],
    maxWidth: ["90px", "fit"],
    minHeight: ["2px"],
    maxHeight: ["80px"],
    columns: [["1fr", "fit"], ["10px"]],
    rows: [["fit"], ["20px", "1fr"]],
    spanColumns: [2, "all"],
    spanRows: [2],
    grow: [0, 1],
    shrink: [0, 1],
    basis: ["12px"],
    place: ["over", "pinned"],
    top: ["1px", "2px"],
    right: ["4px"],
    bottom: ["5px"],
    left: ["3px", "value"],
    holds: [true],
    lines: ["one", "cut"],
    overflow: ["visible", "clip", "scroll", "scrollX"],
    bar: [false],
    cover: [true],
    balance: [true],
    marginTop: proof.vocabulary.space,
    marginBottom: proof.vocabulary.space,
  };
  return Object.fromEntries(
    Object.entries(words).flatMap(([word, from]) =>
      chance(share) && (placed || !edges.includes(word)) ? [[word, pick(from)]] : [],
    ),
  );
}

/**
 * A catalog of five kinds, one with an axis, and a system that extends another and overlays densities. Every `rest`
 * states `borderStyle` and `arrange`: without them two documented differences are possible (spec §6.4).
 */
export function hostileDesign(from: Random) {
  const { chance, pick } = from;
  const kinds = ["k0", "k1", "k2", "k3", "k4"];
  const states = {
    lifted: { attribute: "data-lifted", description: "x" },
    armed: { attribute: "data-armed", description: "x" },
  };
  const vocabulary = {
    ...proof.vocabulary,
    densities: ["cosy", "compact", "airy"],
    extensions: { tint: { type: "colour" }, ring: { type: "value", kind: "spacing" } },
    ...(chance(0.6) ? { states } : {}),
  } as unknown as Catalog["vocabulary"];
  const order = cascadeStates(vocabulary);
  const variants = (kind: string) => ["*", "one", ...(kind === "k0" ? ["tone:loud"] : [])];
  const structure: Record<string, unknown> = {};
  for (const kind of kinds)
    for (const slot of ["root", "part"]) {
      const placed = chance(0.5);
      for (const variant of variants(kind))
        for (const state of order) {
          const first = state === "rest" && variant === "*";
          if (!first && state !== "rest" && !chance(0.3)) continue;
          const entry = {
            ...(first ? { arrange: "row", ...(placed ? { place: "over" } : {}) } : {}),
            ...hostileEntry(from, state === "rest" ? 0.25 : 0.14, placed),
          };
          if (Object.keys(entry).length) structure[`${kind}.${variant}.${slot}.${state}`] = entry;
        }
    }
  const catalog = {
    ...proof,
    vocabulary,
    structure,
    definitions: kinds.map((kind) => ({
      kind,
      description: "x",
      variants: ["one", "two"],
      defaultVariant: "one",
      slots: ["root", "part"],
      children: "any",
      events: {},
      styleProps: [],
      a11y: { role: "group" },
      props: {
        type: "object",
        properties: kind === "k0" ? { tone: { type: "string", maxLength: 8, enum: ["calm", "loud"] } } : {},
        required: [],
        additionalProperties: false,
      },
      ...(kind === "k0" ? { axes: { tone: { default: "calm" } } } : {}),
    })),
  } as unknown as Catalog;

  const pending = chance(0.5);
  const recipes = (base: boolean, share: number, density: number) => {
    const table: Record<string, unknown> = {};
    for (const kind of kinds)
      for (const slot of ["root", "part"])
        for (const variant of [...variants(kind), "two"])
          for (const state of order) {
            const rest = state === "rest";
            const first = base && rest && variant === "*";
            if ((state === "pending" && !pending) || (!first && !chance(density))) continue;
            table[`${kind}.${variant}.${slot}.${state}`] = {
              ...hostileRecipe(from, share, rest),
              ...(first ? { borderStyle: pick(["solid", "dashed"]) } : {}),
            };
          }
    return table;
  };
  const frames = [
    { at: 0, opacity: 0 },
    { at: 100, opacity: 1 },
  ];
  const motion = (value: number) => ({
    duration: { value, unit: "ms" },
    easing: [0, 0, 1, 1],
    iterations: 1,
    keyframes: frames,
  });
  const system = (id: string, parent?: string) =>
    ({
      ...certified,
      id,
      motions: { spin: motion(900), pulse: motion(200) },
      recipes: recipes(!parent, 0.12, parent ? 0.1 : 0.35),
      densities: { compact: { recipes: recipes(false, 0.08, 0.15) }, airy: { recipes: recipes(false, 0.08, 0.1) } },
      ...(parent ? { extends: parent } : {}),
    }) as unknown as DesignSystem;
  return { catalog, system: system("child", "parent"), registry: { parent: system("parent") } };
}

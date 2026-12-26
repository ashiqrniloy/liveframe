// What a renderer without CSS reads as values: names, keys and parts (spec §6.2, §6.4, §11).
import { expect, test } from "bun:test";
import { designSystemCss, structureCss, valueVar } from "@arnilo/liveframe/css";
import { createSurfaceCore } from "@arnilo/liveframe/surface";
import axesCatalog from "../../conformance/corpus/common/axes-proof-catalog.json" with { type: "json" };
import { recipeDeclarations } from "../css/recipe.ts";
import { declarations } from "../css/structure.ts";
import { sameLook } from "../design.ts";
import { axisCombinations, axisNames, variantKeys } from "../formats/axes.ts";
import {
  type Catalog,
  compileValidator,
  type DesignSystem,
  LiveframeFailure,
  type ResolvedRecipe,
  resolveDesign,
  resolveRecipes,
  type Structure,
  type UiTree,
} from "../index.ts";
import { hostileRecipe, random } from "./fixtures/hostile-design.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import certifiedJson from "./fixtures/proof/certified.design-system.json" with { type: "json" };
import { css, structureCatalog } from "./fixtures/structure.ts";
import capabilities from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "./fixtures/widgets/index.ts";

const catalog = catalogJson as unknown as Catalog;
const certified = certifiedJson as unknown as DesignSystem;
const context = { catalog, registry: {} };

const failure = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    if (error instanceof LiveframeFailure) return error.errors.map(({ kind, pointer }) => ({ kind, pointer }));
    return (error as Error).message;
  }
  return "accepted";
};

test("resolved_structure_matches_the_sheet", () => {
  const design = resolveDesign(certified, context);
  const sheet = css(structureCss(catalog));
  // Every class a rest rule names, with the body it gives.
  const written = new Map<string, string>();
  for (const [, selectors, body] of sheet.matchAll(/^((?::where\(\[data-lf-ds\]\) \.\w+,?)+)\{([^}]*)\}$/gm))
    if (!body?.startsWith("--lf-value"))
      for (const [, cls] of (selectors as string).matchAll(/\.(\w+)/g)) written.set(cls as string, body as string);
  let stated = 0;
  for (const definition of catalog.definitions)
    for (const variant of variantKeys(definition))
      for (const slot of definition.slots) {
        const { structure } = design.part(`${definition.kind}.${variant}`, slot);
        const body = Object.entries(declarations(structure)).map(([name, value]) => `${name}:${value}`);
        expect(body.join(";")).toBe(written.get(`lf_${definition.kind}_${variant}_${slot}`) ?? "");
        if (body.length) stated++;
      }
  expect(stated).toBe(written.size);
  expect(stated).toBeGreaterThan(30);

  const { structure: _table, ...without } = catalog;
  expect(resolveDesign(certified, { catalog: without, registry: {} }).part("button.primary", "root").structure).toEqual(
    {},
  );
});

test("context_recipe_finds_its_entries", () => {
  const manifest = proofWidgets[0]?.manifest;
  const axes = axesCatalog as unknown as Catalog;
  for (const drawn of [catalog, axes]) {
    const validator = compileValidator({
      catalog: drawn,
      capabilities,
      manifest: { ...(manifest as object), catalogId: drawn.catalogId },
    });
    const core = createSurfaceCore({ catalog: drawn, validator, onIntent: () => {} });
    const button = drawn.definitions.find(({ kind }) => kind === "button");
    if (!button) throw new Error("The catalog has no button");
    const recipes = drawn === catalog ? resolveRecipes(certified, context) : undefined;
    const looks = [undefined, ...button.variants].flatMap((variant) =>
      axisCombinations(button).flatMap((values) => [
        { variant, values: Object.fromEntries(axisNames(button).map((axis, i) => [axis, values[i]])) },
        { variant, values: {} },
      ]),
    );
    const root = drawn.definitions.find(({ kind }) => kind === "stack")?.kind as string;
    const accepted = core.accept({
      format: "liveframe/1",
      catalogId: drawn.catalogId,
      surfaceId: "s",
      revision: 1,
      root: {
        id: "root",
        kind: root,
        props: {},
        children: looks.map(({ variant, values }, i) => ({
          id: `root/b${i}`,
          kind: "button",
          ...(variant ? { variant } : {}),
          props: { label: "x", ...values },
        })),
      },
    } as unknown as UiTree);
    if (!accepted.ok) throw new Error(JSON.stringify(accepted.errors));
    const items = core.snapshot().root?.items ?? [];
    expect(items.length).toBe(looks.length);
    const keys = variantKeys(button).map((key) => `button.${key}`);
    for (const item of items) {
      expect(keys).toContain(item.recipe);
      expect(item.slot("root")).toBe(`lf_${item.recipe.replace(".", "_")}_root`);
      if (recipes) expect(recipes).toHaveProperty([`${item.recipe}.root.rest`]);
    }
    expect(new Set(items.map(({ recipe }) => recipe)).size).toBe(keys.length);
  }
});

test("same_look_equals_same_text", () => {
  // The sheet leaves a state out when its text equals rest's; `part` decides the same from the data alone.
  const from = random(11);
  let equal = 0;
  for (let i = 0; i < 20_000; i++) {
    const rest = hostileRecipe(from, 0.1, true) as ResolvedRecipe;
    const state = { ...rest, ...hostileRecipe(from, 0.02, false) } as Record<string, unknown>;
    if (rest.shadow && from.chance(0.3)) state.shadow = [rest.shadow].flat();
    if (rest.borderWidth && from.chance(0.2)) state.borderStyle = "solid";
    const text = recipeDeclarations(state) === recipeDeclarations(rest);
    if (text) equal++;
    if (sameLook(state, rest) !== text) expect({ rest, state, text }).toBeUndefined();
  }
  expect(equal).toBeGreaterThan(5000);
  expect(equal).toBeLessThan(18_000);
});

const px = (value: number) => ({ value, unit: "px" });
const ms = (value: number) => ({ kind: "motion-duration", value: { value, unit: "ms" } });
const dense = {
  ...catalog,
  vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact", "roomy"] },
} as Catalog;
const parent = {
  ...certified,
  id: "parent",
  motions: {
    pulse: {
      keyframes: [
        { at: 0, opacity: 1 },
        { at: 100, opacity: 0.4 },
      ],
      duration: "motion.fast",
      easing: "expo-out",
      iterations: "infinite",
    },
  },
  densities: { compact: { values: { "space.4": { kind: "spacing", value: px(10) }, "motion.fast": ms(60) } } },
} as unknown as DesignSystem;
const child = {
  format: "liveframe-design-system/1",
  id: "child",
  version: "2",
  extends: "parent",
  values: { "space.2": { kind: "spacing", value: px(9) }, "motion.fast": ms(200) },
  recipes: { "icon.*.root.rest": { animation: "pulse" } },
  densities: {
    compact: {
      values: { "space.1": { kind: "spacing", value: px(2) }, "bp.md": { kind: "breakpoint", value: px(500) } },
      recipes: { "button.primary.root.hover": { opacity: 0.8 } },
    },
  },
} as unknown as DesignSystem;
const extended = { catalog: dense, registry: { parent } };

test("names_resolve_as_the_sheet_writes_them", () => {
  const sheet = css(designSystemCss(child, extended));
  const variables = (scope: string) => {
    const rule = sheet.split("\n").find((line) => line.startsWith(`${scope}{--lf-v-`));
    const stated = rule?.slice(scope.length + 1, -1).split(";") ?? [];
    return Object.fromEntries(stated.map((each) => each.split(":") as [string, string]));
  };
  const attribute = '[data-lf-ds="child@2"]';
  const written = variables(`:where(${attribute})`);
  const compact = variables(`:where(${attribute}[data-lf-density="compact"])`);
  expect(Object.keys(compact).sort()).toEqual(["space.1", "space.4", "bp.md"].map(valueVar).sort());
  // The density's breakpoint moves only overlay content on the web; the value is the surface's.
  const { [valueVar("bp.md")]: _moved, ...sized } = compact;

  for (const [density, expected, duration] of [
    [undefined, written, 200],
    ["comfortable", written, 200],
    ["roomy", written, 200],
    ["compact", { ...written, ...sized }, 60],
  ] as const) {
    const { values, motions } = resolveDesign(child, { ...extended, ...(density ? { density } : {}) });
    const text = Object.entries(values).map(([name, { value, unit }]) => [valueVar(name), `${value}${unit}`]);
    expect(Object.fromEntries(text)).toEqual(expected);
    const pulse = motions.pulse;
    expect(pulse?.duration).toEqual({ value: duration, unit: "ms" });
    const animation = `${duration}ms cubic-bezier(${pulse?.easing.join(",")}) infinite`;
    expect(sheet).toMatch(new RegExp(`animation:lf_k_\\w+ ${animation.replace(/[().]/g, "\\$&")}`));
    expect(pulse?.keyframes).toEqual(parent.motions?.pulse?.keyframes as never);
  }
  const at = (density?: string) =>
    resolveDesign(child, { ...extended, ...(density ? { density } : {}) }).part("button.primary", "root", ["hover"])
      .recipe;
  expect(at("compact").opacity).toBe(0.8);
  expect(at("roomy")).toEqual(at());

  // Without a density, every part at rest is the resolver's own answer.
  const recipes = resolveRecipes(child, extended);
  const design = resolveDesign(child, extended);
  for (const [key, recipe] of Object.entries(recipes)) {
    const [kind, variant, slot, state] = key.split(".") as [string, string, string, string];
    if (state === "rest") expect(design.part(`${kind}.${variant}`, slot).recipe).toEqual(recipe as ResolvedRecipe);
  }
});

test("an_invalid_catalog_is_refused", () => {
  const table = (structure: unknown) => ({ ...catalog, structure }) as Catalog;
  expect(
    failure(() =>
      resolveDesign(certified, { catalog: table({ "box.*.root.rest": { width: "1px;color:red" } }), registry: {} }),
    ),
  ).toEqual([{ kind: "invalid-document", pointer: "/structure/box.*.root.rest/width" }]);
  expect(failure(() => resolveDesign(certified, { catalog: {} as Catalog, registry: {} }))).toBeArray();
  expect(failure(() => resolveDesign({ ...certified, extends: "gone" }, context))).toEqual([
    { kind: "unknown-name", pointer: "/extends" },
  ]);
});

test("an_undeclared_density_is_refused", () => {
  const undeclared = [{ kind: "unknown-name", pointer: "/density" }];
  for (const density of ["tiny", "", "constructor"])
    expect(failure(() => resolveDesign(child, { ...extended, density }))).toEqual(undeclared as never);
  expect(failure(() => resolveDesign(certified, { ...context, density: "compact" }))).toEqual(undeclared as never);
});

test("an_undeclared_state_is_refused", () => {
  const { part } = resolveDesign(certified, context);
  expect(failure(() => part("button.primary", "root", ["hovered"]))).toBe("Undeclared state: hovered");
  expect(failure(() => part("button.primary", "root", [], ["constructor"]))).toBe("Undeclared state: constructor");
  for (const [recipe, slot] of [
    ["button.loud", "root"],
    ["button.primary", "label.hover"],
    ["button", "root"],
    ["constructor.primary", "root"],
  ] as const)
    expect(failure(() => part(recipe, slot))).toBe(`Undeclared part: ${recipe}.${slot}`);
});

test("structure_states_share_the_words_of_a_group", () => {
  // Two states that name different words of one group: the later one starts from `rest`, not from the earlier one.
  const entries = {
    "box.*.a.rest": { arrange: "row", place: "over", top: "1px" },
    "box.*.a.hover": { left: "2px", rows: ["fit"], lines: "one" },
    "box.*.a.lifted": { top: "3px", overflow: "scroll" },
    "box.*.a.constructor": { cover: true, arrange: "grid" },
  } as unknown as Structure;
  const table = structureCatalog(entries);
  const states = { ...table.vocabulary.states, constructor: { attribute: "data-constructor", description: "x" } };
  const drawn = { ...table, vocabulary: { ...table.vocabulary, states } } as Catalog;
  const kinds = ["box", "meter"].flatMap((kind) =>
    ["root", "a", "b", "c"].map((slot) => [`${kind}.*.${slot}.rest`, {}]),
  );
  const system = {
    ...{ format: "liveframe-design-system/1", id: "plain", version: "1" },
    values: { "space.1": { kind: "spacing", value: px(1) } },
    recipes: Object.fromEntries(kinds),
  } as unknown as DesignSystem;
  const { part } = resolveDesign(system, { catalog: drawn, registry: {} });
  const words = (...states: string[]) => part("box.default", "a", states).structure;
  expect(words("hover")).toEqual({
    arrange: "row",
    place: "over",
    top: "1px",
    left: "2px",
    rows: ["fit"],
    lines: "one",
  });
  expect(words("lifted", "hover")).toEqual({
    arrange: "row",
    place: "over",
    top: "3px",
    rows: ["fit"],
    overflow: "scroll",
  });
  expect(words("constructor", "hover")).toEqual({
    arrange: "grid",
    place: "over",
    top: "1px",
    cover: true,
    lines: "one",
  });
  expect(part("box.default", "b", ["constructor"]).structure).toEqual({});
});

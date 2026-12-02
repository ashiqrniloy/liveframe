import { expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { designSystemSchema } from "../formats/design-system.ts";
import { schemaDocument } from "../formats/registry.ts";
import { type Catalog, type DesignSystem, obj, validateDesignSystem } from "../index.ts";

export const catalog: Catalog = {
  format: "liveframe-catalog/1",
  catalogId: "test@1",
  description: "Test",
  vocabulary: {
    colourRoles: ["ink", "focus"],
    typographyRoles: ["body"],
    surfaceTypography: "body",
    surfaceRoles: [],
    fillableRoles: [],
    tones: {},
    space: ["space.1"],
    radius: [],
    size: [],
    breakpoints: [],
  },
  definitions: [
    {
      kind: "button",
      description: "Test",
      variants: ["default", "primary"],
      defaultVariant: "default",
      slots: ["root", "label"],
      props: obj({}),
      children: "none",
      events: { onPress: { carries: "none", description: "Press" } },
      styleProps: [],
      a11y: { role: "button" },
    },
  ],
};
export const system: DesignSystem = {
  format: "liveframe-design-system/1",
  id: "test",
  version: "1",
  values: { "space.1": { kind: "spacing", value: { value: 4, unit: "px" } } },
  recipes: {
    "button.*.root.rest": { padding: "space.1" },
    "button.*.label.rest": { textColor: "ink" },
    "button.*.root.focus": { outlineColor: "focus" },
  },
};
export const context = { catalog, registry: {} };
function rejects(doc: unknown, kind: string, pointer?: string) {
  const result = validateDesignSystem(doc, context);
  expect(result.ok).toBe(false);
  if (!result.ok)
    expect(result.errors).toContainEqual(
      expect.objectContaining({ kind, ...(pointer === undefined ? {} : { pointer }) }),
    );
}
const recipe = (properties: unknown) => ({
  ...system,
  recipes: { ...system.recipes, "button.*.root.rest": properties },
});

test("alpha_modifier_validates", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  for (const alpha of [0, 1, 0.1234, "opacity.subtle"]) {
    const doc = {
      ...recipe({ backgroundColor: { role: "ink", alpha } }),
      values: { ...system.values, "opacity.subtle": { kind: "opacity", value: 0.1234 } },
    };
    expect(validateDesignSystem(doc, context).ok).toBe(true);
    expect(validate(doc)).toBe(true);
  }
  for (const value of [
    { role: "ink", alpha: -0.1 },
    { role: "ink", alpha: 1.1 },
    { role: "ink", alpha: 0.12345 },
    { role: "ink", alpha: 0.1 + 0.2 },
    { role: "ink", alpha: Infinity },
    { role: "ink", alpha: "missing" },
    { role: "ink", alpha: "space.1" },
    { role: "none", alpha: 1 },
    { role: "#fff", alpha: 1 },
    { role: "ink", alpha: 1, extra: true },
    { role: "ink" },
  ])
    expect(validateDesignSystem(recipe({ borderColor: value }), context).ok).toBe(false);
  expect(validateDesignSystem(recipe({ padding: { role: "ink", alpha: 1 } }), context).ok).toBe(false);
  const doc = {
    ...recipe({ textColor: { role: "ink", alpha: "opacity.fine" } }),
    values: { ...system.values, "opacity.fine": { kind: "opacity", value: 0.12345 } },
  };
  expect(validateDesignSystem(doc, context).ok).toBe(false);
  expect(validateDesignSystem({ ...doc, recipes: system.recipes }, context).ok).toBe(true);
});

test("alpha_modifiers_cover_every_colour_and_shadow_layer", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  const px = { value: 1, unit: "px" };
  const layer = (color: unknown) => ({ color, offsetX: px, offsetY: px, blur: px, spread: px });
  for (const alpha of [0, 0.0001, 0.57, 0.9999, 1, "opacity.subtle"]) {
    const color = { role: "ink", alpha };
    for (const properties of [
      { backgroundColor: color, textColor: color, borderColor: color, outlineColor: color },
      { shadow: layer(color) },
      { shadow: [layer(color)] },
      { shadow: "shadow.soft" },
    ]) {
      const doc = {
        ...recipe(properties),
        values: {
          ...system.values,
          "opacity.subtle": { kind: "opacity", value: 0.57 },
          "shadow.soft": { kind: "shadow", value: [layer(color)] },
        },
      };
      expect(validateDesignSystem(doc, context).ok).toBe(true);
      expect(validate(doc)).toBe(true);
    }
  }
  for (const alpha of ["missing", "space.1", -1, 2, 0.12345]) {
    const color = { role: "ink", alpha };
    expect(validateDesignSystem(recipe({ shadow: [layer(color)] }), context).ok).toBe(false);
    expect(
      validateDesignSystem(
        { ...system, values: { ...system.values, "shadow.soft": { kind: "shadow", value: layer(color) } } },
        context,
      ).ok,
    ).toBe(false);
  }
  rejects(
    recipe({ outlineColor: { role: "ink", alpha: "missing" } }),
    "unknown-name",
    "/recipes/button.*.root.rest/outlineColor/alpha",
  );
});

test("colour_only_from_theme_roles", () => {
  for (const colour of ["#fff", "rgb(0 0 0)", "missing", { colorSpace: "srgb", components: [0, 0, 0] }]) {
    rejects(recipe({ backgroundColor: colour }), "colour-outside-theme", "/recipes/button.*.root.rest/backgroundColor");
    const layer = {
      color: colour,
      offsetX: { value: 0, unit: "px" },
      offsetY: { value: 1, unit: "px" },
      blur: { value: 2, unit: "px" },
      spread: { value: 0, unit: "px" },
    };
    rejects(recipe({ shadow: [layer] }), "colour-outside-theme");
    rejects(
      { ...system, values: { ...system.values, shadow: { kind: "shadow", value: layer } } },
      "colour-outside-theme",
    );
  }
});
test("completeness_after_cascade", () => {
  expect(validateDesignSystem(system, context)).toEqual({ ok: true, value: system });
  const { "button.*.label.rest": _, ...rest } = system.recipes;
  rejects({ ...system, recipes: rest }, "incomplete-design-system", "/recipes/button.default.label.rest");
  const { "button.*.root.focus": __, ...focus } = system.recipes;
  rejects({ ...system, recipes: focus }, "incomplete-design-system", "/recipes/button.default.root.focus");
});
test("extends_cycles_rejected", () => {
  const a = { ...system, id: "a", extends: "b" };
  const b = { ...system, id: "b", extends: "a" };
  const result = validateDesignSystem(a, { catalog, registry: { a, b } });
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors.some((e) => e.kind === "cyclic-extends")).toBe(true);
  rejects({ ...system, extends: "missing" }, "unknown-name", "/extends");
});
test("references_match_value_kinds", () => {
  rejects(recipe({ borderRadius: "space.1" }), "unknown-name");
  rejects(recipe({ padding: "missing" }), "unknown-name");
  rejects(recipe({ typography: "missing" }), "unknown-name");
  rejects({ ...system, values: {} }, "unknown-name", "/values/space.1");
});
test("recipe_keys_and_properties_are_closed", () => {
  for (const key of ["missing.*.root.rest", "button.no.root.rest", "button.*.no.rest", "button.*.root.no"])
    rejects({ ...system, recipes: { ...system.recipes, [key]: {} } }, "unknown-name");
  for (const properties of [
    { display: "flex" },
    { padding: "1px" },
    { borderStyle: "url(x)" },
    { transitionTiming: [2, 1, 0, 1] },
    { translateY: { value: Infinity, unit: "px" } },
  ])
    expect(validateDesignSystem(recipe(properties), context).ok).toBe(false);
});
test("new_states_validate_and_unknown_states_are_rejected", () => {
  for (const state of ["pending", "mixed", "current", "readonly"])
    expect(
      validateDesignSystem(
        { ...system, recipes: { ...system.recipes, [`button.*.root.${state}`]: { opacity: 0.5 } } },
        context,
      ).ok,
    ).toBe(true);
  for (const state of ["busy", "checked", "currents", "PENDING"])
    rejects(
      { ...system, recipes: { ...system.recipes, [`button.*.root.${state}`]: { opacity: 0.5 } } },
      "unknown-name",
      `/recipes/button.*.root.${state}`,
    );
});

test("design_system_structure_agrees_with_schema", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  for (const doc of [
    system,
    null,
    {},
    { ...system, extra: true },
    { ...system, values: [] },
    recipe({ display: "flex" }),
    recipe({ padding: { value: 4, unit: "em" } }),
    recipe({ opacity: 2 }),
    recipe({ transitionTiming: [0, 2, 1, -2] }),
    recipe({ borderRadius: { value: 9999, unit: "px" } }),
    { ...system, recipes: { ...system.recipes, "button.*.root.pending": { opacity: 0.5 } } },
    { ...system, recipes: { ...system.recipes, "button.*.root.PENDING": { opacity: 0.5 } } },
  ])
    expect(validate(doc)).toBe(validateDesignSystem(doc, context).ok);
  // A state token is any name: the published schema cannot know the catalog's app states, so install rejects `busy`.
  const busy = { ...system, recipes: { ...system.recipes, "button.*.root.busy": { opacity: 0.5 } } };
  expect(validate(busy)).toBe(true);
  expect(validateDesignSystem(busy, context).ok).toBe(false);
});
test("design_system_errors_are_bounded_and_escaped", () => {
  rejects({ ...system, values: { "bad/~": {} } }, "invalid-document", "/values/bad~1~0");
  rejects(
    { ...system, recipes: { ...system.recipes, "button.primary.root.rest": { padding: "constructor" } } },
    "unknown-name",
  );
  const result = validateDesignSystem(
    { ...system, recipes: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`unknown${i}.*.root.rest`, {}])) },
    context,
  );
  if (result.ok) throw Error("Expected errors");
  expect(result.errors).toHaveLength(20);
});
// @ts-expect-error Structural properties belong to widgets.
const invalidRecipe: DesignSystem["recipes"][string] = { display: "flex" };
// @ts-expect-error A key ends in a state; app states are checked on install, not by the type.
const invalidKey: keyof DesignSystem["recipes"] = "button.*.root";
void [invalidRecipe, invalidKey];

test("design_values_and_literals_are_typed_and_bounded", () => {
  const px = { value: 1, unit: "px" };
  for (const [kind, good, bad] of [
    ["radius", { value: 9999, unit: "px" }, { value: -1, unit: "px" }],
    ["border-width", px, { ...px, unit: "em" }],
    ["spacing", px, { ...px, value: 16385 }],
    ["size", px, { ...px, extra: 1 }],
    ["breakpoint", px, "100px"],
    ["backdrop-blur", px, { ...px, value: NaN }],
    ["motion-duration", { value: 0.14, unit: "s" }, { value: -1, unit: "ms" }],
    ["easing", [0.16, 1, 0.3, 1], [0.16, 1, 0.3]],
    ["opacity", 0.5, 1.1],
    ["saturation", 1.2, 11],
    [
      "shadow",
      { color: "ink", offsetX: px, offsetY: px, blur: px, spread: { value: -1, unit: "px" } },
      { color: "ink", offsetX: px },
    ],
  ] as const) {
    const change = (value: unknown) => ({ ...system, values: { ...system.values, token: { kind, value } } });
    expect(validateDesignSystem(change(good), context).ok).toBe(true);
    expect(validateDesignSystem(change(bad), context).ok).toBe(false);
  }
  expect(
    validateDesignSystem(
      recipe({ translateY: { value: -1, unit: "px" }, outlineOffset: { value: -1, unit: "rem" } }),
      context,
    ).ok,
  ).toBe(true);
  for (const doc of [
    undefined,
    {
      ...system,
      values: Object.fromEntries(
        Array.from({ length: 1025 }, (_, i) => [`token${i}`, { kind: "opacity", value: 0.5 }]),
      ),
    },
    { ...system, values: { ...system.values, token: { kind: "colour", value: "ink" } } },
  ])
    expect(validateDesignSystem(doc, context).ok).toBe(false);
});

test("rack_validates_and_resolves_all_recipes", async () => {
  const { resolveRecipes } = await import("../index.ts");
  const doc = await Bun.file(new URL("./fixtures/rack.design-system.json", import.meta.url)).json();
  const proofCatalog = await Bun.file(new URL("./fixtures/catalog.json", import.meta.url)).json();
  proofCatalog.vocabulary = await Bun.file(
    new URL("./fixtures/rack.design-system-vocabulary.json", import.meta.url),
  ).json();
  const options = { catalog: proofCatalog, registry: {} };
  expect(proofCatalog.vocabulary.colourRoles.some((role: string) => role.includes(".alpha-"))).toBe(false);
  expect(JSON.stringify(doc)).not.toContain(".alpha-");
  expect(Object.keys(doc.recipes)).toHaveLength(632);
  expect(validateDesignSystem(doc, options).ok).toBe(true);
  expect(new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"))(doc)).toBe(
    true,
  );
  const table = resolveRecipes(doc, options);
  // 632 rest-and-overlay recipes over the eight 0.2.1 states, re-resolved for all thirteen (79 × 13).
  expect(Object.keys(table)).toHaveLength(1027);
  expect(table["button.default.root.rest"]?.transitionTiming).toEqual([0.16, 1, 0.3, 1]);
  expect(table["button.default.root.rest"]?.gap).toEqual({ value: 8, unit: "px" });
});

test("recipe_schema_uses_the_fixed_property_vocabulary", async () => {
  const { recipeProperties } = await import("../index.ts");
  const entry = Object.values(designSystemSchema.properties.recipes.patternProperties)[0];
  // `extensions` (vocabulary.extensions) and `roles` (axis role aliases) are nested maps, not fixed properties.
  expect(Object.keys(entry!.properties).sort()).toEqual([...recipeProperties, "extensions", "roles"].sort());
});

test("inheritance_and_completeness_fail_closed", () => {
  const child = { ...system, id: "child", extends: "test", values: {}, recipes: {} };
  expect(validateDesignSystem(child, { catalog, registry: { test: system } }).ok).toBe(true);
  for (const parent of [{ ...system, id: "wrong" }, { ...system, format: "wrong" }, null]) {
    const result = validateDesignSystem(child, { catalog, registry: { test: parent } } as unknown as Parameters<
      typeof validateDesignSystem
    >[1]);
    expect(result.ok).toBe(false);
  }
  rejects({ ...system, extends: "constructor" }, "unknown-name", "/extends");
  const result = validateDesignSystem(
    { ...system, recipes: {} },
    {
      catalog: {
        ...catalog,
        definitions: [{ ...catalog.definitions[0]!, variants: Array.from({ length: 12 }, (_, i) => `variant${i}`) }],
      },
      registry: {},
    },
  );
  if (result.ok) throw Error("Expected gaps");
  expect(result.errors).toHaveLength(20);
  expect(result.errors.every((error) => error.kind === "incomplete-design-system")).toBe(true);
});

test("none_accepted_on_colour_properties_only", () => {
  const schema = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  for (const property of ["backgroundColor", "borderColor", "outlineColor"]) {
    const doc = recipe({ [property]: "none" });
    expect(validateDesignSystem(doc, context).ok).toBe(true);
    expect(schema(doc)).toBe(true);
  }
  for (const property of ["textColor", "typography", "padding", "opacity", "shadow"]) {
    const result = validateDesignSystem(recipe({ [property]: "none" }), context);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.errors).toContainEqual(
        expect.objectContaining({ pointer: `/recipes/button.*.root.rest/${property}` }),
      );
  }
  // Existing line-style keywords remain valid.
  expect(validateDesignSystem(recipe({ borderStyle: "none", outlineStyle: "none" }), context).ok).toBe(true);
});

const nativeParts = ["placeholderColor", "scrollbarThumbColor", "scrollbarTrackColor"] as const;

test("native_part_properties_validate", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  const values = { ...system.values, "opacity.subtle": { kind: "opacity", value: 0.25 } };
  for (const property of nativeParts)
    for (const value of ["ink", "none", { role: "ink", alpha: 0.5 }, { role: "ink", alpha: "opacity.subtle" }]) {
      const doc = {
        ...recipe(
          property === "placeholderColor"
            ? { [property]: value }
            : { scrollbarThumbColor: "ink", [property]: value, scrollbarTrackColor: "none" },
        ),
        values,
      };
      expect(validateDesignSystem(doc, context).ok).toBe(true);
      expect(validate(doc)).toBe(true);
    }
  for (const property of nativeParts)
    for (const [value, structural] of [
      ["#fff", true],
      ["red", false],
      [{ role: "none", alpha: 1 }, false],
      [{ role: "ink", alpha: 2 }, true],
      [7, true],
    ] as const) {
      const doc = recipe({ [property]: value });
      expect(validateDesignSystem(doc, context).ok).toBe(false);
      // The JSON Schema sees structure only; the vocabulary decides which role names exist.
      if (structural) expect(validate(doc)).toBe(false);
    }
  rejects(recipe({ placeholderColor: "red" }), "colour-outside-theme", "/recipes/button.*.root.rest/placeholderColor");
});

test("scrollbar_rejects_nonrest_declarations_and_incomplete_pairs", () => {
  const pair = { scrollbarThumbColor: "ink", scrollbarTrackColor: "none" };
  expect(validateDesignSystem(recipe(pair), context).ok).toBe(true);
  // Inheriting the rest pair into every state is valid; declaring it in a state is not.
  for (const state of ["hover", "active", "focus", "disabled", "selected", "invalid", "open"] as const)
    for (const property of ["scrollbarThumbColor", "scrollbarTrackColor"] as const) {
      const doc = {
        ...recipe(pair),
        recipes: { ...recipe(pair).recipes, [`button.*.root.${state}`]: { [property]: "ink" } },
      };
      const result = validateDesignSystem(doc, context);
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.errors).toContainEqual(
          expect.objectContaining({
            pointer: `/recipes/button.*.root.${state}/${property}`,
            message: expect.stringContaining(property),
          }),
        );
    }
  // Placeholder colour honours every state.
  const placeholder = {
    ...system,
    recipes: { ...system.recipes, "button.*.root.hover": { placeholderColor: "ink" } },
  };
  expect(validateDesignSystem(placeholder, context).ok).toBe(true);
  for (const lone of [{ scrollbarThumbColor: "ink" }, { scrollbarTrackColor: "ink" }])
    rejects(recipe(lone), "incomplete-design-system", "/recipes/button.default.root.rest");
  // A pair is checked after the rest layers of the cascade merge.
  expect(
    validateDesignSystem(
      {
        ...system,
        recipes: {
          ...system.recipes,
          "button.*.root.rest": { scrollbarThumbColor: "ink" },
          "button.primary.root.rest": { scrollbarTrackColor: "none" },
        },
      },
      context,
    ).ok,
  ).toBe(false);
  expect(
    validateDesignSystem(
      {
        ...system,
        recipes: {
          ...system.recipes,
          "button.*.root.rest": { scrollbarThumbColor: "ink", scrollbarTrackColor: "none" },
          "button.primary.root.rest": { scrollbarTrackColor: "ink" },
        },
      },
      context,
    ).ok,
  ).toBe(true);
});

const motionValues = { "motion.1": { kind: "motion-duration", value: { value: 200, unit: "ms" } } } as const;
const moving = (recipes: Record<string, unknown>) => ({
  ...system,
  values: { ...system.values, ...motionValues },
  recipes: { ...system.recipes, ...recipes },
});

test("motion_value_outside_the_list_is_invalid_document", () => {
  for (const motion of ["none", "fade", "move", "fade-move"])
    expect(
      validateDesignSystem(
        moving({ "button.*.root.rest": { padding: "space.1", transitionDuration: "motion.1", motion } }),
        context,
      ).ok,
    ).toBe(true);
  for (const motion of ["slide", "opacity 1s", "motion.1", 1, ""])
    rejects(
      moving({ "button.*.root.rest": { padding: "space.1", transitionDuration: "motion.1", motion } }),
      "invalid-document",
      "/recipes/button.*.root.rest/motion",
    );
});

test("motion_outside_root_rest_is_invalid_document", () => {
  rejects(
    moving({ "button.*.label.rest": { textColor: "ink", transitionDuration: "motion.1", motion: "fade" } }),
    "invalid-document",
    "/recipes/button.*.label.rest/motion",
  );
  for (const state of ["hover", "focus", "open"])
    rejects(
      moving({ [`button.*.root.${state}`]: { outlineColor: "focus", transitionDuration: "motion.1", motion: "fade" } }),
      "invalid-document",
      `/recipes/button.*.root.${state}/motion`,
    );
});

test("motion_without_duration_is_invalid_document", () => {
  rejects(
    moving({ "button.*.root.rest": { padding: "space.1", motion: "move" } }),
    "invalid-document",
    "/recipes/button.default.root.rest/motion",
  );
  // `none` needs no duration, and a variant may switch a wildcard's motion off.
  expect(
    validateDesignSystem(moving({ "button.*.root.rest": { padding: "space.1", motion: "none" } }), context).ok,
  ).toBe(true);
  expect(
    validateDesignSystem(
      moving({
        "button.*.root.rest": { padding: "space.1", transitionDuration: "motion.1", motion: "fade" },
        "button.primary.root.rest": { motion: "none" },
      }),
      context,
    ).ok,
  ).toBe(true);
  // The duration may come from another layer of the cascade; one error per variant, not per state.
  const missing = validateDesignSystem(
    moving({
      "button.*.root.rest": { padding: "space.1", motion: "fade" },
      "button.primary.root.rest": { transitionDuration: "motion.1" },
    }),
    context,
  );
  expect(missing.ok).toBe(false);
  if (!missing.ok)
    expect(missing.errors.map((error) => error.pointer)).toEqual(["/recipes/button.default.root.rest/motion"]);
});

const denseCatalog: Catalog = {
  ...catalog,
  vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact", "dense"] },
};
const denseContext = { catalog: denseCatalog, registry: {} };

test("design_system_naming_an_undeclared_density_is_unknown_name", () => {
  const result = validateDesignSystem(
    { ...system, densities: { tiny: { values: { "space.1": { kind: "spacing", value: { value: 2, unit: "px" } } } } } },
    denseContext,
  );
  expect(result.ok).toBe(false);
  if (!result.ok)
    expect(result.errors).toContainEqual(expect.objectContaining({ kind: "unknown-name", pointer: "/densities/tiny" }));
  // A catalog without `vocabulary.densities` rejects any density name as `unknown-name`.
  rejects(
    {
      ...system,
      densities: { compact: { values: { "space.1": { kind: "spacing", value: { value: 2, unit: "px" } } } } },
    },
    "unknown-name",
    "/densities/compact",
  );
});

test("density_overlay_rejects_a_value_of_the_wrong_kind", () => {
  const wrongVocabularyKind = validateDesignSystem(
    { ...system, densities: { compact: { values: { "space.1": { kind: "opacity", value: 0.5 } } } } },
    denseContext,
  );
  expect(wrongVocabularyKind.ok).toBe(false);
  if (!wrongVocabularyKind.ok)
    expect(wrongVocabularyKind.errors).toContainEqual(
      expect.objectContaining({ kind: "unknown-name", pointer: "/densities/compact/values/space.1" }),
    );
  // A malformed literal value fails the same literal schema as top-level `values`.
  for (const bad of [
    { kind: "spacing", value: "4px" },
    { kind: "spacing", value: { value: -4, unit: "px" } },
    { kind: "colour", value: "#fff" },
  ]) {
    const result = validateDesignSystem(
      { ...system, densities: { compact: { values: { "space.1": bad } } } },
      denseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.kind).toBe("invalid-document");
  }
  // A literal colour inside a density recipe is rejected as `colour-outside-theme` (law 3).
  const literalColour = validateDesignSystem(
    { ...system, densities: { compact: { recipes: { "button.*.root.rest": { backgroundColor: "#fff" } } } } },
    denseContext,
  );
  expect(literalColour.ok).toBe(false);
  if (!literalColour.ok)
    expect(literalColour.errors).toContainEqual(
      expect.objectContaining({
        kind: "colour-outside-theme",
        pointer: "/densities/compact/recipes/button.*.root.rest/backgroundColor",
      }),
    );
});

test("density_overlays_reject_default_malformed_names_and_inherit", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  // Default density (index 0) cannot have an overlay.
  const onDefault = validateDesignSystem(
    {
      ...system,
      densities: { comfortable: { values: { "space.1": { kind: "spacing", value: { value: 6, unit: "px" } } } } },
    },
    denseContext,
  );
  expect(onDefault.ok).toBe(false);
  if (!onDefault.ok)
    expect(onDefault.errors).toContainEqual(
      expect.objectContaining({ kind: "invalid-document", pointer: "/densities/comfortable" }),
    );
  // Injection in density name is rejected as invalid-document.
  for (const badName of ["compact; color:red", "compact}", "url(x)", '"compact"', "/*x*/"]) {
    const bad = { ...system, densities: { [badName]: {} } };
    expect(validateDesignSystem(bad, denseContext).ok).toBe(false);
    expect(validate(bad)).toBe(false);
  }
  // Valid overlay + extends inheritance.
  const parent: DesignSystem = {
    ...system,
    id: "parent",
    densities: {
      compact: {
        values: { "space.1": { kind: "spacing", value: { value: 2, unit: "px" } } },
        recipes: { "button.*.root.rest": { padding: { value: 3, unit: "px" } } },
      },
    },
  };
  const child: DesignSystem = {
    ...system,
    id: "child",
    extends: "parent",
    values: {},
    recipes: {},
    densities: {
      compact: { recipes: { "button.primary.root.rest": { gap: "space.1" } } },
    },
  };
  expect(validate(parent)).toBe(true);
  expect(validate(child)).toBe(true);
  expect(validateDesignSystem(parent, denseContext).ok).toBe(true);
  expect(validateDesignSystem(child, { catalog: denseCatalog, registry: { parent } }).ok).toBe(true);
});

test("gradient_stop_rejects_a_literal_colour_and_css_text", async () => {
  const { designSystemCss } = await import("../css/index.ts");
  const { resolveRecipes } = await import("../index.ts");
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  const validGradient = {
    type: "linear" as const,
    angle: 135,
    stops: [
      { color: "ink", at: 0 },
      { color: { role: "focus", alpha: "opacity.subtle" }, at: 50 },
      { color: "none", at: 50 },
      { color: { role: "focus", alpha: 0.2 }, at: 100 },
    ],
  };
  const validDoc = {
    ...recipe({ backgroundGradient: validGradient }),
    values: { ...system.values, "opacity.subtle": { kind: "opacity" as const, value: 0.25 } },
  };
  expect(validateDesignSystem(validDoc, context).ok).toBe(true);
  expect(validate(validDoc)).toBe(true);
  const resolved = resolveRecipes(validDoc as DesignSystem, context);
  expect(resolved["button.default.root.rest"]?.backgroundGradient).toEqual({
    type: "linear",
    angle: 135,
    stops: [
      { color: "ink", at: 0 },
      { color: { role: "focus", alpha: 0.25 }, at: 50 },
      { color: "none", at: 50 },
      { color: { role: "focus", alpha: 0.2 }, at: 100 },
    ],
  });
  // Injection and literal colours in stops[].color are rejected and never reach CSS.
  for (const badColor of [
    "red",
    "#fff",
    "url(x)",
    "var(--x)",
    "ink; color: red",
    "ink}",
    '"ink"',
    "/*comment*/",
    { role: "#fff", alpha: 0.5 },
    { role: "none", alpha: 0.5 },
    { role: "url(x)", alpha: 0.5 },
  ]) {
    const doc = recipe({
      backgroundGradient: {
        type: "linear",
        angle: 90,
        stops: [
          { color: badColor, at: 0 },
          { color: "ink", at: 100 },
        ],
      },
    });
    const expectedPointer =
      typeof badColor === "object"
        ? "/recipes/button.*.root.rest/backgroundGradient/stops/0/color/role"
        : "/recipes/button.*.root.rest/backgroundGradient/stops/0/color";
    rejects(doc, "colour-outside-theme", expectedPointer);
    const projected = designSystemCss(doc as DesignSystem, context);
    expect(projected.ok).toBe(false);
  }
  // Raw gradient string and malformed shapes are rejected as invalid-document.
  for (const [bad, pointer] of [
    ["linear-gradient(red, blue)", "/recipes/button.*.root.rest/backgroundGradient"],
    ["space.1", "/recipes/button.*.root.rest/backgroundGradient"],
    [
      {
        type: "radial",
        angle: 0,
        stops: [
          { color: "ink", at: 0 },
          { color: "focus", at: 100 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/type",
    ],
    [
      {
        type: "linear",
        angle: -1,
        stops: [
          { color: "ink", at: 0 },
          { color: "focus", at: 100 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/angle",
    ],
    [
      {
        type: "linear",
        angle: 361,
        stops: [
          { color: "ink", at: 0 },
          { color: "focus", at: 100 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/angle",
    ],
    [
      { type: "linear", angle: 90, stops: [{ color: "ink", at: 0 }] },
      "/recipes/button.*.root.rest/backgroundGradient/stops",
    ],
    [
      {
        type: "linear",
        angle: 90,
        stops: Array.from({ length: 9 }, (_, i) => ({ color: "ink", at: i * 10 })),
      },
      "/recipes/button.*.root.rest/backgroundGradient/stops",
    ],
    [
      {
        type: "linear",
        angle: 90,
        stops: [
          { color: "ink", at: 60 },
          { color: "focus", at: 40 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/stops/1/at",
    ],
    [
      {
        type: "linear",
        angle: 90,
        stops: [
          { color: "ink", at: 0 },
          { color: "focus", at: 101 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/stops/1/at",
    ],
    [
      {
        type: "linear",
        angle: 90,
        extra: true,
        stops: [
          { color: "ink", at: 0 },
          { color: "focus", at: 100 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/extra",
    ],
    [
      {
        type: "linear",
        angle: 90,
        stops: [
          { color: "ink", at: 0, extra: true },
          { color: "focus", at: 100 },
        ],
      },
      "/recipes/button.*.root.rest/backgroundGradient/stops/0/extra",
    ],
  ] as const) {
    const doc = recipe({ backgroundGradient: bad });
    rejects(doc, "invalid-document", pointer);
    expect(designSystemCss(doc as DesignSystem, context).ok).toBe(false);
  }
  // Named opacity reference on a stop rejects unknown or wrong-kind names.
  rejects(
    recipe({
      backgroundGradient: {
        type: "linear",
        angle: 90,
        stops: [
          { color: { role: "ink", alpha: "missing" }, at: 0 },
          { color: "focus", at: 100 },
        ],
      },
    }),
    "unknown-name",
    "/recipes/button.*.root.rest/backgroundGradient/stops/0/color/alpha",
  );
  // Role aliases on axis overlays rewrite gradient stop roles while keeping `none` and `alpha` (R.5).
  const axisCatalog: Catalog = {
    ...catalog,
    vocabulary: { ...catalog.vocabulary, colourRoles: ["accent.fill", "status.critical.fill", "ink", "focus"] },
    definitions: [
      {
        ...catalog.definitions[0]!,
        props: obj({ tone: { type: "string", maxLength: 16, enum: ["accent", "critical"] } }),
        axes: { tone: { default: "accent" } },
      },
    ],
  };
  const axisSystem: DesignSystem = {
    ...system,
    recipes: {
      ...system.recipes,
      "button.*.root.rest": {
        padding: "space.1",
        backgroundGradient: {
          type: "linear",
          angle: 180,
          stops: [
            { color: "accent.fill", at: 0 },
            { color: "none", at: 50 },
            { color: { role: "accent.fill", alpha: 0.3 }, at: 100 },
          ],
        },
      },
      "button.tone:critical.root.rest": { roles: { accent: "status.critical" } },
    },
  };
  const aliased = resolveRecipes(axisSystem, { catalog: axisCatalog, registry: {} });
  expect(aliased["button.default__critical.root.rest"]?.backgroundGradient).toEqual({
    type: "linear",
    angle: 180,
    stops: [
      { color: "status.critical.fill", at: 0 },
      { color: "none", at: 50 },
      { color: { role: "status.critical.fill", alpha: 0.3 }, at: 100 },
    ],
  });
  // `alternate` validates as a library state and cannot be redeclared as an app state.
  expect(
    validateDesignSystem(
      { ...system, recipes: { ...system.recipes, "button.*.root.alternate": { backgroundColor: "focus" } } },
      context,
    ).ok,
  ).toBe(true);
});

const validMotion = {
  keyframes: [
    { at: 0, opacity: 0.4, translateX: { value: -2, unit: "px" as const } },
    { at: 50, opacity: 1, scale: 1.1, rotate: 180 },
    { at: 100, opacity: 0.4, translateY: { value: 2, unit: "px" as const }, rotate: 360 },
  ],
  duration: { value: 800, unit: "ms" as const },
  easing: [0.2, 0, 0, 1] as const,
  iterations: "infinite" as const,
};

test("motion_rejects_a_property_outside_the_closed_list", () => {
  const validate = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  const good = {
    ...system,
    values: {
      ...system.values,
      "duration.slow": { kind: "motion-duration" as const, value: { value: 800, unit: "ms" as const } },
      "easing.standard": { kind: "easing" as const, value: [0.2, 0, 0, 1] as const },
    },
    motions: {
      working: {
        ...validMotion,
        duration: "duration.slow",
        easing: "easing.standard",
      },
    },
    recipes: {
      ...system.recipes,
      "button.*.root.pending": { animation: "working" },
    },
  };
  expect(validateDesignSystem(good, context).ok).toBe(true);
  expect(validate(good)).toBe(true);
  // Disallowed colour, layout and CSS properties inside keyframes fail with invalid-document.
  for (const [field, value] of [
    ["background", "red"],
    ["color", "#fff"],
    ["width", { value: 10, unit: "px" }],
    ["padding", { value: 4, unit: "px" }],
    ["transform", "scale(2)"],
    ["animation", "working"],
  ] as const) {
    const doc = {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: [
            { at: 0, [field]: value },
            { at: 100, opacity: 1 },
          ],
        },
      },
    };
    rejects(doc, "invalid-document", `/motions/working/keyframes/0/${field}`);
  }
  // Extra fields on a motion definition itself are rejected.
  rejects(
    { ...system, motions: { working: { ...validMotion, delay: 100 } } },
    "invalid-document",
    "/motions/working/delay",
  );
  // Keyframe count bounds (2–8), start at 0, end at 100 and strictly increasing `at` (design K.1).
  rejects(
    { ...system, motions: { working: { ...validMotion, keyframes: [{ at: 0, opacity: 1 }] } } },
    "invalid-document",
    "/motions/working/keyframes",
  );
  rejects(
    {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: Array.from({ length: 9 }, (_, i) => ({ at: i * 10, opacity: 1 })),
        },
      },
    },
    "invalid-document",
    "/motions/working/keyframes",
  );
  rejects(
    {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: [
            { at: 10, opacity: 0.4 },
            { at: 100, opacity: 1 },
          ],
        },
      },
    },
    "invalid-document",
    "/motions/working/keyframes/0/at",
  );
  rejects(
    {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: [
            { at: 0, opacity: 0.4 },
            { at: 90, opacity: 1 },
          ],
        },
      },
    },
    "invalid-document",
    "/motions/working/keyframes/1/at",
  );
  rejects(
    {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: [
            { at: 0, opacity: 0.4 },
            { at: 50, opacity: 0.8 },
            { at: 50, opacity: 0.9 },
            { at: 100, opacity: 1 },
          ],
        },
      },
    },
    "invalid-document",
    "/motions/working/keyframes/2/at",
  );
  rejects(
    {
      ...system,
      motions: {
        working: {
          ...validMotion,
          keyframes: [
            { at: 0, opacity: 0.4 },
            { at: 60, opacity: 0.8 },
            { at: 40, opacity: 0.9 },
            { at: 100, opacity: 1 },
          ],
        },
      },
    },
    "invalid-document",
    "/motions/working/keyframes/2/at",
  );
  // At most 16 motions in a single document and across `extends`.
  const seventeen = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${i}`, validMotion]));
  rejects({ ...system, motions: seventeen }, "invalid-document", "/motions");
  const parent = {
    ...system,
    id: "parent",
    motions: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i}`, validMotion])),
  };
  const child = {
    ...system,
    id: "child",
    extends: "parent",
    motions: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`c${i}`, validMotion])),
  };
  const over = validateDesignSystem(child, { catalog, registry: { parent: parent as DesignSystem } });
  expect(over.ok).toBe(false);
  if (!over.ok)
    expect(over.errors).toContainEqual(expect.objectContaining({ kind: "invalid-document", pointer: "/motions" }));
});

test("motion_name_and_values_never_reach_css_as_text", async () => {
  const { designSystemCss } = await import("../css/index.ts");
  // Injection strings in motion names and recipe `animation` are rejected and never reach CSS.
  for (const badName of [
    "working; color: red",
    "working}",
    "url(x)",
    "var(--x)",
    '"working"',
    "/*comment*/",
    "1working",
    "bad-name",
    "bad.name",
    "a".repeat(33),
  ]) {
    const doc = { ...system, motions: { [badName]: validMotion } };
    expect(validateDesignSystem(doc, context).ok).toBe(false);
    expect(designSystemCss(doc as DesignSystem, context).ok).toBe(false);
    const rec = { ...system, recipes: { ...system.recipes, "button.*.root.pending": { animation: badName } } };
    expect(validateDesignSystem(rec, context).ok).toBe(false);
    expect(designSystemCss(rec as DesignSystem, context).ok).toBe(false);
  }
  // Injection strings and out-of-range values in every motion field fail validation and never reach CSS.
  for (const badMotion of [
    { ...validMotion, keyframes: [{ at: "0; color:red" }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, opacity: "1; color:red" }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, opacity: 1.5 }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, opacity: -0.1 }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, translateX: "10px; color:red" }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, translateX: { value: 10, unit: "vh" } }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, translateY: { value: 20000, unit: "px" } }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, scale: "2; color:red" }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, scale: 4.1 }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, scale: -0.1 }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, rotate: "90deg; color:red" }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, rotate: 361 }, { at: 100 }] },
    { ...validMotion, keyframes: [{ at: 0, rotate: -361 }, { at: 100 }] },
    { ...validMotion, duration: "200ms; color:red" },
    { ...validMotion, duration: { value: 60001, unit: "ms" } },
    { ...validMotion, easing: "linear; color:red" },
    { ...validMotion, easing: [2, 0, 0, 1] },
    { ...validMotion, iterations: "infinite; color:red" },
    { ...validMotion, iterations: "forever" },
    { ...validMotion, iterations: 0 },
    { ...validMotion, iterations: 17 },
    { ...validMotion, iterations: 1.5 },
  ]) {
    const doc = {
      ...system,
      motions: { working: badMotion },
      recipes: { ...system.recipes, "button.*.root.pending": { animation: "working" } },
    };
    const checked = validateDesignSystem(doc, context);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errors[0]?.kind).toBe("invalid-document");
    expect(designSystemCss(doc as DesignSystem, context).ok).toBe(false);
  }
  // Even a valid motion name never appears in the projected CSS: `@keyframes` uses a generated digest name.
  const doc: DesignSystem = {
    ...system,
    motions: { secretWorkingName: validMotion },
    recipes: { ...system.recipes, "button.*.root.pending": { animation: "secretWorkingName" } },
  };
  const projected = designSystemCss(doc, context);
  expect(projected.ok).toBe(true);
  if (projected.ok) {
    expect(projected.value).not.toContain("secretWorkingName");
    expect(projected.value).toMatch(/@keyframes lf_k_[0-9a-f]{8}_0\{/);
  }
});

test("recipe_naming_an_undeclared_motion_is_unknown_name", () => {
  rejects(
    { ...system, recipes: { ...system.recipes, "button.*.root.pending": { animation: "missing" } } },
    "unknown-name",
    "/recipes/button.*.root.pending/animation",
  );
  // Unknown or wrong-kind duration/easing references inside a motion fail with unknown-name.
  rejects(
    { ...system, motions: { working: { ...validMotion, duration: "space.1" } } },
    "unknown-name",
    "/motions/working/duration",
  );
  rejects(
    { ...system, motions: { working: { ...validMotion, easing: "missing.ease" } } },
    "unknown-name",
    "/motions/working/easing",
  );
  // `extends` merges motions by name, child wins, and child recipes can reference parent motions (K.3).
  const parent: DesignSystem = {
    ...system,
    id: "parent",
    motions: {
      pulse: validMotion,
      spin: {
        keyframes: [
          { at: 0, rotate: 0 },
          { at: 100, rotate: 360 },
        ],
        duration: { value: 600, unit: "ms" },
        easing: [0, 0, 1, 1],
        iterations: "infinite",
      },
    },
  };
  const child: DesignSystem = {
    ...system,
    id: "child",
    extends: "parent",
    motions: {
      pulse: {
        keyframes: [
          { at: 0, opacity: 0.2 },
          { at: 100, opacity: 1 },
        ],
        duration: { value: 300, unit: "ms" },
        easing: [0.4, 0, 0.2, 1],
        iterations: 3,
      },
    },
    recipes: {
      ...system.recipes,
      "button.*.root.pending": { animation: "spin" },
      "button.*.label.pending": { animation: "pulse" },
    },
  };
  expect(validateDesignSystem(child, { catalog, registry: { parent } }).ok).toBe(true);
});

test("animation_with_preset_motion_on_root_rest_is_rejected", () => {
  // Same root rest recipe setting both `motion` (other than `none`) and `animation` is rejected (K.4).
  rejects(
    {
      ...system,
      motions: { working: validMotion },
      recipes: {
        ...system.recipes,
        "button.default.root.rest": {
          padding: "space.1",
          transitionDuration: { value: 200, unit: "ms" },
          motion: "fade",
          animation: "working",
        },
      },
    },
    "invalid-document",
    "/recipes/button.default.root.rest/animation",
  );
  // Cascaded across wildcard (`motion`) and variant (`animation`) is also rejected.
  rejects(
    {
      ...system,
      motions: { working: validMotion },
      recipes: {
        ...system.recipes,
        "button.*.root.rest": {
          padding: "space.1",
          transitionDuration: { value: 200, unit: "ms" },
          motion: "fade-move",
        },
        "button.default.root.rest": { animation: "working" },
      },
    },
    "invalid-document",
    "/recipes/button.default.root.rest/animation",
  );
  // `motion: "none"` with `animation` on root rest is allowed.
  expect(
    validateDesignSystem(
      {
        ...system,
        motions: { working: validMotion },
        recipes: {
          ...system.recipes,
          "button.default.root.rest": { padding: "space.1", motion: "none", animation: "working" },
        },
      },
      context,
    ).ok,
  ).toBe(true);
  // Preset `motion` on root rest with `animation` on a non-rest state or non-root slot is allowed.
  expect(
    validateDesignSystem(
      {
        ...system,
        motions: { working: validMotion },
        recipes: {
          ...system.recipes,
          "button.default.root.rest": {
            padding: "space.1",
            transitionDuration: { value: 200, unit: "ms" },
            motion: "fade",
          },
          "button.default.root.pending": { animation: "working" },
          "button.default.label.rest": { textColor: "ink", animation: "working" },
        },
      },
      context,
    ).ok,
  ).toBe(true);
});

test("compound_overlays_validate_against_schema_and_densities", async () => {
  const { designSystemCss } = await import("../css/index.ts");
  const schemaCheck = new Ajv2020({ strict: true, multipleOfPrecision: 8 }).compile(schemaDocument("design-system"));
  const axisCatalog: Catalog = {
    ...catalog,
    vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact"] },
    definitions: catalog.definitions.map((def) =>
      def.kind === "button"
        ? {
            ...def,
            props: {
              ...def.props,
              properties: {
                ...def.props.properties,
                emphasis: { type: "string", maxLength: 12, enum: ["solid", "ghost"] },
                intent: { type: "string", maxLength: 12, enum: ["neutral", "critical"] },
                size: { type: "string", maxLength: 12, enum: ["small", "large"] },
              },
            },
            axes: {
              emphasis: { default: "solid" },
              intent: { default: "neutral" },
              size: { default: "small" },
            },
          }
        : def,
    ),
  } as Catalog;
  const ctx = { catalog: axisCatalog, registry: {} };
  const doc = {
    ...system,
    recipes: {
      ...system.recipes,
      "button.emphasis:ghost+intent:critical.root.hover": { backgroundColor: { role: "focus", alpha: 0.12 } },
      "button.emphasis:ghost+intent:critical+size:large.root.rest": { padding: { value: 12, unit: "px" } },
    },
    densities: {
      compact: {
        recipes: {
          "button.emphasis:ghost+intent:critical.root.rest": { padding: { value: 2, unit: "px" } },
        },
      },
    },
  };
  expect(schemaCheck(doc)).toBe(true);
  expect(validateDesignSystem(doc, ctx).ok).toBe(true);
  const css = designSystemCss(doc as DesignSystem, ctx);
  expect(css.ok).toBe(true);
  if (css.ok) {
    expect(css.value).toContain('[data-lf-density="compact"]');
    expect(css.value).toContain("padding:2px");
    expect(css.value).toContain("padding:12px");
  }
  // 4-part compound key and CSS injection in key fail both JSON Schema and install validation.
  for (const badKey of [
    "button.emphasis:ghost+intent:critical+size:large+extra:x.root.rest",
    "button.emphasis:ghost+intent:critical;color:red.root.rest",
    "button.emphasis:ghost+intent:critical}.root.rest",
  ]) {
    const bad = { ...system, recipes: { ...system.recipes, [badKey]: { padding: "space.1" } } };
    expect(schemaCheck(bad)).toBe(false);
    const res = validateDesignSystem(bad, ctx);
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.errors).toContainEqual(
        expect.objectContaining({ kind: "invalid-document", pointer: `/recipes/${badKey}` }),
      );
  }
});

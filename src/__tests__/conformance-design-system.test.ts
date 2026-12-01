import { expect, test } from "bun:test";
import { ConformanceFailure, designSystemSuite } from "@arnilo/liveframe/conformance";
import { catalog } from "./fixtures/conformance/index.ts";
import certified from "./fixtures/proof/certified.design-system.json" with { type: "json" };
import certifiedTheme from "./fixtures/proof/certified.theme.json" with { type: "json" };
import rack from "./fixtures/proof/rack.design-system.json" with { type: "json" };
import rackTheme from "./fixtures/proof/rack.theme.json" with { type: "json" };

const input = { catalog, themes: [certifiedTheme, rackTheme], designSystems: [certified, rack] };
async function fails(name: string, overrides: Partial<Parameters<typeof designSystemSuite>[0]>) {
  const c = designSystemSuite({ ...input, ...overrides }).find((c) => c.name === name);
  if (!c) throw new Error(`Missing case ${name}`);
  try {
    await c.run();
    throw new Error("Mutant passed");
  } catch (error) {
    expect(error).toBeInstanceOf(ConformanceFailure);
    expect(error).toMatchObject({ rule: name });
    expect((error as ConformanceFailure).details.length).toBeGreaterThan(0);
    return error as ConformanceFailure;
  }
}

test("proof_styles_pass_the_design_system_suite", async () => {
  const cases = designSystemSuite(input);
  expect(cases.map((c) => c.name)).toEqual([
    "every_theme_installs",
    "every_design_system_installs",
    "every_theme_and_design_system_projects",
  ]);
  await Promise.all(cases.map((c) => c.run()));
  expect(designSystemSuite({ ...input, sheets: [] })).toHaveLength(4);
});

test("design_system_suite_catches_broken_styles", async () => {
  const colours = { ...rackTheme.colours };
  delete (colours as Record<string, unknown>)[catalog.vocabulary.colourRoles[0] ?? ""];
  const theme = await fails("every_theme_installs", { themes: [certifiedTheme, { ...rackTheme, colours }] });
  expect(theme.details).toContainEqual(expect.objectContaining({ kind: "unknown-name" }));
  const system = await fails("every_design_system_installs", { designSystems: [certified, { ...rack, recipes: {} }] });
  expect(system.details).toContainEqual(expect.objectContaining({ kind: "incomplete-design-system" }));
  await fails("every_design_system_installs", { designSystems: [{ ...certified, extends: "uninstalled" }] });
  await fails("every_design_system_installs", {
    designSystems: [
      { ...certified, recipes: { ...certified.recipes, "button.primary.root.rest": { textColor: "red" } } },
    ],
  });
  for (const overrides of [{ themes: [null] }, { designSystems: [null] }, { catalog: null }])
    await fails("every_theme_and_design_system_projects", overrides);
  await fails("every_theme_installs", { catalog: null });
  await fails("every_design_system_installs", { catalog: null });
});

test("design_system_suite_covers_extension_bearing_design_systems", async () => {
  const role = catalog.vocabulary.colourRoles[0] ?? "";
  const extended = { ...catalog, vocabulary: { ...catalog.vocabulary, extensions: { sheen: { type: "colour" } } } };
  const recipe = (extensions: unknown) => ({
    ...certified,
    recipes: {
      ...certified.recipes,
      "button.ghost.root.rest": { ...certified.recipes["button.ghost.root.rest"], extensions },
    },
  });
  const overrides = { catalog: extended, designSystems: [recipe({ sheen: role })] };
  for (const c of designSystemSuite({ ...input, ...overrides })) await c.run();
  // A literal colour is not a theme role, and an undeclared name is not in the catalog.
  const literal = await fails("every_design_system_installs", {
    ...overrides,
    designSystems: [recipe({ sheen: "#fff" })],
  });
  expect(literal.details).toContainEqual(expect.objectContaining({ kind: "colour-outside-theme" }));
  const unknown = await fails("every_design_system_installs", {
    ...overrides,
    designSystems: [recipe({ glint: role })],
  });
  expect(unknown.details).toContainEqual(expect.objectContaining({ kind: "unknown-name" }));
});

test("design_system_suite_resolves_inheritance_from_the_whole_registry", async () => {
  const child = { ...certified, id: "child", extends: certified.id, values: {}, recipes: {} };
  for (const c of designSystemSuite({ ...input, designSystems: [child, certified] })) await c.run();
  await fails("every_design_system_installs", { designSystems: [child] });
});

test("app_sheet_case_rejects_literal_colours_and_names_the_declaration", async () => {
  for (const declaration of [
    "color: #f00",
    "background: red",
    "border: 1px solid rebeccapurple",
    "outline-color: CanvasText",
    "fill: RGB(0 0 0)",
    "stroke: hsl(0 0% 0%)",
    "box-shadow: 0 0 1px blue",
    "filter: drop-shadow(0 0 1px green)",
    "background-image: linear-gradient(red, blue)",
    "text-decoration: underline orange",
    "scrollbar-color: ButtonText Canvas",
    "--brand: magenta",
    "color: var(--lf-c-ink, red)",
    "c\\6flor: r\\65 d",
    "COLOR/**/:/**/RED !important",
    "-webkit-text-fill-color: yellow",
    "-webkit-filter: drop-shadow(0 0 1px red)",
  ]) {
    const failure = await fails("app_sheets_set_no_colour", {
      sheets: [".ok { display: flex }", `.bad { ${declaration} }`],
    });
    expect(failure.details.join(" ")).toContain("sheets[1]");
  }
});

test("app_sheet_case_allows_structure_and_theme_colour_references", async () => {
  const sheets = [
    `
    /* color: red */
    .red { display: grid; gap: 4px; border: 1px solid; border-radius: 2px;
      background: transparent; color: var(--lf-c-text__primary); outline: none;
      border-color: currentColor; content: "red; color: blue";
      background-image: url("red.png"); color-scheme: light dark;
      box-shadow: 0 0 1px var(--lf-c-ink);
      color: light-dark(var(--lf-c-ink), var(--lf-c-red)); }
  `,
  ];
  for (const c of designSystemSuite({ ...input, sheets })) await c.run();
});

test("conformance_theme_contrast_case_checks_every_installed_theme", async () => {
  const colours = { ...rackTheme.colours, "text.primary": rackTheme.colours["surface.base"] };
  const failure = await fails("every_theme_installs", { themes: [certifiedTheme, { ...rackTheme, colours }] });
  expect(failure.details).toContainEqual(
    expect.objectContaining({ kind: "insufficient-contrast", message: expect.stringContaining("text.primary") }),
  );
});

test("suite_without_contrast_option_is_unchanged", async () => {
  expect(designSystemSuite(input).map((c) => c.name)).toEqual([
    "every_theme_installs",
    "every_design_system_installs",
    "every_theme_and_design_system_projects",
  ]);
  await Promise.all(designSystemSuite(input).map((c) => c.run()));
});

test("suite_with_contrast_option_fails_on_finding", async () => {
  // The proof systems report three real findings, so opting in fails on the first of them.
  const cases = designSystemSuite({ ...input, contrast: true });
  expect(cases.map((c) => c.name)).toContain("every_recipe_pair_meets_contrast");
  const failure = await (async () => {
    const c = cases.find((entry) => entry.name === "every_recipe_pair_meets_contrast");
    if (!c) throw new Error("Missing audit case");
    try {
      await c.run();
      return undefined;
    } catch (error) {
      return error as ConformanceFailure;
    }
  })();
  expect(failure).toBeInstanceOf(ConformanceFailure);
  expect(failure?.spec).toBe("§6.5");
  expect(failure?.details).toContainEqual(
    expect.stringMatching(/button.primary.root.rest: accent.fill on accent.fill is 1/),
  );

  // A raised threshold turns a passing pair into a finding without touching installation.
  const strict = designSystemSuite({ ...input, contrast: { minimums: { text: 21.5 } } });
  const raised = strict.find((entry) => entry.name === "every_recipe_pair_meets_contrast");
  await expect(raised?.run()).rejects.toBeInstanceOf(ConformanceFailure);
});

test("design_system_suite_checks_motion_values", async () => {
  const motion = (value: unknown) => ({
    ...certified,
    recipes: {
      ...certified.recipes,
      "text.default.root.rest": {
        ...certified.recipes["text.default.root.rest"],
        transitionDuration: "motion.fast",
        motion: value,
      },
    },
  });
  const cases = designSystemSuite({ ...input, designSystems: [motion("fade-move"), rack] });
  await Promise.all(cases.map((c) => c.run()));
  const failure = await fails("every_design_system_installs", { designSystems: [motion("slide")] });
  expect(failure.details).toContainEqual(
    expect.objectContaining({ kind: "invalid-document", pointer: "/recipes/text.default.root.rest/motion" }),
  );
});

test("design_system_suite_covers_density_overlays", async () => {
  const denseCatalog = {
    ...catalog,
    vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact", "dense"] },
  };
  const denseCertified = {
    ...certified,
    densities: {
      compact: {
        values: { "space.2": { kind: "spacing", value: { value: 2, unit: "px" } } },
        recipes: { "button.primary.root.rest": { paddingY: { value: 4, unit: "px" } } },
      },
    },
  };
  // Both a system with overlays and one leaving densities uncovered pass.
  const cases = designSystemSuite({ ...input, catalog: denseCatalog, designSystems: [denseCertified, rack] });
  await Promise.all(cases.map((c) => c.run()));
  const failure = await fails("every_design_system_installs", {
    catalog: denseCatalog,
    designSystems: [{ ...certified, densities: { unknown: {} } }],
  });
  expect(failure.details).toContainEqual(
    expect.objectContaining({ kind: "unknown-name", pointer: "/densities/unknown" }),
  );
});

test("design_system_suite_covers_gradients_and_alternate", async () => {
  const withGradient = {
    ...certified,
    recipes: {
      ...certified.recipes,
      "button.primary.root.rest": {
        ...certified.recipes["button.primary.root.rest"],
        backgroundGradient: {
          type: "linear",
          angle: 135,
          stops: [
            { color: "surface.base", at: 0 },
            { color: { role: "accent.primary", alpha: 0.2 }, at: 100 },
          ],
        },
      },
      "button.primary.root.alternate": { backgroundColor: "surface.hover" },
    },
  };
  await Promise.all(designSystemSuite({ ...input, designSystems: [withGradient, rack] }).map((c) => c.run()));
  // A literal colour inside a gradient stop is rejected at install.
  const bad = await fails("every_design_system_installs", {
    designSystems: [
      {
        ...certified,
        recipes: {
          ...certified.recipes,
          "button.primary.root.rest": {
            ...certified.recipes["button.primary.root.rest"],
            backgroundGradient: {
              type: "linear",
              angle: 90,
              stops: [
                { color: "red", at: 0 },
                { color: "surface.base", at: 100 },
              ],
            },
          },
        },
      },
    ],
  });
  expect(bad.details).toContainEqual(
    expect.objectContaining({
      kind: "colour-outside-theme",
      pointer: "/recipes/button.primary.root.rest/backgroundGradient/stops/0/color",
    }),
  );
  // A failing gradient stop in `contrast: true` names the recipe key and stop index.
  const contrastFail = await fails("every_recipe_pair_meets_contrast", {
    designSystems: [
      {
        ...certified,
        recipes: {
          ...certified.recipes,
          "text.default.root.rest": {
            ...certified.recipes["text.default.root.rest"],
            textColor: "text.primary",
            backgroundGradient: {
              type: "linear",
              angle: 90,
              stops: [
                { color: "surface.base", at: 0 },
                { color: "text.primary", at: 100 },
              ],
            },
          },
        },
      },
    ],
    contrast: true,
  });
  expect(contrastFail.details).toContainEqual(
    expect.stringMatching(/text\.default\.root\.rest \(stop 1\): text\.primary on text\.primary is 1/),
  );
});

test("design_system_suite_covers_named_motions", async () => {
  const withMotion = {
    ...certified,
    motions: {
      working: {
        keyframes: [
          { at: 0, opacity: 0.4 },
          { at: 100, opacity: 1 },
        ],
        duration: "motion.fast",
        easing: "expo-out",
        iterations: "infinite",
      },
      unused: {
        keyframes: [
          { at: 0, rotate: 0 },
          { at: 100, rotate: 360 },
        ],
        duration: { value: 500, unit: "ms" },
        easing: [0, 0, 1, 1],
        iterations: 1,
      },
    },
    recipes: {
      ...certified.recipes,
      "button.primary.root.pending": { animation: "working" },
    },
  };
  await Promise.all(designSystemSuite({ ...input, designSystems: [withMotion, rack] }).map((c) => c.run()));
  // A disallowed keyframe property fails `every_design_system_installs`.
  const bad = await fails("every_design_system_installs", {
    designSystems: [
      {
        ...certified,
        motions: {
          working: {
            keyframes: [
              { at: 0, background: "red" },
              { at: 100, opacity: 1 },
            ],
            duration: "motion.fast",
            easing: "expo-out",
            iterations: "infinite",
          },
        },
      },
    ],
  });
  expect(bad.details).toContainEqual(
    expect.objectContaining({
      kind: "invalid-document",
      pointer: "/motions/working/keyframes/0/background",
    }),
  );
  // A recipe naming an undeclared motion fails `every_design_system_installs`.
  const missing = await fails("every_design_system_installs", {
    designSystems: [
      {
        ...certified,
        recipes: {
          ...certified.recipes,
          "button.primary.root.pending": { animation: "missing" },
        },
      },
    ],
  });
  expect(missing.details).toContainEqual(
    expect.objectContaining({
      kind: "unknown-name",
      pointer: "/recipes/button.primary.root.pending/animation",
    }),
  );
});

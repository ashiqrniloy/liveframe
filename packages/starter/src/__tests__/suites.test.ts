import { describe, expect, test } from "bun:test";
import { type Catalog, compileValidator, validateDesignSystem } from "@arnilo/liveframe";
import { catalogSuite, designSystemSuite } from "@arnilo/liveframe/conformance";
import { rendererSuite } from "@arnilo/liveframe/conformance/react";
import { catalog, catalogV2 } from "../catalog.ts";
import { designSystem } from "../design-system.ts";
import { implementationsV2 } from "../implementations.tsx";
import { primitiveCss } from "../styles.ts";
import { themes } from "../themes.ts";
import { fixtures } from "./browser-fixtures.ts";
import { capabilities, examples, manifest, pageOptions, serverExamples } from "./host.ts";

function register(name: string, cases: { name: string; run(): Promise<void>; timeout?: number | undefined }[]) {
  describe(name, () => {
    for (const c of cases) test(c.name, c.run, c.timeout);
  });
}

register(
  "starter_passes_catalog_suite",
  catalogSuite({ catalog, capabilities, manifest, examples, published: catalog }),
);
register(
  "starter_passes_design_system_suite_with_contrast",
  designSystemSuite({ catalog, themes, designSystems: [designSystem], sheets: [primitiveCss], contrast: true }),
);
register("starter_passes_renderer_server_suite", rendererSuite({ ...pageOptions, examples: serverExamples }));

// Plan 051 T7: the suites above draw the 0.5 kinds, and the browser suite has the fixtures their cases need.
test("starter_passes_every_suite_with_the_new_kinds", () => {
  const kinds = new Set<string>();
  const walk = (node: { kind: string; children?: readonly { kind: string }[] | undefined }): void => {
    kinds.add(node.kind);
    for (const child of node.children ?? []) walk(child);
  };
  for (const example of [...examples, ...serverExamples]) walk(example.root);
  for (const kind of ["dataTable", "meter", "upload"]) expect(kinds.has(kind)).toBe(true);
  expect(Object.keys(fixtures)).toEqual(expect.arrayContaining(["resources", "view", "upload", "selection"]));
  for (const key of ["dataTable.default.selected", "meter.default.invalid", "upload.default.focus"])
    expect(Object.hasOwn(fixtures.states, key)).toBe(true);
});

// docs/migration-0.4.md "Action needed": a 0.3.x design system for `starter.ui@1` lacks exactly these two.
test("design_system_without_the_0_4_additions_fails_with_the_two_documented_errors", () => {
  const values = { ...designSystem.values };
  delete values["size.row"];
  const recipes: Record<string, unknown> = { ...designSystem.recipes };
  delete recipes["scroll.*.viewport.focus"];
  const result = validateDesignSystem({ ...designSystem, values, recipes }, { catalog, registry: {} });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.errors.map((e) => [e.kind, e.pointer])).toEqual([
    ["unknown-name", "/values/size.row"],
    ["incomplete-design-system", "/recipes/scroll.default.root.focus"],
  ]);
});

// docs/migration-0.4.md "Action needed": the five 0.4 controls need a rest recipe per slot and a focus overlay each.
test("design_system_without_the_0_4_controls_fails_at_their_recipes", () => {
  const controls = ["radioGroup", "radio", "slider", "progress", "dateField"];
  const recipes = Object.fromEntries(
    Object.entries(designSystem.recipes).filter(([key]) => !controls.includes(key.slice(0, key.indexOf(".")))),
  );
  const result = validateDesignSystem({ ...designSystem, recipes }, { catalog, registry: {} });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  for (const error of result.errors) {
    expect(error.kind).toBe("incomplete-design-system");
    expect(controls).toContain(error.pointer.split("/")[2]?.split(".")[0] ?? "");
  }
  expect(result.errors.map((e) => e.pointer).slice(0, 3)).toEqual([
    "/recipes/radioGroup.default.root.rest",
    "/recipes/radioGroup.default.label.rest",
    "/recipes/radioGroup.default.root.focus",
  ]);
});

// docs/migration-0.4.md "Action needed": the five 0.4 content kinds need a rest recipe per slot; they raise nothing.
test("design_system_without_the_0_4_content_kinds_fails_at_their_rest_recipes", () => {
  const content = ["richText", "chart", "table", "tableRow", "tableCell"];
  const recipes = Object.fromEntries(
    Object.entries(designSystem.recipes).filter(([key]) => !content.includes(key.slice(0, key.indexOf(".")))),
  );
  const result = validateDesignSystem({ ...designSystem, recipes }, { catalog, registry: {} });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.errors.map((e) => [e.kind, e.pointer.replace(/^\/recipes\/|\.default|\.rest$/g, "")])).toEqual(
    [
      ...["root", "paragraph", "heading", "list", "item", "code", "link"].map((slot) => `richText.${slot}`),
      ...["root", "plot", "axis", "gridline", "series1", "series2", "series3", "series4", "legend"].map(
        (slot) => `chart.${slot}`,
      ),
      "table.root",
      "table.caption",
      "tableRow.root",
      "tableCell.root",
    ].map((key) => ["incomplete-design-system", key]),
  );
});

// docs/migration-0.5.md "Other changes to check": the 0.5 kinds need a rest recipe per slot, and the two that raise
// events a focus overlay.
test("design_system_without_the_0_5_kinds_fails_at_their_recipes", () => {
  const added = ["dataTable", "meter", "upload"];
  const recipes = Object.fromEntries(
    Object.entries(designSystem.recipes).filter(([key]) => !added.includes(key.slice(0, key.indexOf(".")))),
  );
  const result = validateDesignSystem({ ...designSystem, recipes }, { catalog, registry: {} });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  const slots = {
    dataTable: ["root", "viewport", "column", "resizer", "row", "cell", "check", "status"],
    meter: ["root", "label", "output", "track", "fill"],
    upload: ["root", "trigger", "hint", "status"],
  };
  const expected = [
    ...Object.entries(slots).flatMap(([kind, names]) => names.map((slot) => `/recipes/${kind}.default.${slot}.rest`)),
    "/recipes/dataTable.default.root.focus",
    "/recipes/upload.default.root.focus",
  ];
  expect(result.errors.every((error) => error.kind === "incomplete-design-system")).toBe(true);
  expect(result.errors.map((error) => error.pointer).sort()).toEqual(expected.sort());
});

// starter.ui@2 (decision-logs/2026-11-24-2209-release-0-5-0-scope.md): the same kinds, narrower props.
const v2 = <T extends { catalogId: string }>(document: T): T => ({ ...document, catalogId: catalogV2.catalogId });
const manifestV2 = v2(manifest);
register(
  "starter_v2_passes_catalog_suite",
  catalogSuite({
    catalog: catalogV2,
    capabilities,
    manifest: manifestV2,
    examples: examples.map(v2),
    published: catalogV2,
  }),
);
register(
  "starter_v2_passes_renderer_server_suite",
  rendererSuite({
    ...pageOptions,
    catalog: catalogV2,
    implementations: implementationsV2,
    manifest: manifestV2,
    examples: serverExamples.map(v2),
  }),
);

test("starter_image_src_follows_the_decision", () => {
  const image = (src: string) => ({ id: "root", kind: "image", props: { src, alt: "Logo" } });
  const verdicts = [catalog, catalogV2].map((target) => {
    const validator = compileValidator({
      catalog: target,
      capabilities,
      manifest: { ...manifest, catalogId: target.catalogId },
    });
    const check = (src: string) =>
      validator.validateTree({
        format: "liveframe/1",
        catalogId: target.catalogId,
        surfaceId: "s",
        revision: 1,
        root: image(src),
      });
    return {
      https: check("https://cdn.example.com/logo.png"),
      relative: check("/logo.png").ok,
    };
  });
  const [v1, v2Result] = verdicts;
  expect(v1).toMatchObject({ https: { ok: true }, relative: true });
  expect(v2Result?.relative).toBe(true);
  expect(v2Result?.https).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-prop", pointer: "/root/props/src", expected: "a relative reference" }],
  });
});

test("starter_v2_refuses_a_stray_radio_and_table_cell_v1_still_takes", () => {
  // `stray_radio_is_contained` (controls-browser) keeps holding for `starter.ui@1`; `@2` refuses the tree first.
  const strays = [
    { id: "root/stray", kind: "radio", props: { label: "Stray", value: "stray" } },
    { id: "root/cell", kind: "tableCell", props: {}, children: [] },
  ];
  const verdicts = [catalog, catalogV2].map((target) => {
    const validator = compileValidator({
      catalog: target,
      capabilities,
      manifest: { ...manifest, catalogId: target.catalogId },
    });
    return strays.map((stray) =>
      validator.validateTree({
        format: "liveframe/1",
        catalogId: target.catalogId,
        surfaceId: "s",
        revision: 1,
        root: { id: "root", kind: "stack", props: {}, children: [stray] },
      }),
    );
  });
  expect(verdicts[0]?.map((result) => result.ok)).toEqual([true, true]);
  expect(verdicts[1]).toMatchObject([
    {
      ok: false,
      errors: [{ kind: "invalid-children", pointer: "/root/children/0", expected: "a child of radioGroup" }],
    },
    { ok: false, errors: [{ kind: "invalid-children", pointer: "/root/children/0", expected: "a child of tableRow" }] },
  ]);
});

test("starter_v2_differs_from_v1_only_by_its_listed_narrowings", () => {
  const icon = { type: "string", maxLength: 128, icon: true };
  const narrowings: Record<string, { props?: Record<string, unknown>; parents?: string[] }> = {
    image: { props: { src: { type: "string", maxLength: 2048, url: { schemes: [], relative: true } } } },
    icon: { props: { name: icon } },
    button: { props: { icon } },
    menuItem: { props: { icon } },
    radio: { parents: ["radioGroup"] },
    tableRow: { parents: ["table"] },
    tableCell: { parents: ["tableRow"] },
  };
  const expected = structuredClone(catalog) as { -readonly [K in keyof Catalog]: Catalog[K] };
  expected.catalogId = catalogV2.catalogId;
  // The declared icon set (plan 048 Task 9): the names the starter's glyphs draw.
  Object.assign(expected.vocabulary, { icons: catalogV2.vocabulary.icons });
  for (const [kind, { props, parents }] of Object.entries(narrowings)) {
    const definition = expected.definitions.find((entry) => entry.kind === kind);
    if (!definition) throw new Error(`No ${kind} in starter.ui@1`);
    if (props) Object.assign((definition.props as { properties: Record<string, unknown> }).properties, props);
    if (parents) Object.assign(definition, { parents });
  }
  expect(catalogV2).toEqual(expected as Catalog);
  expect(catalog.catalogId).toBe("starter.ui@1");
});

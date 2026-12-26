import { expect, test } from "bun:test";
import { baseCss, styleDeclarations, surfaceAttributes } from "../css/index.ts";
import { styleProps } from "../formats/fixed.ts";
import type { Catalog, UiTree } from "../index.ts";

const plain: Catalog = await Bun.file(new URL("./fixtures/proof/catalog.json", import.meta.url)).json();
const catalog: Catalog = { ...plain, vocabulary: { ...plain.vocabulary, layers: ["layer.base", "layer.pinned"] } };
const space = catalog.vocabulary.space[0]!;
const cases = {
  padding: [space, "padding", "var(--lf-v-space_0)"],
  paddingX: [space, "paddingInline", "var(--lf-v-space_0)"],
  paddingY: [space, "paddingBlock", "var(--lf-v-space_0)"],
  paddingTop: [space, "paddingTop", "var(--lf-v-space_0)"],
  paddingRight: [space, "paddingInlineEnd", "var(--lf-v-space_0)"],
  paddingBottom: [space, "paddingBottom", "var(--lf-v-space_0)"],
  paddingLeft: [space, "paddingInlineStart", "var(--lf-v-space_0)"],
  margin: [space, "margin", "var(--lf-v-space_0)"],
  marginX: [space, "marginInline", "var(--lf-v-space_0)"],
  marginY: [space, "marginBlock", "var(--lf-v-space_0)"],
  marginTop: [space, "marginTop", "var(--lf-v-space_0)"],
  marginRight: [space, "marginInlineEnd", "var(--lf-v-space_0)"],
  marginBottom: [space, "marginBottom", "var(--lf-v-space_0)"],
  marginLeft: [space, "marginInlineStart", "var(--lf-v-space_0)"],
  gap: [space, "gap", "var(--lf-v-space_0)"],
  direction: ["horizontal", "flexDirection", "row"],
  align: ["end", "alignItems", "end"],
  justify: ["between", "justifyContent", "space-between"],
  wrap: ["wrap", "flexWrap", "wrap"],
  width: ["fill", "width", "100%"],
  height: ["fit", "height", "fit-content"],
  minWidth: ["12ch", "minWidth", "12ch"],
  maxWidth: ["90%", "maxWidth", "90%"],
  minHeight: ["8ch", "minHeight", "8ch"],
  maxHeight: ["fill", "maxHeight", "100%"],
  grow: [1, "flexGrow", "1"],
  shrink: [0, "flexShrink", "0"],
  basis: [12, "flexBasis", "12px"],
  columns: [["2fr", space], "gridTemplateColumns", "minmax(0, 2fr) var(--lf-v-space_0)"],
  rows: [["1fr"], "gridTemplateRows", "minmax(0, 1fr)"],
  area: [["head head", "main side"], "gridTemplateAreas", '"head head" "main side"'],
  placeArea: ["main", "gridArea", "main"],
  columnSpan: [2, "gridColumn", "span 2"],
  rowSpan: [3, "gridRow", "span 3"],
  surface: ["surface.base", "backgroundColor", "var(--lf-c-surface_base)"],
  fill: [
    catalog.vocabulary.fillableRoles[0]!,
    "backgroundColor",
    `var(--lf-c-${catalog.vocabulary.fillableRoles[0]!.replaceAll(".", "_")})`,
  ],
  radius: ["full", "borderRadius", "9999px"],
  position: ["sticky", "position", "sticky"],
  insetTop: [space, "top", "var(--lf-v-space_0)"],
  insetBottom: [space, "bottom", "var(--lf-v-space_0)"],
  insetLeft: [space, "insetInlineStart", "var(--lf-v-space_0)"],
  insetRight: [space, "insetInlineEnd", "var(--lf-v-space_0)"],
  layer: ["layer.pinned", "zIndex", "2"],
  overflow: ["clip", "overflow", "clip"],
  container: ["inline", "containerType", "inline-size"],
  deferOffscreen: ["size.rail", "containIntrinsicBlockSize", "auto var(--lf-v-size_rail)"],
  textAlign: ["start", "textAlign", "start"],
  textStyle: [
    catalog.vocabulary.typographyRoles[0]!,
    "fontSize",
    `var(--lf-t-${catalog.vocabulary.typographyRoles[0]!.replaceAll(".", "_")}__fontSize)`,
  ],
  tone: ["muted", "color", `var(--lf-c-${catalog.vocabulary.tones.muted!.replaceAll(".", "_")})`],
} satisfies Record<(typeof styleProps)[number], readonly [unknown, string, string]>;

/** What a plain value is written as where that differs from the sheet's property: longhands, each with its value. */
const [blockStart, blockEnd, inlineStart, inlineEnd] = ["BlockStart", "BlockEnd", "InlineStart", "InlineEnd"];
const sidesOf = { "": [blockStart, blockEnd, inlineStart, inlineEnd], X: [inlineStart, inlineEnd] } as const;
const inline: Partial<Record<(typeof styleProps)[number], Record<string, string>>> = {
  ...Object.fromEntries(
    ["padding", "margin"].flatMap((name) =>
      Object.entries({ ...sidesOf, Y: [blockStart, blockEnd], Top: [blockStart], Bottom: [blockEnd] }).map(
        ([suffix, sides]) => [
          name + suffix,
          Object.fromEntries(sides.map((side) => [name + side, "var(--lf-v-space_0)"])),
        ],
      ),
    ),
  ),
  placeArea: { gridRowStart: "main", gridColumnStart: "main", gridRowEnd: "main", gridColumnEnd: "main" },
  columnSpan: { gridColumnStart: "span 2", gridColumnEnd: "auto" },
  rowSpan: { gridRowStart: "span 3", gridRowEnd: "auto" },
};

test("every_style_prop_maps", () => {
  for (const prop of styleProps) {
    const [value, property, expected] = cases[prop];
    const result = styleDeclarations({ [prop]: value }, catalog);
    if (inline[prop]) expect(result.style).toEqual(inline[prop]);
    else expect(result.style[property]).toBe(expected);
    const responsive = styleDeclarations({ [prop]: { base: value } }, catalog);
    expect(responsive.style[`--lf-r-${prop}__base__${property}`]).toBe(expected);
    expect(responsive.classes).toContain(`lf_r_${prop}`);
  }
  expect(styleDeclarations({ fill: cases.fill[0] }, catalog).classes).toEqual(["lf_fill"]);
});

/** The longhands a style key sets in horizontal left-to-right text; a key that is no known shorthand is one. */
function longhands(key: string): string[] {
  const four = /^(padding|margin)$/.exec(key);
  if (four) return ["Top", "Right", "Bottom", "Left"].map((side) => key + side);
  const logical = /^(padding|margin|inset)(Inline|Block)(Start|End)?$/.exec(key);
  if (logical) {
    const [, name, axis, end] = logical;
    const [start, last] = axis === "Inline" ? ["Left", "Right"] : ["Top", "Bottom"];
    return [...(end === "End" ? [] : [start]), ...(end === "Start" ? [] : [last])].map((side) => name + side);
  }
  if (/^(top|right|bottom|left)$/.test(key)) return [`inset${key[0]?.toUpperCase()}${key.slice(1)}`];
  if (key === "gridArea") return ["gridRow", "gridColumn"].flatMap(longhands);
  if (key === "gridRow" || key === "gridColumn") return [`${key}Start`, `${key}End`];
  return [key];
}

test("no_two_inline_style_props_overlap", () => {
  const writers = new Map<string, Set<string>>();
  for (const prop of styleProps)
    for (const key of Object.keys(styleDeclarations({ [prop]: cases[prop][0] }, catalog).style))
      for (const longhand of longhands(key)) writers.set(longhand, (writers.get(longhand) ?? new Set()).add(key));
  expect([...writers].filter(([, keys]) => keys.size > 1).map(([side, keys]) => [side, ...keys])).toEqual([]);
  // The reading above sees a shorthand beside its longhand, and a physical side beside a logical one.
  expect(longhands("padding")).toContain(longhands("paddingBlockStart")[0] as string);
  expect(longhands("paddingBlockStart")).toEqual(["paddingTop"]);
  expect(longhands("insetInlineStart")).toEqual(longhands("left"));
});

test("the_later_of_two_plain_style_props_wins", () => {
  const [a, b] = ["var(--lf-v-space_1)", "var(--lf-v-space_2)"];
  expect(styleDeclarations({ padding: "space.1", paddingTop: "space.2" }, catalog).style).toEqual({
    paddingBlockStart: b,
    paddingBlockEnd: a,
    paddingInlineStart: a,
    paddingInlineEnd: a,
  });
  expect(styleDeclarations({ paddingTop: "space.2", padding: "space.1" }, catalog).style.paddingBlockStart).toBe(a);
  expect(styleDeclarations({ placeArea: "main", columnSpan: 2 }, catalog).style).toEqual({
    gridRowStart: "main",
    gridColumnStart: "span 2",
    gridRowEnd: "main",
    gridColumnEnd: "auto",
  });
});

test("defer_offscreen_projects_content_visibility", () => {
  expect(styleDeclarations({ deferOffscreen: "space.7" }, catalog).style).toEqual({
    contentVisibility: "auto",
    containIntrinsicBlockSize: "auto var(--lf-v-space_7)",
  });
  const responsive = styleDeclarations({ deferOffscreen: { base: "space.7", "bp.md": "size.rail" } }, catalog);
  expect(responsive.classes).toEqual(["lf_r_deferOffscreen"]);
  expect(responsive.style).toMatchObject({
    "--lf-r-deferOffscreen__base__contentVisibility": "auto",
    "--lf-r-deferOffscreen__bp_md__containIntrinsicBlockSize": "auto var(--lf-v-size_rail)",
  });
  for (const value of ["90px", "size.missing", "fill", 7])
    expect(() => styleDeclarations({ deferOffscreen: value }, catalog)).toThrow();
});

test("tones_come_from_the_vocabulary", () => {
  const custom = { ...catalog, vocabulary: { ...catalog.vocabulary, tones: { custom: "text.foil" } } };
  expect(styleDeclarations({ tone: "custom" }, custom).style).toEqual({ color: "var(--lf-c-text_foil)" });
});

test("invalid_styles_fail_without_emitting_css", () => {
  for (const input of [
    { color: "red" },
    { padding: "13px" },
    { columns: ["fit"] },
    { tone: "unknown" },
    { width: "101%" },
    { minHeight: "13px" },
    { maxHeight: "101%" },
    { grow: -1 },
    { gap: { base: space, unknown: space } },
    { gap: { "bp.sm": space } },
    { fill: "surface.base" },
    { area: ["</style>"] },
    { constructor: "red" },
  ]) {
    expect(() => styleDeclarations(input, catalog)).toThrow();
  }
});

test("container_only_for_responsive_trees", () => {
  const root = { id: "root", kind: "box", props: {} };
  const args = {
    theme: { id: "theme", version: "1" },
    designSystem: { id: "system", version: "2" },
    tree: { root } as UiTree,
  };
  expect(surfaceAttributes(args)).toEqual({
    class: "lf_surface",
    "data-lf-theme": "theme@1",
    "data-lf-ds": "system@2",
  });
  expect(
    surfaceAttributes({
      ...args,
      tree: { ...args.tree, root: { ...root, children: [{ ...root, id: "child", style: { gap: { base: space } } }] } },
    }).class,
  ).toBe("lf_surface lf_container");
  expect(
    surfaceAttributes({ ...args, tree: { ...args.tree, root: { ...root, style: { columns: ["1fr"] } } } }).class,
  ).toBe("lf_surface");
});

test("value_forms_and_colour_authority", () => {
  for (const [value, expected] of [
    ["space.2", "var(--lf-v-space_2)"],
    ["size.rail", "var(--lf-v-size_rail)"],
    ["100%", "100%"],
    ["0ch", "0ch"],
    ["fit", "fit-content"],
    ["fill", "100%"],
  ]) {
    expect(styleDeclarations({ width: value }, catalog).style.width).toBe(expected);
  }
  for (const [prop, names] of [
    ["surface", catalog.vocabulary.surfaceRoles],
    ["fill", catalog.vocabulary.fillableRoles],
    ["tone", Object.keys(catalog.vocabulary.tones)],
  ] as const) {
    for (const name of names) {
      const role = prop === "tone" ? catalog.vocabulary.tones[name]! : name;
      const expected = `var(--lf-c-${role.replaceAll(".", "_")})`;
      expect(Object.values(styleDeclarations({ [prop]: name }, catalog).style)).toEqual([expected]);
      expect(Object.values(styleDeclarations({ [prop]: { base: name, "bp.sm": name } }, catalog).style)).toEqual([
        expected,
        expected,
      ]);
    }
  }
  expect(styleDeclarations({ radius: catalog.vocabulary.radius[0] }, catalog).style.borderRadius).toBe(
    `var(--lf-v-${catalog.vocabulary.radius[0]!.replaceAll(".", "_")})`,
  );
  expect(
    Object.keys(styleDeclarations({ textStyle: catalog.vocabulary.typographyRoles[0] }, catalog).style),
  ).toHaveLength(8);
  for (const [value, expected] of [
    ["around", "space-around"],
    ["evenly", "space-evenly"],
    ["start", "start"],
    ["end", "end"],
    ["center", "center"],
  ])
    expect(styleDeclarations({ justify: value }, catalog).style.justifyContent).toBe(expected);
  expect(styleDeclarations({ direction: "vertical" }, catalog).style.flexDirection).toBe("column");
});

const thrown = (input: Record<string, unknown>, on: Catalog = catalog) => {
  try {
    styleDeclarations(input, on);
  } catch (error) {
    return (error as { errors: readonly { kind: string; pointer: string }[] }).errors;
  }
  throw new Error(`Accepted ${JSON.stringify(input)}`);
};

test("position_relative_and_inline_insets_validate_and_project", () => {
  expect(
    styleDeclarations({ position: "relative", insetLeft: "space.2", insetRight: "space.0" }, catalog).style,
  ).toEqual({ position: "relative", insetInlineStart: "var(--lf-v-space_2)", insetInlineEnd: "var(--lf-v-space_0)" });
  for (const value of ["absolute", "fixed", "size.rail", "4px"]) {
    expect(thrown({ position: value })[0]?.pointer).toBe("/style/position");
    expect(thrown({ insetLeft: value })[0]?.pointer).toBe("/style/insetLeft");
  }
});

test("layer_rejects_an_undeclared_name", () => {
  expect(styleDeclarations({ layer: "layer.base" }, catalog).style).toEqual({ zIndex: "1" });
  expect(styleDeclarations({ layer: { base: "layer.base", "bp.md": "layer.pinned" } }, catalog).style).toMatchObject({
    "--lf-r-layer__base__zIndex": "1",
    "--lf-r-layer__bp_md__zIndex": "2",
  });
  for (const value of ["layer.top", "2", 2, "layer.base; color:red", "var(--x)"])
    expect(thrown({ layer: value })).toMatchObject([{ kind: "invalid-prop", pointer: "/style/layer" }]);
  // Without a declared ladder no name is valid.
  expect(thrown({ layer: "layer.base" }, plain)).toMatchObject([{ kind: "invalid-prop", pointer: "/style/layer" }]);
});

test("overflow_rejects_values_outside_the_enum", () => {
  expect(styleDeclarations({ overflow: "visible" }, catalog).style).toEqual({ overflow: "visible" });
  for (const value of ["scroll; color:red", "hidden", "auto", "scroll", "clip}", "url(x)", "/*clip*/", '"clip"'])
    expect(thrown({ overflow: value })).toMatchObject([{ kind: "invalid-prop", pointer: "/style/overflow" }]);
});

test("a_catalog_without_layers_projects_the_same_bytes", () => {
  const style = { position: "sticky", insetTop: "space.0", width: "fill", padding: { base: "space.1" } };
  expect(styleDeclarations(style, plain)).toEqual(styleDeclarations(style, catalog));
  const base = baseCss(plain);
  if (!base.ok) throw new Error("base sheet");
  expect(base.value).not.toContain("isolation");
});

test("isolation_applies_only_when_layers_are_declared", () => {
  const [without, withLayers] = [baseCss(plain), baseCss(catalog)];
  if (!without.ok || !withLayers.ok) throw new Error("base sheet");
  const rule = ":where([data-lf-ds]).lf_surface{isolation:isolate}";
  expect(withLayers.value.split("\n").filter((line) => line !== rule)).toEqual(without.value.split("\n"));
  expect(withLayers.value).toContain(rule);
});

test("place_area_rejects_a_name_outside_the_pattern", () => {
  for (const name of ["main", "side_1-a", "a".repeat(64)])
    expect(styleDeclarations({ placeArea: name }, catalog).style).toEqual({
      gridRowStart: name,
      gridColumnStart: name,
      gridRowEnd: name,
      gridColumnEnd: name,
    });
  expect(styleDeclarations({ placeArea: { base: "main", "bp.md": "side" } }, catalog).style).toMatchObject({
    "--lf-r-placeArea__base__gridArea": "main",
    "--lf-r-placeArea__bp_md__gridArea": "side",
  });
  for (const value of [
    "a / span 99",
    "",
    ".",
    "1main",
    "a".repeat(65),
    "auto",
    "Auto",
    "span",
    "SPAN",
    "inherit",
    "initial",
    "unset",
    "revert",
    "revert-layer",
    "Revert-Layer",
    "default",
    "main; color:red",
    "main}",
    "url(x)",
    "var(--x)",
    '"main"',
    "/*main*/",
    2,
  ])
    expect(thrown({ placeArea: value })).toMatchObject([{ kind: "invalid-prop", pointer: "/style/placeArea" }]);
});

test("column_span_rejects_zero_fractions_and_thirteen", () => {
  expect(styleDeclarations({ columnSpan: 1, rowSpan: 12 }, catalog).style).toEqual({
    gridColumnStart: "span 1",
    gridColumnEnd: "auto",
    gridRowStart: "span 12",
    gridRowEnd: "auto",
  });
  expect(styleDeclarations({ columnSpan: { base: 1, "bp.md": 2 } }, catalog).style).toMatchObject({
    "--lf-r-columnSpan__base__gridColumn": "span 1",
    "--lf-r-columnSpan__bp_md__gridColumn": "span 2",
  });
  for (const prop of ["columnSpan", "rowSpan"] as const) {
    for (const value of [0, -1, 1.5, 13, Number.NaN, Number.POSITIVE_INFINITY, "2", "span 2; color:red"])
      expect(thrown({ [prop]: value })).toMatchObject([{ kind: "invalid-prop", pointer: `/style/${prop}` }]);
  }
});

test("basis_number_keeps_px_and_basis_token_projects_a_variable", () => {
  expect(styleDeclarations({ basis: 0 }, catalog).style).toEqual({ flexBasis: "0px" });
  expect(styleDeclarations({ basis: 80 }, catalog).style).toEqual({ flexBasis: "80px" });
  expect(styleDeclarations({ basis: "size.rail" }, catalog).style).toEqual({ flexBasis: "var(--lf-v-size_rail)" });
  expect(styleDeclarations({ basis: "space.2" }, catalog).style).toEqual({ flexBasis: "var(--lf-v-space_2)" });
  expect(styleDeclarations({ basis: "fill" }, catalog).style).toEqual({ flexBasis: "100%" });
  expect(styleDeclarations({ basis: "24ch" }, catalog).style).toEqual({ flexBasis: "24ch" });
  expect(styleDeclarations({ basis: "50%" }, catalog).style).toEqual({ flexBasis: "50%" });
  expect(styleDeclarations({ basis: { base: "fill", "bp.md": "size.rail" } }, catalog).style).toMatchObject({
    "--lf-r-basis__base__flexBasis": "100%",
    "--lf-r-basis__bp_md__flexBasis": "var(--lf-v-size_rail)",
  });
  for (const value of [
    "fit",
    "1fr",
    240,
    101,
    -1,
    "101%",
    "101ch",
    "space.missing",
    "24px",
    "10%; color:red",
    "var(--x)",
    "url(x)",
  ])
    expect(thrown({ basis: value })).toMatchObject([{ kind: "invalid-prop", pointer: "/style/basis" }]);
});

test("container_style_prop_projects_and_rejects_invalid_values", () => {
  expect(styleDeclarations({ container: "inline" }, catalog)).toEqual({
    style: { containerType: "inline-size", containerName: "lf" },
    classes: ["lf_query"],
  });
  expect(styleDeclarations({ container: "none" }, catalog)).toEqual({
    style: { containerType: "normal", containerName: "none" },
    classes: ["lf_query"],
  });
  const responsive = styleDeclarations({ container: { base: "none", "bp.sm": "inline" } }, catalog);
  expect(responsive.classes).toEqual(["lf_query", "lf_r_container"]);
  expect(responsive.style).toEqual({
    "--lf-r-container__base__containerType": "normal",
    "--lf-r-container__base__containerName": "none",
    "--lf-r-container__bp_sm__containerType": "inline-size",
    "--lf-r-container__bp_sm__containerName": "lf",
  });
  for (const value of ["size", "inline-size", "lf", "inline; color:red", "inline}", "url(x)", "var(--x)", '"inline"'])
    expect(thrown({ container: value })).toMatchObject([{ kind: "invalid-prop", pointer: "/style/container" }]);
});

test("surface_attributes_checks_density_name_grammar", () => {
  const args = {
    theme: { id: "theme", version: "1" },
    designSystem: { id: "system", version: "2" },
    tree: { root: { id: "root", kind: "box", props: {} } } as UiTree,
  };
  expect(surfaceAttributes(args)).not.toHaveProperty("data-lf-density");
  expect(surfaceAttributes({ ...args, density: "compact" })).toEqual({
    class: "lf_surface",
    "data-lf-theme": "theme@1",
    "data-lf-ds": "system@2",
    "data-lf-density": "compact",
  });
  for (const density of ["", "Compact", "compact; color:red", 'compact" onclick="x', "a".repeat(65), "1dense"])
    expect(() => surfaceAttributes({ ...args, density })).toThrow();
});

import { expect, test } from "bun:test";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import axes from "../../conformance/corpus/catalog/docs/axes.json" with { type: "json" };
import { createAuthoring } from "../authoring/index.ts";
import { formats } from "../formats/registry.ts";
import { resolveStructure } from "../formats/structure.ts";
import { type Catalog, classifyCatalogChange, type StructureEntry, validateCatalog } from "../index.ts";
import { generate, generateDigest, generateElementsSchema, generateTemplateSchema } from "../sdk/gen.ts";
import { structureCatalog } from "./fixtures/structure.ts";
import { packageOptions } from "./fixtures/widgets/drafts.ts";

const key = "button.*.root.rest";
const table = (structure: unknown) => ({ ...axes, structure }) as unknown as Catalog;
const errors = (structure: unknown) => {
  const result = validateCatalog(table(structure));
  return result.ok ? [] : result.errors.map(({ kind, pointer }) => ({ kind, pointer }));
};

/** Every word with every form the decision lists; the three edges stand beside `place`. */
const sizes = ["0px", "1.5rem", "2em", "50%", "90vw", "90vh", "fit", "fill"];
const accepted: Record<string, readonly unknown[]> = {
  arrange: ["row", "column", "grid", "flow", "text"],
  hug: [true],
  align: ["start", "center", "end", "stretch", "baseline"],
  justify: ["start", "center", "end", "between", "around", "evenly"],
  wrap: ["wrap", "nowrap"],
  textAlign: ["start", "center", "end"],
  width: [...sizes, "value"],
  height: [...sizes, "value"],
  minWidth: sizes,
  maxWidth: sizes,
  minHeight: sizes,
  maxHeight: sizes,
  columns: [["1px"], ["1rem", "2em", "1fr", "0.5fr", "fit"], Array(12).fill("1fr")],
  rows: [["fit"]],
  spanColumns: [1, 12, "all"],
  spanRows: [1, 12, "all"],
  grow: [0, 0.5, 100],
  shrink: [0, 100],
  basis: ["0px", "240px"],
  place: ["over", "pinned"],
  top: ["0px", "50%", "value"],
  right: ["0px", "value"],
  bottom: ["0px", "value"],
  left: ["0px", "value"],
  holds: [true],
  lines: ["one", "cut"],
  overflow: ["visible", "clip", "scroll", "scrollX"],
  bar: [false],
  cover: [true],
  balance: [true],
  marginTop: ["space.1"],
  marginBottom: ["space.1"],
};

test("structure_accepts_every_word_of_the_decision", () => {
  const entry = Object.values(formats.catalog.properties.structure.patternProperties)[0];
  expect(Object.keys(entry?.properties ?? {}).sort()).toEqual(Object.keys(accepted).sort());
  for (const [word, values] of Object.entries(accepted))
    for (const value of values)
      expect({ word, value, errors: errors({ [key]: { place: "over", [word]: value } }) }).toEqual({
        word,
        value,
        errors: [],
      });
});

test("structure_refuses_each_malformed_entry_at_its_pointer", () => {
  const bad: [word: string, value: unknown, at?: string][] = [
    ...["padding", "gap", "color", "zIndex", "display", "style", "className"].map((word): [string, unknown] => [
      word,
      "8px",
    ]),
    ...Object.keys(accepted).map((word): [string, unknown] => [word, null]),
    ...[
      "1px;background:url(x)",
      "1px}*{color:red",
      "url(x)",
      "calc(1px + 2px)",
      "var(--x)",
      "</style>",
      "1px /**/",
      "1px\n",
      " 1px",
      "-1px",
      "+1px",
      "1e3px",
      "01px",
      ".5rem",
      "1.23456px",
      "10000px",
      "1000rem",
      "1000%",
      "1pt",
      "1fr",
      "0",
      "auto",
      "space.1",
      12,
      ["1px"],
    ].map((value): [string, unknown] => ["width", value]),
    ["minWidth", "value"],
    ["top", "fill"],
    ["left", "fit"],
    ["basis", "1rem"],
    ["arrange", "inline"],
    ["arrange", "Row"],
    ["hug", false],
    ["bar", true],
    ["cover", false],
    ["spanColumns", 0],
    ["spanColumns", 13],
    ["spanRows", 1.5],
    ["spanRows", "2"],
    ["grow", -1],
    ["shrink", 101],
    ["columns", []],
    ["columns", Array(13).fill("1fr")],
    ["columns", "1fr"],
    ["columns", ["minmax(0,1fr)"], "/0"],
    ["columns", ["1fr", "50%"], "/1"],
    ["rows", ["100fr"], "/0"],
    ["marginTop", "8px"],
    ["marginTop", "size.1"],
  ];
  for (const [word, value, inside = ""] of bad)
    expect({ word, value, errors: errors({ [key]: { place: "over", [word]: value } }) }).toEqual({
      word,
      value,
      errors: [{ kind: "invalid-document", pointer: `/structure/${key}/${word}${inside}` }],
    });
  expect(errors({ [key]: {} })).toEqual([{ kind: "invalid-document", pointer: `/structure/${key}` }]);
  expect(errors({ [key]: null })).toEqual([{ kind: "invalid-document", pointer: `/structure/${key}` }]);
  expect(errors(null)).toEqual([{ kind: "invalid-document", pointer: "/structure" }]);
  for (const malformed of ["button", "button.*.root", "button.*.root.rest.x", "Button.*.root.rest", "__proto__"])
    expect(errors(JSON.parse(`{"${malformed}":{"arrange":"row"}}`))).toHaveLength(1);

  for (const unknown of [
    "link.*.root.rest",
    "button.danger.root.rest",
    "button.*.icon.rest",
    "button.*.root.lifted",
    "button.size:small.root.rest",
    "button.tone:loud.root.rest",
    "constructor.*.root.rest",
  ])
    expect(errors({ [unknown]: { arrange: "row" } })).toEqual([
      { kind: "unknown-name", pointer: `/structure/${unknown}` },
    ]);
  expect(errors({ "button.tone:neutral+tone:critical.root.rest": { arrange: "row" } })).toEqual([
    { kind: "invalid-document", pointer: "/structure/button.tone:neutral+tone:critical.root.rest" },
  ]);
  expect(errors({ [key]: { marginBottom: "space.9" } })).toEqual([
    { kind: "unknown-name", pointer: `/structure/${key}/marginBottom` },
  ]);
});

test("an_edge_needs_place_on_every_part_it_reaches", () => {
  const over: StructureEntry = { place: "over" };
  // Placed at rest: a state, a variant or an axis overlay may move it.
  expect(errors({ [key]: over, "button.ghost.root.open": { right: "0px" } })).toEqual([]);
  expect(errors({ [key]: over, "button.tone:critical.root.rest": { left: "1px" } })).toEqual([]);
  // Placed by the same state only.
  expect(errors({ "button.*.root.open": { ...over, top: "0px" } })).toEqual([]);
  // Placed in one variant, one axis value or another state: some part it reaches is not placed.
  for (const place of ["button.ghost.root.rest", "button.tone:critical.root.rest", "button.*.root.selected"])
    expect(errors({ [place]: over, "button.*.root.open": { top: "0px", left: "0px" } })).toEqual([
      { kind: "invalid-document", pointer: "/structure/button.*.root.open/top" },
      { kind: "invalid-document", pointer: "/structure/button.*.root.open/left" },
    ]);
  // `cover` places nothing the edges could move.
  expect(errors({ [key]: { cover: true, top: "0px" } })).toHaveLength(1);
});

test("structure_cascade_follows_the_recipe_order", () => {
  const parts = resolveStructure(
    table({
      "button.tone:critical.root.rest": { minHeight: "3px", width: "3px" },
      "button.primary.root.rest": { minHeight: "2px", height: "2px" },
      [key]: { arrange: "row", minHeight: "1px", height: "1px", width: "1px" },
      "button.*.root.hover": { height: "4px", width: "4px" },
      "button.tone:critical.root.hover": { height: "5px" },
    }),
  );
  const part = (variant: string) => parts.find((entry) => entry.variant === variant);
  expect(parts.map((entry) => `${entry.kind}.${entry.variant}.${entry.slot}`)).toEqual([
    "button.primary__neutral.root",
    "button.primary__critical.root",
    "button.ghost__neutral.root",
    "button.ghost__critical.root",
  ]);
  expect(part("ghost__neutral")).toMatchObject({
    rest: { arrange: "row", minHeight: "1px", height: "1px", width: "1px" },
    states: { hover: { height: "4px", width: "4px" } },
  });
  expect(part("primary__critical")).toMatchObject({
    rest: { arrange: "row", minHeight: "3px", height: "2px", width: "3px" },
    states: { hover: { height: "5px", width: "4px" } },
  });

  const [button] = axes.definitions;
  const tone = button?.props.properties.tone;
  const two = {
    ...axes,
    definitions: [
      {
        ...button,
        props: { ...button?.props, properties: { ...button?.props.properties, size: tone } },
        axes: { tone: { default: "neutral" }, size: { default: "neutral" } },
      },
    ],
    structure: {
      "button.tone:critical+size:critical.root.rest": { width: "3px" },
      "button.size:critical.root.rest": { width: "2px", height: "2px" },
      "button.tone:critical.root.rest": { width: "1px", height: "1px" },
    },
  } as unknown as Catalog;
  expect(validateCatalog(two).ok).toBe(true);
  expect(resolveStructure(two).find((entry) => entry.variant === "ghost__critical__critical")?.rest).toEqual({
    width: "3px",
    height: "2px",
  });
});

test("structure_bounds", () => {
  const states = Object.fromEntries(
    Array.from({ length: 4097 }, (_, i) => [`button.*.root.s${i}`, { arrange: "row" }] as const),
  );
  expect(errors(states)).toEqual([{ kind: "invalid-document", pointer: "/structure" }]);
  expect(errors({ [key]: { width: "9999.9999px", height: "999.9999rem" } })).toEqual([]);
});

test("structure_change_is_minor", () => {
  const before = table({ [key]: { arrange: "row", hug: true }, "button.*.label.rest": { lines: "one" } });
  const reordered = table({ "button.*.label.rest": { lines: "one" }, [key]: { hug: true, arrange: "row" } });
  expect(classifyCatalogChange(before, reordered)).toEqual({ level: "none", reasons: [] });
  expect(classifyCatalogChange(axes as unknown as Catalog, table({}))).toEqual({ level: "none", reasons: [] });
  const after = table({ [key]: { arrange: "column", hug: true }, "button.*.root.open": { arrange: "grid" } });
  expect(classifyCatalogChange(before, after)).toEqual({
    level: "minor",
    reasons: [
      "structure button.*.label.rest removed",
      "structure button.*.root.open added",
      `structure ${key} changed`,
    ],
  });
  expect(classifyCatalogChange(before, axes as unknown as Catalog).level).toBe("minor");
});

test("generated_output_ignores_structure", async () => {
  const { structure: _table, ...rest } = packageOptions.catalog;
  const without: Catalog = rest;
  const withTable = { ...without, structure: { "stack.*.root.rest": { arrange: "column" } } } satisfies Catalog;
  expect(validateCatalog(withTable).ok).toBe(true);
  for (const output of [generate, generateDigest, generateElementsSchema, generateTemplateSchema])
    expect(output(withTable)).toBe(output(without));
  const listed = async (catalog: Catalog) => {
    const authoring = createAuthoring({ ...packageOptions, catalog, runner: inProcessRunner() });
    try {
      return JSON.stringify([await authoring.listPrimitives(), await authoring.listVocabulary()]);
    } finally {
      await authoring.close();
    }
  };
  expect(await listed(withTable)).toBe(await listed(without));
});

test("a_check_costs_what_the_table_says", () => {
  // Every kind, slot and variant is within its bound; expanding them took more than ten seconds of CPU.
  const catalog = structureCatalog();
  const [base] = catalog.definitions;
  if (!base) throw new Error("Missing definition");
  const names = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index}`);
  const slots = ["root", ...names("s", 15)];
  const definitions = names("k", 256).map((kind) => ({
    ...base,
    kind,
    variants: names("v", 256),
    defaultVariant: "v0",
    slots,
    events: {},
    children: [],
  }));
  const structure = Object.fromEntries(
    definitions.flatMap(({ kind }) =>
      slots.map((slot) => [
        `${kind}.*.${slot}.rest`,
        slot === "s0" ? { place: "over", top: "0px" } : { arrange: "row" },
      ]),
    ),
  );
  const large = JSON.parse(JSON.stringify({ ...catalog, definitions, structure }));
  const start = process.cpuUsage();
  const checked = validateCatalog(large);
  expect(checked.ok ? [] : checked.errors).toEqual([]);
  expect(process.cpuUsage(start).user / 1000).toBeLessThan(2000);
  // The variant no key names is still checked, and one that is named is checked on its own.
  const edge = { ...large, structure: { "k0.v3.root.rest": { place: "over" }, "k0.*.root.rest": { top: "0px" } } };
  expect(validateCatalog(edge)).toMatchObject({ ok: false, errors: [{ pointer: "/structure/k0.*.root.rest/top" }] });
});

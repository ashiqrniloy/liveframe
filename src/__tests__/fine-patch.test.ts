import { expect, test } from "bun:test";
import { applyPatch, compileValidator, diffTrees } from "@arnilo/liveframe";
import { canonicalJson } from "@arnilo/liveframe/pack";
import { Ajv2020 } from "ajv/dist/2020.js";
import capabilities from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifest from "../../conformance/corpus/common/manifest.json" with { type: "json" };
import proofCatalog from "../../conformance/corpus/common/proof-catalog.json" with { type: "json" };
import { schemaDocument } from "../formats/registry.ts";
import {
  type Catalog,
  type Json,
  type PatchOp,
  type Result,
  type TreePatch,
  type UiNode,
  type UiTree,
  validatePatched,
  validateTreePatch,
} from "../index.ts";

/** The proof catalog and a `plot` whose points live in `series[i].values`, as the starter `chart` keeps them. */
const plot = {
  kind: "plot",
  props: {
    type: "object",
    properties: {
      label: { type: "string", maxLength: 80 },
      series: {
        type: "array",
        maxItems: 4,
        items: {
          type: "object",
          properties: {
            name: { type: "string", maxLength: 40 },
            values: { type: "array", items: { type: "number" }, maxItems: 4 },
          },
          required: ["name", "values"],
          additionalProperties: false,
        },
      },
    },
    required: ["label", "series"],
    additionalProperties: false,
  },
  children: "none",
  events: {},
  variants: ["default"],
  slots: ["root"],
  styleProps: [],
  a11y: { role: "img", name: "label" },
  description: "A plot.",
  defaultVariant: "default",
};
const catalog = { ...proofCatalog, definitions: [...proofCatalog.definitions, plot] } as unknown as Catalog;
const validator = compileValidator({ catalog, capabilities, manifest });

const chart = (props: Json): UiNode => ({ id: "root/chart", kind: "plot", props: props as UiNode["props"] });
const points = { label: "Sales", series: [{ name: "a", values: [1, 2, 3] }] };
const tree = (props: Json = points, revision = 1): UiTree => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "s",
  revision,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [chart(props), { id: "root/t", kind: "text", props: { text: "t" } }],
  },
});
const base = tree();
const patch = (ops: readonly unknown[], from = base): TreePatch =>
  ({
    format: "liveframe/tree-patch/1",
    catalogId: from.catalogId,
    surfaceId: from.surfaceId,
    base: from.revision,
    revision: from.revision + 1,
    ops,
  }) as TreePatch;
function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const propsOf = (t: UiTree) => t.root.children?.[0]?.props;

test("prop_sets_and_deletes_one_member", () => {
  const before = JSON.stringify(base);
  const set = value(applyPatch(base, patch([{ op: "prop", id: "root/chart", path: "/series/0/name", value: "b" }])));
  expect(propsOf(set)).toEqual({ label: "Sales", series: [{ name: "b", values: [1, 2, 3] }] });
  // Siblings of the member keep their identity; the untouched node is shared.
  const [series] = (propsOf(set)?.series ?? []) as { values: unknown }[];
  expect(series?.values).toBe(points.series[0]?.values);
  expect(set.root.children?.[1]).toBe(base.root.children?.[1]);
  const deleted = value(applyPatch(base, patch([{ op: "prop", id: "root/chart", path: "/label" }])));
  expect(propsOf(deleted)).toEqual({ series: points.series });
  expect(propsOf(deleted)?.series).toBe(points.series);
  const added = value(applyPatch(base, patch([{ op: "prop", id: "root/chart", path: "/a~1b~0c", value: 1 }])));
  expect(propsOf(added)?.["a/b~c"]).toBe(1);
  const item = value(applyPatch(base, patch([{ op: "prop", id: "root/chart", path: "/series/0/values/1", value: 9 }])));
  expect(propsOf(item)).toEqual({ label: "Sales", series: [{ name: "a", values: [1, 9, 3] }] });
  expect(JSON.stringify(base)).toBe(before);
});

test("splice_inserts_and_removes_in_a_nested_array", () => {
  const path = "/series/0/values";
  const appended = value(
    applyPatch(base, patch([{ op: "splice", id: "root/chart", path, index: 3, remove: 0, items: [42] }])),
  );
  expect(propsOf(appended)).toEqual({ label: "Sales", series: [{ name: "a", values: [1, 2, 3, 42] }] });
  const replaced = value(
    applyPatch(base, patch([{ op: "splice", id: "root/chart", path, index: 0, remove: 2, items: [7, 8, 9] }])),
  );
  expect(propsOf(replaced)).toEqual({ label: "Sales", series: [{ name: "a", values: [7, 8, 9, 3] }] });
  const removed = value(applyPatch(base, patch([{ op: "splice", id: "root/chart", path, index: 1, remove: 2 }])));
  expect(propsOf(removed)).toEqual({ label: "Sales", series: [{ name: "a", values: [1] }] });
  expect(points.series[0]?.values).toEqual([1, 2, 3]);
});

test("insert_nodes_places_children_in_order", () => {
  const nodes = ["x", "y"].map((id) => ({ id: `root/${id}`, kind: "text", props: { text: id } }));
  const applied = value(applyPatch(base, patch([{ op: "insert", parent: "root", index: 1, nodes }])));
  expect(applied.root.children?.map((n) => n.id)).toEqual(["root/chart", "root/x", "root/y", "root/t"]);
  // The inserted nodes are indexed: a later operation finds them.
  const edited = value(
    applyPatch(
      base,
      patch([
        { op: "insert", parent: "root", index: 2, nodes },
        { op: "remove", id: "root/y" },
      ]),
    ),
  );
  expect(edited.root.children?.map((n) => n.id)).toEqual(["root/chart", "root/t", "root/x"]);
});

/** Every rejection the spec names for `prop`, `splice` and `insert` of `nodes`, each with its pointer. */
const rejections: readonly [string, unknown, string, string][] = [
  ["unknown node", { op: "prop", id: "root/none", path: "/label", value: "x" }, "not-found", "/ops/0/id"],
  [
    "unresolved pointer",
    { op: "prop", id: "root/chart", path: "/nope/x", value: 1 },
    "invalid-document",
    "/ops/0/path",
  ],
  ["delete of an absent member", { op: "prop", id: "root/chart", path: "/nope" }, "invalid-document", "/ops/0/path"],
  [
    "array index past the end",
    { op: "prop", id: "root/chart", path: "/series/1", value: 1 },
    "invalid-document",
    "/ops/0/path",
  ],
  [
    "leading-zero index",
    { op: "prop", id: "root/chart", path: "/series/00/name", value: "x" },
    "invalid-document",
    "/ops/0/path",
  ],
  ["delete of an array item", { op: "prop", id: "root/chart", path: "/series/0" }, "invalid-document", "/ops/0/path"],
  [
    "empty pointer: props itself",
    { op: "prop", id: "root/chart", path: "", value: {} },
    "invalid-document",
    "/ops/0/path",
  ],
  [
    "pointer without a leading slash",
    { op: "prop", id: "root/chart", path: "label", value: "x" },
    "invalid-document",
    "/ops/0/path",
  ],
  ["bad escape", { op: "prop", id: "root/chart", path: "/a~2", value: 1 }, "invalid-document", "/ops/0/path"],
  ["__proto__", { op: "prop", id: "root/chart", path: "/__proto__/x", value: 1 }, "invalid-document", "/ops/0/path"],
  ["constructor", { op: "prop", id: "root/chart", path: "/constructor", value: 1 }, "invalid-document", "/ops/0/path"],
  [
    "prototype",
    { op: "splice", id: "root/chart", path: "/series/0/prototype", index: 0, remove: 0 },
    "invalid-document",
    "/ops/0/path",
  ],
  [
    "nine segments",
    { op: "prop", id: "root/chart", path: "/a/b/c/d/e/f/g/h/i", value: 1 },
    "invalid-document",
    "/ops/0/path",
  ],
  [
    "splice of a non-array",
    { op: "splice", id: "root/chart", path: "/label", index: 0, remove: 0 },
    "invalid-document",
    "/ops/0/path",
  ],
  [
    "splice index past the end",
    { op: "splice", id: "root/chart", path: "/series", index: 2, remove: 0 },
    "invalid-document",
    "/ops/0/index",
  ],
  [
    "splice removes past the end",
    { op: "splice", id: "root/chart", path: "/series", index: 0, remove: 2 },
    "invalid-document",
    "/ops/0/remove",
  ],
  [
    "negative index",
    { op: "splice", id: "root/chart", path: "/series", index: -1, remove: 0 },
    "invalid-document",
    "/ops/0/index",
  ],
  [
    "items not an array",
    { op: "splice", id: "root/chart", path: "/series", index: 0, remove: 0, items: 1 },
    "invalid-document",
    "/ops/0",
  ],
  [
    "insert with node and nodes",
    { op: "insert", parent: "root", index: 0, node: base.root.children?.[1], nodes: [] },
    "invalid-document",
    "/ops/0",
  ],
  ["insert of no nodes", { op: "insert", parent: "root", index: 0, nodes: [] }, "invalid-document", "/ops/0"],
  [
    "insert of nodes past the children",
    { op: "insert", parent: "root", index: 3, nodes: [{ id: "root/x", kind: "text", props: { text: "x" } }] },
    "invalid-document",
    "/ops/0/index",
  ],
];

test("fine_ops_reject_each_malformed_case", () => {
  const before = JSON.stringify(base);
  for (const [name, op, kind, pointer] of rejections) {
    // A valid first operation proves the application is atomic.
    const doc = patch([op]);
    const result = applyPatch(base, doc);
    expect(result.ok, name).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.kind as string, name).toBe(kind);
      expect(result.errors[0]?.pointer.startsWith(pointer), `${name}: ${result.errors[0]?.pointer}`).toBe(true);
    }
    const shifted = applyPatch(base, patch([{ op: "prop", id: "root/chart", path: "/label", value: "x" }, op]));
    expect(shifted.ok, name).toBe(false);
    if (!shifted.ok)
      expect(shifted.errors[0]?.pointer.startsWith(pointer.replace("/ops/0", "/ops/1")), name).toBe(true);
  }
  expect(JSON.stringify(base)).toBe(before);
});

test("fine_ops_cannot_bypass_the_prop_schema", () => {
  const known = value(validator.validateTree(base));
  const cases = [
    // Past `maxItems`: applies structurally, and the result is rejected.
    { op: "splice", id: "root/chart", path: "/series/0/values", index: 3, remove: 0, items: [4, 5] },
    { op: "prop", id: "root/chart", path: "/series/0/values/0", value: "one" },
    { op: "prop", id: "root/chart", path: "/extra", value: 1 },
    { op: "prop", id: "root/chart", path: "/label" },
  ];
  for (const op of cases) {
    const applied = value(applyPatch(known, patch([op], known)));
    const whole = validator.validateTree(applied);
    expect(whole.ok, JSON.stringify(op)).toBe(false);
    expect(validatePatched(known, patch([op], known), validator)).toEqual(whole);
  }
});

test("validate_patched_equals_whole_validation_for_fine_ops", () => {
  const known = value(validator.validateTree(base));
  const nodes = [
    { id: "root/x", kind: "text", props: { text: "x" } },
    { id: "root/y", kind: "text", props: {} },
  ];
  for (const ops of [
    [{ op: "prop", id: "root/chart", path: "/label", value: "Revenue" }],
    [{ op: "splice", id: "root/chart", path: "/series/0/values", index: 3, remove: 0, items: [4] }],
    [{ op: "splice", id: "root/chart", path: "/series", index: 1, remove: 0, items: [{ name: "b", values: [] }] }],
    [{ op: "insert", parent: "root", index: 0, nodes: nodes.slice(0, 1) }],
    [{ op: "insert", parent: "root", index: 0, nodes }],
    [{ op: "insert", parent: "root", index: 0, nodes: [nodes[0], nodes[0]] }],
  ]) {
    const doc = patch(ops, known);
    expect(validatePatched(known, doc, validator), JSON.stringify(ops)).toEqual(
      validator.validateTree(value(applyPatch(known, doc))),
    );
  }
});

test("diff_trees_default_output_is_unchanged", () => {
  const next = tree({ label: "Sales", series: [{ name: "a", values: [1, 2, 3, 4] }] }, 2);
  const plain = value(diffTrees(base, next));
  expect(value(diffTrees(base, next, {}))).toEqual(plain);
  expect(value(diffTrees(base, next, { fine: false }))).toEqual(plain);
  expect(plain.ops.map((op) => op.op)).toEqual(["set"]);
  expect(value(diffTrees(base, next, { fine: true })).ops).toEqual([
    { op: "splice", id: "root/chart", path: "/series/0/values", index: 3, remove: 0, items: [4] },
  ]);
});

test("diff_trees_falls_back_to_set_when_fine_is_larger", () => {
  // Every member changes: the `prop` operations would repeat the node's id per member.
  const next = tree({ label: "Other", series: [{ name: "b", values: [9, 8, 7] }] }, 2);
  const fine = value(diffTrees(base, next, { fine: true }));
  expect(fine).toEqual(value(diffTrees(base, next)));
  // Anything but props changed: always `set`.
  const restyled: UiTree = { ...base, revision: 2, root: { ...base.root, variant: "other" } };
  expect(value(diffTrees(base, restyled, { fine: true })).ops.map((op) => op.op)).toEqual(["set"]);
  // A prototype key in a changed member is never named by a pointer.
  const hostile = JSON.parse('{"label":"Sales","series":[],"constructor":{"x":1}}');
  const changed = JSON.parse('{"label":"Sales","series":[],"constructor":{"x":2}}');
  expect(value(diffTrees(tree(hostile), tree(changed, 2), { fine: true })).ops.map((op) => op.op)).toEqual(["set"]);
});

test("diff_trees_fine_merges_adjacent_inserts", () => {
  const text = (id: string) => ({ id, kind: "text", props: { text: id } });
  const next: UiTree = {
    ...base,
    revision: 2,
    root: { ...base.root, children: [text("root/p"), text("root/q"), ...(base.root.children ?? []), text("root/z")] },
  };
  const ops = value(diffTrees(base, next, { fine: true })).ops;
  expect(ops).toEqual([
    { op: "insert", parent: "root", index: 0, nodes: [text("root/p"), text("root/q")] },
    { op: "insert", parent: "root", index: 4, node: text("root/z") },
  ]);
  expect(value(applyPatch(base, value(diffTrees(base, next, { fine: true }))))).toEqual(next);
});

/** A small seeded generator (mulberry32), so a failure names its seed. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random JSON value up to `depth` levels of containers. */
function json(next: () => number, depth: number): Json {
  const pick = next();
  if (depth <= 0 || pick < 0.4)
    return pick < 0.2 ? Math.floor(next() * 5) : (["a", "b", true, null][Math.floor(next() * 4)] as Json);
  if (pick < 0.7) return Array.from({ length: Math.floor(next() * 5) }, () => json(next, depth - 1));
  const keys = ["a", "b", "c/d", "e~f"].filter(() => next() < 0.5);
  return Object.fromEntries(keys.map((key) => [key, json(next, depth - 1)]));
}

/** `value` changed in a few places: members added, deleted or replaced, array runs spliced. */
function mutate(next: () => number, value: Json, depth: number): Json {
  if (value === null || typeof value !== "object" || next() < 0.15) return next() < 0.5 ? value : json(next, depth);
  if (Array.isArray(value)) {
    const copy = value.map((item) => (next() < 0.3 ? mutate(next, item, depth - 1) : item));
    const at = Math.floor(next() * (copy.length + 1));
    if (next() < 0.5)
      copy.splice(at, Math.floor(next() * 3), ...Array.from({ length: Math.floor(next() * 3) }, () => json(next, 1)));
    return copy;
  }
  const copy: Record<string, Json> = { ...(value as Record<string, Json>) };
  for (const key of Object.keys(copy)) if (next() < 0.3) copy[key] = mutate(next, copy[key] as Json, depth - 1);
  if (next() < 0.3) delete copy[Object.keys(copy)[0] ?? ""];
  if (next() < 0.3) copy[`k${Math.floor(next() * 3)}`] = json(next, 2);
  return copy;
}

test("diff_then_apply_round_trips_with_fine_ops", () => {
  let fine = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const next = random(seed);
    // Up to ten levels, past the eight segments a pointer may hold.
    const props = { p: json(next, 10), q: json(next, 3) } as Json;
    const prev = tree(props);
    const changed = mutate(next, props, 10);
    if (changed === null || typeof changed !== "object" || Array.isArray(changed)) continue;
    const after = tree(changed, 2);
    const diffed = value(diffTrees(prev, after, { fine: true }));
    expect(value(applyPatch(prev, diffed)), `seed ${seed}`).toEqual(after);
    expect(validateTreePatch(diffed).ok, `seed ${seed}`).toBe(true);
    const plain = value(diffTrees(prev, after));
    expect(JSON.stringify(diffed).length, `seed ${seed}`).toBeLessThanOrEqual(JSON.stringify(plain).length);
    if (diffed.ops.some((op) => op.op === "prop" || op.op === "splice")) fine++;
  }
  expect(fine).toBeGreaterThan(100);
});

test("tree_patch_schema_and_type_agree_on_fine_ops", () => {
  const validate = new Ajv2020({ strict: true }).compile(schemaDocument("tree-patch"));
  const ops: unknown[] = [
    ...rejections.map(([, op]) => op),
    { op: "prop", id: "root/chart", path: "/label", value: "x" },
    { op: "prop", id: "root/chart", path: "/label" },
    { op: "prop", id: "root/chart", path: "/a/b/c/d/e/f/g/h", value: [1, { a: null }] },
    { op: "prop", id: "root/chart", path: "/", value: 1 },
    { op: "prop", id: "root/chart", path: "/label", value: "x", extra: 1 },
    { op: "splice", id: "root/chart", path: "/series", index: 0, remove: 0, items: [] },
    { op: "splice", id: "root/chart", path: "/series", index: 0 },
    { op: "insert", parent: "root", index: 0, nodes: [{ id: "root/x", kind: "text", props: {} }] },
    { op: "insert", parent: "root", index: 0, nodes: [{ id: "root/x", kind: "text" }] },
  ];
  for (const op of ops) {
    const doc = patch([op]);
    expect(validateTreePatch(doc).ok, JSON.stringify(op)).toBe(validate(doc));
  }
});

type FineVector = {
  name: string;
  prev: UiTree;
  next?: UiTree;
  patch: TreePatch;
  error?: { kind: string; pointer: string };
};
const vectors: FineVector[] = await Bun.file(
  new URL(import.meta.resolve("@arnilo/liveframe/conformance/patch/fine.json")),
).json();

test("fine_vectors_through_public_exports", () => {
  const ops = new Set(
    vectors.flatMap(({ patch }) => patch.ops.map((op: PatchOp) => ("nodes" in op ? "nodes" : op.op))),
  );
  expect([...ops].sort()).toEqual(["nodes", "prop", "splice"]);
  for (const { name, prev, next, patch, error } of vectors) {
    if (error) {
      expect(applyPatch(prev, patch), name).toMatchObject({ ok: false, errors: [error] });
      continue;
    }
    expect(canonicalJson(value(diffTrees(prev, next as UiTree, { fine: true }))), name).toBe(canonicalJson(patch));
    expect(value(applyPatch(prev, patch)), name).toEqual(next as UiTree);
  }
});

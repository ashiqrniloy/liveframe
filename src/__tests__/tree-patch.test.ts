import { describe, expect, test } from "bun:test";
import { applyPatch, compileValidator, diffTrees } from "@arnilo/liveframe";
import { canonicalJson } from "@arnilo/liveframe/pack";
import { Ajv2020 } from "ajv/dist/2020.js";
import { schemaDocument } from "../formats/registry.ts";
import { type PatchOp, type Result, type TreePatch, type UiNode, type UiTree, validateTreePatch } from "../index.ts";
import { difference } from "../validate/difference.ts";
import { findNode } from "../validate/patch.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import proofCatalog from "./fixtures/proof/catalog.json" with { type: "json" };

const node = (id: string): UiNode => ({ id, kind: "text", props: { text: id } });
const base: UiTree = {
  format: "liveframe/1",
  catalogId: "test@1",
  surfaceId: "s",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children: [node("root/a"), node("root/b")] },
};
const patch = (ops: readonly PatchOp[] = []): TreePatch => ({
  format: "liveframe/tree-patch/1",
  catalogId: base.catalogId,
  surfaceId: base.surfaceId,
  base: 1,
  revision: 3,
  ops,
});
function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
function error(doc: unknown, kind: string, pointer: string, tree = base) {
  const result = applyPatch(tree, doc);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors[0]).toMatchObject({ kind, pointer });
}

test("apply_patch_applies_each_op_and_shares_untouched_subtrees", () => {
  const result = value(applyPatch(base, patch([{ op: "set", id: "root/a", kind: "text", props: { text: "new" } }])));
  expect(result.root.children?.[0]?.props).toEqual({ text: "new" });
  expect(result.root.children?.[1]).toBe(base.root.children?.[1]);
  expect(result.root).not.toBe(base.root);
  expect(result.revision).toBe(3);
  const ordered = value(
    applyPatch(
      base,
      patch([
        { op: "insert", parent: "root", index: 1, node: { ...node("root/c"), children: [node("root/c/d")] } },
        { op: "set", id: "root/c/d", kind: "text", props: { text: "inserted" } },
        { op: "move", id: "root/c", index: 0 },
        { op: "remove", id: "root/a" },
      ]),
    ),
  );
  expect(ordered.root.children?.map((n) => n.id)).toEqual(["root/c", "root/b"]);
  expect(ordered.root.children?.[0]?.children?.[0]?.props.text).toBe("inserted");
});

test("apply_patch_obeys_order_and_ownership", () => {
  const source = { ...base, root: { ...base.root, variant: "old", style: { gap: "space.1" }, events: {} } };
  const doc = patch([{ op: "set", id: "root", kind: "stack", props: {} }]);
  const before = JSON.stringify([source, doc]);
  const result = value(applyPatch(source, doc));
  expect(result.root).toEqual(base.root);
  expect(result.root.children).toBe(source.root.children);
  expect(JSON.stringify([source, doc])).toBe(before);
  for (const object of [source, source.root, doc, doc.ops, result.root]) expect(Object.isFrozen(object)).toBe(false);
  expect(value(applyPatch(base, patch())).root).toBe(base.root);
  const empty = value(
    applyPatch(
      base,
      patch([
        { op: "remove", id: "root/a" },
        { op: "remove", id: "root/b" },
      ]),
    ),
  );
  expect(Object.hasOwn(empty.root, "children")).toBe(false);
  expect(value(applyPatch(base, patch([{ op: "move", id: "root/a", index: 0 }]))).root).toBe(base.root);
  error(
    patch([
      { op: "remove", id: "root/a" },
      { op: "set", id: "root/a", kind: "text", props: {} },
    ]),
    "not-found",
    "/ops/1/id",
  );
  for (const op of [
    { op: "remove", id: "root" },
    { op: "move", id: "root", index: 0 },
  ] as const)
    error(patch([op]), "invalid-document", "/ops/0/id");
  for (const index of [-1, 1.5, 3, Number.MAX_SAFE_INTEGER + 1]) {
    error(patch([{ op: "insert", parent: "root", index, node: node("root/c") }]), "invalid-document", "/ops/0/index");
    error(patch([{ op: "move", id: "root/a", index }]), "invalid-document", "/ops/0/index");
  }
  expect(
    value(applyPatch(base, patch([{ op: "move", id: "root/a", index: 1 }]))).root.children?.map((n) => n.id),
  ).toEqual(["root/b", "root/a"]);
  error(
    patch([{ op: "insert", parent: "root/missing", index: 0, node: node("root/c") }]),
    "not-found",
    "/ops/0/parent",
  );
});

test("apply_patch_rejects_stale_base_and_is_all_or_nothing", () => {
  error({ ...patch(), surfaceId: "other" }, "stale-patch", "/surfaceId");
  error({ ...patch(), base: 0 }, "stale-patch", "/base");
  error({ ...patch(), catalogId: "other@1" }, "invalid-document", "/catalogId");
  const before = JSON.stringify(base);
  error(
    patch([
      { op: "remove", id: "root/a" },
      { op: "remove", id: "root/missing" },
    ]),
    "not-found",
    "/ops/1/id",
  );
  expect(JSON.stringify(base)).toBe(before);
  error(
    patch([
      { op: "insert", parent: "root", index: 0, node: node("root/a") },
      { op: "remove", id: "root/a" },
    ]),
    "duplicate-key",
    "/ops/1/id",
  );
  error(
    patch([
      { op: "insert", parent: "root", index: 0, node: node("root/a") },
      { op: "set", id: "root", kind: "stack", props: {} },
      { op: "remove", id: "root/a" },
    ]),
    "duplicate-key",
    "/ops/2/id",
  );
});

test("apply_patch_on_a_validated_base_equals_its_copy", () => {
  // An accepted base (spec §10) and its JSON copy give the same result, applied once and again on a kept index.
  const validator = compileValidator({ catalog: proofCatalog, capabilities, manifest });
  const known: UiTree = {
    ...base,
    catalogId: proofCatalog.catalogId,
    root: {
      ...base.root,
      children: [node("root/a"), { id: "root/s", kind: "stack", props: {}, children: [node("root/s/x")] }],
    },
  };
  expect(validator.validateTree(known).ok).toBe(true);
  const doc = {
    ...patch([
      {
        op: "insert",
        parent: "root/s",
        index: 1,
        node: { ...node("root/s/c"), kind: "stack", children: [node("root/s/c/d")] },
      },
      { op: "set", id: "root/s/c/d", kind: "text", props: { text: "inserted" } },
      { op: "move", id: "root/s/c", index: 0 },
      { op: "remove", id: "root/s/x" },
      { op: "set", id: "root/a", kind: "text", props: { text: "edited" } },
    ]),
    catalogId: known.catalogId,
  };
  const fromRecord = value(applyPatch(known, doc));
  expect(fromRecord).toEqual(value(applyPatch(JSON.parse(JSON.stringify(known)), doc)));
  expect(fromRecord.root.children?.[1]?.children?.map((n) => n.id)).toEqual(["root/s/c"]);
  expect(value(applyPatch(known, doc))).toEqual(fromRecord);
});

test("apply_patch_resolves_a_duplicated_ancestor_by_its_children", () => {
  // Out of contract (the base and result must be validated), and kept as it was: an op on a unique node under
  // a duplicated id edits that node, and removing one duplicate makes the other a target again.
  const nested = { id: "root/a", kind: "stack", props: {}, children: [node("root/a/z")] };
  const edited = value(
    applyPatch(
      base,
      patch([
        { op: "insert", parent: "root", index: 0, node: nested },
        { op: "set", id: "root/a/z", kind: "text", props: { text: "z!" } },
      ]),
    ),
  );
  expect(edited.root.children?.[0]?.children?.[0]?.props).toEqual({ text: "z!" });
  expect(edited.root.children?.[1]).toBe(base.root.children?.[0] as UiNode);
  const restored = value(
    applyPatch(
      base,
      patch([
        {
          op: "insert",
          parent: "root",
          index: 0,
          node: { id: "root/q", kind: "stack", props: {}, children: [node("root/a")] },
        },
        { op: "remove", id: "root/q" },
        { op: "set", id: "root/a", kind: "text", props: { text: "again" } },
      ]),
    ),
  );
  expect(restored.root.children?.map((n) => [n.id, n.props])).toEqual([
    ["root/a", { text: "again" }],
    ["root/b", { text: "root/b" }],
  ]);
});

test("tree_patch_schema_matches_validator", () => {
  const validate = new Ajv2020({ strict: true }).compile(schemaDocument("tree-patch"));
  const good = patch([
    {
      op: "set",
      id: "root",
      kind: "text",
      props: {},
      events: { onPress: { type: "action", name: "tasks.open", args: {}, bindAll: true } },
    },
    { op: "insert", parent: "root", index: 0, node: node("root/c") },
    { op: "remove", id: "root/a" },
    { op: "move", id: "root/b", index: 0 },
  ]);
  const docs: unknown[] = [
    patch(),
    good,
    null,
    {},
    { ...patch(), extra: true },
    { ...patch(), format: "other" },
    { ...patch(), revision: -1 },
    { ...patch(), base: 1.5 },
    { ...patch(), revision: Number.MAX_SAFE_INTEGER + 1 },
    patch([{ op: "set", id: "root", kind: "text", props: {}, children: [] } as unknown as PatchOp]),
  ];
  for (const ops of [
    [{ op: "wat" }],
    [{ op: "remove", id: "bad/path" }],
    [{ op: "insert", parent: "root", index: 0, node: { ...node("root/c"), props: [] } }],
    [
      {
        op: "set",
        id: "root",
        kind: "text",
        props: {},
        events: { e: { type: "action", name: "x", args: {}, bind: "x", bindAll: true } },
      },
    ],
  ])
    docs.push({ ...patch(), ops });
  for (const doc of docs) expect(validateTreePatch(doc).ok, JSON.stringify(doc)).toBe(validate(doc));
  for (const revision of [0, 1]) {
    const doc = { ...patch(), revision };
    expect(validate(doc)).toBe(true);
    expect(validateTreePatch(doc).ok).toBe(false);
  }
  for (const props of [{ x: undefined }, { x: Infinity }, { x: () => 1 }, { x: new Date() }])
    expect(validateTreePatch({ ...patch(), ops: [{ op: "set", id: "root", kind: "text", props }] }).ok).toBe(false);
  const cycle: unknown[] = [];
  cycle.push(cycle);
  expect(validateTreePatch({ ...patch(), ops: cycle }).ok).toBe(false);
});

test("tree_patch_corpus_schema_shape_parity", async () => {
  const validate = new Ajv2020({ strict: true }).compile(schemaDocument("tree-patch"));
  const root = new URL("../../conformance/corpus/tree-patch/docs/", import.meta.url);
  for (const path of new Bun.Glob("*.json").scanSync(root.pathname)) {
    const doc = await Bun.file(new URL(path, root)).json();
    const structural = validateTreePatch(doc);
    if (doc.revision <= doc.base) {
      expect(validate(doc)).toBe(true);
      expect(structural.ok).toBe(false);
    } else expect(structural.ok).toBe(validate(doc));
  }
});

test("apply_patch_updates_indexes_after_descendant_removal_and_reinsertion", () => {
  const subtree: UiNode = { ...node("root/c"), children: [node("root/c/d")] };
  const result = value(
    applyPatch(
      base,
      patch([
        { op: "insert", parent: "root", index: 2, node: subtree },
        { op: "set", id: "root/c/d", kind: "text", props: { text: "changed" } },
        { op: "remove", id: "root/c" },
        { op: "insert", parent: "root", index: 0, node: subtree },
        { op: "set", id: "root/c/d", kind: "text", props: { text: "again" } },
      ]),
    ),
  );
  expect(result.root.children?.[0]?.children?.[0]?.props.text).toBe("again");
  error(
    patch([
      { op: "insert", parent: "root", index: 0, node: subtree },
      { op: "remove", id: "root/c" },
      { op: "remove", id: "root/c/d" },
    ]),
    "not-found",
    "/ops/2/id",
  );
  expect(value(applyPatch(base, patch())).root).toBe(base.root);
  const explicit: UiTree = { ...base, root: { ...node("root"), children: [] } };
  expect(value(applyPatch(explicit, patch([{ op: "set", id: "root", kind: "text", props: {} }]))).root.children).toBe(
    explicit.root.children,
  );
});

test("diff_rejects_mismatched_surfaces_revisions_and_empty_children", () => {
  const next = { ...base, revision: 3 };
  for (const [prev, target] of [
    [base, { ...next, surfaceId: "other" }],
    [base, { ...next, catalogId: "other@1" }],
    [base, base],
    [next, base],
    [{ ...base, root: { ...base.root, children: [] } }, next],
    [base, { ...next, root: { ...next.root, children: [node("root/a"), { ...node("root/b"), children: [] }] } }],
  ] as const) {
    const result = diffTrees(prev, target);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.kind).toBe("invalid-document");
    const sent = result.ok ? result.value : target;
    expect(sent).toBe(target);
  }
});

test("diff_preserves_inputs_and_omitted_versus_present_own_fields", () => {
  const prev: UiTree = { ...base, root: { ...base.root, variant: "old", style: {}, events: {} } };
  const next: UiTree = { ...base, revision: 3, root: { ...base.root, props: { nested: { b: [1, 2], a: true } } } };
  const before = JSON.stringify([prev, next]);
  const result = value(diffTrees(prev, next));
  expect(result.ops).toHaveLength(1);
  expect(value(applyPatch(prev, result))).toEqual(next);
  expect(JSON.stringify([prev, next])).toBe(before);
  expect(Object.isFrozen(prev)).toBe(false);
  expect(value(diffTrees(base, { ...base, revision: 3 })).ops).toEqual([]);
});

type DiffVector = { name: string; prev: UiTree; next: UiTree; patch: TreePatch };
const vectors: DiffVector[] = await Bun.file(
  new URL(import.meta.resolve("@arnilo/liveframe/conformance/patch/diff.json")),
).json();
const bindingVectors: DiffVector[] = await Bun.file(
  new URL(import.meta.resolve("@arnilo/liveframe/conformance/patch/bindings.json")),
).json();
const focusVectors: DiffVector[] = await Bun.file(
  new URL(import.meta.resolve("@arnilo/liveframe/conformance/patch/focus.json")),
).json();

test("patch_vectors_through_public_exports_and_deterministic_edit_order", () => {
  expect(vectors).toHaveLength(9);
  expect(bindingVectors).toHaveLength(2);
  expect(focusVectors).toHaveLength(4);
  for (const { name, prev, next, patch } of [...vectors, ...bindingVectors, ...focusVectors]) {
    const first = value(diffTrees(prev, next));
    expect(canonicalJson(first), name).toBe(canonicalJson(patch));
    expect(canonicalJson(value(diffTrees(prev, next))), name).toBe(canonicalJson(first));
    expect(value(applyPatch(prev, first)), name).toEqual(next);
    // JSON object insertion order must not affect either equality or emitted ops.
    const reverseKeys = (input: unknown): unknown => {
      if (Array.isArray(input)) return input.map(reverseKeys);
      if (input && typeof input === "object")
        return Object.fromEntries(
          Object.entries(input)
            .reverse()
            .map(([key, val]) => [key, reverseKeys(val)]),
        );
      return input;
    };
    expect(canonicalJson(value(diffTrees(reverseKeys(prev) as UiTree, reverseKeys(next) as UiTree))), name).toBe(
      canonicalJson(patch),
    );
  }
});

test("diff_then_apply_round_trips_every_pair", async () => {
  const root = new URL("../../conformance/corpus/", import.meta.url);
  const read = (path: string) => Bun.file(new URL(path, root)).json();
  const validator = compileValidator({
    catalog: await read("common/proof-catalog.json"),
    capabilities: await read("common/capabilities.json"),
    manifest: await read("common/manifest.json"),
  });
  const trees: UiTree[] = [];
  for (const file of new Bun.Glob("ui-tree/docs/*.json").scanSync({ cwd: root.pathname })) {
    const checked = validator.validateTree(await read(file));
    if (checked.ok) trees.push(checked.value);
  }
  expect(trees.length).toBeGreaterThan(0);
  const original = value(validator.validateTree(await read("ui-tree/docs/valid.json")));
  trees.push({ ...original, revision: original.revision + 1 });
  const explicit = { ...original, revision: original.revision + 2, root: { ...original.root, children: [] } };
  expect(validator.validateTree(explicit).ok).toBe(true);
  trees.push(explicit);
  let roundTrips = 0;
  let fallbacks = 0;
  const emptyChildren = (node: UiNode): boolean =>
    node.children?.length === 0 || (node.children ?? []).some(emptyChildren);
  for (const prev of trees)
    for (const next of trees) {
      if (prev.catalogId !== next.catalogId || prev.surfaceId !== next.surfaceId || prev.revision >= next.revision)
        continue;
      const result = diffTrees(prev, next);
      if (emptyChildren(prev.root) || emptyChildren(next.root)) {
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.errors[0]?.kind).toBe("invalid-document");
        expect(result.ok ? result.value : next).toBe(next);
        fallbacks++;
      } else {
        expect(value(applyPatch(prev, value(result)))).toEqual(next);
        roundTrips++;
      }
    }
  expect(roundTrips).toBeGreaterThan(0);
  expect(fallbacks).toBeGreaterThan(0);
});

test("diff_round_trips_mixed_sibling_edits", () => {
  const nodes = [node("root/a"), node("root/b"), node("root/c")];
  const orders = [[], [0], [1, 0], [2, 0, 1], [1, 2], [2, 1, 0]];
  for (const before of orders)
    for (const after of orders) {
      const tree = (order: number[], revision: number): UiTree => ({
        ...base,
        revision,
        root: {
          id: "root",
          kind: "stack",
          props: {},
          ...(order.length ? { children: order.map((i) => nodes[i] as UiNode) } : {}),
        },
      });
      const prev = tree(before, 1),
        next = tree(after, 3);
      expect(value(applyPatch(prev, value(diffTrees(prev, next))))).toEqual(next);
    }
});

test("shared_json_comparison_preserves_mismatch_pointers", () => {
  for (const [expected, actual, pointer] of [
    [{ a: 1, b: { x: 2 } }, { b: { x: 2 }, a: 1 }, undefined],
    [{ a: [1, 2] }, { a: [2, 1] }, "/a/0"],
    [{ "a/b": { "~x": 1 } }, { "a/b": {} }, "/a~1b/~0x"],
    [{ a: 1 }, { a: 1, extra: 2 }, "/extra"],
    [{ a: undefined }, {}, "/a"],
    [{ a: 1 }, { extra: 2 }, "/a"],
  ] as const)
    expect(difference(expected, actual)).toBe(pointer);
});

// Plan 050 Task 9: the index is carried from each applied tree to the next, and each child array copied once.
describe("the carried index (plan 050 Task 9)", () => {
  /** Rows under the root, and one subtree no patch touches whose `children` read counts the walks of the tree. */
  function counted(rows: number) {
    const walks = { count: 0 };
    const leaf = node("root/counted/leaf");
    const kids = [leaf];
    const quiet = {
      id: "root/counted",
      kind: "stack",
      props: {},
      get children() {
        walks.count++;
        return kids;
      },
    } as UiNode;
    const children = [quiet, ...Array.from({ length: rows }, (_, i) => node(`root/r${i}`))];
    const tree: UiTree = { ...base, root: { id: "root", kind: "stack", props: {}, children } };
    return { tree, walks, quiet };
  }
  const next = (tree: UiTree, ops: readonly PatchOp[]): TreePatch => ({
    ...patch(ops),
    base: tree.revision,
    revision: tree.revision + 1,
  });

  test("a_chain_of_applies_indexes_once", () => {
    const { tree, walks } = counted(20);
    let current = tree;
    for (let i = 0; i < 12; i++) {
      const ops: PatchOp[] = [
        { op: "set", id: `root/r${i}`, kind: "text", props: { text: `set ${i}` } },
        { op: "prop", id: `root/r${i + 1}`, path: "/text", value: `prop ${i}` },
        { op: "insert", parent: "root", index: 1, nodes: [node(`root/new${i}`), node(`root/more${i}`)] },
        { op: "remove", id: `root/more${i}` },
        { op: "move", id: `root/r${i + 2}`, index: 2 },
      ];
      if (i > 0) ops.push({ op: "remove", id: `root/new${i - 1}` });
      current = value(applyPatch(current, next(current, ops)));
    }
    expect(walks.count).toBe(1);
    expect(findNode(current, "root/new11")?.id).toBe("root/new11");
    expect(findNode(current, "root/new10")).toBeUndefined();
    expect(findNode(current, "root/r3")?.props).toEqual({ text: "set 3" });
    expect(walks.count).toBe(1);
  });

  test("the_base_is_still_usable_after_an_apply", () => {
    const { tree, walks } = counted(5);
    const removed = findNode(tree, "root/r1");
    const first = value(applyPatch(tree, next(tree, [{ op: "remove", id: "root/r1" }])));
    // The base gave its index to `first` and rebuilds its own on its next use, with the original answers.
    expect(findNode(tree, "root/r1")).toBe(removed as UiNode);
    expect(walks.count).toBe(2);
    expect(findNode(first, "root/r1")).toBeUndefined();
    const second = value(applyPatch(tree, next(tree, [{ op: "set", id: "root/r1", kind: "text", props: {} }])));
    expect(findNode(second, "root/r1")?.props).toEqual({});
    expect(findNode(first, "root/r2")).toBe(tree.root.children?.[3] as UiNode);
  });

  test("a_failed_apply_leaves_no_index_on_anything", () => {
    const { tree, walks } = counted(5);
    const r1 = findNode(tree, "root/r1");
    const failed = applyPatch(
      tree,
      next(tree, [
        { op: "insert", parent: "root", index: 0, node: node("root/new") },
        { op: "remove", id: "root/r1" },
        { op: "set", id: "root/r2", kind: "text", props: { text: "changed" } },
        { op: "move", id: "root/r3", index: 99 },
      ]),
    );
    expect(failed.ok).toBe(false);
    // The base's index is as it was: not rebuilt, nothing inserted, nothing removed, nothing replaced.
    expect(findNode(tree, "root/new")).toBeUndefined();
    expect(findNode(tree, "root/r1")).toBe(r1 as UiNode);
    expect(findNode(tree, "root/r2")?.props).toEqual({ text: "root/r2" });
    expect(walks.count).toBe(1);
    expect(tree.root.children?.length).toBe(6);
  });

  test("untouched_subtrees_keep_their_identity", () => {
    const { tree, quiet } = counted(30);
    const result = value(
      applyPatch(
        tree,
        next(tree, [
          { op: "set", id: "root/r4", kind: "text", props: {} },
          { op: "insert", parent: "root", index: 31, node: node("root/new") },
          { op: "remove", id: "root/r9" },
        ]),
      ),
    );
    const after = result.root.children ?? [];
    expect(after[0]).toBe(quiet);
    for (const child of tree.root.children ?? [])
      if (!["root/r4", "root/r9", "root/counted"].includes(child.id))
        expect(after.find((candidate) => candidate.id === child.id)).toBe(child);
    expect(tree.root.children?.length).toBe(31);
    expect(after.length).toBe(31);
  });

  test("a_parent_child_array_is_copied_at_most_once_per_application", () => {
    const group = (id: string): UiNode => ({
      id,
      kind: "stack",
      props: {},
      children: Array.from({ length: 10 }, (_, i) => node(`${id}/r${i}`)),
    });
    const tree: UiTree = { ...base, root: { ...base.root, children: [group("root/g0"), group("root/g1")] } };
    const ops: PatchOp[] = [];
    for (let i = 0; i < 10; i++) ops.push({ op: "set", id: `root/g0/r${i}`, kind: "text", props: {} });
    ops.push({ op: "insert", parent: "root/g1", index: 0, node: node("root/g1/new") });
    ops.push({ op: "remove", id: "root/g1/r3" }, { op: "move", id: "root/g1/r5", index: 0 });
    ops.push({ op: "insert", parent: "root", index: 2, node: node("root/g2") }, { op: "remove", id: "root/g2" });
    // Count every copy of a list of nodes the apply makes.
    let copies = 0;
    const isNodes = (list: unknown) =>
      Array.isArray(list) &&
      list.length > 0 &&
      list.every((item) => typeof item === "object" && item !== null && "kind" in item && !("op" in item));
    const { slice } = Array.prototype;
    Array.prototype.slice = function (this: unknown[], ...args: [number?, number?]) {
      if (isNodes(this)) copies++;
      return slice.apply(this, args);
    };
    let result: Result<UiTree>;
    try {
      result = applyPatch(tree, next(tree, ops));
    } finally {
      Array.prototype.slice = slice;
    }
    expect(value(result).root.children?.[0]?.children?.map((child) => child.props)).toEqual(Array(10).fill({}));
    // One copy each for root, root/g0 and root/g1: the three parents the patch changes.
    expect(copies).toBe(3);
  });
});

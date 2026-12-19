import { describe, expect, spyOn, test } from "bun:test";
import type { PatchOp, TreePatch } from "../formats/tree-patch.ts";
import {
  applyPatch,
  type CompiledValidator,
  compileValidator,
  type UiNode,
  type UiTree,
  type ValidateTreeOptions,
  validatePatched,
} from "../index.ts";
import { type Accepted, acceptedBy } from "../validate/accepted.ts";
import { factsOf } from "../validate/compile.ts";
import { reframe } from "../validate/framed.ts";
import { findNode, indexTree, inPlacePrefix } from "../validate/patch.ts";
import { acceptedWithin } from "../validate/tree.ts";
import { loadCases } from "./corpus-cases.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import agentHome from "./fixtures/proof/agent-home.tree.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import { catalog } from "./fixtures/react-surface.tsx";

/** The proof catalog with a local `q`, so a node may carry a `when`. */
const validator = compileValidator({
  catalog,
  capabilities,
  manifest: {
    ...manifest,
    local: {
      type: "object",
      properties: { q: { type: "string", maxLength: 64 } },
      required: ["q"],
      additionalProperties: false,
    },
    initialLocal: { q: "" },
  },
});
const when = { $contains: ["x", { $path: "local.q" }] };

/** What `validatePatched` must equal: `applyPatch` followed by a whole walk. */
function expected(base: UiTree, patch: unknown, options?: ValidateTreeOptions, using = validator) {
  const applied = applyPatch(base, patch);
  return applied.ok ? using.validateTree(applied.value, options) : applied;
}

/** `validatePatched`, and how often it walked the whole result. */
function patched(base: UiTree, patch: unknown, options?: ValidateTreeOptions, using = validator) {
  const walk = spyOn(using, "validateTree");
  try {
    const result = validatePatched(base, patch, using, options);
    return { result, walks: walk.mock.calls.length };
  } finally {
    walk.mockRestore();
  }
}

const patchOf = (base: UiTree, ops: readonly PatchOp[], extra: Partial<TreePatch> = {}): TreePatch => ({
  format: "liveframe/tree-patch/1",
  catalogId: base.catalogId,
  surfaceId: base.surfaceId,
  base: base.revision,
  revision: base.revision + 1,
  ops,
  ...extra,
});

/** A stack of text rows under the root; `rows + 1` nodes. */
function rows(count: number, extra: (i: number) => Partial<UiNode> = () => ({})): UiTree {
  const children: UiNode[] = Array.from({ length: count }, (_, i) => ({
    id: `root/r${i}`,
    kind: "text",
    props: { text: `row ${i}` },
    ...extra(i),
  }));
  return {
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId: "s",
    revision: 1,
    root: { id: "root", kind: "stack", props: {}, children },
  };
}

function known(tree: UiTree, options?: ValidateTreeOptions): UiTree {
  const result = validator.validateTree(tree, options);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return tree;
}

const sorted = (values: Iterable<string>) => [...values].sort();
/** The record's totals in a comparable form; the depth is an upper bound (design V.4), so it is compared apart. */
function comparable(record: Accepted | undefined) {
  if (!record) return undefined;
  return {
    nodes: record.nodes,
    bytes: record.bytes,
    expressions: record.expressions,
    ids: sorted(record.ids),
    gated: sorted(record.gated),
    references: sorted(record.references.map((r) => `${r.nodeId} ${r.name} ${r.target}`)),
    focus: record.focus,
  };
}

/** The result equals the whole walk's, and its record equals a fresh walk's totals. */
function same(base: UiTree, patch: unknown, options?: ValidateTreeOptions) {
  const { result, walks } = patched(base, patch, options);
  expect(result).toEqual(expected(base, patch, options));
  if (result.ok) {
    const copy = JSON.parse(JSON.stringify(result.value)) as UiTree;
    expect(validator.validateTree(copy, options).ok).toBe(true);
    const fresh = acceptedBy(copy, factsOf(validator));
    const record = acceptedBy(result.value, factsOf(validator));
    expect(comparable(record)).toEqual(comparable(fresh));
    expect(record?.depth ?? 0).toBeGreaterThanOrEqual(fresh?.depth ?? 0);
  }
  return { result, walks };
}

describe("validatePatched (spec §9.1)", () => {
  test("validate_patched_equals_apply_then_validate_over_the_corpus", async () => {
    const cases = (await loadCases()).filter((c) => c.format === "tree-patch");
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      const using = compileValidator({
        catalog: c.support.catalog as never,
        capabilities: c.support.capabilities as never,
        manifest: c.support.manifest as never,
      });
      const base = c.support.base as UiTree;
      const copy = JSON.parse(JSON.stringify(base)) as UiTree;
      expect(using.validateTree(base).ok, c.label).toBe(true);
      for (const tree of [base, copy])
        expect(validatePatched(tree, c.doc, using, c.options), c.label).toEqual(
          expected(tree, c.doc, c.options, using),
        );
    }
  });

  test("validate_patched_equals_whole_validation_on_a_fuzzed_patch_stream", () => {
    let seed = 46;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)] as T;
    const big = rows(4899, (i) => (i % 7 ? {} : { when }));
    let fresh = 0;
    /** One op over `tree`: mostly valid, sometimes each rejection the walk owns. */
    function op(tree: UiTree, nodes: readonly { node: UiNode; parent: UiNode | undefined }[]): PatchOp {
      const { node, parent } = pick(nodes);
      const roll = random();
      const leaf = (id: string): UiNode => {
        const r = random();
        if (r < 0.1) return { id, kind: "textField", props: { label: "f", describedBy: pick(nodes).node.id } };
        if (r < 0.2)
          return { id, kind: "stack", props: {}, children: [{ id: `${id}/t`, kind: "text", props: { text: "t" } }] };
        if (r < 0.25) return { id, kind: "bogus", props: {} };
        if (r < 0.3) return { id: `${id}/x/y`, kind: "text", props: { text: "bad id" } };
        if (r < 0.35) return { id: pick(nodes).node.id, kind: "text", props: { text: "duplicate" } };
        if (r < 0.4) return { id, kind: "menu", props: {} };
        return { id, kind: "text", props: { text: `n${fresh}` }, ...(random() < 0.2 ? { when } : {}) };
      };
      const { children: _children, ...own } = node;
      if (roll < 0.35) {
        const r = random();
        if (r < 0.3) return { op: "set", ...own, props: { ...node.props, text: `t${fresh++}` } };
        if (r < 0.45) return { op: "set", ...own, ...(own.when ? {} : { when }) };
        if (r < 0.55) {
          const { when: _when, ...rest } = own;
          return { op: "set", ...rest };
        }
        if (r < 0.65) return { op: "set", ...own, kind: pick(["stack", "box", "tabs", "text", "menu"]) };
        if (r < 0.7) return { op: "set", ...own, kind: "bogus" };
        return { op: "set", ...own, props: { text: 5 } } as unknown as PatchOp;
      }
      if (roll < 0.65) {
        const target = random() < 0.9 && !["stack", "box"].includes(node.kind) ? (parent ?? node) : node;
        return {
          op: "insert",
          parent: target.id,
          index: Math.floor(random() * ((target.children?.length ?? 0) + 1)),
          node: leaf(`${target.id}/n${fresh++}`),
        };
      }
      if (roll < 0.85 || !parent)
        return { op: "remove", id: parent ? node.id : pick(tree.root.children ?? [tree.root]).id };
      return { op: "move", id: node.id, index: Math.floor(random() * (parent.children?.length ?? 1)) };
    }
    function listed(tree: UiTree) {
      const out: { node: UiNode; parent: UiNode | undefined }[] = [];
      const pending: { node: UiNode; parent: UiNode | undefined }[] = [{ node: tree.root, parent: undefined }];
      for (let next = pending.pop(); next; next = pending.pop()) {
        out.push(next);
        for (const child of next.node.children ?? []) pending.push({ node: child, parent: next.node });
      }
      return out;
    }
    let incremental = 0;
    let rejected = 0;
    for (const [start, steps] of [
      [agentHome as UiTree, 400],
      [big, 60],
    ] as const) {
      let current = known(start);
      for (let step = 0; step < steps; step++) {
        const nodes = listed(current);
        const ops = Array.from({ length: 1 + Math.floor(random() * 3) }, () => op(current, nodes));
        const focusRoll = random();
        const extra: Partial<TreePatch> =
          focusRoll < 0.1 ? { focus: pick(nodes).node.id } : focusRoll < 0.15 ? { focus: null } : {};
        const limits =
          random() < 0.1 ? { limits: { nodes: (acceptedBy(current, factsOf(validator))?.nodes ?? 0) + 1 } } : undefined;
        const patch = patchOf(current, ops, extra);
        const { result, walks } = same(current, patch, limits);
        const apply = applyPatch(current, patch);
        if (result.ok) {
          // A known base whose result the walk accepts is never walked whole.
          expect(walks, `step ${step}: ${JSON.stringify(ops)}`).toBe(0);
          incremental++;
          current = random() < 0.05 ? JSON.parse(JSON.stringify(result.value)) : result.value;
          if (!acceptedBy(current, factsOf(validator))) current = known(current);
        } else if (apply.ok) rejected++;
      }
    }
    // The stream exercised both outcomes.
    expect(incremental).toBeGreaterThan(100);
    expect(rejected).toBeGreaterThan(50);
  }, 60_000);

  test("validate_patched_walks_only_touched_nodes", () => {
    const walked = new Set<string>();
    /** Props that report each walk over them, by the node that holds them. */
    const watched = (id: string, props: UiNode["props"]): UiNode["props"] =>
      new Proxy(props, {
        ownKeys(target) {
          walked.add(id);
          return Reflect.ownKeys(target);
        },
      });
    const base = rows(4899);
    const root = base.root;
    const tree: UiTree = {
      ...base,
      root: {
        ...root,
        props: watched("root", root.props),
        children: (root.children ?? []).map((child) => ({ ...child, props: watched(child.id, child.props) })),
      },
    };
    known(tree);
    expect(walked.size).toBe(4900);
    walked.clear();
    const patch = patchOf(tree, [
      { op: "set", id: "root/r2000", kind: "text", props: watched("patch", { text: "changed" }) },
    ]);
    const { result, walks } = patched(tree, patch);
    expect(result.ok).toBe(true);
    expect(walks).toBe(0);
    // The row it replaced is counted out and its new version counted in; nothing else is read.
    expect(sorted(walked)).toEqual(["patch", "root/r2000"]);
  });

  test("validate_patched_falls_back_for_an_unknown_base", () => {
    const base = known(rows(20));
    const copy = JSON.parse(JSON.stringify(base)) as UiTree;
    const patch = patchOf(copy, [{ op: "set", id: "root/r3", kind: "text", props: { text: "x" } }]);
    const { result, walks } = patched(copy, patch);
    expect(walks).toBe(1);
    expect(result).toEqual(expected(copy, patch));
    // A validator wrapped in another object is unknown too, and the core walk is never skipped for it.
    const wrapped = { ...validator } as CompiledValidator;
    expect(patched(base, patch, undefined, wrapped).walks).toBe(1);
  });

  test("second_patch_on_the_same_base_is_also_incremental", () => {
    const base = known(rows(50));
    const record = comparable(acceptedBy(base, factsOf(validator)));
    const first = patchOf(base, [{ op: "set", id: "root/r1", kind: "text", props: { text: "one" } }]);
    const second = patchOf(base, [{ op: "remove", id: "root/r2" }]);
    for (const patch of [first, second]) expect(same(base, patch).walks).toBe(0);
    // Each result took the base's record; the base rebuilds its own, unedited, when asked (plan 050 Task 9).
    const rebuilt = acceptedWithin(base, factsOf(validator));
    expect(comparable(rebuilt)).toEqual(record);
    expect(rebuilt?.ids.size).toBe(51);
    expect(rebuilt?.nodes).toBe(51);
  });

  test("a_patched_result_is_patched_incrementally_in_turn", () => {
    let current = known(rows(200));
    for (let i = 0; i < 20; i++) {
      const patch = patchOf(current, [{ op: "set", id: `root/r${i}`, kind: "text", props: { text: `v${i}` } }]);
      const { result, walks } = same(current, patch);
      expect(walks).toBe(0);
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      current = result.value;
    }
  });
});

describe("validatePatched hands the base's index and id sets on (plan 050 Task 9)", () => {
  const key = () => factsOf(validator) as object;
  const oneRow = (base: UiTree, row: number) =>
    patchOf(base, [{ op: "set", id: `root/r${row}`, kind: "text", props: { text: `changed ${row}` }, when }]);

  /** The Map and Set writes one accept makes, whatever the tree's size, and the base's index and record before. */
  function writes(size: number) {
    const base = known(rows(size));
    const index = indexTree(base);
    const record = acceptedBy(base, key()) as Accepted;
    let count = 0;
    const counted = <T extends { prototype: object }>(type: T, name: "set" | "add" | "delete") => {
      const proto = type.prototype as Record<string, (...args: unknown[]) => unknown>;
      const original = proto[name] as (...args: unknown[]) => unknown;
      proto[name] = function (this: unknown, ...args: unknown[]) {
        count++;
        return original.apply(this, args);
      };
      return () => {
        proto[name] = original;
      };
    };
    const restores = [counted(Map, "set"), counted(Map, "delete"), counted(Set, "add"), counted(Set, "delete")];
    let result: ReturnType<typeof patched>;
    try {
      result = patched(base, oneRow(base, size >> 1));
    } finally {
      for (const restore of restores) restore();
    }
    return { size, index, record, count, ...result };
  }

  test("a_one_row_patch_on_a_known_base_copies_no_index_and_no_id_set", () => {
    const small = writes(200);
    const large = writes(4000);
    for (const { size, result, walks, index, record } of [small, large]) {
      expect(walks).toBe(0);
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      // The result holds the base's own index map and id sets, changed, not copies of them.
      expect(indexTree(result.value)).toBe(index);
      const taken = acceptedBy(result.value, key());
      expect(taken?.ids).toBe(record.ids);
      expect(taken?.gated).toBe(record.gated);
      // The row the patch gave a `when` is in the taken set: the change reached it.
      expect([...(taken?.gated ?? [])]).toEqual([`root/r${size >> 1}`]);
    }
    // The writes do not grow with the tree: twenty times the rows, the same count.
    expect(large.count).toBe(small.count);
    expect(small.count).toBeLessThan(100);
  });

  test("a_base_reused_after_its_index_was_handed_on_gives_the_original_answers", () => {
    const base = known(rows(30));
    const original = comparable(acceptedBy(base, key()));
    const node = findNode(base, "root/r7");
    const first = patched(base, patchOf(base, [{ op: "remove", id: "root/r7" }]));
    expect(first.walks).toBe(0);
    if (!first.result.ok) throw new Error(JSON.stringify(first.result.errors));
    // The base is read again: its index and record are its own, rebuilt, not the result's.
    expect(findNode(base, "root/r7")).toBe(node as UiNode);
    expect(findNode(first.result.value, "root/r7")).toBeUndefined();
    expect(comparable(acceptedWithin(base, key()))).toEqual(original);
    expect(acceptedWithin(base, key(), { nodes: 30 })).toBeUndefined();
    const second = patchOf(base, [{ op: "set", id: "root/r7", kind: "text", props: { text: "again" } }]);
    expect(same(base, second).walks).toBe(0);
    expect(comparable(acceptedBy(first.result.value, key()))?.ids).not.toContain("root/r7");
  });

  test("id_sets_another_record_shares_are_copied_not_taken", () => {
    // A reframed tree's record shares its body's id sets (`reframe`); taking them would change the body's record.
    const body = known(rows(20));
    const framed = reframe(body, "other", 5, validator);
    const shared = acceptedBy(framed, key()) as Accepted;
    expect(shared.ids).toBe((acceptedBy(body, key()) as Accepted).ids);
    const before = comparable(acceptedBy(body, key()));
    const { result, walks } = same(framed, patchOf(framed, [{ op: "remove", id: "root/r4" }]));
    expect(walks).toBe(0);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(acceptedBy(result.value, key())?.ids).not.toBe(shared.ids);
    expect(comparable(acceptedBy(body, key()))).toEqual(before);
    expect(acceptedBy(framed, key())).toBe(shared);
  });

  test("a_rejected_patch_leaves_the_base_index_and_record_untouched", () => {
    const base = known(rows(30));
    const index = indexTree(base);
    const record = acceptedBy(base, key()) as Accepted;
    const before = comparable(record);
    const rejected: PatchOp[][] = [
      // Rejected by the walk after the apply: an empty text row is fine, an unknown kind is not.
      [
        { op: "remove", id: "root/r1" },
        { op: "insert", parent: "root", index: 0, node: { id: "root/x", kind: "nope", props: {} } },
      ],
      // A duplicate id, found by the seeded walk.
      [{ op: "insert", parent: "root", index: 0, node: { id: "root/r2", kind: "text", props: { text: "dup" } } }],
      // Rejected by the apply itself, after earlier operations changed the index.
      [
        { op: "remove", id: "root/r3" },
        { op: "insert", parent: "root", index: 0, node: { id: "root/y", kind: "text", props: { text: "y" } } },
        { op: "move", id: "root/r4", index: 99 },
      ],
    ];
    for (const ops of rejected) {
      const { result } = patched(base, patchOf(base, ops));
      expect(result.ok).toBe(false);
      expect(indexTree(base)).toBe(index);
      expect(acceptedBy(base, key())).toBe(record);
      expect(comparable(record)).toEqual(before);
      expect(findNode(base, "root/r1")?.id).toBe("root/r1");
      expect(findNode(base, "root/r3")?.id).toBe("root/r3");
      expect(findNode(base, "root/x")).toBeUndefined();
      expect(findNode(base, "root/y")).toBeUndefined();
      expect(findNode(base, "root/r2")?.props).toEqual({ text: "row 2" });
    }
  });
});

// Plan 057 Task 9a: the children an application kept in place at the front of a rebuilt parent are not visited.
describe("the in-place prefix (plan 057 Task 9a)", () => {
  /** `rows(count)` whose root children array counts each read of an index below `count`, by index. */
  function countedRows(count: number) {
    const tree = rows(count);
    const reads = new Uint32Array(count);
    const children = new Proxy(tree.root.children as UiNode[], {
      get(target, key, receiver) {
        if (typeof key === "string") {
          const i = Number(key);
          if (Number.isInteger(i) && i >= 0 && i < count) reads[i] = (reads[i] as number) + 1;
        }
        return Reflect.get(target, key, receiver);
      },
    });
    return { tree: known({ ...tree, root: { ...tree.root, children } }), reads };
  }
  const append = (tree: UiTree, at: number, extra: readonly PatchOp[] = []) =>
    patchOf(tree, [
      ...extra,
      { op: "insert", parent: "root", index: at, node: { id: `root/n${at}`, kind: "text", props: { text: "new" } } },
    ]);

  test("an_append_visits_only_the_new_children", () => {
    const { tree, reads } = countedRows(4_000);
    // The first patch on a base builds its id index; the append after it is the one measured.
    findNode(tree, "root/r0");
    reads.fill(0);
    const { result, walks } = patched(tree, append(tree, 4_000));
    // Each kept child is read once, by the copy of the children array the application makes, and by no pass.
    expect(Math.max(...reads)).toBe(1);
    expect(Math.min(...reads)).toBe(1);
    expect(walks).toBe(0);
    expect(result).toEqual(expected(tree, append(tree, 4_000)));
  });

  test("a_child_replaced_inside_the_prefix_ends_it", () => {
    let reads = 0;
    const { tree } = countedRows(4_000);
    const copy = new Proxy(
      { text: "row 3" },
      {
        ownKeys(target) {
          reads++;
          return Reflect.ownKeys(target);
        },
      },
    );
    // An equal copy of row 3, set in its place, and an append: the prefix ends at 3, so the copy is walked. Checking
    // the patch document reads it too, so the walk shows as reads beyond what applying the patch alone makes.
    const patch = append(tree, 4_000, [{ op: "set", id: "root/r3", kind: "text", props: copy }]);
    expect(applyPatch(tree, patch).ok).toBe(true);
    const applying = reads;
    reads = 0;
    const { result, walks } = patched(tree, patch);
    expect(result.ok).toBe(true);
    expect(walks).toBe(0);
    expect(reads).toBeGreaterThan(applying);
    expect(result).toEqual(expected(tree, patch));
  });

  test("a_base_child_inserted_again_after_itself_is_placed_twice", () => {
    const tree = known(rows(6));
    const kept = tree.root.children?.[2] as UiNode;
    // The application keeps rows 0 to 4 in place, so the row's first place is in the skipped prefix.
    const { result, walks } = same(tree, patchOf(tree, [{ op: "insert", parent: "root", index: 5, node: kept }]));
    expect(result.ok).toBe(false);
    expect(walks).toBe(1);
  });

  test("a_copy_of_the_result_finds_no_prefix", () => {
    const tree = known(rows(10));
    const result = validatePatched(tree, append(tree, 10), validator);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const children = result.value.root.children as UiNode[];
    expect(inPlacePrefix(children, tree.root.children as UiNode[])).toBe(10);
    expect(inPlacePrefix(children.slice(), tree.root.children as UiNode[])).toBe(0);
    expect(inPlacePrefix(children, (tree.root.children as UiNode[]).slice())).toBe(0);
  });
});

describe("validatePatched rejections (law 2)", () => {
  /** Each case is rejected exactly as the whole walk rejects it, from a known base. */
  function rejects(base: UiTree, ops: readonly PatchOp[], options?: ValidateTreeOptions, extra?: Partial<TreePatch>) {
    const patch = patchOf(base, ops, extra);
    const { result, walks } = same(base, patch, options);
    expect(result.ok).toBe(false);
    expect(walks).toBe(1);
    return result;
  }
  const text = (id: string, extra: Partial<UiNode> = {}): UiNode => ({
    id,
    kind: "text",
    props: { text: id },
    ...extra,
  });
  const base = (): UiTree =>
    known({
      ...rows(0),
      focus: "root/a",
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: [
          text("root/a"),
          { id: "root/f", kind: "textField", props: { label: "f", describedBy: "root/a" } },
          {
            id: "root/m",
            kind: "menu",
            props: { label: "m" },
            children: [{ id: "root/m/i", kind: "menuItem", props: { label: "i" } }],
          },
          { id: "root/s", kind: "stack", props: {}, children: [text("root/s/t")] },
        ],
      },
    });

  test("duplicate_id_and_misplaced_id", () => {
    rejects(base(), [{ op: "insert", parent: "root", index: 0, node: text("root/a") }]);
    rejects(base(), [{ op: "insert", parent: "root/s", index: 0, node: text("root/elsewhere") }]);
    const tree = base();
    // A base object inserted again beside itself.
    rejects(tree, [
      { op: "insert", parent: "root/s", index: 0, node: tree.root.children?.[3]?.children?.[0] as UiNode },
    ]);
    // The same base object kept at its own place and inserted under another parent.
    const kept = tree.root.children?.[3]?.children?.[0] as UiNode;
    rejects(tree, [{ op: "insert", parent: "root", index: 0, node: kept }]);
    // …while its own parent is rebuilt, so the object is also classified at its own place.
    rejects(tree, [
      { op: "insert", parent: "root/s", index: 1, node: text("root/s/u") },
      { op: "insert", parent: "root", index: 0, node: kept },
    ]);
    // A patch object holding a base node's own fields, placed at that node's place and under another parent.
    const copy = { ...kept };
    rejects(tree, [
      { op: "remove", id: kept.id },
      { op: "insert", parent: "root/s", index: 0, node: copy },
      { op: "insert", parent: "root", index: 0, node: copy },
    ]);
  });

  test("unknown_kind_and_forbidden_child", () => {
    rejects(base(), [{ op: "set", id: "root/a", kind: "bogus", props: {} }]);
    rejects(base(), [{ op: "insert", parent: "root/a", index: 0, node: text("root/a/x") }]);
    rejects(base(), [{ op: "remove", id: "root/m/i" }]);
    rejects(base(), [{ op: "insert", parent: "root/m", index: 0, node: text("root/m/t") }]);
    // A kind change re-places the kept children: tabs accept only tab children.
    rejects(base(), [{ op: "set", id: "root/s", kind: "tabs", props: { label: "t" } }]);
    // Only placement fails: the menu's count rule holds, but a kept text child may not sit in a menu.
    const mixed = known({
      ...rows(0),
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: [
          {
            id: "root/s",
            kind: "stack",
            props: {},
            children: [{ id: "root/s/i", kind: "menuItem", props: { label: "i" } }, text("root/s/t")],
          },
        ],
      },
    });
    rejects(mixed, [{ op: "set", id: "root/s", kind: "menu", props: { label: "m" } }]);
    // A count rule crossed under a rebuilt parent: a menu holds at most 100 items, and its kept items are not
    // walked, so the rule is run again over the new children.
    const items = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `root/m/i${i}`, kind: "menuItem", props: { label: `${i}` } }));
    const full = known({
      ...rows(0),
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: [{ id: "root/m", kind: "menu", props: { label: "m" }, children: items(100) }],
      },
    });
    const extra = { id: "root/m/extra", kind: "menuItem", props: { label: "x" } };
    rejects(full, [{ op: "insert", parent: "root/m", index: 100, node: extra }]);
    // The same insert after a remove keeps the count, and is accepted from the touched nodes alone.
    const swapped = patchOf(full, [
      { op: "remove", id: "root/m/i0" },
      { op: "insert", parent: "root/m", index: 99, node: extra },
    ]);
    expect(same(full, swapped)).toMatchObject({ result: { ok: true }, walks: 0 });
    // The same change is accepted incrementally when every kept child fits the new kind.
    const fitting = patchOf(mixed, [
      { op: "remove", id: "root/s/t" },
      { op: "set", id: "root/s", kind: "menu", props: { label: "m" } },
    ]);
    expect(same(mixed, fitting)).toMatchObject({ result: { ok: true }, walks: 0 });
  });

  test("limits_crossed_by_the_sum", () => {
    const tree = base();
    const record = acceptedBy(tree, factsOf(validator)) as Accepted;
    rejects(tree, [{ op: "insert", parent: "root/s", index: 0, node: text("root/s/u") }], {
      limits: { nodes: record.nodes },
    });
    rejects(tree, [{ op: "set", id: "root/a", kind: "text", props: { text: "a much longer text" } }], {
      limits: { bytes: record.bytes + 2 },
    });
    const deeper: UiNode = { id: "root/s/v", kind: "stack", props: {}, children: [text("root/s/v/w")] };
    rejects(tree, [{ op: "insert", parent: "root/s", index: 0, node: deeper }], { limits: { depth: record.depth } });
    // Expressions: 2,000 gated rows sit under the 10,000 bound; one more large insert crosses it.
    const gated = known(rows(2000, () => ({ when })));
    const expressions = (acceptedBy(gated, factsOf(validator)) as Accepted).expressions;
    const perRow = expressions / 2000;
    const needed = Math.ceil((10_000 - expressions) / perRow) + 1;
    const children = Array.from({ length: needed }, (_, i) => text(`root/g/${i}`, { when }));
    rejects(gated, [
      { op: "insert", parent: "root", index: 0, node: { id: "root/g", kind: "stack", props: {}, children } },
    ]);
  });

  test("reference_and_focus_targets_removed_or_gated", () => {
    rejects(base(), [{ op: "remove", id: "root/a" }]);
    rejects(base(), [{ op: "set", id: "root/a", kind: "text", props: { text: "a" }, when }]);
    // The ancestor of a focus target gains a `when`.
    rejects(base(), [{ op: "set", id: "root/s", kind: "stack", props: {}, when }], undefined, { focus: "root/s/t" });
    rejects(base(), [], undefined, { focus: "root/missing" });
  });

  test("kept_reference_is_rechecked_only_when_its_target_is_touched", () => {
    const field = (id: string, target: string): UiNode => ({
      id,
      kind: "textField",
      props: { label: "f", describedBy: target },
    });
    const nested = (): UiTree => {
      const tree = base();
      const children = [...(tree.root.children ?? []), field("root/g", "root/s/t")];
      return known({ ...tree, root: { ...tree.root, children } });
    };
    // A kept reference fails when an ancestor of its target gains a `when`, or its target is replaced by a gated node.
    rejects(nested(), [{ op: "set", id: "root/s", kind: "stack", props: {}, when }]);
    rejects(nested(), [{ op: "set", id: "root/s/t", kind: "text", props: { text: "t" }, when }]);
    // An append that names an existing node, and a move of a target, are accepted without a walk.
    for (const ops of [
      [{ op: "insert", parent: "root", index: 5, node: field("root/h", "root/a") }],
      [{ op: "move", id: "root/a", index: 3 }],
    ] as PatchOp[][]) {
      const tree = nested();
      const { result, walks } = same(tree, patchOf(tree, ops));
      expect(result.ok).toBe(true);
      expect(walks).toBe(0);
    }
  });
});

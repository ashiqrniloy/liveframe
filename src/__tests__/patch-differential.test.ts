import { expect, test } from "bun:test";
import type { PatchOp, TreePatch } from "../formats/tree-patch.ts";
import { applyPatch, diffTrees, type UiNode, type UiTree } from "../index.ts";
import { findNode } from "../validate/patch.ts";
import { applyPatch as applyPatchBefore050 } from "./fixtures/apply-patch-before-050.ts";
import { diffTrees022 } from "./fixtures/diff-trees-0.2.2.ts";

// A seeded generator, so a failure names a reproducible case.
let seed = 1;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2 ** 31;
  return seed / 2 ** 31;
};
const pick = (n: number) => Math.floor(random() * n);
const shuffle = <T>(values: T[]): T[] =>
  values
    .map((value) => [random(), value] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, value]) => value);

/** A list with nested children, so a moved node can itself have reordered children. */
function nodes(prefix: string, depth: number): UiNode[] {
  return Array.from({ length: 1 + pick(12) }, (_, i) => {
    const id = `${prefix}${i}`;
    const node: UiNode = { id, kind: "text", props: { text: id } };
    return depth > 0 && random() < 0.3 ? { ...node, kind: "stack", children: nodes(`${id}/`, depth - 1) } : node;
  });
}

/** Removes, inserts, reorders and edits children at every level; ids stay unique. */
function mutate(list: readonly UiNode[], fresh: () => string): UiNode[] {
  const kept = list
    .filter(() => random() > 0.2)
    .map((node) => {
      const edited = random() < 0.1 ? { ...node, props: { text: `${node.id}!` } } : node;
      return node.children ? { ...edited, children: mutate(node.children, fresh) } : edited;
    })
    .filter((node) => node.children === undefined || node.children.length > 0);
  for (let i = pick(4); i > 0; i--) kept.splice(pick(kept.length + 1), 0, { id: fresh(), kind: "text", props: {} });
  return random() < 0.7 ? shuffle(kept) : kept;
}

const tree = (children: UiNode[], revision: number): UiTree => ({
  format: "liveframe/1",
  catalogId: "test@1",
  surfaceId: "s",
  revision,
  root: { id: "root", kind: "stack", props: {}, children },
});

test("diff_trees_ops_identical_on_generated_reorders", () => {
  let added = 0;
  const fresh = () => `root/new${added++}`;
  let moves = 0;
  for (let n = 0; n < 1000; n++) {
    const before = nodes("root/n", 2);
    const after = mutate(before, fresh);
    if (!after.length) continue;
    const prev = tree(before, 1);
    const next = tree(after, 2);
    const result = diffTrees(prev, next);
    expect(JSON.stringify(result), `case ${n}`).toBe(JSON.stringify(diffTrees022(prev, next)));
    if (!result.ok) throw new Error(`case ${n}: ${JSON.stringify(result.errors)}`);
    moves += result.value.ops.filter((op) => op.op === "move").length;
    expect(applyPatch(prev, result.value), `case ${n}`).toEqual({ ok: true, value: next });
  }
  expect(moves).toBeGreaterThan(1000);
});

test("diff_trees_moves_a_large_shuffle_like_0_2_2", () => {
  const before = Array.from({ length: 2000 }, (_, i): UiNode => ({ id: `root/r${i}`, kind: "text", props: {} }));
  const prev = tree(before, 1);
  const next = tree(shuffle(before), 2);
  expect(JSON.stringify(diffTrees(prev, next))).toBe(JSON.stringify(diffTrees022(prev, next)));
});

/** Every node of a tree with its parent's id, in document order. */
function placed(node: UiNode, parent?: string): { node: UiNode; parent: string | undefined }[] {
  return [{ node, parent }, ...(node.children ?? []).flatMap((child) => placed(child, node.id))];
}

/** One random operation on `current`: mostly valid, sometimes not, so errors are compared too. */
function randomOp(current: UiTree, fresh: () => string): PatchOp {
  const all = placed(current.root);
  const some = all[pick(all.length)] as (typeof all)[number];
  const id = random() < 0.05 ? "root/missing" : some.node.id;
  const leaf = (): UiNode =>
    random() < 0.3
      ? {
          id: `${some.node.id}/${fresh()}`,
          kind: "stack",
          props: {},
          children: [{ id: `${some.node.id}/${fresh()}`, kind: "text", props: {} }],
        }
      : { id: random() < 0.03 ? some.node.id : `${some.node.id}/${fresh()}`, kind: "text", props: { text: "new" } };
  const length = some.node.children?.length ?? 0;
  switch (pick(7)) {
    case 0:
      return { op: "set", id, kind: some.node.kind, props: { text: `set ${fresh()}` } };
    case 1:
      return { op: "prop", id, path: "/text", value: `prop ${fresh()}` };
    case 2:
      return { op: "splice", id, path: "/list", index: pick(2), remove: pick(2), items: [pick(9)] };
    case 3:
      return { op: "insert", parent: id, index: pick(length + 2), node: leaf() };
    case 4:
      return { op: "insert", parent: id, index: pick(length + 1), nodes: [leaf(), leaf(), leaf()] };
    case 5:
      return { op: "remove", id };
    default: {
      const siblings = all.find((entry) => entry.node.id === some.parent)?.node.children?.length ?? 1;
      return { op: "move", id, index: pick(siblings + 1) };
    }
  }
}

test("apply_patch_matches_the_0_5_0_implementation", () => {
  seed = 50_9;
  let added = 0;
  const fresh = () => `x${added++}`;
  let failures = 0;
  let applied = 0;
  for (let n = 0; n < 300; n++) {
    const start = tree(nodes("root/n", 2), 1);
    // Every node may be spliced at `/list`; the oracle and the source each chain from their own last result.
    const listed = (node: UiNode): UiNode => ({
      ...node,
      props: { ...node.props, list: [1, 2] },
      ...(node.children ? { children: node.children.map(listed) } : {}),
    });
    const withList: UiTree = { ...start, root: listed(start.root) };
    let ours = withList;
    let theirs = withList;
    const history: UiTree[] = [withList];
    for (let step = 0; step < 12; step++) {
      // Now and then a patch goes to an older base, which then rebuilds the index it handed on.
      const back = random() < 0.15 ? pick(history.length) : history.length - 1;
      const baseOurs = back === history.length - 1 ? ours : (history[back] as UiTree);
      const baseTheirs = back === history.length - 1 ? theirs : (JSON.parse(JSON.stringify(history[back])) as UiTree);
      const patch: TreePatch = {
        format: "liveframe/tree-patch/1",
        catalogId: baseOurs.catalogId,
        surfaceId: baseOurs.surfaceId,
        base: baseOurs.revision,
        revision: baseOurs.revision + 1,
        ops: Array.from({ length: 1 + pick(6) }, () => randomOp(baseOurs, fresh)),
      };
      const got = applyPatch(baseOurs, patch);
      const want = applyPatchBefore050(baseTheirs, patch);
      expect(JSON.stringify(got), `case ${n} step ${step}`).toBe(JSON.stringify(want));
      if (!got.ok || !want.ok) {
        failures++;
        continue;
      }
      applied++;
      if (back !== history.length - 1) continue;
      ours = got.value;
      theirs = want.value;
      history.push(ours);
      // The carried index answers as a fresh walk does; an id two nodes hold has no one answer.
      const every = placed(ours.root);
      const counts = new Map<string, number>();
      for (const { node } of every) counts.set(node.id, (counts.get(node.id) ?? 0) + 1);
      for (const { node } of every) if (counts.get(node.id) === 1) expect(findNode(ours, node.id)).toBe(node);
    }
  }
  expect(failures).toBeGreaterThan(100);
  expect(applied).toBeGreaterThan(1000);
});

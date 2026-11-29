import type { LiveframeError, Result } from "../errors.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { type PatchOp, type TreePatch, validateTreePatch } from "../formats/tree-patch.ts";
import { realmError } from "../internal.ts";
import { difference } from "./difference.ts";

/** One node of a tree's index: the node and its parent's id (`undefined` at the root). */
export type Entry = { readonly node: UiNode; readonly parentId: string | undefined };
/** A tree's nodes by id. An id more than one node holds maps to all of them; a validated tree has none. */
export type TreeIndex = ReadonlyMap<string, Entry | readonly Entry[]>;
type Index = Map<string, Entry | readonly Entry[]>;
const entriesOf = (found: Entry | readonly Entry[] | undefined): readonly Entry[] =>
  found === undefined ? [] : "node" in found ? [found] : found;
function put(index: Index, entry: Entry): void {
  const found = index.get(entry.node.id);
  index.set(entry.node.id, found === undefined ? entry : [...entriesOf(found), entry]);
}

const indexes = new WeakMap<UiTree, TreeIndex>();
/** @internal A tree's index, built once on first use and kept while the tree lives. */
export function indexTree(tree: UiTree): TreeIndex {
  const cached = indexes.get(tree);
  if (cached) return cached;
  const index: Index = new Map();
  const pending: Entry[] = [{ node: tree.root, parentId: undefined }];
  while (pending.length) {
    const entry = pending.pop();
    if (!entry) break;
    put(index, entry);
    for (const node of entry.node.children ?? []) pending.push({ node, parentId: entry.node.id });
  }
  indexes.set(tree, index);
  return index;
}

/** The node with `id` in a validated tree, whose ids are unique; the index is shared with `applyPatch`. */
export function findNode(tree: UiTree, id: string): UiNode | undefined {
  return entriesOf(indexTree(tree).get(id))[0]?.node;
}
const failure = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});

/**
 * Apply structural edits atomically, sharing untouched subtrees. The base must be validated.
 * Validate the whole result before accepting/serving it. Caller-owned trees and nested
 * values must remain immutable while in use; this function neither mutates nor freezes them.
 */
export function applyPatch(base: UiTree, patch: unknown): Result<UiTree> {
  const applied = applyIndexed(base, patch);
  return applied.ok ? { ok: true, value: applied.value.tree } : applied;
}

/**
 * @internal Keep `index` as the index of `tree`. Only for an index `applyIndexed` carried to a tree whose ids
 * a validator has proved unique, so it describes that tree exactly and `applyPatch` need not rebuild it.
 */
export function keepIndex(tree: UiTree, index: TreeIndex): void {
  indexes.set(tree, index);
}

/**
 * @internal `applyPatch`, also returning the base's index carried to the result: each touched entry points at
 * its replacement, inserted entries are added and removed ones deleted. Exact when the result's ids are unique.
 */
export function applyIndexed(
  base: UiTree,
  patch: unknown,
): Result<{ readonly tree: UiTree; readonly index: TreeIndex }> {
  const error = realmError(base);
  if (error) return { ok: false, errors: [error] };
  const checked = validateTreePatch(patch);
  if (!checked.ok) return checked;
  const doc = checked.value;
  if (doc.surfaceId !== base.surfaceId) return failure("stale-patch", "/surfaceId", "Patch surface differs from base");
  if (doc.base !== base.revision) return failure("stale-patch", "/base", "Patch base revision differs from tree");
  if (doc.catalogId !== base.catalogId)
    return failure("invalid-document", "/catalogId", "Patch catalog differs from base");
  // Each application owns its index map; cached entries always describe the original tree.
  const index: Index = new Map(indexTree(base));
  const replacements = new Map<Entry, UiNode>();
  const current = (entry: Entry) => replacements.get(entry) ?? entry.node;
  /** The entry whose node holds `node` as a child. Only a base with duplicate ids needs the containment test. */
  function parentOf(entry: Entry, node: UiNode): Entry | undefined {
    if (entry.parentId === undefined) return undefined;
    const found = index.get(entry.parentId);
    if (found === undefined || "node" in found) return found;
    return found.find((candidate) => current(candidate).children?.includes(node));
  }
  let root = base.root;
  function update(entry: Entry, node: UiNode) {
    let old = current(entry);
    replacements.set(entry, node);
    let child = entry;
    let replacement = node;
    for (let parent = parentOf(child, old); parent; parent = parentOf(child, old)) {
      const before = current(parent);
      const children = (before.children ?? []).slice();
      for (let at = children.indexOf(old); at >= 0; at = children.indexOf(old, at + 1)) children[at] = replacement;
      replacement = { ...before, children };
      old = before;
      replacements.set(parent, replacement);
      child = parent;
    }
    root = replacement;
  }
  function add(node: UiNode, parentId: string) {
    const pending: Entry[] = [{ node, parentId }];
    while (pending.length) {
      const entry = pending.pop();
      if (!entry) break;
      put(index, entry);
      for (const child of entry.node.children ?? []) pending.push({ node: child, parentId: entry.node.id });
    }
  }
  function remove(entry: Entry) {
    const pending = [entry];
    while (pending.length) {
      const target = pending.pop();
      if (!target) break;
      const rest = entriesOf(index.get(target.node.id)).filter((value) => value !== target);
      if (rest.length) index.set(target.node.id, rest.length === 1 ? (rest[0] as Entry) : rest);
      else index.delete(target.node.id);
      // Each child is one entry; two entries alike in node and parent stand for the same place.
      for (const child of current(target).children ?? []) {
        const found = entriesOf(index.get(child.id)).find(
          (candidate) => candidate.parentId === target.node.id && current(candidate) === child,
        );
        if (found) pending.push(found);
      }
    }
  }
  function edit(op: PatchOp, entry: Entry, path: string): Result<void> {
    const node = current(entry);
    if (op.op === "set") {
      const { op: _op, ...own } = op;
      update(entry, { ...own, ...(node.children !== undefined ? { children: node.children } : {}) });
      return { ok: true, value: undefined };
    }
    if (op.op === "insert") {
      const children = node.children?.slice() ?? [];
      if (op.index > children.length) return failure("invalid-document", `${path}/index`, "Index outside children");
      children.splice(op.index, 0, op.node);
      update(entry, { ...node, children });
      add(op.node, node.id);
      return { ok: true, value: undefined };
    }
    {
      const parentEntry = parentOf(entry, node);
      if (!parentEntry) return failure("invalid-document", `${path}/id`, "Cannot remove or move root");
      const parent = current(parentEntry);
      const children = [...(parent.children ?? [])];
      const position = children.indexOf(node);
      if (op.op === "move" && op.index >= children.length)
        return failure("invalid-document", `${path}/index`, "Index outside remaining children");
      if (op.op === "move" && op.index === position) return { ok: true, value: undefined };
      children.splice(position, 1);
      if (op.op === "move") children.splice(op.index, 0, node);
      else remove(entry);
      const { children: _children, ...own } = parent;
      update(parentEntry, children.length ? { ...own, children } : own);
    }
    return { ok: true, value: undefined };
  }
  for (const [i, op] of doc.ops.entries()) {
    const field = op.op === "insert" ? "parent" : "id";
    const id = op.op === "insert" ? op.parent : op.id;
    const path = `/ops/${i}`;
    const entry = index.get(id);
    if (!entry) return failure("not-found", `${path}/${field}`, "Unknown target node");
    if (!("node" in entry)) return failure("duplicate-key", `${path}/${field}`, "Ambiguous target node");
    const edited = edit(op, entry, path);
    if (!edited.ok) return edited;
  }
  for (const [entry, node] of replacements)
    if (index.get(node.id) === entry) index.set(node.id, { node, parentId: entry.parentId });
  const { focus: _focus, ...framing } = base;
  const focus = doc.focus === undefined ? base.focus : doc.focus;
  const tree: UiTree =
    focus === null || focus === undefined
      ? { ...framing, revision: doc.revision, root }
      : { ...framing, revision: doc.revision, focus, root };
  return { ok: true, value: { tree, index } };
}

/**
 * Emits reverse removes, then left-to-right inserts and moves, and visits each kept child. Past index
 * i, the patched list holds the kept children in their old order minus the ones a move already took,
 * and `first` points at the first of them, so no array is spliced. Ids are unique in a valid tree.
 */
function diffChildren(before: UiNode, after: UiNode, ops: PatchOp[], visit: (before: UiNode, after: UiNode) => void) {
  const prior = before.children ?? [];
  const wanted = new Set((after.children ?? []).map((child) => child.id));
  const retained = new Map(prior.map((child) => [child.id, child]));
  const removes = ops.length;
  for (let i = prior.length - 1; i >= 0; i--) {
    const child = prior[i] as UiNode;
    if (!wanted.has(child.id)) ops.push({ op: "remove", id: child.id });
  }
  const kept = ops.length === removes ? prior : prior.filter((child) => wanted.has(child.id));
  const moved = new Set<UiNode>();
  let first = 0;
  for (const [i, child] of (after.children ?? []).entries()) {
    while (first < kept.length && moved.has(kept[first] as UiNode)) first++;
    const old = retained.get(child.id);
    if (!old) {
      ops.push({ op: "insert", parent: after.id, index: i, node: child });
      continue;
    }
    if (kept[first] === old) first++;
    else {
      ops.push({ op: "move", id: child.id, index: i });
      moved.add(old);
    }
    visit(old, child);
  }
}

/** @internal Whether a node's own fields, everything but `children`, differ: the test that makes a `set`. */
export function ownChanged(before: UiNode, after: UiNode): boolean {
  return (
    before.kind !== after.kind ||
    before.variant !== after.variant ||
    difference(before.props, after.props) !== undefined ||
    difference(before.style, after.style) !== undefined ||
    difference(before.events, after.events) !== undefined ||
    difference(before.when, after.when) !== undefined ||
    difference(before.bind, after.bind) !== undefined
  );
}

/** Diff validated, immutable SDK-form trees; send the whole tree if diffing fails. */
export function diffTrees(prev: UiTree, next: UiTree): Result<TreePatch> {
  for (const tree of [prev, next]) {
    const error = realmError(tree);
    if (error) return { ok: false, errors: [error] };
  }
  if (prev.catalogId !== next.catalogId) return failure("invalid-document", "/catalogId", "Diff catalogs differ");
  if (prev.surfaceId !== next.surfaceId) return failure("invalid-document", "/surfaceId", "Diff surfaces differ");
  if (next.revision <= prev.revision)
    return failure("invalid-document", "/revision", "Expected revision greater than previous tree");
  for (const tree of [prev, next]) {
    const pending = [tree.root];
    while (pending.length) {
      const node = pending.pop();
      if (!node) break;
      const error = realmError(node, "/root");
      if (error) return { ok: false, errors: [error] };
      if (node.children?.length === 0)
        return failure("invalid-document", "/root", "Diff requires omitted empty children; send the whole tree");
      pending.push(...(node.children ?? []));
    }
  }
  const ops: PatchOp[] = [];
  function visit(before: UiNode, after: UiNode) {
    if (ownChanged(before, after)) {
      const { children: _children, ...own } = after;
      ops.push({ op: "set", ...own });
    }
    if (before.children || after.children) diffChildren(before, after, ops, visit);
  }
  visit(prev.root, next.root);
  return {
    ok: true,
    value: {
      format: "liveframe/tree-patch/1",
      catalogId: prev.catalogId,
      surfaceId: prev.surfaceId,
      base: prev.revision,
      revision: next.revision,
      ...(prev.focus === next.focus ? {} : { focus: next.focus ?? null }),
      ops,
    },
  };
}

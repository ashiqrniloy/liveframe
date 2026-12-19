import type { LiveframeError, Result } from "../errors.ts";
import type { Json, UiNode, UiTree } from "../formats/tree.ts";
import { type PatchOp, type TreePatch, validateTreePatch } from "../formats/tree-patch.ts";
import { at, realmError } from "../internal.ts";
import { difference } from "./difference.ts";

/** One node of a tree's index: the node and its parent's id (`undefined` at the root). */
export type Entry = { readonly node: UiNode; readonly parentId: string | undefined };
/** A tree's nodes by id. An id more than one node holds maps to all of them; a validated tree has none. */
export type TreeIndex = ReadonlyMap<string, Entry | readonly Entry[]>;
type Found = Entry | readonly Entry[];
type Index = Map<string, Found>;
const entriesOf = (found: Found | undefined): readonly Entry[] =>
  found === undefined ? [] : "node" in found ? [found] : found;
/** Indexes that have held an id for two nodes: an index carried through them may not be exact. */
const ambiguous = new WeakSet<Index>();
/** Adds `entry` through `write`; an id already held becomes a list and marks the index ambiguous. */
function put(
  index: Index,
  entry: Entry,
  write: (id: string, found: Found) => void = (id, found) => index.set(id, found),
): void {
  const found = index.get(entry.node.id);
  if (found !== undefined) ambiguous.add(index);
  write(entry.node.id, found === undefined ? entry : [...entriesOf(found), entry]);
}

const indexes = new WeakMap<UiTree, Index>();
/** The index of `tree`, built once on first use and kept while the tree lives or until an apply hands it on. */
function indexOf(tree: UiTree): Index {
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
/**
 * Each children array an application copied: the number of the array it was copied from, and the lowest index the
 * application changed in the copy since. Below that index the copy holds the source's own child objects at the same
 * positions, so a pass that compares the two by identity can start there. Keyed by the copy's
 * identity: an array this module did not copy, such as a copy of a tree made elsewhere, has no entry. The source is
 * named by a number, not held: it is itself a copy with a record, so a reference would keep every earlier children
 * array of a stream alive through the chain.
 */
const copies = new WeakMap<readonly UiNode[], { readonly source: number; from: number }>();
/** The number of each array a copy was made from. */
const sources = new WeakMap<readonly unknown[], number>();
let sourceCount = 0;

/**
 * @internal How many leading children of `after` are `before`'s own objects at the same positions, as an
 * application that copied `before` into `after` recorded it; 0 when no application did.
 */
export function inPlacePrefix(after: readonly unknown[], before: readonly unknown[] | undefined): number {
  if (!before?.length) return 0;
  const copy = copies.get(after as readonly UiNode[]);
  if (!copy || sources.get(before) !== copy.source) return 0;
  return Math.min(copy.from, after.length, before.length);
}

/** A copy of `source` that records its source, for `inPlacePrefix`. */
function copied(source: readonly UiNode[]): UiNode[] {
  let number = sources.get(source);
  if (number === undefined) {
    number = ++sourceCount;
    sources.set(source, number);
  }
  const copy = source.slice();
  copies.set(copy, { source: number, from: copy.length });
  return copy;
}

/** Notes that a copied children array changes from index `at` on. */
function changed(children: readonly UiNode[], at: number): void {
  const copy = copies.get(children);
  if (copy && at < copy.from) copy.from = Math.max(0, at);
}

/** @internal A tree's index, built once on first use and kept while the tree lives. */
export const indexTree = (tree: UiTree): TreeIndex => indexOf(tree);

/** The node with `id` in a validated tree, whose ids are unique; the index is shared with `applyPatch`. */
export function findNode(tree: UiTree, id: string): UiNode | undefined {
  return entriesOf(indexTree(tree).get(id))[0]?.node;
}
const failure = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});

type Props = UiNode["props"];
type Container = Readonly<Record<string, Json>> | readonly Json[];
type Fine = Extract<PatchOp, { op: "prop" | "splice" }>;
/** Keys a pointer may not name, as element sections refuse them (LF-27). */
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const INDEX = /^(0|[1-9][0-9]*)$/;
const isContainer = (value: Json | undefined): value is Container => typeof value === "object" && value !== null;

/** The member `key` names in a container, if it holds one. */
function member(container: Container, key: string): Json | undefined {
  if (!Array.isArray(container)) return Object.hasOwn(container, key) ? (container as Props)[key] : undefined;
  return INDEX.test(key) && Number(key) < container.length ? container[Number(key)] : undefined;
}

/** A copy of `container` with `key` set to `value`, or without it when `value` is `undefined`. */
function replaced(container: Container, key: string, value: Json | undefined): Container {
  if (Array.isArray(container)) {
    const copy = container.slice();
    copy[Number(key)] = value as Json;
    return copy;
  }
  if (value !== undefined) return { ...(container as Props), [key]: value };
  const { [key]: _old, ...rest } = container as Props;
  return rest;
}

/** The nodes an `insert` carries, in order. */
const insertedBy = (op: Extract<PatchOp, { op: "insert" }>): readonly UiNode[] =>
  "nodes" in op ? op.nodes : [op.node];

/** `node` after a `set`, `prop` or `splice`: its id and children are kept. */
function replacement(
  node: UiNode,
  op: Extract<PatchOp, { op: "set" | "prop" | "splice" }>,
  at: string,
): Result<UiNode> {
  if (op.op !== "set") {
    const props = editProps(node.props, op, at);
    return props.ok ? { ok: true, value: { ...node, props: props.value } } : props;
  }
  const { op: _op, ...own } = op;
  return { ok: true, value: node.children === undefined ? own : { ...own, children: node.children } };
}

/**
 * `props` with a `prop` or `splice` operation applied, copying only the containers on its path (spec §9.1).
 * The schema has checked the pointer's grammar and its 1 to 8 segments.
 */
function editProps(props: Props, op: Fine, at: string): Result<Props> {
  const keys = op.path
    .slice(1)
    .split("/")
    .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
  if (keys.some((key) => PROTOTYPE_KEYS.has(key)))
    return failure("invalid-document", `${at}/path`, "Pointer names a prototype key");
  const parents: Container[] = [props];
  for (const key of keys.slice(0, -1)) {
    const next = member(parents[parents.length - 1] as Container, key);
    if (!isContainer(next)) return failure("invalid-document", `${at}/path`, "Pointer does not resolve");
    parents.push(next);
  }
  const parent = parents[parents.length - 1] as Container;
  const last = keys[keys.length - 1] as string;
  const found = member(parent, last);
  let value: Json | undefined;
  if (op.op === "prop") {
    const array = Array.isArray(parent);
    if (array ? found === undefined : op.value === undefined && found === undefined)
      return failure("invalid-document", `${at}/path`, "Pointer does not resolve");
    if (array && op.value === undefined)
      return failure("invalid-document", `${at}/path`, "Remove an array item with splice");
    value = op.value;
  } else {
    if (!Array.isArray(found)) return failure("invalid-document", `${at}/path`, "Splice target is not an array");
    if (op.index > found.length) return failure("invalid-document", `${at}/index`, "Index outside the array");
    if (op.remove > found.length - op.index)
      return failure("invalid-document", `${at}/remove`, "Removes past the end of the array");
    const items = found.slice();
    items.splice(op.index, op.remove, ...(op.items ?? []));
    value = items;
  }
  for (let i = keys.length - 1; i >= 0; i--)
    value = replaced(parents[i] as Container, keys[i] as string, value) as Json;
  return { ok: true, value: value as Props };
}

/**
 * Apply structural edits atomically, sharing untouched subtrees. The base must be validated.
 * Validate the whole result before accepting/serving it. Caller-owned trees and nested
 * values must remain immutable while in use; this function neither mutates nor freezes them.
 */
export function applyPatch(base: UiTree, patch: unknown): Result<UiTree> {
  const applied = applyIndexed(base, patch);
  if (!applied.ok) return applied;
  // An exact index describes the result as a walk would, so the result keeps it and the base rebuilds its own.
  applied.value.settle(applied.value.exact);
  return { ok: true, value: applied.value.tree };
}

/** @internal An applied patch whose index is still in hand: the caller settles it once, before anything reads it. */
export type Applied = {
  readonly tree: UiTree;
  /** What the base's index held for `id` before the application: a view of the base for the caller's checks. */
  readonly baseEntry: (id: string) => Entry | readonly Entry[] | undefined;
  /** Whether the carried index is exactly the tree's: no id was held by two nodes at any point. */
  readonly exact: boolean;
  /** `true` hands the base's index to the tree; `false` gives it back to the base as it was. */
  readonly settle: (keep: boolean) => void;
};

/**
 * @internal `applyPatch`, carrying the base's index to the result in place instead of copying it: each touched
 * entry points at its replacement, inserted entries are added and removed ones deleted, and each change is logged
 * so the base's index can be given back. Until `settle`, the index is the result's, and the base is read through
 * `baseEntry`. A failed application gives it back before returning. Exact when the result's ids are unique.
 */
export function applyIndexed(base: UiTree, patch: unknown): Result<Applied> {
  const error = realmError(base);
  if (error) return { ok: false, errors: [error] };
  const checked = validateTreePatch(patch);
  if (!checked.ok) return checked;
  const doc = checked.value;
  if (doc.surfaceId !== base.surfaceId) return failure("stale-patch", "/surfaceId", "Patch surface differs from base");
  if (doc.base !== base.revision) return failure("stale-patch", "/base", "Patch base revision differs from tree");
  if (doc.catalogId !== base.catalogId)
    return failure("invalid-document", "/catalogId", "Patch catalog differs from base");
  const index = indexOf(base);
  const wasAmbiguous = ambiguous.has(index);
  /** The base's value of each id the application changed, so the work to give the index back grows with the patch. */
  const previous = new Map<string, Found | undefined>();
  function write(id: string, found: Found | undefined) {
    if (!previous.has(id)) previous.set(id, index.get(id));
    if (found === undefined) index.delete(id);
    else index.set(id, found);
  }
  function restore() {
    for (const [id, found] of previous) found === undefined ? index.delete(id) : index.set(id, found);
    if (!wasAmbiguous) ambiguous.delete(index);
  }
  const replacements = new Map<Entry, UiNode>();
  const current = (entry: Entry) => replacements.get(entry) ?? entry.node;
  /** Nodes this application made. Their children arrays are its own too, so it changes them in place. */
  const made = new Set<UiNode>();
  /** The entry whose node holds `node` as a child. Only a base with duplicate ids needs the containment test. */
  function parentOf(entry: Entry, node: UiNode): Entry | undefined {
    if (entry.parentId === undefined) return undefined;
    const found = index.get(entry.parentId);
    if (found === undefined || "node" in found) return found;
    return found.find((candidate) => current(candidate).children?.includes(node));
  }
  let root = base.root;
  /** Puts `node` in `entry`'s place. Each ancestor is copied once per application, after that changed in place. */
  function update(entry: Entry, node: UiNode) {
    let old = current(entry);
    replacements.set(entry, node);
    let child = entry;
    let replacement = node;
    for (let parent = parentOf(child, old); parent; parent = parentOf(child, old)) {
      const before = current(parent);
      // A node this application made is already in the result, and so is every ancestor of it.
      if (made.has(before)) {
        swap(before.children as UiNode[], old, replacement);
        return;
      }
      const children = swap(before.children ? copied(before.children) : [], old, replacement);
      replacement = { ...before, children };
      made.add(replacement);
      old = before;
      replacements.set(parent, replacement);
      child = parent;
    }
    root = replacement;
  }
  /** `entry`'s node as one this application made, with its own children array, copied at most once. */
  function own(entry: Entry): Working {
    const node = current(entry);
    if (made.has(node)) {
      const working = node as unknown as Working;
      working.children ??= [];
      return working;
    }
    const copy = { ...node, children: node.children ? copied(node.children) : [] };
    update(entry, copy);
    made.add(copy);
    return copy;
  }
  function add(nodes: readonly UiNode[], parentId: string) {
    const pending: Entry[] = nodes.map((node) => ({ node, parentId }));
    while (pending.length) {
      const entry = pending.pop();
      if (!entry) break;
      put(index, entry, write);
      for (const child of entry.node.children ?? []) pending.push({ node: child, parentId: entry.node.id });
    }
  }
  function remove(entry: Entry) {
    const pending = [entry];
    while (pending.length) {
      const target = pending.pop();
      if (!target) break;
      const rest = entriesOf(index.get(target.node.id)).filter((value) => value !== target);
      write(target.node.id, rest.length === 0 ? undefined : rest.length === 1 ? (rest[0] as Entry) : rest);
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
    if (op.op === "set" || op.op === "prop" || op.op === "splice") {
      const replaced = replacement(node, op, path);
      if (!replaced.ok) return replaced;
      // The replacement keeps the node's children array, which is this application's own when the node is.
      if (made.has(node)) made.add(replaced.value);
      update(entry, replaced.value);
      return { ok: true, value: undefined };
    }
    if (op.op === "insert") {
      if (op.index > (node.children?.length ?? 0))
        return failure("invalid-document", `${path}/index`, "Index outside children");
      const nodes = insertedBy(op);
      const children = own(entry).children;
      children.splice(op.index, 0, ...nodes);
      changed(children, op.index);
      add(nodes, node.id);
      return { ok: true, value: undefined };
    }
    return relocate(op, entry, node, path);
  }
  /** A `remove` or `move`: the parent's children array is changed in place once the application owns it. */
  function relocate(op: Extract<PatchOp, { op: "remove" | "move" }>, entry: Entry, node: UiNode, path: string) {
    const parentEntry = parentOf(entry, node);
    if (!parentEntry) return failure("invalid-document", `${path}/id`, "Cannot remove or move root");
    const length = current(parentEntry).children?.length ?? 0;
    const position = current(parentEntry).children?.indexOf(node) ?? -1;
    if (op.op === "move" && op.index >= length)
      return failure("invalid-document", `${path}/index`, "Index outside remaining children");
    if (op.op === "move" && op.index === position) return done;
    const parent: { children?: UiNode[] } = own(parentEntry);
    const children = parent.children ?? [];
    children.splice(position, 1);
    if (op.op === "move") children.splice(op.index, 0, node);
    else remove(entry);
    changed(children, op.op === "move" ? Math.min(position, op.index) : position);
    // As a copy without the member and then with it: `children` goes last, and an empty list is omitted.
    delete parent.children;
    if (children.length) parent.children = children;
    return done;
  }
  function run(): Result<UiTree> {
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
      if (index.get(node.id) === entry) write(node.id, { node, parentId: entry.parentId });
    return { ok: true, value: framed(base, doc, root) };
  }
  let ran: Result<UiTree>;
  try {
    ran = run();
  } catch (error) {
    restore();
    throw error;
  }
  if (!ran.ok) {
    restore();
    return ran;
  }
  let settled = false;
  return {
    ok: true,
    value: {
      tree: ran.value,
      baseEntry: (id) => (previous.has(id) ? previous.get(id) : index.get(id)),
      exact: !ambiguous.has(index),
      settle(keep) {
        if (settled) return;
        settled = true;
        if (!keep) return restore();
        indexes.delete(base);
        indexes.set(ran.value, index);
      },
    },
  };
}

const done: Result<void> = { ok: true, value: undefined };

/** The patched tree: the base's fields, the patch's revision and focus, and the new root. */
function framed(base: UiTree, doc: TreePatch, root: UiNode): UiTree {
  const { focus: _focus, ...framing } = base;
  const focus = doc.focus === undefined ? base.focus : doc.focus;
  return focus === null || focus === undefined
    ? { ...framing, revision: doc.revision, root }
    : { ...framing, revision: doc.revision, focus, root };
}

/** A node an application made and still changes: its children array is its own. */
type Working = { children: UiNode[] };

/** Replaces every `old` in `children` with `node`, by identity. */
function swap(children: UiNode[], old: UiNode, node: UiNode): UiNode[] {
  for (let at = children.indexOf(old); at >= 0; at = children.indexOf(old, at + 1)) {
    children[at] = node;
    changed(children, at);
  }
  return children;
}

/**
 * Emits reverse removes, then left-to-right inserts and moves, and visits each kept child. Past index
 * i, the patched list holds the kept children in their old order minus the ones a move already took,
 * and `first` points at the first of them, so no array is spliced. Ids are unique in a valid tree.
 */
function diffChildren(
  before: UiNode,
  after: UiNode,
  ops: PatchOp[],
  visit: (before: UiNode, after: UiNode) => void,
  fine: boolean,
) {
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
  // With `fine`, adjacent inserts become one insert of `nodes`: the last insert this loop pushed, while it is last.
  let run: { op: PatchOp; readonly index: number; readonly nodes: UiNode[] } | undefined;
  let first = 0;
  for (const [i, child] of (after.children ?? []).entries()) {
    while (first < kept.length && moved.has(kept[first] as UiNode)) first++;
    const old = retained.get(child.id);
    if (!old) {
      if (fine && run && ops[ops.length - 1] === run.op && run.index + run.nodes.length === i) {
        run.nodes.push(child);
        if (run.nodes.length === 2) {
          run.op = { op: "insert", parent: after.id, index: run.index, nodes: run.nodes };
          ops[ops.length - 1] = run.op;
        }
        continue;
      }
      const op: PatchOp = { op: "insert", parent: after.id, index: i, node: child };
      ops.push(op);
      run = { op, index: i, nodes: [child] };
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
    difference(before.bind, after.bind) !== undefined ||
    difference(before.keys, after.keys) !== undefined ||
    difference(before.drag, after.drag) !== undefined ||
    difference(before.drop, after.drop) !== undefined
  );
}

/** A pointer's segments: `prop` and `splice` reach at most this deep into `props`. */
const MAX_SEGMENTS = 8;

/** Where a props comparison puts the operations it finds. */
type FineWalk = { readonly id: string; readonly ops: PatchOp[] };
const same = (a: Json | undefined, b: Json | undefined) => difference(a, b) === undefined;
/** Whether `b` replaces `a` as a container of the same shape that a pointer of `depth` segments may enter. */
const enters = (a: Json | undefined, b: Json | undefined, depth: number): boolean =>
  isContainer(a) &&
  isContainer(b) &&
  Array.isArray(a) === Array.isArray(b) &&
  depth <= (Array.isArray(b) ? MAX_SEGMENTS : MAX_SEGMENTS - 1);

/** Adds the operations from `a` to `b` at `path`; false when one would name a prototype key. */
function compareProps(walk: FineWalk, a: Container, b: Container, path: string, depth: number): boolean {
  return Array.isArray(a)
    ? compareItems(walk, a, b as readonly Json[], path, depth)
    : compareMembers(walk, a as Props, b as Props, path, depth);
}

/** One `splice` over the run between the equal prefix and suffix, or the one container that changed in place. */
function compareItems(walk: FineWalk, a: readonly Json[], b: readonly Json[], path: string, depth: number): boolean {
  const shorter = Math.min(a.length, b.length);
  let start = 0;
  while (start < shorter && same(a[start], b[start])) start++;
  let end = 0;
  while (end < shorter - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
  const remove = a.length - start - end;
  const items = b.slice(start, b.length - end);
  if (remove === 1 && items.length === 1 && enters(a[start], items[0], depth + 1))
    return compareProps(walk, a[start] as Container, items[0] as Container, at(path, start), depth + 1);
  walk.ops.push({ op: "splice", id: walk.id, path, index: start, remove, ...(items.length ? { items } : {}) });
  return true;
}

/** A `prop` per member deleted, added or replaced; a member of the same shape is entered. */
function compareMembers(walk: FineWalk, was: Props, now: Props, path: string, depth: number): boolean {
  for (const key of Object.keys(was)) {
    if (Object.hasOwn(now, key)) continue;
    if (PROTOTYPE_KEYS.has(key)) return false;
    walk.ops.push({ op: "prop", id: walk.id, path: at(path, key) });
  }
  for (const key of Object.keys(now)) {
    const kept = Object.hasOwn(was, key);
    const value = now[key] as Json;
    if (kept && same(was[key], value)) continue;
    if (PROTOTYPE_KEYS.has(key)) return false;
    if (!kept || !enters(was[key], value, depth + 1))
      walk.ops.push({ op: "prop", id: walk.id, path: at(path, key), value });
    else if (!compareProps(walk, was[key] as Container, value as Container, at(path, key), depth + 1)) return false;
  }
  return true;
}

/**
 * The `prop` and `splice` operations that turn `before`'s props into `after`'s, when only props differ, no pointer
 * names a prototype key, and they are smaller as JSON than `set`; otherwise `undefined`, and the caller sends `set`.
 */
function fineOps(before: UiNode, after: UiNode, set: PatchOp): PatchOp[] | undefined {
  const { props: _before, children: _beforeChildren, ...ownBefore } = before;
  const { props: _after, children: _afterChildren, ...ownAfter } = after;
  if (difference(ownBefore, ownAfter) !== undefined) return undefined;
  const walk: FineWalk = { id: after.id, ops: [] };
  if (!compareProps(walk, before.props, after.props, "", 0)) return undefined;
  return JSON.stringify(walk.ops).length < JSON.stringify([set]).length ? walk.ops : undefined;
}

/**
 * Diff validated, immutable SDK-form trees; send the whole tree if diffing fails. With `fine`, a node whose props
 * alone changed gets `prop` and `splice` operations when they are smaller than `set`, and adjacent inserted children
 * one `insert` of `nodes`; a client older than 0.5.0 rejects those (spec §9.1).
 */
export function diffTrees(prev: UiTree, next: UiTree, options: { readonly fine?: boolean } = {}): Result<TreePatch> {
  const fine = options.fine === true;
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
      const set: PatchOp = { op: "set", ...own };
      const edits = fine ? fineOps(before, after, set) : undefined;
      if (edits) ops.push(...edits);
      else ops.push(set);
    }
    if (before.children || after.children) diffChildren(before, after, ops, visit, fine);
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

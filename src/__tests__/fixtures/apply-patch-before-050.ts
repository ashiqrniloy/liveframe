// The tree-patch apply as it stood before plan 050 Task 9 (src/validate/patch.ts at 0f107ee), kept as the
// oracle for patch-differential.test.ts. Not exported by the package; never edit it to follow the source.
import type { LiveframeError, Result } from "../../errors.ts";
import type { Json, UiNode, UiTree } from "../../formats/tree.ts";
import { type PatchOp, validateTreePatch } from "../../formats/tree-patch.ts";
import { realmError } from "../../internal.ts";

/** One node of a tree's index: the node and its parent's id (`undefined` at the root). */
type Entry = { readonly node: UiNode; readonly parentId: string | undefined };
/** A tree's nodes by id. An id more than one node holds maps to all of them; a validated tree has none. */
type TreeIndex = ReadonlyMap<string, Entry | readonly Entry[]>;
type Index = Map<string, Entry | readonly Entry[]>;
const entriesOf = (found: Entry | readonly Entry[] | undefined): readonly Entry[] =>
  found === undefined ? [] : "node" in found ? [found] : found;
function put(index: Index, entry: Entry): void {
  const found = index.get(entry.node.id);
  index.set(entry.node.id, found === undefined ? entry : [...entriesOf(found), entry]);
}

const indexes = new WeakMap<UiTree, TreeIndex>();
/** @internal A tree's index, built once on first use and kept while the tree lives. */
function indexTree(tree: UiTree): TreeIndex {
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
  return applied.ok ? { ok: true, value: applied.value.tree } : applied;
}

/**
 * @internal `applyPatch`, also returning the base's index carried to the result: each touched entry points at
 * its replacement, inserted entries are added and removed ones deleted. Exact when the result's ids are unique.
 */
function applyIndexed(base: UiTree, patch: unknown): Result<{ readonly tree: UiTree; readonly index: TreeIndex }> {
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
  function add(nodes: readonly UiNode[], parentId: string) {
    const pending: Entry[] = nodes.map((node) => ({ node, parentId }));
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
    if (op.op === "set" || op.op === "prop" || op.op === "splice") {
      const replaced = replacement(node, op, path);
      if (!replaced.ok) return replaced;
      update(entry, replaced.value);
      return { ok: true, value: undefined };
    }
    if (op.op === "insert") {
      const children = node.children?.slice() ?? [];
      if (op.index > children.length) return failure("invalid-document", `${path}/index`, "Index outside children");
      const nodes = insertedBy(op);
      children.splice(op.index, 0, ...nodes);
      update(entry, { ...node, children });
      add(nodes, node.id);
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

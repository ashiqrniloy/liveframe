import type { Result } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { type Accepted, acceptedBy, ownsSets, recordAccepted, release } from "./accepted.ts";
import { isGated } from "./bindings.ts";
import { type CompiledValidator, factsOf } from "./compile.ts";
import { type Applied, applyIndexed, inPlacePrefix } from "./patch.ts";
import {
  acceptedWithin,
  checkFocus,
  checkReferences,
  checkPayloads,
  checkShortcuts,
  checkSlots,
  frameChildren,
  type Seed,
  seededWalk,
  type TreeContext,
  totals,
  type ValidateTreeOptions,
  walk,
} from "./tree.ts";

/**
 * `applyPatch(base, patch)` followed by `validator.validateTree(result, options)`, errors included (spec §9.1).
 * When this library copy's `validator` accepted `base` and its totals fit `options.limits`, only the nodes the
 * patch touched are checked, the whole-tree totals are updated by difference, and the result is known to that
 * validator as well, so a surface core does not walk it again. The result takes the base's index and id sets and
 * changes them for what left and what arrived, so that work grows with the patch; the base, if used again, rebuilds
 * both. Otherwise the whole result is validated. A rejected patch leaves the base's index and record as they were.
 * Every error comes from the whole walk.
 */
export function validatePatched(
  base: UiTree,
  patch: unknown,
  validator: CompiledValidator,
  options: ValidateTreeOptions = {},
): Result<UiTree> {
  const applied = applyIndexed(base, patch);
  if (!applied.ok) return applied;
  const { tree, exact, settle } = applied.value;
  // Until settled the index is the result's; a throw gives it back to the base.
  let keep = false;
  try {
    const key = factsOf(validator);
    const known = acceptedWithin(base, key, options.limits);
    const { maxErrors } = options;
    const bounded = maxErrors === undefined || (Number.isSafeInteger(maxErrors) && maxErrors >= 1);
    if (key && known && bounded) {
      const accepted = acceptTouched(key, base, known, applied.value, options.limits);
      if (accepted) {
        recordAccepted(tree, key, accepted);
        keep = true;
        return { ok: true, value: tree };
      }
    }
    const result = validator.validateTree(tree, options);
    // A whole walk of this copy proves the result's ids unique, so the carried index is exact.
    keep = result.ok && (exact || (known !== undefined && acceptedBy(tree, key) !== undefined));
    return result;
  } finally {
    settle(keep);
  }
}

/** The base as the index held it before the patch: a node's base pair and its parent's id. */
type BaseIndex = Applied["baseEntry"];

/** A node the walk does not enter, kept for the step that checks what changed in it. */
type Pending = {
  readonly node: UiNode;
  readonly depth: number;
  readonly parentKind: string;
  readonly path: (string | number)[];
};

/**
 * A rebuilt node: its base pair, its parent's id (`""` at the root), whether any child left its base place, and
 * its in-place prefix: how many leading children the application kept as the base pair's own (`inPlacePrefix`).
 * The passes over its children start there.
 */
type Rebuilt = { readonly base: UiNode; readonly parent: string; readonly moved: boolean; readonly from: number };

type Kinds = {
  readonly reused: Map<UiNode, string>;
  readonly rebuilt: Map<UiNode, Rebuilt>;
  /** Each rebuilt node's base pair, to the rebuilt node. */
  readonly rebuiltBases: Map<UiNode, UiNode>;
  /** How many base nodes are reused or rebuilt under each parent id, for the check that none is placed twice. */
  readonly claims: Map<string, number>;
};
type Queue = [unknown, string | undefined][];

/**
 * The result's nodes, against the base's, by id and parent id:
 * - **reused**: the base's own object, so its whole subtree is unchanged;
 * - **rebuilt**: a copy with the base node's own fields, made only to hold new children (`applyPatch`'s path copy);
 * - otherwise **fresh**: set or inserted, and checked like any node.
 * A rebuilt node's child that is its base pair's child at the same position is kept in place and recorded nowhere:
 * it is found again by identity. Only the other children are looked up in the index. Reused and rebuilt nodes map
 * to their parent's id, since the same object may also be placed elsewhere, where it is fresh. A base node claimed
 * twice is a duplicate this step does not model.
 */
function classify(result: UiTree, index: BaseIndex): Kinds | undefined {
  const kinds: Kinds = { reused: new Map(), rebuilt: new Map(), rebuiltBases: new Map(), claims: new Map() };
  const { reused, rebuilt, rebuiltBases, claims } = kinds;
  const pending: Queue = [[result.root, undefined]];
  while (pending.length) {
    const [node, parentId] = pending.pop() as Queue[number];
    if (!isRecord(node)) continue;
    const match = baseOf(index, node, parentId);
    if (match && (reused.has(match) || rebuiltBases.has(match))) return undefined;
    const parent = parentId ?? "";
    if (match === node) {
      reused.set(match, parent);
      claims.set(parent, (claims.get(parent) ?? 0) + 1);
      continue;
    }
    const children = Array.isArray(node.children) ? (node.children as unknown[]) : undefined;
    if (match && sameOwn(match, node) && Array.isArray(match.children) === (children !== undefined)) {
      const from = inPlacePrefix(children ?? [], match.children);
      const moved = queueMoved(children ?? [], match.children ?? [], from, node.id as string, pending);
      rebuilt.set(node as UiNode, { base: match, parent, moved, from });
      rebuiltBases.set(match, node as UiNode);
      claims.set(parent, (claims.get(parent) ?? 0) + 1);
    } else if (children) for (const child of children) pending.push([child, node.id as string]);
  }
  return kinds;
}

/** The base node with this node's id under the same parent, if any. */
function baseOf(index: BaseIndex, node: Record<string, unknown>, parentId: string | undefined): UiNode | undefined {
  const found = typeof node.id === "string" ? index(node.id) : undefined;
  return found && "node" in found && found.parentId === parentId ? found.node : undefined;
}

/**
 * Queues the children that are not the base pair's child at the same position; whether any is, or the count
 * changed. The first `from` children are known to be in place.
 */
function queueMoved(
  children: readonly unknown[],
  before: readonly UiNode[],
  from: number,
  parentId: string,
  pending: Queue,
): boolean {
  let moved = before.length !== children.length;
  for (let i = from; i < children.length; i++) {
    if (children[i] === before[i]) continue;
    moved = true;
    pending.push([children[i], parentId]);
  }
  return moved;
}

/** Whether two nodes hold the same own fields, by identity, apart from `children`. */
function sameOwn(base: UiNode, node: Record<string, unknown>): boolean {
  let fields = 0;
  for (const key in node) {
    if (!Object.hasOwn(node, key) || key === "children") continue;
    if (!Object.hasOwn(base, key) || (base as Record<string, unknown>)[key] !== node[key]) return false;
    fields++;
  }
  for (const key in base) if (Object.hasOwn(base, key) && key !== "children") fields--;
  return fields === 0;
}

/**
 * The record of `result` when every node the patch touched passes the walk's own checks, or `undefined` for the
 * whole walk to decide. The base's walk counts what leaves (the tree's fields and every node not kept), the
 * result's walk, seeded with the rest, counts what arrives. A rebuilt node is checked for its new place, and its
 * children member is counted from the two child counts; only children out of their base place are walked, and the
 * parent's child rules run again only when one is. References are checked where the patch could break them
 * (`touchedReferences`), and the focus mark over the whole tree (spec §10).
 */
function acceptTouched(
  key: object,
  base: UiTree,
  known: Accepted,
  { tree: result, baseEntry: index }: Applied,
  limits: ValidateTreeOptions["limits"],
): Accepted | undefined {
  // A known base is valid, so each id holds one entry.
  const kinds = classify(result, index);
  if (!kinds) return undefined;
  try {
    const gone = leaving(key, base, limits, kinds);
    const seed = gone && seedFrom(known, gone);
    // The walk appends the arriving references to the seed's list: those before this index were kept.
    const kept = seed ? seed.references.length : 0;
    const ctx = seed && arriving(key, result, limits, kinds, index, seed);
    if (!seed || !ctx) return undefined;
    checkReferences(ctx, touchedReferences(ctx, kept, seed, gone));
    checkFocus(ctx);
    checkShortcuts(ctx);
    checkPayloads(ctx);
    checkSlots(ctx);
    if (ctx.errors.length) return undefined;
    // Accepted: the changes reach the base's id sets, which the result takes when no other record holds them.
    const own = ownsSets(known);
    const ids = (seed.ids as Changes).commit(own);
    const gated = (seed.gated as Changes).commit(own);
    if (own) release(base, key);
    return Object.freeze({ ...totals(ctx), ids, gated });
  } catch {
    // A runtime limit (a nesting deeper than the stack) is the whole walk's to report.
    return undefined;
  }
}

/**
 * The references that can fail on the result. A kept reference passed on the base and its node is unchanged, so
 * it fails only if its target left (its id is among those that left, even if it arrived again) or the target, or
 * an ancestor, gained a `when`. New references, from index `kept` on, are always checked. A patch that removes nothing and adds no gate,
 * such as an append, checks only its own references.
 */
function touchedReferences(ctx: TreeContext, kept: number, seed: Seed, gone: TreeContext): TreeContext["references"] {
  const gated = (seed.gated as Changes).added();
  const all = ctx.references;
  if (!gone.ids.size && !gated.size) return all.slice(kept);
  return all.filter((r, i) => i >= kept || gone.ids.has(r.target) || isGated(gated, r.target));
}

/** The base's walk over what leaves: the tree's fields and every node not kept; `undefined` on any error. */
function leaving(key: object, base: UiTree, limits: ValidateTreeOptions["limits"], kinds: Kinds) {
  const { reused, rebuiltBases } = kinds;
  const pending: Pending[] = [];
  const gone = seededWalk(key, limits, (_ctx, node, depth, _parentId, parentKind) => {
    if (reused.has(node as UiNode)) return true;
    if (!rebuiltBases.has(node as UiNode)) return false;
    pending.push({ node: node as UiNode, depth, parentKind, path: [] });
    return true;
  });
  if (!gone) return undefined;
  walk(gone, base, "tree", 0, "root", "");
  for (let next = pending.pop(); next && !gone.stopped; next = pending.pop())
    if (!leaveChildren(gone, next, kinds)) return undefined;
  return gone.errors.length ? undefined : gone;
}

/**
 * A rebuilt base node's children member and the children that left their place; false for one placed twice. The
 * children before the in-place prefix's end are not visited: one of them claimed again elsewhere under this parent
 * is found by count, since every claim under it must then be met among the children visited.
 */
function leaveChildren(gone: TreeContext, { node, depth }: Pending, { reused, rebuilt, rebuiltBases, claims }: Kinds) {
  const children = node.children;
  if (!children) return true;
  frameChildren(gone, children, node.id, node.kind, false);
  const copy = rebuiltBases.get(node) as UiNode;
  const { moved, from } = rebuilt.get(copy) as Rebuilt;
  if (!moved) return true;
  const after = copy.children ?? [];
  let met = 0;
  for (let i = from; i < children.length; i++) {
    const child = children[i] as UiNode;
    const claimed = reused.has(child) || rebuiltBases.has(child);
    // A base child kept in place and claimed again elsewhere under the same parent is placed twice.
    if (after[i] !== child) {
      if (claimed) met++;
      walk(gone, child, "node", depth + 1, node.id, node.kind);
    } else if (claimed) return false;
  }
  return met === (claims.get(node.id) ?? 0);
}

/**
 * An id set read through to the base's: it records what is deleted and added, and changes the base's set only on
 * `commit`, so a check that fails leaves the base's record as it was and the work grows with the patch.
 */
class Changes extends Set<string> {
  readonly #base: ReadonlySet<string>;
  /** Ids of the base's set deleted here; what this set holds itself is what was added. */
  readonly #deleted = new Set<string>();
  constructor(base: ReadonlySet<string>) {
    super();
    this.#base = base;
  }
  override get size(): number {
    return this.#base.size - this.#deleted.size + super.size;
  }
  override has(id: string): boolean {
    return super.has(id) || (this.#base.has(id) && !this.#deleted.has(id));
  }
  override add(id: string): this {
    if (this.#base.has(id)) this.#deleted.delete(id);
    else super.add(id);
    return this;
  }
  override delete(id: string): boolean {
    const had = this.has(id);
    if (this.#base.has(id)) this.#deleted.add(id);
    else super.delete(id);
    return had;
  }
  /** The ids added here that the base's set did not hold. */
  added(): ReadonlySet<string> {
    return new Set(super.values());
  }
  /** The base's set with the changes made: the base's own when `inPlace`, otherwise a copy. */
  commit(inPlace: boolean): Set<string> {
    const target = inPlace ? (this.#base as Set<string>) : new Set(this.#base);
    for (const id of this.#deleted) target.delete(id);
    for (const id of super.values()) target.add(id);
    return target;
  }
}

/** What the result's walk starts from: the base's record without what left. */
function seedFrom(known: Accepted, gone: TreeContext): Seed {
  const ids = new Changes(known.ids);
  const gated = new Changes(known.gated);
  for (const id of gone.ids) ids.delete(id);
  for (const id of gone.gated) gated.delete(id);
  // Nothing left (an append): every entry stays, and a plain copy keeps the work off the filter.
  const kept = <T extends { readonly nodeId: string }>(list: readonly T[]): T[] =>
    gone.ids.size ? list.filter((entry) => !gone.ids.has(entry.nodeId)) : list.slice();
  return {
    nodes: known.nodes - gone.nodes,
    bytes: known.bytes - gone.bytes,
    depth: known.depth,
    expressions: known.expressions - gone.sink.expressions.nodes,
    ids,
    gated,
    references: kept(known.references),
    shortcuts: kept(known.shortcuts),
    drags: kept(known.drags),
    drops: kept(known.drops),
    slots: kept(known.slots),
  };
}

/** The result's walk over what arrives, seeded with what stayed. */
function arriving(
  key: object,
  result: UiTree,
  limits: ValidateTreeOptions["limits"],
  { reused, rebuilt }: Kinds,
  index: BaseIndex,
  seed: Seed,
): TreeContext | undefined {
  const pending: Pending[] = [];
  const ctx = seededWalk(
    key,
    limits,
    (ctx, node, depth, parentId, parentKind) => {
      const parent = depth === 1 ? "" : parentId;
      if (reused.get(node as UiNode) === parent) {
        replace(ctx, node as UiNode, depth, kindOf(index, parentId), parentKind);
        return true;
      }
      if (rebuilt.get(node as UiNode)?.parent !== parent) return false;
      pending.push({ node: node as UiNode, depth, parentKind, path: ctx.path.slice() });
      return true;
    },
    seed,
  );
  if (!ctx) return undefined;
  walk(ctx, result, "tree", 0, "root", "");
  for (let next = pending.pop(); next && !ctx.stopped; next = pending.pop()) arriveChildren(ctx, next, rebuilt);
  return ctx;
}

/** A kept child under a parent whose kind changed is placed again (the walk's own placement rule). */
function replace(ctx: TreeContext, child: UiNode, depth: number, was: string | undefined, parentKind: string): void {
  if (depth === 1 || was === parentKind) return;
  ctx.structureSink.nodeId = child.id;
  ctx.structure.node(parentKind, child.kind, depth, Object.hasOwn(child, "children"), ctx.structureSink);
}

/** A rebuilt node's new place and its children member; only the children out of their base place are walked. */
function arriveChildren(ctx: TreeContext, { node, depth, parentKind, path }: Pending, rebuilt: Kinds["rebuilt"]) {
  ctx.structureSink.nodeId = node.id;
  ctx.structure.node(parentKind, node.kind, depth, Object.hasOwn(node, "children"), ctx.structureSink);
  const children = node.children;
  if (!children) return;
  const { base: pair, moved, from } = rebuilt.get(node) as Rebuilt;
  ctx.path.length = 0;
  ctx.path.push(...path, "children");
  frameChildren(ctx, children, node.id, node.kind, moved);
  if (!moved) return;
  const before = pair.children ?? [];
  for (let i = from; i < children.length && !ctx.stopped; i++) {
    if (children[i] === before[i]) continue;
    ctx.path.push(i);
    walk(ctx, children[i], "node", depth + 1, node.id, node.kind);
    ctx.path.pop();
  }
}

function kindOf(index: BaseIndex, id: string): string | undefined {
  const found = index(id);
  return found && "node" in found ? found.node.kind : undefined;
}

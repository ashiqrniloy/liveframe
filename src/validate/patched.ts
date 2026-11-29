import type { Result } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { type Accepted, acceptedBy, recordAccepted } from "./accepted.ts";
import { memberBytes } from "./bytes.ts";
import { type CompiledValidator, factsOf } from "./compile.ts";
import { applyIndexed, type Entry, indexTree, keepIndex, type TreeIndex } from "./patch.ts";
import {
  acceptedWithin,
  add,
  checkFocus,
  checkReferences,
  seededWalk,
  type TreeContext,
  totals,
  type ValidateTreeOptions,
  walk,
} from "./tree.ts";

const CHILDREN_MEMBER = memberBytes("children", false);

/**
 * `applyPatch(base, patch)` followed by `validator.validateTree(result, options)`, errors included (spec §9.1).
 * When this library copy's `validator` accepted `base` and its totals fit `options.limits`, only the nodes the
 * patch touched are checked, the whole-tree totals are updated by difference, and the result is known to that
 * validator as well, so a surface core does not walk it again. The base stays known. Otherwise the whole result
 * is validated. Every error comes from the whole walk.
 */
export function validatePatched(
  base: UiTree,
  patch: unknown,
  validator: CompiledValidator,
  options: ValidateTreeOptions = {},
): Result<UiTree> {
  const applied = applyIndexed(base, patch);
  if (!applied.ok) return applied;
  const { tree, index } = applied.value;
  const key = factsOf(validator);
  const known = acceptedWithin(base, key, options.limits);
  const { maxErrors } = options;
  const bounded = maxErrors === undefined || (Number.isSafeInteger(maxErrors) && maxErrors >= 1);
  if (key && known && bounded) {
    const accepted = acceptTouched(key, base, known, tree, options.limits);
    if (accepted) {
      recordAccepted(tree, key, accepted);
      keepIndex(tree, index);
      return { ok: true, value: tree };
    }
  }
  const result = validator.validateTree(tree, options);
  // A whole walk of this copy recorded the result, proving its ids unique, so the carried index is exact.
  if (result.ok && known && acceptedBy(tree, key)) keepIndex(tree, index);
  return result;
}

/** A node the walk does not enter, kept for the step that checks what changed in it. */
type Pending = {
  readonly node: UiNode;
  readonly depth: number;
  readonly parentKind: string;
  readonly path: (string | number)[];
};

/**
 * The result's nodes, against the base's, by id and parent id:
 * - **reused**: the base's own object, so its whole subtree is unchanged;
 * - **rebuilt**: a copy with the base node's own fields, made only to hold new children (`applyPatch`'s path copy);
 * - otherwise **fresh**: set or inserted, and checked like any node.
 * Reused and rebuilt nodes map to their parent's id (`""` at the root), since the same object may also be placed
 * elsewhere, where it is fresh. A base node claimed twice is a duplicate this step does not model.
 */
function classify(result: UiTree, index: TreeIndex) {
  const reused = new Map<UiNode, string>();
  const rebuilt = new Map<UiNode, string>();
  const rebuiltBases = new Set<UiNode>();
  const pending: [unknown, string | undefined][] = [[result.root, undefined]];
  while (pending.length) {
    const [node, parentId] = pending.pop() as [unknown, string | undefined];
    if (!isRecord(node)) continue;
    const found = typeof node.id === "string" ? index.get(node.id) : undefined;
    const match = found && "node" in found && found.parentId === parentId ? found.node : undefined;
    if (match && (reused.has(match) || rebuiltBases.has(match))) return undefined;
    if (match === node) {
      reused.set(match, parentId ?? "");
      continue;
    }
    if (match && sameOwn(match, node)) {
      rebuilt.set(node as UiNode, parentId ?? "");
      rebuiltBases.add(match);
    }
    if (Array.isArray(node.children)) for (const child of node.children) pending.push([child, node.id as string]);
  }
  return { reused, rebuilt, rebuiltBases };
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
 * A rebuilt node's children member: its key framing, then the array walked, which counts the separators, checks
 * the parent's child rules, and enters only the children the walk's `skip` does not claim.
 */
function walkChildren(ctx: TreeContext, { node, depth, path }: Pending): void {
  if (!Object.hasOwn(node, "children")) return;
  ctx.path.length = 0;
  ctx.path.push(...path, "children");
  add(ctx, CHILDREN_MEMBER, node.id);
  walk(ctx, node.children, "children", depth, node.id, node.kind);
}

/**
 * The record of `result` when every node the patch touched passes the walk's own checks, or `undefined` for the
 * whole walk to decide. The base's walk counts what leaves (the tree's fields and every node not kept), the
 * result's walk, seeded with the rest, counts what arrives; rebuilt nodes are checked for their new place and
 * children only. References and the focus mark are checked again over the whole tree (spec §10).
 */
function acceptTouched(
  key: object,
  base: UiTree,
  known: Accepted,
  result: UiTree,
  limits: ValidateTreeOptions["limits"],
): Accepted | undefined {
  // A known base is valid, so each id holds one entry. `applyIndexed` has already built and cached it.
  const index = indexTree(base);
  const kinds = classify(result, index);
  if (!kinds) return undefined;
  const { reused, rebuilt, rebuiltBases } = kinds;
  try {
    const leaving: Pending[] = [];
    const gone = seededWalk(key, limits, (_ctx, node, depth, _parentId, parentKind) => {
      if (reused.has(node as UiNode)) return true;
      if (!rebuiltBases.has(node as UiNode)) return false;
      leaving.push({ node: node as UiNode, depth, parentKind, path: [] });
      return true;
    });
    if (!gone) return undefined;
    walk(gone, base, "tree", 0, "root", "");
    for (let next = leaving.pop(); next; next = leaving.pop()) walkChildren(gone, next);
    if (gone.errors.length) return undefined;

    const ids = new Set(known.ids);
    const gated = new Set(known.gated);
    for (const id of gone.ids) ids.delete(id);
    for (const id of gone.gated) gated.delete(id);
    const arriving: Pending[] = [];
    const ctx = seededWalk(
      key,
      limits,
      (ctx, node, depth, parentId, parentKind) => {
        const parent = depth === 1 ? "" : parentId;
        if (reused.get(node as UiNode) === parent) {
          // A kept child under a parent whose kind changed is placed again (the walk's own placement rule).
          if (depth > 1 && kindOf(index, parentId) !== parentKind) {
            const child = node as UiNode;
            ctx.structureSink.nodeId = child.id;
            ctx.structure.node(parentKind, child.kind, depth, Object.hasOwn(child, "children"), ctx.structureSink);
          }
          return true;
        }
        if (rebuilt.get(node as UiNode) !== parent) return false;
        arriving.push({ node: node as UiNode, depth, parentKind, path: ctx.path.slice() });
        return true;
      },
      {
        nodes: known.nodes - gone.nodes,
        bytes: known.bytes - gone.bytes,
        depth: known.depth,
        expressions: known.expressions - gone.sink.expressions.nodes,
        ids,
        gated,
        references: known.references.filter((reference) => !gone.ids.has(reference.nodeId)),
      },
    );
    if (!ctx) return undefined;
    walk(ctx, result, "tree", 0, "root", "");
    for (let next = arriving.pop(); next && !ctx.stopped; next = arriving.pop()) {
      const { node, depth, parentKind } = next;
      ctx.structureSink.nodeId = node.id;
      ctx.structure.node(parentKind, node.kind, depth, Object.hasOwn(node, "children"), ctx.structureSink);
      walkChildren(ctx, next);
    }
    checkReferences(ctx);
    checkFocus(ctx);
    return ctx.errors.length ? undefined : totals(ctx);
  } catch {
    // A runtime limit (a nesting deeper than the stack) is the whole walk's to report.
    return undefined;
  }
}

function kindOf(index: TreeIndex, id: string): string | undefined {
  const found = index.get(id);
  return found && "node" in found ? (found as Entry).node.kind : undefined;
}

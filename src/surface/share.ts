import { sameJson } from "../formats/json.ts";
import type { UiNode, UiTree } from "../index.ts";
import { inPlacePrefix } from "../validate/patch.ts";

/** Nodes that threw in the accepted tree, so they must be retried rather than reused. */
type FailedNodes = { has(node: UiNode): boolean };

type Shared = { node: UiNode; equal: boolean; blocked: boolean };

/**
 * The previous children by id, built on the first mismatch. Past the previous children with no mismatch so far,
 * a child is new: one that moved there would have left a mismatch at its old position, which comes earlier. So
 * an append builds no map.
 */
function idsOf(before: readonly UiNode[] | undefined, byId: Map<string, UiNode> | undefined, index: number) {
  if (byId || index < (before?.length ?? 0)) return byId ?? new Map(before?.map((node) => [node.id, node]));
  return undefined;
}

/** With no failed node, the children an application kept in place are unchanged and in position: not visited. */
function firstChanged(
  after: readonly UiNode[],
  before: readonly UiNode[] | undefined,
  failed: FailedNodes | undefined,
) {
  return failed ? 0 : inPlacePrefix(after, before);
}

// Bottom-up so a subtree is compared and substituted once. A node is reused only when its
// whole subtree is unchanged and nothing in it failed; a failed node's ancestors must not be
// reused either, or their cached element would keep the failed child's boundary on fallback.
function shareNode(previous: UiNode | undefined, next: UiNode, failed: FailedNodes | undefined): Shared {
  // The accepted tree's own object is unchanged, and with no failed node recorded nothing in it blocks reuse.
  if (previous === next && !failed) return { node: next, equal: true, blocked: false };
  let equal =
    previous !== undefined &&
    previous.id === next.id &&
    previous.kind === next.kind &&
    previous.variant === next.variant &&
    sameJson(previous.props, next.props) &&
    sameJson(previous.style, next.style) &&
    sameJson(previous.events, next.events) &&
    sameJson(previous.when, next.when) &&
    sameJson(previous.bind, next.bind) &&
    sameJson(previous.keys, next.keys) &&
    sameJson(previous.drag, next.drag) &&
    sameJson(previous.drop, next.drop) &&
    (previous.children?.length ?? 0) === (next.children?.length ?? 0);
  let blocked = previous !== undefined && failed?.has(previous) === true;
  // Ids are unique in a validated tree, so a child's previous node is the one with its id among
  // the previous parent's children, wherever it moved. The same position is tried first, so the
  // map is built only once a child has moved.
  const before = previous?.children;
  const after = next.children ?? [];
  let byId: Map<string, UiNode> | undefined;
  // Copied only once a child is substituted.
  let children: UiNode[] | undefined;
  for (let index = firstChanged(after, before, failed); index < after.length; index++) {
    const child = after[index] as UiNode;
    let prior = before?.[index];
    // In place and the accepted tree's own object: an identity compare is the whole check.
    if (prior === child && !failed) continue;
    if (prior?.id !== child.id) {
      byId = idsOf(before, byId, index);
      prior = byId?.get(child.id);
    }
    const shared = shareNode(prior, child, failed);
    // The parent is unchanged only if each child is unchanged and still in the same position.
    if (!shared.equal || prior !== before?.[index]) equal = false;
    if (shared.blocked) blocked = true;
    if (shared.node !== child) {
      children ??= after.slice();
      children[index] = shared.node;
    }
  }
  if (equal && !blocked && previous) return { node: previous, equal: true, blocked };
  const node = children ? { ...next, children } : next;
  return { node, equal, blocked };
}

/**
 * Substitutes the accepted tree's node objects for every subtree whose value is unchanged since
 * that tree, so React skips it by element identity. Runs after arrival validation, so a shared
 * node draws exactly the validated value. `failed` is absent while no node has failed, so a subtree that is the
 * accepted tree's own object is reused without visiting it.
 */
export function shareNodes(previous: UiTree | undefined, next: UiTree, failed: FailedNodes | undefined): UiTree {
  if (!previous || previous.surfaceId !== next.surfaceId) return next;
  const root = shareNode(previous.root, next.root, failed);
  return root.node === next.root ? next : { ...next, root: root.node };
}

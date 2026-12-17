import type { UiNode, UiTree } from "../../index.ts";

/**
 * Counts reads of `style` on every node of `tree`, in place, through a getter that answers the node's own value.
 * The validator refuses an accessor, so the counters go on a tree after it is accepted.
 */
export function countStyleReads(tree: UiTree): { reads(): number } {
  let reads = 0;
  const watch = (node: UiNode): void => {
    const value = node.style;
    Object.defineProperty(node, "style", {
      get: () => {
        reads++;
        return value;
      },
      enumerable: value !== undefined,
      configurable: true,
    });
    for (const child of node.children ?? []) watch(child);
  };
  watch(tree.root);
  return { reads: () => reads };
}

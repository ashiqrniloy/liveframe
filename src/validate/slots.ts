// Slot nodes (spec §9, §10): the tree rule every walk runs over the slot nodes it collected, and `slotNames`.
import type { Catalog } from "../formats/catalog.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";

/** Most slot nodes one tree may hold (spec §10). */
export const MAX_SLOT_NODES = 32;

/** @internal A slot node a walk accepted: its name and its id. */
export type SlotEntry = { readonly name: string; readonly nodeId: string };

/**
 * @internal The tree's slot rules over the entries a walk collected: names are unique, and there are at most
 * {@link MAX_SLOT_NODES}. `report` names the entry at fault and returns true to stop. A gated slot node counts.
 */
export function checkSlots<E extends SlotEntry>(
  entries: readonly E[],
  report: (entry: E, kind: "invalid-prop" | "limit-exceeded", expected: string) => boolean,
): void {
  const seen = new Set<string>();
  for (const [i, entry] of entries.entries()) {
    if (i === MAX_SLOT_NODES) {
      report(entry, "limit-exceeded", `at most ${MAX_SLOT_NODES} slot nodes`);
      return;
    }
    if (seen.has(entry.name) && report(entry, "invalid-prop", `a slot name used once in the tree: ${entry.name}`))
      return;
    seen.add(entry.name);
  }
}

/** @internal Whether the entries keep the slot rules; a stream only appends, so a break now is a break at the end. */
export function slotsHold(entries: readonly SlotEntry[]): boolean {
  let holds = true;
  checkSlots(entries, () => {
    holds = false;
    return true;
  });
  return holds;
}

/** The catalog's slot kind, if it declares one (spec §5). */
export function slotKindOf(catalog: Catalog): string | undefined {
  return catalog.definitions.find((d) => d.slot === true)?.kind;
}

/**
 * The names of a validated tree's slot nodes in document order: pre-order, children in order (spec §9). The tree
 * must be one the validator for `catalog` accepted; a catalog without a slot kind gives none.
 */
export function slotNames(tree: UiTree, catalog: Catalog): readonly string[] {
  const kind = slotKindOf(catalog);
  const names: string[] = [];
  if (kind === undefined) return names;
  const stack: UiNode[] = [tree.root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (node.kind === kind) names.push((node.props as { name: string }).name);
    const children = node.children ?? [];
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i] as UiNode);
  }
  return names;
}

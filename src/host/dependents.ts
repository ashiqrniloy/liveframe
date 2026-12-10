import type { Placement } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import { canonicalJson } from "../pack/hash.ts";
import type { Served } from "./types.ts";

/** What `dependents` reads from a served placement: its id and its resolved source bindings. */
export type Dependent = { readonly placementId: string; readonly bound: Served["bound"] };

/**
 * The ids of the placements whose bound sources a change touches, in input order, each once. A pure scan: no
 * registry, no subscription. With `params`, only a call whose params equal them (canonical JSON) matches.
 */
export function dependents(
  placements: readonly Dependent[],
  change: { readonly source: string; readonly params?: Json },
): string[] {
  const wanted = change.params === undefined ? undefined : canonicalJson(change.params);
  const ids: string[] = [];
  for (const { placementId, bound } of placements) {
    for (const alias in bound) {
      const call = bound[alias];
      if (call?.source === change.source && (wanted === undefined || canonicalJson(call.params) === wanted)) {
        ids.push(placementId);
        break;
      }
    }
  }
  return ids;
}

/** What `linked` reads from a placement: its id and its `bind` (spec §7.4). */
export type Linked = { readonly id: string; readonly bind?: Placement["bind"] };

/**
 * The ids of the placements whose `bind` reads `placementId`'s state, in input order, each once: after a state
 * write to that placement, the host renders these again. A pure scan, like `dependents`.
 */
export function linked(placements: readonly Linked[], { placementId }: { readonly placementId: string }): string[] {
  const ids: string[] = [];
  for (const { id, bind } of placements)
    if (bind && Object.values(bind).some((binding) => binding.placement === placementId) && !ids.includes(id))
      ids.push(id);
  return ids;
}

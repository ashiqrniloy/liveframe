import type { DragEntry, DropEntry } from "./drag.ts";
import type { ShortcutEntry } from "./keys.ts";
import type { SlotEntry } from "./slots.ts";

/** @internal The totals a successful arrival walk counted, kept so that tree is not walked again (spec §10). */
export type Accepted = {
  readonly nodes: number;
  readonly bytes: number;
  /** The deepest node level reached; the root is level 1. */
  readonly depth: number;
  readonly expressions: number;
  /** Every node id. The node index `applyPatch` reads is built from the tree once, on first use (`patch.ts`). */
  readonly ids: ReadonlySet<string>;
  /** Ids of nodes carrying a `when`. */
  readonly gated: ReadonlySet<string>;
  readonly references: readonly {
    readonly target: string;
    readonly nodeId: string;
    readonly path: readonly (string | number)[];
    readonly name: string;
  }[];
  readonly focus: string | undefined;
  /** Every shortcut in tree order, kept so a patched walk checks the budget and conflicts without a re-walk. */
  readonly shortcuts: readonly RecordedShortcut[];
  /** Every drag source in tree order, kept so a patched walk checks the payload rules and a host the payloads. */
  readonly drags: readonly RecordedDrag[];
  /** Every drop target, kept so a patched walk checks the payload fit without a re-walk. */
  readonly drops: readonly RecordedDrop[];
  /** Every slot node, kept so a patched walk checks the slot rules without a re-walk. */
  readonly slots: readonly RecordedSlot[];
};

/** @internal A shortcut the walk accepted, and the path of the node that declares it. */
export type RecordedShortcut = ShortcutEntry & { readonly path: readonly (string | number)[] };
/** @internal A drag source the walk accepted, and the path of its node. */
export type RecordedDrag = DragEntry & { readonly path: readonly (string | number)[] };
/** @internal A drop target the walk accepted, and the path of its node. */
export type RecordedDrop = DropEntry & { readonly path: readonly (string | number)[] };
/** @internal A slot node the walk accepted, and its path. */
export type RecordedSlot = SlotEntry & { readonly path: readonly (string | number)[] };

/**
 * What each validator accepted, by tree object and then by the validator's facts entry. Module-private and
 * written only by the compiled walk, so no data can forge an entry: a copy of a tree, a tree from another realm
 * and a validator this copy did not compile all find none.
 */
const records = new WeakMap<object, WeakMap<object, Accepted | typeof RELEASED>>();
/** In place of a record handed on to a patched result (`release`): the tree is valid, and its record is rebuilt. */
export const RELEASED: unique symbol = Symbol("released");

/** Id sets more than one record holds: a reframed tree's record shares its body's (`reframe`). */
const shared = new WeakSet<object>();

/** @internal Record that the walk compiled with facts `key` accepted `tree`. Called only by that walk. */
export function recordAccepted(tree: object, key: object, accepted: Accepted): void {
  const byKey = records.get(tree);
  if (byKey) byKey.set(key, accepted);
  else records.set(tree, new WeakMap([[key, accepted]]));
}

/** @internal Note that a second record holds `accepted`'s id sets. Every other record's sets are its own. */
export function shareSets(accepted: Accepted): void {
  shared.add(accepted.ids);
  shared.add(accepted.gated);
}

/** @internal Whether no other record holds the id sets of the record `accepted`, so they may change. */
export const ownsSets = (accepted: Accepted): boolean => !shared.has(accepted.ids) && !shared.has(accepted.gated);

/**
 * @internal Drop `tree`'s record for `key`, whose id sets a patched result now holds and has changed. The tree is
 * still valid, so `acceptedWithin` rebuilds the record with a whole walk the next time it is asked.
 */
export function release(tree: object, key: object): void {
  records.get(tree)?.set(key, RELEASED);
}

/** @internal What the validator with facts `key` recorded for this very object, `RELEASED`, or `undefined`. */
export function recordOf(tree: unknown, key: object | undefined): Accepted | typeof RELEASED | undefined {
  if (key === undefined || tree === null || typeof tree !== "object") return undefined;
  return records.get(tree)?.get(key);
}

/** @internal What the validator with facts `key` recorded for this very object, or `undefined`. */
export function acceptedBy(tree: unknown, key: object | undefined): Accepted | undefined {
  const found = recordOf(tree, key);
  return found === RELEASED ? undefined : found;
}

/** Trees whose every object is frozen, by the build that made them (`render()`'s seal) or by the render cache. */
const sealed = new WeakSet<object>();

/** @internal Note that every object of `tree` is frozen. Called only after freezing it. */
export function markSealed(tree: object): void {
  sealed.add(tree);
}

/** @internal Whether every object of this very tree is known to be frozen. */
export const isSealed = (tree: unknown): boolean => typeof tree === "object" && tree !== null && sealed.has(tree);

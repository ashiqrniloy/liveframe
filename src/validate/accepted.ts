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
};

/**
 * What each validator accepted, by tree object and then by the validator's facts entry. Module-private and
 * written only by the compiled walk, so no data can forge an entry: a copy of a tree, a tree from another realm
 * and a validator this copy did not compile all find none.
 */
const records = new WeakMap<object, WeakMap<object, Accepted>>();

/** @internal Record that the walk compiled with facts `key` accepted `tree`. Called only by that walk. */
export function recordAccepted(tree: object, key: object, accepted: Accepted): void {
  const byKey = records.get(tree);
  if (byKey) byKey.set(key, accepted);
  else records.set(tree, new WeakMap([[key, accepted]]));
}

/** @internal What the validator with facts `key` recorded for this very object, or `undefined`. */
export function acceptedBy(tree: unknown, key: object | undefined): Accepted | undefined {
  if (key === undefined || tree === null || typeof tree !== "object") return undefined;
  return records.get(tree)?.get(key);
}

/** Trees whose every object is frozen, by the build that made them (`render()`'s seal) or by the render cache. */
const sealed = new WeakSet<object>();

/** @internal Note that every object of `tree` is frozen. Called only after freezing it. */
export function markSealed(tree: object): void {
  sealed.add(tree);
}

/** @internal Whether every object of this very tree is known to be frozen. */
export const isSealed = (tree: unknown): boolean => typeof tree === "object" && tree !== null && sealed.has(tree);

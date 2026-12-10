import type { UiTree } from "../formats/tree.ts";
import { isSealed, markSealed, recordAccepted, shareSets } from "./accepted.ts";
import { type CompiledValidator, factsOf } from "./compile.ts";
import { acceptedWithin, type Seed, seededWalk, totals, type ValidateTreeOptions, walk } from "./tree.ts";

const skipNodes = () => true;

/**
 * @internal `body` under another `surfaceId` and `revision`, as a new frozen object sharing its nodes. When
 * `validator` accepted `body` within `limits`, the result is recorded for it too: only the tree's own fields are
 * walked, before and after, and the nodes' totals carry over, as `validatePatched` carries a kept subtree (spec §10).
 * Otherwise nothing is recorded and the caller's check walks the result.
 */
export function reframe(
  body: UiTree,
  surfaceId: string,
  revision: number,
  validator: CompiledValidator,
  limits?: ValidateTreeOptions["limits"],
): UiTree {
  if (body.surfaceId === surfaceId && body.revision === revision) return body;
  const tree = Object.freeze({ ...body, surfaceId, revision }) as UiTree;
  if (isSealed(body)) markSealed(tree);
  const key = factsOf(validator);
  const known = key && acceptedWithin(body, key, limits);
  const before = known && seededWalk(key, limits, skipNodes);
  if (!known || !before) return tree;
  walk(before, body, "tree", 0, "root", "");
  const seed: Seed = {
    nodes: known.nodes,
    bytes: known.bytes - before.bytes,
    depth: known.depth,
    expressions: known.expressions,
    // No node is entered, so nothing adds to these; the record never changes them.
    ids: known.ids as Set<string>,
    gated: known.gated as Set<string>,
    references: known.references as Seed["references"],
    shortcuts: known.shortcuts as Seed["shortcuts"],
    drags: known.drags as Seed["drags"],
    drops: known.drops as Seed["drops"],
    slots: known.slots as Seed["slots"],
  };
  const after = seededWalk(key, limits, skipNodes, seed);
  if (!after || before.errors.length) return tree;
  walk(after, tree, "tree", 0, "root", "");
  if (after.errors.length) return tree;
  // The two records hold the same id sets, so a patch of either copies them rather than taking them.
  shareSets(known);
  recordAccepted(tree, key, totals(after));
  return tree;
}

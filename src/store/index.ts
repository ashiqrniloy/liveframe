export {
  type Placement,
  type PlacementOverride,
  type StyleRecord,
  validatePlacement,
  validatePlacementOverride,
  validateState,
  validateStyleRecord,
} from "../formats/records.ts";

import type { WidgetPackage } from "../formats/package.ts";
import type { Placement, PlacementOverride, StyleRecord } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import type { Page } from "./page.ts";

/** One host-defined scope. Reads remain untrusted until validated. */
export interface Store {
  putPackage(pkg: WidgetPackage): Promise<void>;
  getPackage(id: string, version: string): Promise<WidgetPackage | undefined>;
  putPlacement(placement: Placement): Promise<void>;
  getPlacement(id: string): Promise<Placement | undefined>;
  /** Removes the placement's state and claims in every scope, its history and its overrides. */
  deletePlacement(id: string): Promise<void>;
  /**
   * Optional compare-and-set (spec §7.4): `next` must be a valid placement whose `revision` is `(expected ?? 0) + 1`,
   * else it rejects with `invalid-document`. Atomically within `next.id`, it writes `next` only if the stored
   * placement's `revision ?? 0` equals `expected` (`undefined`: none stored), and resolves whether it wrote.
   */
  putPlacementIf?(next: Placement, expected: number | undefined): Promise<boolean>;
  /**
   * Optional (spec §7.4): the records `putPlacementIf` replaced, newest first. `limit` is 1 to 100, default 100;
   * `next` resumes as in a listing. `putPlacement` adds no history. The answer is untrusted: check it with
   * `validatePlacementHistory`.
   */
  placementHistory?(
    id: string,
    query?: { readonly cursor?: string; readonly limit?: number },
  ): Promise<Page<Placement>>;
  /**
   * Optional compare-and-set of one override (spec §7.4), keyed by `(placementId, scope)`: `next` must be a valid
   * override whose `revision` is `(expected ?? 0) + 1`, else it rejects with `invalid-document`. It writes only if
   * the stored override's revision equals `expected` (`undefined`: none stored), and resolves whether it wrote.
   */
  putOverrideIf?(next: PlacementOverride, expected: number | undefined): Promise<boolean>;
  /**
   * Optional (spec §7.4): the stored overrides of one placement for the given scopes (at most 16, distinct), in
   * `scopes` order, skipping a scope with none. The answer is untrusted: `resolvePlacement` checks it.
   */
  getOverrides?(placementId: string, scopes: readonly string[]): Promise<readonly PlacementOverride[]>;
  /** Optional (spec §7.4): removes one override; removing an absent one does nothing. */
  deleteOverride?(placementId: string, scope: string): Promise<void>;
  /**
   * Placements sorted by id (spec §7.4), filtered by exact `slot` when given. `limit` is an integer from 1 to 1,000;
   * without it every match is one page. `next` resumes the listing; a cursor the store cannot read rejects with
   * `invalid-document` at `/cursor`.
   */
  listPlacements(query?: {
    readonly slot?: string;
    readonly cursor?: string;
    readonly limit?: number;
  }): Promise<Page<Placement>>;
  putState(placementId: string, scope: string, state: Json): Promise<void>;
  getState(placementId: string, scope: string): Promise<Json | undefined>;
  /**
   * Optional compare-and-set (spec §7.4): writes `next` only if the stored state equals `expected` by canonical
   * JSON (`undefined`: none stored), atomically within one `(placementId, scope)`, and resolves whether it wrote.
   */
  putStateIf?(placementId: string, scope: string, expected: Json | undefined, next: Json): Promise<boolean>;
  /**
   * Optional (spec §7.4): records `intentId` as claimed within one `(placementId, scope)`, atomically, and resolves
   * `true` only for its first claim. A store may forget claims made at a revision below the newest it has seen for
   * that placement and scope, and may keep at most the newest 1,024.
   */
  claimIntent?(placementId: string, scope: string, intentId: string, revision: number): Promise<boolean>;
  /**
   * Optional (spec §7.4): the records of each requested placement in one round trip, in request order: the
   * placement, its package, the libraries it pins (dependencies of dependencies too) and the state in `scope`, or
   * `undefined` for a missing placement. The answers are untrusted; `loadPlacement` verifies them as it verifies
   * separate reads.
   */
  load?(requests: readonly { readonly placementId: string; readonly scope: string }[]): Promise<
    readonly (
      | {
          readonly placement: Placement;
          readonly package?: WidgetPackage;
          readonly libraries: readonly WidgetPackage[];
          readonly state?: Json;
        }
      | undefined
    )[]
  >;
  /** Optional (spec §7.4): stored package identities, sorted by id, then version; never package bodies. */
  listPackages?(query?: {
    readonly cursor?: string;
    readonly limit?: number;
  }): Promise<Page<{ readonly id: string; readonly version: string; readonly hash: string }>>;
  /** Optional (spec §7.4): every stored version of one package id, sorted by version. */
  listVersions?(id: string): Promise<readonly { readonly version: string; readonly hash: string }[]>;
  /**
   * Optional (spec §7.4): removes one package body and nothing else, keeping its `(id, version, hash)` as a
   * tombstone, so `putPackage` of another hash under it still rejects with `version-conflict` and the same hash
   * restores it. A deleted package reads as absent and is not listed.
   */
  deletePackage?(id: string, version: string): Promise<void>;
  putStyle(style: StyleRecord): Promise<void>;
  getStyle(kind: StyleRecord["kind"], id: string, version: string): Promise<StyleRecord | undefined>;
}

export { diffPlacement, type PlacementChange, type Rebase, rebasePlacement, resolvePlacement } from "./customize.ts";
export { loadPlacement, verifyPlacementInputs } from "./load.ts";
export { memoryStore } from "./memory.ts";
export { type RecordMigration, recordMigrations } from "./migrations.ts";
export type { Page } from "./page.ts";
export { validatePlacementHistory } from "./revision.ts";
export { verifiedPackages } from "./verified.ts";

export {
  type Placement,
  type StyleRecord,
  validatePlacement,
  validateState,
  validateStyleRecord,
} from "../formats/records.ts";

import type { WidgetPackage } from "../formats/package.ts";
import type { Placement, StyleRecord } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";

/** One host-defined scope. Reads remain untrusted until validated. */
export interface Store {
  putPackage(pkg: WidgetPackage): Promise<void>;
  getPackage(id: string, version: string): Promise<WidgetPackage | undefined>;
  putPlacement(placement: Placement): Promise<void>;
  getPlacement(id: string): Promise<Placement | undefined>;
  deletePlacement(id: string): Promise<void>;
  listPlacements(): Promise<Placement[]>;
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
  putStyle(style: StyleRecord): Promise<void>;
  getStyle(kind: StyleRecord["kind"], id: string, version: string): Promise<StyleRecord | undefined>;
}

export { loadPlacement, verifyPlacementInputs } from "./load.ts";
export { memoryStore } from "./memory.ts";
export { type RecordMigration, recordMigrations } from "./migrations.ts";
export { verifiedPackages } from "./verified.ts";

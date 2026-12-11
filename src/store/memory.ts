import { LiveframeFailure } from "../errors.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { Placement, PlacementOverride, StyleRecord } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import { type Claims, claim } from "./claims.ts";
import { loadByReads } from "./compose.ts";
import { overrideScope, overrideScopes } from "./customize.ts";
import type { Store } from "./index.ts";
import { page, pageQuery } from "./page.ts";
import { checkOverrideIf, checkPlacementIf, historyKey, historyQuery, sameRevision } from "./revision.ts";
import { sameState } from "./same.ts";
import { assertScope } from "./scope.ts";

function copy<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/** Ephemeral records, isolated from caller mutation by JSON copies. */
export function memoryStore(): Store {
  const packages = new Map<string, WidgetPackage>();
  // A deleted package's hash by (id, version), so its version keeps refusing other content.
  const tombstones = new Map<string, string>();
  const placements = new Map<string, Placement>();
  // The records `putPlacementIf` replaced, by placement id, then revision.
  const histories = new Map<string, Map<number, Placement>>();
  // Overrides by placement id, then scope.
  const overrides = new Map<string, Map<string, PlacementOverride>>();
  const states = new Map<string, Map<string, Json>>();
  const styles = new Map<string, StyleRecord>();
  const claims = new Map<string, Map<string, Claims>>();
  const setState = (id: string, scope: string, state: Json) => {
    let scoped = states.get(id);
    if (!scoped) {
      scoped = new Map();
      states.set(id, scoped);
    }
    scoped.set(scope, copy(state));
  };
  return {
    async putPackage(pkg) {
      const key = JSON.stringify([pkg.manifest.id, pkg.manifest.version]);
      const existing = packages.get(key)?.hash ?? tombstones.get(key);
      if (existing !== undefined) {
        if (existing === pkg.hash) {
          if (!packages.has(key)) packages.set(key, copy(pkg));
          tombstones.delete(key);
          return;
        }
        throw new LiveframeFailure([
          {
            kind: "version-conflict",
            pointer: "",
            message: `${pkg.manifest.id}@${pkg.manifest.version} already stored with another hash`,
            expected: "a new version for changed content",
          },
        ]);
      }
      packages.set(key, copy(pkg));
    },
    async getPackage(id, version) {
      return copy(packages.get(JSON.stringify([id, version])));
    },
    async listPackages(query) {
      const checked = pageQuery(query, 2, false);
      return page(
        [...packages.values()],
        ({ manifest }) => [manifest.id, manifest.version],
        ({ manifest, hash }) => ({ id: manifest.id, version: manifest.version, hash }),
        checked,
      );
    },
    async listVersions(id) {
      return [...packages.values()]
        .filter(({ manifest }) => manifest.id === id)
        .map(({ manifest, hash }) => ({ version: manifest.version, hash }))
        .sort((a, b) => (a.version < b.version ? -1 : a.version > b.version ? 1 : 0));
    },
    async deletePackage(id, version) {
      const key = JSON.stringify([id, version]);
      const existing = packages.get(key);
      if (!existing) return;
      tombstones.set(key, existing.hash);
      packages.delete(key);
    },
    async putPlacement(placement) {
      placements.set(placement.id, copy(placement));
    },
    async getPlacement(id) {
      return copy(placements.get(id));
    },
    // No await between the check and the write, so the pair is atomic.
    async putPlacementIf(next, expected) {
      const checked = checkPlacementIf(next, expected);
      const stored = placements.get(checked.id);
      if (!sameRevision(stored, expected)) return false;
      if (stored) {
        let history = histories.get(checked.id);
        if (!history) {
          history = new Map();
          histories.set(checked.id, history);
        }
        history.set(stored.revision ?? 0, stored);
      }
      placements.set(checked.id, copy(checked));
      return true;
    },
    async placementHistory(id, query) {
      const checked = historyQuery(query);
      return page(
        [...(histories.get(id)?.values() ?? [])],
        (placement) => [historyKey(placement.revision ?? 0)],
        copy,
        checked,
      );
    },
    async deletePlacement(id) {
      placements.delete(id);
      histories.delete(id);
      overrides.delete(id);
      states.delete(id);
      claims.delete(id);
    },
    // No await between the check and the write, so the pair is atomic.
    async putOverrideIf(next, expected) {
      const checked = checkOverrideIf(next, expected);
      let scoped = overrides.get(checked.placementId);
      if (!sameRevision(scoped?.get(checked.scope), expected)) return false;
      if (!scoped) {
        scoped = new Map();
        overrides.set(checked.placementId, scoped);
      }
      scoped.set(checked.scope, copy(checked));
      return true;
    },
    async getOverrides(id, scopes) {
      const scoped = overrides.get(id);
      return overrideScopes(scopes).flatMap((scope) => {
        const found = scoped?.get(scope);
        return found ? [copy(found)] : [];
      });
    },
    async deleteOverride(id, scope) {
      overrides.get(id)?.delete(overrideScope(scope));
    },
    async listPlacements(query) {
      const checked = pageQuery(query, 1, true);
      return page(
        [...placements.values()],
        (placement) => [placement.id],
        (placement) => (checked.slot === undefined || placement.slot === checked.slot ? copy(placement) : undefined),
        checked,
      );
    },
    async putState(id, scope, state) {
      assertScope(scope);
      setState(id, scope, state);
    },
    // No await between the check and the write, so the pair is atomic.
    async putStateIf(id, scope, expected, next) {
      assertScope(scope);
      if (!sameState(states.get(id)?.get(scope), expected)) return false;
      setState(id, scope, next);
      return true;
    },
    // As with `putStateIf`, no await between the check and the write.
    async claimIntent(id, scope, intentId, revision) {
      assertScope(scope);
      let scoped = claims.get(id);
      if (!scoped) {
        scoped = new Map();
        claims.set(id, scoped);
      }
      const next = claim(scoped.get(scope), intentId, revision);
      if (next) scoped.set(scope, next);
      return next !== undefined;
    },
    async getState(id, scope) {
      assertScope(scope);
      return copy(states.get(id)?.get(scope));
    },
    async putStyle(style) {
      styles.set(JSON.stringify([style.kind, style.id, style.version]), copy(style));
    },
    async getStyle(kind, id, version) {
      return copy(styles.get(JSON.stringify([kind, id, version])));
    },
    load(requests) {
      return loadByReads(this, requests);
    },
  };
}

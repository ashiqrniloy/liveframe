import type { WidgetPackage } from "../formats/package.ts";
import { libraryKey, MAX_GRAPH_DEPTH, MAX_GRAPH_PACKAGES } from "../pack/libraries.ts";
import type { Store } from "./index.ts";

type Answers = Awaited<ReturnType<NonNullable<Store["load"]>>>;
type Pin = { readonly id: string; readonly version: string };

/** The `(id, version)` pins a raw stored package names; anything malformed is left for verification to refuse. */
function pinsOf(doc: unknown): Pin[] {
  const dependencies = (doc as { manifest?: { dependencies?: unknown } } | null)?.manifest?.dependencies;
  if (!Array.isArray(dependencies)) return [];
  return dependencies.filter(
    (pin): pin is Pin => typeof pin?.id === "string" && typeof pin?.version === "string",
  ) as Pin[];
}

/**
 * The libraries `pkg` pins, read a dependency level at a time, each once, and no further than `loadPlacement` walks.
 * A missing one is left out, so `loadPlacement` reports it as `not-found`.
 */
async function pinned(store: Store, pkg: unknown): Promise<WidgetPackage[]> {
  const found = new Map<string, WidgetPackage>();
  let level = [pkg];
  for (let depth = 0; depth < MAX_GRAPH_DEPTH && level.length > 0; depth++) {
    const pins = new Map<string, Pin>();
    for (const pin of level.flatMap(pinsOf)) {
      const key = libraryKey(pin.id, pin.version);
      if (!found.has(key) && found.size + pins.size <= MAX_GRAPH_PACKAGES) pins.set(key, pin);
    }
    const docs = await Promise.all([...pins.values()].map((pin) => store.getPackage(pin.id, pin.version)));
    level = [];
    for (const [i, key] of [...pins.keys()].entries()) {
      const doc = docs[i];
      if (doc === undefined) continue;
      found.set(key, doc);
      level.push(doc);
    }
  }
  return [...found.values()];
}

/**
 * `Store.load` as a plain composition of `store`'s own reads, for stores that keep records in memory or on disk.
 * Called on the store it is installed on, so a copy whose reads are replaced (`{ ...store, getState }`) answers
 * through the replacements.
 */
export function loadByReads(store: Store, requests: Parameters<NonNullable<Store["load"]>>[0]): Promise<Answers> {
  return Promise.all(
    requests.map(async ({ placementId, scope }) => {
      const placement = await store.getPlacement(placementId);
      if (placement === undefined) return undefined;
      const widget = (placement as { widget?: { id?: unknown; version?: unknown } } | null)?.widget;
      // Both reads start together, but a failure is reported in `loadPlacement`'s check order: the package, its
      // libraries, then the state, whichever read happens to reject first.
      const stateRead = store.getState(placementId, scope);
      stateRead.catch(() => {});
      const pkg =
        typeof widget?.id === "string" && typeof widget.version === "string"
          ? await store.getPackage(widget.id, widget.version)
          : undefined;
      const libraries = pkg === undefined ? [] : await pinned(store, pkg);
      const state = await stateRead;
      return {
        placement,
        ...(pkg === undefined ? {} : { package: pkg }),
        libraries,
        ...(state === undefined ? {} : { state }),
      };
    }),
  );
}

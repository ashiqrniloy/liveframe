import { type Catalog, type Result, validateCatalog } from "@arnilo/liveframe";
import document from "./catalog.json" with { type: "json" };
import documentV2 from "./catalog.v2.json" with { type: "json" };

export function valid<T>(what: string, result: Result<T>): T {
  if (!result.ok) throw new Error(`Invalid starter ${what}: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** The starter catalog: the generic primitive set, validated once. `catalog.json` is its source of truth. */
export const catalog: Catalog = valid("catalog", validateCatalog(document));

/**
 * `starter.ui@2`: the same kinds with narrower props (`image.src` is relative-only), so a host that renders it
 * fetches images only from its own origin. `starter.ui@1` stays unchanged, so trees stored against it still
 * validate. `catalog.v2.json` is its source of truth.
 */
export const catalogV2: Catalog = valid("catalog", validateCatalog(documentV2));

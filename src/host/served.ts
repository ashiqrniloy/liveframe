import type { LiveframeError, Result } from "../errors.ts";
import { type ServedRecord, validateServedEnvelope } from "../formats/served.ts";
import { verifyStoredPackage } from "../store/verified.ts";
import { markValidated } from "../validate/offered.ts";
import { compileFor } from "./render.ts";
import type { HostWiring, Installs, Served } from "./types.ts";

/** What `reviveServed` reads from the host's wiring: the store and the install it trusts, never the record. */
export type ReviveWiring = Pick<HostWiring<unknown>, "store" | "installs" | "verified" | "runOptions">;

const refuse = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});
const under = (prefix: string, errors: readonly LiveframeError[]): Result<never> => ({
  ok: false,
  errors: errors.map((error) => ({ ...error, pointer: `${prefix}${error.pointer}` })),
});

/** The data half of `served` as a plain JSON copy (format `liveframe-served/1`), for any `ServedStore` or backend. */
export function toServedRecord(served: Served): ServedRecord {
  const { placementId, scope, tree, key, revision, package: pkg, state, bound } = served;
  const record: ServedRecord = {
    format: "liveframe-served/1",
    placementId,
    scope,
    tree,
    key,
    revision,
    package: { id: pkg.id, version: pkg.version, hash: pkg.hash },
    state,
    bound,
  };
  return JSON.parse(JSON.stringify(record));
}

/**
 * Rebuild a `Served` from an untrusted record (spec §7.7), on any replica. In order: structure and format; the
 * install for `tree.catalogId`; the package by `(id, version)` with the record's hash, compared before verification
 * and the cache; a validator compiled from that verified manifest; the tree validated once, at the record's
 * revision. Nothing is compiled from, or trusted in, the record itself. Runs no `admit` and reads no source.
 * The revived value owns `record`: do not change it afterwards. On failure, render with no `previous`.
 */
export async function reviveServed(record: unknown, wiring: ReviveWiring): Promise<Result<Served>> {
  // The tree's structure is checked once, by the validator in step 5.
  const checked = validateServedEnvelope(record);
  if (!checked.ok) return checked;
  const { format: _, ...data } = checked.value;
  const { tree, package: identity } = data;
  const catalogId = (tree as { readonly catalogId?: unknown }).catalogId;

  if (typeof catalogId !== "string" || !Object.hasOwn(wiring.installs, catalogId))
    return refuse("catalog-mismatch", "/tree/catalogId", "Unknown catalog");
  const install = wiring.installs[catalogId] as Installs[string];

  const doc = await wiring.store.getPackage(identity.id, identity.version);
  if (doc === undefined) return refuse("not-found", "/package", `Package ${identity.id}@${identity.version} not found`);
  // Compared before verification and the cache, as a placement pin is, so swapped content never revives.
  if ((doc as { readonly hash?: unknown } | null)?.hash !== identity.hash)
    return refuse("hash-mismatch", "/package/hash", "Package hash does not match the record");
  const limits = wiring.runOptions?.limits;
  const verified = verifyStoredPackage(doc, limits ? { ...install, limits } : install, wiring.verified);
  if (!verified.ok) return under("/package", verified.errors);
  const pkg = verified.value;
  if (pkg.manifest.id !== identity.id || pkg.manifest.version !== identity.version)
    return refuse("invalid-document", "/package", "Package identity does not match the record");

  const validator = compileFor(pkg, install);
  const valid = validator.validateTree(tree, limits ? { limits } : undefined);
  if (!valid.ok) return under("/tree", valid.errors);
  if (valid.value.revision !== data.revision)
    return refuse("invalid-document", "/revision", "Expected the tree's revision");
  markValidated(valid.value, validator);

  return { ok: true, value: { ...data, tree: valid.value, validator, manifest: pkg.manifest } };
}

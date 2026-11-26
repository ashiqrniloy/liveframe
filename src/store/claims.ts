/** The most claims a reference store keeps per placement and scope (spec §7.4). */
export const MAX_CLAIMS = 1024;

/** The claims of the newest revision seen for one placement and scope, oldest first. */
export type Claims = { readonly revision: number; readonly ids: readonly string[] };

/**
 * The claims after claiming `intentId` at `revision`, or `undefined` when the claim fails: the id is already claimed,
 * or the revision is older than the newest seen, whose forgotten claims could include it.
 */
export function claim(claims: Claims | undefined, intentId: string, revision: number): Claims | undefined {
  if (!claims || revision > claims.revision) return { revision, ids: [intentId] };
  if (revision < claims.revision || claims.ids.includes(intentId)) return undefined;
  return { revision, ids: [...claims.ids.slice(1 - MAX_CLAIMS), intentId] };
}

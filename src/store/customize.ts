import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import {
  type Placement,
  type PlacementOverride,
  validatePlacement,
  validatePlacementOverride,
} from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { canonicalJson } from "../pack/hash.ts";
import { codePointsWithin, isRecord } from "../schema.ts";

/** The most scopes a chain, or one `getOverrides` call, names (spec §7.4). */
export const MAX_CHAIN = 16;

type Failure = Result<never>;
const invalid = (pointer: string, message: string): Failure => ({
  ok: false,
  errors: [{ kind: "invalid-document", pointer, message }],
});
const under = (pointer: string, errors: readonly LiveframeError[]): Failure => ({
  ok: false,
  errors: errors.map((error) => ({ ...error, pointer: `${pointer}${error.pointer}` })),
});

/**
 * Checks a scope chain (spec §7.4): an array of at most 16 distinct override scopes (1–128 code points each).
 * A bad entry, a repeat or the 17th entry is `invalid-document` at `<pointer>/<i>`.
 */
export function checkChain(chain: unknown, pointer = "/chain"): Result<readonly string[]> {
  if (!Array.isArray(chain)) return invalid(pointer, "Expected an array of scopes");
  const seen = new Set<string>();
  for (const [i, scope] of chain.entries()) {
    if (i >= MAX_CHAIN) return invalid(at(pointer, i), `Expected at most ${MAX_CHAIN} scopes`);
    if (typeof scope !== "string" || !codePointsWithin(scope, 128, 1))
      return invalid(at(pointer, i), "Expected a scope of 1–128 code points");
    if (seen.has(scope)) return invalid(at(pointer, i), "Expected each scope once");
    seen.add(scope);
  }
  return { ok: true, value: chain as string[] };
}

/** The scopes a store's `getOverrides` reads: a chain, refused at `/scopes/<i>` with `LiveframeFailure`. */
export function overrideScopes(scopes: unknown): readonly string[] {
  const checked = checkChain(scopes, "/scopes");
  if (!checked.ok) throw new LiveframeFailure(checked.errors);
  return checked.value;
}

/** The scope `deleteOverride` names: 1–128 code points, refused at `/scope` with `LiveframeFailure`. */
export function overrideScope(scope: unknown): string {
  if (typeof scope === "string" && codePointsWithin(scope, 128, 1)) return scope;
  throw new LiveframeFailure([
    { kind: "invalid-document", pointer: "/scope", message: "Expected a scope of 1–128 code points" },
  ]);
}

/**
 * One placement from a base and the app's overrides (spec §7.4). `chain` lists the viewer's scopes, most general
 * first. Only overrides of `base.id` whose scope is in the chain apply, in chain order: a later scope wins per
 * field, and per top-level key of `params`. `id`, `revision` and `bind` always come from the base. Every input is
 * checked (`/base`, `/overrides/<i>`, `/chain/<i>`), two overrides of one scope are refused, and the merged record
 * is checked like a stored placement. The same inputs give the same canonical JSON.
 */
export function resolvePlacement(base: unknown, overrides: unknown, chain: unknown): Result<Placement> {
  const checkedBase = validatePlacement(base);
  if (!checkedBase.ok) return under("/base", checkedBase.errors);
  const checkedChain = checkChain(chain);
  if (!checkedChain.ok) return checkedChain;
  if (!Array.isArray(overrides)) return invalid("/overrides", "Expected an array of overrides");
  const placement = checkedBase.value;
  const byScope = new Map<string, { readonly override: PlacementOverride; readonly i: number }>();
  for (const [i, doc] of overrides.entries()) {
    const checked = validatePlacementOverride(doc);
    if (!checked.ok) return under(at("/overrides", i), checked.errors);
    const override = checked.value;
    if (override.placementId !== placement.id) continue;
    if (byScope.has(override.scope)) return invalid(at("/overrides", i), "Expected one override per scope");
    byScope.set(override.scope, { override, i });
  }
  const merged: Record<string, unknown> = { ...placement };
  for (const scope of checkedChain.value) {
    const found = byScope.get(scope);
    if (!found) continue;
    const { params, ...fields } = found.override.set;
    if (params) {
      if (!isRecord(merged.params))
        return invalid(`${at("/overrides", found.i)}/set/params`, "Expected object params on the base");
      merged.params = { ...merged.params, ...params };
    }
    Object.assign(merged, fields);
  }
  // The merged record is checked like a stored placement, so its errors carry placement pointers.
  return validatePlacement(merged);
}

/** One structural change between two placements: an absent side is an absent `before` or `after`. */
export type PlacementChange = { readonly pointer: string; readonly before?: Json; readonly after?: Json };

const same = (a: unknown, b: unknown) =>
  a === undefined || b === undefined ? a === b : canonicalJson(a as Json) === canonicalJson(b as Json);

/**
 * What changed from `a` to `b` (spec §7.4), sorted by pointer in code-unit order: `id`, `slot`, `order`, `hidden`,
 * `widget` (one entry, `hash` included), each `bind` key, and one entry per changed `params` leaf, where objects
 * are walked member by member and a differing array or scalar is one entry. `revision` and state are never
 * compared. Equal placements give `[]`. The inputs are read as placements; check them first.
 */
export function diffPlacement(a: Placement, b: Placement): PlacementChange[] {
  const changes: PlacementChange[] = [];
  const add = (pointer: string, before: unknown, after: unknown) => {
    if (same(before, after)) return;
    changes.push({
      pointer,
      ...(before !== undefined && { before: before as Json }),
      ...(after !== undefined && { after: after as Json }),
    });
  };
  const walk = (pointer: string, before: unknown, after: unknown) => {
    if (!isRecord(before) || !isRecord(after)) return add(pointer, before, after);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      walk(at(pointer, key), before[key], after[key]);
  };
  for (const field of ["id", "slot", "order", "hidden", "widget"] as const) add(`/${field}`, a[field], b[field]);
  for (const key of new Set([...Object.keys(a.bind ?? {}), ...Object.keys(b.bind ?? {})]))
    add(at("/bind", key), a.bind?.[key], b.bind?.[key]);
  walk("/params", a.params, b.params);
  return changes.sort((x, y) => (x.pointer < y.pointer ? -1 : x.pointer > y.pointer ? 1 : 0));
}

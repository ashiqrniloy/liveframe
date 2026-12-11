import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { resolveBindingPath } from "../formats/manifest.ts";
import type { WidgetPackage } from "../formats/package.ts";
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
import { verifyPlacementInputs } from "./load.ts";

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

/** What `rebasePlacement` answers: the next record, or the pointers to review. "Fits" is not approval. */
export type Rebase =
  | { readonly fits: true; readonly placement: Placement }
  | { readonly fits: false; readonly review: readonly LiveframeError[] };

/**
 * Checks a placement, its overrides and the placements bound to it against a new version of its widget (spec §7.4),
 * with the checks a load runs and no store, runner or I/O. It fits when the stored params, plus each bound key's
 * `default`, fit the new params schema (`/params…`); each override merged on its own fits too
 * (`/overrides/<scope>/set/params…`, only where it differs from the base's errors); each `bind` key is a declared
 * param (`/bind/<key>`); and each reader's bound state path is declared (`/readers/<id>/bind/<key>/state`). A bound
 * key with no `default` is read at load, so its absence is not reported. An override that sets `widget` pins its own
 * widget and is not checked. Another widget id is `invalid-document` at `/widget/id`; a bad input is reported at its
 * placement pointer, `/overrides/<i>` or `/readers/<i>`. The fitting record names `nextPackage` with its hash and
 * keeps every other field, `revision` too: the caller bumps it in `putPlacementIf`.
 */
export function rebasePlacement(
  placement: unknown,
  nextPackage: WidgetPackage,
  options: { readonly overrides?: readonly unknown[]; readonly readers?: readonly unknown[] } = {},
): Rebase {
  const review = new Review();
  const checkedBase = validatePlacement(placement);
  if (!checkedBase.ok) return { fits: false, review: checkedBase.errors.slice(0, DEFAULT_MAX_ERRORS) };
  const base = checkedBase.value;
  const { manifest } = nextPackage;
  if (base.widget.id !== manifest.id)
    return {
      fits: false,
      review: [{ kind: "invalid-document", pointer: "/widget/id", message: `Expected widget ${manifest.id}` }],
    };
  const overrides = review.valid(options.overrides ?? [], "/overrides", validatePlacementOverride);
  const readers = review.valid(options.readers ?? [], "/readers", validatePlacement);
  if (review.errors.length) return { fits: false, review: review.errors };

  const paramErrors = rebasedParams(base, nextPackage);
  const baseErrors = paramErrors(base.params);
  review.add(baseErrors);
  const seen = new Set(baseErrors.map(errorKey));
  for (const override of overrides) {
    if (override.placementId !== base.id || override.set.widget) continue;
    const scoped = at("/overrides", override.scope);
    const merged = resolvePlacement(base, [override], [override.scope]);
    if (merged.ok)
      review.add(
        paramErrors(merged.value.params).filter((error) => !seen.has(errorKey(error))),
        `${scoped}/set`,
      );
    // An input error names `/overrides/0`, the one override passed; the merged record's errors are placement pointers.
    else
      review.add(
        merged.errors.map((error) => ({ ...error, pointer: error.pointer.replace(/^\/overrides\/0/, "") })),
        scoped,
      );
  }
  for (const key of Object.keys(base.bind ?? {}))
    if (!Object.hasOwn(manifest.params.properties, key))
      review.add([{ kind: "unknown-name", pointer: at("/bind", key), message: "Undeclared param in the new version" }]);
  for (const reader of readers)
    for (const [key, binding] of Object.entries(reader.bind ?? {}))
      if (binding.placement === base.id && !resolveBindingPath("state", binding.state, manifest))
        review.add([
          {
            kind: "unknown-name",
            pointer: `${at(at(at("/readers", reader.id), "bind"), key)}/state`,
            message: "Undeclared state path in the new version",
          },
        ]);
  if (review.errors.length) return { fits: false, review: review.errors };
  return {
    fits: true,
    placement: { ...base, widget: { id: manifest.id, version: manifest.version, hash: nextPackage.hash } },
  };
}

/** A review list bounded at 20 errors, as every error list (spec §10). */
class Review {
  readonly errors: LiveframeError[] = [];
  add(errors: readonly LiveframeError[], pointer = "") {
    for (const error of errors)
      if (this.errors.length < DEFAULT_MAX_ERRORS)
        this.errors.push({ ...error, pointer: `${pointer}${error.pointer}` });
  }
  /** The inputs that pass `check`; each other one is reported under `<pointer>/<i>`. */
  valid<T>(docs: readonly unknown[], pointer: string, check: (doc: unknown) => Result<T>): T[] {
    const valid: T[] = [];
    for (const [i, doc] of docs.entries()) {
      const checked = check(doc);
      if (checked.ok) valid.push(checked.value);
      else this.add(checked.errors, at(pointer, i));
    }
    return valid;
  }
}

/**
 * The params check of a rebase: a load's check of `params` plus each bound key's `default`, the params a load builds
 * when no source has state. A bound key with no `default` is read at load, so its absence is not an error.
 */
function rebasedParams(base: Placement, nextPackage: WidgetPackage) {
  const bind = Object.entries(base.bind ?? {});
  const defaults = Object.fromEntries(bind.filter(([, b]) => b.default !== undefined).map(([k, b]) => [k, b.default]));
  const readAtLoad = bind.filter(([, b]) => b.default === undefined).map(([key]) => at("/params", key));
  return (params: Json): readonly LiveframeError[] => {
    const checked = verifyPlacementInputs(nextPackage, {
      params: isRecord(params) ? { ...params, ...defaults } : params,
    });
    return checked.ok ? [] : checked.errors.filter((error) => !readAtLoad.some((key) => within(error.pointer, key)));
  };
}

const errorKey = (error: LiveframeError) => `${error.kind}\u0000${error.pointer}\u0000${error.message}`;
const within = (pointer: string, prefix: string) => pointer === prefix || pointer.startsWith(`${prefix}/`);

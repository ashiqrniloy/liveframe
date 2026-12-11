import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import {
  type Placement,
  type PlacementOverride,
  validatePlacement,
  validatePlacementOverride,
} from "../formats/records.ts";
import { at } from "../internal.ts";
import { isRecord } from "../schema.ts";
import type { Page } from "./page.ts";
import { type PageQuery, pageQuery } from "./page.ts";

/** The largest `limit` of a `placementHistory` page, and its default (spec §7.4). */
export const HISTORY_LIMIT = 100;

function refuse(pointer: string, message: string): never {
  throw new LiveframeFailure([{ kind: "invalid-document", pointer, message }]);
}

/**
 * `putPlacementIf`'s argument check (spec §7.4): `next` must be a valid placement whose `revision` is
 * `(expected ?? 0) + 1`. Rejects with `LiveframeFailure`; answers the placement to store.
 */
export function checkPlacementIf(next: unknown, expected: unknown): Placement {
  return checkNext(validatePlacement(next), expected);
}

/** `putOverrideIf`'s argument check (spec §7.4): a valid override whose `revision` is `(expected ?? 0) + 1`. */
export function checkOverrideIf(next: unknown, expected: unknown): PlacementOverride {
  return checkNext(validatePlacementOverride(next), expected);
}

function checkNext<T extends { readonly revision?: number }>(checked: Result<T>, expected: unknown): T {
  if (!checked.ok) throw new LiveframeFailure(checked.errors);
  const want = expected === undefined ? 1 : typeof expected === "number" ? expected + 1 : Number.NaN;
  if (checked.value.revision !== want) refuse("/revision", `Expected revision ${want} after revision ${expected ?? 0}`);
  return checked.value;
}

/** The compare of `putPlacementIf` and `putOverrideIf`: `undefined` matches only no stored record, a number its `revision ?? 0`. */
export function sameRevision(
  stored: { readonly revision?: number } | undefined,
  expected: number | undefined,
): boolean {
  if (stored === undefined || expected === undefined) return stored === expected;
  return (stored.revision ?? 0) === expected;
}

/** A history page's sort key: newest first, so the largest revision gives the smallest key. */
export function historyKey(revision: number): string {
  return String(Number.MAX_SAFE_INTEGER - revision).padStart(16, "0");
}

/** Checks a `placementHistory` query: `limit` from 1 to `HISTORY_LIMIT` (default) and a listing cursor. */
export function historyQuery(query: unknown): PageQuery {
  const limit = isRecord(query) ? query.limit : undefined;
  if (limit !== undefined && !(Number.isInteger(limit) && (limit as number) >= 1 && (limit as number) <= HISTORY_LIMIT))
    refuse("/limit", `Expected an integer limit from 1 to ${HISTORY_LIMIT}`);
  return { ...pageQuery(query, 1, false), limit: (limit as number | undefined) ?? HISTORY_LIMIT };
}

/**
 * Checks a page a store's `placementHistory(id)` answered (spec §7.4 rule 1): each entry is a valid placement with
 * that `id`, and each revision is below the one before it. A failure is `invalid-document` at `/history/<i>`.
 */
export function validatePlacementHistory(id: string, page: unknown): Result<Page<Placement>> {
  const fail = (errors: LiveframeError[]): Result<never> => ({ ok: false, errors });
  const invalid = (pointer: string, message: string) => fail([{ kind: "invalid-document", pointer, message }]);
  if (!isRecord(page) || !Array.isArray(page.items) || (page.next !== undefined && typeof page.next !== "string"))
    return invalid("/history", "Expected a page of placements");
  let previous = Number.POSITIVE_INFINITY;
  for (const [i, item] of page.items.entries()) {
    const pointer = at("/history", i);
    const checked = validatePlacement(item);
    if (!checked.ok) return fail(checked.errors.map((error) => ({ ...error, pointer: `${pointer}${error.pointer}` })));
    if (checked.value.id !== id) return invalid(pointer, `Expected a revision of placement ${JSON.stringify(id)}`);
    const revision = checked.value.revision ?? 0;
    if (revision >= previous) return invalid(pointer, "Expected revisions newest first");
    previous = revision;
  }
  return { ok: true, value: page as Page<Placement> };
}

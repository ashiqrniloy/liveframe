// The validated read's page check (spec §11): what a page of a collection must be before an implementation sees it.
// One walk copies the fetcher's answer, so nothing the fetcher keeps can change it later, and counts its JSON bytes;
// the copy is then checked against the page's shape and the collection's declared `row`.
import type { LiveframeError, Result } from "../errors.ts";
import type { Json } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { codePointsWithin, type Handle, isRecord } from "../schema.ts";
import { stringBytes } from "../validate/bytes.ts";
import type { SchemaCheck } from "../validate/schema.ts";

/**
 * What the app's fetcher is asked for: the node's validated handle (an opaque token the app issued, and the declared
 * collection it names), the cursor the implementation passed, and `limit` already clamped to the resource's `maxPage`.
 */
export type ResourceRequest = {
  readonly handle: Handle<"collection">;
  readonly cursor?: string;
  readonly limit: number;
};
/** A page: rows that fit the declared `row`, the cursor of the next page if any, and the count if known. */
export type ResourcePage = { readonly rows: readonly Json[]; readonly next?: string; readonly total?: number };
/** The app's page fetcher. It runs as the viewer and authorises every page itself (spec §11, law 4). */
export type ResourceFetcher = (request: ResourceRequest) => Promise<ResourcePage>;
/** An implementation's reader for one handle prop; stable while the node's id and handle value are unchanged. */
export type ResourceReader = {
  read(request: { readonly cursor?: string; readonly limit: number }): Promise<ResourcePage>;
};

/** The longest `cursor` and `next`, in code points. */
export const MAX_CURSOR = 512;
/** `pageBytes` bounds and default. */
export const MIN_PAGE_BYTES = 1024;
export const MAX_PAGE_BYTES = 16 * 1024 * 1024;
export const DEFAULT_PAGE_BYTES = 1024 * 1024;
const MAX_DEPTH = 64;
const MAX_ERRORS = 20;
const PAGE_KEYS = new Set(["rows", "next", "total"]);

type Walk = { left: number; error: LiveframeError | undefined };

function fail(walk: Walk, pointer: string, kind: LiveframeError["kind"], message: string): undefined {
  walk.error = { kind, pointer, message };
  return undefined;
}

/** A frozen JSON copy of `value`, counting its bytes against `walk.left`; undefined with `walk.error` on failure. */
function copy(value: unknown, pointer: string, depth: number, walk: Walk): Json | undefined {
  if (walk.left < 0) return fail(walk, "", "limit-exceeded", "Page exceeds pageBytes");
  if (value === null) {
    walk.left -= 4;
    return null;
  }
  switch (typeof value) {
    case "string":
      walk.left -= stringBytes(value, walk.left + 1);
      return value;
    case "boolean":
      walk.left -= value ? 4 : 5;
      return value;
    case "number":
      if (!Number.isFinite(value)) return fail(walk, pointer, "invalid-prop", "Expected a finite number");
      walk.left -= String(value).length;
      return value;
    case "object":
      break;
    default:
      return fail(walk, pointer, "invalid-prop", "Expected a JSON value");
  }
  if (depth > MAX_DEPTH) return fail(walk, pointer, "limit-exceeded", "Page is nested too deeply");
  if (Array.isArray(value)) {
    walk.left -= 2 + Math.max(0, value.length - 1);
    const out: Json[] = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const child = copy(value[i], at(pointer, i), depth + 1, walk);
      if (child === undefined) return undefined;
      out[i] = child;
    }
    return Object.freeze(out);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    return fail(walk, pointer, "invalid-prop", "Expected a JSON object");
  const keys = Object.keys(value);
  walk.left -= 2 + Math.max(0, keys.length - 1);
  const out: Record<string, Json> = {};
  for (const key of keys) {
    walk.left -= stringBytes(key, walk.left + 1) + 1;
    const child = copy((value as Record<string, unknown>)[key], at(pointer, key), depth + 1, walk);
    if (child === undefined) return undefined;
    out[key] = child;
  }
  return Object.freeze(out);
}

/**
 * A frozen JSON copy of `value` and its JSON byte count, or the first error when it is not JSON, nests past 64 or
 * holds more than `maxBytes` (`limit-exceeded` at `""`).
 */
export function boundedJson(
  value: unknown,
  maxBytes: number,
):
  | { readonly ok: true; readonly value: Json; readonly bytes: number }
  | { readonly ok: false; readonly error: LiveframeError } {
  const walk: Walk = { left: maxBytes, error: undefined };
  const copied = copy(value, "", 0, walk);
  if (walk.left < 0)
    return { ok: false, error: { kind: "limit-exceeded", pointer: "", message: `Expected at most ${maxBytes} bytes` } };
  if (copied === undefined) return { ok: false, error: walk.error as LiveframeError };
  return { ok: true, value: copied, bytes: maxBytes - walk.left };
}

/**
 * Checks a fetcher's answer (spec §11, P.3): an object of `rows` and optional `next` and `total` only, at most
 * `limit` rows each fitting `row`, `next` 1 to 512 code points, `total` a non-negative safe integer, and at most
 * `pageBytes` of JSON. Returns a frozen copy, so the implementation reads exactly what was checked.
 */
export function checkPage(answer: unknown, row: SchemaCheck, limit: number, pageBytes: number): Result<ResourcePage> {
  const walk: Walk = { left: pageBytes, error: undefined };
  const page = copy(answer, "", 0, walk);
  if (walk.left < 0)
    return { ok: false, errors: [{ kind: "limit-exceeded", pointer: "", message: "Page exceeds pageBytes" }] };
  if (page === undefined) return { ok: false, errors: [walk.error as LiveframeError] };
  const errors: LiveframeError[] = [];
  const reject = (pointer: string, expected: string, kind: LiveframeError["kind"] = "invalid-prop") =>
    errors.push({ kind, pointer, message: `Expected ${expected}`, expected });
  if (!isRecord(page)) reject("", "a page object with rows");
  else {
    for (const key of Object.keys(page)) if (!PAGE_KEYS.has(key)) reject(at("", key), "only rows, next and total");
    const { rows, next, total } = page;
    if (!Array.isArray(rows)) reject("/rows", "an array of rows");
    else if (rows.length > limit) reject("/rows", `at most ${limit} rows`, "limit-exceeded");
    else {
      const sink = { errors, maxErrors: MAX_ERRORS };
      for (let i = 0; i < rows.length && errors.length < MAX_ERRORS; i++) row(rows[i], at("/rows", i), sink);
    }
    if (next !== undefined && !(typeof next === "string" && codePointsWithin(next, MAX_CURSOR, 1)))
      reject("/next", "a string of 1 to 512 characters");
    if (total !== undefined && !(Number.isSafeInteger(total) && (total as number) >= 0))
      reject("/total", "a non-negative safe integer");
  }
  return errors.length ? { ok: false, errors: errors.slice(0, MAX_ERRORS) } : { ok: true, value: page as ResourcePage };
}

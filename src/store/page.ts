import { LiveframeFailure } from "../errors.ts";
import { isRecord } from "../schema.ts";

/** One page of a `Store` listing (spec §7.4). `next` is an opaque cursor, present only when more remain. */
export type Page<T> = { readonly items: readonly T[]; readonly next?: string };

/** The largest `limit` a listing accepts. */
export const PAGE_LIMIT = 1000;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
// A cursor longer than this cannot be one the reference stores wrote: two 128-code-point keys and a slot, escaped.
const CURSOR_LENGTH = 8192;

/** A checked listing query: the key the page starts after, the page size and the slot it filters by. */
export type PageQuery = {
  readonly after?: readonly string[] | undefined;
  readonly limit?: number | undefined;
  readonly slot?: string | undefined;
};

function refuse(pointer: string, message: string): never {
  throw new LiveframeFailure([{ kind: "invalid-document", pointer, message }]);
}

function compare(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < a.length; i++) {
    const left = a[i] as string;
    const right = b[i] as string;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

// Base64url of ASCII-only JSON, so the cursor is standard base64url of UTF-8 text.
function encode(value: unknown): string {
  const text = JSON.stringify(value).replace(
    /[\u007f-￿]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  let out = "";
  for (let i = 0; i < text.length; i += 3) {
    const width = Math.min(3, text.length - i);
    const bits = (text.charCodeAt(i) << 16) | ((text.charCodeAt(i + 1) || 0) << 8) | (text.charCodeAt(i + 2) || 0);
    for (let k = 0; k <= width; k++) out += ALPHABET[(bits >> (18 - 6 * k)) & 63];
  }
  return out;
}

function decode(cursor: string): unknown {
  if (cursor.length === 0 || cursor.length > CURSOR_LENGTH || cursor.length % 4 === 1) return undefined;
  let text = "";
  let bits = 0;
  let count = 0;
  for (const char of cursor) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) return undefined;
    bits = (bits << 6) | digit;
    count += 6;
    if (count >= 8) {
      count -= 8;
      const byte = (bits >> count) & 255;
      if (byte > 127) return undefined;
      text += String.fromCharCode(byte);
    }
  }
  try {
    const value = JSON.parse(text);
    // One spelling per cursor: a re-encoding must give the same text back.
    return encode(value) === cursor ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Checks a listing query: `limit` an integer from 1 to `PAGE_LIMIT`, `slot` a string (only where `slotted`), and a
 * cursor this module wrote for a key of `width` strings and the same `slot`. Rejects with `invalid-document`.
 */
export function pageQuery(query: unknown, width: number, slotted: boolean): PageQuery {
  if (query === undefined) return {};
  if (!isRecord(query)) refuse("", "Expected a listing query object");
  const { cursor, limit, slot } = query;
  if (limit !== undefined && !(Number.isInteger(limit) && (limit as number) >= 1 && (limit as number) <= PAGE_LIMIT))
    refuse("/limit", `Expected an integer limit from 1 to ${PAGE_LIMIT}`);
  if (slot !== undefined && (!slotted || typeof slot !== "string")) refuse("/slot", "Expected a slot string");
  if (cursor === undefined) return { limit: limit as number | undefined, slot: slot as string | undefined };
  const decoded = typeof cursor === "string" ? decode(cursor) : undefined;
  if (
    !isRecord(decoded) ||
    Object.keys(decoded).some((key) => key !== "after" && key !== "slot") ||
    !Array.isArray(decoded.after) ||
    decoded.after.length !== width ||
    !decoded.after.every((part) => typeof part === "string") ||
    decoded.slot !== slot
  )
    refuse("/cursor", "Expected a cursor this listing returned, used with the same slot");
  return { after: decoded.after, limit: limit as number | undefined, slot: slot as string | undefined };
}

/**
 * One page of `candidates`, sorted by `key`: those after the query's key that `read` answers (an `undefined`
 * answer skips a candidate, as a slot filter does). Reads only until the page is full and one more item exists.
 */
export async function page<C, T>(
  candidates: readonly C[],
  key: (candidate: C) => readonly string[],
  read: (candidate: C) => T | undefined | Promise<T | undefined>,
  { after, limit, slot }: PageQuery,
): Promise<Page<T>> {
  const keyed = candidates
    .map((candidate) => ({ candidate, key: key(candidate) }))
    .filter((entry) => after === undefined || compare(entry.key, after) > 0)
    .sort((a, b) => compare(a.key, b.key));
  const items: T[] = [];
  let last: readonly string[] = [];
  for (const entry of keyed) {
    const item = await read(entry.candidate);
    if (item === undefined) continue;
    if (items.length === limit)
      return { items, next: encode(slot === undefined ? { after: last } : { after: last, slot }) };
    items.push(item);
    last = entry.key;
  }
  return { items };
}

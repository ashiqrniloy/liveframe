// View state (spec §11): what a node of a kind that declares `viewState` remembers for the viewer, such as column
// widths. The app stores it, keyed by node id; the core validates it in both directions and never sends it to a host.
import type { LiveframeError } from "../errors.ts";
import type { Json } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { isRecord } from "../schema.ts";
import { stringBytes } from "../validate/bytes.ts";
import { boundedJson } from "./page.ts";

/** The most entries a view-state map holds. */
export const MAX_VIEW_ENTRIES = 256;
/** The most JSON bytes a view-state map holds, keys included. */
export const MAX_VIEW_BYTES = 64 * 1024;

/** The app's view-state map: one value per node id. */
export type ViewState = Readonly<Record<string, Json>>;

/** A node's view state as an implementation reads and writes it; `value` is undefined until one is stored. */
export type View<T = Json> = {
  readonly value: T | undefined;
  /** Validates and stores `next`, redrawing only this node; false (and `view-rejected`) when it does not fit. */
  set(next: T): boolean;
};

/** The held map, in map order, with each entry's JSON bytes and their sum. */
export type ViewMap = {
  readonly values: Map<string, Json>;
  readonly bytes: Map<string, number>;
  total: number;
};

export const emptyViews = (): ViewMap => ({ values: new Map(), bytes: new Map(), total: 0 });

/** The JSON bytes of one `"id":value,` entry. */
export function entryBytes(nodeId: string, valueBytes: number): number {
  return stringBytes(nodeId, MAX_VIEW_BYTES + 1) + 4 + valueBytes;
}

/**
 * Reads a supplied map within its bounds (spec §11): in map order, an entry that is not JSON, or that would cross 256
 * entries or 64 KiB, is dropped and reported. Values are not checked against a kind here: that happens when the
 * node they name is drawn.
 */
export function readViews(supplied: unknown, dropped: (nodeId: string, errors: readonly LiveframeError[]) => void) {
  const views = emptyViews();
  if (!isRecord(supplied)) return views;
  for (const nodeId of Object.keys(supplied)) {
    const left = MAX_VIEW_BYTES - views.total - entryBytes(nodeId, 0);
    const copied = views.values.size < MAX_VIEW_ENTRIES ? boundedJson(supplied[nodeId], Math.max(left, 0)) : undefined;
    if (!copied?.ok) {
      const error: LiveframeError = copied?.error ?? {
        kind: "limit-exceeded",
        pointer: "",
        message: `Expected at most ${MAX_VIEW_ENTRIES} entries`,
      };
      dropped(nodeId, Object.freeze([Object.freeze({ ...error, pointer: at("", nodeId) + error.pointer })]));
      continue;
    }
    const bytes = entryBytes(nodeId, copied.bytes);
    views.values.set(nodeId, copied.value);
    views.bytes.set(nodeId, bytes);
    views.total += bytes;
  }
  return views;
}

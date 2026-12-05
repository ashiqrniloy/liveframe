import { type LiveframeError, LiveframeFailure } from "../errors.ts";
import type { UiTree } from "../formats/tree.ts";
import { isSealed, markSealed } from "../validate/accepted.ts";

declare const brand: unique symbol;

/** An in-process cache of validated tree bodies, from `renderCache()`. Opaque: only the host pipeline reads it. */
export type RenderCache = { readonly [brand]: true };

/** @internal R8 and R9's outcome for one set of inputs; a failure names the event it raises. */
export type Outcome =
  | { readonly ok: true; readonly value: UiTree }
  | {
      readonly ok: false;
      readonly type: "render-failed" | "tree-rejected";
      readonly errors: readonly LiveframeError[];
    };

type Entries = {
  readonly max: number;
  /** In-flight and finished renders, least recently used first. */
  readonly renders: Map<string, Promise<Outcome>>;
  /** A number per install object, so a replaced install never reaches the entries of the one it replaced. */
  readonly installs: WeakMap<object, number>;
  next: number;
};

const caches = new WeakMap<RenderCache, Entries>();

/**
 * One render shared by every viewer whose render inputs are equal (spec §7.7 R7a): put it on the wiring as
 * `renderCache`. Keyed by the install object, `renderKey` and the host's run options; holds at most `maxEntries`
 * renders and evicts the least recently used. A failed render is never kept.
 */
export function renderCache({ maxEntries = 256 }: { maxEntries?: number } = {}): RenderCache {
  if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0)
    throw new LiveframeFailure([
      { kind: "invalid-document", pointer: "/maxEntries", message: "Expected a positive safe integer" },
    ]);
  const cache = Object.freeze({}) as RenderCache;
  caches.set(cache, { max: maxEntries, renders: new Map(), installs: new WeakMap(), next: 0 });
  return cache;
}

/**
 * @internal The render for these inputs: a finished or in-flight one when the cache holds it (`shared`), otherwise
 * `render()`'s, kept while it is in flight and afterwards only if it succeeded. A kept tree is deeply frozen, so no
 * holder can change what later viewers receive. A value that did not come from `renderCache()` caches nothing.
 */
export async function sharedRender(
  cache: RenderCache,
  install: object,
  key: string,
  render: () => Promise<Outcome>,
): Promise<{ readonly result: Outcome; readonly shared: boolean }> {
  const entries = caches.get(cache);
  if (!entries) return { result: await render(), shared: false };
  const { renders, installs } = entries;
  let id = installs.get(install);
  if (id === undefined) {
    id = entries.next++;
    installs.set(install, id);
  }
  const entryKey = `${id}\n${key}`;
  const held = renders.get(entryKey);
  if (held) {
    renders.delete(entryKey);
    renders.set(entryKey, held);
    return { result: await held, shared: true };
  }
  const pending = render().then(
    (result) => {
      if (result.ok) seal(result.value);
      else if (renders.get(entryKey) === pending) renders.delete(entryKey);
      return result;
    },
    (error: unknown) => {
      if (renders.get(entryKey) === pending) renders.delete(entryKey);
      throw error;
    },
  );
  renders.set(entryKey, pending);
  if (renders.size > entries.max) renders.delete(renders.keys().next().value as string);
  return { result: await pending, shared: false };
}

/** Freezes every object of a tree a runner returned unfrozen; a tree `render()` sealed is skipped. */
function seal(tree: UiTree): void {
  if (isSealed(tree)) return;
  const pending: unknown[] = [tree];
  while (pending.length) {
    const value = pending.pop();
    if (value === null || typeof value !== "object") continue;
    Object.freeze(value);
    for (const item of Object.values(value)) pending.push(item);
  }
  markSealed(tree);
}

/** @internal For tests only: how many renders the cache holds. */
export const heldRenders = (cache: RenderCache): number => caches.get(cache)?.renders.size ?? 0;

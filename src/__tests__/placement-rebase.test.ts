import { expect, test } from "bun:test";
import type { WidgetPackage } from "../formats/package.ts";
import { memoryStore, type Placement, type Rebase, rebasePlacement, type Store } from "../store/index.ts";

const corpus = new URL("../../conformance/corpus/", import.meta.url);
const read = async (path: string) => Bun.file(new URL(path, corpus)).json();
const prev = (await read("package-change/docs/unchanged.prev.json")) as WidgetPackage;
const next = (await read("package-change/docs/unchanged.next.json")) as WidgetPackage;
type Manifest = WidgetPackage["manifest"];
const upgrade = (manifest: Partial<Manifest>): WidgetPackage => ({
  ...next,
  manifest: { ...next.manifest, ...manifest },
});
const narrowed = upgrade({
  params: {
    type: "object",
    properties: { title: { type: "string", maxLength: 10 } },
    required: ["title"],
    additionalProperties: false,
  },
});

const board: Placement = {
  id: "board",
  slot: "home/main",
  widget: { id: "records-board", version: prev.manifest.version, hash: prev.hash },
  params: { title: "Records" },
  revision: 4,
};
const review = (result: Rebase) => (result.fits ? [] : result.review.map(({ kind, pointer }) => ({ kind, pointer })));

test("placement_that_fits_returns_the_next_widget_reference_with_its_hash", () => {
  const result = rebasePlacement(board, next);
  expect(result).toEqual({
    fits: true,
    placement: { ...board, widget: { id: "records-board", version: next.manifest.version, hash: next.hash } },
  });
});

test("params_that_miss_the_new_schema_need_review_with_pointers", () => {
  const result = rebasePlacement({ ...board, params: { title: "A long board title", extra: 1 } }, narrowed);
  expect(result.fits).toBe(false);
  expect(review(result)).toEqual([
    { kind: "invalid-prop", pointer: "/params/title" },
    { kind: "invalid-prop", pointer: "/params/extra" },
  ]);
  // A different widget is not an upgrade of this placement.
  expect(review(rebasePlacement({ ...board, widget: { id: "other", version: "1.0.0" } }, next))).toEqual([
    { kind: "invalid-document", pointer: "/widget/id" },
  ]);
});

test("override_that_no_longer_fits_is_reported_by_scope", () => {
  const overrides = [
    { placementId: "board", scope: "org:acme", revision: 1, set: { params: { title: "Acme's records board" } } },
    { placementId: "board", scope: "user/17", revision: 1, set: { params: { title: "Mine" } } },
    // Pins its own widget, and another placement's override: neither is this upgrade's.
    {
      placementId: "board",
      scope: "team:a",
      revision: 1,
      set: { widget: board.widget, params: { title: "x".repeat(99) } },
    },
    { placementId: "queue", scope: "org:acme", revision: 1, set: { params: { title: "x".repeat(99) } } },
  ];
  expect(review(rebasePlacement(board, narrowed, { overrides }))).toEqual([
    { kind: "invalid-prop", pointer: "/overrides/org:acme/set/params/title" },
  ]);
  // An error the base already has is reported once, at the base.
  const long = { ...board, params: { title: "A long board title" } };
  expect(review(rebasePlacement(long, narrowed, { overrides }))).toEqual([
    { kind: "invalid-prop", pointer: "/params/title" },
  ]);
  const scope = [{ placementId: "board", scope: "a/b", revision: 1, set: { params: { title: "Too long a title" } } }];
  expect(review(rebasePlacement(board, narrowed, { overrides: scope }))).toEqual([
    { kind: "invalid-prop", pointer: "/overrides/a~1b/set/params/title" },
  ]);
});

test("reader_bound_to_a_removed_state_key_is_reported", () => {
  const reader: Placement = {
    id: "inspector",
    slot: "home/side",
    widget: { id: "task-inspector", version: "1.0.0" },
    params: {},
    bind: {
      filter: { placement: "board", state: "filter", default: "" },
      page: { placement: "board", state: "page" },
      other: { placement: "queue", state: "gone" },
    },
  };
  const withoutFilter = upgrade({
    state: {
      type: "object",
      properties: { page: { type: "integer", minimum: 0, maximum: 1000 } },
      required: [],
      additionalProperties: false,
    },
  });
  expect(review(rebasePlacement(board, next, { readers: [reader] }))).toEqual([]);
  expect(review(rebasePlacement(board, withoutFilter, { readers: [reader] }))).toEqual([
    { kind: "unknown-name", pointer: "/readers/inspector/bind/filter/state" },
  ]);
  // The placement's own `bind`: a key the new params no longer declare needs review; one read at load is no error.
  const bound: Placement = {
    ...board,
    params: {},
    bind: { title: { placement: "queue", state: "title" }, subtitle: { placement: "queue", state: "s", default: "" } },
  };
  expect(review(rebasePlacement(bound, next))).toEqual([
    { kind: "invalid-prop", pointer: "/params/subtitle" },
    { kind: "unknown-name", pointer: "/bind/subtitle" },
  ]);
});

test("rebase_never_touches_a_store", async () => {
  const calls: string[] = [];
  const inner = memoryStore();
  await inner.putPlacement(board);
  const store = new Proxy(inner, {
    get(target, key) {
      const value = Reflect.get(target, key);
      return typeof value === "function"
        ? (...args: unknown[]) => {
            calls.push(String(key));
            return value.apply(target, args);
          }
        : value;
    },
  }) as Store;
  const placement = await store.getPlacement("board");
  calls.length = 0;
  const result = rebasePlacement(placement, narrowed, { overrides: [], readers: [] });
  expect(result.fits).toBe(true);
  expect(calls).toEqual([]);
});

test("placement_rebase_corpus_matches", async () => {
  const { checkCase, loadCases } = await import("./corpus-cases.ts");
  const cases = (await loadCases()).filter((c) => c.format === "placement-rebase");
  expect(cases.length).toBeGreaterThanOrEqual(8);
  for (const corpusCase of cases) checkCase(corpusCase);
});

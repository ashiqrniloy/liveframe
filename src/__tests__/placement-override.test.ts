import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  diffPlacement,
  loadPlacement,
  memoryStore,
  type Placement,
  type PlacementOverride,
  resolvePlacement,
  type Store,
  validatePlacementOverride,
} from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import { boundFixture, storeFixture } from "../conformance/fixture.ts";
import type { LiveframeError } from "../errors.ts";
import { canonicalJson } from "../pack/hash.ts";
import { loadPlacements } from "../store/load.ts";

const renderLoads = (store: Store, options: ReturnType<typeof storeFixture>["options"], chain: string[]) =>
  loadPlacements(store, [
    { id: "a", options, chain },
    { id: "b", options, chain },
  ]);

// Plan 053 Task 7 (LF-55): override records, `resolvePlacement`, the override store methods and `diffPlacement`.

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
const stores: [string, () => Promise<Store>][] = [
  ["memoryStore", async () => memoryStore()],
  [
    "fileStore",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "liveframe-override-"));
      dirs.push(dir);
      return fileStore(dir);
    },
  ],
];

const base: Placement = {
  id: "queue",
  slot: "main",
  widget: { id: "queue", version: "1.0.0" },
  params: { columns: ["title"], pageSize: 20 },
  revision: 3,
};
const override = (scope: string, set: PlacementOverride["set"], revision = 1): PlacementOverride => ({
  placementId: base.id,
  scope,
  revision,
  set,
});

type Vector = {
  readonly name: string;
  readonly base: unknown;
  readonly overrides: unknown;
  readonly chain: unknown;
  readonly resolved?: unknown;
  readonly errors?: readonly Pick<LiveframeError, "kind" | "pointer">[];
};
const vectorFile = fileURLToPath(new URL("../../conformance/override/resolve.json", import.meta.url));
const vectors: Vector[] = JSON.parse(await readFile(vectorFile, "utf8"));

test("override_vectors_resolve_to_their_expected_bytes", () => {
  expect(vectors.length).toBeGreaterThan(0);
  for (const vector of vectors) {
    const result = resolvePlacement(vector.base, vector.overrides, vector.chain);
    if (vector.errors) {
      expect(result.ok, vector.name).toBe(false);
      if (!result.ok)
        expect(
          result.errors.map(({ kind, pointer }) => ({ kind, pointer })),
          vector.name,
        ).toEqual([...vector.errors]);
    } else {
      expect(result.ok ? canonicalJson(result.value) : result.errors, vector.name).toBe(
        canonicalJson(vector.resolved as Placement),
      );
    }
  }
});

test("later_scope_wins_per_field_and_per_params_key", () => {
  const resolved = resolvePlacement(
    base,
    [
      override("user:17", { params: { pageSize: 10 }, slot: "side" }),
      override("org:acme", { params: { columns: ["title", "owner"], pageSize: 50 }, slot: "footer", order: 2 }),
    ],
    ["org:acme", "user:17"],
  );
  expect(resolved).toEqual({
    ok: true,
    value: { ...base, slot: "side", order: 2, params: { columns: ["title", "owner"], pageSize: 10 } },
  });
});

test("override_outside_the_chain_is_ignored", () => {
  const overrides = [
    override("team:ops", { hidden: true }),
    { ...override("org:acme", { order: 4 }), placementId: "x" },
  ];
  expect(resolvePlacement(base, overrides, ["org:acme", "user:17"])).toEqual({ ok: true, value: base });
});

test("override_with_an_unknown_set_key_is_invalid_document", () => {
  for (const key of ["id", "bind", "revision", "state"]) {
    const doc = { ...override("org:acme", {}), set: { [key]: 1 } };
    expect(validatePlacementOverride(doc)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: `/set/${key}` }],
    });
    expect(resolvePlacement(base, [doc], ["org:acme"])).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: `/overrides/0/set/${key}` }],
    });
  }
});

test("empty_override_scope_and_repeated_chain_scope_are_rejected", () => {
  expect(validatePlacementOverride(override("", { order: 1 }))).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/scope" }],
  });
  expect(resolvePlacement(base, [], ["org:acme", "user:17", "org:acme"])).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/chain/2" }],
  });
  expect(
    resolvePlacement(
      base,
      [],
      Array.from({ length: 16 }, (_, i) => `s${i}`),
    ).ok,
  ).toBe(true);
});

test("chained_load_reads_through_one_store_load_and_reads_a_switched_widget_alone", async () => {
  // Plan 053 Task 9a (impact finding F5): a chain no longer takes a request out of the batch.
  const { options, pkg } = storeFixture();
  const inner = memoryStore();
  await inner.putPackage(pkg);
  const own = { id: pkg.manifest.id, version: pkg.manifest.version };
  await inner.putPlacement({ ...storeFixture().placement, id: "a", widget: own });
  await inner.putPlacement({ ...storeFixture().placement, id: "b", widget: { ...own, version: "0" } });
  await inner.putOverrideIf?.({ placementId: "a", scope: "org:acme", revision: 1, set: { order: 2 } }, undefined);
  await inner.putOverrideIf?.({ placementId: "b", scope: "org:acme", revision: 1, set: { widget: own } }, undefined);
  const calls: string[] = [];
  const spy: Store = {
    ...inner,
    load: (requests) => {
      calls.push(`load:${requests.map((r) => r.placementId).join(",")}`);
      return inner.load?.(requests) as never;
    },
    getPlacement: (id) => {
      calls.push(`getPlacement:${id}`);
      return inner.getPlacement(id);
    },
    getPackage: (id, version) => {
      calls.push(`getPackage:${id}@${version}`);
      return inner.getPackage(id, version);
    },
  };
  const chain = ["org:acme"];
  const [a, b] = await renderLoads(spy, options, chain);
  expect(a?.ok && b?.ok).toBe(true);
  // One batch for both; only the placement whose override switched the widget reads that package on its own.
  expect(calls).toEqual(["load:a,b", `getPackage:${own.id}@${own.version}`]);
});

for (const [name, create] of stores) {
  test(`merged_params_that_miss_the_schema_fail_the_load (${name})`, async () => {
    const { options, pkg } = boundFixture();
    const store = await create();
    await store.putPackage(pkg);
    const widget = { id: pkg.manifest.id, version: pkg.manifest.version };
    await store.putPlacement({ id: "reader", slot: "side", widget, params: { count: 1 } });
    await store.putOverrideIf?.(
      { ...override("org:acme", { params: { count: 7 } }), placementId: "reader" },
      undefined,
    );
    await store.putOverrideIf?.(
      { ...override("user:17", { params: { count: "x" } }), placementId: "reader" },
      undefined,
    );
    const fits = await loadPlacement(store, "reader", options, { chain: ["org:acme"] });
    expect(fits.ok && fits.value.params).toEqual({ count: 7 });
    const misses = await loadPlacement(store, "reader", options, { chain: ["org:acme", "user:17"] });
    expect(misses.ok).toBe(false);
    if (!misses.ok) expect(misses.errors[0]).toMatchObject({ kind: "invalid-prop", pointer: "/params/count" });
    // Without a chain the base loads, and a bad chain fails before any merge.
    expect((await loadPlacement(store, "reader", options)).ok).toBe(true);
    expect(await loadPlacement(store, "reader", options, { chain: [""] })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/chain/0" }],
    });
  });

  test(`overridden_widget_is_the_one_loaded (${name})`, async () => {
    const { options, pkg } = storeFixture();
    const store = await create();
    await store.putPackage(pkg);
    const placement = { ...storeFixture().placement, widget: { id: pkg.manifest.id, version: "0" } };
    await store.putPlacement(placement);
    const widget = { id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash };
    await store.putOverrideIf?.(
      { placementId: placement.id, scope: "org:acme", revision: 1, set: { widget, hidden: true } },
      undefined,
    );
    expect((await loadPlacement(store, placement.id, options)).ok).toBe(false);
    const loaded = await loadPlacement(store, placement.id, options, { chain: ["org:acme"] });
    expect(loaded.ok && loaded.value.package.hash).toBe(pkg.hash);
  });

  test(`delete_placement_removes_its_overrides (${name})`, async () => {
    const store = await create();
    await store.putPlacement(base);
    await store.putOverrideIf?.(override("org:acme", { order: 1 }), undefined);
    await store.putOverrideIf?.(override("任".repeat(128), { order: 2 }), undefined);
    await store.putOverrideIf?.({ ...override("org:acme", { order: 3 }), placementId: "other" }, undefined);
    await store.deletePlacement(base.id);
    expect(await store.getOverrides?.(base.id, ["org:acme", "任".repeat(128)])).toEqual([]);
    expect(await store.getOverrides?.("other", ["org:acme"])).toEqual([
      { ...override("org:acme", { order: 3 }), placementId: "other" },
    ]);
  });
}

test("diff_placement_is_empty_for_equal_placements_and_sorted_by_pointer", () => {
  const reordered = { revision: 9, params: { pageSize: 20, columns: ["title"] }, widget: base.widget, slot: "main" };
  expect(diffPlacement(base, { ...reordered, id: base.id })).toEqual([]);
  const a: Placement = {
    ...base,
    params: { filter: { status: "open", owner: "me" }, columns: ["title"], "a/b": 1 },
    bind: { total: { placement: "stats", state: "total" } },
  };
  const b: Placement = {
    ...base,
    slot: "side",
    hidden: true,
    params: { filter: { status: "closed" }, columns: ["title", "owner"], extra: null },
    bind: { count: { placement: "stats", state: "count" } },
  };
  expect(diffPlacement(a, b)).toEqual([
    { pointer: "/bind/count", after: { placement: "stats", state: "count" } },
    { pointer: "/bind/total", before: { placement: "stats", state: "total" } },
    { pointer: "/hidden", after: true },
    { pointer: "/params/a~1b", before: 1 },
    { pointer: "/params/columns", before: ["title"], after: ["title", "owner"] },
    { pointer: "/params/extra", after: null },
    { pointer: "/params/filter/owner", before: "me" },
    { pointer: "/params/filter/status", before: "open", after: "closed" },
    { pointer: "/slot", before: "main", after: "side" },
  ]);
});

test("diff_placement_reports_a_widget_hash_change", () => {
  const pinned = { ...base, widget: { ...base.widget, hash: `sha256-${"a".repeat(64)}` } };
  const repinned = { ...base, widget: { ...base.widget, hash: `sha256-${"b".repeat(64)}` }, revision: 4 };
  expect(diffPlacement(pinned, repinned)).toEqual([
    { pointer: "/widget", before: pinned.widget, after: repinned.widget },
  ]);
  expect(diffPlacement(base, pinned)).toEqual([{ pointer: "/widget", before: base.widget, after: pinned.widget }]);
});

import { afterEach, expect, test } from "bun:test";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storeSuite } from "@arnilo/liveframe/conformance";
import {
  loadPlacement,
  memoryStore,
  type Placement,
  type Store,
  validatePlacementHistory,
} from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import { storeFixture } from "../conformance/fixture.ts";

// Plan 053 Task 6 (LF-55): a placement's revision, `putPlacementIf` and `placementHistory`.

const dirs: string[] = [];
async function directory() {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-revision-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const stores: [string, () => Promise<Store>][] = [
  ["memoryStore", async () => memoryStore()],
  ["fileStore", async () => fileStore(await directory())],
];
const { options, pkg, placement } = storeFixture();
const revised = (revision: number, params: Placement["params"] = { n: revision }): Placement => ({
  ...placement,
  params,
  revision,
});

async function rejection(operation: () => Promise<unknown> | undefined) {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected a rejection");
}

/** Every file under `dir` with its bytes, by path. */
async function files(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const file = join(entry.parentPath, entry.name);
      out[file.slice(dir.length + 1)] = await readFile(file, "utf8");
    }
  return out;
}

for (const [name, create] of stores) {
  test(`concurrent_placement_writes_do_not_lose_an_update (${name})`, async () => {
    const store = await create();
    await store.putPlacementIf?.(revised(1), undefined);
    const writes = await Promise.all(
      Array.from({ length: 8 }, (_, i) => store.putPlacementIf?.(revised(2, { writer: i }), 1)),
    );
    expect(writes.filter(Boolean)).toHaveLength(1);
    const winner = writes.indexOf(true);
    expect(await store.getPlacement(placement.id)).toEqual(revised(2, { writer: winner }));
    expect((await store.placementHistory?.(placement.id))?.items).toEqual([revised(1)]);
  });

  test(`put_placement_if_rejects_a_skipped_revision (${name})`, async () => {
    const store = await create();
    await store.putPlacementIf?.(revised(1), undefined);
    for (const [next, expected] of [
      [revised(3), 1],
      [revised(1), 1],
      [placement, 1],
      [revised(2), undefined],
    ] as const)
      expect(await rejection(() => store.putPlacementIf?.(next, expected))).toMatchObject({
        errors: [{ kind: "invalid-document", pointer: "/revision" }],
      });
    expect(await rejection(() => store.putPlacementIf?.({ ...revised(2), slot: "" }, 1))).toMatchObject({
      errors: [{ kind: "invalid-document", pointer: "/slot" }],
    });
    expect(await store.getPlacement(placement.id)).toEqual(revised(1));
    expect((await store.placementHistory?.(placement.id))?.items).toEqual([]);
  });

  test(`rollback_restores_an_earlier_revision_without_touching_state (${name})`, async () => {
    const store = await create();
    await store.putPackage(pkg);
    await store.putPlacementIf?.(revised(1, {}), undefined);
    await store.putPlacementIf?.({ ...revised(2, {}), slot: "side" }, 1);
    const scopes = ["", "viewer:42", "org:acme"];
    for (const [i, scope] of scopes.entries()) await store.putState(placement.id, scope, { count: i });
    const before = await Promise.all(scopes.map((scope) => store.getState(placement.id, scope)));
    const [earlier] = (await store.placementHistory?.(placement.id, { limit: 1 }))?.items ?? [];
    expect(earlier).toEqual(revised(1, {}));
    expect(await store.putPlacementIf?.({ ...(earlier as Placement), revision: 3 }, 2)).toBe(true);
    expect(await store.getPlacement(placement.id)).toEqual(revised(3, {}));
    expect(await Promise.all(scopes.map((scope) => store.getState(placement.id, scope)))).toEqual(before);
    expect((await store.placementHistory?.(placement.id))?.items.map((p) => p.revision)).toEqual([2, 1]);
    const loaded = await loadPlacement(store, placement.id, options, { scope: "viewer:42" });
    expect(loaded).toMatchObject({ ok: true, value: { state: { count: 1 } } });
  });

  test(`history_is_newest_first_and_bounded (${name})`, async () => {
    const store = await create();
    for (let revision = 1; revision <= 103; revision++)
      expect(await store.putPlacementIf?.(revised(revision), revision === 1 ? undefined : revision - 1)).toBe(true);
    const first = await store.placementHistory?.(placement.id);
    expect(first?.items).toHaveLength(100);
    expect(first?.items[0]).toEqual(revised(102));
    expect(validatePlacementHistory(placement.id, first)).toMatchObject({ ok: true });
    const rest = await store.placementHistory?.(placement.id, { cursor: first?.next as string });
    expect(rest).toEqual({ items: [revised(2), revised(1)] });
    expect(await rejection(() => store.placementHistory?.(placement.id, { limit: 101 }))).toMatchObject({
      errors: [{ kind: "invalid-document", pointer: "/limit" }],
    });
  });

  test(`delete_placement_removes_its_history (${name})`, async () => {
    const store = await create();
    await store.putPlacementIf?.(revised(1), undefined);
    await store.putPlacementIf?.(revised(2), 1);
    await store.putPlacementIf?.({ ...revised(1), id: "other" }, undefined);
    await store.putPlacementIf?.({ ...revised(2), id: "other" }, 1);
    await store.deletePlacement(placement.id);
    expect(await store.placementHistory?.(placement.id)).toEqual({ items: [] });
    expect((await store.placementHistory?.("other"))?.items).toEqual([{ ...revised(1), id: "other" }]);
  });

  test(`put_placement_adds_no_history (${name})`, async () => {
    const store = await create();
    await store.putPlacement(placement);
    await store.putPlacement(revised(1));
    await store.putPlacement(revised(1, { n: "again" }));
    expect(await store.placementHistory?.(placement.id)).toEqual({ items: [] });
    expect(await store.putPlacementIf?.(revised(2), 1)).toBe(true);
    expect((await store.placementHistory?.(placement.id))?.items).toEqual([revised(1, { n: "again" })]);
  });
}

test("history_entry_with_a_wrong_id_is_invalid_document", async () => {
  // A store is not trusted (spec §7.4 rule 1): a custom store's answer is checked by `validatePlacementHistory`.
  const answer = { items: [revised(2), { ...revised(1), id: "other" }] };
  expect(validatePlacementHistory(placement.id, answer)).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/history/1" }],
  });
  for (const [items, pointer] of [
    [[revised(1), revised(2)], "/history/1"],
    [[revised(2), revised(2)], "/history/1"],
    [[{ ...revised(1), slot: "" }], "/history/0/slot"],
    [[{ ...revised(1), revision: 0 }], "/history/0/revision"],
  ] as const)
    expect(validatePlacementHistory(placement.id, { items })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer }],
    });
  expect(validatePlacementHistory(placement.id, [revised(1)])).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/history" }],
  });
  // `fileStore` refuses a history file whose record is not the placement and revision its path names.
  const dir = await directory();
  const store = fileStore(dir);
  await store.putPlacementIf?.(revised(1), undefined);
  await store.putPlacementIf?.(revised(2), 1);
  await writeFile(join(dir, "history/home/1.json"), JSON.stringify({ ...revised(1), id: "other" }));
  expect(await rejection(() => store.placementHistory?.(placement.id))).toMatchObject({
    errors: [{ kind: "invalid-document" }],
  });
});

test("store_without_the_methods_passes_the_suite", async () => {
  const create = () => {
    const { putPlacementIf: _put, placementHistory: _history, ...rest } = memoryStore();
    return rest as Store;
  };
  const cases = storeSuite({ create });
  for (const c of cases) await c.run();
});

test("file_store_of_0_4_1_loads_unchanged", async () => {
  // The 0.4.1 layout has no `history/`; the 0.1.0 fixture is that layout (placements, packages, states, styles).
  const dir = await directory();
  await cp(new URL("./fixtures/store-0.1.0/", import.meta.url), dir, { recursive: true });
  const before = await files(dir);
  const store = fileStore(dir);
  expect(await loadPlacement(store, "home", options)).toMatchObject({ ok: true, value: { state: { count: 7 } } });
  expect(await store.placementHistory?.("home")).toEqual({ items: [] });
  expect(await files(dir)).toEqual(before);
  const stored = (await store.getPlacement("home")) as Placement;
  expect(stored.revision).toBeUndefined();
  expect(await store.putPlacementIf?.({ ...stored, revision: 1 }, 0)).toBe(true);
  expect(JSON.parse((await files(dir))["history/home/0.json"] as string)).toEqual(stored);
  expect(await loadPlacement(store, "home", options)).toMatchObject({ ok: true, value: { state: { count: 7 } } });
});

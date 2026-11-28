import { afterAll, afterEach, expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storeSuite } from "@arnilo/liveframe/conformance";
import type { WidgetPackage } from "@arnilo/liveframe/pack";
import { pack } from "@arnilo/liveframe/pack";
import type { Store } from "@arnilo/liveframe/store";
import { loadPlacement } from "@arnilo/liveframe/store";
import { storeFixture } from "../conformance/fixture.ts";
import { obj, validateCapabilities, validateCatalog } from "../index.ts";
import { sha256 } from "../pack/hash.ts";
import { fileStore } from "../store/fs/index.ts";
import manifestDoc from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilitiesDoc from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

const manifest = manifestDoc as WidgetPackage["manifest"];

const pkg: WidgetPackage = {
  format: "liveframe-package/1",
  manifest,
  code: "export default () => null;",
  scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
  hash: `sha256-${"0".repeat(64)}`,
};
const placement = {
  id: "home",
  slot: "main",
  widget: { id: manifest.id, version: manifest.version },
  params: { nested: [1] },
};

const dirs: string[] = [];
async function directory() {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-store-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
const scopes = new WeakMap<Store, string>();
let tenantDir: Promise<string> | undefined;
function tenantRoot() {
  tenantDir ??= mkdtemp(join(tmpdir(), "liveframe-tenants-"));
  return tenantDir;
}
afterAll(async () => {
  if (tenantDir) await rm(await tenantDir, { recursive: true, force: true });
});

test("file_store_reads_0_1_0_directory", async () => {
  const dir = await directory();
  await cp(new URL("./fixtures/store-0.1.0/", import.meta.url), dir, { recursive: true });
  const store = fileStore(dir);
  const { options, style } = storeFixture();
  const loaded = await loadPlacement(store, "home", options);
  expect(loaded).toMatchObject({ ok: true, value: { params: {}, state: { count: 7 } } });
  expect(await store.getStyle(style.kind, style.id, style.version)).toEqual(style);
  expect(await store.getState("home", "viewer:42")).toBeUndefined();
  await store.putState("home", "viewer:42", { count: 42 });
  expect(await Bun.file(join(dir, "states/home/viewer%3A42.json")).json()).toEqual({ count: 42 });
  expect(await fileStore(dir).getState("home", "")).toEqual({ count: 7 });
  expect(await fileStore(dir).getState("home", "viewer:42")).toEqual({ count: 42 });
  await store.putState("home", "", { count: 8 });
  expect(await Bun.file(join(dir, "states/home.json")).json()).toEqual({ count: 8 });
  await store.deletePlacement("home");
  expect(await readdir(join(dir, "states"))).toEqual([]);
});
for (const c of storeSuite({
  async create() {
    const dir = join(await directory(), "new", "store");
    const store = fileStore(dir);
    scopes.set(store, dir);
    return store;
  },
  reopen(store) {
    const dir = scopes.get(store);
    if (!dir) throw new Error("Unknown store scope");
    return fileStore(dir);
  },
  // One directory per tenant (`dir/<tenant>`), the per-request pattern of spec §7.4 rule 2.
  tenants: async (tenant) => fileStore(join(await tenantRoot(), tenant)),
}))
  test(c.name, c.run, c.timeout);

test("file_store_paths_cannot_escape", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  const ids = ["../x", "a/b", "CON", "Queue", "queue", "é😀", "%2E", "a\\b"];
  const encoded = ["%2E%2E%2Fx", "a%2Fb", "%43%4F%4E", "%51ueue", "queue", "%C3%A9%F0%9F%98%80", "%252%45", "a%5Cb"];
  for (const id of ids) {
    await store.putPackage({ ...pkg, manifest: { ...pkg.manifest, id, version: id } });
    await store.putPlacement({ ...placement, id });
    await store.putState(id, "", id);
    await store.putStyle({ kind: "theme", id, version: id, body: id });
  }
  expect((await readdir(join(dir, "placements"))).sort()).toEqual(encoded.map((id) => `${id}.json`).sort());
  expect(new Set(encoded.map((id) => id.toLowerCase())).size).toBe(ids.length);
  for (const [i, id] of ids.entries()) {
    expect(await store.getPackage(id, id)).toMatchObject({ manifest: { id, version: id } });
    expect(await store.getState(id, "")).toBe(id);
    expect(await store.getStyle("theme", id, id)).toMatchObject({ body: id });
    expect(await Bun.file(join(dir, "packages", encoded[i]!, `${encoded[i]}.json`)).exists()).toBe(true);
  }
  expect((await readdir(dir)).sort()).toEqual(["packages", "placements", "states", "styles"]);
});

test("long_ids_are_hashed_into_a_file_name_that_fits", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  const long = "任".repeat(128);
  await store.putPlacement({ ...placement, id: long });
  const files = await readdir(join(dir, "placements"));
  expect(files).toHaveLength(1);
  const file = files[0] ?? "";
  // Percent-encoding 128 CJK code points is 384 bytes; the hashed name is 65 plus ".json".
  expect(file).toBe(`~${sha256(new TextEncoder().encode(long))}.json`);
  expect(Buffer.byteLength(file, "utf8")).toBeLessThanOrEqual(255);
  expect(await store.getPlacement(long)).toMatchObject({ id: long });
  // An id that is escaped but still short keeps its readable, reversible name.
  await store.putPlacement({ ...placement, id: "é😀" });
  expect((await readdir(join(dir, "placements"))).sort()).toContain("%C3%A9%F0%9F%98%80.json");
});

test("null_placement_record_fails_closed", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  await store.putPlacement(placement);
  for (const record of ["null", "[]", "3", '{"slot":"x"}', '{"id":7}']) {
    await writeFile(join(dir, "placements", "other.json"), record);
    await expect(store.listPlacements()).rejects.toMatchObject({
      name: "LiveframeFailure",
      errors: [{ kind: "invalid-document", message: expect.stringContaining("other.json") }],
    });
  }
  await rm(join(dir, "placements", "other.json"));
  expect(await store.listPlacements()).toEqual({ items: [placement] });
});

test("corrupt_file_is_typed_error", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  await store.putPlacement(placement);
  const path = join(dir, "placements", "home.json");
  await writeFile(path, '{"id":');
  const catalog = validateCatalog(catalogDoc);
  const capabilities = validateCapabilities(capabilitiesDoc);
  if (!catalog.ok || !capabilities.ok) throw new Error("Invalid fixture");
  const result = await loadPlacement(store, "home", { catalog: catalog.value, capabilities: capabilities.value });
  expect(result).toEqual({
    ok: false,
    errors: [expect.objectContaining({ kind: "invalid-document", message: expect.stringContaining(path) })],
  });
  for (const record of ["states/home.json", "packages/test/1.json", "styles/theme/test/1.json"]) {
    const file = join(dir, record);
    await mkdir(join(file, ".."), { recursive: true });
    await writeFile(file, "{");
  }
  for (const read of [
    () => store.getState("home", ""),
    () => store.getPackage("test", "1"),
    () => store.getStyle("theme", "test", "1"),
  ])
    await expect(read()).rejects.toMatchObject({
      name: "LiveframeFailure",
      errors: [expect.objectContaining({ kind: "invalid-document" })],
    });
  const options = { catalog: catalog.value, capabilities: capabilities.value };
  const packed = pack(
    {
      files: { "entry.ts": "export default () => null;" },
      entry: "entry.ts",
      manifest: {
        ...pkg.manifest,
        id: "test",
        version: "1",
        params: obj({}),
        state: obj({}),
        initialState: {},
        context: obj({}),
        sources: {},
        actions: [],
      },
      scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
    },
    options,
  );
  if (!packed.ok) throw new Error(JSON.stringify(packed.errors));
  await store.putPlacement({ ...placement, widget: { id: "test", version: "1" }, params: {} });
  // Parse failures in either package or state must fail the load, rather than reset state.
  for (const record of ["packages/test/1.json", "states/home.json"]) {
    const result = await loadPlacement(store, "home", options);
    expect(result).toEqual({
      ok: false,
      errors: [expect.objectContaining({ kind: "invalid-document", message: expect.stringContaining(record) })],
    });
    await writeFile(join(dir, record), JSON.stringify(record.startsWith("packages/") ? packed.value : {}));
  }
  expect((await loadPlacement(store, "home", options)).ok).toBe(true);
});

test("file_store_ignores_leftover_temps_and_replaces_complete_records", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  await store.putPlacement(placement);
  await writeFile(join(dir, "placements", "home.json.leftover.tmp"), "{");
  expect(await store.listPlacements()).toEqual({ items: [placement] });
  await Promise.all(
    Array.from({ length: 20 }, (_, n) => store.putState("home", "", { n, payload: "x".repeat(10000) })),
  );
  expect(await store.getState("home", "")).toMatchObject({ payload: "x".repeat(10000) });
  expect(await readdir(join(dir, "states"))).toEqual(["home.json"]);
  const results = await Promise.allSettled([
    store.putPackage(pkg),
    fileStore(dir).putPackage({ ...pkg, hash: `sha256-${"1".repeat(64)}` }),
  ]);
  expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
  expect(await store.getPackage(pkg.manifest.id, pkg.manifest.version)).toEqual(pkg);
});

test("file_store_readers_only_see_complete_replacements", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  const old = { payload: "old".repeat(100000) };
  const next = { payload: "new".repeat(100000) };
  await store.putState("home", "", old);
  const replacing = store.putState("home", "", next);
  for (let i = 0; i < 20; i++) {
    expect<unknown[]>([old, next]).toContainEqual(await fileStore(dir).getState("home", ""));
  }
  await replacing;
  expect(await store.getState("home", "")).toEqual(next);
  // A failed rename must leave no partial record or temporary file behind.
  await mkdir(join(dir, "states", "blocked.json"));
  await expect(store.putState("blocked", "", next)).rejects.toBeDefined();
  expect((await readdir(join(dir, "states"))).sort()).toEqual(["blocked.json", "home.json"]);
});

test("file_store_claims_survive_reopen_and_deletion_clears_them", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  expect(await store.claimIntent?.("home", "viewer:42", "intent-0000000001", 3)).toBe(true);
  expect(await fileStore(dir).claimIntent?.("home", "viewer:42", "intent-0000000001", 3)).toBe(false);
  expect(await store.claimIntent?.("home", "viewer:42", "intent-0000000002", 2)).toBe(false);
  await store.deletePlacement("home");
  expect(await store.claimIntent?.("home", "viewer:42", "intent-0000000001", 3)).toBe(true);
});

test("file_store_lists_in_id_order_and_reads_only_the_page", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  // Encoded names do not sort as ids do ("%" sorts before digits), and a long id is a hashed name.
  const ids = ["0", "A", "a", "é", "任".repeat(128), "z"];
  for (const id of [...ids].reverse()) await store.putPlacement({ ...placement, id });
  const listed = (await store.listPlacements()).items.map((p) => p.id);
  expect(listed).toEqual([...ids].sort());
  // A corrupt record past the requested page is never read.
  const corrupt = join(dir, "placements", "%C3%A9.json");
  await writeFile(corrupt, "{");
  const first = await store.listPlacements({ limit: 2 });
  expect(first.items.map((p) => p.id)).toEqual(["0", "A"]);
  expect(typeof first.next).toBe("string");
  await expect(store.listPlacements()).rejects.toMatchObject({ errors: [{ kind: "invalid-document" }] });
  // A record whose id is not the one its name encodes is corrupt.
  await writeFile(corrupt, JSON.stringify({ ...placement, id: "y" }));
  await expect(store.listPlacements()).rejects.toMatchObject({ errors: [{ kind: "invalid-document" }] });
});

test("a_deleted_package_makes_its_placement_not_found", async () => {
  const dir = await directory();
  const { pkg: stored, placement: placed, options } = storeFixture();
  const { id, version } = stored.manifest;
  const store = fileStore(dir);
  await store.putPackage(stored);
  await store.putPlacement(placed);
  await store.deletePackage?.(id, version);
  expect(await loadPlacement(store, placed.id, options)).toMatchObject({
    ok: false,
    errors: [{ kind: "not-found", pointer: "/widget" }],
  });
  // The tombstone survives a reopen and is never listed.
  const reopened = fileStore(dir);
  expect(await reopened.listPackages?.()).toEqual({ items: [] });
  expect(await reopened.listVersions?.(id)).toEqual([]);
  await expect(reopened.putPackage({ ...stored, hash: `sha256-${"9".repeat(64)}` })).rejects.toMatchObject({
    errors: [{ kind: "version-conflict" }],
  });
  await reopened.putPackage(stored);
  expect((await loadPlacement(reopened, placed.id, options)).ok).toBe(true);
  // Restoring removes the tombstone.
  expect((await readdir(join(dir, "tombstones"), { recursive: true })).filter((f) => f.endsWith(".json"))).toEqual([]);
});

test("list_packages_and_versions_return_identities_only", async () => {
  const dir = await directory();
  const store = fileStore(dir);
  const long = "任".repeat(128);
  for (const [id, version] of [
    ["b", "1"],
    [long, "1"],
    ["a", long],
  ] as const)
    await store.putPackage({ ...pkg, manifest: { ...pkg.manifest, id, version } });
  const listed = await store.listPackages?.();
  expect(listed).toEqual({
    items: [
      { id: "a", version: long, hash: pkg.hash },
      { id: "b", version: "1", hash: pkg.hash },
      { id: long, version: "1", hash: pkg.hash },
    ],
  });
  expect(await store.listVersions?.(long)).toEqual([{ version: "1", hash: pkg.hash }]);
  expect(await store.listVersions?.("a")).toEqual([{ version: long, hash: pkg.hash }]);
});

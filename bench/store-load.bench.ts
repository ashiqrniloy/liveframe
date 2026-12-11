import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pack } from "../src/pack/index.ts";
import { fileStore } from "../src/store/fs/index.ts";
import { loadPlacement, memoryStore, verifiedPackages } from "../src/store/index.ts";
import { obj, validateCatalog, validateCapabilities, type Result } from "../src/index.ts";
import catalogDoc from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import capabilitiesDoc from "../src/__tests__/fixtures/proof/capabilities.json" with { type: "json" };
import { budget, metric } from "./metrics.ts";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const install = {
  catalog: value(validateCatalog(catalogDoc)),
  capabilities: value(validateCapabilities(capabilitiesDoc)),
};
const pkg = value(
  pack(
    {
      files: { "entry.ts": 'throw new Error("must not execute"); export default () => null;' },
      entry: "entry.ts",
      manifest: {
        format: "liveframe-manifest/1",
        id: "bench",
        version: "1",
        catalogId: install.catalog.catalogId,
        params: obj({}),
        state: obj({}),
        initialState: {},
        context: obj({}),
        sources: {},
        actions: [],
      },
      scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
    },
    install,
  ),
);
const store = memoryStore();
await store.putPackage(pkg);
for (let i = 0; i < 100; i++)
  await store.putPlacement({ id: String(i), slot: "main", widget: { id: "bench", version: "1" }, params: {} });

for (const cached of [false, true]) {
  const cache = verifiedPackages();
  let misses = 0;
  const verified = {
    get: cache.get,
    set(key: string, verified: typeof pkg) {
      misses++;
      cache.set(key, verified);
    },
  };
  const start = performance.now();
  let first: typeof pkg | undefined;
  for (let i = 0; i < 100; i++) {
    const loaded = value(await loadPlacement(store, String(i), install, cached ? { verified } : {}));
    if (cached && first && loaded.package !== first) throw new Error("Cache did not reuse verified package");
    first = loaded.package;
  }
  const ms = performance.now() - start;
  const verifications = cached ? misses : 100;
  budget(!cached || verifications === 1, `Expected one verification, got ${verifications}`, "count");
  // Counts follow the load path: one fresh hash per load, plus verifyPackage's hash on each cache miss.
  const hashes = cached ? 100 + misses : 100;
  console.log(JSON.stringify({ cached, placements: 100, verifications, hashes, ms }));
}

// Plan 053 Task 6: a `fileStore` revision write keeps the replaced record, one more file than `putPlacement`.
const dir = await mkdtemp(join(tmpdir(), "liveframe-bench-revision-"));
try {
  const files = fileStore(dir);
  const placement = { id: "p", slot: "main", widget: { id: "bench", version: "1" }, params: {} };
  const writes = 100;
  let start = performance.now();
  for (let i = 1; i <= writes; i++) await files.putPlacement({ ...placement, params: { i } });
  const putMs = (performance.now() - start) / writes;
  await files.deletePlacement("p");
  start = performance.now();
  let wrote = 0;
  for (let i = 1; i <= writes; i++)
    if (await files.putPlacementIf?.({ ...placement, params: { i }, revision: i }, i === 1 ? undefined : i - 1))
      wrote++;
  const putIfMs = (performance.now() - start) / writes;
  budget(wrote === writes, `Expected ${writes} revision writes, got ${wrote}`, "count");
  console.log(JSON.stringify({ fileStore: { writes, putPlacementMs: putMs, putPlacementIfWithHistoryMs: putIfMs } }));
  metric("store_file_put_placement_ms", putMs);
  metric("store_file_put_placement_if_history_ms", putIfMs);
} finally {
  await rm(dir, { recursive: true, force: true });
}

import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import manifest from "../src/__tests__/fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "../src/__tests__/fixtures/proof/capabilities.json" with { type: "json" };
import rawCatalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import type { TreePatch } from "../src/formats/tree-patch.ts";
import { type Catalog, compileValidator, type UiNode, type UiTree, validatePatched } from "../src/index.ts";
import { createSurfaceCore } from "../src/surface/core.ts";
import { budget, metric, timed } from "./metrics.ts";

// Accepting a one-row patch at 4,900 nodes (plan 046 Task 4, LF-35): `validatePatched` on a tree the validator
// accepted, then `createSurfaceCore().accept`, which runs the reuse pass and the context build. The patches are
// chained, so each base is the result the core accepted last, as on a client. CPU time per patch, the median of
// nine batches of 200, after 400 warm-ups.
const ROWS = 4899;
const BATCH = 200;
const BATCHES = 9;
const WARMUP = 400;
// Tightened from 1 ms by plan 050 Task 9, which hands the base's index and id sets on instead of copying them.
const BUDGET_MS = 0.75;

const catalog = rawCatalog as unknown as Catalog;
const validator = compileValidator({ catalog, capabilities, manifest });

const children: UiNode[] = Array.from({ length: ROWS }, (_, i) => ({
  id: `root/r${i}`,
  kind: "text",
  props: { text: `row ${i}` },
}));
const first: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "bench",
  revision: 1,
  root: { id: "root", kind: "stack", props: {}, children },
};

const core = createSurfaceCore({ catalog, validator, onIntent: () => undefined });
assert(core.accept(first).ok, "the first tree must be accepted");
let current = first;

/** One patch: a row's text changes, cycling through the rows so each base differs from the last. */
function step(i: number, check = false): void {
  const row = (i * 7919) % ROWS;
  const patch: TreePatch = {
    format: "liveframe/tree-patch/1",
    catalogId: current.catalogId,
    surfaceId: current.surfaceId,
    base: current.revision,
    revision: current.revision + 1,
    ops: [{ op: "set", id: `root/r${row}`, kind: "text", props: { text: `row ${row} v${i}` } }],
  };
  const next = validatePatched(current, patch, validator);
  assert(next.ok, "the patch must be accepted");
  const accepted = core.accept(next.value);
  if (check) assert(accepted.ok && accepted.value.root?.items.length === ROWS, "the core must accept the patch");
  current = next.value;
}

for (let i = 0; i < WARMUP; i++) step(i, i === 0);
let i = WARMUP;
const batches = Array.from({ length: BATCHES }, () => timed(() => step(i++), BATCH));
const mid = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] as number;
const cpuMs = mid(batches.map((batch) => batch.cpuMs));
const wallMs = mid(batches.map((batch) => batch.wallMs));

console.log(`Host: ${platform()} ${release()}, ${cpus()[0]?.model ?? "unknown CPU"} x${cpus().length}`);
console.log(`Load average (1/5/15 min): ${loadavg().join(", ")}`);
console.log(
  `patched.accept4900: one-row set at ${ROWS + 1} nodes, validatePatched then core.accept; ${WARMUP} warm-ups, median of ${BATCHES} batches of ${BATCH}: ${cpuMs.toFixed(4)} ms CPU, ${wallMs.toFixed(4)} ms wall (CPU < ${BUDGET_MS} ms)`,
);
metric("patched.accept4900.cpuMs", cpuMs);
metric("patched.accept4900.wallMs", wallMs);
budget(cpuMs < BUDGET_MS, `patched.accept4900 CPU ${cpuMs.toFixed(3)} ms exceeds ${BUDGET_MS} ms`, "cpu");

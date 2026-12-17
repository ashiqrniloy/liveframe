// Plan 057 Task 1: what the framework-free surface core costs in Bun (JavaScriptCore), on the queue of
// `bench/fixtures/scale.ts` at the realistic size (96 rows, 675 nodes) and at the node cap (713 rows, 4,994 nodes).
//   1. The first context build: `createSurfaceCore().accept` of a tree the validator already accepted, so the walk is
//      skipped (spec §10) and what is timed is the core's own work, in CPU µs per node.
//   2. `slot("root")` over every context of that build, in CPU µs per call.
//   3. The heap the core retains per node, beside the heap of the tree itself and of the validator's acceptance record,
//      read with `heapStats()` after `Bun.gc(true)` as `bench/scale.bench.ts` reads it.
// Budgets: plans/evidence/057-baseline.md § "Bun rows".
//
//   bun --conditions liveframe:source bench/surface-core.bench.ts [--json <file>]

import { heapStats } from "bun:jsc";
import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { catalog } from "../src/__tests__/fixtures/react-surface.tsx";
import type { Result, UiNode, UiTree } from "../src/index.ts";
import { createSurfaceCore, type NodeContext } from "../src/surface/index.ts";
import { CAP_ROWS, queueNodes, queueTree, queueValidator, REALISTIC_ROWS } from "./fixtures/scale.ts";
import { budget, metric, timed } from "./metrics.ts";

// The budgets (plans/evidence/057-baseline.md § "Bun rows"), under plan 049's rule: about twice the highest quiet
// median for CPU, the measured figure with stated headroom for heap. Provisional until the owner confirms them in
// Task 1's decision; Task 10 sets the final figures.
const BUDGET = {
  buildUsPerNode: 3,
  slotUsPerCall: 0.4,
  coreHeapBytesPerNode: 1_650,
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] as number;
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + countNodes(child), 0);
const heap = () => {
  const stats = heapStats();
  return stats.heapSize + stats.extraMemorySize;
};
/** The settled heap: three forced collections, so finalizers and weak entries released by the first are gone too. */
const settled = () => {
  for (let i = 0; i < 3; i++) Bun.gc(true);
  return heap();
};
const contextsOf = (root: NodeContext): NodeContext[] => [root, ...root.items.flatMap(contextsOf)];

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(`Load average (1/5/15 min): ${loadavg().join(", ")}`);

const validator = queueValidator();
const coreOf = () => createSurfaceCore({ catalog, validator, onIntent: () => {} });

const rows: [name: string, figure: number, ok: boolean, message: string, kind: "cpu" | "count"][] = [];
for (const [size, count] of [
  ["realistic", REALISTIC_ROWS],
  ["cap", CAP_ROWS],
] as const) {
  const nodes = queueNodes(count);
  const tree = value(validator.validateTree(queueTree(count)));
  assert.equal(countNodes(tree.root), nodes);

  // 1. The first context build: a fresh core per accept, so nothing is reused; the tree is already accepted.
  const build = () => {
    const accepted = coreOf().accept(tree);
    assert(accepted.ok);
  };
  const batch = count === CAP_ROWS ? 4 : 30;
  for (let i = 0; i < batch * 3; i++) build();
  const buildUs = (median(Array.from({ length: 9 }, () => timed(build, batch).cpuMs)) * 1000) / nodes;

  // 2. `slot("root")` over every context of one build.
  const contexts = contextsOf(value(coreOf().accept(tree)).root as NodeContext);
  assert.equal(contexts.length, nodes);
  const slots = () => {
    for (const context of contexts) context.slot("root");
  };
  for (let i = 0; i < 20; i++) slots();
  const slotUs = (median(Array.from({ length: 9 }, () => timed(slots, 10).cpuMs)) * 1000) / nodes;

  // 3. Heap: K trees, then their acceptance records, then one core per tree, each step settled.
  const copies = count === CAP_ROWS ? 8 : 40;
  const before = settled();
  const trees: UiTree[] = Array.from({ length: copies }, () => queueTree(count));
  const withTrees = settled();
  for (const each of trees) value(validator.validateTree(each));
  const withRecords = settled();
  const cores = trees.map((each) => {
    const core = coreOf();
    value(core.accept(each));
    return core;
  });
  const withCores = settled();
  assert.equal(cores.length, copies);
  const perNode = (bytes: number) => bytes / (copies * nodes);
  const treeBytes = perNode(withTrees - before);
  const recordBytes = perNode(withRecords - withTrees);
  const coreBytes = perNode(withCores - withRecords);

  console.log(
    `${size} (${nodes} nodes): first context build ${buildUs.toFixed(3)} µs CPU per node; slot("root") ${slotUs.toFixed(4)} µs per call; heap per node: tree ${treeBytes.toFixed(0)} B, acceptance record ${recordBytes.toFixed(0)} B, core ${coreBytes.toFixed(0)} B`,
  );
  metric(`surfaceCore.${size}.buildUsPerNode`, buildUs);
  metric(`surfaceCore.${size}.slotUsPerCall`, slotUs);
  metric(`surfaceCore.${size}.treeHeapBytesPerNode`, treeBytes);
  metric(`surfaceCore.${size}.recordHeapBytesPerNode`, recordBytes);
  metric(`surfaceCore.${size}.coreHeapBytesPerNode`, coreBytes);
  rows.push(
    [
      `surfaceCore.${size}.buildUsPerNode`,
      buildUs,
      buildUs <= BUDGET.buildUsPerNode,
      `the first context build of the ${size} queue costs ${buildUs.toFixed(3)} µs CPU per node (budget ${BUDGET.buildUsPerNode} µs)`,
      "cpu",
    ],
    [
      `surfaceCore.${size}.slotUsPerCall`,
      slotUs,
      slotUs <= BUDGET.slotUsPerCall,
      `slot("root") on the ${size} queue costs ${slotUs.toFixed(4)} µs CPU per call (budget ${BUDGET.slotUsPerCall} µs)`,
      "cpu",
    ],
    [
      `surfaceCore.${size}.coreHeapBytesPerNode`,
      coreBytes,
      coreBytes <= BUDGET.coreHeapBytesPerNode,
      `the core retains ${coreBytes.toFixed(0)} B per node of the ${size} queue (budget ${BUDGET.coreHeapBytesPerNode} B)`,
      "count",
    ],
  );
}
console.log(`Load average at end: ${loadavg().join(", ")}`);
for (const [, , ok, message, kind] of rows) budget(ok, message, kind);

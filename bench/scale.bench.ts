// Plan 049 Task 4 (LF-41): server-side rows at the sizes an adopter runs. Stress rows under roadmap §1: they sit
// beside the realistic 679-node rows of the other stages and do not replace them.
//   1. A queue tree at the node cap: validateTree, render() and renderKey.
//   2. A burst of 200 one-row patches on it: applyPatch and validatePatched (LF-35), and the patch bytes.
//   3. A full re-sort: diffTrees to the reversed rows, the patch's operations and bytes, and applyPatch of it.
//   4. 1,000 viewers of one placement: renderPlacement per viewer scope, and the retained heap per Served (LF-29's
//      baseline: no render is shared, and two viewers with different data get different trees). Then the same viewers
//      with renderCache() (plan 050 Task 3): one runner call, and the cost of a viewer whose lookup misses.
//   5. A store with simulated latency: round trips and wall time for one placement, a page of twelve, the setState
//      path and a session render (LF-30).
// Budgets: plans/evidence/049-scale-baseline.md § "Scale rows".

import { heapStats } from "bun:jsc";
import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { drafts, packageOptions } from "../src/__tests__/fixtures/widgets/drafts.ts";
import type { TreePatch } from "../src/formats/tree-patch.ts";
import {
  createSession,
  memoryServedStore,
  renderCache,
  renderPlacement,
  renderPlacements,
  reviveServed,
  type Served,
  type SourceCall,
  toServedRecord,
} from "../src/host/index.ts";
import { applyPatch, diffTrees, type Result, type UiNode, validatePatched } from "../src/index.ts";
import { renderKey } from "../src/pack/hash.ts";
import { pack } from "../src/pack/index.ts";
import { inProcessRunner } from "../src/preview/index.ts";
import { render } from "../src/sdk/index.ts";
import { memoryStore, verifiedPackages } from "../src/store/index.ts";
import { DEFAULT_LIMITS } from "../src/validate/tree.ts";
import {
  CAP_ROWS,
  queueNodes,
  queueRows,
  queueTree,
  queueValidator,
  queueWidget,
  REALISTIC_ROWS,
  slowStore,
} from "./fixtures/scale.ts";
import { budget, metric, timed } from "./metrics.ts";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + countNodes(child), 0);
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] as number;
const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

/** CPU milliseconds per run: the median of `batches` batches of `size`, after `warmup` runs (`timed()`'s figure). */
function cpu(run: (i: number) => unknown, { warmup = 20, batches = 5, size = 20 } = {}): number {
  for (let i = 0; i < warmup; i++) run(i);
  let i = warmup;
  return median(Array.from({ length: batches }, () => timed(() => run(i++), size).cpuMs));
}
/** The same for an async run (as `bench/host.bench.ts` samples the pipeline). */
async function cpuAsync(run: (i: number) => Promise<unknown>, { warmup = 3, batches = 5, size = 6 } = {}) {
  for (let i = 0; i < warmup; i++) await run(i);
  const samples: number[] = [];
  for (let b = 0; b < batches; b++) {
    const start = process.cpuUsage();
    for (let i = 0; i < size; i++) await run(warmup + b * size + i);
    const used = process.cpuUsage(start);
    samples.push((used.user + used.system) / 1000 / size);
  }
  return median(samples);
}

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(`Load average (1/5/15 min): ${loadavg().join(", ")}`);

// The budgets, confirmed by the owner on 2026-12-03 (plans/evidence/049-scale-baseline.md § "Scale rows"): about 2×
// the measured figure for CPU and wall, the measured round trips exactly, and some headroom for bytes and heap.
const BUDGET = {
  capValidateMs: 15,
  capRenderMs: 32,
  capRenderKeyMs: 2,
  burstApplyMs: 1.5,
  burstValidateMs: 0.7,
  burstPatchBytes: 256,
  resortDiffMs: 7,
  resortOps: 713,
  resortBytes: 40_000,
  resortApplyMs: 9,
  viewerMs: 18,
  // A shared viewer costs at most half an unshared one's budget (plan 050 Task 3): what is left is R1–R6, not the render.
  sharedViewerMs: 9,
  viewerHeapBytes: 512 * 1024,
  oneRounds: 1,
  pageRounds: 1,
  setStateRounds: 2,
  sessionRounds: 4,
  oneWallMs: 20,
  pageWallMs: 180,
  setStateWallMs: 30,
  sessionWallMs: 90,
};

// 1. The cap tree, and the same queue at the realistic size for the per-node comparison.
const validator = queueValidator();
const capNodes = queueNodes(CAP_ROWS);
assert(capNodes <= DEFAULT_LIMITS.nodes && capNodes > DEFAULT_LIMITS.nodes - 100, "the cap tree must be within 100");
const cap = value(validator.validateTree(queueTree(CAP_ROWS)));
assert.equal(countNodes(cap.root), capNodes);
const realistic = value(validator.validateTree(queueTree(REALISTIC_ROWS)));
const inputsOf = (rows: number) => ({
  params: {},
  state: { selected: "task:0" },
  data: { rows: queueRows(rows) },
  context: {},
});
const renderOptions = { validator, surfaceId: "proof", revision: 0 };
const capInputs = inputsOf(CAP_ROWS);
const realisticInputs = inputsOf(REALISTIC_ROWS);
assert.deepEqual(value(render(queueWidget, capInputs, renderOptions)), cap, "render() must build the generator's tree");

const capValidateMs = cpu(() => validator.validateTree(cap));
const realisticValidateMs = cpu(() => validator.validateTree(realistic), { warmup: 200, size: 200 });
const capRenderMs = cpu(() => render(queueWidget, capInputs, renderOptions));
const realisticRenderMs = cpu(() => render(queueWidget, realisticInputs, renderOptions), { warmup: 200, size: 200 });
const keyOf = (inputs: typeof capInputs) => () =>
  renderKey({ hash: "sha256-bench", catalogId: cap.catalogId, ...inputs });
const capRenderKeyMs = cpu(keyOf(capInputs));
const realisticRenderKeyMs = cpu(keyOf(realisticInputs), { warmup: 200, size: 200 });
const realisticNodes = queueNodes(REALISTIC_ROWS);
const perNode = (ms: number, nodes: number) => (ms * 1000) / nodes;
const capRows = [
  ["validateTree", capValidateMs, realisticValidateMs],
  ["render", capRenderMs, realisticRenderMs],
  ["renderKey", capRenderKeyMs, realisticRenderKeyMs],
] as const;
for (const [name, capMs, realMs] of capRows) {
  const ratio = perNode(capMs, capNodes) / perNode(realMs, realisticNodes);
  metric(`scale.cap.${name}.cpuMs`, capMs);
  metric(`scale.cap.${name}.usPerNode`, perNode(capMs, capNodes));
  metric(`scale.realistic.${name}.usPerNode`, perNode(realMs, realisticNodes));
  console.log(
    `cap.${name}: ${capNodes} nodes ${capMs.toFixed(3)} ms CPU, ${perNode(capMs, capNodes).toFixed(3)} µs/node; ${realisticNodes} nodes ${perNode(realMs, realisticNodes).toFixed(3)} µs/node; cap/realistic per node ${ratio.toFixed(2)}×${ratio > 1.5 ? " (finding: over 1.5×)" : ""}`,
  );
}

// 2. A burst of 200 one-row patches, chained as a client receives them; the median of five bursts.
const BURST = 200;
const patchAt = (base: typeof cap, i: number): TreePatch => {
  const row = (i * 7919) % CAP_ROWS;
  return {
    format: "liveframe/tree-patch/1",
    catalogId: base.catalogId,
    surfaceId: base.surfaceId,
    base: base.revision,
    revision: base.revision + 1,
    ops: [
      { op: "set", id: `root/rows/task:${row}/title`, kind: "text", props: { text: `Synthetic task ${row} v${i}` } },
    ],
  };
};
function burst(step: (base: typeof cap, patch: TreePatch) => Result<typeof cap>): number {
  let current = cap;
  return timed((i) => {
    current = value(step(current, patchAt(current, i)));
  }, BURST).cpuMs;
}
let patchBytes = 0;
{
  let current = cap;
  for (let i = 0; i < BURST; i++) {
    const patch = patchAt(current, i);
    patchBytes = Math.max(patchBytes, bytes(patch));
    current = value(validatePatched(current, patch, validator));
  }
  assert.equal(countNodes(current.root), capNodes);
}
burst(applyPatch);
burst((base, patch) => validatePatched(base, patch, validator));
const burstApplyMs = median(Array.from({ length: 5 }, () => burst(applyPatch)));
const burstValidateMs = median(Array.from({ length: 5 }, () => burst((b, p) => validatePatched(b, p, validator))));
metric("scale.burst.applyPatch.cpuMs", burstApplyMs);
metric("scale.burst.validatePatched.cpuMs", burstValidateMs);
metric("scale.burst.patchBytes", patchBytes);
console.log(
  `burst: ${BURST} one-row patches at ${capNodes} nodes; per patch applyPatch ${burstApplyMs.toFixed(4)} ms CPU, validatePatched ${burstValidateMs.toFixed(4)} ms CPU; largest patch ${patchBytes} bytes`,
);

// 3. A full re-sort: the same rows, last first.
const reversed = value(validator.validateTree(queueTree(CAP_ROWS, { revision: 1, reversed: true })));
const resort = value(diffTrees(cap, reversed));
assert.deepEqual(value(applyPatch(cap, resort)), reversed, "the re-sort patch must produce the reversed tree");
assert(value(validatePatched(cap, resort, validator)), "the re-sort patch must validate");
const resortOps = resort.ops.length;
const resortBytes = bytes(resort);
const resortDiffMs = cpu(() => diffTrees(cap, reversed));
const resortApplyMs = cpu(() => applyPatch(cap, resort));
metric("scale.resort.diffTrees.cpuMs", resortDiffMs);
metric("scale.resort.ops", resortOps);
metric("scale.resort.bytes", resortBytes);
metric("scale.resort.applyPatch.cpuMs", resortApplyMs);
console.log(
  `resort: ${CAP_ROWS} rows reversed at ${capNodes} nodes; diffTrees ${resortDiffMs.toFixed(3)} ms CPU, ${resortOps} ops, ${resortBytes} bytes (tree ${bytes(cap)} bytes); applyPatch ${resortApplyMs.toFixed(3)} ms CPU`,
);

// 4. 1,000 viewers of the agent-home placement (679 nodes), each in its own scope with equal inputs.
const homeDraft = drafts[0];
assert(homeDraft, "missing agent-home draft");
const install = packageOptions;
const homePkg = value(pack(homeDraft, install));
const scenario = homePkg.scenarios[0];
assert(scenario, "missing agent-home scenario");
const homeState = scenario.state ?? homePkg.manifest.initialState;
const store = memoryStore();
await store.putPackage(homePkg);
const placementOf = (id: string) => ({
  id,
  slot: "main",
  widget: { id: homePkg.manifest.id, version: homePkg.manifest.version },
  params: scenario.params,
});
await store.putPlacement(placementOf("home"));
await store.putState("home", "", homeState);
/** Each call answered from the scenario; the viewer "other" sees a different `checked`. */
const resolve = async (calls: readonly SourceCall[], viewer: string) =>
  Object.fromEntries(
    calls.map((call) => {
      const data = scenario.data[call.alias];
      return [call.id, { ok: true as const, value: viewer === "other" && call.alias === "checked" ? "other" : data }];
    }),
  ) as never;
const wiring = {
  store,
  runner: inProcessRunner(),
  installs: { [install.catalog.catalogId]: install },
  resolve,
  verified: verifiedPackages(),
  runOptions: { timeoutMs: 5000 },
  placementId: "home",
  catalogId: install.catalog.catalogId,
  viewer: "viewer",
  context: scenario.context,
};
const homeFirst = value(await renderPlacement(wiring)).served;
const homeNodes = countNodes(homeFirst.tree.root);
// Law 4: no sharing across data. Two viewers with different resolved data get different trees.
const seen = value(await renderPlacement({ ...wiring, scope: "a", viewer: "same" })).served.tree;
const other = value(await renderPlacement({ ...wiring, scope: "b", viewer: "other" })).served.tree;
assert.notDeepEqual(seen.root, other.root, "two viewers with different data must get different trees");
const VIEWERS = 1000;
for (let i = 0; i < 20; i++) await renderPlacement({ ...wiring, scope: `warm${i}` });
Bun.gc(true);
const heapOf = () => {
  const stats = heapStats();
  return stats.heapSize + stats.extraMemorySize;
};
const heapBefore = heapOf();
const kept: Served[] = [];
const viewersStart = process.cpuUsage();
for (let i = 0; i < VIEWERS; i++)
  kept.push(value(await renderPlacement({ ...wiring, scope: `viewer${i}`, viewer: `v${i}` })).served);
const viewersUsed = process.cpuUsage(viewersStart);
Bun.gc(true);
const viewerHeapBytes = (heapOf() - heapBefore) / kept.length;
const viewersTotalMs = (viewersUsed.user + viewersUsed.system) / 1000;
const viewerMs = viewersTotalMs / VIEWERS;
assert.equal(new Set(kept.map((served) => served.key)).size, 1, "equal inputs must give one render key");
metric("scale.viewers.totalCpuMs", viewersTotalMs);
metric("scale.viewers.perViewerCpuMs", viewerMs);
metric("scale.viewers.heapBytesPerServed", viewerHeapBytes);
console.log(
  `viewers: ${VIEWERS} scopes of one ${homeNodes}-node placement, equal inputs; ${viewersTotalMs.toFixed(0)} ms CPU in total, ${viewerMs.toFixed(3)} ms per viewer; retained heap ${(viewerHeapBytes / 1024).toFixed(1)} KiB per Served`,
);

// 4b. The same 1,000 viewers with `renderCache()` on the wiring (spec §7.7 R7a): one runner call, and each viewer pays
// R1–R7, the cache lookup and the framing only. No `previous`, so `diffTrees` does not run.
const counting = inProcessRunner();
let runnerCalls = 0;
const sharedWiring = {
  ...wiring,
  renderCache: renderCache(),
  runner: {
    render: (...args: Parameters<typeof counting.render>) => {
      runnerCalls++;
      return counting.render(...args);
    },
  },
};
const sharedSeen = value(await renderPlacement({ ...sharedWiring, scope: "a", viewer: "same" })).served.tree;
const sharedOther = value(await renderPlacement({ ...sharedWiring, scope: "b", viewer: "other" })).served.tree;
assert.notDeepEqual(sharedSeen.root, sharedOther.root, "a shared render must never cross different data");
for (let i = 0; i < 20; i++) await renderPlacement({ ...sharedWiring, scope: `warm${i}` });
runnerCalls = 0;
const sharedKept: Served[] = [];
const sharedStart = process.cpuUsage();
for (let i = 0; i < VIEWERS; i++)
  sharedKept.push(value(await renderPlacement({ ...sharedWiring, scope: `shared${i}`, viewer: `v${i}` })).served);
const sharedUsed = process.cpuUsage(sharedStart);
const sharedViewerMs = (sharedUsed.user + sharedUsed.system) / 1000 / VIEWERS;
assert.equal(runnerCalls, 0, "1,000 viewers with equal inputs must reuse the one render the warm-up ran");
assert.equal(new Set(sharedKept.map((served) => served.tree.root)).size, 1, "every viewer must share one tree body");
// Every lookup misses: each viewer gets its own install object with the same documents, so each runs the widget
// and writes the cache, and nothing else differs from the unshared row.
const MISSES = 200;
const missStart = process.cpuUsage();
for (let i = 0; i < MISSES; i++)
  value(
    await renderPlacement({
      ...sharedWiring,
      scope: `miss${i}`,
      installs: { [install.catalog.catalogId]: { ...install } },
    }),
  );
const missUsed = process.cpuUsage(missStart);
const missViewerMs = (missUsed.user + missUsed.system) / 1000 / MISSES;
assert.equal(runnerCalls, MISSES, "a viewer under another install object must not share a render");
metric("scale.viewers.sharedPerViewerCpuMs", sharedViewerMs);
metric("scale.viewers.missPerViewerCpuMs", missViewerMs);
console.log(
  `viewers shared: ${VIEWERS} scopes with renderCache(), 0 runner calls, ${sharedViewerMs.toFixed(3)} ms CPU per viewer; ${MISSES} misses ${missViewerMs.toFixed(3)} ms CPU per viewer`,
);

// 5. A store with simulated latency: every call waits DELAY_MS. Rounds are the waits a request makes in sequence.
const DELAY_MS = 5;
const slow = slowStore(store, DELAY_MS);
const slowWiring = { ...wiring, store: slow };
const pageIds = Array.from({ length: 12 }, (_, i) => `page${i}`);
for (const id of pageIds) await store.putPlacement(placementOf(id));
async function latency(run: () => Promise<unknown>, counters: readonly ReturnType<typeof slowStore>[] = [slow]) {
  await run(); // warm, so the row reads the steady state
  for (const counter of counters) counter.reset();
  const start = performance.now();
  await run();
  const wallMs = performance.now() - start;
  const sum = (pick: (counter: (typeof counters)[number]) => number) =>
    counters.reduce((n, counter) => n + pick(counter), 0);
  return { wallMs, calls: sum((c) => c.calls()), rounds: sum((c) => c.rounds()) };
}
const one = await latency(async () => assert(value(await renderPlacement({ ...slowWiring, previous: homeFirst }))));
const page = await latency(async () => {
  const results = await renderPlacements(
    slowWiring,
    pageIds.map((placementId) => ({ placementId, catalogId: install.catalog.catalogId, context: scenario.context })),
  );
  assert(results.every((result) => result.ok));
});
const setState = await latency(async () =>
  assert(value(await renderPlacement({ ...slowWiring, state: homeState, previous: homeFirst }))),
);
// A session keeps no Served in the process: a render reads the record and revives it (one `getPackage`), renders, and
// writes the record back. The viewer alternates between two data sets, so every render changes and pays the write.
const slowServed = slowStore(memoryServedStore(), DELAY_MS);
const session = createSession(slowWiring, slowServed);
const sessionKey = JSON.stringify(["bench", "home", ""]);
const request = { placementId: "home", catalogId: install.catalog.catalogId, context: scenario.context };
let turn = 0;
const changed = (drawing: typeof session) => async () => {
  const drawn = await drawing.render({ ...request, viewer: turn++ % 2 ? "other" : "viewer", key: sessionKey });
  assert(drawn.ok && !drawn.value.rendered.skipped, "every session render must change");
};
await changed(session)();
const sessionRow = await latency(changed(session), [slow, slowServed]);
const sessionStoreCalls = { store: slow.calls(), served: slowServed.calls() };
// Its CPU split, without the delay: the whole render against the revive inside it (plan 045's Further Action "A
// host-owned revive cache": add it only if revive dominates). The skipped render, which writes nothing, is beside it.
const quickSession = createSession(wiring, memoryServedStore());
await changed(quickSession)();
const sessionCpuMs = await cpuAsync(changed(quickSession));
const skippedKey = JSON.stringify(["bench", "home", "skipped"]);
const skippedRequest = { ...request, viewer: "viewer", key: skippedKey };
assert((await quickSession.render(skippedRequest)).ok);
const skippedCpuMs = await cpuAsync(async () => {
  const drawn = await quickSession.render(skippedRequest);
  assert(drawn.ok && drawn.value.rendered.skipped);
});
const record = JSON.parse(JSON.stringify(toServedRecord(homeFirst)));
const reviveCpuMs = await cpuAsync(async () => assert((await reviveServed(record, wiring)).ok));
for (const [name, row] of [
  ["one", one],
  ["page", page],
  ["setState", setState],
  ["session", sessionRow],
] as const) {
  metric(`scale.latency.${name}.rounds`, row.rounds);
  metric(`scale.latency.${name}.calls`, row.calls);
  metric(`scale.latency.${name}.wallMs`, row.wallMs);
  console.log(
    `latency.${name}: ${DELAY_MS} ms per store call; ${row.rounds} rounds, ${row.calls} calls, ${row.wallMs.toFixed(1)} ms wall`,
  );
}
metric("scale.session.cpuMs", sessionCpuMs);
metric("scale.session.skippedCpuMs", skippedCpuMs);
metric("scale.session.reviveCpuMs", reviveCpuMs);
const share = (part: number, whole: number) => `${((part / whole) * 100).toFixed(0)}%`;
console.log(
  `latency.session: store calls ${sessionStoreCalls.store}, served-store calls ${sessionStoreCalls.served}; reviveServed ${reviveCpuMs.toFixed(3)} ms CPU is ${share(reviveCpuMs, sessionCpuMs)} of a changed session render (${sessionCpuMs.toFixed(3)} ms) and ${share(reviveCpuMs, skippedCpuMs)} of a skipped one (${skippedCpuMs.toFixed(3)} ms)`,
);
console.log(`Load average at end: ${loadavg().join(", ")}`);
// Keep the 1,000 records alive until here, so the heap figure counted them.
assert.equal(kept.length, VIEWERS);

// The gates. Every figure is recorded above, before the first gate, so one miss does not hide the rest.
const gates: readonly (readonly [string, number, number, "cpu" | "count" | "wall"])[] = [
  ["cap validateTree ms", capValidateMs, BUDGET.capValidateMs, "cpu"],
  ["cap render ms", capRenderMs, BUDGET.capRenderMs, "cpu"],
  ["cap renderKey ms", capRenderKeyMs, BUDGET.capRenderKeyMs, "cpu"],
  ["burst applyPatch ms per patch", burstApplyMs, BUDGET.burstApplyMs, "cpu"],
  ["burst validatePatched ms per patch", burstValidateMs, BUDGET.burstValidateMs, "cpu"],
  ["burst patch bytes", patchBytes, BUDGET.burstPatchBytes, "count"],
  ["resort diffTrees ms", resortDiffMs, BUDGET.resortDiffMs, "cpu"],
  ["resort ops", resortOps, BUDGET.resortOps, "count"],
  ["resort bytes", resortBytes, BUDGET.resortBytes, "count"],
  ["resort applyPatch ms", resortApplyMs, BUDGET.resortApplyMs, "cpu"],
  ["viewer ms per viewer", viewerMs, BUDGET.viewerMs, "cpu"],
  ["shared viewer ms per viewer", sharedViewerMs, BUDGET.sharedViewerMs, "cpu"],
  ["viewer heap bytes per Served", viewerHeapBytes, BUDGET.viewerHeapBytes, "count"],
  ["one placement rounds", one.rounds, BUDGET.oneRounds, "count"],
  ["page of twelve rounds", page.rounds, BUDGET.pageRounds, "count"],
  ["setState rounds", setState.rounds, BUDGET.setStateRounds, "count"],
  ["session rounds", sessionRow.rounds, BUDGET.sessionRounds, "count"],
  ["one placement wall ms", one.wallMs, BUDGET.oneWallMs, "wall"],
  ["page of twelve wall ms", page.wallMs, BUDGET.pageWallMs, "wall"],
  ["setState wall ms", setState.wallMs, BUDGET.setStateWallMs, "wall"],
  ["session wall ms", sessionRow.wallMs, BUDGET.sessionWallMs, "wall"],
];
for (const [name, measured, limit, kind] of gates)
  budget(measured <= limit, `scale ${name} ${measured.toFixed(3)} exceeds the ${limit} budget`, kind);

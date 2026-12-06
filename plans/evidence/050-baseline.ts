// Plan 050 Task 1: the baseline rows of plans/evidence/050-baseline.md.
//
//   bun --conditions liveframe:source plans/evidence/050-baseline.ts            # every row, profiles included
//   bun --conditions liveframe:source plans/evidence/050-baseline.ts timings    # the timed rows only
//   bun --conditions liveframe:source plans/evidence/050-baseline.ts row1       # row 1 and its profile shares
//
// The profiled rows run this file again under `bun --cpu-prof` with a `profile:<name>` argument, then read the
// profile: a function's share is the fraction of non-idle main-thread samples whose stack holds it.

import { strict as assert } from "node:assert";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { CAP_ROWS, queueNodes, queueRows, queueTree, queueValidator, queueWidget } from "../../bench/fixtures/scale.ts";
import { timed } from "../../bench/metrics.ts";
import {
  codePackages,
  renderOptions as quickjsInstall,
  templatePackage,
} from "../../packages/runner-quickjs/src/__tests__/fixtures.ts";
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";
import {
  capabilities as starterCapabilities,
  manifest as starterManifest,
} from "../../packages/starter/src/__tests__/host.ts";
import { catalog as starterCatalog } from "../../packages/starter/src/catalog.ts";
import type { TreePatch } from "../../src/formats/tree-patch.ts";
import { renderPlacement } from "../../src/host/index.ts";
import {
  applyPatch,
  compileValidator,
  type Result,
  type UiNode,
  type UiTree,
  validatePatched,
} from "../../src/index.ts";
import type { WidgetPackage } from "../../src/pack/index.ts";
import { inProcessRunner, type Runner, templateRunner } from "../../src/preview/index.ts";
import { workerRunner } from "../../src/preview/worker/index.ts";
import { render } from "../../src/sdk/index.ts";
import { memoryStore, verifiedPackages } from "../../src/store/index.ts";
import { indexTree } from "../../src/validate/patch.ts";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] as number;
const bytes = (data: unknown): number => new TextEncoder().encode(JSON.stringify(data)).length;
const load = () =>
  loadavg()
    .map((n) => n.toFixed(1))
    .join("/");
/** CPU ms per run: the median of `batches` batches of `size`, after `warmup` runs. */
function cpu(run: (i: number) => unknown, { warmup = 20, batches = 7, size = 20 } = {}): number {
  for (let i = 0; i < warmup; i++) run(i);
  let i = warmup;
  return median(Array.from({ length: batches }, () => timed(() => run(i++), size).cpuMs));
}
async function cpuAsync(run: () => Promise<unknown>, { warmup = 5, batches = 7, size = 10 } = {}) {
  for (let i = 0; i < warmup; i++) await run();
  const cpuMs: number[] = [];
  const wallMs: number[] = [];
  for (let b = 0; b < batches; b++) {
    const start = process.cpuUsage();
    const wall = performance.now();
    for (let i = 0; i < size; i++) await run();
    const used = process.cpuUsage(start);
    cpuMs.push((used.user + used.system) / 1000 / size);
    wallMs.push((performance.now() - wall) / size);
  }
  return { cpuMs: median(cpuMs), wallMs: median(wallMs) };
}

// ---------------------------------------------------------------------------------------------------------------
// Row 1 and 2: renderPlacement on the 679-node agent-home through each runner, with the verified cache.

const homeCode = codePackages[0] as WidgetPackage;
const scenarioOf = (pkg: WidgetPackage) =>
  pkg.scenarios.find((scenario) => scenario.name === "ready") ?? (pkg.scenarios[0] as never);

async function placementWiring(runner: Runner, pkg: WidgetPackage) {
  const scenario = scenarioOf(pkg);
  const store = memoryStore();
  await store.putPackage(pkg);
  await store.putPlacement({
    id: "home",
    slot: "main",
    widget: { id: pkg.manifest.id, version: pkg.manifest.version },
    params: scenario.params,
  });
  await store.putState("home", "", scenario.state ?? pkg.manifest.initialState);
  const resolved = Object.fromEntries(
    Object.entries(scenario.data).map(([alias, data]) => [alias, { ok: true as const, value: data }]),
  );
  const { surfaceId: _s, revision: _r, ...install } = quickjsInstall;
  return {
    store,
    runner,
    installs: { [install.catalog.catalogId]: install },
    resolve: async () => resolved,
    verified: verifiedPackages(),
    runOptions: { timeoutMs: 5000 },
    placementId: "home",
    catalogId: install.catalog.catalogId,
    viewer: "viewer",
    context: scenario.context,
  };
}

type RunnerRow = { readonly key: string; readonly pkg: WidgetPackage; readonly make: () => Runner | Promise<Runner> };
const runnerRows: readonly RunnerRow[] = [
  { key: "inProcess", pkg: homeCode, make: () => inProcessRunner() },
  { key: "template", pkg: templatePackage, make: () => templateRunner() },
  { key: "worker", pkg: homeCode, make: () => workerRunner() },
  { key: "quickjsNone", pkg: homeCode, make: () => quickjsRunner() },
  { key: "quickjsPackage", pkg: homeCode, make: () => quickjsRunner({ reuse: "package" }) },
];

/** One fresh render per call: no `previous`, so R6 never skips. */
async function placementLoop(row: RunnerRow, ms: number) {
  const runner = await row.make();
  const wiring = await placementWiring(runner, row.pkg);
  const first = value(await renderPlacement(wiring)).served;
  const deadline = performance.now() + ms;
  while (performance.now() < deadline) value(await renderPlacement(wiring));
  (runner as { close?(): void }).close?.();
  return first;
}

async function placementRows() {
  const out: Record<string, unknown> = {};
  for (const row of runnerRows) {
    const runner = await row.make();
    const wiring = await placementWiring(runner, row.pkg);
    const first = value(await renderPlacement(wiring)).served;
    const slow = row.key.startsWith("quickjsNone");
    const figure = await cpuAsync(async () => value(await renderPlacement(wiring)), slow ? { size: 4 } : {});
    const runnerFigure = await cpuAsync(
      async () =>
        value(
          await runner.render(
            row.pkg,
            {
              params: scenarioOf(row.pkg).params,
              state: scenarioOf(row.pkg).state ?? row.pkg.manifest.initialState,
              context: scenarioOf(row.pkg).context,
              data: scenarioOf(row.pkg).data,
              actions: {},
            },
            { ...quickjsInstall, timeoutMs: 5000 },
          ),
        ),
      slow ? { size: 4 } : {},
    );
    const walk = cpu(() => value(first.validator.validateTree(first.tree)), { warmup: 50, size: 50 });
    (runner as { close?(): void }).close?.();
    out[row.key] = {
      nodes: countNodes(first.tree.root),
      renderPlacement: figure,
      runnerRender: runnerFigure,
      oneHostWalkCpuMs: walk,
      load: load(),
    };
  }
  return out;
}
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + countNodes(child), 0);

// ---------------------------------------------------------------------------------------------------------------
// Row 3: QuickJS medians and the bytes the host sends the child per render.

async function quickjsRows() {
  const scenario = scenarioOf(homeCode);
  const inputs = {
    params: scenario.params,
    state: scenario.state ?? homeCode.manifest.initialState,
    context: scenario.context,
    data: scenario.data,
    actions: {},
  };
  const options = { ...quickjsInstall, timeoutMs: 5000 };
  const out: Record<string, unknown> = {};
  for (const [key, make] of [
    ["none", () => quickjsRunner()],
    ["package", () => quickjsRunner({ reuse: "package" })],
  ] as const) {
    const runner = await make();
    for (let i = 0; i < 3; i++) value(await runner.render(homeCode, inputs, options));
    const times: number[] = [];
    for (let i = 0; i < (key === "none" ? 30 : 100); i++) {
      const start = performance.now();
      value(await runner.render(homeCode, inputs, options));
      times.push(performance.now() - start);
    }
    runner.close();
    out[key] = { medianWallMs: median(times), load: load() };
  }
  // The message `renderCode` builds (packages/runner-quickjs/src/index.ts): code, libraries, config and request.
  const config = JSON.stringify({ catalog: options.catalog, capabilities: options.capabilities });
  const request = JSON.stringify({
    inputs,
    options: { manifest: homeCode.manifest, surfaceId: options.surfaceId, revision: options.revision },
  });
  out.bytesPerRender = {
    config: config.length,
    request: request.length,
    code: (homeCode.code ?? "").length,
    total: config.length + request.length + (homeCode.code ?? "").length,
  };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Row 4: applyPatch with 200 operations on 5,000 rows (LF-38's audit run: 6 ms).

function patchRows() {
  const ROWS = 5000;
  const tree: UiTree = {
    format: "liveframe/1",
    catalogId: "bench@1",
    surfaceId: "bench",
    revision: 1,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: Array.from({ length: ROWS }, (_, i) => ({
        id: `root/r${i}`,
        kind: "text",
        props: { text: `row ${i}` },
      })),
    },
  };
  const ops = Array.from({ length: 200 }, (_, i) => {
    const row = (i * 7919) % ROWS;
    return { op: "set" as const, id: `root/r${row}`, kind: "text", props: { text: `row ${row} changed` } };
  });
  const patch: TreePatch = {
    format: "liveframe/tree-patch/1",
    catalogId: "bench@1",
    surfaceId: "bench",
    base: 1,
    revision: 2,
    ops,
  };
  value(applyPatch(tree, patch));
  return { applyPatch200on5000CpuMs: cpu(() => applyPatch(tree, patch)), load: load() };
}

// ---------------------------------------------------------------------------------------------------------------
// Row 5: a one-point update of the starter `chart` at its caps (4 series of 100 values), as a whole `set`.

function chartRows() {
  const validator = compileValidator({
    catalog: starterCatalog,
    capabilities: starterCapabilities,
    manifest: { ...starterManifest, catalogId: starterCatalog.catalogId },
  });
  const props = (bump: number) => ({
    label: "Throughput",
    type: "line",
    labels: Array.from({ length: 100 }, (_, i) => `t${i}`),
    series: Array.from({ length: 4 }, (_, s) => ({
      name: `series ${s}`,
      values: Array.from({ length: 100 }, (_, i) => (s === 0 && i === 99 ? bump : i * 1.5 + s)),
    })),
  });
  const base = value(
    validator.validateTree({
      format: "liveframe/1",
      catalogId: starterCatalog.catalogId,
      surfaceId: "chart",
      revision: 1,
      root: {
        id: "root",
        kind: "stack",
        props: {},
        children: [{ id: "root/chart", kind: "chart", props: props(0) }],
      },
    }),
  );
  const patch: TreePatch = {
    format: "liveframe/tree-patch/1",
    catalogId: base.catalogId,
    surfaceId: base.surfaceId,
    base: 1,
    revision: 2,
    ops: [{ op: "set", id: "root/chart", kind: "chart", props: props(42) }],
  };
  assert(validatePatched(base, patch, validator).ok);
  const fine = { op: "splice", id: "root/chart", path: "/series/0/values", index: 99, remove: 1, items: [42] };
  return {
    setPatchBytes: bytes(patch),
    proposedSplicePatchBytes: bytes({ ...patch, ops: [fine] }),
    applyPatchCpuMs: cpu(() => applyPatch(base, patch), { warmup: 200, size: 200 }),
    validatePatchedCpuMs: cpu(() => validatePatched(base, patch, validator), { warmup: 200, size: 200 }),
    load: load(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Row 6: a one-row validatePatched at the cap queue (4,994 nodes), and what its index and id-set copies cost.

const capValidator = queueValidator();
const capTree = () => value(capValidator.validateTree(queueTree(CAP_ROWS)));
const onePatch = (base: UiTree, i: number): TreePatch => {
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
function patchedLoop(ms: number) {
  let current = capTree();
  const deadline = performance.now() + ms;
  for (let i = 0; performance.now() < deadline; i++)
    current = value(validatePatched(current, onePatch(current, i), capValidator));
}
function patchedRows() {
  let current = capTree();
  const oneRow = cpu(
    () => {
      current = value(validatePatched(current, onePatch(current, 0), capValidator));
    },
    { warmup: 200, size: 200 },
  );
  // The copies alone, at the same size: the index map and the two id sets.
  const index = indexTree(current);
  const ids = new Set(index.keys());
  const mapCopy = cpu(() => new Map(index), { warmup: 200, size: 200 });
  const setCopies = cpu(() => [new Set(ids), new Set(ids)], { warmup: 200, size: 200 });
  return {
    nodes: queueNodes(CAP_ROWS),
    oneRowValidatePatchedCpuMs: oneRow,
    indexMapCopyCpuMs: mapCopy,
    twoIdSetCopiesCpuMs: setCopies,
    copyShare: (mapCopy + setCopies) / oneRow,
    load: load(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Row 7: render() on the cap queue.

const capInputs = { params: {}, state: { selected: "task:0" }, data: { rows: queueRows(CAP_ROWS) }, context: {} };
const capOptions = { validator: capValidator, surfaceId: "proof", revision: 0 };
function renderLoop(ms: number) {
  const deadline = performance.now() + ms;
  while (performance.now() < deadline) value(render(queueWidget, capInputs, capOptions));
}

// ---------------------------------------------------------------------------------------------------------------
// Profiles.

type ProfileNode = {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
};
type Profile = { nodes: ProfileNode[]; samples: number[] };

async function profile(name: string): Promise<Profile> {
  const dir = await mkdtemp(join(tmpdir(), "lf-050-prof-"));
  try {
    const child = Bun.spawn(
      [
        "bun",
        "--conditions",
        "liveframe:source",
        "--cpu-prof",
        `--cpu-prof-dir=${dir}`,
        import.meta.path,
        `profile:${name}`,
      ],
      { stdout: "inherit", stderr: "inherit" },
    );
    assert.equal(await child.exited, 0, `profile:${name} failed`);
    const [file] = await readdir(dir);
    return JSON.parse(await readFile(join(dir, file as string), "utf8"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const IDLE = new Set(["(idle)", "(program)", "(root)"]);
const LOOPS = new Set(["placementLoop@050-baseline.ts", "patchedLoop@050-baseline.ts", "renderLoop@050-baseline.ts"]);
/**
 * Each non-idle sample's stack, leaf first, as function names with their file's base name. Setup is dropped: a
 * sample taken while a module evaluates (the fixtures pack every draft on import) counts only inside a measured
 * loop. An async loop's work after its first `await` runs from a microtask, with no module frame, and counts.
 */
function stacks({ nodes, samples }: Profile): string[][] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parent = new Map<number, number>();
  for (const node of nodes) for (const child of node.children ?? []) parent.set(child, node.id);
  const label = (node: ProfileNode) =>
    `${node.callFrame.functionName || "(anonymous)"}@${node.callFrame.url.split("/").pop()}`;
  const out: string[][] = [];
  for (const id of samples) {
    const leaf = byId.get(id);
    if (!leaf || IDLE.has(leaf.callFrame.functionName)) continue;
    const stack: string[] = [];
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const node = byId.get(at) as ProfileNode;
      if (node.callFrame.functionName !== "(root)") stack.push(label(node));
    }
    if (stack.some((frame) => frame.startsWith("(module)@")) && !stack.some((frame) => LOOPS.has(frame))) continue;
    out.push(stack);
  }
  return out;
}
/** The share of samples whose stack holds a frame matching `test`. */
const share = (all: string[][], test: (frame: string) => boolean) =>
  all.filter((stack) => stack.some(test)).length / all.length;
const named = (name: string) => (frame: string) => frame.startsWith(`${name}@`);
/** Samples whose leaf matches `test`, by the nearest caller frame that does not, as shares of all samples. */
function byCaller(all: string[][], test: (frame: string) => boolean): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const stack of all) {
    if (!test(stack[0] as string)) continue;
    const caller = stack.find((frame) => !test(frame)) ?? "(none)";
    counts[caller] = (counts[caller] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([caller, n]) => [caller, Number((n / all.length).toFixed(4))]),
  );
}
/** The validator's walk: `walk` and `enterTree` in src/validate/tree.ts, wherever it is called from. */
const validating = (frame: string) => /^(walk|enterTree|validateTree|seededWalk)@tree\.ts$/.test(frame);

/** Row 1's profile shares: the validator walk, and compiling a validator (`compileValidator` in compile.ts). */
async function placementProfiles() {
  const out: Record<string, unknown> = {};
  for (const row of runnerRows) {
    const all = stacks(await profile(`placement:${row.key}`));
    out[`placement.${row.key}`] = {
      samples: all.length,
      validationShareOfMainThread: Number(share(all, validating).toFixed(4)),
      compileShareOfMainThread: Number(share(all, (frame) => frame === "compileValidator@compile.ts").toFixed(4)),
      load: load(),
    };
  }
  return out;
}

async function profiledRows() {
  const out: Record<string, unknown> = await placementProfiles();
  {
    const all = stacks(await profile("patched"));
    out.patched = {
      samples: all.length,
      applyIndexed: Number(share(all, named("applyIndexed")).toFixed(4)),
      indexTree: Number(share(all, named("indexTree")).toFixed(4)),
      seedFrom: Number(share(all, named("seedFrom")).toFixed(4)),
      leafByCaller: byCaller(all, (frame) => /^(Map|Set)@/.test(frame)),
      load: load(),
    };
  }
  {
    const all = stacks(await profile("render"));
    out.render = {
      samples: all.length,
      encodeSegment: Number(share(all, named("encodeSegment")).toFixed(4)),
      freeze: Number(share(all, (frame) => frame.startsWith("freeze@")).toFixed(4)),
      freezeByCaller: byCaller(all, (frame) => frame.startsWith("freeze@")),
      load: load(),
    };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------

const mode = process.argv[2] ?? "all";
if (mode.startsWith("profile:")) {
  const name = mode.slice("profile:".length);
  if (name.startsWith("placement:")) {
    const row = runnerRows.find((candidate) => candidate.key === name.slice("placement:".length));
    assert(row, `unknown runner ${name}`);
    await placementLoop(row, 4000);
  } else if (name === "patched") patchedLoop(4000);
  else if (name === "render") renderLoop(4000);
  else throw new Error(`unknown profile ${name}`);
  process.exit(0);
}
console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(`Load average at start (1/5/15 min): ${load()}`);
if (mode === "row1") {
  // Row 1 alone, with its profile shares, for a task that reports it before and after.
  console.log(JSON.stringify({ placement: await placementRows(), profiles: await placementProfiles() }, null, 2));
  process.exit(0);
}
if (mode === "row7") {
  // Row 7 alone, with its profile shares, for Task 9a's before and after.
  const all = stacks(await profile("render"));
  const renderCap = {
    cpuMs: cpu(() => render(queueWidget, capInputs, capOptions), { warmup: 10, size: 5 }),
    load: load(),
  };
  const shares = {
    samples: all.length,
    encodeSegment: Number(share(all, named("encodeSegment")).toFixed(4)),
    freeze: Number(share(all, (frame) => frame.startsWith("freeze@")).toFixed(4)),
    freezeByCaller: byCaller(all, (frame) => frame.startsWith("freeze@")),
    load: load(),
  };
  console.log(JSON.stringify({ renderCap, profile: shares }, null, 2));
  process.exit(0);
}
const results: Record<string, unknown> = {
  placement: await placementRows(),
  quickjs: await quickjsRows(),
  patch: patchRows(),
  chart: chartRows(),
  patched: patchedRows(),
  renderCap: { cpuMs: cpu(() => render(queueWidget, capInputs, capOptions), { warmup: 10, size: 5 }), load: load() },
};
if (mode === "all") results.profiles = await profiledRows();
console.log(JSON.stringify(results, null, 2));
process.exit(0);

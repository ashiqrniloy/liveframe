import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { pageTree, rowsAt } from "../packages/starter/src/__tests__/windowed.tsx";
import { proofSheets } from "../proof/css/sheets.ts";
import { toElements } from "../scripts/fixtures/elements.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import catalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import {
  surfaceProps,
  renderer as surfaceRenderer,
  validator as surfaceValidator,
} from "../src/__tests__/fixtures/react-surface.tsx";
import { countNodes } from "../src/__tests__/fixtures/render-workloads.ts";
import capabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "../src/__tests__/fixtures/widgets/index.ts";
import { applyPatch, compileValidator, diffTrees, type UiNode, type UiTree } from "../src/index.ts";
import { renderElements } from "../src/sdk/elements.ts";
import { render } from "../src/sdk/render.ts";
import { budget, jsonMode, metric } from "./metrics.ts";
import { startRenderTrace, stopRenderTrace, TRACE_MARKS } from "./trace.ts";

const patches = Bun.argv.includes("--patches");
const production = Bun.argv.includes("--production");
const inlineFallback = Bun.argv.includes("--inline-fallback");
const outFlag = Bun.argv.indexOf("--out");
const explicitOut = outFlag >= 0 ? Bun.argv[outFlag + 1] : undefined;
const runsFlag = Bun.argv.indexOf("--runs");
const smokeRuns = runsFlag >= 0 ? Number(Bun.argv[runsFlag + 1]) : undefined;
if (runsFlag >= 0 && (!Number.isInteger(smokeRuns) || (smokeRuns ?? 0) < 1)) {
  throw new Error("--runs needs a positive integer");
}

const initialLoad = loadavg();
const REVISIONS = smokeRuns ?? 100;
const WARMUP_REVISIONS = smokeRuns ? 1 : 20;
const INTERVAL_MS = smokeRuns ? 5 : 100;
const MOUNT_RUNS = smokeRuns ?? 10;
const MOUNT_WARMUP = smokeRuns ? 1 : 2;
const FOCUS_RUNS = smokeRuns ?? 20;
const FOCUS_WARMUP = smokeRuns ? 1 : 5;
const HOST_TABBABLE_COUNTS = [0, 1000, 5000] as const;
const MAX_GZIP_BYTES = 1024;
const MAX_VALIDATION_AND_COMMIT_MS = 8;
const WINDOW_RUNS = smokeRuns ?? 40;
const WINDOW_WARMUP = smokeRuns ? 1 : 10;
const FRAME_MS = 16.7;

const fixture = proofWidgets.find((entry) => entry.name === "agent-home");
assert(fixture, "agent-home fixture missing");
const scenario = fixture.scenarios.find((entry) => entry.name === "ready");
assert(scenario, "agent-home/ready scenario missing");
const validator = compileValidator({ catalog, capabilities, manifest: fixture.manifest });
const tasks = scenario.data.groups.find((group) => group.id === "tasks");
assert(tasks, "agent-home tasks group missing");
const sourceRows = tasks.pages[0]?.rows;
assert(sourceRows && sourceRows.length === 50, "agent-home must have 50 rows");

function revisionTree(index: number): UiTree {
  const data = structuredClone(scenario.data);
  const rows = data.groups.find((group) => group.id === "tasks")?.pages[0]?.rows;
  assert(rows, "revision rows missing");
  const row = rows[index % rows.length];
  assert(row, "revision row missing");
  row.rowStatus = index % 2 === 0 ? "overdue" : "done";
  const result = render(fixture.widget, { ...scenario, data }, { validator, surfaceId: "stream", revision: index });
  assert(result.ok, `revision ${index}: ${JSON.stringify(result.errors)}`);
  return result.value;
}

function changedValueBytes(previous: unknown, next: unknown): number {
  if (Object.is(previous, next)) return 0;
  if (next === null || typeof next !== "object") return Buffer.byteLength(JSON.stringify(next));
  let bytes = 0;
  if (Array.isArray(previous) && Array.isArray(next)) {
    for (let i = 0; i < Math.max(previous.length, next.length); i++) {
      bytes += changedValueBytes(previous[i], next[i]);
    }
    return bytes;
  }
  const before = (previous ?? {}) as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    bytes += changedValueBytes(before[key], after[key]);
  }
  return bytes;
}

const revisions = [];
const initialTree = patches ? revisionTree(0) : undefined;
let previous: UiTree | undefined = initialTree;
for (let index = 0; index < REVISIONS; index++) {
  const revision = patches ? index + 1 : index;
  const tree = revisionTree(revision);
  assert.equal(countNodes(tree.root), 679, `revision ${index}: node count`);
  const elements = toElements(tree.root);
  const result = renderElements(elements, { validator, surfaceId: "stream", revision });
  assert(result.ok, `revision ${index}: ${JSON.stringify(result.errors)}`);
  let payload: unknown = result.value;
  let diffMs = 0;
  if (patches) {
    assert(previous);
    const started = performance.now();
    const patch = diffTrees(previous, result.value);
    diffMs = performance.now() - started;
    assert(patch.ok, `diff ${revision}: ${JSON.stringify(patch)}`);
    const applied = applyPatch(previous, patch.value);
    assert(applied.ok, `apply ${revision}: ${JSON.stringify(applied)}`);
    assert.deepEqual(applied.value, result.value, `round trip ${revision}`);
    payload = patch.value;
  }
  const json = JSON.stringify(payload);
  revisions.push({
    json,
    diffMs,
    bytes: Buffer.byteLength(json),
    gzipBytes: Bun.gzipSync(json).byteLength,
    changedBytes: previous ? changedValueBytes(previous, tree) : 0,
  });
  previous = tree;
}

// The mount adds one open dialog, the one kind the fixture declares with `{ portal: true }`, so hydration's
// redraw of declared nodes is counted (plan 046 Task 8): 681 nodes, one of them declared.
const agentHomeTree = revisionTree(0);
const mountTree: UiTree = {
  ...agentHomeTree,
  root: {
    ...agentHomeTree.root,
    children: [
      ...(agentHomeTree.root.children ?? []),
      {
        id: "root/mount-dialog",
        kind: "dialog",
        props: { label: "Mount overlay", open: true },
        children: [{ id: "root/mount-dialog/text", kind: "text", props: { text: "Overlay content" } }],
      },
    ],
  },
};
function countKind(node: UiNode, kind: string): number {
  return (node.kind === kind ? 1 : 0) + (node.children ?? []).reduce((sum, child) => sum + countKind(child, kind), 0);
}
const mountTreeJson = JSON.stringify(mountTree);
const { Surface: SsrSurface } = surfaceRenderer();
const ssrHtml = renderToString(
  createElement(SsrSurface, { ...surfaceProps, validator: surfaceValidator, tree: mountTree }),
);
const focusTreesJson = Array.from({ length: FOCUS_WARMUP + FOCUS_RUNS + 1 }, (_, index) =>
  JSON.stringify(revisionTree(index)),
);

// Plan 038 Task 4: a 50,000-row list drawn 200 rows at a time; each range change shifts the window by 20 rows.
const windowTrees = [0, 20, 0, 20].map((shift, index) => pageTree(rowsAt(24_000 + shift, 24_200 + shift), index + 1));
const windowPatches = windowTrees.slice(1).map((tree, index) => {
  const base = windowTrees[index];
  assert(base, "window base missing");
  const patch = diffTrees(base, tree);
  assert(patch.ok, `window diff ${index}: ${JSON.stringify(patch)}`);
  return patch.value;
});
const windowTreeBytes = Buffer.byteLength(JSON.stringify(windowTrees[0]));
const windowPatchOps = Math.max(...windowPatches.map((patch) => patch.ops.length));
const windowPatchBytes = Math.max(...windowPatches.map((patch) => Buffer.byteLength(JSON.stringify(patch))));
budget(windowPatchOps <= 42, `a 20-row range change produced ${windowPatchOps} ops (budget 42)`, "count");
budget(
  windowPatchBytes <= windowTreeBytes * 0.25,
  `a 20-row range change produced ${windowPatchBytes} patch bytes for a ${windowTreeBytes}-byte tree (budget 25%)`,
  "count",
);

const server = await browserHost(new URL("./streaming-client.tsx", import.meta.url).pathname, proofSheets, production);
const browser = await chromium.launch({ headless: true });
type Sample = Record<
  "parseMs" | "validationMs" | "profilerMs" | "commitMs" | "wallMs" | "applyMs" | "endToEndMs" | "reuseMs",
  number
>;
type MountSample = {
  readonly renders: number;
  readonly pass1Renders: number;
  readonly pass2Renders: number;
  readonly declaredRedraws: number;
  readonly wallMs: number;
  readonly pass1Ms: number;
  readonly pass2Ms: number;
  readonly validationMs: number;
};
type MountOutcome = {
  readonly createRoot: readonly MountSample[];
  readonly hydrateRoot: readonly MountSample[];
};
type FocusSample = {
  readonly wallMs: number;
  readonly validationMs: number;
  readonly commitMs: number;
};

try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(inlineFallback ? `${server.url.href}?inline-fallback` : server.url.href);
  await page.waitForFunction(() => !!window.streamTest);
  const initialJson = initialTree ? JSON.stringify(initialTree) : null;
  const mount = () => page.evaluate((initial: string | null) => window.streamTest.mount(initial), initialJson);
  const step = (json: string) =>
    page.evaluate((input: [string, boolean]) => window.streamTest.step(input[0], input[1]), [json, patches] as [
      string,
      boolean,
    ]) as Promise<Sample>;
  // One CDP call per revision keeps the renderer's frames observable in the trace;
  // a single long evaluate produced no Layout/Paint events.
  const drive = async (count = REVISIONS) => {
    const samples: Sample[] = [];
    const started = performance.now();
    let next = started;
    for (let index = 0; index < count; index++) {
      const entry = revisions[index];
      assert(entry, `revision ${index} missing`);
      next += INTERVAL_MS;
      samples.push(await step(entry.json));
      const remaining = next - performance.now();
      if (remaining > 0) await Bun.sleep(remaining);
    }
    return { samples, elapsedMs: performance.now() - started };
  };
  const cdp = await page.context().newCDPSession(page);
  await startRenderTrace(cdp);
  // One untimed pass warms the bundle, the JIT and React before the recorded samples.
  await mount();
  await drive(WARMUP_REVISIONS);
  // Reset to the same base, let the mount settle, then record only the marked window.
  await mount();
  await Bun.sleep(INTERVAL_MS);
  await page.evaluate(() => performance.mark("lf-recorded-start"));
  const outcome = await drive();
  // The last update's layout and paint happen on the next frame.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))),
  );
  await page.evaluate(() => performance.mark("lf-recorded-end"));
  // Tracing keeps events until its buffer fills, so a heavier renderer can lose the end mark. Under
  // `--json` that costs only the layout figure, not every other metric.
  const trace = await stopRenderTrace(cdp, TRACE_MARKS).catch((error: unknown) => {
    if (!jsonMode) throw error;
    console.error(`${error}; layout and paint not measured`);
    return { layoutPaintMs: Number.NaN, events: 0 };
  });
  const finalTree = patches ? await page.evaluate(() => window.streamTest.tree()) : undefined;

  const mountOutcome = (await page.evaluate(
    (input: { treeJson: string; ssrHtml: string; runs: number; warmup: number }) =>
      window.streamTest.measureMount(input.treeJson, input.ssrHtml, input.runs, input.warmup),
    { treeJson: mountTreeJson, ssrHtml, runs: MOUNT_RUNS, warmup: MOUNT_WARMUP },
  )) as MountOutcome;

  const focusResults: {
    hostCount: number;
    on: readonly FocusSample[];
    off: readonly FocusSample[];
  }[] = [];
  for (const hostCount of HOST_TABBABLE_COUNTS) {
    const on = (await page.evaluate(
      (input: {
        treesJson: readonly string[];
        hostCount: number;
        focusContinuity: boolean;
        runs: number;
        warmup: number;
      }) =>
        window.streamTest.measureFocus(
          input.treesJson,
          input.hostCount,
          input.focusContinuity,
          input.runs,
          input.warmup,
        ),
      { treesJson: focusTreesJson, hostCount, focusContinuity: true, runs: FOCUS_RUNS, warmup: FOCUS_WARMUP },
    )) as readonly FocusSample[];
    const off = (await page.evaluate(
      (input: {
        treesJson: readonly string[];
        hostCount: number;
        focusContinuity: boolean;
        runs: number;
        warmup: number;
      }) =>
        window.streamTest.measureFocus(
          input.treesJson,
          input.hostCount,
          input.focusContinuity,
          input.runs,
          input.warmup,
        ),
      { treesJson: focusTreesJson, hostCount, focusContinuity: false, runs: FOCUS_RUNS, warmup: FOCUS_WARMUP },
    )) as readonly FocusSample[];
    focusResults.push({ hostCount, on, off });
  }

  const windowSamples = (await page.evaluate(
    (input: { treesJson: readonly string[]; runs: number; warmup: number }) =>
      window.streamTest.measureWindow(input.treesJson, input.runs, input.warmup),
    { treesJson: windowTrees.map((tree) => JSON.stringify(tree)), runs: WINDOW_RUNS, warmup: WINDOW_WARMUP },
  )) as readonly number[];

  const client = await page.evaluate(() => ({
    reactVersion: window.streamTest.reactVersion,
    production: window.streamTest.production,
  }));
  assert.equal(client.production, production, "bundle build mode");
  assert.equal(errors.length, 0, errors.join("\n"));
  assert.equal(outcome.samples.length, REVISIONS);
  if (patches) assert.deepEqual(finalTree, previous, "browser reconstructed final tree");

  const median = (values: readonly number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  const p95 = (values: readonly number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0;
  };
  const axis = (name: keyof (typeof outcome.samples)[number]) => outcome.samples.map((sample) => sample[name]);
  const gzip = revisions.map((entry) => entry.gzipBytes);
  const changed = (patches ? revisions : revisions.slice(1)).map((entry) => entry.changedBytes);
  const update = outcome.samples.map((sample) => sample.profilerMs);
  const validation = axis("validationMs");
  const commit = axis("commitMs");
  const bytes = revisions.map((entry) => entry.bytes);
  const achieved = ((REVISIONS - 1) / outcome.elapsedMs) * 1000;
  const build = production ? "production" : "development";
  metric("jsonBytes", median(bytes));
  metric("gzipBytes", median(gzip));
  metric("changedBytes", median(changed));
  metric("parseMs", median(axis("parseMs")));
  metric("validationMs", median(validation));
  metric("reuseMs", median(axis("reuseMs")));
  metric("reactWorkMs", median(commit));
  metric("validationAndReactMs", median(update));
  metric("wallMs", median(axis("wallMs")));
  if (Number.isFinite(trace.layoutPaintMs)) metric("layoutPaintMs", trace.layoutPaintMs / REVISIONS);
  if (patches) {
    metric("diffMs", median(revisions.map((entry) => entry.diffMs)));
    metric("applyMs", median(axis("applyMs")));
    metric("endToEndMs", median(axis("endToEndMs")));
  }

  const mountSummary = (["createRoot", "hydrateRoot"] as const).map((mode) => {
    const samples = mountOutcome[mode];
    const renders = median(samples.map((s) => s.renders));
    const pass1Renders = median(samples.map((s) => s.pass1Renders));
    const pass2Renders = median(samples.map((s) => s.pass2Renders));
    const declaredRedraws = median(samples.map((s) => s.declaredRedraws));
    const wall = median(samples.map((s) => s.wallMs));
    const pass1 = median(samples.map((s) => s.pass1Ms));
    const pass2 = median(samples.map((s) => s.pass2Ms));
    const share = pass1 > 0 ? pass2 / pass1 : 0;
    metric(`mount.${mode}.renders`, renders);
    metric(`mount.${mode}.pass1Renders`, pass1Renders);
    metric(`mount.${mode}.pass2Renders`, pass2Renders);
    metric(`mount.${mode}.declaredRedraws`, declaredRedraws);
    metric(`mount.${mode}.wallMs`, wall);
    metric(`mount.${mode}.pass1Ms`, pass1);
    metric(`mount.${mode}.pass2Ms`, pass2);
    metric(`mount.${mode}.secondPassShare`, share);
    return { mode, samples, renders, pass1Renders, pass2Renders, declaredRedraws, wall, pass1, pass2, share };
  });

  // Plan 035 Task 3: a client mount draws each implementation once, with the portal already set.
  // Plan 046 Task 8: hydration draws each node once, and again only the nodes declared with `{ portal: true }`
  // (the fixture declares `dialog`). Gated in every run, smoke runs and the production build included.
  {
    const [created, hydrated] = mountSummary as [(typeof mountSummary)[0], (typeof mountSummary)[0]];
    const nodes = countNodes(mountTree.root);
    const declared = countKind(mountTree.root, "dialog");
    budget(
      created.renders === nodes && created.pass2Renders === 0,
      `createRoot mount rendered ${created.renders} implementations (${created.pass2Renders} redrawn) for ${nodes} nodes`,
      "count",
    );
    budget(
      hydrated.renders === nodes + declared && hydrated.pass2Renders === hydrated.declaredRedraws,
      `hydrateRoot rendered ${hydrated.renders} implementations (${hydrated.pass2Renders} redrawn, ${hydrated.declaredRedraws} of them declared nodes given the portal) for ${nodes} nodes and ${declared} portal-declaring nodes`,
      "count",
    );
  }

  const focusSummary = focusResults.map(({ hostCount, on, off }) => {
    const onCommit = median(on.map((s) => s.commitMs));
    const offCommit = median(off.map((s) => s.commitMs));
    const diffMs = onCommit - offCommit;
    metric(`focus.host${hostCount}.on.commitMs`, onCommit);
    metric(`focus.host${hostCount}.off.commitMs`, offCommit);
    metric(`focus.host${hostCount}.diffMs`, diffMs);
    return { hostCount, on, off, onCommit, offCommit, diffMs };
  });
  // Plan 035 Task 2: the focus snapshot is bounded by the surface, so host-page size adds no cost.
  // Gated in production only: development Profiler overhead and smoke runs are too noisy for 0.5 ms.
  if (production && !smokeRuns)
    for (const { hostCount, diffMs } of focusSummary)
      if (hostCount >= 1000)
        budget(
          diffMs < 0.5,
          `focus continuity at ${hostCount} host elements costs ${diffMs.toFixed(3)} ms (budget 0.5 ms)`,
          "wall",
        );

  const windowMedian = median(windowSamples);
  const windowP95 = p95(windowSamples);
  metric("window.patchOps", windowPatchOps);
  metric("window.patchShare", windowPatchBytes / windowTreeBytes);
  metric("window.commitMs", windowMedian);
  metric("window.commitP95Ms", windowP95);
  // Gated in production only, like the focus budget: development React's checks are not what a user's frame pays.
  if (production && !smokeRuns)
    budget(
      windowP95 < FRAME_MS,
      `a 20-row range change commits in ${windowP95.toFixed(3)} ms at p95 (budget one frame, ${FRAME_MS} ms)`,
      "wall",
    );

  const reactMeasure = production
    ? "React work ms (flushSync wall, net of validation)"
    : "React commit ms (Profiler, net of validation)";
  const playwrightVersion = (await import("playwright/package.json")).default.version;

  const lines = [
    patches
      ? "# Streaming patches: LF-17 transport measurement (CL-15)"
      : "# Streaming agent surface: element JSON → arrival validation → React commit",
    "",
    `- Generated: ${new Date().toISOString()}`,
    `- Machine: ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`,
    `- Bun: ${Bun.version}; Playwright: ${playwrightVersion}; Chromium: ${browser.version()}`,
    `- Build: React ${client.reactVersion}, ${build} (\`process.env.NODE_ENV=${build}\`); ${production ? "no Profiler instrumentation" : "Profiler instrumentation included"}.`,
    `- Command: \`bun --conditions liveframe:source bench/streaming.bench.ts${patches ? " --patches" : ""}${production ? " --production" : ""}${inlineFallback ? " --inline-fallback" : ""}${smokeRuns ? ` --runs ${smokeRuns}` : ""}\``,
    `- Subject: agent-home, 679 nodes, 50 rows; ${REVISIONS} revisions at a ${1000 / INTERVAL_MS}/s target; one row's status changes per revision, ${patches ? "patches sent after a separately mounted revision-0 whole tree" : "whole trees sent"}.`,
    `- Warm: one untimed pass of ${WARMUP_REVISIONS} revisions precedes the recorded pass, so the timed first revision does not include mount; each measure below is repeated ${REVISIONS} times. A longer traced warm-up captured no render events, so the warm pass is kept short.`,
    ...(patches
      ? [
          `- Load average at start: ${initialLoad.join(", ")}`,
          `- React: ${client.reactVersion}, ${build}; Playwright: ${playwrightVersion}; Chromium headless.`,
          "- Bootstrap is outside the 100 timed updates and byte summaries; updates are revisions 1–100. The original revision generator is unchanged (each row status overrides the ready fixture for that revision).",
          "- Host diff timing excludes rendering, serialization and round-trip assertions. Every patch round-trips exactly; browser final-tree equality and every arrival validation are asserted.",
          "- The historical LF-17 metric calls Profiler actualDuration minus validation ‘commit’; React documents actualDuration as render work, not DOM commit or paint. That metric is retained unchanged; flushSync wall and parse + apply + flushSync end-to-end spans are also reported, excluding network, decompression and pacing.",
          `- Timings are browser-side, one sample per revision. ${production ? "No Profiler overhead: the React span is flushSync wall time." : "Chromium runs React's development build, so Profiler overhead is included."}`,
        ]
      : [
          `- Timings are browser-side, one sample per revision. ${production ? "No Profiler overhead: the React span is flushSync wall time." : "Chromium runs React's development build, so Profiler overhead is included."}`,
        ]),
    "- Changed-value bytes sum changed leaf values only and assume no patch format.",
    `- Patch thresholds fixed before measuring: gzipped ${patches ? "patch" : "whole-tree"} update above ${MAX_GZIP_BYTES} bytes, or arrival validation plus React commit above ${MAX_VALIDATION_AND_COMMIT_MS} ms.`,
    `- Reuse pass: \`shareNodes\` runs a second time on the same previous/arrival pair outside the measured render span to time the pass alone; the renderer runs the same pass inside \`flushSync\`, so its cost is part of React work.`,
    `- Layout plus paint: ${trace.layoutPaintMs.toFixed(3)} ms total across ${trace.events} trace events (Chromium devtools.timeline \`Layout\` and \`Paint\`) inside the \`lf-recorded-start\`/\`lf-recorded-end\` marks around the recorded pass, ${(trace.layoutPaintMs / REVISIONS).toFixed(3)} ms mean per update. The trace is a window total, not a per-sample split.`,
    "",
    "## Summary",
    "",
    "| Measure | median | p95 | max |",
    "|---|---:|---:|---:|",
    `| ${patches ? "Patch" : "Whole-tree"} JSON bytes | ${median(bytes)} | ${p95(bytes)} | ${Math.max(...bytes)} |`,
    `| Gzip bytes | ${median(gzip)} | ${p95(gzip)} | ${Math.max(...gzip)} |`,
    `| Changed-value bytes (patch floor, revisions ${patches ? 1 : 2}–${REVISIONS}) | ${median(changed)} | ${p95(changed)} | ${Math.max(...changed)} |`,
    ...(patches
      ? [
          `| Host diffTrees ms | ${median(revisions.map((entry) => entry.diffMs)).toFixed(3)} | ${p95(revisions.map((entry) => entry.diffMs)).toFixed(3)} | ${Math.max(...revisions.map((entry) => entry.diffMs)).toFixed(3)} |`,
          ...(["applyMs", "endToEndMs"] as const).map(
            (name) =>
              `| ${name === "applyMs" ? "Browser validatePatched ms" : "Browser end-to-end ms (parse + apply + flushSync)"} | ${median(axis(name)).toFixed(3)} | ${p95(axis(name)).toFixed(3)} | ${Math.max(...axis(name)).toFixed(3)} |`,
          ),
        ]
      : []),
    `| JSON parse ms | ${median(axis("parseMs")).toFixed(3)} | ${p95(axis("parseMs")).toFixed(3)} | ${Math.max(...axis("parseMs")).toFixed(3)} |`,
    `| Arrival validation ms | ${median(validation).toFixed(3)} | ${p95(validation).toFixed(3)} | ${Math.max(...validation).toFixed(3)} |`,
    `| Reuse pass ms | ${median(axis("reuseMs")).toFixed(3)} | ${p95(axis("reuseMs")).toFixed(3)} | ${Math.max(...axis("reuseMs")).toFixed(3)} |`,
    `| ${reactMeasure} | ${median(commit).toFixed(3)} | ${p95(commit).toFixed(3)} | ${Math.max(...commit).toFixed(3)} |`,
    `| Arrival validation + React work ms | ${median(update).toFixed(3)} | ${p95(update).toFixed(3)} | ${Math.max(...update).toFixed(3)} |`,
    `| Wall time around flushSync ms | ${median(axis("wallMs")).toFixed(3)} | ${p95(axis("wallMs")).toFixed(3)} | ${Math.max(...axis("wallMs")).toFixed(3)} |`,
    `| Layout plus paint, mean per update ms | ${(trace.layoutPaintMs / REVISIONS).toFixed(3)} | — | — |`,
    "",
    `Achieved update rate: ${achieved.toFixed(2)}/s over ${outcome.elapsedMs.toFixed(0)} ms.`,
    "",
    `Verdict: gzip ${median(gzip) > MAX_GZIP_BYTES ? "exceeds" : "stays within"} ${MAX_GZIP_BYTES} bytes; arrival validation plus commit ${median(update) > MAX_VALIDATION_AND_COMMIT_MS ? "exceeds" : "stays within"} ${MAX_VALIDATION_AND_COMMIT_MS} ms.`,
    "",
    ...(patches
      ? [
          `Task 12: ${median(update) <= MAX_VALIDATION_AND_COMMIT_MS && median(gzip) <= MAX_GZIP_BYTES ? "n/a — measured; both medians pass" : "required; streaming thresholds are not both met"}. Commit-only median: ${median(commit).toFixed(3)} ms against ${MAX_VALIDATION_AND_COMMIT_MS} ms.`,
          "",
        ]
      : []),
    `## Mount (agent-home plus one open dialog, ${countNodes(mountTree.root)} nodes, ${countKind(mountTree.root, "dialog")} declared with \`{ portal: true }\`)`,
    "",
    `- Runs: ${MOUNT_WARMUP} warmup + ${MOUNT_RUNS} measured per mode.`,
    "",
    "| Mode | Renders (pass 1 + pass 2) | flushSync median ms | flushSync p95 ms | Pass 1 median ms | Pass 2 median ms | Second pass / first |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...mountSummary.map(
      (row) =>
        `| ${row.mode} | ${row.renders} (${row.pass1Renders} + ${row.pass2Renders}) | ${row.wall.toFixed(3)} | ${p95(row.samples.map((s) => s.wallMs)).toFixed(3)} | ${row.pass1.toFixed(3)} | ${row.pass2.toFixed(3)} | ${(row.share * 100).toFixed(1)}% |`,
    ),
    "",
    "## Focus continuity (agent-home, focus inside surface)",
    "",
    `- Runs: ${FOCUS_WARMUP} warmup + ${FOCUS_RUNS} measured updates per configuration.`,
    "",
    "| Host tabbable elements | focusContinuity=true median ms | focusContinuity=false median ms | On − Off ms | focusContinuity=true p95 ms | focusContinuity=false p95 ms |",
    "|---:|---:|---:|---:|---:|---:|",
    ...focusSummary.map(
      (row) =>
        `| ${row.hostCount} | ${row.onCommit.toFixed(3)} | ${row.offCommit.toFixed(3)} | ${row.diffMs.toFixed(3)} | ${p95(row.on.map((s) => s.commitMs)).toFixed(3)} | ${p95(row.off.map((s) => s.commitMs)).toFixed(3)} |`,
    ),
    "",
    "## Windowed list (50,000 rows, 200 drawn, starter design system)",
    "",
    `- Runs: ${WINDOW_WARMUP} warmup + ${WINDOW_RUNS} measured range changes of 20 rows, whole trees, viewport scrolled into the window.`,
    `- Patch: ${windowPatchOps} ops, ${windowPatchBytes} bytes, ${((windowPatchBytes / windowTreeBytes) * 100).toFixed(1)}% of the ${windowTreeBytes}-byte tree (budgets 42 ops and 25%).`,
    `- Commit (arrival validation + reuse + React work, flushSync wall): median ${windowMedian.toFixed(3)} ms, p95 ${windowP95.toFixed(3)} ms, max ${Math.max(...windowSamples).toFixed(3)} ms (budget p95 < ${FRAME_MS} ms, production).`,
    "",
    "## Per revision",
    "",
    `| # | JSON bytes | gzip bytes | changed bytes | parse ms | arrival validation ms | React work ms | validation + React ms |${patches ? " diff ms | apply ms | end-to-end ms |" : ""}`,
    `|---:|---:|---:|---:|---:|---:|---:|---:|${patches ? "---:|---:|---:|" : ""}`,
    ...revisions.map((entry, index) => {
      const sample = outcome.samples[index];
      assert(sample, `sample ${index} missing`);
      return `| ${index + 1} | ${entry.bytes} | ${entry.gzipBytes} | ${index === 0 && !patches ? "—" : entry.changedBytes} | ${sample.parseMs.toFixed(3)} | ${sample.validationMs.toFixed(3)} | ${sample.commitMs.toFixed(3)} | ${sample.profilerMs.toFixed(3)} |${patches ? ` ${entry.diffMs.toFixed(3)} | ${sample.applyMs.toFixed(3)} | ${sample.endToEndMs.toFixed(3)} |` : ""}`;
    }),
    "",
    `Load average at end: ${loadavg().join(", ")}`,
    "",
  ];
  const evidencePath = explicitOut
    ? resolve(process.cwd(), explicitOut)
    : join(tmpdir(), `liveframe-streaming${patches ? "-patches" : ""}-${build}.md`);
  await Bun.write(evidencePath, lines.join("\n"));
  console.log(lines.slice(0, 25).join("\n"));
  for (const row of mountSummary) {
    console.log(
      `mount ${row.mode}: renders=${row.renders} (${row.pass1Renders}+${row.pass2Renders}) wallMs=${row.wall.toFixed(3)} pass1Ms=${row.pass1.toFixed(3)} pass2Ms=${row.pass2.toFixed(3)} share=${(row.share * 100).toFixed(1)}%`,
    );
  }
  console.log(
    `window: ops=${windowPatchOps} share=${((windowPatchBytes / windowTreeBytes) * 100).toFixed(1)}% commitMs=${windowMedian.toFixed(3)} p95=${windowP95.toFixed(3)}`,
  );
  for (const row of focusSummary) {
    console.log(
      `focus host=${row.hostCount}: onMs=${row.onCommit.toFixed(3)} offMs=${row.offCommit.toFixed(3)} diffMs=${row.diffMs.toFixed(3)}`,
    );
  }
  console.log(`Wrote ${evidencePath}`);
} finally {
  await browser.close();
  await server.stop(true);
}

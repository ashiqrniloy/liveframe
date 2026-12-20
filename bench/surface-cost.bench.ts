// Plan 057 Task 1: what a surface costs beside hand-written React for the same DOM, in Chromium on React's production
// build. The queue of `bench/fixtures/scale.ts` at 96 rows (675 nodes) and 713 rows (4,994 nodes) is drawn three
// ways by `bench/surface-cost-client.tsx`: hand-written memoised React, `<Surface>` and `/dom`'s `mount`.
//   1. The three draw the same number of elements, apart from the surface's own wrapper, portal and live regions
//      (`surface_cost_variants_draw_the_same_elements`): otherwise the ratios mean nothing.
//   2. Per variant, interleaved in one page: the mount (parse and commit, then one forced style and layout read), a
//      one-row update (a `validatePatched` patch for the surfaces, new row data for the hand-written tree, each
//      settled the same way), and the same update with focus on a button inside the tree.
//   3. The heap retained per node, read through a CDP session (`HeapProfiler.collectGarbage`, then
//      `Runtime.getHeapUsage`) in a fresh page per variant, after one warm mount and unmount.
//   4. `validator.validateTree` in Chromium on the 679-node agent-home tree and on the cap tree, in µs per node,
//      beside the same measure in Bun (the method of `bench/validator.bench.ts`).
// `--profile` also records the self-time shares of a `<Surface>` mount and of its one-row updates at the cap.
// Budgets: plans/evidence/057-baseline.md § "After Task 10". The record is written only to `--out <file>`.
//
//   bun --conditions liveframe:source bench/surface-cost.bench.ts [--out <file>] [--profile]

import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { resolve } from "node:path";
import { type CDPSession, chromium, type Page } from "playwright";
import { proofSheets } from "../proof/css/sheets.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import { catalog } from "../src/__tests__/fixtures/react-surface.tsx";
import widgetCapabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "../src/__tests__/fixtures/widgets/index.ts";
import { compileValidator, diffTrees, type Result, type UiNode, type UiTree } from "../src/index.ts";
import { render } from "../src/sdk/render.ts";
import { CAP_ROWS, queueNodes, queueRows, queueTree, queueValidator, REALISTIC_ROWS } from "./fixtures/scale.ts";
import { budget, metric, timed } from "./metrics.ts";
import type { CostOutcome, Variant } from "./surface-cost-client.tsx";

const outFlag = Bun.argv.indexOf("--out");
const out = outFlag >= 0 ? Bun.argv[outFlag + 1] : undefined;
if (outFlag >= 0 && !out) throw new Error("--out needs a file path");
const profiling = Bun.argv.includes("--profile");

const SIZES = [
  { name: "realistic", rows: REALISTIC_ROWS, runs: 6, warmup: 5, updates: 8 },
  { name: "cap", rows: CAP_ROWS, runs: 4, warmup: 1, updates: 8 },
] as const;
const VARIANTS: readonly Variant[] = ["hand", "surface", "dom"];

// The budgets, under plan 049's rule: about twice the highest quiet median for `wall`, the measured figure with about
// 12% headroom for heap (`count`), and a margin over the surface-to-hand-written ratios (`ratio`). Set from the runs
// of 2026-12-19 at load 3 and confirmed by the owner (plans/evidence/057-baseline.md § "After Task 10").
const BUDGET = {
  mountRatio: 3,
  updateRatio: 4,
  heapRatio: 3,
  surfaceHeapBytesPerNode: 2_700,
  domHeapBytesPerNode: 1_450,
  capSurfaceMountMs: 170,
  capSurfaceUpdateMs: 4,
  capSurfaceFocusedUpdateMs: 4,
  validateUsPerNode: 3,
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + countNodes(child), 0);
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** `tree` with one row's title changed, at `revision` (as `bench/page.bench.ts`). */
function retitled(tree: UiTree, row: number, revision: number): UiTree {
  const next = structuredClone(tree) as unknown as { revision: number; root: { children: { children: UiNode[] }[] } };
  const title = next.root.children[1]?.children[row]?.children?.[0] as { props: Record<string, unknown> } | undefined;
  assert(title, `row ${row} has no title`);
  title.props.text = `Retitled at revision ${revision}`;
  next.revision = revision;
  return next as unknown as UiTree;
}

/** The tree, its row data and the patch chain the client draws: revision k retitles row `1 + (7k mod (rows − 1))`. */
function inputOf(rows: number, revisions: number) {
  const queue = queueValidator();
  const trees = [value(queue.validateTree(queueTree(rows)))];
  for (let k = 1; k <= revisions; k++) trees.push(retitled(trees[k - 1] as UiTree, 1 + ((k * 7) % (rows - 1)), k));
  const patches = trees.slice(1).map((tree, i) => JSON.stringify(value(diffTrees(trees[i] as UiTree, tree))));
  return { tree: JSON.stringify(trees[0]), rows: JSON.stringify(queueRows(rows)), patches };
}

// The agent-home tree, rendered by its widget as `bench/page.bench.ts` renders it.
const agentHome = proofWidgets.find((entry) => entry.name === "agent-home");
const ready = agentHome?.scenarios.find((entry) => entry.name === "ready");
assert(agentHome && ready, "agent-home/ready fixture missing");
const agentHomeOptions = { capabilities: widgetCapabilities, manifest: agentHome.manifest };
const agentHomeValidator = compileValidator({ catalog, ...agentHomeOptions });
const agentHomeTree = value(
  render(agentHome.widget, ready, { validator: agentHomeValidator, surfaceId: "cost", revision: 0 }),
);
assert.equal(countNodes(agentHomeTree.root), 679, "agent-home must have 679 nodes");

/**
 * `validateTree` in Bun by the client's method (200 warm-ups, the median of five batches of 200), in process CPU µs per
 * node: Chromium gives only wall time, so the Bun figure is the steadier of the two on a loaded host.
 */
function bunValidate(validateTree: (tree: unknown) => { ok: boolean }, json: string, nodes: number): number {
  const tree = JSON.parse(json) as unknown;
  const run = () => assert(validateTree(tree).ok);
  for (let i = 0; i < 200; i++) run();
  return (median(Array.from({ length: 5 }, () => timed(run, 200).cpuMs)) * 1000) / nodes;
}

/**
 * Self-time shares of a CPU profile, by function name and file, highest first. Idle and unattributed samples (the
 * frames the client waits for) are left out of the total, so a share is of the page's attributed work.
 */
function shares(profile: {
  nodes: { id: number; hitCount?: number; callFrame: { functionName: string; url: string; lineNumber: number } }[];
}): [string, number][] {
  const self = new Map<string, number>();
  let total = 0;
  for (const node of profile.nodes) {
    const hits = node.hitCount ?? 0;
    const { functionName, url } = node.callFrame;
    if (functionName === "(idle)" || functionName === "(program)") continue;
    total += hits;
    const name = `${functionName || "(anonymous)"}${url ? ` (${url.replace(/^.*\//, "")})` : ""}`;
    self.set(name, (self.get(name) ?? 0) + hits);
  }
  return [...self].map(([name, hits]): [string, number] => [name, hits / total]).sort((a, b) => b[1] - a[1]);
}

async function profiled(cdp: CDPSession, run: () => Promise<unknown>): Promise<[string, number][]> {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
  await cdp.send("Profiler.start");
  await run();
  const { profile } = await cdp.send("Profiler.stop");
  await cdp.send("Profiler.disable");
  return shares(profile as Parameters<typeof shares>[0]);
}

const server = await browserHost(new URL("./surface-cost-client.tsx", import.meta.url).pathname, proofSheets, true);
const browser = await chromium.launch({ headless: true });
const started = performance.now();
const loadStart = loadavg();
const lines: string[] = [];
const rows: [name: string, figure: number, ok: boolean, message: string, kind: "count" | "wall" | "ratio"][] = [];
try {
  const open = async (): Promise<{ page: Page; cdp: CDPSession; errors: string[] }> => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.surfaceCost);
    return { page, cdp: await page.context().newCDPSession(page), errors };
  };
  const { page, cdp, errors } = await open();
  const client = await page.evaluate(() => ({
    reactVersion: window.surfaceCost.reactVersion,
    production: window.surfaceCost.production,
  }));
  assert.equal(client.production, true, "the surface cost bench runs React's production build");

  const results: Record<string, { nodes: number; outcome: CostOutcome; heap: Record<Variant, number> }> = {};
  const profiles: Record<string, [string, number][]> = {};
  for (const size of SIZES) {
    const nodes = queueNodes(size.rows);
    const input = inputOf(size.rows, 2 * size.updates);
    const outcome = (await page.evaluate(
      (arg) => window.surfaceCost.measure(arg.input, arg.rows, arg.runs, arg.warmup, arg.updates),
      { input, rows: size.rows, runs: size.runs, warmup: size.warmup, updates: size.updates },
    )) as CostOutcome;

    // The heap: a fresh page per variant, one warm mount and unmount, then the mount it keeps.
    const heap = { hand: 0, surface: 0, dom: 0 } as Record<Variant, number>;
    for (const variant of VARIANTS) {
      const fresh = await open();
      try {
        const used = async () => {
          for (let i = 0; i < 3; i++) await fresh.cdp.send("HeapProfiler.collectGarbage");
          return (await fresh.cdp.send("Runtime.getHeapUsage")).usedSize;
        };
        const hold = () =>
          fresh.page.evaluate((arg) => window.surfaceCost.hold(arg.variant, arg.input, arg.rows), {
            variant,
            input,
            rows: size.rows,
          });
        await hold();
        await fresh.page.evaluate(() => window.surfaceCost.release());
        const before = await used();
        await hold();
        heap[variant] = ((await used()) - before) / nodes;
        assert.equal(fresh.errors.length, 0, fresh.errors.join("\n"));
      } finally {
        await fresh.page.close();
      }
    }
    results[size.name] = { nodes, outcome, heap };

    if (profiling && size.name === "cap") {
      const profileInput = inputOf(size.rows, 40);
      profiles.mount = await profiled(cdp, () =>
        page.evaluate(async (arg) => {
          for (let i = 0; i < 5; i++) {
            window.surfaceCost.hold("surface", arg, 713);
            window.surfaceCost.release();
            await new Promise((done) => requestAnimationFrame(done));
          }
        }, profileInput),
      );
      await page.evaluate((arg) => window.surfaceCost.hold("surface", arg, 713), profileInput);
      await page.evaluate(() => window.surfaceCost.advance(1, 10, false));
      profiles.update = await profiled(cdp, () => page.evaluate(() => window.surfaceCost.advance(11, 30, false)));
      await page.evaluate(() => window.surfaceCost.release());
    }
  }

  // 4. The validator in both engines.
  const capJson = JSON.stringify(queueTree(CAP_ROWS));
  const agentHomeJson = JSON.stringify(agentHomeTree);
  const capNodes = queueNodes(CAP_ROWS);
  const validation = {
    agentHome: {
      nodes: 679,
      chromium: await page.evaluate((arg) => window.surfaceCost.validate(arg.json, arg.options, arg.nodes), {
        json: agentHomeJson,
        options: JSON.stringify(agentHomeOptions),
        nodes: 679,
      }),
      bun: bunValidate(agentHomeValidator.validateTree, agentHomeJson, 679),
    },
    cap: {
      nodes: capNodes,
      chromium: await page.evaluate((arg) => window.surfaceCost.validate(arg.json, null, arg.nodes), {
        json: capJson,
        nodes: capNodes,
      }),
      bun: bunValidate(queueValidator().validateTree, capJson, capNodes),
    },
  };
  assert.equal(errors.length, 0, errors.join("\n"));

  // Every metric is recorded before the first gate, so one miss does not hide the rows after it.
  for (const [size, { outcome, heap }] of Object.entries(results)) {
    const hand = outcome.elements.hand;
    rows.push([
      `surfaceCost.${size}.elements`,
      hand,
      VARIANTS.every((variant) => outcome.elements[variant] === hand),
      `surface_cost_variants_draw_the_same_elements: ${size} queue draws ${VARIANTS.map((v) => `${v} ${outcome.elements[v]}`).join(", ")}`,
      "count",
    ]);
    rows.push([
      `surfaceCost.${size}.focusKept`,
      VARIANTS.filter((v) => outcome.focusKept[v]).length,
      VARIANTS.every((v) => outcome.focusKept[v]),
      `focus stays on the focused button through the ${size} updates: ${VARIANTS.map((v) => `${v} ${outcome.focusKept[v]}`).join(", ")}`,
      "count",
    ]);
    for (const variant of VARIANTS) {
      metric(`surfaceCost.${size}.${variant}.mountMs`, median(outcome.mountMs[variant]));
      metric(`surfaceCost.${size}.${variant}.commitMs`, median(outcome.commitMs[variant]));
      metric(`surfaceCost.${size}.${variant}.updateMs`, median(outcome.updateMs[variant]));
      metric(`surfaceCost.${size}.${variant}.focusedUpdateMs`, median(outcome.focusedUpdateMs[variant]));
      metric(`surfaceCost.${size}.${variant}.heapBytesPerNode`, heap[variant]);
    }
    for (const variant of ["surface", "dom"] as const) {
      const label = variant === "surface" ? "<Surface>" : "/dom";
      const mountRatio = median(outcome.mountMs[variant]) / median(outcome.mountMs.hand);
      const updateRatio = median(outcome.updateMs[variant]) / median(outcome.updateMs.hand);
      const heapRatio = heap[variant] / heap.hand;
      rows.push(
        [
          `surfaceCost.${size}.${variant}.mountRatio`,
          mountRatio,
          mountRatio <= BUDGET.mountRatio,
          `${label} mounts the ${size} queue in ${mountRatio.toFixed(2)}× hand-written React's time (budget ${BUDGET.mountRatio}×)`,
          "ratio",
        ],
        [
          `surfaceCost.${size}.${variant}.updateRatio`,
          updateRatio,
          updateRatio <= BUDGET.updateRatio,
          `${label} draws a one-row update of the ${size} queue in ${updateRatio.toFixed(2)}× hand-written React's time (budget ${BUDGET.updateRatio}×)`,
          "ratio",
        ],
        [
          `surfaceCost.${size}.${variant}.heapRatio`,
          heapRatio,
          heapRatio <= BUDGET.heapRatio,
          `${label} retains ${heapRatio.toFixed(2)}× hand-written React's heap for the ${size} queue (budget ${BUDGET.heapRatio}×)`,
          "ratio",
        ],
        [
          `surfaceCost.${size}.${variant}.heapBytesPerNode`,
          heap[variant],
          heap[variant] <= (variant === "surface" ? BUDGET.surfaceHeapBytesPerNode : BUDGET.domHeapBytesPerNode),
          `${label} retains ${heap[variant].toFixed(0)} B per node of the ${size} queue (budget ${variant === "surface" ? BUDGET.surfaceHeapBytesPerNode : BUDGET.domHeapBytesPerNode} B)`,
          "count",
        ],
      );
    }
  }
  const cap = results.cap?.outcome as CostOutcome;
  rows.push(
    [
      "surfaceCost.cap.surface.mountMs",
      median(cap.mountMs.surface),
      median(cap.mountMs.surface) <= BUDGET.capSurfaceMountMs,
      `<Surface> mounts the cap queue, style and layout included, in ${median(cap.mountMs.surface).toFixed(1)} ms (budget ${BUDGET.capSurfaceMountMs} ms)`,
      "wall",
    ],
    [
      "surfaceCost.cap.surface.updateMs",
      median(cap.updateMs.surface),
      median(cap.updateMs.surface) <= BUDGET.capSurfaceUpdateMs,
      `<Surface> draws a one-row update of the cap queue in ${median(cap.updateMs.surface).toFixed(2)} ms (budget ${BUDGET.capSurfaceUpdateMs} ms)`,
      "wall",
    ],
    [
      "surfaceCost.cap.surface.focusedUpdateMs",
      median(cap.focusedUpdateMs.surface),
      median(cap.focusedUpdateMs.surface) <= BUDGET.capSurfaceFocusedUpdateMs,
      `<Surface> draws a one-row update of the cap queue with focus inside in ${median(cap.focusedUpdateMs.surface).toFixed(2)} ms (budget ${BUDGET.capSurfaceFocusedUpdateMs} ms)`,
      "wall",
    ],
  );
  for (const [name, row] of Object.entries(validation)) {
    metric(`surfaceCost.validate.${name}.chromiumUsPerNode`, row.chromium);
    metric(`surfaceCost.validate.${name}.bunUsPerNode`, row.bun);
    rows.push([
      `surfaceCost.validate.${name}.chromiumUsPerNode`,
      row.chromium,
      row.chromium <= BUDGET.validateUsPerNode,
      `validateTree of the ${name} tree in Chromium costs ${row.chromium.toFixed(3)} µs per node (budget ${BUDGET.validateUsPerNode} µs; Bun ${row.bun.toFixed(3)} µs)`,
      "wall",
    ]);
  }
  for (const [name, figure] of rows) metric(name, figure);

  const playwrightVersion = (await import("playwright/package.json")).default.version;
  const ms = (values: readonly number[]) => median(values).toFixed(2);
  lines.push(
    "# Surface cost: `<Surface>` and `/dom` beside hand-written React",
    "",
    `- Generated: ${new Date().toISOString()}; load average at start ${loadStart.join(", ")}`,
    `- Machine: ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`,
    `- Bun ${Bun.version}; Playwright ${playwrightVersion}; Chromium ${browser.version()}; React ${client.reactVersion}, production build.`,
    `- Runs: ${SIZES.map((s) => `${s.name} ${s.warmup} warm-up + ${s.runs} measured rounds, ${s.updates} updates each`).join("; ")}. Medians.`,
    "",
    "| Size | Variant | Elements | Mount ms (style and layout) | Commit ms | One-row update ms | With focus ms | Heap B/node |",
    "|---|---|---:|---:|---:|---:|---:|---:|",
    ...Object.entries(results).flatMap(([size, { nodes, outcome, heap }]) =>
      VARIANTS.map(
        (v) =>
          `| ${size} (${nodes} nodes) | ${v} | ${outcome.elements[v]} | ${ms(outcome.mountMs[v])} | ${ms(outcome.commitMs[v])} | ${ms(outcome.updateMs[v])} | ${ms(outcome.focusedUpdateMs[v])} | ${heap[v].toFixed(0)} |`,
      ),
    ),
    "",
    "| Size | Variant | Mount ratio | Update ratio | Focused update ratio | Heap ratio |",
    "|---|---|---:|---:|---:|---:|",
    ...Object.entries(results).flatMap(([size, { outcome, heap }]) =>
      (["surface", "dom"] as const).map(
        (v) =>
          `| ${size} | ${v} | ${(median(outcome.mountMs[v]) / median(outcome.mountMs.hand)).toFixed(2)}× | ${(median(outcome.updateMs[v]) / median(outcome.updateMs.hand)).toFixed(2)}× | ${(median(outcome.focusedUpdateMs[v]) / median(outcome.focusedUpdateMs.hand)).toFixed(2)}× | ${(heap[v] / heap.hand).toFixed(2)}× |`,
      ),
    ),
    "",
    "The cost table of `docs/model.md` § Performance, copied from here:",
    "",
    "| Row | Hand-written React | `<Surface>` | `/dom` |",
    "|---|---:|---:|---:|",
    ...Object.values(results).flatMap(({ nodes, outcome, heap }) => {
      const figure = (value: number, unit: string, digits: number) =>
        `${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
      const row = (label: string, values: Record<Variant, number>, unit: string, digits: number) =>
        `| ${label}, ${nodes.toLocaleString("en-US")} nodes | ${figure(values.hand, unit, digits)} | ${(
          ["surface", "dom"] as const
        )
          .map((v) => `${figure(values[v], unit, digits)} (${(values[v] / values.hand).toFixed(1)}×)`)
          .join(" | ")} |`;
      const medians = (spans: Record<Variant, readonly number[]>) =>
        Object.fromEntries(VARIANTS.map((v) => [v, median(spans[v])])) as Record<Variant, number>;
      return [
        row("Mount, style and layout included", medians(outcome.mountMs), "ms", 1),
        row("One-row update", medians(outcome.updateMs), "ms", 1),
        row("One-row update with focus inside", medians(outcome.focusedUpdateMs), "ms", 1),
        row("Heap per node", heap, "B", 0),
      ];
    }),
    "",
    "| `validateTree` | Nodes | Chromium wall µs/node | Bun CPU µs/node | Chromium ÷ Bun |",
    "|---|---:|---:|---:|---:|",
    ...Object.entries(validation).map(
      ([name, row]) =>
        `| ${name} | ${row.nodes} | ${row.chromium.toFixed(3)} | ${row.bun.toFixed(3)} | ${(row.chromium / row.bun).toFixed(2)}× |`,
    ),
    "",
    ...Object.entries(profiles).flatMap(([name, list]) => [
      `Self-time shares of attributed samples (idle and \`(program)\` left out), \`<Surface>\` ${name === "mount" ? "mount (five mounts, each with the forced style and layout read, and unmounts)" : "one-row update (30 updates, after 10 warm ones, focus outside)"} at the cap:`,
      "",
      "| Function | Share |",
      "|---|---:|",
      ...list.slice(0, 20).map(([fn, share]) => `| ${fn.replace(/\|/g, "\\|")} | ${(share * 100).toFixed(1)}% |`),
      "",
    ]),
    `Stage time ${((performance.now() - started) / 1000).toFixed(1)} s; load average at end ${loadavg().join(", ")}.`,
    "",
  );
  console.log(lines.join("\n"));
  if (out) await Bun.write(resolve(process.cwd(), out), lines.join("\n"));
  for (const [, , ok, message, kind] of rows) budget(ok, message, kind);
} finally {
  await browser.close();
  await server.stop(true);
}

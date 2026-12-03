// Plan 049 Task 5 (LF-41): browser rows at the sizes an adopter runs, on React's production build in Chromium.
// Stress rows under roadmap §1: they sit beside the realistic rows of `bench/streaming.bench.ts`.
//   1. Twelve surfaces on one page: the mount, and one-row patches to one surface while the other eleven render
//      nothing and refuse the patch (law 2: `stale-patch`, the patch names another surface).
//   2. The cap tree: arrival (parse, validation, first commit), a burst of 100 one-row patches at ten a second and
//      unpaced, and the full re-sort patch.
//   3. Production hydration of the 679-node agent-home tree and of the cap tree, each with one open dialog: each
//      node draws once, plus one redraw per node declared with `{ portal: true }` (plan 046 Task 8).
// Budgets: plans/evidence/049-scale-baseline.md § "Page rows". The record is written only to `--out <file>`.
//
//   bun --conditions liveframe:source bench/page.bench.ts [--out <file>]

import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { proofSheets } from "../proof/css/sheets.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import catalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import { validator as agentHomeValidator, renderer, surfaceProps } from "../src/__tests__/fixtures/react-surface.tsx";
import widgetCapabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "../src/__tests__/fixtures/widgets/index.ts";
import { compileValidator, diffTrees, type Result, type UiNode, type UiTree } from "../src/index.ts";
import { render } from "../src/sdk/render.ts";
import { CAP_ROWS, queueTree, queueValidator, REALISTIC_ROWS } from "./fixtures/scale.ts";
import { budget, metric } from "./metrics.ts";
import type { CapOutcome, HydrateSample, PageOutcome } from "./page-client.tsx";

const outFlag = Bun.argv.indexOf("--out");
const out = outFlag >= 0 ? Bun.argv[outFlag + 1] : undefined;
if (outFlag >= 0 && !out) throw new Error("--out needs a file path");

const FRAME_MS = 16.67;
const RUNS = 10;
const WARMUP = 2;
const SURFACES = 12;
const TARGET = 5;
const PAGE_PATCHES = 20;
const BURST = 100;
const INTERVALS = [100, 0] as const;

// The budgets, confirmed by the owner on 2026-12-03 (plans/evidence/049-scale-baseline.md § "Page rows"): about 2×
// the highest measured median, one frame at p95 for the patch rows, and exact counts.
const BUDGET = {
  pageMountMs: 400,
  pagePatchP95Ms: FRAME_MS,
  capArrivalMs: 220,
  burstP95Ms: FRAME_MS,
  resortMs: 40,
  hydrateAgentHomeMs: 35,
  hydrateCapMs: 300,
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const countNodes = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + countNodes(child), 0);
const sorted = (values: readonly number[]) => [...values].sort((a, b) => a - b);
const median = (values: readonly number[]) => sorted(values)[values.length >> 1] ?? 0;
const p95 = (values: readonly number[]) => sorted(values)[Math.ceil(values.length * 0.95) - 1] ?? 0;
const bytes = (json: string) => Buffer.byteLength(json);

/** `tree` with one row's title changed, at `revision`. */
function retitled(tree: UiTree, row: number, revision: number): UiTree {
  const next = structuredClone(tree) as unknown as { revision: number; root: { children: { children: UiNode[] }[] } };
  const title = next.root.children[1]?.children[row]?.children?.[0] as { props: Record<string, unknown> } | undefined;
  assert(title, `row ${row} has no title`);
  title.props.text = `Retitled at revision ${revision}`;
  next.revision = revision;
  return next as unknown as UiTree;
}
/** The patches that take each tree of `trees` to the next, as JSON. */
const chain = (trees: readonly UiTree[]): string[] =>
  trees.slice(1).map((tree, i) => JSON.stringify(value(diffTrees(trees[i] as UiTree, tree))));

/** `tree` with one open dialog appended to its root: the one kind the fixture renderer declares `{ portal: true }`. */
function withDialog(tree: UiTree): UiTree {
  const dialog: UiNode = {
    id: "root/page-dialog",
    kind: "dialog",
    props: { label: "Page overlay", open: true },
    children: [{ id: "root/page-dialog/text", kind: "text", props: { text: "Overlay content" } }],
  };
  return { ...tree, root: { ...tree.root, children: [...(tree.root.children ?? []), dialog] } };
}

// 1. Twelve realistic queues (96 rows, 675 nodes each) and a chain of one-row patches to one of them.
const pageTrees = Array.from({ length: SURFACES }, (_, i) => ({ ...queueTree(REALISTIC_ROWS), surfaceId: `s${i}` }));
const pageChain = [pageTrees[TARGET] as UiTree];
for (let k = 1; k <= PAGE_PATCHES; k++)
  pageChain.push(retitled(pageChain[k - 1] as UiTree, (k * 7) % REALISTIC_ROWS, k));
const pagePatches = chain(pageChain);

// 2. The cap tree, a burst of one-row patches on it, and a re-sort chain (forward, reversed, forward, …).
const capTree = queueTree(CAP_ROWS);
const capNodes = countNodes(capTree.root);
const burstChain = [capTree];
for (let k = 1; k <= BURST; k++) burstChain.push(retitled(burstChain[k - 1] as UiTree, (k * 7) % CAP_ROWS, k));
const burstPatches = chain(burstChain);
const resortPatches = chain(
  Array.from({ length: WARMUP + RUNS + 1 }, (_, k) => queueTree(CAP_ROWS, { revision: k, reversed: k % 2 === 1 })),
);

// 3. Hydration: server markup from the same renderer and validator kind the client uses.
const agentHome = proofWidgets.find((entry) => entry.name === "agent-home");
const ready = agentHome?.scenarios.find((entry) => entry.name === "ready");
assert(agentHome && ready, "agent-home/ready fixture missing");
const agentHomeBase = value(
  render(agentHome.widget, ready, {
    // The widget's own manifest renders it; the client surface checks it with the proof's (as `streaming.bench.ts`).
    validator: compileValidator({ catalog, capabilities: widgetCapabilities, manifest: agentHome.manifest }),
    surfaceId: "page",
    revision: 0,
  }),
);
assert.equal(countNodes(agentHomeBase.root), 679, "agent-home must have 679 nodes");
const queue = queueValidator();
const { Surface: SsrSurface } = renderer();
const hydrations = [
  { name: "agentHome", validator: "agentHome", compiled: agentHomeValidator, tree: withDialog(agentHomeBase) },
  { name: "cap", validator: "queue", compiled: queue, tree: withDialog(capTree) },
] as const;
const hydrationInputs = hydrations.map(({ name, validator, compiled, tree }) => {
  value(compiled.validateTree(tree));
  const html = renderToString(createElement(SsrSurface, { ...surfaceProps, validator: compiled, tree }));
  return { name, validator, tree, json: JSON.stringify(tree), html };
});

const server = await browserHost(new URL("./page-client.tsx", import.meta.url).pathname, proofSheets, true);
const browser = await chromium.launch({ headless: true });
const started = performance.now();
const lines: string[] = [];
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.pageTest);
  const client = await page.evaluate(() => ({
    reactVersion: window.pageTest.reactVersion,
    production: window.pageTest.production,
  }));
  assert.equal(client.production, true, "the page bench runs React's production build");

  const pageOutcome = (await page.evaluate(
    (input) => window.pageTest.measurePage(input.trees, input.patches, input.target, input.runs, input.warmup),
    {
      trees: pageTrees.map((tree) => JSON.stringify(tree)),
      patches: pagePatches,
      target: TARGET,
      runs: RUNS,
      warmup: WARMUP,
    },
  )) as PageOutcome;
  const capOutcome = (await page.evaluate(
    (input) =>
      window.pageTest.measureCap(input.cap, input.burst, input.intervals, input.resort, input.runs, input.warmup),
    {
      cap: JSON.stringify(capTree),
      burst: burstPatches,
      intervals: [...INTERVALS],
      resort: resortPatches,
      runs: RUNS,
      warmup: WARMUP,
    },
  )) as CapOutcome;
  const hydrated: Record<string, readonly HydrateSample[]> = {};
  for (const { name, validator, json, html } of hydrationInputs)
    hydrated[name] = (await page.evaluate(
      (input) => window.pageTest.measureHydrate(input.json, input.html, input.validator, input.runs, input.warmup),
      { json, html, validator, runs: RUNS, warmup: WARMUP },
    )) as readonly HydrateSample[];
  assert.equal(errors.length, 0, errors.join("\n"));

  // Every metric is recorded before the first gate, so one miss does not hide the rows after it.
  const untouched = pageOutcome.renders.reduce((sum, n, i) => (i === TARGET ? sum : sum + n), 0);
  const expectedRefusals = (SURFACES - 1) * PAGE_PATCHES;
  const patchWall = pageOutcome.patches.map((sample) => sample.wallMs);
  const burst = Object.fromEntries(
    INTERVALS.map((interval) => [interval, capOutcome.burst[String(interval)]?.map((s) => s.wallMs) ?? []]),
  );
  const resortWall = capOutcome.resort.map((sample) => sample.wallMs);
  const hydration = hydrationInputs.map(({ name, tree }) => {
    const samples = hydrated[name] ?? [];
    const nodes = countNodes(tree.root);
    const declared = 1;
    return {
      name,
      nodes,
      declared,
      renders: Math.max(...samples.map((s) => s.renders)),
      minRenders: Math.min(...samples.map((s) => s.renders)),
      redrawsMatch: samples.every((s) => s.redraws === s.declaredRedraws),
      wallMs: median(samples.map((s) => s.wallMs)),
      p95Ms: p95(samples.map((s) => s.wallMs)),
    };
  });
  const rows: [name: string, figure: number, ok: boolean, message: string, kind: "count" | "wall"][] = [
    [
      "page.mountMs",
      median(pageOutcome.mountMs),
      median(pageOutcome.mountMs) <= BUDGET.pageMountMs,
      `twelve surfaces mount in ${median(pageOutcome.mountMs).toFixed(2)} ms (budget ${BUDGET.pageMountMs} ms)`,
      "wall",
    ],
    [
      "page.patchP95Ms",
      p95(patchWall),
      p95(patchWall) <= BUDGET.pagePatchP95Ms,
      `a one-row patch among twelve surfaces commits in ${p95(patchWall).toFixed(2)} ms at p95 (budget ${BUDGET.pagePatchP95Ms} ms)`,
      "wall",
    ],
    [
      "page.untouchedRenders",
      untouched,
      untouched === 0,
      `untouched_surfaces_render_zero_times: the other eleven surfaces rendered ${untouched} implementations`,
      "count",
    ],
    [
      "page.refused",
      pageOutcome.refused,
      pageOutcome.refused === expectedRefusals && pageOutcome.refusals.join() === "stale-patch",
      `a_patch_for_another_surface_is_refused: ${pageOutcome.refused} of ${expectedRefusals} refused, as ${pageOutcome.refusals.join(", ") || "nothing"}`,
      "count",
    ],
    [
      "cap.arrivalMs",
      median(capOutcome.arrivalMs),
      median(capOutcome.arrivalMs) <= BUDGET.capArrivalMs,
      `the cap tree arrives (parse, validation, first commit) in ${median(capOutcome.arrivalMs).toFixed(2)} ms (budget ${BUDGET.capArrivalMs} ms)`,
      "wall",
    ],
    ...INTERVALS.map((interval): (typeof rows)[number] => [
      `cap.burst${interval}.p95Ms`,
      p95(burst[interval] ?? []),
      p95(burst[interval] ?? []) <= BUDGET.burstP95Ms,
      `a one-row patch to the cap tree ${interval > 0 ? `at ${1000 / interval}/s` : "unpaced"} commits in ${p95(burst[interval] ?? []).toFixed(2)} ms at p95 (budget ${BUDGET.burstP95Ms} ms)`,
      "wall",
    ]),
    [
      "cap.resortMs",
      median(resortWall),
      median(resortWall) <= BUDGET.resortMs,
      `the cap tree's full re-sort patch commits in ${median(resortWall).toFixed(2)} ms (budget ${BUDGET.resortMs} ms)`,
      "wall",
    ],
    ...hydration.flatMap(
      ({ name, nodes, declared, renders, minRenders, redrawsMatch, wallMs }): (typeof rows)[number][] => [
        [
          `hydrate.${name}.renders`,
          renders,
          renders === nodes + declared && minRenders === renders && redrawsMatch,
          `hydration_renders_each_node_once_in_production: ${name} hydrated with ${minRenders}–${renders} renders for ${nodes} nodes and ${declared} portal-declaring node`,
          "count",
        ],
        [
          `hydrate.${name}.wallMs`,
          wallMs,
          wallMs <= (name === "cap" ? BUDGET.hydrateCapMs : BUDGET.hydrateAgentHomeMs),
          `${name} hydrates in ${wallMs.toFixed(2)} ms (budget ${name === "cap" ? BUDGET.hydrateCapMs : BUDGET.hydrateAgentHomeMs} ms)`,
          "wall",
        ],
      ],
    ),
  ];
  for (const [name, figure] of rows) metric(name, figure);

  const ms = (values: readonly number[]) =>
    `${median(values).toFixed(2)} | ${p95(values).toFixed(2)} | ${Math.max(...values).toFixed(2)}`;
  const playwrightVersion = (await import("playwright/package.json")).default.version;
  lines.push(
    "# Page rows: the browser side at adopter scale",
    "",
    `- Generated: ${new Date().toISOString()}; load average at start ${loadavg().join(", ")}`,
    `- Machine: ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`,
    `- Bun ${Bun.version}; Playwright ${playwrightVersion}; Chromium ${browser.version()}; React ${client.reactVersion}, production build. Spans are wall time around \`flushSync\`.`,
    `- Runs: ${WARMUP} warm-up + ${RUNS} measured, unless a row says otherwise.`,
    "",
    "| Row | median ms | p95 ms | max ms |",
    "|---|---:|---:|---:|",
    `| Twelve surfaces (${SURFACES} × ${countNodes(pageTrees[0]?.root as UiNode)} nodes): mount | ${ms(pageOutcome.mountMs)} |`,
    `| Twelve surfaces: one-row patch to one (${PAGE_PATCHES} patches; parse, \`validatePatched\`, commit) | ${ms(patchWall)} |`,
    `| Cap tree (${capNodes} nodes): arrival (parse, arrival validation, first commit) | ${ms(capOutcome.arrivalMs)} |`,
    `| Cap tree: arrival validation alone | ${ms(capOutcome.arrivalValidationMs)} |`,
    ...INTERVALS.map(
      (interval) =>
        `| Cap tree: ${BURST} one-row patches ${interval > 0 ? `at ${1000 / interval}/s` : "unpaced"} | ${ms(burst[interval] ?? [])} |`,
    ),
    `| Cap tree: \`validatePatched\` of a one-row patch (unpaced burst) | ${ms(capOutcome.burst["0"]?.map((s) => s.applyMs) ?? [])} |`,
    `| Cap tree: full re-sort patch (${JSON.parse(resortPatches[0] as string).ops.length} operations, ${bytes(resortPatches[0] as string)} bytes) | ${ms(resortWall)} |`,
    `| Cap tree: \`validatePatched\` of the re-sort patch | ${ms(capOutcome.resort.map((s) => s.applyMs))} |`,
    ...hydration.map(
      (row) =>
        `| \`hydrateRoot\`, ${row.name} with one open dialog (${row.nodes} nodes) | ${row.wallMs.toFixed(2)} | ${row.p95Ms.toFixed(2)} | — |`,
    ),
    "",
    "| Count | Figure |",
    "|---|---:|",
    `| Implementation renders of the target surface over ${PAGE_PATCHES} patches | ${pageOutcome.renders[TARGET]} |`,
    `| Implementation renders of the other eleven | ${untouched} |`,
    `| Patches refused by the other eleven (of ${expectedRefusals}) | ${pageOutcome.refused} (${pageOutcome.refusals.join(", ")}) |`,
    `| Largest one-row patch on the cap tree | ${Math.max(...burstPatches.map(bytes))} bytes |`,
    ...hydration.map(
      (row) =>
        `| Hydration renders, ${row.name} (nodes + portal-declaring nodes = ${row.nodes + row.declared}) | ${row.renders} |`,
    ),
    "",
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

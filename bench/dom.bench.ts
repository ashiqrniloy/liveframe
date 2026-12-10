import { strict as assert } from "node:assert";
import { chromium, firefox, webkit } from "playwright";
import { proofSheets } from "../proof/css/sheets.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import catalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import capabilities from "../src/__tests__/fixtures/widgets/capabilities.json" with { type: "json" };
import { proofWidgets } from "../src/__tests__/fixtures/widgets/index.ts";
import { compileValidator, type UiTree } from "../src/index.ts";
import { render } from "../src/sdk/render.ts";
import { budget, metric } from "./metrics.ts";
import { bootstrap, median, pairedRatios, verdict } from "./stats.ts";

// The DOM adapter (plan 038 Task 5, design §4 Budget): mounting and patching the agent-home tree with `/dom` costs
// at most `/react`'s median for the same structure, in Chromium's production profile. Both adapters draw the
// parity fixture's generic elements, so the difference is the adapter's. Validation and the shared core are most of
// a patch (about 1.3 of 1.6 ms), so the two medians sit within noise of each other: the gate takes the paired
// /dom ÷ /react ratio per run and fails only when its 95% bootstrap interval lies wholly above 1. WebKit and
// Firefox are recorded.
//   bun --conditions liveframe:source bench/dom.bench.ts [--production]
const production = Bun.argv.includes("--production");
const MOUNT_RUNS = 12;
const REVISIONS = 50;
const OVERLAY_RUNS = 40;
const REORDER_MOVES = 100;
const REORDER_RUNS = 20;

const fixture = proofWidgets.find((entry) => entry.name === "agent-home");
assert(fixture, "agent-home fixture missing");
const scenario = fixture.scenarios.find((entry) => entry.name === "ready");
assert(scenario, "agent-home/ready scenario missing");
const validator = compileValidator({ catalog, capabilities, manifest: fixture.manifest });

/** Revision `index`: one row's status changes, as in the streaming bench. */
function revisionTree(index: number): UiTree {
  const data = structuredClone(scenario.data);
  const rows = data.groups.find((group) => group.id === "tasks")?.pages[0]?.rows;
  assert(rows, "revision rows missing");
  const row = rows[index % rows.length];
  assert(row, "revision row missing");
  row.rowStatus = index % 2 === 0 ? "overdue" : "done";
  const result = render(fixture.widget, { ...scenario, data }, { validator, surfaceId: "dom", revision: index });
  assert(result.ok, `revision ${index}: ${JSON.stringify(result.errors)}`);
  return result.value;
}

const treesJson = JSON.stringify(Array.from({ length: REVISIONS + 1 }, (_, i) => revisionTree(i)));
const manifestJson = JSON.stringify(fixture.manifest);
const server = await browserHost(new URL("./dom-client.tsx", import.meta.url).pathname, proofSheets, production);

try {
  for (const [name, engine] of [
    ["chromium", chromium],
    ["webkit", webkit],
    ["firefox", firefox],
  ] as const) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await page.goto(server.url.href);
      await page.waitForFunction(() => !!window.domBench);
      assert.equal(await page.evaluate(() => window.domBench.production), production, "bundle build mode");
      const samples = {
        react: { mountMs: [] as number[], patchMs: [] as number[] },
        dom: { mountMs: [] as number[], patchMs: [] as number[] },
        shadow: { mountMs: [] as number[], patchMs: [] as number[] },
      };
      // A warm-up round each, then alternating rounds so drift on a busy host lands on both sides.
      for (let round = 0; round < 3; round++)
        for (const adapter of ["react", "dom", "shadow"] as const) {
          const result = await page.evaluate(
            ([adapter, manifest, trees, runs]) => window.domBench.measure(adapter, manifest, trees, runs),
            [adapter, manifestJson, treesJson, MOUNT_RUNS] as const,
          );
          if (round === 0) continue;
          samples[adapter].mountMs.push(...result.mountMs);
          samples[adapter].patchMs.push(...result.patchMs);
        }
      assert.equal(errors.length, 0, errors.join("\n"));
      const line: string[] = [];
      for (const measure of ["mountMs", "patchMs"] as const) {
        const react = median(samples.react[measure]);
        const dom = median(samples.dom[measure]);
        const ratio = bootstrap(pairedRatios(samples.react[measure], samples.dom[measure]));
        metric(`dom.${name}.react.${measure}`, react);
        metric(`dom.${name}.dom.${measure}`, dom);
        metric(`dom.${name}.ratio.${measure}`, ratio.median);
        line.push(
          `${measure} react ${react.toFixed(3)} → dom ${dom.toFixed(3)} (×${ratio.median.toFixed(2)}, 95% ${ratio.low.toFixed(2)}–${ratio.high.toFixed(2)})`,
        );
        if (name === "chromium" && production)
          budget(
            verdict(ratio, 1) !== "fail",
            `/dom ${measure} is slower than /react's: ×${ratio.median.toFixed(2)} (95% ${ratio.low.toFixed(2)}–${ratio.high.toFixed(2)})`,
            "ratio",
          );
      }
      console.log(`${name} (${production ? "production" : "development"}), agent-home: ${line.join("; ")}`);
      // Shadow isolation (plan 052 Task 6, design question 15): the same surface in an open shadow root with adopted
      // sheets costs at most 1.10× the unisolated mount and 1.05× its update, gated as the adapter ratio is.
      const shadowLine: string[] = [];
      for (const [measure, threshold] of [
        ["mountMs", 1.1],
        ["patchMs", 1.05],
      ] as const) {
        const shadow = median(samples.shadow[measure]);
        const ratio = bootstrap(pairedRatios(samples.dom[measure], samples.shadow[measure]));
        metric(`dom.${name}.shadow.${measure}`, shadow);
        metric(`dom.${name}.shadowRatio.${measure}`, ratio.median);
        shadowLine.push(
          `${measure} ${shadow.toFixed(3)} (×${ratio.median.toFixed(2)}, 95% ${ratio.low.toFixed(2)}–${ratio.high.toFixed(2)})`,
        );
        if (name === "chromium" && production)
          budget(
            verdict(ratio, threshold) !== "fail",
            `shadow ${measure} exceeds ×${threshold} the unisolated row: ×${ratio.median.toFixed(2)} (95% ${ratio.low.toFixed(2)}–${ratio.high.toFixed(2)})`,
            "ratio",
          );
      }
      console.log(`${name}, shadow isolation: ${shadowLine.join("; ")}`);
      // `openOverlay` (plan 048 Task 10): inertness touches the portal's siblings only, so open and close cost the
      // same on a page with 5,000 more elements outside the surface. Recorded, not gated.
      const overlayLine: string[] = [];
      for (const padding of [0, 5000]) {
        const { mountMs: openMs, patchMs: closeMs } = await page.evaluate(
          ([manifest, tree, runs, padding]) => window.domBench.overlay(manifest, tree, runs, padding),
          [manifestJson, JSON.stringify(revisionTree(0)), OVERLAY_RUNS, padding] as const,
        );
        metric(`dom.${name}.overlay.pad${padding}.openMs`, median(openMs));
        metric(`dom.${name}.overlay.pad${padding}.closeMs`, median(closeMs));
        overlayLine.push(
          `+${padding} elements: open ${median(openMs).toFixed(3)}, close ${median(closeMs).toFixed(3)}`,
        );
      }
      console.log(`${name}, overlay ms: ${overlayLine.join("; ")}`);
      // A 200-item reorder (plan 052 Task 5): each keyboard move sets one transform per item. Recorded, not gated.
      const moveMs = median(
        await page.evaluate(([count, moves, runs]) => window.domBench.reorder(count, moves, runs), [
          200,
          REORDER_MOVES,
          REORDER_RUNS,
        ] as const),
      );
      metric(`dom.${name}.reorder.items200.moveMs`, moveMs);
      console.log(`${name}, reorder of 200 items: ${moveMs.toFixed(4)} ms per move`);
      // A layout with three slots against the same three surfaces as siblings (plan 053 Task 4): the difference is the
      // layout's own tree. Recorded, not gated.
      const slotLine: string[] = [];
      for (const adapter of ["react", "dom"] as const) {
        await page.evaluate(([adapter, runs]) => window.domBench.slots(adapter, runs), [adapter, 3] as const);
        const { layoutMs, siblingMs } = await page.evaluate(([adapter, runs]) => window.domBench.slots(adapter, runs), [
          adapter,
          MOUNT_RUNS,
        ] as const);
        metric(`dom.${name}.slots.${adapter}.layoutMs`, median(layoutMs));
        metric(`dom.${name}.slots.${adapter}.siblingMs`, median(siblingMs));
        slotLine.push(`${adapter} layout ${median(layoutMs).toFixed(3)} vs siblings ${median(siblingMs).toFixed(3)}`);
      }
      console.log(`${name}, three-slot page mount ms: ${slotLine.join("; ")}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.stop(true);
}

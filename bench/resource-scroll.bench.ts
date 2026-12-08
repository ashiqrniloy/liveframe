import { strict as assert } from "node:assert";
import { loadavg } from "node:os";
import { chromium } from "playwright";
import { styles } from "../packages/starter/src/styles.ts";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import { bool, int, num, obj, str } from "../src/index.ts";
import { checkPage } from "../src/surface/page.ts";
import { compileSchema } from "../src/validate/schema.ts";
import { budget, metric, timed } from "./metrics.ts";
import { median } from "./stats.ts";

// The page path of a handle (plan 051 Task 8, design B). Gated: the CPU time the surface core spends copying, sizing and
// validating one page of 200 rows by 8 scalar columns before an implementation reads it, at most 0.5 ms. Recorded:
// scroll latency in Chromium, from a scroll that reaches the end of the loaded rows to the frame that draws a row of
// the page it read, with a fetcher that answers at once (the starter's `dataTable` over a million rows).
//   bun --conditions liveframe:source bench/resource-scroll.bench.ts
const PAGE_BUDGET_MS = 0.5;
const ROUNDS = 11;
const ITERATIONS = 200;
const SCROLLS = 40;

const row = compileSchema(
  obj({
    id: str({ maxLength: 64 }),
    title: str({ maxLength: 200 }),
    owner: str({ maxLength: 80 }),
    status: str({ maxLength: 16, enum: ["open", "closed"] }),
    priority: int({ minimum: 0, maximum: 9 }),
    estimate: num({ minimum: 0, maximum: 1000 }),
    done: bool(),
    due: str({ maxLength: 10 }),
  }),
);
const page = {
  rows: Array.from({ length: 200 }, (_, i) => ({
    id: `row-${i}`,
    title: `A task title of a usual length, number ${i}`,
    owner: i % 2 ? "Ada Lovelace" : "Grace Hopper",
    status: i % 3 ? "open" : "closed",
    priority: i % 10,
    estimate: (i % 40) * 2.5,
    done: i % 2 === 0,
    due: "2026-12-08",
  })),
  next: "cursor-200",
  total: 1_000_000,
};
assert(checkPage(page, row, 200, 1 << 20).ok, "the bench page must be valid");

const rounds = Array.from({ length: ROUNDS }, () => timed(() => checkPage(page, row, 200, 1 << 20), ITERATIONS));
const cpuMs = median(rounds.map((round) => round.cpuMs));
const wallMs = median(rounds.map((round) => round.wallMs));
metric("resource.page.validate200x8.cpuMs", cpuMs);
metric("resource.page.validate200x8.wallMs", wallMs);
console.log(`resource page validate 200x8: ${cpuMs.toFixed(3)} ms CPU, ${wallMs.toFixed(3)} ms wall (median)`);
budget(
  cpuMs <= PAGE_BUDGET_MS,
  `resource page validate 200x8 costs ${cpuMs.toFixed(3)} ms CPU, over ${PAGE_BUDGET_MS} ms`,
  "cpu",
);

const server = await browserHost(
  new URL("./resource-scroll-client.tsx", import.meta.url).pathname,
  Object.values(styles()).join("\n"),
  true,
);
try {
  const browser = await chromium.launch({ headless: true });
  try {
    const tab = await browser.newPage();
    const errors: string[] = [];
    tab.on("pageerror", (error) => errors.push(String(error)));
    await tab.goto(server.url.href);
    await tab.waitForFunction(() => !!window.resourceBench);
    const { samples, reads } = await tab.evaluate((runs) => window.resourceBench.measure(runs), SCROLLS);
    assert.equal(errors.length, 0, errors.join("\n"));
    assert.equal(samples.length, SCROLLS);
    // One read for each scroll, and the first page: no read per row, and no intent (the page throws on one).
    assert(reads >= SCROLLS + 1 && reads <= SCROLLS + 3, `${reads} reads for ${SCROLLS} scrolls`);
    const sorted = samples.toSorted((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1] as number;
    metric("resource.scroll.latency.medianMs", median(samples));
    metric("resource.scroll.latency.p95Ms", p95);
    console.log(
      `resource scroll latency (production, Chromium): median ${median(samples).toFixed(2)} ms, p95 ${p95.toFixed(2)} ms over ${SCROLLS} page reads, load ${loadavg()[0]?.toFixed(1)}`,
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.stop(true);
}

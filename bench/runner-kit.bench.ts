import { strict as assert } from "node:assert";
import { mkdtemp, rm } from "node:fs/promises";
import { cpus, loadavg, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { WidgetPackage } from "@arnilo/liveframe/pack";
import type * as Kit from "@arnilo/liveframe/runner-kit";
import { codePackages, renderOptions, widget } from "../packages/runner-quickjs/src/__tests__/fixtures.ts";
import { budget, metric, timed } from "./metrics.ts";

// Plan 050 T7: the kit's own cost, with no sandbox around it. `renderModule` from `/runner-kit`, and the same call
// through `runner-kit.bundle.js`, on the five proof widgets' scenarios and a one-node widget. An adopter's runner
// subtracts these figures from its own to see what its sandbox costs. Every figure is process CPU time.
//
// Under `--conditions liveframe:source` the kit is the checkout's source and the bundle is built from it here; without
// the condition both are the installed package's `dist/` (`docs/packages.md` "Build a runner with the kit").
const source = import.meta.resolve("@arnilo/liveframe/runner-kit").endsWith("/src/runner-kit/index.ts");

async function bundleUrl(): Promise<{ url: string; done(): Promise<void> }> {
  if (!source) return { url: import.meta.resolve("@arnilo/liveframe/runner-kit.bundle.js"), done: async () => {} };
  // The options of `scripts/build.ts` `buildBundle`, so `dist/` need not be current.
  const built = await Bun.build({
    entrypoints: [new URL("../scripts/runner-kit-bundle.ts", import.meta.url).pathname],
    format: "esm",
    target: "browser",
    splitting: false,
    minify: true,
  });
  const [output] = built.outputs;
  if (!built.success || !output) throw new Error(built.logs.join("\n") || "The runner kit bundle did not build");
  const dir = await mkdtemp(join(tmpdir(), "liveframe-kit-bench-"));
  const file = join(dir, "runner-kit.bundle.js");
  await Bun.write(file, output);
  return { url: pathToFileURL(file).href, done: () => rm(dir, { recursive: true, force: true }) };
}

// Bun sniffs a file extension even in a data: URL, so dots are escaped (as `src/preview/load.ts` does).
const dataUrl = (code: string) => `data:text/javascript,${encodeURIComponent(code).replaceAll(".", "%2E")}`;

/** Loads `pkg` with its SDK header linked to `sdk(specifier)`: the kit's SDK, so the render context is shared. */
async function load(kit: typeof Kit, pkg: WidgetPackage, sdk: (specifier: string) => string): Promise<unknown> {
  const linked = kit.linkPackage(pkg.code as string, sdk);
  assert(linked.ok, `link failed: ${JSON.stringify(!linked.ok && linked.errors)}`);
  return ((await import(dataUrl(linked.value))) as { default: unknown }).default;
}

type Case = { name: string; pkg: WidgetPackage; inputs: unknown };
const smallest = widget("bench.small", 'export default () => show("hello");');
const cases: Case[] = [
  { name: "smallest", pkg: smallest, inputs: { params: {}, state: {}, context: {}, data: {}, actions: {} } },
  ...codePackages.flatMap((pkg) =>
    pkg.scenarios.map((scenario) => ({
      name: `${pkg.manifest.id}/${scenario.name}`,
      pkg,
      inputs: {
        params: scenario.params,
        state: scenario.state ?? pkg.manifest.initialState,
        context: scenario.context,
        data: scenario.data,
        actions: scenario.actions ?? {},
      },
    })),
  ),
];

const configText = JSON.stringify({ catalog: renderOptions.catalog, capabilities: renderOptions.capabilities });
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] as number;

type Row = { firstMs: number; warmMs: number; nodes: number };
type Subject = { kit: typeof Kit; sdk: (specifier: string) => string };

/** One case on every kit, interleaved so load and engine state fall on each alike. */
async function measure({ name, pkg, inputs }: Case, subjects: Record<string, Subject>): Promise<Record<string, Row>> {
  const manifestText = JSON.stringify(pkg.manifest);
  // A new configuration: parse the install and the manifest as a sandbox receives them, then compile and render.
  const fresh = (): Kit.RenderModuleOptions => ({
    ...(JSON.parse(configText) as Pick<Kit.RenderModuleOptions, "catalog" | "capabilities">),
    manifest: JSON.parse(manifestText),
    surfaceId: "bench",
    revision: 1,
  });
  const runs: Record<string, (options: Kit.RenderModuleOptions) => { root: unknown }> = {};
  for (const [key, { kit, sdk }] of Object.entries(subjects)) {
    const entry = await load(kit, pkg, sdk);
    runs[key] = (options) => {
      const result = kit.renderModule(entry, inputs as never, options);
      assert(result.ok, `${key} ${name}: ${JSON.stringify(!result.ok && result.errors)}`);
      return result.value;
    };
  }
  const keys = Object.keys(runs);
  const options = fresh();
  let nodes = 0;
  const count = (node: { children?: readonly unknown[] }): void => {
    nodes++;
    for (const child of node.children ?? []) count(child as never);
  };
  count(runs[keys[0] as string]?.(options).root as never);
  const iterations = Math.max(20, Math.ceil(20_000 / nodes));
  const firsts: Record<string, number[]> = {};
  const warms: Record<string, number[]> = {};
  for (const key of keys) {
    timed(() => runs[key]?.(options), iterations);
    firsts[key] = [];
    warms[key] = [];
  }
  for (let round = 0; round < 9; round++)
    for (const key of round % 2 ? [...keys].reverse() : keys) {
      const run = runs[key] as (options: Kit.RenderModuleOptions) => unknown;
      firsts[key]?.push(timed(() => run(fresh()), 1).cpuMs);
      warms[key]?.push(timed(() => run(options), iterations).cpuMs);
    }
  return Object.fromEntries(
    keys.map((key) => [
      key,
      { firstMs: median(firsts[key] as number[]), warmMs: median(warms[key] as number[]), nodes },
    ]),
  );
}

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(
  `Load average (1/5/15 min): ${loadavg().join(", ")}; kit from ${source ? "source" : "the installed dist/"}`,
);
console.log("First: parse a new configuration, compile its validator and render; warm: render on a cached validator.");
console.log("Median of 9 rounds, module and bundle alternating; CPU time.");

const sdkUrls = new Map(
  ["@arnilo/liveframe/sdk", "@arnilo/liveframe/sdk/jsx-runtime", "@arnilo/liveframe/sdk/jsx-dev-runtime"].map((s) => [
    s,
    import.meta.resolve(s),
  ]),
);
const bundle = await bundleUrl();
const results: Record<string, Record<string, Row>> = { module: {}, bundle: {} };
try {
  const subjects: Record<string, Subject> = {
    module: { kit: await import("@arnilo/liveframe/runner-kit"), sdk: (specifier) => sdkUrls.get(specifier) as string },
    bundle: { kit: (await import(bundle.url)) as typeof Kit, sdk: () => bundle.url },
  };
  for (const item of cases)
    for (const [key, row] of Object.entries(await measure(item, subjects)))
      (results[key] as Record<string, Row>)[item.name] = row;
} finally {
  await bundle.done();
}

console.log("kit      scenario                         nodes   first ms   warm ms   warm µs/node");
for (const [kit, rows] of Object.entries(results))
  for (const [name, row] of Object.entries(rows)) {
    const perNode = (row.warmMs * 1000) / row.nodes;
    metric(`runnerKit.${kit}.${name}.firstCpuMs`, row.firstMs);
    metric(`runnerKit.${kit}.${name}.warmCpuMs`, row.warmMs);
    metric(`runnerKit.${kit}.${name}.warmCpuUsPerNode`, perNode);
    console.log(
      `${kit.padEnd(8)} ${name.padEnd(32)} ${String(row.nodes).padStart(5)} ${row.firstMs.toFixed(3).padStart(10)} ${row.warmMs.toFixed(3).padStart(9)} ${perNode.toFixed(2).padStart(14)}`,
    );
  }

const warmSum = (kit: string) =>
  Object.values(results[kit] as Record<string, Row>).reduce((total, row) => total + row.warmMs, 0);
const ratio = warmSum("bundle") / warmSum("module");
metric("runnerKit.bundleOverModule.warmRatio", ratio);
console.log(`bundle / module, warm CPU summed over every scenario: ${ratio.toFixed(3)} (budget <= 1.10)`);

// Budgets from the first runs (plan 050 T7, load 12 to 14 on 16 logical CPUs): agent-home/ready warm 3.2 to 5.9 ms,
// first 11.3 to 13.0 ms CPU. About twice that, so a busy host does not fail them.
const WARM_BUDGET_MS = 10;
const FIRST_BUDGET_MS = 25;
const home = results.module?.["agent-home/ready"] as Row;
budget(
  home.warmMs <= WARM_BUDGET_MS,
  `runner kit warm agent-home/ready ${home.warmMs.toFixed(3)} ms CPU exceeds ${WARM_BUDGET_MS} ms`,
  "cpu",
);
budget(
  home.firstMs <= FIRST_BUDGET_MS,
  `runner kit first agent-home/ready ${home.firstMs.toFixed(3)} ms CPU exceeds ${FIRST_BUDGET_MS} ms`,
  "cpu",
);
budget(ratio <= 1.1, `runner kit bundle is ${ratio.toFixed(3)} times the module's warm CPU, over 1.10`, "ratio");

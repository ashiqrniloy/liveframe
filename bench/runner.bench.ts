import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { compileValidator } from "@arnilo/liveframe";
import type { WidgetPackage } from "@arnilo/liveframe/pack";
import { inProcessRunner, type Runner, templateRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { render } from "@arnilo/liveframe/sdk";
import {
  codePackages,
  renderOptions,
  templatePackage,
  widget,
} from "../packages/runner-quickjs/src/__tests__/fixtures.ts";
import { quickjsRunner } from "../packages/runner-quickjs/src/index.ts";
import { loadModule } from "../src/preview/load.ts";
import { budget, metric } from "./metrics.ts";

// Runner cost (plan 031 Task 5; budgets from decision-logs/2026-11-08-2310-isolated-runner-starter-and-workspace.md).
// Every figure is wall time through `Runner.render`, so it includes validation and, for QuickJS, the IPC.
// The code package is agent-home (the proof surface); "smallest" is a one-text-node widget.
const agentHome = codePackages[0] as WidgetPackage;
const ready = agentHome.scenarios.find((scenario) => scenario.name === "ready") ?? (agentHome.scenarios[0] as never);
const homeInputs = {
  params: ready.params,
  state: ready.state ?? agentHome.manifest.initialState,
  context: ready.context,
  data: ready.data,
  actions: ready.actions ?? {},
};
const smallest = widget("bench.small", 'export default () => show("hello");');
const smallInputs = { params: {}, state: {}, context: {}, data: {}, actions: {} };
// A render must outlive nothing: a long limit keeps a slow host from failing a measured render.
const options = { ...renderOptions, timeoutMs: 5000 };

// A deeply frozen install, as a host that follows `docs/packages.md` passes it: its configuration reaches a child once.
const freeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null) {
    for (const entry of Object.values(value)) freeze(entry);
    Object.freeze(value);
  }
  return value;
};
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const frozenInstall = {
  ...options,
  catalog: freeze(clone(renderOptions.catalog)),
  capabilities: freeze(clone(renderOptions.capabilities)),
};

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] as number;
const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)] as number;

async function once(runner: Runner, pkg: WidgetPackage, inputs: typeof homeInputs | typeof smallInputs) {
  const start = performance.now();
  const result = await runner.render(pkg, inputs as never, options);
  const ms = performance.now() - start;
  assert(result.ok, `render failed: ${JSON.stringify(!result.ok && result.errors)}`);
  return ms;
}
async function warm(runner: Runner, pkg: WidgetPackage, inputs: typeof homeInputs | typeof smallInputs, runs: number) {
  for (let i = 0; i < 3; i++) await once(runner, pkg, inputs);
  const times: number[] = [];
  for (let i = 0; i < runs; i++) times.push(await once(runner, pkg, inputs));
  return times;
}

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(`Load average (1/5/15 min): ${loadavg().join(", ")}; 3 warm-ups, then the median of N renders per row`);
console.log("runner               surface   cold ms   median ms   p95 ms");

type Row = { name: string; key: string; make: () => Runner | Promise<Runner>; runs: number };
const rows: Row[] = [
  { name: "inProcessRunner", key: "inProcess", make: () => inProcessRunner(), runs: 200 },
  { name: "workerRunner", key: "worker", make: () => workerRunner(), runs: 100 },
  { name: "quickjs none", key: "quickjsNone", make: () => quickjsRunner(), runs: 30 },
  { name: "quickjs package", key: "quickjsPackage", make: () => quickjsRunner({ reuse: "package" }), runs: 100 },
];
const figures: Record<string, { median: number; p95: number; cold: number }> = {};
for (const row of rows) {
  for (const [surface, pkg, inputs] of [
    ["agent-home", agentHome, homeInputs],
    ["smallest", smallest, smallInputs],
  ] as const) {
    const runner = await row.make();
    const cold = await once(runner, pkg, inputs);
    const times = await warm(runner, pkg, inputs, row.runs);
    (runner as { close?(): void }).close?.();
    const figure = { median: median(times), p95: p95(times), cold };
    figures[`${row.key}.${surface}`] = figure;
    metric(`runner.${row.key}.${surface}.medianMs`, figure.median);
    metric(`runner.${row.key}.${surface}.coldMs`, figure.cold);
    console.log(
      `${row.name.padEnd(20)} ${surface.padEnd(9)} ${cold.toFixed(2).padStart(8)} ${figure.median.toFixed(3).padStart(11)} ${figure.p95.toFixed(3).padStart(8)}`,
    );
  }
}
{
  // The template port of agent-home: the same tree from `templateRunner`, with no author code.
  const runner = templateRunner();
  const cold = await once(runner, templatePackage, homeInputs);
  const times = await warm(runner, templatePackage, homeInputs, 200);
  metric("runner.template.agent-home.medianMs", median(times));
  console.log(
    `${"templateRunner".padEnd(20)} ${"agent-home".padEnd(9)} ${cold.toFixed(2).padStart(8)} ${median(times).toFixed(3).padStart(11)} ${p95(times).toFixed(3).padStart(8)}`,
  );
}

// Child cold start: spawn, compile the wasm, read the kit, report ready.
const starts: number[] = [];
for (let i = 0; i < 9; i++) {
  const start = performance.now();
  (await quickjsRunner()).close();
  starts.push(performance.now() - start);
}
const coldStart = median(starts);
metric("runner.quickjs.childColdStartMs", coldStart);
console.log(`quickjs child cold start: median ${coldStart.toFixed(1)} ms (budget 60)`);

// A hold in one uninterruptible native call: wait for the deadline, kill, start a child, render the next request.
const hold = widget("bench.hold", 'export default () => show("a".repeat(1e7).indexOf("a".repeat(5e6) + "b"));');
const recoveries: number[] = [];
{
  const runner = await quickjsRunner();
  await once(runner, smallest, smallInputs);
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const held = await runner.render(hold, smallInputs as never, { ...renderOptions, timeoutMs: 50 });
    assert(!held.ok && held.errors[0]?.kind === "limit-exceeded", "the hold was not stopped");
    await once(runner, smallest, smallInputs);
    recoveries.push(performance.now() - start);
  }
  runner.close();
}
const recovery = median(recoveries);
metric("runner.quickjs.recoveryMs", recovery);
console.log(
  `quickjs hold, kill, recover and next render (timeoutMs 50): median ${recovery.toFixed(1)} ms (budget 300)`,
);

// Plan 050 T6: a second render asked for while a hold (timeoutMs 250) runs, at concurrency 1 and 2. At 1 it
// waits for the kill and the replacement child; at 2 another child answers it. Median of 5.
const HOLD_MS = 250;
const behindHold: Record<number, number> = {};
for (const concurrency of [1, 2]) {
  const runner = await quickjsRunner({ concurrency });
  await once(runner, smallest, smallInputs);
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const held = runner.render(hold, smallInputs as never, { ...renderOptions, timeoutMs: HOLD_MS });
    times.push(await once(runner, smallest, smallInputs));
    const stopped = await held;
    assert(!stopped.ok && stopped.errors[0]?.kind === "limit-exceeded", "the hold was not stopped");
  }
  runner.close();
  behindHold[concurrency] = median(times);
  metric(`runner.quickjs.concurrency${concurrency}.secondRenderWhileHeldMs`, median(times));
}
console.log(
  `quickjs second render while one is held (timeoutMs ${HOLD_MS}): concurrency 1 ${behindHold[1]?.toFixed(1)} ms, concurrency 2 ${behindHold[2]?.toFixed(1)} ms (budget under ${HOLD_MS})`,
);

// Plan 050 T4: the bytes the host sends the child per render of agent-home. A deeply frozen install's
// configuration goes to a child once; an unfrozen one goes with every render, as before.
{
  const frozen = frozenInstall;
  const spawn = Bun.spawn;
  let sent: number[] = [];
  Bun.spawn = ((...args: Parameters<typeof spawn>) => {
    const proc = spawn(...args);
    const send = proc.send.bind(proc);
    proc.send = (message: unknown) => {
      sent.push(JSON.stringify(message).length);
      return send(message);
    };
    return proc;
  }) as typeof spawn;
  console.log("quickjs bytes sent per render (agent-home): install, reuse, first, later median, later median ms");
  try {
    for (const [installName, install] of [
      ["unfrozen", options],
      ["frozen", frozen],
    ] as const) {
      for (const reuse of ["none", "package"] as const) {
        const runner = await quickjsRunner({ reuse });
        sent = [];
        const times: number[] = [];
        for (let i = 0; i < 31; i++) {
          const start = performance.now();
          const result = await runner.render(agentHome, homeInputs as never, install);
          times.push(performance.now() - start);
          assert(result.ok, "render failed");
        }
        runner.close();
        const [first = 0, ...later] = sent;
        const key = `runner.quickjs.${installName}.${reuse}.bytesPerRender`;
        metric(`${key}.first`, first);
        metric(`${key}.later`, median(later));
        metric(`runner.quickjs.${installName}.${reuse}.agent-home.medianMs`, median(times.slice(1)));
        console.log(
          `  ${installName.padEnd(9)} ${reuse.padEnd(8)} ${String(first).padStart(7)} ${String(median(later)).padStart(7)} ${median(times.slice(1)).toFixed(1).padStart(8)}`,
        );
      }
    }
  } finally {
    Bun.spawn = spawn;
  }
}

// Plan 050 T5: a twelve-widget page of agent-home through twelve `render` calls (what a host without
// `renderMany` does) and through one `renderMany`, on a frozen install. Median of 7 pages after 1 warm-up.
const pages: Record<string, { render: number; renderMany: number }> = {};
{
  const install = frozenInstall;
  const jobs = Array.from({ length: 12 }, (_, i) => ({
    pkg: agentHome,
    inputs: homeInputs as never,
    options: { ...install, revision: i + 1 },
  }));
  console.log("quickjs twelve-widget page (agent-home): reuse, 12 x render median ms, 1 x renderMany median ms");
  for (const reuse of ["none", "package"] as const) {
    const runner = await quickjsRunner({ reuse });
    const page = async (batch: boolean) => {
      const start = performance.now();
      const results = batch
        ? await runner.renderMany(jobs)
        : await Promise.all(jobs.map((job) => runner.render(job.pkg, job.inputs, job.options)));
      const ms = performance.now() - start;
      assert(
        results.every((result) => result.ok),
        "page render failed",
      );
      return ms;
    };
    const times = { render: [] as number[], renderMany: [] as number[] };
    await page(false);
    await page(true);
    for (let i = 0; i < 7; i++) {
      times.render.push(await page(false));
      times.renderMany.push(await page(true));
    }
    runner.close();
    const figure = { render: median(times.render), renderMany: median(times.renderMany) };
    pages[reuse] = figure;
    metric(`runner.quickjs.${reuse}.page12.renderMs`, figure.render);
    metric(`runner.quickjs.${reuse}.page12.renderManyMs`, figure.renderMany);
    console.log(
      `  ${reuse.padEnd(8)} ${figure.render.toFixed(1).padStart(8)} ${figure.renderMany.toFixed(1).padStart(8)}`,
    );
  }
}

// Plan 050 T7: throughput. N renders started together on one runner, renders per second at `concurrency` 1, 4 and
// 16, on a frozen install. Wall time: reported, and gated only as a ratio (4 children at least twice 1) on a host with
// 8 or more logical CPUs. One warm-up round of 2 x concurrency renders first, so every child has started.
const THROUGHPUT_RENDERS = 48;
const throughput: Record<string, number> = {};
console.log(
  `quickjs throughput (${THROUGHPUT_RENDERS} renders started together): reuse, surface, renders/s at concurrency 1, 4, 16`,
);
for (const reuse of ["none", "package"] as const)
  for (const [surface, pkg, inputs] of [
    ["smallest", smallest, smallInputs],
    ["agent-home", agentHome, homeInputs],
  ] as const) {
    const line: string[] = [];
    for (const concurrency of [1, 4, 16]) {
      const runner = await quickjsRunner({ reuse, concurrency });
      const round = async (count: number) => {
        const results = await Promise.all(
          Array.from({ length: count }, () => runner.render(pkg, inputs as never, frozenInstall)),
        );
        const failed = results.find((result) => !result.ok);
        assert(!failed, `throughput render failed: ${JSON.stringify(failed)}`);
      };
      await round(2 * concurrency);
      const start = performance.now();
      await round(THROUGHPUT_RENDERS);
      const perSecond = THROUGHPUT_RENDERS / ((performance.now() - start) / 1000);
      runner.close();
      throughput[`${reuse}.${surface}.${concurrency}`] = perSecond;
      metric(`runner.quickjs.${reuse}.${surface}.concurrency${concurrency}.rendersPerSecond`, perSecond);
      line.push(perSecond.toFixed(1).padStart(8));
    }
    console.log(`  ${reuse.padEnd(8)} ${surface.padEnd(10)} ${line.join(" ")}`);
  }

// Plan 033 T9: inProcessRunner warm overhead over direct `render()` in CPU time (budget <= 0.1 ms/render).
let inProcessOverhead = 0;
{
  const runner = inProcessRunner();
  const loaded = await loadModule(smallest.code as string, smallest.hash);
  if (typeof loaded.default !== "function") throw new Error("Expected a widget");
  const entry = loaded.default as (props: unknown) => unknown;
  const validator = compileValidator({ ...options, manifest: smallest.manifest });
  for (let i = 0; i < 50; i++) {
    const d = render((props) => entry(props) as never, smallInputs, { ...options, validator });
    assert(d.ok, "direct render failed");
    const r = await runner.render(smallest, smallInputs as never, options);
    assert(r.ok, "inProcessRunner render failed");
  }
  const diffs: number[] = [];
  const cpuMs = async (fn: () => Promise<void> | void) => {
    const start = process.cpuUsage();
    await fn();
    const used = process.cpuUsage(start);
    return (used.user + used.system) / 1000;
  };
  for (let batch = 0; batch < 3; batch++) {
    let direct = 0;
    let throughRunner = 0;
    for (let i = 0; i < 50; i++) {
      const runDirect = async () => {
        direct += await cpuMs(() => {
          const d = render((props) => entry(props) as never, smallInputs, { ...options, validator });
          assert(d.ok, "direct render failed");
        });
      };
      const runRunner = async () => {
        throughRunner += await cpuMs(async () => {
          const r = await runner.render(smallest, smallInputs as never, options);
          assert(r.ok, "inProcessRunner render failed");
        });
      };
      if (i % 2 === 0) {
        await runDirect();
        await runRunner();
      } else {
        await runRunner();
        await runDirect();
      }
    }
    diffs.push((throughRunner - direct) / 50);
  }
  diffs.sort((a, b) => a - b);
  inProcessOverhead = diffs[1] ?? 0;
  metric("runner.inProcess.overheadCpuMs", inProcessOverhead);
  console.log(`inProcess warm median CPU overhead: ${inProcessOverhead.toFixed(4)} ms/render (budget <= 0.1 ms)`);
}

const get = (key: string) => figures[key] as { median: number };
budget(
  inProcessOverhead <= 0.1,
  `inProcess warm median CPU overhead ${inProcessOverhead.toFixed(4)} ms exceeds 0.1 ms`,
  "cpu",
);
budget(
  get("quickjsNone.agent-home").median <= 110,
  `quickjs none agent-home ${get("quickjsNone.agent-home").median.toFixed(1)} ms exceeds 110 ms`,
  "wall",
);
budget(
  get("quickjsNone.smallest").median <= 60,
  `quickjs none smallest ${get("quickjsNone.smallest").median.toFixed(1)} ms exceeds 60 ms`,
  "wall",
);
budget(
  get("quickjsPackage.agent-home").median <= 50,
  `quickjs package agent-home ${get("quickjsPackage.agent-home").median.toFixed(1)} ms exceeds 50 ms`,
  "wall",
);
budget(
  get("quickjsPackage.smallest").median <= 4,
  `quickjs package smallest ${get("quickjsPackage.smallest").median.toFixed(1)} ms exceeds 4 ms`,
  "wall",
);
budget(coldStart <= 60, `quickjs child cold start ${coldStart.toFixed(1)} ms exceeds 60 ms`, "wall");
budget(recovery <= 300, `quickjs recovery ${recovery.toFixed(1)} ms exceeds 300 ms`, "wall");
budget(
  (behindHold[2] as number) < HOLD_MS,
  `quickjs second render while one is held at concurrency 2: ${behindHold[2]?.toFixed(1)} ms is not under ${HOLD_MS} ms`,
  "wall",
);
for (const [reuse, figure] of Object.entries(pages))
  budget(
    figure.renderMany <= figure.render,
    `quickjs ${reuse} twelve-widget page: renderMany ${figure.renderMany.toFixed(1)} ms is slower than 12 x render ${figure.render.toFixed(1)} ms`,
    "wall",
  );
// A `reuse: "package"` render of `smallest` is about 2 ms, mostly the host's own work on its one thread, so more
// children cannot double it (1.9 to 2.2 times measured): it is reported, not gated.
const scaling = [
  ["none", "smallest"],
  ["none", "agent-home"],
  ["package", "agent-home"],
] as const;
for (const [reuse, surface] of [...scaling, ["package", "smallest"] as const])
  metric(
    `runner.quickjs.${reuse}.${surface}.concurrency4Over1`,
    (throughput[`${reuse}.${surface}.4`] as number) / (throughput[`${reuse}.${surface}.1`] as number),
  );
if (cpus().length >= 8)
  for (const [reuse, surface] of scaling) {
    const scale = (throughput[`${reuse}.${surface}.4`] as number) / (throughput[`${reuse}.${surface}.1`] as number);
    budget(
      scale >= 2,
      `quickjs ${reuse} ${surface} throughput at concurrency 4 is ${scale.toFixed(2)} times concurrency 1, under 2`,
      "ratio",
    );
  }
else console.log(`quickjs throughput scaling not gated: ${cpus().length} logical CPUs, under 8`);

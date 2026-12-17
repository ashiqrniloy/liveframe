#!/usr/bin/env bun
/**
 * The benchmark stages and their runner (plan 049 Task 2). `bun run bench` runs every stage in its own process, even
 * after an earlier one fails, prints one line per stage with its exit code, and exits 1 if any stage did.
 * `scripts/bench-quiet.ts` reads the same list.
 *
 *   bun scripts/bench.ts [--only a,b]   names without `.bench.ts`
 *
 * Which budgets fail a stage is decided in `bench/metrics.ts` (`budget()` and its class).
 */

/** One stage: a bench file and the arguments it runs with; `name` tells apart two stages of one file. */
export type Stage = { readonly file: string; readonly args?: readonly string[]; readonly name?: string };

export const stages: readonly Stage[] = [
  { file: "bench/validator.bench.ts" },
  { file: "bench/patched.bench.ts" },
  { file: "bench/render.bench.ts" },
  { file: "bench/css.bench.ts" },
  { file: "bench/streaming.bench.ts" },
  { file: "bench/motion.bench.ts" },
  { file: "bench/dom.bench.ts" },
  { file: "bench/template.bench.ts" },
  { file: "bench/stream-elements.bench.ts" },
  { file: "bench/stream-loop.bench.ts" },
  { file: "bench/stream-e2e.bench.ts" },
  { file: "bench/host.bench.ts" },
  { file: "bench/pack-libraries.bench.ts" },
  { file: "bench/hash.bench.ts" },
  { file: "bench/selection.bench.ts" },
  { file: "bench/runner.bench.ts" },
  { file: "bench/a2ui.bench.ts" },
  { file: "bench/starter-content.bench.ts" },
  // Added by plan 049 Task 2; earlier stages keep their order.
  { file: "bench/store-load.bench.ts" },
  { file: "bench/format-install.bench.ts" },
  { file: "bench/authoring.bench.ts" },
  // Added by plan 049 Task 4: the server-side rows at adopter scale.
  { file: "bench/scale.bench.ts" },
  // Added by plan 049 Task 5: the browser side at adopter scale, and hydration on the production build.
  { file: "bench/page.bench.ts" },
  { file: "bench/streaming.bench.ts", args: ["--production"], name: "streaming-production" },
  // Added by plan 049 Task 9a: the motion and `/dom` budgets are evaluated only on the production build.
  { file: "bench/motion.bench.ts", args: ["--production"], name: "motion-production" },
  { file: "bench/dom.bench.ts", args: ["--production"], name: "dom-production" },
  // Added by plan 050 Task 7: the kit's own cost, with no sandbox.
  { file: "bench/runner-kit.bench.ts" },
  // Added by plan 051 Task 8: the page path of a handle; the check of one page is gated, scroll latency recorded.
  { file: "bench/resource-scroll.bench.ts" },
  // Added by plan 057 Task 1: the client renderer's cost, in Bun (the core) and in Chromium (beside hand-written React).
  { file: "bench/surface-core.bench.ts" },
  { file: "bench/surface-cost.bench.ts" },
];

/** Bench files that are not stages, with the reason. */
export const excluded: Readonly<Record<string, string>> = {
  "bench/css-csp.bench.ts":
    "plan 048 Task 12's strict-CSP evaluation prototype (plans/evidence/048-strict-csp-evaluation.md): it gates nothing and drives three browsers",
};

/** The command that runs a stage. */
export const command = (stage: Stage): string[] => [
  process.execPath,
  "--conditions",
  "liveframe:source",
  stage.file,
  ...(stage.args ?? []),
];

/** A stage's name for `--only`: the file name without `.bench.ts`. */
export const stageName = (stage: Stage): string =>
  stage.name ?? stage.file.replace(/^.*\//, "").replace(/\.bench\.ts$/, "");

/** A stage as a record names it: the file and its arguments. */
export const stageLabel = (stage: Stage): string => [stage.file, ...(stage.args ?? [])].join(" ");

/** The stages `--only a,b` selects; all of them without it. A name that matches no stage is an error. */
export function select(only: readonly string[], from: readonly Stage[] = stages): Stage[] {
  const unknown = only.filter((name) => !from.some((stage) => stageName(stage) === name));
  if (unknown.length > 0) throw new Error(`no bench stage named ${unknown.join(", ")}`);
  return from.filter((stage) => only.length === 0 || only.includes(stageName(stage)));
}

/** Runs each stage in turn, output passed through; returns every exit code, in order. */
export async function runStages(
  list: readonly Stage[],
  run: (stage: Stage) => Promise<number> = async (stage) =>
    Bun.spawn(command(stage), { stdout: "inherit", stderr: "inherit" }).exited,
): Promise<{ stage: Stage; exit: number; seconds: number }[]> {
  const results: { stage: Stage; exit: number; seconds: number }[] = [];
  for (const stage of list) {
    const start = performance.now();
    console.error(`[bench] ${stageLabel(stage)}`);
    const exit = await run(stage);
    results.push({ stage, exit, seconds: (performance.now() - start) / 1000 });
  }
  return results;
}

if (import.meta.main) {
  const flag = process.argv.indexOf("--only");
  const only = flag >= 0 ? (process.argv[flag + 1] ?? "").split(",").filter(Boolean) : [];
  const results = await runStages(select(only));
  console.error("\n[bench] stage exit codes");
  for (const { stage, exit, seconds } of results)
    console.error(
      `[bench] ${exit === 0 ? "ok  " : "FAIL"} exit ${exit}  ${seconds.toFixed(0).padStart(4)} s  ${stageLabel(stage)}`,
    );
  const failed = results.filter((result) => result.exit !== 0).length;
  console.error(`[bench] ${failed === 0 ? "every stage passed" : `${failed} of ${results.length} stages failed`}`);
  process.exit(failed === 0 ? 0 : 1);
}

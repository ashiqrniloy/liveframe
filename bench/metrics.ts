import { strict as assert } from "node:assert";
import { writeFileSync } from "node:fs";

const flag = Bun.argv.indexOf("--json");
const file = flag >= 0 ? Bun.argv[flag + 1] : undefined;
if (flag >= 0 && !file) throw new Error("--json needs a file path");

/** True under `--json <file>`: the figures are also written there, and a missed budget is reported, not thrown. */
export const jsonMode = file !== undefined;

const metrics: Record<string, number> = {};

/** Records one printed figure under a stable key; a no-op unless `--json` was given. */
export function metric(name: string, value: number): void {
  metrics[name] = value;
}

/**
 * Runs `run` `iterations` times; returns wall and process-CPU milliseconds per iteration. CPU time counts only
 * the cycles this process ran, so a busy host moves it far less than wall time (`bench/ab.ts` gates on it).
 */
export function timed(run: (i: number) => unknown, iterations: number): { wallMs: number; cpuMs: number } {
  const cpu = process.cpuUsage();
  const start = performance.now();
  for (let i = 0; i < iterations; i++) run(i);
  const wallMs = performance.now() - start;
  const used = process.cpuUsage(cpu);
  return { wallMs: wallMs / iterations, cpuMs: (used.user + used.system) / 1_000 / iterations };
}

/**
 * What a budget's figure is, which decides when a miss fails the stage (decision 2026-12-03, the two-class rule):
 * - `cpu`: process CPU time; `count`: a count, a byte size or memory growth. Both are enforced on every host.
 * - `wall`: wall time, including browser frame times; `ratio`: a ratio of two timings with a thin margin. A miss is
 *   only printed: `scripts/bench-quiet.ts` judges it in the recorded run, against the last release on the same host
 *   (decision 2026-12-04).
 */
export type BudgetClass = "cpu" | "count" | "wall" | "ratio";

/** The line a missed budget prints first; `scripts/bench-quiet.ts` reads the class from it. */
export const missPrefix = "budget missed";

/** Under `--json`, the line a met budget prints, so the recorded run's comparison sees which budgets a run reached. */
export const metPrefix = "budget met";

/**
 * A budget: a `cpu` or `count` miss throws; a `wall` or `ratio` miss is printed and the stage goes on. Under `--json`
 * every miss only reports, so `bench/ab.ts` and the recorded run's comparison still get every figure.
 */
export function budget(ok: boolean, message: string, kind: BudgetClass): void {
  if (ok) {
    if (jsonMode) console.error(`${metPrefix} (${kind}): ${message}`);
    return;
  }
  console.error(`${missPrefix} (${kind}): ${message}`);
  if ((kind === "cpu" || kind === "count") && !jsonMode) assert.fail(message);
}

// A synchronous exit handler writes the file even when a later gate throws.
if (file) process.on("exit", () => writeFileSync(file, `${JSON.stringify(metrics, null, 2)}\n`));

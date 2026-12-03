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
 * - `wall`: wall time, including browser frame times; `ratio`: a ratio of two timings with a thin margin. Both are
 *   enforced only when `LIVEFRAME_BENCH_ENFORCE_WALL=1`, which `scripts/bench-quiet.ts` sets for the recorded run;
 *   elsewhere a miss is printed with `not enforced`.
 */
export type BudgetClass = "cpu" | "count" | "wall" | "ratio";

/** The line a missed budget prints first; `scripts/bench-quiet.ts` reads the class from it. */
export const missPrefix = "budget missed";

/** A budget: a miss throws when its class is enforced, and only reports under `--json` so `bench/ab.ts` still gets every figure. */
export function budget(ok: boolean, message: string, kind: BudgetClass): void {
  if (ok) return;
  const enforced = kind === "cpu" || kind === "count" || process.env.LIVEFRAME_BENCH_ENFORCE_WALL === "1";
  console.error(`${missPrefix} (${kind}${enforced ? "" : ", not enforced"}): ${message}`);
  if (enforced && !jsonMode) assert.fail(message);
}

// A synchronous exit handler writes the file even when a later gate throws.
if (file) process.on("exit", () => writeFileSync(file, `${JSON.stringify(metrics, null, 2)}\n`));

import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAP_ROWS, queueNodes, queueTree, queueValidator, slowStore } from "../../bench/fixtures/scale.ts";
import { budget } from "../../bench/metrics.ts";
import { excluded, runStages, select, stageName, stages } from "../../scripts/bench.ts";
import { foreignCores, judge, softMisses, verdict } from "../../scripts/bench-quiet.ts";
import { memoryStore } from "../store/index.ts";
import { DEFAULT_LIMITS } from "../validate/tree.ts";

// Plan 049 Task 2: the stage runner and the two-class budget rule (decision 2026-12-03).
const root = new URL("../../", import.meta.url).pathname;

test("bench_runner_runs_every_stage_after_a_failure", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lf-bench-runner-"));
  try {
    const marker = join(dir, "second-ran");
    writeFileSync(join(dir, "first.bench.ts"), "process.exit(1);\n");
    writeFileSync(join(dir, "second.bench.ts"), `await Bun.write(${JSON.stringify(marker)}, "yes");\n`);
    const results = await runStages(
      [{ file: join(dir, "first.bench.ts") }, { file: join(dir, "second.bench.ts") }],
      (stage) => Bun.spawn([process.execPath, stage.file], { stdout: "ignore", stderr: "ignore" }).exited,
    );
    expect(results.map((result) => result.exit)).toEqual([1, 0]);
    expect(readFileSync(marker, "utf8")).toBe("yes");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bench_script_exits_non_zero_when_a_stage_fails", () => {
  // `--only` with an unknown name is refused before any stage runs, so this checks the exit path cheaply.
  const run = Bun.spawnSync([process.execPath, "scripts/bench.ts", "--only", "no-such-stage"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(run.exitCode).not.toBe(0);
  expect(run.stderr.toString()).toContain("no bench stage named no-such-stage");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  expect(pkg.scripts.bench).toBe("bun scripts/bench.ts");
});

test("cpu_and_count_budgets_always_throw", () => {
  expect(() => budget(false, "cpu figure over its limit", "cpu")).toThrow("cpu figure over its limit");
  expect(() => budget(false, "count over its limit", "count")).toThrow("count over its limit");
  expect(() => budget(true, "met", "cpu")).not.toThrow();
});

// Decision 2026-12-04: a stage reaches every budget; the recorded run judges `wall` and `ratio` misses.
test("wall_and_ratio_budgets_are_reported_not_thrown", () => {
  expect(() => budget(false, "wall figure over its limit", "wall")).not.toThrow();
  expect(() => budget(false, "ratio over its limit", "ratio")).not.toThrow();
});

test("every_bench_file_is_a_stage_or_listed_as_excluded", () => {
  const files = readdirSync(join(root, "bench"))
    .filter((name) => name.endsWith(".bench.ts"))
    .map((name) => `bench/${name}`)
    .sort();
  // A file may run as more than one stage (streaming, also with `--production`); each stage has its own name.
  const staged = [...new Set(stages.map((stage) => stage.file))];
  const names = stages.map(stageName);
  expect(new Set(names).size).toBe(names.length);
  for (const file of files) {
    expect(staged.includes(file) !== file in excluded, `${file} must be a stage or excluded, not both`).toBe(true);
  }
  expect([...staged, ...Object.keys(excluded)].sort()).toEqual(files);
  expect(select(["streaming-production"])).toEqual([
    { file: "bench/streaming.bench.ts", args: ["--production"], name: "streaming-production" },
  ]);
  expect(select(["validator", "host"]).map((stage) => stage.file)).toEqual([
    "bench/validator.bench.ts",
    "bench/host.bench.ts",
  ]);
});

// Plan 049 Task 9a: a budget evaluated only under `--production` gates nothing unless a stage passes the flag.
test("every_production_gated_budget_has_a_production_stage", () => {
  const guarded = readdirSync(join(root, "bench"))
    .filter((name) => name.endsWith(".bench.ts"))
    .map((name) => `bench/${name}`)
    .filter((file) => /if \([^)]*\bproduction\b[^)]*\)\s*\{?\s*budget\(/.test(readFileSync(join(root, file), "utf8")));
  expect(guarded.sort()).toEqual(["bench/dom.bench.ts", "bench/motion.bench.ts", "bench/streaming.bench.ts"]);
  for (const file of guarded)
    expect(
      stages.some((stage) => stage.file === file && stage.args?.includes("--production")),
      `${file} gates a budget under --production but no stage passes it`,
    ).toBe(true);
});

// Plan 049 Task 10: on the hosted runner, `store-load` and `authoring` ended before the first tree read, so their
// own CPU counted as foreign and they could never qualify.
test("a_stage_shorter_than_one_tree_read_counts_its_own_cpu", () => {
  const child = { cpuTime: { user: 150_000, system: 50_000 } }; // 0.2 s of the stage's own CPU = 20 ticks
  expect(foreignCores(22, 0, child, 0.2)).toBeCloseTo(0.1);
  expect(foreignCores(22, 0, undefined, 0.2)).toBeCloseTo(1.1);
  expect(foreignCores(22, 0, { cpuTime: { user: 150_000n, system: 50_000n } }, 0.2)).toBeCloseTo(0.1); // Bun's runtime type
  expect(foreignCores(400, 300, child, 2)).toBeCloseTo(0.5); // a longer tree read wins over the child alone
});

test("a_run_that_does_not_qualify_is_retried_only_for_load_sensitive_misses", () => {
  const wallMiss = "budget missed (wall): frame 17.20 ms over 16.67 ms";
  const cpuMiss = "budget missed (cpu): render over 20 ms";
  expect(verdict({ exit: 0, qualifies: true, output: "" })).toBe("pass");
  // Decision 2026-12-04: a wall miss no longer exits non-zero; a qualifying run with one is compared.
  expect(verdict({ exit: 0, qualifies: true, output: wallMiss })).toBe("compare");
  expect(verdict({ exit: 0, qualifies: false, output: "" })).toBe("retry");
  expect(verdict({ exit: 0, qualifies: false, output: wallMiss })).toBe("retry");
  expect(verdict({ exit: 1, qualifies: false, output: cpuMiss })).toBe("fail");
  // A failed correctness check prints no miss line: load cannot cause it.
  expect(verdict({ exit: 1, qualifies: false, output: "AssertionError: the patch must be accepted" })).toBe("fail");
});

// Decision 2026-12-04: a missed wall or ratio budget fails only when the head misses it more often than the base.
test("a_missed_wall_budget_fails_only_when_the_head_misses_it_more_often_than_the_base", () => {
  const miss = (ms: string) => `budget missed (wall): agent-home: ${ms} µs/node exceeds 1.5 µs/node`;
  const [key] = softMisses(miss("1.655"));
  expect(key).toBe("agent-home: # µs/node exceeds # µs/node");
  expect(softMisses(`${miss("1.7")}\nbudget missed (cpu): over 2 ms\n${miss("1.8")}`)).toEqual([key as string]);
  const keys = [key as string];
  // Under `--json` a met budget prints a line too, which is how a base run shows it reached the budget.
  const met = "budget met (wall): agent-home: 1.4 µs/node exceeds 1.5 µs/node";
  expect(judge(keys, [miss("1.6"), "", miss("1.7")], [miss("1.6"), miss("1.7"), met])[0]?.regression).toBe(false);
  expect(judge(keys, [miss("1.6"), miss("1.7"), ""], [miss("1.6"), met, met])[0]?.regression).toBe(true);
  // A base run that never reached the budget (it stopped earlier, or the row is newer than the base): the head's own
  // runs decide, and most of them must miss it.
  expect(judge(keys, [miss("1.6"), "", ""], [met, met, "TypeError"])[0]).toEqual({
    key: key as string,
    head: 1,
    base: undefined,
    regression: false,
  });
  expect(judge(keys, [miss("1.6"), miss("1.7"), ""], ["TypeError"])[0]?.regression).toBe(true);
  // Without a base, the one recorded run decides: a miss fails.
  expect(judge(keys, [miss("1.6")], [])[0]?.regression).toBe(true);
  expect(judge(keys, [miss("1.6"), "", ""], [met, miss("1.6"), met])[0]?.regression).toBe(false);
});

test("ci_enforces_the_bench_step", () => {
  const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
  const step = ci.slice(ci.indexOf("run: bun run bench"));
  expect(step.split(/\n\s+- /)[0]).not.toContain("continue-on-error");
  expect(ci).not.toMatch(/LIVEFRAME_BENCH_ENFORCE_WALL/);
});

// Decision 2026-12-04: the recorded run happens on a GitHub-hosted runner, dispatched by hand.
test("the_recorded_run_is_dispatched_on_a_hosted_runner", () => {
  const bench = readFileSync(join(root, ".github/workflows/bench.yml"), "utf8");
  expect(bench).toMatch(/on:\n\s+workflow_dispatch:/);
  expect(bench).toMatch(/runs-on: ubuntu-latest/);
  expect(bench).toMatch(/run: bun scripts\/bench-quiet\.ts --base "\$BASE" --out /);
  expect(bench).toMatch(/default: "v0\.5\.0"/);
  expect(bench).not.toContain("continue-on-error");
});

// Plan 060 Task 5: the A/B can gate named rows and prints the verdict's own exit code; publishing has time for the suite.
test("bench_and_publish_workflows_name_this_release_line", () => {
  const bench = readFileSync(join(root, ".github/workflows/bench.yml"), "utf8");
  const ab = bench.slice(bench.indexOf("\n  ab:"));
  expect(bench).toMatch(/\n {6}ab_args:\n/);
  expect(ab).toMatch(/ARGS: \$\{\{ inputs\.ab_args \}\}\n/);
  expect(ab).toMatch(/\n\s+shell: bash\n\s+run: \|\n/);
  expect(ab).toMatch(/bun bench\/ab\.ts "\$BASE" "\$file" --runs 5 \$ARGS 2>&1 \| tee/);
  // An input is only ever read from the environment, never pasted into a script.
  expect(ab.slice(ab.indexOf("run: |"), ab.indexOf("name: bench-ab"))).not.toMatch(/\$\{\{/);
  const publish = readFileSync(join(root, ".github/workflows/publish.yml"), "utf8");
  expect(publish).toMatch(/\n {4}timeout-minutes: 120\n/);
});

// Plan 049 Task 14b: the A/B job can run browser stages and QuickJS rows, so both sides need browsers and a build.
test("ab_job_installs_browsers_and_builds_both_sides", () => {
  const bench = readFileSync(join(root, ".github/workflows/bench.yml"), "utf8");
  const ab = bench.slice(bench.indexOf("\n  ab:"));
  expect(ab).toMatch(
    /run: bunx playwright install --with-deps chromium webkit firefox\n\s+- run: bun run build\n\s+- name: A\/B/,
  );
  const driver = readFileSync(join(root, "bench/ab.ts"), "utf8");
  expect(driver).toMatch(
    /must\(\["bun", "install", "--frozen-lockfile"\], base\);\n[^\n]*\n\s+await must\(\["bun", "run", "build"\], base\);/,
  );
});

// Plan 049 Task 6: the `platforms` job keeps macOS and Windows and runs each companion package's tests and gate.
test("ci_runs_the_companion_packages_on_three_platforms", () => {
  const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
  expect(ci).toMatch(/runs-on: ubuntu-latest/);
  const job = ci.slice(ci.indexOf("\n  platforms:"));
  expect(job).toMatch(/os: \[macos-latest, windows-latest\]/);
  expect(job).toMatch(/runs-on: \$\{\{ matrix\.os \}\}/);
  expect(job).not.toContain("continue-on-error");
  for (const name of ["runner-quickjs", "starter", "a2ui"]) {
    expect(job).toMatch(new RegExp(`bun test [^\\n]*packages/${name}\\b`));
    expect(job).toContain(`archive-gate.ts --dir packages/${name}\n`);
  }
});

// Plan 056 Task 2: the whole suite runs in every engine, sharded over parallel jobs that each keep a limit.
test("ci_runs_every_shard_of_the_suite_in_every_engine", () => {
  const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
  const job = ci.slice(ci.indexOf("\n  tests:"), ci.indexOf("\n  platforms:"));
  expect(job).toMatch(/browser: \[chromium, webkit, firefox\]/);
  const shards = Number(/bun run test --shard=\$\{\{ matrix\.shard \}\}\/(\d+)\n/.exec(job)?.[1]);
  expect(job).toContain(`shard: [${Array.from({ length: shards }, (_, i) => i + 1).join(", ")}]`);
  expect(job).toMatch(/run: LIVEFRAME_BROWSER=\$\{\{ matrix\.browser \}\} bun run test --shard/);
  expect(job).toMatch(/timeout-minutes: \d+/);
  expect(job).not.toContain("continue-on-error");
});

// Plan 049 Task 3: every row budgeted in plan 034's baseline §4 is gated in `bench/host.bench.ts` at its confirmed limit.
test("host_bench_gates_every_budgeted_row", () => {
  const baseline = readFileSync(join(root, "plans/evidence/034-baseline.md"), "utf8");
  const section = baseline.slice(baseline.indexOf("## 4."), baseline.indexOf("## 5."));
  const budgeted = [...section.matchAll(/\| `(code_[a-z_]+)` \|.*\*\*≤ ([\d.]+) ms\*\*/g)].map(([, name, limit]) => [
    name,
    Number(limit),
  ]);
  const bench = readFileSync(join(root, "bench/host.bench.ts"), "utf8");
  const table = bench.slice(
    bench.indexOf("const pipelineRows"),
    bench.indexOf("];", bench.indexOf("const pipelineRows")),
  );
  const gated = [...table.matchAll(/\["(code_[a-z_]+)", \w+, ([\d.]+)\]/g)].map(([, name, limit]) => [
    name,
    Number(limit),
  ]);
  expect(budgeted).toHaveLength(20);
  expect(gated).toEqual(budgeted);
  expect(bench).toMatch(
    /for \(const \[name, measured, limit\] of pipelineRows\) \{\s+budget\(measured <= limit,[^;]+"cpu"\)/,
  );
});

test("scale_tree_is_deterministic_and_valid_at_the_cap", () => {
  const nodes = queueNodes(CAP_ROWS);
  expect(nodes).toBeLessThanOrEqual(DEFAULT_LIMITS.nodes);
  expect(nodes).toBeGreaterThan(DEFAULT_LIMITS.nodes - 100);
  const result = queueValidator().validateTree(queueTree(CAP_ROWS));
  expect(result.ok).toBe(true);
  expect(JSON.stringify(queueTree(CAP_ROWS))).toBe(JSON.stringify(queueTree(CAP_ROWS)));
  const count = (node: { children?: readonly unknown[] }): number =>
    1 + (node.children ?? []).reduce<number>((n, child) => n + count(child as never), 0);
  expect(count(queueTree(CAP_ROWS).root)).toBe(nodes);
});

test("scale_tree_one_over_the_cap_is_refused", () => {
  expect(queueNodes(CAP_ROWS + 1)).toBe(DEFAULT_LIMITS.nodes + 1);
  const result = queueValidator().validateTree(queueTree(CAP_ROWS + 1));
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.errors.map((error) => error.kind)).toContain("limit-exceeded");
});

test("slow_store_counts_every_call", async () => {
  const inner = memoryStore();
  const methods = Object.keys(inner).filter((name) => typeof inner[name as keyof typeof inner] === "function");
  // Every Store method the reference store has, optional ones included (plan 045's `load`, `claimIntent`, …).
  expect(methods).toEqual(expect.arrayContaining(["load", "claimIntent", "putStateIf", "getPlacement"]));
  const slow = slowStore(inner, 0);
  for (const name of methods) expect(slow[name as keyof typeof slow]).not.toBe(inner[name as keyof typeof inner]);
  // Called together, every method is counted, and the overlapping calls share one round.
  await Promise.allSettled(
    methods.map((name) => (slow[name as keyof typeof slow] as (...args: unknown[]) => Promise<unknown>)()),
  );
  expect(slow.calls()).toBe(methods.length);
  expect(slow.rounds()).toBe(1);
  // Called in sequence, each call is its own round.
  slow.reset();
  await slow.getPlacement("a");
  await slow.getPlacement("b");
  expect([slow.calls(), slow.rounds()]).toEqual([2, 2]);
});

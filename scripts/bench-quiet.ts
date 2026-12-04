#!/usr/bin/env bun
/**
 * The recorded benchmark run (decisions 2026-12-03, the two-class rule, and 2026-12-04, a hosted runner judged
 * against the last release).
 *
 * Runs every stage of `scripts/bench.ts` in its own process. `cpu` and `count` budgets fail the stage in every run.
 * `wall` and `ratio` misses are printed by the stage and judged here, and only on a run that qualifies: the
 * processes outside the stage's own process tree used at most `--max-foreign` cores on average over the stage. The tree is the stage's process and every descendant, browsers included, read
 * from `/proc` every 250 ms; a descendant that starts and exits between two reads counts as outside, which can only
 * make a run harder to qualify.
 *
 * A non-zero exit (a `cpu` or `count` miss, or a failed check that is not a budget) fails the stage, qualifying or
 * not. A run that does not qualify is otherwise repeated, up to `--retries` more times. A qualifying run with no
 * `wall` or `ratio` miss passes. A qualifying run with one is compared against `--base` on the same host: the stage
 * runs three more times on the head and three on the base, interleaved, and a missed budget fails only if the head
 * misses it more often than the base. When the base does not reach the budget (it is newer than the base), the head's
 * own runs decide: it fails if most of them miss it. Without `--base`, a miss fails. A clean
 * pass is one passing run per stage.
 *
 *   bun scripts/bench-quiet.ts --out plans/evidence/049-bench.md
 *     --max-foreign 1.0   cores the other processes may use during a stage (default 1.0)
 *     --retries 3         re-runs of a stage that did not qualify (default 3)
 *     --interval 5        seconds between periodic samples (default 5)
 *     --wait 600          seconds to wait for the host to qualify before the first stage (default 600)
 *     --only a,b          run only these stages (names without `.bench.ts`), for a smoke test
 *     --base v0.4.1       the last release, checked out once into a worktree when a miss needs it (default: none)
 *
 * Linux only: it reads `/proc`. Exit status: 0 when every stage passed on a qualifying run; 1 when a stage failed
 * (final); 2 when the host never qualified before the first stage; 3 when no stage failed but some stage never
 * qualified (the record proves nothing for it).
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { metPrefix, missPrefix } from "../bench/metrics.ts";
import { command, type Stage, select, stageLabel } from "./bench.ts";

/** Clock ticks per second of `/proc/stat` and `/proc/<pid>/stat` (USER_HZ, 100 on Linux). */
const HZ = 100;

/**
 * The `wall` and `ratio` budgets a stage's output reports as missed (or, with `met`, as met: printed under `--json`
 * only). Figures are masked, so one budget reads the same in every run and on both sides of a comparison, which run
 * the same bench code.
 */
export function softMisses(output: string, prefix: string = missPrefix): string[] {
  const pattern = new RegExp(`^${prefix} \\((?:wall|ratio)\\): (.*)$`, "gm");
  return [
    ...new Set([...output.matchAll(pattern)].map((match) => (match[1] as string).replace(/\d+(?:\.\d+)?/g, "#"))),
  ];
}

/**
 * What one run of a stage decides: `pass` and `fail` are final; `retry` means the run did not qualify and proves
 * nothing either way; `compare` means a qualifying run missed a `wall` or `ratio` budget.
 */
export function verdict(run: {
  exit: number;
  qualifies: boolean;
  output: string;
}): "pass" | "fail" | "retry" | "compare" {
  if (run.exit !== 0) return "fail";
  if (!run.qualifies) return "retry";
  return softMisses(run.output).length > 0 ? "compare" : "pass";
}

export type Compared = { key: string; head: number; base: number | undefined; regression: boolean };

/**
 * Decision 2026-12-04: each missed budget is a regression when the head runs missed it more often than the base
 * runs did. When a base run did not reach the budget (the base cannot run that part of the stage), the base count is
 * undefined and the head's runs alone decide: a regression when most of them missed it (decision 2026-12-04, 03:53).
 */
export function judge(keys: readonly string[], head: readonly string[], base: readonly string[]): Compared[] {
  const count = (outputs: readonly string[], key: string) => outputs.filter((o) => softMisses(o).includes(key)).length;
  const reached = (o: string, key: string) => softMisses(o).includes(key) || softMisses(o, metPrefix).includes(key);
  return keys.map((key) => {
    const h = count(head, key);
    const b = base.length > 0 && base.every((o) => reached(o, key)) ? count(base, key) : undefined;
    return { key, head: h, base: b, regression: b === undefined ? h * 2 > head.length : h > b };
  });
}

/** Busy and total jiffies of the whole host (busy: everything but idle and iowait). */
function hostTimes(): { busy: number; total: number } {
  const f = (readFileSync("/proc/stat", "utf8").split("\n")[0] as string).split(/\s+/).slice(1, 9).map(Number);
  const [user, nice, system, idle, iowait, irq, softirq, steal] = f as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const busy = user + nice + system + irq + softirq + steal;
  return { busy, total: busy + idle + iowait };
}

/** Every live process: parent, own CPU (utime + stime, children excluded) and start time, keyed by pid. */
function processes(): Map<number, { ppid: number; ticks: number; start: string }> {
  const all = new Map<number, { ppid: number; ticks: number; start: string }>();
  for (const name of readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    let text: string;
    try {
      text = readFileSync(`/proc/${name}/stat`, "utf8");
    } catch {
      continue; // exited between the listing and the read
    }
    // Fields after the parenthesised command name, which may itself hold spaces: state is [0], ppid [1],
    // utime [11], stime [12], starttime [19].
    const fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
    all.set(Number(name), {
      ppid: Number(fields[1]),
      ticks: Number(fields[11]) + Number(fields[12]),
      start: fields[19] as string,
    });
  }
  return all;
}

/** Tracks the CPU a process tree uses: each member's last-read own time, members that exited included. */
function treeTracker(root: number) {
  const seen = new Map<string, number>();
  const read = () => {
    const all = processes();
    const children = new Map<number, number[]>();
    for (const [pid, { ppid }] of all) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
    const queue = [root];
    while (queue.length > 0) {
      const pid = queue.pop() as number;
      const proc = all.get(pid);
      if (proc) seen.set(`${pid}:${proc.start}`, proc.ticks);
      queue.push(...(children.get(pid) ?? []));
    }
  };
  return { read, ticks: () => [...seen.values()].reduce((a, b) => a + b, 0) };
}

/**
 * Cores used outside the stage's tree over the stage. The tree's CPU is at least the direct child's own, from the
 * kernel at exit: a stage that ends before the first 250 ms read would otherwise count its own CPU as foreign.
 */
export function foreignCores(
  hostTicks: number,
  treeTicks: number,
  child: { cpuTime: { user: number | bigint; system: number | bigint } } | undefined,
  seconds: number,
): number {
  const childTicks = child ? ((Number(child.cpuTime.user) + Number(child.cpuTime.system)) / 1e6) * HZ : 0;
  return Math.max(0, (hostTicks - Math.max(treeTicks, childTicks)) / HZ / seconds);
}

type Attempt = {
  exit: number;
  seconds: number;
  /** Cores the processes outside the stage's tree used, averaged over the stage. */
  foreign: number;
  /** The highest of the periodic readings of the same figure. */
  peakForeign: number;
  qualifies: boolean;
  output: string;
  decision: "pass" | "fail" | "retry" | "compare";
  /** Set when a `compare` run was judged against the base; the decision is then `pass` or `fail`. */
  compared?: Compared[];
};

async function runStage(stage: Stage, maxForeign: number, intervalMs: number): Promise<Attempt> {
  const start = performance.now();
  const host0 = hostTimes();
  const proc = Bun.spawn(command(stage), { stdout: "pipe", stderr: "pipe" });
  const tree = treeTracker(proc.pid);
  tree.read();
  let mark = { at: performance.now(), host: host0.busy, tree: tree.ticks() };
  let peakForeign = 0;
  const poll = setInterval(() => {
    tree.read();
    const now = performance.now();
    if (now - mark.at < intervalMs) return;
    const host = hostTimes().busy;
    const foreign = (host - mark.host - (tree.ticks() - mark.tree)) / HZ / ((now - mark.at) / 1000);
    peakForeign = Math.max(peakForeign, foreign);
    mark = { at: now, host, tree: tree.ticks() };
  }, 250);
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const exit = await proc.exited;
  clearInterval(poll);
  const seconds = (performance.now() - start) / 1000;
  const foreign = foreignCores(hostTimes().busy - host0.busy, tree.ticks(), proc.resourceUsage(), seconds);
  const qualifies = foreign <= maxForeign;
  const output = (stdout + stderr).trimEnd();
  return { exit, seconds, foreign, peakForeign, qualifies, output, decision: verdict({ exit, qualifies, output }) };
}

async function run(cmd: string[], cwd: string): Promise<{ exit: number; output: string }> {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return { exit: await proc.exited, output: stdout + stderr };
}

/**
 * A worktree of `ref` with its dependencies, its build (the QuickJS child loads a built bundle) and the head's
 * `bench/`, so only the library code differs.
 */
async function checkoutBase(ref: string): Promise<{ dir: string; remove: () => void }> {
  const scratch = mkdtempSync(join(tmpdir(), "lf-bench-base-"));
  const dir = join(scratch, "base");
  for (const [cmd, cwd] of [
    [["git", "worktree", "add", "--detach", dir, ref], process.cwd()],
    [["bun", "install", "--frozen-lockfile"], dir],
    [["bun", "run", "build"], dir],
  ] as const) {
    const done = await run([...cmd], cwd);
    if (done.exit !== 0) throw new Error(`${cmd.join(" ")} exited ${done.exit}:\n${done.output}`);
  }
  cpSync("bench", join(dir, "bench"), { recursive: true });
  return {
    dir,
    remove: () => {
      Bun.spawnSync(["git", "worktree", "remove", "--force", dir]);
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}

/**
 * Three interleaved runs of the stage on each side. `--json` makes every budget report instead of throw, so a run
 * reaches all its budgets; `--out` keeps a stage from rewriting tracked evidence.
 */
async function compare(stage: Stage, keys: readonly string[], base: string): Promise<Compared[]> {
  const scratch = mkdtempSync(join(tmpdir(), "lf-bench-pair-"));
  const outputs = { head: [] as string[], base: [] as string[] };
  try {
    for (let i = 0; i < 3; i++)
      for (const side of i % 2 ? (["head", "base"] as const) : (["base", "head"] as const)) {
        const json = join(scratch, `${side}-${i}.json`);
        const done = await run(
          [...command(stage), "--json", json, "--out", `${json}.md`],
          side === "base" ? base : process.cwd(),
        );
        outputs[side].push(done.output);
      }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  return judge(keys, outputs.head, outputs.base);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const arg = (name: string, fallback: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] !== undefined ? (args[i + 1] as string) : fallback;
  };
  const maxForeign = Number(arg("max-foreign", "1.0"));
  const retries = Number(arg("retries", "3"));
  const intervalMs = Number(arg("interval", "5")) * 1000;
  const waitMs = Number(arg("wait", "600")) * 1000;
  const out = arg("out", "");
  const list = select(arg("only", "").split(",").filter(Boolean));
  const baseRef = arg("base", "");
  let base: Awaited<ReturnType<typeof checkoutBase>> | undefined;
  const git = (cmd: string[]) => Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" }).stdout.toString().trim();

  // Before the first stage there is no stage tree: the whole host but this process must stay under the limit
  // for three consecutive intervals.
  const self = () => {
    const used = process.cpuUsage();
    return (used.user + used.system) / 1e6;
  };
  let qualifying = 0;
  const waitStart = Date.now();
  for (;;) {
    const [h0, s0, t0] = [hostTimes().busy, self(), performance.now()];
    await Bun.sleep(intervalMs);
    const cores = ((hostTimes().busy - h0) / HZ - (self() - s0)) / ((performance.now() - t0) / 1000);
    qualifying = cores <= maxForeign ? qualifying + 1 : 0;
    if (qualifying >= 3) break;
    if (Date.now() - waitStart >= waitMs) {
      console.error(`host does not qualify: ${cores.toFixed(2)} cores busy (needs ≤ ${maxForeign})`);
      process.exit(2);
    }
  }
  // The `powersave` governor leaves an idle CPU at a low clock, which made the first measurement after a pause
  // read about 1.7× slow. Spin for 5 s before the first stage; no budget is touched.
  for (const end = Date.now() + 5000; Date.now() < end; );

  const results: { stage: Stage; attempts: Attempt[] }[] = [];
  for (const stage of list) {
    const attempts: Attempt[] = [];
    do {
      console.error(`[bench-quiet] ${stageLabel(stage)}, run ${attempts.length + 1}`);
      const attempt = await runStage(stage, maxForeign, intervalMs);
      attempts.push(attempt);
      console.error(
        `[bench-quiet]   exit ${attempt.exit}, ${attempt.foreign.toFixed(2)} other cores, ${attempt.decision}`,
      );
    } while (attempts.at(-1)?.decision === "retry" && attempts.length <= retries);
    const last = attempts.at(-1) as Attempt;
    if (last.decision === "compare") {
      const keys = softMisses(last.output);
      if (baseRef) {
        console.error(`[bench-quiet]   ${keys.length} wall or ratio miss(es); comparing against ${baseRef}`);
        base ??= await checkoutBase(baseRef);
        last.compared = await compare(stage, keys, base.dir);
      } else last.compared = judge(keys, [last.output], []);
      last.decision = last.compared.some((c) => c.regression) ? "fail" : "pass";
      console.error(`[bench-quiet]   ${last.decision}`);
    }
    results.push({ stage, attempts });
  }
  base?.remove();

  const final = (attempts: Attempt[]) => attempts.at(-1) as Attempt;
  const status = (attempts: Attempt[]) => {
    const last = final(attempts);
    // A compared pass reads `pass` like any other, so the acceptance maps' `| pass |` needles hold; the stage's
    // section lists the compared budgets.
    if (last.compared && last.decision === "fail") return "fail (a missed `wall` or `ratio` budget, below)";
    return last.decision === "pass"
      ? "pass"
      : last.decision === "fail"
        ? `fail (exit ${last.exit}${last.qualifies ? "" : ", did not qualify"})`
        : "did not qualify";
  };
  const failed = results.some(({ attempts }) => final(attempts).decision === "fail");
  const clean = results.every(({ attempts }) => final(attempts).decision === "pass");
  const lines = [
    "# Benchmark record",
    "",
    `Generated by \`bun scripts/bench-quiet.ts\` on ${new Date().toISOString()}.`,
    "",
    `- Commit: ${git(["git", "rev-parse", "--short", "HEAD"])}${git(["git", "status", "--porcelain"]) ? " (dirty tree)" : ""}`,
    `- Host: Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`,
    `- Rule (decisions 2026-12-03 and 2026-12-04): \`cpu\` and \`count\` budgets are always enforced; \`wall\` and \`ratio\` budgets are judged only in a run where the processes outside the stage's own process tree, browsers included in the tree, used ≤ ${maxForeign} cores on average. A run that does not qualify is repeated, up to ${retries} more times, unless it exited non-zero. ${baseRef ? `A missed \`wall\` or \`ratio\` budget fails only if three head runs miss it more often than three runs of ${baseRef}, interleaved on this host; a budget ${baseRef} never reaches fails if most of the head runs miss it.` : "No base was given, so a missed `wall` or `ratio` budget fails."}`,
    `- Verdict: **${clean ? "clean pass: every stage passed on a qualifying run" : failed ? "FAILED: a stage failed" : "NOT a clean pass: some stage never qualified"}**.`,
    '- "Other cores" is host busy time (`/proc/stat`) minus the CPU of the stage\'s process tree (`/proc/<pid>/stat`, read every 250 ms), over the stage; the peak is the highest periodic reading over ' +
      `${intervalMs / 1000} s.`,
    "",
    "| Stage | Result | Runs | Seconds | Other cores | Peak other cores |",
    "|---|---|---:|---:|---:|---:|",
    ...results.map(({ stage, attempts }) => {
      const last = final(attempts);
      return `| \`${stageLabel(stage)}\` | ${status(attempts)} | ${attempts.length} | ${last.seconds.toFixed(0)} | ${attempts.map((a) => a.foreign.toFixed(2)).join(", ")} | ${last.peakForeign.toFixed(2)} |`;
    }),
    "",
  ];
  for (const { stage, attempts } of results) {
    const last = final(attempts);
    lines.push(`### ${stageLabel(stage)}: ${status(attempts)}`, "", `\`bun ${command(stage).slice(1).join(" ")}\``, "");
    for (const [i, a] of attempts.slice(0, -1).entries())
      lines.push(`- Run ${i + 1}: exit ${a.exit}, ${a.foreign.toFixed(2)} other cores, ${a.decision}.`);
    if (last.compared) {
      lines.push(
        "",
        `Missed \`wall\` or \`ratio\` budgets, figures masked as \`#\`, with the misses in the comparison runs:`,
        "",
      );
      lines.push("| Budget | Head misses of 3 | Base misses of 3 | Regression |", "|---|---:|---:|---|");
      for (const c of last.compared)
        lines.push(
          `| ${c.key.replaceAll("|", "\\|")} | ${baseRef ? c.head : "—"} | ${c.base ?? (baseRef ? "not reached by the base" : "no base")} | ${c.regression ? "yes" : "no"} |`,
        );
    }
    lines.push("", "```text", last.output, "```", "");
  }
  const text = lines.join("\n");
  if (out) writeFileSync(out, text);
  else console.log(text);
  console.error(`[bench-quiet] ${clean ? "clean pass" : failed ? "a stage failed" : "not a clean pass"}`);
  process.exit(clean ? 0 : failed ? 1 : 3);
}

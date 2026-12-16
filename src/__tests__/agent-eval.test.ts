import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import type { QuickJsRunner } from "@arnilo/liveframe-runner-quickjs";
import { referenceAdapter, scriptedAdapter } from "../../scripts/agent-eval/adapters/scripted.ts";
import { buildReport, reportMarkdown } from "../../scripts/agent-eval/report.ts";
import { type EvalTask, isolatedRunner, loadTasks, runTask, runTasks, TASK_DIR } from "../../scripts/agent-eval/run.ts";

const references = join(TASK_DIR, "../references");
const meta = { date: "2026-12-16", commit: "test", command: "bun run eval:agents -- --adapters scripted" };
let runner: QuickJsRunner;
let tasks: EvalTask[];
const task = (id: string) => tasks.find((each) => each.id === id)!;

beforeAll(async () => {
  runner = await isolatedRunner();
  tasks = await loadTasks();
});
afterAll(() => runner.close());

test("scripted_adapter_run_reports_first_pass_validity_and_repair_turns", async () => {
  // Three authoring paths at three sizes, each solvable by its reference answer on the first turn.
  expect(new Set(tasks.map((each) => `${each.path}/${each.size}`)).size).toBe(9);
  const solved = await runTasks(tasks, { adapter: referenceAdapter(tasks, references), runner });
  expect(solved.map(({ task, firstPassValid, repairTurns }) => ({ task, firstPassValid, repairTurns }))).toEqual(
    tasks.map(({ id }) => ({ task: id, firstPassValid: true, repairTurns: 0 })),
  );

  // A broken first answer repaired on the second turn is valid, but never first-pass.
  const reference = referenceAdapter(tasks, references);
  const repaired = await runTask(task("template-medium"), {
    runner,
    adapter: {
      ...reference,
      id: "repairing",
      complete: (turns, options) =>
        turns.length === 1
          ? Promise.resolve({
              text: '{"format": "liveframe-template/1", "root": {"kind": "nope"}}',
              usage: { input: 5, output: 3 },
            })
          : reference.complete(turns, options),
    },
  });
  expect(repaired).toMatchObject({ firstPassValid: false, finalValid: true, turns: 2, repairTurns: 1 });
  expect(repaired.errorsByKind["unknown-component"]).toBeGreaterThan(0);

  const report = buildReport([...solved, repaired], meta);
  expect(report.version).toBe(1);
  expect(report.rows.find((row) => row.model === "repairing")).toMatchObject({
    path: "template",
    size: "medium",
    tasks: 1,
    firstPassValid: 0,
    finalValid: 1,
    repairTurns: 1,
  });
  expect(report.rows.filter((row) => row.model === "reference")).toHaveLength(9);
  expect(reportMarkdown(report)).toContain("| scripted | `repairing` | ordinary | template | medium | 0/1 | 1/1 | 1 |");
});

test("valid_but_empty_answer_fails_its_structural_assertions", async () => {
  const empty = {
    "elements-small": '{"kind": "stack"}',
    "template-small": '{"format": "liveframe-template/1", "root": {"kind": "stack"}}',
    "tsx-small":
      '/** @jsxImportSource @arnilo/liveframe/sdk */\nimport { Stack } from "./ui.gen.ts";\nexport default () => <Stack />;',
  };
  for (const [id, text] of Object.entries(empty)) {
    const result = await runTask(task(id), { runner, maxTurns: 2, adapter: scriptedAdapter(() => text) });
    expect(result).toMatchObject({ firstPassValid: false, finalValid: false, turns: 2 });
    // The library accepted the answer; only the task's structural assertions rejected it.
    expect(Object.keys(result.errorsByKind)).toEqual(["assertion"]);
  }
});

test("report_never_contains_an_environment_key", async () => {
  const saved = { a: process.env.ANTHROPIC_API_KEY, o: process.env.OPENAI_API_KEY };
  process.env.ANTHROPIC_API_KEY = "sk-ant-eval-secret-0001";
  process.env.OPENAI_API_KEY = "sk-openai-eval-secret-0002";
  try {
    const seen: string[] = [];
    const results = await runTasks(tasks, {
      adapter: referenceAdapter(tasks, references),
      runner,
      transcript: (transcript) => seen.push(JSON.stringify(transcript)),
    });
    const report = buildReport(results, meta);
    for (const text of [JSON.stringify(report), reportMarkdown(report), ...seen])
      for (const secret of ["sk-ant-eval-secret-0001", "sk-openai-eval-secret-0002"])
        expect(text).not.toContain(secret);
  } finally {
    if (saved.a === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved.a;
    if (saved.o === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved.o;
  }
});

test("tsx_task_refuses_a_runner_that_is_not_isolated", async () => {
  let asked = 0;
  const adapter = scriptedAdapter(() => {
    asked++;
    return "export default () => null;";
  });
  const local = inProcessRunner();
  expect(runTask(task("tsx-small"), { runner: local, adapter })).rejects.toThrow(/isolated runner/);
  expect(asked).toBe(0);
  // The same runner may still check data-only answers, which run no author code.
  expect(
    (await runTask(task("template-small"), { runner: local, adapter: referenceAdapter(tasks, references) })).finalValid,
  ).toBe(true);
});

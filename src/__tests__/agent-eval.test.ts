import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import type { QuickJsRunner } from "@arnilo/liveframe-runner-quickjs";
import { referenceAdapter, scriptedAdapter } from "../../scripts/agent-eval/adapters/scripted.ts";
import { compareReports, comparisonMarkdown, readReport } from "../../scripts/agent-eval/compare.ts";
import { buildReport, reportMarkdown, type TaskResult } from "../../scripts/agent-eval/report.ts";
import { type EvalTask, isolatedRunner, loadTasks, runTask, runTasks, TASK_DIR } from "../../scripts/agent-eval/run.ts";

const references = join(TASK_DIR, "../references");
const meta = { date: "2026-12-16", commit: "test", command: "bun run eval:agents -- --adapters scripted" };
let runner: QuickJsRunner;
let tasks: EvalTask[];
const task = (id: string) => tasks.find((each) => each.id === id)!;

beforeAll(async () => {
  // A busy machine can take longer than the 250 ms a render gets by default.
  runner = await isolatedRunner({ timeoutMs: 5000 });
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
}, 30000);

test("malformed_strict_template_is_a_rejected_turn_not_a_crash", async () => {
  // Found by the first recorded run: a strict answer with no root node threw out of the loop and lost every result.
  const result = await runTask(task("template-small"), {
    runner,
    mode: "strict",
    maxTurns: 1,
    adapter: scriptedAdapter(() => '{"format": "liveframe-template/1", "nodes": []}'),
  });
  expect(result).toMatchObject({ firstPassValid: false, finalValid: false, turns: 1 });
  expect(result.errorsByKind["invalid-document"]).toBe(1);
});

test("feedback_carries_expected_and_debug_but_the_report_does_not", async () => {
  // Found by plan 055's impact analysis: the names in scope and the thrown text reach an MCP agent, so they reach the model.
  const fedBack = async (id: string, answer: string) => {
    let turns: readonly { content: string }[] = [];
    const result = await runTask(task(id), {
      runner,
      maxTurns: 1,
      adapter: scriptedAdapter(() => answer),
      transcript: (transcript) => {
        turns = transcript.turns;
      },
    });
    return { feedback: turns.at(-1)?.content ?? "", result: JSON.stringify(result) };
  };

  const template = await fedBack(
    "template-small",
    '{"format": "liveframe-template/1", "root": {"kind": "text", "props": {"text": {"$path": "nope"}}}}',
  );
  expect(template.feedback).toContain('"expected":"one of: params');
  expect(template.result).not.toContain("one of:");

  const tsx = await fedBack(
    "tsx-small",
    '/** @jsxImportSource @arnilo/liveframe/sdk */\nexport default () => { throw new TypeError("sentinel-7f3"); };',
  );
  expect(tsx.feedback).toContain('"debug":"sentinel-7f3"');
  expect(tsx.result).not.toContain("sentinel-7f3");
}, 30000);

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
}, 30000);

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
}, 30000);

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

const result = (path: "elements" | "template", size: "small" | "medium", firstPassValid: boolean, model: string) =>
  ({
    task: `${path}-${size}`,
    path,
    size,
    mode: "ordinary",
    model,
    family: "anthropic",
    firstPassValid,
    finalValid: true,
    turns: firstPassValid ? 1 : 2,
    repairTurns: firstPassValid ? 0 : 1,
    inputTokens: 1,
    outputTokens: 1,
    errorsByKind: {},
  }) satisfies TaskResult;

test("compare_lists_a_fall_in_first_pass_validity", () => {
  // elements/small falls, template/small rises, elements/medium holds. The model id changed between releases.
  const previous = buildReport(
    [
      result("elements", "small", true, "old"),
      result("template", "small", false, "old"),
      result("elements", "medium", true, "old"),
    ],
    meta,
  );
  const current = buildReport(
    [
      result("elements", "small", false, "new"),
      result("template", "small", true, "new"),
      result("elements", "medium", true, "new"),
    ],
    meta,
  );
  const { falls, unmatched } = compareReports(previous, current);
  expect(falls).toEqual([
    {
      family: "anthropic",
      path: "elements",
      size: "small",
      mode: "ordinary",
      before: { model: "old", firstPassValid: 1, tasks: 1 },
      after: { model: "new", firstPassValid: 0, tasks: 1 },
    },
  ]);
  expect(unmatched).toEqual([]);
  expect(comparisonMarkdown({ falls, unmatched })).toContain("| anthropic | ordinary | elements | small | 1/1");
  expect(compareReports(current, current).falls).toEqual([]);
});

test("report_version_field_is_required", () => {
  const report = buildReport([result("elements", "small", true, "m")], meta);
  expect(readReport(JSON.parse(JSON.stringify(report)))).toEqual(report);
  const { version: _, ...unversioned } = report;
  expect(() => readReport(unversioned)).toThrow(/version/);
  expect(() => readReport({ ...report, version: 2 })).toThrow(/version/);
});

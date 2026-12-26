#!/usr/bin/env bun
/**
 * Plan 055 Task 11 (LF-60): the agent evaluation harness. Each task gives a model a brief and the context an agent
 * would get from Liveframe (digest, index, schema, generated types), checks the answer with the library, returns
 * the errors as the next turn, and stops at success or the turn limit.
 *
 *   bun run eval:agents -- --adapters scripted
 *   ANTHROPIC_API_KEY=… OPENAI_API_KEY=… bun run eval:agents -- --adapters anthropic,openai \
 *     --anthropic-model <id> --openai-model <id> [--mode ordinary|strict|both] [--out <report.json>]
 *
 * Repository tooling only: not published, never imported by `src/`. Keys come from the environment and are never
 * written to a report, a transcript or a log. Model output is untrusted and reaches the library only through its
 * validating operations; TSX answers run only under an isolated runner (`quickjsRunner()`).
 */
import { mkdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  type Capabilities,
  type Catalog,
  compileValidator,
  type Json,
  LiveframeFailure,
  type Result,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { createAuthoring } from "@arnilo/liveframe/authoring";
import type { Runner } from "@arnilo/liveframe/preview";
import {
  ephemeralManifest,
  normalizeStrictElements,
  normalizeStrictTemplate,
  renderElements,
} from "@arnilo/liveframe/sdk";
import { type QuickJsRunner, quickjsRunner } from "@arnilo/liveframe-runner-quickjs";
import capabilitiesJson from "../../examples/demo-host/capabilities.json" with { type: "json" };
import catalogJson from "../../packages/starter/src/catalog.json" with { type: "json" };
import { anthropicAdapter } from "./adapters/anthropic.ts";
import { claudeCliAdapter, codexCliAdapter } from "./adapters/cli.ts";
import { openaiAdapter } from "./adapters/openai.ts";
import { referenceAdapter } from "./adapters/scripted.ts";
import { buildReport, reportMarkdown, type TaskResult } from "./report.ts";

export type Turn = { readonly role: "user" | "assistant"; readonly content: string };
export type Usage = { readonly input: number; readonly output: number };
export type ModelAdapter = {
  readonly id: string;
  readonly family: string;
  complete(
    turns: readonly Turn[],
    options: { readonly schema?: Json },
  ): Promise<{ readonly text: string; readonly usage: Usage }>;
};

export type EvalPath = "elements" | "template" | "tsx";
export type EvalSize = "small" | "medium" | "large";
export type EvalMode = "ordinary" | "strict";
export type ContextItem =
  | "index"
  | "digest"
  | "elementsSchema"
  | "templateSchema"
  | "types"
  | { readonly kinds: string[] };
/** Structural checks on the rendered tree. `kinds` counts are exact, so a valid but empty answer fails. */
export type Assertions = {
  readonly minNodes?: number;
  readonly kinds?: Readonly<Record<string, number>>;
  readonly texts?: readonly string[];
  readonly actions?: readonly string[];
};
export type EvalTask = {
  readonly id: string;
  readonly path: EvalPath;
  readonly size: EvalSize;
  readonly brief: string;
  readonly context: readonly ContextItem[];
  /** Element JSON tasks: what the host offers the answer (`check_elements`' arguments). */
  readonly check?: { readonly actions?: readonly string[]; readonly state?: Json };
  /** Template and TSX tasks: the draft's manifest and scenarios. The first scenario is rendered. */
  readonly manifest?: Json;
  readonly scenarios?: readonly Json[];
  readonly assertions: Assertions;
};
export type Problem = {
  readonly kind: string;
  readonly pointer: string;
  readonly message: string;
  /** What would be accepted, such as the names in scope: the hint an MCP agent also gets. */
  readonly expected?: string;
  /** Up to 1,000 characters a TSX widget threw (`LiveframeError.debug`). Fed back to the model, never reported. */
  readonly debug?: string;
};
export type Transcript = { readonly task: string; readonly mode: EvalMode; readonly model: string; turns: Turn[] };

export const MAX_TURNS = 4;
export const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_FED_BACK = 20;

const here = new URL(".", import.meta.url).pathname;
export const TASK_DIR = join(here, "tasks");

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const catalog: Catalog = valid(validateCatalog(catalogJson));
const capabilities: Capabilities = valid(validateCapabilities(capabilitiesJson));

const isolatedRunners = new WeakSet<Runner>();
/** The only runner a TSX task accepts: its author is a model. */
export async function isolatedRunner(options?: Parameters<typeof quickjsRunner>[0]): Promise<QuickJsRunner> {
  const runner = await quickjsRunner(options);
  isolatedRunners.add(runner);
  return runner;
}

export async function loadTasks(dir = TASK_DIR): Promise<EvalTask[]> {
  const tasks: EvalTask[] = [];
  for await (const file of new Bun.Glob("*.json").scan(dir)) {
    const task = (await Bun.file(join(dir, file)).json()) as EvalTask;
    const known =
      ["elements", "template", "tsx"].includes(task.path) &&
      ["small", "medium", "large"].includes(task.size) &&
      typeof task.brief === "string" &&
      typeof task.assertions === "object";
    if (!known || task.id !== basename(file, ".json")) throw new Error(`Malformed task file ${file}`);
    if (task.path !== "elements" && (task.manifest === undefined || !task.scenarios?.length))
      throw new Error(`Task ${task.id} needs a manifest and scenarios`);
    tasks.push(task);
  }
  return tasks.sort((a, b) => a.id.localeCompare(b.id));
}

const nodesOf = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(nodesOf)];

export function assertTree(tree: UiTree, assertions: Assertions): Problem[] {
  const all = nodesOf(tree.root);
  const problems: Problem[] = [];
  const fail = (message: string) => problems.push({ kind: "assertion", pointer: "", message });
  if (assertions.minNodes !== undefined && all.length < assertions.minNodes)
    fail(`Expected at least ${assertions.minNodes} nodes, found ${all.length}`);
  for (const [kind, count] of Object.entries(assertions.kinds ?? {})) {
    const found = all.filter((node) => node.kind === kind).length;
    if (found !== count) fail(`Expected exactly ${count} "${kind}" nodes, found ${found}`);
  }
  const strings = all.flatMap((node) => Object.values(node.props).filter((value) => typeof value === "string"));
  for (const text of assertions.texts ?? [])
    if (!strings.includes(text)) fail(`Expected a node whose text or label is "${text}"`);
  const actions = all.flatMap((node) =>
    Object.values(node.events ?? {}).flatMap((intent) => (intent.type === "action" ? [intent.name] : [])),
  );
  for (const name of assertions.actions ?? [])
    if (!actions.includes(name)) fail(`Expected an event that runs the action "${name}"`);
  return problems;
}

/** Drop one Markdown code fence around the whole answer, the one wrapper models add unasked. */
function unfenced(text: string): string {
  const trimmed = text.trim();
  return /^```[\w-]*\n([\s\S]*?)\n?```$/.exec(trimmed)?.[1] ?? trimmed;
}

type Authoring = ReturnType<typeof createAuthoring>;
type Checked = { ok: true; tree: UiTree } | { ok: false; problems: Problem[] };
const rejected = (errors: readonly Problem[]): Checked => ({
  ok: false,
  problems: errors.map(({ kind, pointer, message, expected, debug }) => ({
    kind,
    pointer,
    message,
    ...(typeof expected === "string" ? { expected } : {}),
    ...(typeof debug === "string" ? { debug } : {}),
  })),
});

async function checkAnswer(
  task: EvalTask,
  mode: EvalMode,
  text: string,
  authoring: Authoring,
  types: string,
): Promise<Checked> {
  if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES)
    return rejected([{ kind: "limit-exceeded", pointer: "", message: `Answer exceeds ${MAX_RESPONSE_BYTES} bytes` }]);
  const strict = mode === "strict";
  let draft: Parameters<Authoring["packDraft"]>[0];
  if (task.path === "tsx") {
    draft = {
      files: { "ui.gen.ts": types, "widget.tsx": unfenced(text) },
      entry: "widget.tsx",
      manifest: task.manifest,
      scenarios: task.scenarios,
    } as never;
  } else {
    let doc: unknown;
    try {
      doc = JSON.parse(unfenced(text));
    } catch {
      return rejected([{ kind: "parse", pointer: "", message: "Answer is not one JSON document" }]);
    }
    if (task.path === "elements") {
      const { actions = [], state = {} } = task.check ?? {};
      const checked = await authoring.checkElements({ elements: doc, actions, state, strict });
      if (!checked.ok) return rejected(checked.errors);
      // Valid: draw it once more to read the tree the assertions need.
      const manifest = ephemeralManifest({ catalogId: catalog.catalogId, actions, state });
      const validator = compileValidator({ catalog, capabilities, manifest });
      const elements = strict ? normalizeStrictElements(doc, catalog) : doc;
      const tree = valid(renderElements(elements, { validator, surfaceId: "eval", revision: 1 }));
      return assertedTree(tree, task);
    }
    let template = doc;
    if (strict)
      try {
        template = normalizeStrictTemplate(doc, catalog);
      } catch (error) {
        // A malformed answer is the model's failed turn, not the harness's.
        if (error instanceof LiveframeFailure) return rejected(error.errors);
        throw error;
      }
    draft = { template, manifest: task.manifest, scenarios: task.scenarios } as never;
  }
  const packed = await authoring.packDraft(draft);
  if (!packed.ok) return rejected(packed.errors);
  // `pack` requires one scenario at least; the first is the one the task's assertions describe.
  const rendered = await authoring.renderScenarios({ scenario: packed.value.scenarios[0] ?? "" });
  if (!rendered.ok) return rejected(rendered.errors);
  return assertedTree(rendered.value as UiTree, task);
}

function assertedTree(tree: UiTree, task: EvalTask): Checked {
  const problems = assertTree(tree, task.assertions);
  return problems.length ? rejected(problems) : { ok: true, tree };
}

const answerFormat: Record<EvalPath, (task: EvalTask) => string> = {
  elements: () => "Reply with one element JSON document (the root element) and nothing else.",
  template: (task) =>
    `Reply with one liveframe-template/1 JSON document and nothing else.\nThe widget's manifest:\n${JSON.stringify(task.manifest)}\nIt is rendered with this scenario:\n${JSON.stringify(task.scenarios?.[0])}`,
  tsx: (task) =>
    `Reply with the TypeScript source of widget.tsx and nothing else. Start it with \`/** @jsxImportSource @arnilo/liveframe/sdk */\`, import components from "./ui.gen.ts" (given below), import intents and WidgetProps from "@arnilo/liveframe/sdk", and export the widget as default.\nThe widget's manifest:\n${JSON.stringify(task.manifest)}\nIt is rendered with this scenario:\n${JSON.stringify(task.scenarios?.[0])}`,
};
const strictFormat: Partial<Record<EvalPath, string>> = {
  elements: "Reply with JSON in the strict flat-nodes form the output schema defines.",
  template: "Reply with JSON in the strict flat-nodes form the output schema defines.",
};

async function contextOf(task: EvalTask, authoring: Authoring): Promise<{ sections: string[]; types: string }> {
  const manifest = task.manifest;
  const generate = async (options: Parameters<Authoring["generatedTypes"]>[0]) =>
    valid(await authoring.generatedTypes(options)).types;
  const sections: string[] = [];
  const types = task.path === "tsx" ? await generate({ module: "types" }) : "";
  for (const item of task.context) {
    if (typeof item === "object")
      sections.push(`## Kinds: ${item.kinds.join(", ")}\n${await generate({ module: "digest", kinds: item.kinds })}`);
    else if (item === "index") sections.push(`## Catalog index\n${await generate({ module: "digest", index: true })}`);
    else if (item === "digest") sections.push(`## Catalog digest\n${await generate({ module: "digest" })}`);
    else if (item === "elementsSchema")
      sections.push(`## Element JSON schema\n${await generate({ module: "elementsSchema" })}`);
    else if (item === "templateSchema")
      sections.push(`## Template schema\n${await generate({ module: "templateSchema", manifest })}`);
    else sections.push(`## ui.gen.ts\n${types}`);
  }
  return { sections, types };
}

async function strictSchema(task: EvalTask, authoring: Authoring): Promise<Json> {
  const module = task.path === "elements" ? "elementsSchema" : "templateSchema";
  const generated = valid(
    await authoring.generatedTypes({
      module,
      strict: true,
      ...(module === "templateSchema" ? { manifest: task.manifest } : {}),
    }),
  );
  return JSON.parse(generated.types) as Json;
}

export type RunOptions = {
  readonly adapter: ModelAdapter;
  readonly runner: Runner;
  readonly mode?: EvalMode;
  readonly maxTurns?: number;
  /** Receives each task's turns. The caller decides whether and where to write them. */
  readonly transcript?: (transcript: Transcript) => void;
};

export async function runTask(task: EvalTask, options: RunOptions): Promise<TaskResult> {
  const { adapter, runner, mode = "ordinary", maxTurns = MAX_TURNS } = options;
  if (task.path === "tsx" && !isolatedRunners.has(runner))
    throw new Error(`Task ${task.id}: TSX answers run only under an isolated runner (isolatedRunner())`);
  if (task.path === "tsx" && mode === "strict") throw new Error(`Task ${task.id}: TSX has no strict schema mode`);
  if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > MAX_TURNS)
    throw new Error(`maxTurns must be an integer from 1 to ${MAX_TURNS}`);
  const authoring = createAuthoring({ catalog, capabilities, runner });
  const result: TaskResult = {
    task: task.id,
    path: task.path,
    size: task.size,
    mode,
    model: adapter.id,
    family: adapter.family,
    firstPassValid: false,
    finalValid: false,
    turns: 0,
    repairTurns: 0,
    inputTokens: 0,
    outputTokens: 0,
    errorsByKind: {},
  };
  const transcript: Transcript = { task: task.id, mode, model: adapter.id, turns: [] };
  try {
    const { sections, types } = await contextOf(task, authoring);
    const schema = mode === "strict" ? await strictSchema(task, authoring) : undefined;
    const format = (mode === "strict" && strictFormat[task.path]) || answerFormat[task.path](task);
    transcript.turns.push({ role: "user", content: [task.brief, format, "# Context", ...sections].join("\n\n") });
    while (result.turns < maxTurns) {
      let answer: { text: string; usage: Usage };
      try {
        answer = await adapter.complete(transcript.turns, schema === undefined ? {} : { schema });
      } catch {
        // The adapter's message may quote a provider response: count the failure, keep the text out of the report.
        result.errorsByKind["adapter-failed"] = (result.errorsByKind["adapter-failed"] ?? 0) + 1;
        break;
      }
      result.turns++;
      result.inputTokens += answer.usage.input;
      result.outputTokens += answer.usage.output;
      transcript.turns.push({ role: "assistant", content: answer.text });
      const checked = await checkAnswer(task, mode, answer.text, authoring, types);
      if (checked.ok) {
        result.finalValid = true;
        result.firstPassValid = result.turns === 1;
        break;
      }
      for (const { kind } of checked.problems) result.errorsByKind[kind] = (result.errorsByKind[kind] ?? 0) + 1;
      const shown = checked.problems.slice(0, MAX_FED_BACK).map((problem) => JSON.stringify(problem));
      transcript.turns.push({
        role: "user",
        content: `Your answer was rejected:\n${shown.join("\n")}\n\nReply with the whole corrected answer and nothing else.`,
      });
    }
  } finally {
    await authoring.close();
  }
  result.repairTurns = Math.max(0, result.turns - 1);
  options.transcript?.(transcript);
  return result;
}

export async function runTasks(
  tasks: readonly EvalTask[],
  options: Omit<RunOptions, "mode"> & { readonly modes?: readonly EvalMode[] },
) {
  const results: TaskResult[] = [];
  for (const mode of options.modes ?? ["ordinary"])
    for (const task of tasks) {
      if (mode === "strict" && task.path === "tsx") continue;
      results.push(await runTask(task, { ...options, mode }));
    }
  return results;
}

function argument(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function adapterFor(name: string, args: readonly string[], tasks: readonly EvalTask[]): ModelAdapter {
  if (name === "scripted") return referenceAdapter(tasks, join(here, "references"));
  // No default model id: the operator names the model each run records.
  const model = (flag: string, env: string) => {
    const id = argument(args, flag) ?? process.env[env];
    if (!id) throw new Error(`Name the ${name} model with ${flag} or ${env}`);
    return id;
  };
  if (name === "anthropic") return anthropicAdapter(model("--anthropic-model", "ANTHROPIC_MODEL"));
  if (name === "openai") return openaiAdapter(model("--openai-model", "OPENAI_MODEL"));
  if (name === "claude-cli") return claudeCliAdapter(model("--anthropic-model", "ANTHROPIC_MODEL"));
  if (name === "codex-cli") return codexCliAdapter(model("--openai-model", "OPENAI_MODEL"));
  throw new Error(`Unknown adapter "${name}": use scripted, anthropic, openai, claude-cli or codex-cli`);
}

async function main(argv: readonly string[]) {
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  const root = resolve(here, "../..");
  const only = argument(args, "--tasks")?.split(",");
  const tasks = (await loadTasks()).filter((task) => !only || only.includes(task.id));
  const adapters = (argument(args, "--adapters") ?? "scripted").split(",").map((name) => adapterFor(name, args, tasks));
  const modeArg = argument(args, "--mode") ?? "ordinary";
  if (!["ordinary", "strict", "both"].includes(modeArg)) throw new Error("--mode is ordinary, strict or both");
  const modes: EvalMode[] = modeArg === "both" ? ["ordinary", "strict"] : [modeArg as EvalMode];
  const maxTurns = Number(argument(args, "--max-turns") ?? MAX_TURNS);
  const out = resolve(argument(args, "--out") ?? join(root, "evidence/agent-eval/report.json"));
  const transcriptDir = resolve(argument(args, "--transcripts") ?? join(root, "evidence/agent-eval"));
  const date = new Date().toISOString().slice(0, 10);
  const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: root }).stdout.toString().trim();
  const command = ["bun run eval:agents --", ...args].join(" ");

  await mkdir(transcriptDir, { recursive: true });
  const transcripts: Transcript[] = [];
  const runner = await isolatedRunner();
  const results: TaskResult[] = [];
  try {
    for (const adapter of adapters)
      results.push(
        ...(await runTasks(tasks, { adapter, runner, modes, maxTurns, transcript: (t) => transcripts.push(t) })),
      );
  } finally {
    runner.close();
  }
  const report = buildReport(results, { date, commit, command });
  await mkdir(resolve(out, ".."), { recursive: true });
  await Bun.write(out, `${JSON.stringify(report, null, 2)}\n`);
  await Bun.write(`${out.replace(/\.json$/, "")}.md`, reportMarkdown(report));
  const transcriptFile = join(transcriptDir, `transcripts-${date}-${commit}.jsonl`);
  await Bun.write(transcriptFile, `${transcripts.map((t) => JSON.stringify(t)).join("\n")}\n`);
  console.log(reportMarkdown(report));
  console.log(`Wrote ${out} and ${transcriptFile}`);
}

if (import.meta.main) await main(process.argv.slice(2));

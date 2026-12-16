/**
 * The agent evaluation report (plan 055 design E.2): one result per task run, rows grouped by
 * `(family, model, path, size, mode)`, written as JSON (`version: 1`) and Markdown. A report names models by id and
 * family only: no key, no prompt and no answer reaches it.
 */
import type { EvalMode, EvalPath, EvalSize } from "./run.ts";

export type TaskResult = {
  task: string;
  path: EvalPath;
  size: EvalSize;
  mode: EvalMode;
  model: string;
  family: string;
  /** The first answer was valid and passed every assertion. A repaired answer never counts. */
  firstPassValid: boolean;
  finalValid: boolean;
  turns: number;
  repairTurns: number;
  inputTokens: number;
  outputTokens: number;
  errorsByKind: Record<string, number>;
};

export type ReportRow = {
  family: string;
  model: string;
  path: EvalPath;
  size: EvalSize;
  mode: EvalMode;
  tasks: number;
  firstPassValid: number;
  finalValid: number;
  repairTurns: number;
  inputTokens: number;
  outputTokens: number;
  errorsByKind: Record<string, number>;
};

export type Report = {
  version: 1;
  date: string;
  commit: string;
  command: string;
  models: { id: string; family: string }[];
  rows: ReportRow[];
  results: TaskResult[];
};

const order: Record<string, number> = { elements: 0, template: 1, tsx: 2, small: 0, medium: 1, large: 2 };

export function buildReport(
  results: readonly TaskResult[],
  meta: { readonly date: string; readonly commit: string; readonly command: string },
): Report {
  const rows = new Map<string, ReportRow>();
  const models = new Map<string, { id: string; family: string }>();
  for (const result of results) {
    const { family, model, path, size, mode } = result;
    models.set(model, { id: model, family });
    const key = JSON.stringify([family, model, path, size, mode]);
    const row = rows.get(key) ?? {
      family,
      model,
      path,
      size,
      mode,
      tasks: 0,
      firstPassValid: 0,
      finalValid: 0,
      repairTurns: 0,
      inputTokens: 0,
      outputTokens: 0,
      errorsByKind: {},
    };
    row.tasks++;
    row.firstPassValid += Number(result.firstPassValid);
    row.finalValid += Number(result.finalValid);
    row.repairTurns += result.repairTurns;
    row.inputTokens += result.inputTokens;
    row.outputTokens += result.outputTokens;
    for (const [kind, count] of Object.entries(result.errorsByKind))
      row.errorsByKind[kind] = (row.errorsByKind[kind] ?? 0) + count;
    rows.set(key, row);
  }
  const sorted = [...rows.values()].sort(
    (a, b) =>
      a.family.localeCompare(b.family) ||
      a.model.localeCompare(b.model) ||
      a.mode.localeCompare(b.mode) ||
      (order[a.path] ?? 0) - (order[b.path] ?? 0) ||
      (order[a.size] ?? 0) - (order[b.size] ?? 0),
  );
  return { version: 1, ...meta, models: [...models.values()], rows: sorted, results: [...results] };
}

const rate = (count: number, total: number) => `${count}/${total}`;

export function reportMarkdown(report: Report): string {
  const lines = [
    "# Agent evaluation",
    "",
    `Date ${report.date}, commit \`${report.commit}\`. Regenerate with \`${report.command}\`.`,
    "",
    `Models: ${report.models.map(({ id, family }) => `\`${id}\` (${family})`).join(", ") || "none"}.`,
    "",
    "| Family | Model | Mode | Path | Size | First-pass valid | Final valid | Repair turns | Input tokens | Output tokens | Errors by kind |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of report.rows) {
    const errors =
      Object.entries(row.errorsByKind)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([kind, count]) => `${kind} ${count}`)
        .join(", ") || "none";
    lines.push(
      `| ${row.family} | \`${row.model}\` | ${row.mode} | ${row.path} | ${row.size} | ${rate(row.firstPassValid, row.tasks)} | ${rate(row.finalValid, row.tasks)} | ${row.repairTurns} | ${row.inputTokens} | ${row.outputTokens} | ${errors} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

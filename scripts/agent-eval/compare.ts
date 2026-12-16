/**
 * Compare an agent evaluation report with the previous release's (plan 055 design E.2). Lists every
 * `(family, path, size, mode)` whose first-pass validity rate fell. Rows are matched without the model id, so a
 * release that moves to a newer model of the same family is still compared. A row missing from either report is
 * not a fall: it is listed apart, so a dropped row cannot hide one.
 */
import type { Report, ReportRow } from "./report.ts";

export type Fall = {
  family: string;
  path: string;
  size: string;
  mode: string;
  before: { model: string; firstPassValid: number; tasks: number };
  after: { model: string; firstPassValid: number; tasks: number };
};

export type Comparison = { falls: Fall[]; unmatched: string[] };

/** Reads a report, refusing any shape a later release could not compare. */
export function readReport(json: unknown): Report {
  const report = json as Partial<Report> | null;
  if (report?.version !== 1) throw new Error(`Unsupported agent evaluation report version: ${String(report?.version)}`);
  if (!Array.isArray(report.rows)) throw new Error("An agent evaluation report needs rows");
  return report as Report;
}

const key = ({ family, path, size, mode }: ReportRow) => `${family} ${path}/${size} ${mode}`;
const rate = (row: ReportRow) => (row.tasks === 0 ? 0 : row.firstPassValid / row.tasks);

export function compareReports(previous: Report, current: Report): Comparison {
  const before = new Map(previous.rows.map((row) => [key(row), row]));
  const after = new Map(current.rows.map((row) => [key(row), row]));
  const falls: Fall[] = [];
  for (const [name, now] of after) {
    const then = before.get(name);
    if (!then || rate(now) >= rate(then)) continue;
    const side = ({ model, firstPassValid, tasks }: ReportRow) => ({ model, firstPassValid, tasks });
    falls.push({
      family: now.family,
      path: now.path,
      size: now.size,
      mode: now.mode,
      before: side(then),
      after: side(now),
    });
  }
  const unmatched = [...new Set([...before.keys(), ...after.keys()])].filter(
    (name) => !before.has(name) || !after.has(name),
  );
  return { falls, unmatched };
}

export function comparisonMarkdown(comparison: Comparison): string {
  const lines = ["## First-pass validity falls", ""];
  if (comparison.falls.length === 0) lines.push("None.");
  else {
    lines.push("| Family | Mode | Path | Size | Before | After |", "| --- | --- | --- | --- | --- | --- |");
    for (const { family, mode, path, size, before, after } of comparison.falls)
      lines.push(
        `| ${family} | ${mode} | ${path} | ${size} | ${before.firstPassValid}/${before.tasks} (\`${before.model}\`) | ${after.firstPassValid}/${after.tasks} (\`${after.model}\`) |`,
      );
  }
  if (comparison.unmatched.length > 0)
    lines.push("", `Rows in only one report: ${comparison.unmatched.map((name) => `\`${name}\``).join(", ")}.`);
  return `${lines.join("\n")}\n`;
}

async function main(args: readonly string[]) {
  const [previous, current] = args;
  if (!previous || !current) throw new Error("Usage: bun scripts/agent-eval/compare.ts <previous.json> <current.json>");
  const read = async (file: string) => readReport(await Bun.file(file).json());
  console.log(comparisonMarkdown(compareReports(await read(previous), await read(current))));
}

if (import.meta.main) await main(process.argv.slice(2));

import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const root = new URL("../../", import.meta.url).pathname;
const requestPath = join(root, "plans/requests/synapta-0.4.0-requests.md");
const gatePath = join(root, "plans/evidence/056-adoption-gate.md");
const gateDir = dirname(gatePath);

type TableRow = Record<string, string>;

function section(markdown: string, heading: string): string {
  const marker = `\n## ${heading}\n`;
  const at = markdown.indexOf(marker);
  if (at < 0) return "";
  const rest = markdown.slice(at + marker.length);
  const end = rest.search(/\n## /);
  return end < 0 ? rest : rest.slice(0, end);
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

function tableIn(text: string): TableRow[] {
  const lines = text.split("\n");
  const at = lines.findIndex((line, index) => line.startsWith("|") && /^\|[\s:|-]+\|$/.test(lines[index + 1] ?? ""));
  if (at < 0) return [];
  const headers = splitRow(lines[at] ?? "");
  const rows: TableRow[] = [];
  for (let index = at + 2; index < lines.length && (lines[index] ?? "").startsWith("|"); index++) {
    const cells = splitRow(lines[index] ?? "");
    expect(cells.length, lines[index]).toBe(headers.length);
    rows.push(Object.fromEntries(headers.map((header, i) => [header, cells[i] ?? ""])));
  }
  return rows;
}

function boundaryLeads(markdown: string): string[] {
  const text = section(markdown, "Decisions needed before any plan");
  return [...text.matchAll(/^- \*\*([^*]+)\*\*/gm)].map((match) => (match[1] ?? "").replace(/\.$/, ""));
}

function links(cell: string): string[] {
  return [...cell.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? "");
}

function resolveLink(target: string): string {
  const path = target.replace(/[?#].*$/, "");
  return resolve(gateDir, decodeURIComponent(path));
}

function assertLinks(cell: string, label: string): void {
  const found = links(cell);
  expect(found.length, label).toBeGreaterThan(0);
  for (const target of found) {
    const file = resolveLink(target);
    expect(existsSync(file), `${label} -> ${target}`).toBe(true);
    expect(statSync(file).isFile(), `${label} -> ${target}`).toBe(true);
  }
}

function acceptanceLogs(): Record<string, Map<string, string>> {
  const logs: Record<string, Map<string, string>> = {};
  for (const log of ["042", "049", "056"]) {
    const map = new Map<string, string>();
    const markdown = readFileSync(join(root, `plans/evidence/${log}-acceptance.md`), "utf8");
    for (const line of markdown.split("\n")) {
      if (!line.startsWith("| ")) continue;
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (cells.length >= 4 && /^\d{3}\./.test(cells[0] ?? "")) {
        map.set(cells[0] ?? "", cells[cells.length - 1] ?? "");
      }
    }
    logs[log] = map;
  }
  return logs;
}

const skipDirs = new Set(["node_modules", "dist", ".git", "evidence"]);
let sourceText: string | undefined;

function checkoutSources(): string {
  if (sourceText !== undefined) return sourceText;
  const files: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) files.push(path);
    }
  };
  for (const dir of ["src", "packages", "proof", "bench", "scripts", "examples/demo-host"]) {
    visit(join(root, dir));
  }
  sourceText = files.map((file) => readFileSync(file, "utf8")).join("\n");
  return sourceText;
}

test("adoption_gate_has_a_row_for_every_request_and_raised_backlog_item", () => {
  const request = readFileSync(requestPath, "utf8");
  const gate = readFileSync(gatePath, "utf8");

  const summaryRows = tableIn(section(request, "Summary"));
  const requestIds = summaryRows.map((row) => row.ID ?? "");
  expect(requestIds).toEqual(Array.from({ length: 48 }, (_, index) => `LF-${index + 18}`));
  const titles = new Map(summaryRows.map((row) => [row.ID ?? "", row.Title ?? ""]));

  const backlog = tableIn(section(request, "Backlog items this adoption needs"));
  const headings = backlog.map((row) => row["Backlog heading"] ?? "");
  expect(headings).toHaveLength(17);
  expect(new Set(headings).size).toBe(17);

  const requestTable = tableIn(section(gate, "Requests"));
  expect(requestTable.map((row) => row.ID)).toEqual(requestIds);
  expect(Object.keys(requestTable[0] ?? {})).toEqual([
    "ID",
    "Title",
    "Status",
    "Release",
    "Plan and task",
    "Proof",
    "The app still owns",
    "Decision log",
  ]);
  for (const row of requestTable) expect(row.Title, row.ID).toBe(titles.get(row.ID ?? ""));

  const backlogTable = tableIn(section(gate, "Raised backlog items"));
  expect(backlogTable.map((row) => row["Title (request heading)"])).toEqual(headings);
  expect(Object.keys(backlogTable[0] ?? {})).toEqual([
    "ID",
    "Title (request heading)",
    "Status",
    "Release",
    "Plan and task",
    "Proof",
    "The app still owns",
    "Decision log",
  ]);

  const boundaries = tableIn(section(gate, "Boundary decisions"));
  expect(boundaries.map((row) => (row.Boundary ?? "").replace(/\.$/, ""))).toEqual(boundaryLeads(request));
  expect(Object.keys(boundaries[0] ?? {})).toEqual(["Boundary", "Decision log", "Spec section it changed or kept"]);
  expect(boundaries.every((row) => (row["Spec section it changed or kept"] ?? "").length > 0)).toBe(true);
});

test("adoption_gate_delivered_rows_name_proofs_that_exist", () => {
  const gate = readFileSync(gatePath, "utf8");
  const rows = [...tableIn(section(gate, "Requests")), ...tableIn(section(gate, "Raised backlog items"))].filter(
    (row) => row.Status === "delivered",
  );
  expect(rows.length).toBeGreaterThan(0);

  const source = checkoutSources();
  const bench = readFileSync(join(root, "plans/evidence/056-bench.md"), "utf8");
  const logs = acceptanceLogs();

  for (const row of rows) {
    const label = row.ID ?? "";
    const release = row.Release ?? "";
    expect(["0.4.1", "0.5.0", "0.4.1; 0.5.0"], label).toContain(release);
    if (release.includes("0.5.0")) expect(release, label).not.toContain("candidate");
    expect(release, label).not.toBe("—");

    assertLinks(row["Plan and task"] ?? "", `${label} plan`);
    expect(row["Plan and task"], label).toMatch(/\bT\d/);

    const proof = row.Proof ?? "";
    const tests = [...proof.matchAll(/`([a-z][a-z0-9_]+)`/g)].map((match) => match[1] ?? "");
    const benches = [...proof.matchAll(/056-bench\.md\s+`([^`]+)`\s+pass/g)].map((match) => match[1] ?? "");
    expect(tests.length + benches.length, label).toBeGreaterThan(0);
    for (const name of tests) expect(source.includes(name), `${label}: test ${name}`).toBe(true);
    for (const stage of benches) expect(bench.includes(`### ${stage}: pass`), `${label}: bench ${stage}`).toBe(true);

    let acceptanceRefs = 0;
    for (const match of proof.matchAll(/\b(042|049|056)-acceptance\.md\s+((?:`[^`]+`(?:\s*,\s*)?)+)/g)) {
      const log = match[1] ?? "";
      for (const idMatch of (match[2] ?? "").matchAll(/`([^`]+)`/g)) {
        const id = idMatch[1] ?? "";
        acceptanceRefs++;
        const result = logs[log]?.get(id);
        expect(result, `${label}: ${log}-acceptance ${id}`).toBe("pass");
      }
    }
    expect(acceptanceRefs, label).toBeGreaterThan(0);
  }
});

test("adoption_gate_declined_rows_link_an_existing_decision_log", () => {
  const gate = readFileSync(gatePath, "utf8");
  const rows = [...tableIn(section(gate, "Requests")), ...tableIn(section(gate, "Raised backlog items"))];
  const declined = rows.filter((row) => row.Status === "declined");
  expect(declined).toHaveLength(1);
  for (const row of declined) {
    const label = row.ID ?? "";
    expect(row["Decision log"], label).not.toBe("—");
    assertLinks(row["Decision log"] ?? "", `${label} decision log`);
    for (const target of links(row["Decision log"] ?? "")) {
      const text = readFileSync(resolveLink(target), "utf8");
      expect(text.toLowerCase(), `${label} owner`).toContain("owner");
    }
  }
  for (const row of rows) {
    const log = row["Decision log"] ?? "";
    if (log !== "—") assertLinks(log, `${row.ID} decision log`);
  }
  for (const row of tableIn(section(gate, "Boundary decisions"))) {
    assertLinks(row["Decision log"] ?? "", `${row.Boundary ?? "boundary"} decision log`);
  }
});

test("adoption_gate_counts_match_its_rows", () => {
  const gate = readFileSync(gatePath, "utf8");
  const rows = [...tableIn(section(gate, "Requests")), ...tableIn(section(gate, "Raised backlog items"))];
  const allowed = new Set(["delivered", "declined", "open"]);
  const counts = { delivered: 0, declined: 0, open: 0 };
  for (const row of rows) {
    expect(allowed.has(row.Status ?? ""), `${row.ID}: ${row.Status}`).toBe(true);
    counts[row.Status as keyof typeof counts]++;
  }
  const match = gate.match(/^Counts: (\d+) delivered, (\d+) declined, (\d+) open\./m);
  expect(match).not.toBeNull();
  expect(Number(match?.[1])).toBe(counts.delivered);
  expect(Number(match?.[2])).toBe(counts.declined);
  expect(Number(match?.[3])).toBe(counts.open);
  expect(counts.delivered + counts.declined + counts.open).toBe(65);
  expect(gate).toContain("The gate is met when no row is `open`");
  expect(
    gate
      .trimEnd()
      .endsWith(
        "The gate is met when no row is `open`; no row is open, and the 0.5.0 release is verified from the registry ([release evidence](056-release.md)).",
      ),
  ).toBe(true);
});

import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Json } from "../formats/tree.ts";
import { type RecordMigration, recordMigrations } from "../store/migrations.ts";
import { checkDirectory, checkDocuments, type Doc, type DocumentCheck, type Install, readDocuments } from "./check.ts";

/** A document a migration rewrites, with the migration headings that apply to it in order. */
export type PlannedChange = { readonly file: string; readonly format: string; readonly headings: readonly string[] };

export type MigrateResult =
  | { readonly code: 0; readonly nothing: true }
  | {
      readonly code: 0 | 1;
      readonly changes: readonly PlannedChange[];
      /** Packages a break reaches. They are never rewritten: their hash covers their content, so the author repacks. */
      readonly packages: readonly PlannedChange[];
      /** With `write`: the rewritten documents that failed validation, in which case nothing was written. */
      readonly invalid?: readonly DocumentCheck[];
      /** With `write`, after writing: the checks of `liveframe check` over the directory. */
      readonly check?: readonly DocumentCheck[];
    };

const parts = (version: string) => version.split(".").map(Number);

/** Whether release `a` is at or before release `b` (both `X.Y.Z`). */
function atOrBefore(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return true;
}

/** Applies every migration registered up to `to`, in order, to each document of its format. */
function plan(docs: readonly Doc[], migrations: readonly RecordMigration[], to: string) {
  const changes: (PlannedChange & { readonly doc: Json })[] = [];
  const packages: PlannedChange[] = [];
  for (const { file, doc, format } of docs) {
    if (format === null) continue;
    let current = doc as Json;
    const headings: string[] = [];
    for (const migration of migrations) {
      if (migration.format !== format || !atOrBefore(migration.release, to)) continue;
      const next = migration.migrate(current);
      if (next === undefined || JSON.stringify(next) === JSON.stringify(current)) continue;
      current = next;
      headings.push(migration.heading);
    }
    if (headings.length === 0) continue;
    if (format === "liveframe-package/1") packages.push({ file, format, headings });
    else changes.push({ file, format, headings, doc: current });
  }
  return { changes, packages };
}

/**
 * Plans, and with `write` applies, the registered record migrations to the documents under `dir`. Every
 * rewritten document is validated, against the others as rewritten, before anything is written; one failure
 * writes nothing. Each file is written to a temporary file and renamed into place. Packages are never rewritten.
 */
export async function migrateDirectory(
  dir: string,
  options: { to: string; write?: boolean; install?: Install; migrations?: readonly RecordMigration[] },
): Promise<MigrateResult> {
  const { docs } = await readDocuments(dir);
  const { changes, packages } = plan(docs, options.migrations ?? recordMigrations, options.to);
  if (changes.length === 0 && packages.length === 0) return { code: 0, nothing: true };
  const summary = (change: PlannedChange) => ({ file: change.file, format: change.format, headings: change.headings });
  const planned = { changes: changes.map(summary), packages };
  if (!options.write || changes.length === 0) return { code: 1, ...planned };

  const rewritten = new Map(changes.map((change) => [change.file, change.doc]));
  const next = docs.map((item) => (rewritten.has(item.file) ? { ...item, doc: rewritten.get(item.file) } : item));
  const report = await checkDocuments(next, options.install ? { install: options.install } : {});
  const invalid = report.filter((entry) => rewritten.has(entry.file) && "ok" in entry && !entry.ok);
  if (invalid.length > 0) return { code: 1, ...planned, invalid };

  const temps: [string, string][] = [];
  try {
    for (const [file, doc] of rewritten) {
      const temp = `${join(dir, file)}.${randomUUID()}.tmp`;
      temps.push([temp, join(dir, file)]);
      await writeFile(temp, `${JSON.stringify(doc, null, 2)}\n`, { flag: "wx" });
    }
    for (const [temp, file] of temps) await rename(temp, file);
  } finally {
    for (const [temp] of temps) await rm(temp, { force: true });
  }
  const check = await checkDirectory(dir, options.install ? { install: options.install } : {});
  const failed = packages.length > 0 || check.some((entry) => "ok" in entry && !entry.ok);
  return { code: failed ? 1 : 0, ...planned, check };
}

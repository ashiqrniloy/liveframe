import { readdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { LiveframeError, Result } from "../errors.ts";
import { type Capabilities, validateCapabilities } from "../formats/capabilities.ts";
import { type Catalog, validateCatalog } from "../formats/catalog.ts";
import { type DesignSystem, validateDesignSystem } from "../formats/design-system.ts";
import { validateManifest } from "../formats/manifest.ts";
import {
  validatePlacement,
  validatePlacementOverride,
  validateState,
  validateStyleRecord,
} from "../formats/records.ts";
import { validateServedRecord } from "../formats/served.ts";
import { validateTheme } from "../formats/theme.ts";
import { checkPackages } from "../pack/check.ts";
import { isRecord } from "../schema.ts";
import { validateTemplate } from "../template/document.ts";

/** One document's result. A file with no known `format` and no store position is `skipped`, never `ok`. */
export type DocumentCheck =
  | {
      readonly file: string;
      readonly format: string;
      readonly ok: boolean;
      readonly errors: readonly LiveframeError[];
      readonly migration?: string;
    }
  | { readonly file: string; readonly format: null; readonly skipped: true };

/** A registered break to a stored format: an error of `kind` at or under `pointer` is fixed by `migration`. */
export type DocumentBreak = {
  readonly format: string;
  readonly kind: string;
  readonly pointer: string;
  readonly migration: string;
};

export type Install = { readonly catalog: Catalog; readonly capabilities: Capabilities };
/** A parsed file, its path relative to the directory, and the format it is checked as. */
export type Doc = { readonly file: string; readonly doc: unknown; readonly format: string | null };

const formats = [
  "liveframe-catalog/1",
  "liveframe-capabilities/1",
  "liveframe-theme/1",
  "liveframe-design-system/1",
  "liveframe-manifest/1",
  "liveframe-package/1",
  "liveframe-template/1",
  "liveframe-served/1",
];

const invalid = (message: string): LiveframeError[] => [{ kind: "invalid-document", pointer: "", message }];
const fail = (message: string): Result<never> => ({ ok: false, errors: invalid(message) });

/** The format a file is checked as: its `fileStore` position first, then its declared `format`. */
export function formatOf(file: string, doc: unknown): string | null {
  const [top, ...rest] = file.split("/");
  if ((top === "placements" && rest.length === 1) || (top === "history" && rest.length === 2)) return "placement";
  if (top === "overrides" && rest.length === 2) return "placement-override";
  if (top === "styles" && rest.length === 3) return "style";
  if (top === "states") return "state";
  if (top === "packages" && rest.length === 2) return "liveframe-package/1";
  const format = isRecord(doc) ? doc.format : undefined;
  return typeof format === "string" && formats.includes(format) ? format : null;
}

/**
 * The break-to-heading table, read from the release registers: each entry's optional `documents` list names
 * the stored-document errors it explains. Only the core registers ship; `register-0.5.0.json` points at `docs/migration-0.5.md`.
 */
export async function readBreaks(registerDir: URL): Promise<DocumentBreak[]> {
  let names: string[];
  try {
    names = (await readdir(registerDir)).filter((name) => /^register-\d+\.\d+\.\d+\.json$/.test(name));
  } catch {
    return [];
  }
  const breaks: DocumentBreak[] = [];
  for (const name of names.sort()) {
    const [, minor] = /^register-(\d+\.\d+)\./.exec(name) ?? [];
    const entries: unknown = await Bun.file(new URL(name, registerDir)).json();
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!isRecord(entry) || typeof entry.migration !== "string" || !Array.isArray(entry.documents)) continue;
      for (const match of entry.documents)
        if (isRecord(match))
          breaks.push({
            format: String(match.format),
            kind: String(match.kind),
            pointer: String(match.pointer),
            migration: `docs/migration-${minor}.md: ${entry.migration}`,
          });
    }
  }
  return breaks;
}

function migrationFor(format: string, errors: readonly LiveframeError[], breaks: readonly DocumentBreak[]) {
  for (const error of errors)
    for (const entry of breaks)
      if (
        entry.format === format &&
        entry.kind === error.kind &&
        (error.pointer === entry.pointer || error.pointer.startsWith(`${entry.pointer}/`))
      )
        return entry.migration;
  return undefined;
}

/** Checks one document; formats that need the install say so instead of passing. */
async function checkOne(item: Doc, docs: readonly Doc[], install: Install | undefined): Promise<Result<unknown>> {
  const { doc, format } = item;
  if (format === "liveframe-catalog/1") return validateCatalog(doc);
  if (format === "liveframe-capabilities/1") return validateCapabilities(doc);
  if (format === "placement") return validatePlacement(doc);
  if (format === "placement-override") return validatePlacementOverride(doc);
  if (format === "liveframe-served/1") return validateServedRecord(doc);
  if (format === "state") return validateState(doc);
  if (format === "style") {
    const record = validateStyleRecord(doc);
    if (!record.ok || !install) return record;
    const kind = record.value.kind === "theme" ? "liveframe-theme/1" : "liveframe-design-system/1";
    const body = await checkOne({ ...item, doc: record.value.body, format: kind }, docs, install);
    return body.ok ? record : { ok: false, errors: body.errors.map((e) => ({ ...e, pointer: `/body${e.pointer}` })) };
  }
  if (!install) return fail(`A ${format} document needs --catalog and --capabilities to be checked`);
  return checkInstalled(item, docs, install);
}

/** The formats checked against the installed catalog and capabilities. */
async function checkInstalled(item: Doc, docs: readonly Doc[], install: Install): Promise<Result<unknown>> {
  const { doc, format } = item;
  if (format === "liveframe-theme/1") return validateTheme(doc, install.catalog.vocabulary);
  if (format === "liveframe-design-system/1") {
    const registry: Record<string, DesignSystem> = {};
    for (const other of docs)
      if (other.format === "liveframe-design-system/1" && isRecord(other.doc) && typeof other.doc.id === "string")
        registry[other.doc.id] ??= other.doc as DesignSystem;
    return validateDesignSystem(doc, { catalog: install.catalog, registry });
  }
  if (format === "liveframe-manifest/1") return validateManifest(doc, install);
  if (format === "liveframe-package/1") {
    // No runner: a package is verified, never run (law 1).
    const [report] = await checkPackages([doc], install);
    return report?.ok ? { ok: true, value: doc } : { ok: false, errors: report?.errors ?? [] };
  }
  // A template is checked against the one manifest stored beside it.
  const beside = docs.filter((o) => o.format === "liveframe-manifest/1" && dirname(o.file) === dirname(item.file));
  if (beside.length !== 1) return fail("A template needs exactly one manifest in its directory to be checked");
  const manifest = validateManifest(beside[0]?.doc, install);
  if (!manifest.ok) return fail(`The manifest beside this template is invalid: ${beside[0]?.file}`);
  return validateTemplate(doc, { ...install, manifest: manifest.value });
}

/** Every JSON file under `dir`, sorted and parsed; a file that does not parse is reported, not returned. */
export async function readDocuments(dir: string): Promise<{ docs: Doc[]; unreadable: DocumentCheck[] }> {
  const files = (await Array.fromAsync(new Bun.Glob("**/*.json").scan({ cwd: dir }))).sort();
  const docs: Doc[] = [];
  const unreadable: DocumentCheck[] = [];
  for (const file of files) {
    let doc: unknown;
    try {
      doc = await Bun.file(`${dir}/${file}`).json();
    } catch {
      unreadable.push({ file, format: "", ok: false, errors: invalid("Invalid JSON") });
      continue;
    }
    docs.push({ file, doc, format: formatOf(file, doc) });
  }
  return { docs, unreadable };
}

/** Checks `docs` as one directory: a template finds its manifest, and a design system its parents, among them. */
export async function checkDocuments(
  docs: readonly Doc[],
  options: { install?: Install; breaks?: readonly DocumentBreak[] } = {},
): Promise<DocumentCheck[]> {
  const report: DocumentCheck[] = [];
  for (const item of docs) {
    if (item.format === null) {
      report.push({ file: item.file, format: null, skipped: true });
      continue;
    }
    const result = await checkOne(item, docs, options.install);
    const errors = result.ok ? [] : result.errors;
    const migration = migrationFor(item.format, errors, options.breaks ?? []);
    report.push({ file: item.file, format: item.format, ok: result.ok, errors, ...(migration && { migration }) });
  }
  return report;
}

/**
 * Validates every JSON document under `dir` with its format's install-time validator, and, in a `fileStore`
 * layout, its placements, style records and states. It reads only: nothing is written and no widget code runs.
 */
export async function checkDirectory(
  dir: string,
  options: { install?: Install; breaks?: readonly DocumentBreak[] } = {},
): Promise<DocumentCheck[]> {
  const { docs, unreadable } = await readDocuments(dir);
  const report = [...unreadable, ...(await checkDocuments(docs, options))];
  return report.sort((a, b) => (a.file < b.file ? -1 : 1));
}

/**
 * The conformance corpus case reader and runner, shared by the corpus test and
 * the release corpus replay (`scripts/release/corpus-replay.ts`), which reads
 * older releases' corpora from their tags.
 */
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlacement, validatePlacementOverride, validateStyleRecord } from "../formats/records.ts";
import { validateServedRecord } from "../formats/served.ts";
import {
  applyPatch,
  compileValidator,
  type LiveframeError,
  type Result,
  type UiTree,
  validateCapabilities,
  validateCatalog,
  validateDesignSystem,
  validateManifest,
  validateTheme,
} from "../index.ts";
import { classifyPackageChange } from "../pack/change.ts";
import { canonicalJson } from "../pack/hash.ts";
import { verifyPackage } from "../pack/verify.ts";
import { type BoundInputs, renderBound, renderElements } from "../sdk/elements.ts";
import type { WidgetInputs } from "../sdk/types.ts";
import { rebasePlacement } from "../store/customize.ts";
import { renderTemplate, type TemplateLimits, validateTemplate } from "../template/index.ts";

export const FORMATS = [
  "catalog",
  "theme",
  "design-system",
  "capabilities",
  "manifest",
  "ui-tree",
  "tree-patch",
  "package",
  "package-change",
  "placement",
  "placement-override",
  "placement-rebase",
  "style-record",
  "served",
  "elements",
  "template",
] as const;
export type Format = (typeof FORMATS)[number];

// `prev` is the older package of a `package-change` case; its `doc` is the newer one.
// A `placement-rebase` case's `doc` is the placement; `package` is the new version, `overrides` and `readers` arrays.
const SUPPORT_ROLES = new Set([
  "base",
  "catalog",
  "capabilities",
  "manifest",
  "overrides",
  "package",
  "prev",
  "readers",
  "theme",
  "designSystem",
  "vocabulary",
]);

/** The checkout's corpus root. */
export const corpusRoot = fileURLToPath(new URL("../../conformance/corpus/", import.meta.url));

export type ExpectedError = { readonly kind: LiveframeError["kind"]; readonly pointer: string };
/** A successful case may pin the exact value (`package-change` pins its report, `placement-rebase` its record), compared as canonical JSON. */
export type Expectation =
  | { readonly ok: true; readonly value?: unknown }
  | { readonly ok: false; readonly errors: readonly ExpectedError[] };
export type CorpusCase = {
  /** The case file relative to its corpus root, such as `ui-tree/valid.json`. */
  readonly label: string;
  readonly format: Format;
  readonly file: string;
  readonly inputs: Readonly<Record<string, string>>;
  readonly doc: unknown;
  readonly support: Readonly<Record<string, unknown>>;
  readonly options: Readonly<{ maxErrors?: number; limits?: { nodes?: number; depth?: number; bytes?: number } }>;
  readonly expect: Expectation;
  readonly render?: {
    readonly inputs: WidgetInputs;
    readonly limits?: TemplateLimits;
    readonly expect: Expectation;
  };
  /** An `elements` case with `bound` renders its document as a data-bound surface (spec §7.2). */
  readonly bound?: BoundInputs;
};

/** What running a case produced: its validation result, and for a template with `render`, the render result. */
export type CaseOutcome = { readonly result: Result<unknown>; readonly render?: Result<unknown> };

function fail(label: string, message: string): never {
  throw new Error(`${label}: ${message}`);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function documentPath(root: string, caseFile: string, path: string): string {
  if (isAbsolute(path)) fail(caseFile, `input path must be relative: ${path}`);
  const resolved = resolve(dirname(caseFile), path);
  const inside = relative(root, resolved);
  if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    fail(caseFile, `input path escapes the corpus root: ${path}`);
  return resolved;
}

async function readJson(path: string): Promise<unknown> {
  try {
    return await Bun.file(path).json();
  } catch (error) {
    fail(path, error instanceof Error ? error.message : String(error));
  }
}

function parseExpectation(label: string, value: unknown): Expectation {
  if (!record(value) || typeof value.ok !== "boolean") fail(label, "expect must carry an ok boolean");
  if (value.ok) return "value" in value ? { ok: true, value: value.value } : { ok: true };
  if (!Array.isArray(value.errors)) fail(label, "a failing case lists its errors");
  const errors = value.errors.map((entry) => {
    if (!record(entry) || typeof entry.kind !== "string" || typeof entry.pointer !== "string")
      fail(label, "each expected error needs kind and pointer strings");
    return { kind: entry.kind as LiveframeError["kind"], pointer: entry.pointer };
  });
  return { ok: false, errors };
}

function parseCase(root: string, file: string, raw: unknown): CorpusCase {
  if (!record(raw) || !record(raw.inputs)) fail(file, "expected { inputs, options, expect }");
  const label = relative(root, file).split(sep).join("/");
  const format = label.split("/")[0] as Format;
  if (!FORMATS.includes(format)) fail(file, `unknown corpus format ${format}`);
  if (typeof raw.inputs.doc !== "string") fail(file, "inputs.doc must name a JSON file");
  const inputs: Record<string, string> = {};
  for (const [role, path] of Object.entries(raw.inputs)) {
    if (typeof path !== "string") fail(file, `input ${role} must name a JSON file`);
    inputs[role] = path;
  }
  const options = raw.options ?? {};
  if (!record(options)) fail(file, "options must be an object");
  for (const key of Object.keys(options)) {
    if (key !== "maxErrors" && key !== "limits") fail(file, `unknown option ${key}`);
    if (format !== "ui-tree" && format !== "elements") fail(file, `${key} is only valid on ui-tree/elements`);
  }
  const expect = parseExpectation(file, raw.expect);
  let render: CorpusCase["render"];
  if (raw.render !== undefined) {
    if (format !== "template" || !expect.ok) fail(file, "render requires a successful template install expectation");
    if (!record(raw.render) || !record(raw.render.inputs)) fail(file, "render must carry an inputs object");
    const { params, state, data, context } = raw.render.inputs;
    if ([params, state, data, context].includes(undefined))
      fail(file, "render inputs need params, state, data and context");
    const { limits } = raw.render;
    if (limits !== undefined && !record(limits)) fail(file, "render limits must be an object");
    render = {
      inputs: raw.render.inputs as WidgetInputs,
      ...(limits && { limits }),
      expect: parseExpectation(`${file} render`, raw.render.expect),
    };
  }
  const { bound } = raw;
  if (bound !== undefined && (format !== "elements" || !record(bound) || !("data" in bound)))
    fail(file, "bound is only valid on elements and must carry data");
  return {
    label,
    format,
    file,
    inputs,
    ...(bound !== undefined && { bound: bound as BoundInputs }),
    doc: undefined,
    support: {},
    options: options as CorpusCase["options"],
    expect,
    ...(render && { render }),
  };
}

/** Reads every case under `root` (`<format>/<case>.json`), with its document and support documents. */
export async function loadCases(root: string = corpusRoot): Promise<readonly CorpusCase[]> {
  const files = [...new Bun.Glob("*/*.json").scanSync({ cwd: root, onlyFiles: true })]
    .map((file) => file.split(sep).join("/"))
    .filter((file) => !file.startsWith("common/"))
    .sort();
  const cache = new Map<string, Promise<unknown>>();
  const read = (path: string) => {
    let value = cache.get(path);
    if (!value) {
      value = readJson(path);
      cache.set(path, value);
    }
    return value;
  };
  const cases: CorpusCase[] = [];
  for (const name of files) {
    const file = join(root, name);
    const parsed = parseCase(root, file, await read(file));
    const support: Record<string, unknown> = {};
    for (const [role, path] of Object.entries(parsed.inputs)) {
      if (role === "doc") continue;
      if (!SUPPORT_ROLES.has(role)) fail(parsed.label, `unknown input role ${role}`);
      support[role] = await read(documentPath(root, file, path));
    }
    const docPath = parsed.inputs.doc;
    if (!docPath) fail(parsed.label, "inputs.doc is missing");
    cases.push({ ...parsed, doc: await read(documentPath(root, file, docPath)), support });
  }
  return cases;
}

/** Runs one case through the checkout's validators. May throw where a validator compiles invalid inputs. */
export function runCase(corpusCase: CorpusCase): CaseOutcome {
  const support = corpusCase.support;
  switch (corpusCase.format) {
    case "catalog":
      return { result: validateCatalog(corpusCase.doc) };
    case "theme":
      return { result: validateTheme(corpusCase.doc, support.vocabulary as never) };
    case "design-system": {
      const registry: Record<string, unknown> = {};
      const doc = corpusCase.doc;
      if (record(doc) && typeof doc.id === "string") registry[doc.id] = doc;
      const parent = support.designSystem;
      if (record(parent) && typeof parent.id === "string") registry[parent.id] = parent;
      return {
        result: validateDesignSystem(corpusCase.doc, {
          catalog: support.catalog as never,
          registry: registry as never,
        }),
      };
    }
    case "capabilities":
      return { result: validateCapabilities(corpusCase.doc) };
    case "manifest":
      return {
        result: validateManifest(corpusCase.doc, {
          catalog: support.catalog as never,
          capabilities: support.capabilities as never,
        }),
      };
    case "package":
      return {
        result: verifyPackage(corpusCase.doc, {
          catalog: support.catalog as never,
          capabilities: support.capabilities as never,
        }),
      };
    case "package-change":
      return {
        result: classifyPackageChange(support.prev as never, corpusCase.doc as never, support.capabilities as never),
      };
    case "placement":
      return { result: validatePlacement(corpusCase.doc) };
    case "placement-override":
      return { result: validatePlacementOverride(corpusCase.doc) };
    case "placement-rebase": {
      const rebased = rebasePlacement(corpusCase.doc, support.package as never, {
        overrides: (support.overrides ?? []) as unknown[],
        readers: (support.readers ?? []) as unknown[],
      });
      // A placement that fits pins the next record; one that needs review lists its pointers.
      return { result: rebased.fits ? { ok: true, value: rebased.placement } : { ok: false, errors: rebased.review } };
    }
    case "style-record":
      return { result: validateStyleRecord(corpusCase.doc) };
    case "served":
      return { result: validateServedRecord(corpusCase.doc) };
    case "tree-patch": {
      const applied = applyPatch(support.base as UiTree, corpusCase.doc);
      if (!applied.ok) return { result: applied };
      return {
        result: compileValidator({
          catalog: support.catalog as never,
          capabilities: support.capabilities as never,
          manifest: support.manifest as never,
        }).validateTree(applied.value),
      };
    }
    case "ui-tree": {
      const validator = compileValidator({
        catalog: support.catalog as never,
        capabilities: support.capabilities as never,
        manifest: support.manifest as never,
      });
      return { result: validator.validateTree(corpusCase.doc, corpusCase.options) };
    }
    case "template": {
      const catalog = validateCatalog(support.catalog);
      const capabilities = validateCapabilities(support.capabilities);
      if (!catalog.ok || !capabilities.ok) return { result: catalog.ok ? capabilities : catalog };
      const manifest = validateManifest(support.manifest, {
        catalog: catalog.value,
        capabilities: capabilities.value,
      });
      if (!manifest.ok) return { result: manifest };
      const context = {
        catalog: catalog.value,
        capabilities: capabilities.value,
        manifest: manifest.value,
      };
      const installed = validateTemplate(corpusCase.doc, context);
      if (!installed.ok || !corpusCase.render) return { result: installed };
      const { inputs, limits } = corpusCase.render;
      const rendered = renderTemplate(installed.value, inputs, {
        validator: compileValidator(context),
        surfaceId: "corpus",
        revision: 1,
        maxErrors: 20,
        ...(limits && { limits }),
      });
      return { result: installed, render: rendered };
    }
    case "elements": {
      const validator = compileValidator({
        catalog: support.catalog as never,
        capabilities: support.capabilities as never,
        manifest: support.manifest as never,
      });
      const options = { validator, surfaceId: "corpus", revision: 1, ...corpusCase.options };
      const { bound } = corpusCase;
      return {
        result: bound ? renderBound(corpusCase.doc, bound, options) : renderElements(corpusCase.doc, options),
      };
    }
  }
}

function pair(error: ExpectedError): string {
  return `${error.kind}\u0000${error.pointer}`;
}

/** Throws when `result` does not match `expectation`: ok-ness, then the exact `(kind, pointer)` set. */
export function checkResult(label: string, result: Result<unknown>, expectation: Expectation): void {
  if (expectation.ok) {
    if (!result.ok)
      fail(label, `expected ok, got ${result.errors.map((error) => `${error.kind} ${error.pointer}`).join("; ")}`);
    if ("value" in expectation && canonicalJson(result.value) !== canonicalJson(expectation.value))
      fail(label, `expected ${canonicalJson(expectation.value)}, got ${canonicalJson(result.value)}`);
    return;
  }
  if (result.ok) fail(label, "expected failure, got ok");
  if (result.errors.length > 20) fail(label, `returned ${result.errors.length} errors; the bound is 20`);
  const actual = new Set(result.errors.map(pair));
  const expected = new Set(expectation.errors.map(pair));
  if (actual.size !== expected.size || [...expected].some((entry) => !actual.has(entry)))
    fail(label, `expected ${[...expected].join(" | ") || "no errors"}, got ${[...actual].join(" | ") || "no errors"}`);
}

/** Runs a case and checks both its validation and, for a template with `render`, its render expectation. */
export function checkCase(corpusCase: CorpusCase): void {
  const outcome = runCase(corpusCase);
  checkResult(corpusCase.label, outcome.result, corpusCase.expect);
  if (corpusCase.render && outcome.render)
    checkResult(`${corpusCase.label} render`, outcome.render, corpusCase.render.expect);
}

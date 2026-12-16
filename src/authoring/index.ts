import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { type Capabilities, isRecord } from "../formats/capabilities.ts";
import type { Catalog, Definition } from "../formats/catalog.ts";
import { validateJson } from "../formats/json.ts";
import {
  type Manifest,
  NO_LOCAL,
  validateLocal,
  validateManifest,
  validateManifestShape,
} from "../formats/manifest.ts";
import { type Scenario, validateScenario, type WidgetPackage } from "../formats/package.ts";
import type { ActionStatus, Json, UiTree } from "../formats/tree.ts";
import { errorMessage, pointerSegment, queue, utf8Length } from "../internal.ts";
import { outcomeScenarios, outcomeStatuses } from "../pack/outcome.ts";
import { pack } from "../pack/pack.ts";
import type {
  AuthoringHooks,
  LoadedPackage,
  PackageRef,
  PreviewBinding,
  PreviewSession,
} from "../preview/authoring.ts";
import {
  type CaptureBackend,
  type CapturedCell,
  CaptureError,
  type CaptureMedia,
  type CaptureMediaOptions,
  type CellLayout,
  capture,
} from "../preview/capture/index.ts";
import { captureLocalError } from "../preview/local.ts";
import type { Runner } from "../preview/runner.ts";
import { createDraftSession, livePreviewError } from "../preview/session.ts";
import { compiledValidator } from "../runner-kit/cache.ts";
import { librarySpecifier } from "../runner-kit/link.ts";
import { checkBoundNodes, ephemeralManifest, renderBound, renderElements } from "../sdk/elements.ts";
import {
  generate,
  generateDefinitions,
  generateDigest,
  generateElementsSchema,
  generateTemplateSchema,
} from "../sdk/gen.ts";
import type { RenderLimits } from "../sdk/render.ts";
import { normalizeStrictElements, normalizeStrictTemplate } from "../sdk/strict.ts";
import { patchTemplate, type TemplatePatchOp } from "../template/patch.ts";
import { hostListProblem } from "../url.ts";
import { compileValidator } from "../validate/compile.ts";
import { complete } from "../validate/complete.ts";
import { findNode } from "../validate/patch.ts";
import { compileSchema } from "../validate/schema.ts";
import { type JsonWalk, walkJson } from "../validate/structure.ts";
import { checkAll, nodes, type ScenarioStatus } from "./checks.ts";
import { type DiffInput, diffPackages, type PackageDiff } from "./diff.ts";
import { boundedDirectoryDraft, MAX_DRAFT_BYTES } from "./draft-limits.ts";

export type { AuthoringHooks, LoadedPackage, PackageRef } from "../preview/authoring.ts";
export type { DiffInput, DiffSide, PackageDiff, ScenarioDiff } from "./diff.ts";

export type AuthoringOptions = AuthoringHooks & {
  readonly catalog: Catalog;
  readonly capabilities: Capabilities;
  /**
   * Runs every draft. Passing `workerRunner()` or `inProcessRunner()` chooses to run agent-written code with this
   * process's permissions; give an agent you do not trust an isolated runner such as `quickjsRunner()`.
   */
  readonly runner: Runner;
  /** The deployment's URL hosts: every draft is checked as `compileValidator({ urlHosts })` checks it. */
  readonly urlHosts?: readonly string[];
  readonly limits?: RenderLimits;
  readonly preview?: (binding: PreviewBinding) => Promise<{ readonly url: string; close(): Promise<void> }>;
  readonly capture?: CaptureBackend;
  /**
   * Hosts a captured preview page may reach besides its own origin. Default `[]`: every other request is
   * blocked. Invalid values throw LiveframeFailure at /captureAllowHosts.
   */
  readonly captureAllowHosts?: readonly string[];
  /** Per-call capture cell bound: integer 1–48, default 12. Invalid values throw LiveframeFailure. */
  readonly maxCaptureCells?: number;
  readonly exposeMeta?: boolean;
  /**
   * Library packages the host supplies to drafts that import `liveframe:lib/<id>@<version>`. Only the host sets
   * this: no tool adds, changes or removes one, and `list_libraries` shows the agent what is here.
   */
  readonly libraries?: readonly WidgetPackage[];
};

/** One host-supplied library as the agent sees it: what to import and which names it may read. */
export type LibrarySummary = {
  id: string;
  version: string;
  hash: string;
  exports: readonly string[];
  /** The import specifier a draft uses. */
  specifier: string;
  description?: string;
};

type OpenedPackage = PackageRef &
  Pick<WidgetPackage, "manifest" | "scenarios"> &
  (
    | { kind: "template"; template: NonNullable<WidgetPackage["template"]> }
    | { kind: "code"; sourcesAvailable: false }
    | { kind: "code"; sourcesAvailable: true; files: Readonly<Record<string, string>>; entry: string }
  );

function plainObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && [null, Object.prototype].includes(Object.getPrototypeOf(value));
}

const semver =
  /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const slotPattern = /^[A-Za-z0-9._-]+$/;

function checkProposalId(answer: unknown, message: string): Result<string> {
  if (!plainObject(answer)) return failure("render-failed", "", message);
  const { proposalId } = answer;
  if (
    typeof proposalId !== "string" ||
    proposalId.length < 1 ||
    proposalId.length > 256 ||
    loneSurrogate.test(proposalId)
  )
    return failure("render-failed", "", message);
  return success(proposalId);
}

function checkPlacementProposal(input: unknown): Result<{ package: PackageRef; slot: string; params: Json }> {
  if (!plainObject(input)) return failure("invalid-document", "", "Expected a placement proposal");
  for (const key of Object.keys(input))
    if (!["package", "slot", "params"].includes(key))
      return failure("invalid-document", `/${pointerSegment(key)}`, "Unexpected placement proposal field");
  const pkg = checkRef(input.package);
  if (!pkg.ok) return { ok: false, errors: rooted("/package", pkg.errors) };
  const { slot } = input;
  if (typeof slot !== "string" || slot.length < 1 || slot.length > 64 || !slotPattern.test(slot))
    return failure("invalid-document", "/slot", "Expected a slot name (1–64 characters of A-Z, a-z, 0-9, ., _, -)");
  if (!Object.hasOwn(input, "params")) return failure("invalid-document", "/params", "Expected placement params");
  const params = validateJson(input.params);
  if (!params.ok) return { ok: false, errors: rooted("/params", params.errors) };
  return success({
    package: pkg.value,
    slot,
    params: JSON.parse(JSON.stringify(params.value)) as Json,
  });
}

function checkRef(ref: unknown): Result<PackageRef> {
  if (!plainObject(ref)) return failure("invalid-document", "", "Expected a package reference");
  const { id, version, hash } = ref;
  if (typeof id !== "string" || id.length > 64 || !/^[a-z][a-zA-Z0-9.-]*$/.test(id))
    return failure("invalid-document", "/id", "Expected a package id");
  const match = typeof version === "string" && version.length <= 64 && semver.exec(version);
  if (!match || match[1]?.split(".").some((part) => /^0[0-9]+$/.test(part)))
    return failure("invalid-document", "/version", "Expected a semantic version");
  if (typeof hash !== "string" || !/^sha256-[0-9a-f]{64}$/.test(hash))
    return failure("invalid-document", "/hash", "Expected a package hash");
  for (const key of Object.keys(ref))
    if (!["id", "version", "hash"].includes(key))
      return failure("invalid-document", `/${pointerSegment(key)}`, "Unexpected package reference field");
  return success({ id, version, hash });
}

function openedPackage(pkg: WidgetPackage, loaded: LoadedPackage, options: AuthoringOptions): OpenedPackage {
  const { manifest, scenarios, hash, template } = pkg;
  const { meta: _, ...visible } = manifest;
  const common = {
    id: manifest.id,
    version: manifest.version,
    hash,
    manifest: options.exposeMeta ? manifest : visible,
    scenarios,
  };
  if (template !== undefined) return { ...common, kind: "template", template };
  const { files: supplied, entry } = loaded;
  const files = plainObject(supplied) ? { ...supplied } : undefined;
  if (typeof entry === "string" && files && Object.values(files).every((file) => typeof file === "string")) {
    const packed = pack({ files, entry, manifest, scenarios }, options);
    if (packed.ok && packed.value.hash === hash)
      return { ...common, kind: "code", sourcesAvailable: true, files, entry };
  }
  return { ...common, kind: "code", sourcesAvailable: false };
}

/** Summary of the draft last packed successfully. */
export type PackedDraft = {
  hash: string;
  id: string;
  version: string;
  description?: string;
  meta?: Json;
  scenarios: readonly string[];
};

export type CaptureInput = {
  local?: Readonly<Record<string, Json>>;
  live?: boolean;
  scenarios?: string[];
  widths?: number[];
  themes?: string[];
  designSystems?: string[];
  /** Also measure each cell's layout (`layout` on the result). Default false. */
  layout?: boolean;
  /** Media axes to capture, e.g. `{ textScale: [2], forcedColors: ["active"] }`. Each value multiplies the cells. */
  media?: CaptureMediaOptions;
};
export type AuthoringCaptureCell = {
  scenario: string;
  width: number;
  theme: string;
  designSystem: string;
  errors: readonly LiveframeError[];
  aria: string | null;
  png: Uint8Array;
  /** Present only when requested; null when the capture backend cannot measure. */
  layout?: CellLayout | null;
  /** This cell's media coordinates; present only when media was requested. */
  media?: CaptureMedia;
};

/** Host `meta` is the host's own annotation; an agent sees it only when the config opts in. */
function withoutMeta(capabilities: Capabilities): Capabilities {
  const dropMeta = <T extends Record<string, { meta?: unknown }>>(entries: T): T =>
    Object.fromEntries(Object.entries(entries).map(([name, { meta: _, ...rest }]) => [name, rest])) as T;
  return { ...capabilities, actions: dropMeta(capabilities.actions), sources: dropMeta(capabilities.sources) };
}

/** A tree larger than this is refused: a whole tree is a poor tool result, and 256 KiB is plenty. */
const MAX_TREE_BYTES = 262144;

const at = (pointer: string, message: string, expected?: string): LiveframeError => ({
  kind: "invalid-document",
  pointer,
  message,
  ...(expected === undefined ? {} : { expected }),
});

/** Errors validated against a document take that document's root, not the tool's argument object. */
const rooted = (base: string, errors: readonly LiveframeError[]): LiveframeError[] =>
  errors.map((error) => ({ ...error, pointer: `${base}${error.pointer}` }));

export type CheckElementsInput = {
  readonly elements: unknown;
  readonly actions?: readonly string[];
  readonly state?: Json;
  readonly local?: unknown;
  readonly initialLocal?: Json;
  readonly navigate?: boolean;
  readonly sources?: Manifest["sources"];
  readonly data?: Readonly<Record<string, Json>>;
  readonly strict?: boolean;
};

export type CheckedElements = { readonly nodes: number };

function elementInputProblem(input: CheckElementsInput): LiveframeError | undefined {
  if (!isRecord(input) || !Object.hasOwn(input, "elements")) return at("/elements", "Expected elements");
  const { actions = [], state = {}, local, initialLocal, navigate, sources, data, strict } = input;
  if (!Array.isArray(actions) || !actions.every((name) => typeof name === "string"))
    return at("/actions", "Expected an array of action names");
  if (!isRecord(state)) return at("/state", "Expected a state object");
  if (navigate !== undefined && typeof navigate !== "boolean") return at("/navigate", "Expected a boolean");
  if (strict !== undefined && typeof strict !== "boolean") return at("/strict", "Expected a boolean");
  if (sources !== undefined && !isRecord(sources)) return at("/sources", "Expected a source map");
  if (data !== undefined && (sources === undefined || !isRecord(data)))
    return at("/data", "Expected a data object with declared sources");
  if ((local === undefined) !== (initialLocal === undefined))
    return at("/initialLocal", "Expected local and initialLocal together");

  return undefined;
}

function elementManifest(input: CheckElementsInput, catalog: Catalog): Result<Manifest> {
  const problem = elementInputProblem(input);
  if (problem) return { ok: false, errors: [problem] };
  const { actions = [], state = {}, local, initialLocal, navigate, sources } = input;
  const schema = local === undefined ? undefined : validateLocal(local);
  if (schema && !schema.ok) return schema;
  const json = validateJson(state);
  if (!json.ok) return { ok: false, errors: rooted("/state", json.errors) };
  try {
    return success(
      ephemeralManifest({
        catalogId: catalog.catalogId,
        actions,
        state,
        ...(schema && initialLocal !== undefined ? { local: schema.value, initialLocal } : {}),
        ...(navigate ? { navigate } : {}),
        ...(sources ? { sources } : {}),
      }),
    );
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return {
      ok: false,
      errors: [at(error.message.includes("initialLocal") ? "/initialLocal" : "/state", error.message)],
    };
  }
}

export type PackInput = Parameters<PreviewSession["update"]>[0];
export type RenderInput = {
  scenario?: string;
  state?: Json;
  context?: Json;
  actions?: Readonly<Record<string, ActionStatus>>;
  outcomes?: boolean;
  live?: boolean;
};
export type SetStateInput = { origin: { nodeId: string; event: string }; value?: Json };

function setStateArguments(input: unknown): Result<SetStateInput> {
  if (!isRecord(input) || !isRecord(input.origin))
    return { ok: false, errors: [at("/origin", "Expected an origin with nodeId and event")] };
  for (const field of ["nodeId", "event"] as const)
    if (typeof input.origin[field] !== "string" || !input.origin[field].length)
      return { ok: false, errors: [at(`/origin/${field}`, "Expected a non-empty string")] };
  if (input.value !== undefined) {
    const checked = validateJson(input.value);
    if (!checked.ok) return { ok: false, errors: rooted("/value", checked.errors) };
  }
  return { ok: true, value: input as SetStateInput };
}

/** What a draft carries besides its manifest and scenarios: source files and an entry, or one template. */
function draftBodyErrors(input: Record<string, unknown>): LiveframeError[] {
  const { files, entry } = input;
  const errors: LiveframeError[] = [];
  if (Object.hasOwn(input, "template")) {
    // A template draft is data: the packer validates the document, so only the exclusive choice is checked here.
    for (const field of ["files", "entry"])
      if (Object.hasOwn(input, field))
        errors.push(at(`/${field}`, "A template draft has no source files: drop it or drop template"));
    return errors;
  }
  if (!isRecord(files) || Object.keys(files).length === 0)
    errors.push(at("/files", "Expected a non-empty object of source files, or a template"));
  else
    for (const [path, source] of Object.entries(files))
      if (typeof source !== "string") errors.push(at(`/files/${pointerSegment(path)}`, "Expected a source string"));
  if (typeof entry !== "string" || entry.length === 0)
    errors.push(at("/entry", "Expected the entry file path", "one of the keys of files"));
  else if (!isRecord(files) || !Object.hasOwn(files, entry))
    errors.push(at("/entry", `No file is named "${entry}"`, "one of the keys of files"));
  return errors;
}

function inlineDraftLimit(input: Record<string, unknown>): Result<never> | undefined {
  const maxFiles = 64;
  const maxDocumentDepth = 512;
  const { files } = input;
  if (isRecord(files)) {
    let count = 0;
    let remaining = MAX_DRAFT_BYTES;
    for (const path in files) {
      if (!Object.hasOwn(files, path)) continue;
      if (++count > maxFiles) return failure("limit-exceeded", "/files", `Draft exceeds ${maxFiles} source files`);
      const source = files[path];
      if (typeof source !== "string") continue;
      // UTF-16 length is a lower bound on UTF-8 bytes, so large strings need no scan.
      remaining -= source.length > remaining ? source.length : utf8Length(source, remaining);
      if (remaining < 0) return failure("limit-exceeded", "/files", `Draft exceeds ${MAX_DRAFT_BYTES} aggregate bytes`);
    }
  }

  const counter: JsonWalk = {
    ancestors: new Set(),
    path: [],
    nodeId: "",
    bytes: 0,
    maximum: MAX_DRAFT_BYTES,
    maximumDepth: maxDocumentDepth,
    stopped: false,
    fail() {}, // The format validators report shape errors with their document pointers.
    limit() {},
  };
  for (const field of ["manifest", "scenarios", "template"]) {
    walkJson(input[field], counter);
    if (counter.bytes > MAX_DRAFT_BYTES)
      return failure("limit-exceeded", `/${field}`, `Draft documents exceed ${MAX_DRAFT_BYTES} aggregate bytes`);
    if (counter.stopped)
      return failure("limit-exceeded", `/${field}`, `Draft document nesting exceeds ${maxDocumentDepth} levels`);
  }
}

/** `pack_draft`'s arguments, checked before the packer so its error set is the whole answer. */
function packArguments(input: unknown): Result<PackInput> {
  if (!isRecord(input))
    return {
      ok: false,
      errors: [
        at(
          "",
          "Expected an object with files, entry, manifest and scenarios, or with template, manifest and scenarios",
        ),
      ],
    };
  if (!Object.hasOwn(input, boundedDirectoryDraft)) {
    const bound = inlineDraftLimit(input);
    if (bound) return bound;
  }
  const { manifest, scenarios } = input;
  const errors = draftBodyErrors(input);
  if (Object.hasOwn(input, "libraries"))
    errors.push(at("/libraries", "A draft cannot supply libraries: the host supplies them (see list_libraries)"));
  const shaped = validateManifestShape(manifest);
  if (!shaped.ok) errors.push(...rooted("/manifest", shaped.errors));
  if (!Array.isArray(scenarios) || scenarios.length === 0 || scenarios.length > 64)
    errors.push(at("/scenarios", "Expected one to 64 scenarios"));
  else
    for (const [index, scenario] of scenarios.entries()) {
      const checked = validateScenario(scenario);
      if (!checked.ok) errors.push(...rooted(`/scenarios/${index}`, checked.errors));
    }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: input as PackInput };
}

/** `render_scenarios`' arguments: a scenario name and three JSON overrides. */
function renderArguments(input: unknown): Result<RenderInput> {
  if (!isRecord(input))
    return { ok: false, errors: [at("", "Expected an object with scenario, state, context and actions")] };
  const errors: LiveframeError[] = [];
  if (input.scenario !== undefined && (typeof input.scenario !== "string" || input.scenario.length === 0))
    errors.push(at("/scenario", "Expected a scenario name"));
  if (input.outcomes !== undefined && typeof input.outcomes !== "boolean")
    errors.push(at("/outcomes", "Expected a boolean"));
  if (input.live === true && input.outcomes === true) errors.push(at("/outcomes", "Cannot combine outcomes with live"));
  for (const name of ["state", "context", "actions"] as const) {
    const value = input[name];
    if (value === undefined) continue;
    const checked = validateJson(value);
    if (!checked.ok) errors.push(...rooted(`/${name}`, checked.errors));
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: input as RenderInput };
}

/** `generated_types` `elementsSchema`: the host's `local` schema adds `when`, `bind` and the local intents (spec §7.2). */
function elementsSchemaModule(
  catalog: Catalog,
  capabilities: Capabilities,
  local: unknown,
  strict: boolean | undefined,
  depth: number | undefined,
): Result<{ note: string; types: string }> {
  const checked = local === undefined ? undefined : validateLocal(local);
  if (checked && !checked.ok) return checked;
  const { navigation } = capabilities;
  try {
    return success({
      note: strict
        ? "Save this as elements.strict.schema.json for strict structured-output generation and pass output through normalizeStrictElements."
        : "Save this as elements.schema.json to validate agent-authored elements.",
      types: generateElementsSchema(catalog, {
        ...(checked ? { local: checked.value } : {}),
        ...(navigation ? { navigation } : {}),
        ...(strict ? { strict: true } : {}),
        ...(depth === undefined ? {} : { depth }),
      }),
    });
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
    throw error;
  }
}

/** `generated_types` `digest`: the catalog and this server's capabilities, described for an agent (spec §7.2). */
/**
 * The manifest `generated_types` narrows by: a draft manifest for `templateSchema`, or with `bound` the
 * ephemeral manifest whose data the surface reads (`templateSchema` or `digest`). Other modules ignore it.
 */
function generatedManifest(
  catalog: Catalog,
  capabilities: Capabilities,
  module: string,
  manifest: unknown,
  bound: unknown,
): Result<Manifest | undefined> {
  if (bound !== undefined && (typeof bound !== "boolean" || (module !== "templateSchema" && module !== "digest")))
    return { ok: false, errors: [at("/bound", "Expected bound only with templateSchema or digest", "true")] };
  if (bound && manifest === undefined)
    return { ok: false, errors: [at("/manifest", "Expected the ephemeral manifest with bound")] };
  if (manifest === undefined || (module !== "templateSchema" && bound !== true)) return success(undefined);
  const checked = validateManifest(manifest, { catalog, capabilities });
  return checked.ok ? checked : { ok: false, errors: rooted("/manifest", checked.errors) };
}

function templateSchemaModule(
  catalog: Catalog,
  capabilities: Capabilities,
  manifest: Manifest | undefined,
  bound: boolean | undefined,
  strict: boolean | undefined,
  depth: number | undefined,
): Result<{ note: string; types: string }> {
  const note = strict
    ? bound
      ? "Save this as bound.strict.schema.json for strict structured-output generation and pass output through normalizeStrictTemplate with bound: true."
      : "Save this as template.strict.schema.json for strict structured-output generation and pass output through normalizeStrictTemplate."
    : bound
      ? "Save this as bound.schema.json to validate agent-authored data-bound surfaces."
      : "Save this as template.schema.json to validate agent-authored templates.";
  try {
    return success({
      note,
      types: generateTemplateSchema(catalog, {
        capabilities,
        ...(manifest ? { manifest } : {}),
        ...(bound ? { bound } : {}),
        ...(strict ? { strict: true } : {}),
        ...(depth === undefined ? {} : { depth }),
      }),
    });
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
    throw error;
  }
}

function digestOptionsError(module: unknown, index: unknown, kinds: unknown): LiveframeError | undefined {
  if (index !== undefined && (typeof index !== "boolean" || module !== "digest"))
    return at("/index", module === "digest" ? "Expected a boolean" : 'Expected index only with module "digest"');
  if (kinds !== undefined && module !== "digest") return at("/kinds", 'Expected kinds only with module "digest"');
  return undefined;
}

function strictOptionsError(module: unknown, strict: unknown, depth: unknown): LiveframeError | undefined {
  const supportsStrict = module === "elementsSchema" || module === "templateSchema";
  if (strict !== undefined && (typeof strict !== "boolean" || !supportsStrict))
    return at(
      "/strict",
      supportsStrict ? "Expected a boolean" : 'Expected strict only with module "elementsSchema" or "templateSchema"',
    );
  if (depth !== undefined) {
    if (!supportsStrict) return at("/depth", 'Expected depth only with module "elementsSchema" or "templateSchema"');
    if (strict !== true) return at("/depth", "depth requires strict: true");
    if (typeof depth !== "number" || !Number.isInteger(depth) || depth < 1 || depth > 12)
      return at("/depth", "Expected an integer depth from 1 to 12", "integer 1..12");
  }
  return undefined;
}

function digestModule(
  catalog: Catalog,
  capabilities: Capabilities,
  local: unknown,
  bound: Manifest | undefined,
  kinds: readonly string[] | undefined,
  index: boolean | undefined,
): Result<{ note: string; types: string }> {
  const checked = local === undefined ? undefined : validateLocal(local);
  if (checked && !checked.ok) return checked;
  if (kinds !== undefined && !Array.isArray(kinds))
    return { ok: false, errors: [at("/kinds", "Expected an array of kind names")] };
  try {
    const types = generateDigest(catalog, {
      capabilities,
      ...(checked ? { local: checked.value } : {}),
      ...(bound ? { manifest: bound, bound: true } : {}),
      ...(index ? { index: true } : {}),
      ...(kinds !== undefined ? { kinds } : {}),
    });
    const note =
      kinds !== undefined
        ? "Per-kind catalog digest for the requested kinds."
        : index
          ? 'Save this as catalog.index.md and request per-kind detail with generated_types({ module: "digest", kinds: [...] }).'
          : bound
            ? "Save this as bound.digest.md and give it to an agent that writes data-bound surfaces."
            : "Save this as catalog.digest.md and give it to an agent that writes element JSON.";
    return success({ note, types });
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
    throw error;
  }
}

function success<T>(value: T): Result<T> {
  return { ok: true, value };
}
const failure = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});
const decodeLayout = (bytes: Uint8Array): CellLayout => JSON.parse(new TextDecoder().decode(bytes));
/** A file the capture index names; capture() writes every one, so a gap is a backend fault. */
function capturedFile(files: ReadonlyMap<string, Uint8Array>, path: string): Uint8Array {
  const bytes = files.get(path);
  if (!bytes) throw new Error(`Capture returned no file ${path}`);
  return bytes;
}
const authoringCell = (
  { scenario, width, theme, designSystem, errors, snapshot, png, layout, media }: CapturedCell,
  files: ReadonlyMap<string, Uint8Array>,
): AuthoringCaptureCell => ({
  scenario,
  width,
  theme,
  designSystem,
  errors,
  aria: snapshot === null ? null : new TextDecoder().decode(files.get(snapshot)),
  png: capturedFile(files, png),
  ...(layout === undefined ? {} : { layout: layout === null ? null : decodeLayout(capturedFile(files, layout)) }),
  ...(media === undefined ? {} : { media }),
});

/** Only the cell-count refusal names the config field; a layout refusal names its cell. */
/** Only a `CaptureError`'s message is library text; any other failure may carry host paths or URLs. */
function captureFailure(error: unknown, bound: number): Result<never> {
  if (!(error instanceof CaptureError)) return failure("render-failed", "", "The capture backend failed");
  const cellCount = error.kind === "limit-exceeded" && error.pointer === "";
  return failure(
    error.kind,
    error.pointer,
    cellCount ? `maxCaptureCells: ${bound}. ${errorMessage(error)}` : errorMessage(error),
  );
}
let nextAuthoring = 0;

type AuthoringState = {
  options: AuthoringOptions;
  catalog: Catalog;
  capabilities: Capabilities;
  runner: Runner;
  maxCaptureCells: number;
  session: PreviewSession;
  surfaceId: string;
  revision: number;
  packed: WidgetPackage | undefined;
  current: { scenario: string; tree: UiTree } | undefined;
  bound: Promise<{ readonly url: string; close(): Promise<void> }> | undefined;
  override: { readonly session: PreviewSession; readonly pkg: WidgetPackage } | undefined;
  captureLive: boolean;
};

function bounded(result: Result<UiTree>, scenario: string): Result<UiTree> {
  if (!result.ok) return result;
  const size = utf8Length(JSON.stringify(result.value));
  if (size > MAX_TREE_BYTES)
    return {
      ok: false,
      errors: [
        {
          kind: "limit-exceeded",
          pointer: "/scenario",
          message: `Scenario "${scenario}" rendered ${size} bytes, over the ${MAX_TREE_BYTES}-byte limit`,
          expected: `a tree of at most ${MAX_TREE_BYTES} bytes`,
        },
      ],
    };
  return result;
}

function remember(state: AuthoringState, result: Result<UiTree>, scenario: string): Result<UiTree> {
  const checked = bounded(result, scenario);
  state.current = checked.ok ? { scenario, tree: checked.value } : undefined;
  return checked;
}

async function renderOne(state: AuthoringState, input: RenderInput, scenario: string): Promise<Result<UiTree>> {
  return remember(state, await state.session.render({ ...input, scenario, preserveState: false }), scenario);
}

// Page snapshots advance revisions too; keep the tool's origin tied to the served tree.
function bindSession(state: AuthoringState): PreviewSession {
  const active = () => state.override?.session ?? state.session;
  return {
    adopt: (pkg) => active().adopt(pkg),
    update: (input) => active().update(input),
    async render(input) {
      if (state.override) return state.override.session.render(input);
      const result = await state.session.render(state.captureLive ? { ...input, live: true } : input);
      if (state.current?.scenario === input.scenario) remember(state, result, input.scenario);
      else state.current = undefined;
      return result;
    },
    async intent(intent, origin) {
      if (state.override) return state.override.session.intent(intent, origin);
      const result = await state.session.intent(intent, origin);
      if (state.current && result.ok) remember(state, result, state.current.scenario);
      return result;
    },
    intents: () => active().intents(),
    check: (input) => active().check(state.captureLive ? { live: true } : input),
  };
}

/** One scenario's render inputs, each overridable by the call's `state`, `context` and `actions`. */
function scenarioInputs(scenario: Scenario, input: RenderInput, initialState: Json) {
  return {
    params: scenario.params,
    state: input.state === undefined ? (scenario.state ?? initialState) : input.state,
    context: input.context === undefined ? scenario.context : input.context,
    data: scenario.data,
    actions: input.actions === undefined ? (scenario.actions ?? {}) : input.actions,
  };
}

async function renderOutcomes(
  state: AuthoringState,
  input: RenderInput,
  pkg: WidgetPackage,
): Promise<Result<ScenarioStatus[]>> {
  const { catalog, capabilities, runner } = state;
  const { surfaceId } = state;
  const selected =
    input.scenario === undefined ? pkg.scenarios : pkg.scenarios.filter((s) => s.name === input.scenario);
  if (!selected.length) return failure("not-found", "/scenario", "Unknown scenario");
  const expanded: Scenario[] = [];
  for (const scenario of selected) {
    const sources = Object.keys(scenario.data).filter((alias) => {
      const declaration = Object.hasOwn(pkg.manifest.sources, alias) ? pkg.manifest.sources[alias] : undefined;
      const schema =
        declaration && Object.hasOwn(capabilities.sources, declaration.source)
          ? capabilities.sources[declaration.source]?.result
          : undefined;
      return outcomeStatuses(schema) !== undefined;
    });
    const pointer = `/scenarios/${pkg.scenarios.indexOf(scenario)}`;
    if (sources.length > 1)
      return failure(
        "invalid-document",
        pointer,
        "Outcome expansion requires at most one sourceOutcome source per scenario",
      );
    const [source] = sources;
    if (source === undefined) expanded.push(scenario);
    else {
      const result = outcomeScenarios(scenario, { source, manifest: pkg.manifest, capabilities });
      if (!result.ok) return { ok: false, errors: rooted(pointer, result.errors) };
      expanded.push(...result.value);
    }
  }
  const { urlHosts } = state.options;
  const deployment = urlHosts ? { urlHosts } : {};
  const validator = compiledValidator({ catalog, capabilities, manifest: pkg.manifest, ...deployment }, pkg.hash);
  const results = [];
  for (const scenario of expanded) {
    const rendered = await runner.render(pkg, scenarioInputs(scenario, input, pkg.manifest.initialState), {
      catalog,
      capabilities,
      ...deployment,
      surfaceId,
      revision: ++state.revision,
      debug: true,
      ...(state.options.limits ? { limits: state.options.limits } : {}),
      ...(state.options.libraries ? { libraries: state.options.libraries } : {}),
    });
    // A custom runner is host code: validate its tree so `checkAll` only sees bounded, acyclic data.
    const result = rendered.ok
      ? validator.validateTree(rendered.value, state.options.limits ? { limits: state.options.limits } : undefined)
      : rendered;
    results.push({ scenario: scenario.name, result });
  }
  return success(checkAll(results));
}

async function setState(state: AuthoringState, input: SetStateInput): Promise<Result<UiTree>> {
  if (!state.current) return failure("not-found", "", "Call render_scenarios with a scenario first");
  const checked = setStateArguments(input);
  if (!checked.ok) return checked;
  const { tree, scenario } = state.current;
  const node = findNode(tree, input.origin.nodeId);
  if (!node) return failure("not-found", "/origin/nodeId", "Unknown origin node");
  const offered =
    node.events && Object.hasOwn(node.events, input.origin.event) ? node.events[input.origin.event] : undefined;
  if (!offered) return failure("undeclared-event", "/origin/event", "Event was not offered by this node");
  if (offered.type !== "setState")
    return failure(
      "invalid-prop",
      "/origin/event",
      "Expected an offered setState event; actions and navigation are refused",
    );
  // The preview holds no browser local state, so `value` stands for the local key a `fromLocal` event reads.
  const local =
    offered.fromLocal !== undefined && input.value !== undefined ? { [offered.fromLocal]: input.value } : undefined;
  const result = await state.session.intent(complete(offered, input.value, local), {
    surfaceId: tree.surfaceId,
    revision: tree.revision,
    nodeId: input.origin.nodeId,
    event: input.origin.event,
  });
  return result.ok ? remember(state, result, scenario) : result;
}

async function ensureBound(
  state: AuthoringState,
  boundSession: PreviewSession,
  fallback: WidgetPackage,
): Promise<Result<string>> {
  const { options } = state;
  try {
    if (!options.preview)
      throw new Error(
        "The config module names no preview(): add `preview: async (binding) => ({ url, close })` to serve the app's own page.",
      );
    // The binding outlives this call: it serves the active diff override or latest packed draft.
    state.bound ??= options.preview({
      session: boundSession,
      package: () => state.override?.pkg ?? state.packed ?? fallback,
    });
    const bridge = await state.bound.catch((error: unknown) => {
      state.bound = undefined;
      throw error;
    });
    return success(bridge.url);
  } catch (error) {
    return failure("not-found", "", errorMessage(error));
  }
}

async function capturePreview(
  state: AuthoringState,
  boundSession: PreviewSession,
  input: CaptureInput,
): Promise<Result<AuthoringCaptureCell[]>> {
  const { options, maxCaptureCells } = state;
  const problem = livePreviewError(input.live, options.resolvePreviewSource);
  if (problem) return { ok: false, errors: [problem] };
  const pkg = state.packed;
  if (!pkg) return failure("not-found", "", "Call pack_draft before capture_preview");
  if (input.layout !== undefined && typeof input.layout !== "boolean")
    return failure("invalid-document", "/layout", "Expected a boolean");
  if (input.local !== undefined) {
    const error = captureLocalError(input.local, pkg.manifest.local ?? NO_LOCAL);
    if (error) return { ok: false, errors: [error] };
  }
  state.captureLive = input.live === true;
  try {
    const bound = await ensureBound(state, boundSession, pkg);
    if (!bound.ok) return bound;
    if (!options.capture)
      return failure("not-found", "", "No capture backend configured: inject capture in createAuthoring().");
    const { index, files } = await capture(bound.value, {
      ...input,
      backend: options.capture,
      maxCells: maxCaptureCells,
      allowHosts: options.captureAllowHosts,
    });
    return success(index.cells.map((cell) => authoringCell(cell, files)));
  } catch (error) {
    return captureFailure(error, maxCaptureCells);
  } finally {
    state.captureLive = false;
  }
}

/** Backend-only authoring. The host supplies its runner; no operation grants runtime authority. */
export function createAuthoring(options: AuthoringOptions) {
  const maxCaptureCells = options.maxCaptureCells === undefined ? 12 : options.maxCaptureCells;
  if (!Number.isInteger(maxCaptureCells) || maxCaptureCells < 1 || maxCaptureCells > 48)
    throw new LiveframeFailure([at("/maxCaptureCells", "Expected maxCaptureCells to be an integer from 1 to 48")]);
  const allowProblem = options.captureAllowHosts === undefined ? undefined : hostListProblem(options.captureAllowHosts);
  if (allowProblem !== undefined)
    throw new LiveframeFailure([
      at(`/captureAllowHosts${allowProblem}`, "Expected at most 64 lowercase ASCII hosts or *.suffix forms"),
    ]);
  const { catalog, capabilities, runner } = options;
  const exposeMeta = options.exposeMeta === true;
  const session = createDraftSession(options);
  options = {
    ...options,
    ...(options.limits ? { limits: Object.freeze({ ...options.limits }) } : {}),
    // `createDraftSession` checked the list above.
    ...(options.urlHosts ? { urlHosts: Object.freeze([...options.urlHosts]) } : {}),
    ...(options.libraries ? { libraries: Object.freeze([...options.libraries]) } : {}),
    ...(options.captureAllowHosts ? { captureAllowHosts: Object.freeze([...options.captureAllowHosts]) } : {}),
  };
  const exclusive = queue();
  const state: AuthoringState = {
    options,
    catalog,
    capabilities,
    runner,
    maxCaptureCells,
    session,
    surfaceId: `authoring-${++nextAuthoring}`,
    revision: 0,
    packed: undefined,
    current: undefined,
    bound: undefined,
    override: undefined,
    captureLive: false,
  };
  const boundSession = bindSession(state);

  function update(input: PackInput): Result<PackedDraft> {
    const result = session.update(input);
    if (!result.ok) return result;
    state.packed = result.value;
    state.current = undefined;
    const { manifest, scenarios, hash } = state.packed;
    return success({
      hash,
      id: manifest.id,
      version: manifest.version,
      ...(manifest.description === undefined ? {} : { description: manifest.description }),
      ...(exposeMeta && manifest.meta !== undefined ? { meta: manifest.meta } : {}),
      scenarios: scenarios.map(({ name }) => name),
    });
  }

  return {
    async checkElements(input: CheckElementsInput): Promise<Result<CheckedElements>> {
      const built = elementManifest(input, catalog);
      if (!built.ok) return built;
      const manifest = built.value;
      const { elements, sources, strict, data, state } = input;
      try {
        const { urlHosts, limits } = options;
        const validator = compileValidator({ catalog, capabilities, manifest, ...(urlHosts ? { urlHosts } : {}) });
        const render = { validator, surfaceId: "check", revision: 1, ...(limits ? { limits } : {}) };
        let result: Result<UiTree>;
        if (sources === undefined) {
          result = renderElements(strict ? normalizeStrictElements(elements, catalog) : elements, render);
        } else {
          const doc = strict ? normalizeStrictTemplate(elements, catalog, { bound: true }) : elements;
          const checked = checkBoundNodes(doc, { catalog, capabilities, manifest, limits });
          if (!checked.ok) return checked;
          if (data === undefined) return success({ nodes: checked.value });
          result = renderBound(doc, { data, state }, render);
        }
        return result.ok ? success({ nodes: nodes(result.value.root) }) : result;
      } catch (error) {
        if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
        throw error;
      }
    },

    async listPrimitives({ kinds }: { kinds?: string[] } = {}): Promise<Result<readonly Definition[]>> {
      const known = catalog.definitions.map((definition) => definition.kind);
      const unknown = kinds?.filter((kind) => !known.includes(kind)) ?? [];
      if (unknown.length)
        return {
          ok: false as const,
          errors: unknown.map((kind) => ({
            kind: "unknown-component" as const,
            pointer: `/kinds/${kinds?.indexOf(kind) ?? 0}`,
            message: `Unknown kind "${kind}"`,
            expected: known.join(", "),
          })),
        };
      return success(
        kinds ? catalog.definitions.filter((definition) => kinds.includes(definition.kind)) : catalog.definitions,
      );
    },
    async listVocabulary() {
      return success({ catalogId: catalog.catalogId, vocabulary: catalog.vocabulary });
    },
    async listCapabilities() {
      return success(exposeMeta ? capabilities : withoutMeta(capabilities));
    },
    async listLibraries(): Promise<Result<readonly LibrarySummary[]>> {
      return success(
        (options.libraries ?? []).map(({ manifest, hash }) => ({
          id: manifest.id,
          version: manifest.version,
          hash,
          exports: manifest.exports ?? [],
          specifier: librarySpecifier(manifest.id, manifest.version),
          ...(manifest.description === undefined ? {} : { description: manifest.description }),
        })),
      );
    },
    async generatedTypes({
      module = "types",
      manifest,
      local,
      bound,
      kinds,
      index,
      strict,
      depth,
    }: {
      module?: "types" | "implementations" | "elementsSchema" | "templateSchema" | "digest";
      manifest?: unknown;
      local?: unknown;
      bound?: boolean;
      kinds?: readonly string[];
      index?: boolean;
      strict?: boolean;
      depth?: number;
    } = {}) {
      const digestError = digestOptionsError(module, index, kinds);
      if (digestError) return { ok: false as const, errors: [digestError] };
      const strictError = strictOptionsError(module, strict, depth);
      if (strictError) return { ok: false as const, errors: [strictError] };
      const checked = generatedManifest(catalog, capabilities, module, manifest, bound);
      if (!checked.ok) return checked;
      if (module === "templateSchema")
        return templateSchemaModule(catalog, capabilities, checked.value, bound, strict, depth);
      if (module === "implementations")
        return success({
          note: 'Save this as ui.definitions.gen.ts and import from "./ui.definitions.gen".',
          types: generateDefinitions(catalog),
        });
      if (module === "elementsSchema") return elementsSchemaModule(catalog, capabilities, local, strict, depth);
      if (module === "digest") return digestModule(catalog, capabilities, local, checked.value, kinds, index);
      if (module !== "types")
        return {
          ok: false as const,
          errors: [
            at(
              "/module",
              "Unknown generated module",
              '"types", "implementations", "elementsSchema", "templateSchema", "digest"',
            ),
          ],
        };
      return success({
        note: 'Save this as ui.gen.ts beside the widget and import from "./ui.gen".',
        types: generate(catalog),
      });
    },
    open(ref: PackageRef): Promise<Result<OpenedPackage>> {
      return exclusive(async () => {
        if (!options.loadPackage) return failure("not-offered", "", "This host does not offer loadPackage");
        const checked = checkRef(ref);
        if (!checked.ok) return checked;
        let loaded: LoadedPackage | undefined;
        try {
          loaded = await options.loadPackage({ ...checked.value });
        } catch {
          return failure("render-failed", "", "loadPackage hook failed");
        }
        if (loaded === undefined) return failure("not-found", "", "Package not found");
        if (!plainObject(loaded) || !Object.hasOwn(loaded, "package"))
          return failure("invalid-document", "", "Expected an object with package");
        const result = session.adopt(loaded.package, checked.value);
        if (!result.ok) return result;
        state.packed = result.value;
        state.current = undefined;
        return success(openedPackage(result.value, loaded, options));
      });
    },
    packDraft(input: PackInput): Promise<Result<PackedDraft>> {
      return exclusive(async () => {
        const checked = packArguments(input);
        if (!checked.ok) return checked;
        return update(checked.value);
      });
    },
    patchTemplate(input: { readonly operations: readonly TemplatePatchOp[] }): Promise<Result<PackedDraft>> {
      return exclusive(async () => {
        if (!state.packed) return failure("not-found", "", "Call pack_draft or open before patch_template");
        const { template, manifest, scenarios } = state.packed;
        if (template === undefined)
          return failure(
            "invalid-document",
            "",
            "Current draft is a code package; patch_template applies to templates only",
          );
        const patched = patchTemplate(template, input?.operations);
        if (!patched.ok) return patched;
        return update({ template: patched.value, manifest, scenarios });
      });
    },
    diff(input: DiffInput): Promise<Result<PackageDiff>> {
      return exclusive(() =>
        diffPackages(
          {
            options: state.options,
            catalog: state.catalog,
            capabilities: state.capabilities,
            runner: state.runner,
            maxCaptureCells: state.maxCaptureCells,
            surfaceId: state.surfaceId,
            maxTreeBytes: MAX_TREE_BYTES,
            nextRevision: () => ++state.revision,
            currentPacked: () => state.packed,
            checkRef,
            bindPreview: (fallback) => ensureBound(state, boundSession, fallback),
            setOverride: (override) => {
              state.override = override;
            },
            toCell: authoringCell,
          },
          input,
        ),
      );
    },
    renderScenarios(input: RenderInput = {}): Promise<Result<UiTree | ScenarioStatus[]>> {
      return exclusive(async () => {
        const checked = renderArguments(input);
        if (!checked.ok) return checked;
        const problem = livePreviewError(input.live, options.resolvePreviewSource);
        if (problem) return { ok: false, errors: [problem] };
        if (!state.packed) return failure("not-found", "", "Call pack_draft before render_scenarios");
        if (input.outcomes) return renderOutcomes(state, input, state.packed);
        if (input.scenario !== undefined) return renderOne(state, input, input.scenario);
        const results = await session.check({ live: input.live === true });
        return results.ok ? success(checkAll(results.value)) : results;
      });
    },
    setState(input: SetStateInput): Promise<Result<UiTree>> {
      return exclusive(() => setState(state, input));
    },
    capturePreview(input: CaptureInput = {}): Promise<Result<AuthoringCaptureCell[]>> {
      return exclusive(() => capturePreview(state, boundSession, input));
    },
    proposeInstall(): Promise<Result<{ readonly proposalId: string; readonly package: PackageRef }>> {
      return exclusive(async () => {
        if (!options.proposeInstall) return failure("not-offered", "", "This host does not offer proposeInstall");
        if (!state.packed) return failure("not-found", "", "Call pack_draft or open before propose_install");
        const packed = state.packed;
        const ref: PackageRef = { id: packed.manifest.id, version: packed.manifest.version, hash: packed.hash };
        let answer: unknown;
        try {
          answer = await options.proposeInstall(JSON.parse(JSON.stringify(packed)) as WidgetPackage);
        } catch {
          return failure("render-failed", "", "proposeInstall hook failed");
        }
        const checked = checkProposalId(answer, "proposeInstall hook failed");
        if (!checked.ok) return checked;
        return success({ proposalId: checked.value, package: ref });
      });
    },
    proposePlacement(input: {
      readonly package: PackageRef;
      readonly slot: string;
      readonly params: Json;
    }): Promise<Result<{ readonly proposalId: string }>> {
      return exclusive(async () => {
        if (!options.proposePlacement) return failure("not-offered", "", "This host does not offer proposePlacement");
        const checked = checkPlacementProposal(input);
        if (!checked.ok) return checked;
        const { package: ref, slot, params } = checked.value;
        if (
          state.packed &&
          state.packed.manifest.id === ref.id &&
          state.packed.manifest.version === ref.version &&
          state.packed.hash === ref.hash
        ) {
          const errors: LiveframeError[] = [];
          compileSchema(state.packed.manifest.params, options.urlHosts)(params, "/params", {
            errors,
            maxErrors: DEFAULT_MAX_ERRORS,
          });
          if (errors.length) return { ok: false, errors };
        }
        let answer: unknown;
        try {
          answer = await options.proposePlacement({ package: { ...ref }, slot, params });
        } catch {
          return failure("render-failed", "", "proposePlacement hook failed");
        }
        const id = checkProposalId(answer, "proposePlacement hook failed");
        if (!id.ok) return id;
        return success({ proposalId: id.value });
      });
    },
    close(): Promise<void> {
      return exclusive(async () => {
        await (await state.bound?.catch(() => undefined))?.close();
      });
    },
  };
}

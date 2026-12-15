import type { LiveframeError, Result } from "../errors.ts";
import { type Capabilities, isRecord } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { Scenario, WidgetPackage } from "../formats/package.ts";
import type { UiTree } from "../formats/tree.ts";
import type { TreePatch } from "../formats/tree-patch.ts";
import { errorMessage, pointerSegment, utf8Length } from "../internal.ts";
import { classifyPackageChange, type PackageChange } from "../pack/change.ts";
import type { LoadedPackage, PackageRef, PreviewSession } from "../preview/authoring.ts";
import { type CapturedCell, CaptureError, capture } from "../preview/capture/index.ts";
import type { Runner } from "../preview/runner.ts";
import { createDraftSession, verifyPinned } from "../preview/session.ts";
import { compiledValidator } from "../runner-kit/cache.ts";
import { diffTrees } from "../validate/patch.ts";
import type { AuthoringCaptureCell, AuthoringOptions, CaptureInput } from "./index.ts";

/** One side of `authoring.diff`: the current packed draft or a host-loaded package reference. */
export type DiffSide = "draft" | PackageRef;

/** Arguments to `authoring.diff`. */
export type DiffInput = {
  readonly a: DiffSide;
  readonly b: DiffSide;
  readonly capture?: Omit<CaptureInput, "live">;
};

/** One scenario's comparison result inside `PackageDiff`. */
export type ScenarioDiff =
  | { readonly scenario: string; readonly patch: TreePatch }
  | { readonly scenario: string; readonly only: "a" | "b" }
  | {
      readonly scenario: string;
      readonly errors: { readonly a?: readonly LiveframeError[]; readonly b?: readonly LiveframeError[] };
    };

/** Manifest, per-scenario tree and optional visual comparison between two versions of one widget. */
export type PackageDiff = {
  readonly a: PackageRef;
  readonly b: PackageRef;
  readonly manifest: PackageChange;
  readonly scenarios: readonly ScenarioDiff[];
  readonly captures?: {
    readonly a: readonly AuthoringCaptureCell[];
    readonly b: readonly AuthoringCaptureCell[];
  };
};

export type DiffContext = {
  readonly options: AuthoringOptions;
  readonly catalog: Catalog;
  readonly capabilities: Capabilities;
  readonly runner: Runner;
  readonly maxCaptureCells: number;
  readonly surfaceId: string;
  readonly maxTreeBytes: number;
  nextRevision(): number;
  currentPacked(): WidgetPackage | undefined;
  checkRef(ref: unknown): Result<PackageRef>;
  bindPreview(fallback: WidgetPackage): Promise<Result<string>>;
  setOverride(override: { readonly session: PreviewSession; readonly pkg: WidgetPackage } | undefined): void;
  toCell(cell: CapturedCell, files: ReadonlyMap<string, Uint8Array>): AuthoringCaptureCell;
};

const plainObject = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) && [null, Object.prototype].includes(Object.getPrototypeOf(value));

const failure = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});

const rooted = (base: string, errors: readonly LiveframeError[]): LiveframeError[] =>
  errors.map((error) => ({ ...error, pointer: `${base}${error.pointer}` }));

const refOf = (pkg: WidgetPackage): PackageRef => ({
  id: pkg.manifest.id,
  version: pkg.manifest.version,
  hash: pkg.hash,
});

const CAPTURE_KEYS = ["scenarios", "widths", "themes", "designSystems", "layout", "media"];

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function checkCaptureInput(input: unknown): Result<CaptureInput> {
  if (!plainObject(input)) return failure("invalid-document", "/capture", "Expected a capture options object");
  for (const key of Object.keys(input))
    if (!CAPTURE_KEYS.includes(key))
      return failure("invalid-document", `/capture/${pointerSegment(key)}`, "Unexpected capture option");
  if (input.layout !== undefined && typeof input.layout !== "boolean")
    return failure("invalid-document", "/capture/layout", "Expected a boolean");
  if (input.scenarios !== undefined && !isStrings(input.scenarios))
    return failure("invalid-document", "/capture/scenarios", "Expected an array of scenario names");
  if (
    input.widths !== undefined &&
    (!Array.isArray(input.widths) || input.widths.some((item) => typeof item !== "number" || !Number.isFinite(item)))
  )
    return failure("invalid-document", "/capture/widths", "Expected an array of widths");
  if (input.themes !== undefined && !isStrings(input.themes))
    return failure("invalid-document", "/capture/themes", "Expected an array of themes");
  if (input.designSystems !== undefined && !isStrings(input.designSystems))
    return failure("invalid-document", "/capture/designSystems", "Expected an array of design systems");
  if (input.media !== undefined && !plainObject(input.media))
    return failure("invalid-document", "/capture/media", "Expected a media options object");
  return { ok: true, value: input as CaptureInput };
}

async function resolveSide(ctx: DiffContext, side: unknown, key: "a" | "b"): Promise<Result<WidgetPackage>> {
  const base = `/${key}`;
  if (side === "draft") {
    const packed = ctx.currentPacked();
    return packed ? { ok: true, value: packed } : failure("not-found", base, "Call pack_draft or open before diff");
  }
  if (!plainObject(side)) return failure("invalid-document", base, 'Expected "draft" or a package reference');
  if (!ctx.options.loadPackage) return failure("not-offered", base, "This host does not offer loadPackage");
  const checked = ctx.checkRef(side);
  if (!checked.ok) return { ok: false, errors: rooted(base, checked.errors) };
  let loaded: LoadedPackage | undefined;
  try {
    loaded = await ctx.options.loadPackage({ ...checked.value });
  } catch {
    return failure("render-failed", base, "loadPackage hook failed");
  }
  if (loaded === undefined) return failure("not-found", base, "Package not found");
  if (!plainObject(loaded) || !Object.hasOwn(loaded, "package"))
    return failure("invalid-document", base, "Expected an object with package");
  const verified = verifyPinned(loaded.package, checked.value, {
    catalog: ctx.catalog,
    capabilities: ctx.capabilities,
    limits: ctx.options.limits,
    ...(ctx.options.libraries ? { libraries: ctx.options.libraries } : {}),
  });
  return verified.ok ? verified : { ok: false, errors: rooted(base, verified.errors) };
}

function diffCaptureFailure(error: unknown, bound: number): Result<never> {
  if (!(error instanceof CaptureError)) return failure("render-failed", "/capture", "The capture backend failed");
  const pointer = error.pointer ? `/capture${error.pointer}` : "/capture";
  if (error.kind === "limit-exceeded" && error.pointer === "") {
    const match = /^Requested (\d+) cells; at most \d+ per call\.(.*)$/.exec(error.message);
    const detail = match
      ? `Requested ${Number(match[1]) * 2} cells across both sides (${match[1]} per side); at most ${bound} total.${match[2]}`
      : errorMessage(error);
    return failure(error.kind, pointer, `maxCaptureCells: ${bound}. ${detail}`);
  }
  return failure(error.kind, pointer, errorMessage(error));
}

async function captureSide(
  url: string,
  scenarios: readonly string[],
  input: CaptureInput,
  ctx: DiffContext,
  perSide: number,
): Promise<Result<AuthoringCaptureCell[]>> {
  const backend = ctx.options.capture;
  if (!backend)
    return failure("not-found", "/capture", "No capture backend configured: inject capture in createAuthoring().");
  try {
    const { index, files } = await capture(url, {
      ...input,
      scenarios: [...scenarios],
      backend,
      maxCells: perSide,
      allowHosts: ctx.options.captureAllowHosts,
    });
    return { ok: true, value: index.cells.map((cell) => ctx.toCell(cell, files)) };
  } catch (error) {
    return diffCaptureFailure(error, ctx.maxCaptureCells);
  }
}

async function renderScenario(
  ctx: DiffContext,
  pkg: WidgetPackage,
  scenario: Scenario,
  validator: ReturnType<typeof compiledValidator>,
  deployment: { readonly urlHosts?: readonly string[] },
): Promise<Result<UiTree>> {
  const rendered = await ctx.runner.render(
    pkg,
    {
      params: scenario.params,
      state: scenario.state ?? pkg.manifest.initialState,
      context: scenario.context,
      data: scenario.data,
      actions: scenario.actions ?? {},
    },
    {
      catalog: ctx.catalog,
      capabilities: ctx.capabilities,
      ...deployment,
      surfaceId: ctx.surfaceId,
      revision: ctx.nextRevision(),
      debug: true,
      ...(ctx.options.limits ? { limits: ctx.options.limits } : {}),
      ...(ctx.options.libraries ? { libraries: ctx.options.libraries } : {}),
    },
  );
  return rendered.ok
    ? validator.validateTree(rendered.value, ctx.options.limits ? { limits: ctx.options.limits } : undefined)
    : rendered;
}

function diffOnePair(name: string, treeA: UiTree, treeB: UiTree, maxTreeBytes: number): ScenarioDiff {
  const patched = diffTrees(treeA, treeB);
  if (!patched.ok) return { scenario: name, errors: { b: patched.errors } };
  const size = utf8Length(JSON.stringify(patched.value));
  if (size > maxTreeBytes)
    return {
      scenario: name,
      errors: {
        b: [
          {
            kind: "limit-exceeded",
            pointer: "/scenario",
            message: `Scenario "${name}" patch is ${size} bytes, over the ${maxTreeBytes}-byte limit`,
            expected: `a patch of at most ${maxTreeBytes} bytes`,
          },
        ],
      },
    };
  return { scenario: name, patch: patched.value };
}

async function compareScenarios(
  ctx: DiffContext,
  pkgA: WidgetPackage,
  pkgB: WidgetPackage,
  mapA: ReadonlyMap<string, Scenario>,
  mapB: ReadonlyMap<string, Scenario>,
  allNames: readonly string[],
): Promise<ScenarioDiff[]> {
  const deployment = ctx.options.urlHosts ? { urlHosts: ctx.options.urlHosts } : {};
  const validatorA = compiledValidator(
    { catalog: ctx.catalog, capabilities: ctx.capabilities, manifest: pkgA.manifest, ...deployment },
    pkgA.hash,
  );
  const validatorB = compiledValidator(
    { catalog: ctx.catalog, capabilities: ctx.capabilities, manifest: pkgB.manifest, ...deployment },
    pkgB.hash,
  );
  const scenarios: ScenarioDiff[] = [];
  for (const name of allNames) {
    const scenA = mapA.get(name);
    const scenB = mapB.get(name);
    if (!scenB) {
      scenarios.push({ scenario: name, only: "a" });
      continue;
    }
    if (!scenA) {
      scenarios.push({ scenario: name, only: "b" });
      continue;
    }
    const resA = await renderScenario(ctx, pkgA, scenA, validatorA, deployment);
    const resB = await renderScenario(ctx, pkgB, scenB, validatorB, deployment);
    if (!resA.ok || !resB.ok) {
      scenarios.push({
        scenario: name,
        errors: {
          ...(resA.ok ? {} : { a: resA.errors }),
          ...(resB.ok ? {} : { b: resB.errors }),
        },
      });
      continue;
    }
    scenarios.push(diffOnePair(name, resA.value, resB.value, ctx.maxTreeBytes));
  }
  return scenarios;
}

function capturePreflight(
  ctx: DiffContext,
  captureInput: CaptureInput,
  mapA: ReadonlyMap<string, Scenario>,
  mapB: ReadonlyMap<string, Scenario>,
  sharedNames: readonly string[],
): Result<readonly string[]> {
  let targetScenarios: readonly string[] = sharedNames;
  if (captureInput.scenarios !== undefined) {
    const missing = captureInput.scenarios.filter((name) => !mapA.has(name) || !mapB.has(name));
    if (missing.length)
      return failure(
        "unknown-name",
        "/capture/scenarios",
        `Capture scenarios must exist in both packages: ${missing.join(", ")} (shared: ${sharedNames.join(", ") || "none"})`,
      );
    targetScenarios = captureInput.scenarios;
  }
  if (!ctx.options.preview)
    return failure(
      "not-found",
      "/capture",
      "The config module names no preview(): add `preview: async (binding) => ({ url, close })` to serve the app's own page.",
    );
  if (!ctx.options.capture)
    return failure("not-found", "/capture", "No capture backend configured: inject capture in createAuthoring().");
  return { ok: true, value: targetScenarios };
}

async function capturePair(
  ctx: DiffContext,
  pkgA: WidgetPackage,
  pkgB: WidgetPackage,
  captureInput: CaptureInput,
  targetScenarios: readonly string[],
): Promise<Result<{ readonly a: readonly AuthoringCaptureCell[]; readonly b: readonly AuthoringCaptureCell[] }>> {
  if (targetScenarios.length === 0) return { ok: true, value: { a: [], b: [] } };
  const sessionA = createDraftSession(ctx.options);
  const adoptedA = sessionA.adopt(pkgA, refOf(pkgA));
  if (!adoptedA.ok) return { ok: false, errors: rooted("/a", adoptedA.errors) };
  const sessionB = createDraftSession(ctx.options);
  const adoptedB = sessionB.adopt(pkgB, refOf(pkgB));
  if (!adoptedB.ok) return { ok: false, errors: rooted("/b", adoptedB.errors) };

  const perSide = Math.floor(ctx.maxCaptureCells / 2);
  try {
    ctx.setOverride({ session: sessionA, pkg: pkgA });
    const bound = await ctx.bindPreview(pkgA);
    if (!bound.ok) return { ok: false, errors: rooted("/capture", bound.errors) };
    const capturedA = await captureSide(bound.value, targetScenarios, captureInput, ctx, perSide);
    if (!capturedA.ok) return capturedA;
    ctx.setOverride({ session: sessionB, pkg: pkgB });
    const capturedB = await captureSide(bound.value, targetScenarios, captureInput, ctx, perSide);
    if (!capturedB.ok) return capturedB;
    return { ok: true, value: { a: capturedA.value, b: capturedB.value } };
  } finally {
    ctx.setOverride(undefined);
  }
}

function checkDiffInput(input: unknown): Result<{ a: unknown; b: unknown; capture?: CaptureInput }> {
  if (!plainObject(input)) return failure("invalid-document", "", "Expected a diff input object");
  for (const key of Object.keys(input))
    if (!["a", "b", "capture"].includes(key))
      return failure("invalid-document", `/${pointerSegment(key)}`, "Unexpected diff argument");
  if (input.capture === undefined) return { ok: true, value: { a: input.a, b: input.b } };
  const checked = checkCaptureInput(input.capture);
  return checked.ok ? { ok: true, value: { a: input.a, b: input.b, capture: checked.value } } : checked;
}

/** Compares two verified versions of one widget: manifest delta, per-scenario tree patches and optional capture pair. */
export async function diffPackages(ctx: DiffContext, input: unknown): Promise<Result<PackageDiff>> {
  const args = checkDiffInput(input);
  if (!args.ok) return args;

  const sideA = await resolveSide(ctx, args.value.a, "a");
  if (!sideA.ok) return sideA;
  const sideB = await resolveSide(ctx, args.value.b, "b");
  if (!sideB.ok) return sideB;
  const pkgA = sideA.value;
  const pkgB = sideB.value;

  const manifest = classifyPackageChange(pkgA, pkgB, ctx.capabilities);
  if (!manifest.ok) return manifest;

  const mapA = new Map(pkgA.scenarios.map((scenario) => [scenario.name, scenario]));
  const mapB = new Map(pkgB.scenarios.map((scenario) => [scenario.name, scenario]));
  const allNames = [...mapA.keys(), ...[...mapB.keys()].filter((name) => !mapA.has(name))];
  const sharedNames = [...mapA.keys()].filter((name) => mapB.has(name));

  let targetScenarios: readonly string[] | undefined;
  if (args.value.capture !== undefined) {
    const preflight = capturePreflight(ctx, args.value.capture, mapA, mapB, sharedNames);
    if (!preflight.ok) return preflight;
    targetScenarios = preflight.value;
  }

  const scenarios = await compareScenarios(ctx, pkgA, pkgB, mapA, mapB, allNames);
  const captured =
    args.value.capture !== undefined && targetScenarios !== undefined
      ? await capturePair(ctx, pkgA, pkgB, args.value.capture, targetScenarios)
      : undefined;
  if (captured && !captured.ok) return captured;

  return {
    ok: true,
    value: {
      a: refOf(pkgA),
      b: refOf(pkgB),
      manifest: manifest.value,
      scenarios,
      ...(captured ? { captures: captured.value } : {}),
    },
  };
}

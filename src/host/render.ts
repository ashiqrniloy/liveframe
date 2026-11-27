import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { bindSources } from "../formats/manifest.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { Json, UiTree } from "../formats/tree.ts";
import { at, withoutDebug } from "../internal.ts";
import { digest, isLoneSurrogateError, renderKey } from "../pack/hash.ts";
import type { RunnerOptions } from "../preview/runner.ts";
import type { LanguageSchema } from "../schema.ts";
import type { WidgetInputs } from "../sdk/types.ts";
import { loadPlacement } from "../store/load.ts";
import { type CompiledValidator, compileValidator } from "../validate/compile.ts";
import { diffTrees } from "../validate/patch.ts";
import { compileSchema } from "../validate/schema.ts";
import { notifier } from "./events.ts";
import type { Actions, HostWiring, Installs, Rendered, Served, SourceCall, SourceResult } from "./types.ts";

/**
 * What install each validator was compiled for, so a stale `previous` is never reused against a new install.
 * This records the host's install, not what the validator was compiled from (that is `factsOf` in
 * `validate/compile.ts`).
 */
const compiledFor = new WeakMap<CompiledValidator, Installs[string]>();

const MAX_MESSAGE = 500;
/** A host's free text, cut to what a widget may be shown. */
export const cut = (text: string): string => [...text].slice(0, MAX_MESSAGE).join("");
const FAILURES = ["unauthorized", "unavailable", "stale", "failed"] as const;

const refuse = (kind: LiveframeError["kind"], pointer: string, message: string): LiveframeError[] => [
  { kind, pointer, message },
];

/** A resolver's answer for one call; anything that is not a well-formed `SourceResult` counts as failed. */
function sourceResult(results: unknown, alias: string): SourceResult {
  const raw =
    results !== null && typeof results === "object" && Object.hasOwn(results, alias)
      ? (results as Record<string, unknown>)[alias]
      : undefined;
  if (raw !== null && typeof raw === "object") {
    const { ok, value, reason, message } = raw as Record<string, unknown>;
    if (ok === true && value !== undefined) return { ok: true, value: value as Json };
    // A pending answer has no value and no text: one that carries a value counts as failed (law 4).
    if (ok === false && reason === "pending" && !Object.hasOwn(raw, "value")) return { ok: false, reason };
    if (ok === false && FAILURES.includes(reason as (typeof FAILURES)[number]))
      return {
        ok: false,
        reason: reason as (typeof FAILURES)[number],
        ...(typeof message === "string" ? { message: cut(message) } : {}),
      };
  }
  return { ok: false, reason: "failed" };
}

export type RenderArgs<V> = HostWiring<V> & {
  readonly placementId: string;
  /** The catalog this surface is for. The manifest's own `catalogId` is checked against it, never used to select it. */
  readonly catalogId: string;
  readonly scope?: string;
  /** Opaque to the library: handed to `resolve` as given. */
  readonly viewer: V;
  readonly context: Json;
  readonly actions?: Actions;
  /** The last accepted surface for this placement and scope, as the host stored it. */
  readonly previous?: Served;
  /** A revision floor for a host that can lose `previous` while a client stays connected. */
  readonly revision?: number;
  readonly surfaceId?: string;
  /** State to render instead of the stored state, for a host that has just written it. */
  readonly state?: Json;
};

type Reason = "unauthorized" | "unavailable" | "stale" | "failed" | "pending" | "invalid-result";

/** What a widget sees of a reported failure or pending answer, or `undefined` when its source declares no such variant. */
function envelope(schema: LanguageSchema, failure: { reason: string; message?: string | undefined }): Json | undefined {
  if (
    !("discriminator" in schema) ||
    schema.discriminator !== "status" ||
    !Object.hasOwn(schema.mapping, failure.reason)
  )
    return undefined;
  return { status: failure.reason, ...(failure.message === undefined ? {} : { reason: failure.message }) };
}

/** R4. One read as the viewer. A rejection's text may carry host internals, so it is never copied. */
async function readSources<V>(args: RenderArgs<V>, calls: readonly SourceCall[]): Promise<unknown> {
  if (!calls.length) return undefined;
  try {
    return await args.resolve(calls, args.viewer);
  } catch {
    return undefined;
  }
}

/** R5. Fit each result to its source's schema. A host's bad value stays loud; a failure becomes an envelope if it can. */
function fitData(
  capabilities: Installs[string]["capabilities"],
  calls: readonly SourceCall[],
  results: unknown,
  report: (alias: string, source: string, reason: Reason) => void,
): Result<Record<string, Json>> {
  const data: Record<string, Json> = {};
  for (const { alias, source } of calls) {
    const schema = capabilities.sources[source]?.result;
    if (!schema) return { ok: false, errors: refuse("unknown-name", "/data", "Undeclared source") };
    const answer = sourceResult(results, alias);
    if (!answer.ok) report(alias, source, answer.reason);
    const value = answer.ok ? answer.value : envelope(schema, answer);
    if (value === undefined) return { ok: false, errors: refuse("render-failed", `/data/${alias}`, "Source failed") };
    const errors: LiveframeError[] = [];
    if (!compileSchema(schema)(value, `/data/${alias}`, { errors, maxErrors: DEFAULT_MAX_ERRORS })) {
      if (answer.ok) report(alias, source, "invalid-result");
      return { ok: false, errors };
    }
    data[alias] = value;
  }
  return { ok: true, value: data };
}

const invalidUnicode = (pointer: string) =>
  new LiveframeFailure(refuse("render-failed", pointer, "Input contains a lone surrogate"));

function containsLoneSurrogate(value: Json): boolean {
  try {
    digest(value);
    return false;
  } catch (error) {
    if (isLoneSurrogateError(error)) return true;
    throw error;
  }
}

/** Locate the invalid input only after canonical hashing reports a lone surrogate. */
function placementKey(
  inputs: Parameters<typeof renderKey>[0] & {
    params: Json;
    state: Json;
    context: Json;
    data: Record<string, Json>;
  },
  capabilities: Installs[string]["capabilities"],
  calls: readonly SourceCall[],
  report: (alias: string, source: string, reason: Reason) => void,
): string {
  try {
    return renderKey(inputs);
  } catch (error) {
    if (!isLoneSurrogateError(error)) throw error;
  }

  for (const field of ["params", "state", "context"] as const)
    if (containsLoneSurrogate(inputs[field])) throw invalidUnicode(`/${field}`);

  for (const { alias, source } of calls) {
    const value = inputs.data[alias];
    if (value === undefined || !containsLoneSurrogate(value)) continue;
    report(alias, source, "invalid-result");
    const schema = capabilities.sources[source]?.result;
    const outcome = schema && envelope(schema, { reason: "failed" });
    const pointer = at("/data", alias);
    if (!schema || outcome === undefined || !compileSchema(schema)(outcome, pointer, { errors: [], maxErrors: 0 }))
      throw invalidUnicode(pointer);
    inputs.data[alias] = outcome;
  }
  return renderKey(inputs);
}

/** R8. A runner that throws or answers with a non-`Result` is a failed render with a fixed message. */
async function runWidget<V>(
  args: RenderArgs<V>,
  pkg: WidgetPackage,
  inputs: WidgetInputs,
  options: RunnerOptions,
): Promise<Result<UiTree>> {
  let rendered: unknown;
  try {
    rendered = await args.runner.render(pkg, inputs, { ...options, ...args.runOptions });
  } catch {
    rendered = undefined;
  }
  if (rendered === null || typeof rendered !== "object" || typeof (rendered as Result<unknown>).ok !== "boolean")
    return { ok: false, errors: refuse("render-failed", "", "Runner failed") };
  const result = rendered as Result<UiTree>;
  return result.ok || args.runOptions?.debug === true ? result : { ok: false, errors: withoutDebug(result.errors) };
}

/** R9. Validate on the host (law 2), then check the two fields `checkOffered` will later trust. */
function checkTree(
  validator: CompiledValidator,
  tree: unknown,
  surfaceId: string,
  revision: number,
  limits?: RunnerOptions["limits"],
): Result<UiTree> {
  const checked = validator.validateTree(tree, limits ? { limits } : undefined);
  if (!checked.ok) return checked;
  if (checked.value.surfaceId !== surfaceId)
    return { ok: false, errors: refuse("invalid-document", "/surfaceId", "Unexpected surface") };
  if (checked.value.revision !== revision)
    return { ok: false, errors: refuse("invalid-document", "/revision", "Unexpected revision") };
  return checked;
}

/**
 * Compile a validator for a verified package under one install, and record the install so R9 reuses it.
 * Exported for `reviveServed` only; `/host` does not re-export it.
 */
export function compileFor(pkg: WidgetPackage, install: Installs[string]): CompiledValidator {
  const validator = compileValidator({ ...install, manifest: pkg.manifest });
  compiledFor.set(validator, install);
  return validator;
}

/** R9. The validator is reused only for the same install and package; anything else is compiled afresh. */
function validatorFor(previous: Served | undefined, pkg: WidgetPackage, install: Installs[string]): CompiledValidator {
  if (previous && previous.package.hash === pkg.hash && compiledFor.get(previous.validator) === install)
    return previous.validator;
  return compileFor(pkg, install);
}

/** R10. A patch is only meaningful between trees of one surface and catalog. */
const comparable = (previous: Served, tree: UiTree): boolean =>
  previous.tree.surfaceId === tree.surfaceId && previous.tree.catalogId === tree.catalogId;

/** R6. Nothing the tree depends on changed: same inputs, same surface, and no demand for a newer revision. */
function unchanged(
  previous: Served,
  next: { key: string; surfaceId: string; placementId: string; scope: string; floor: number | undefined },
): boolean {
  return (
    previous.key === next.key &&
    previous.tree.surfaceId === next.surfaceId &&
    previous.placementId === next.placementId &&
    previous.scope === next.scope &&
    (next.floor === undefined || next.floor <= previous.revision)
  );
}

type Loaded = Extract<Awaited<ReturnType<typeof loadPlacement>>, { ok: true }>["value"];

const identity = (pkg: WidgetPackage) => ({ id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash });

/**
 * R2a. The app's `admit`, by verified identity only: the package, then each library once, under the root pin it is
 * reached through. Anything but `true`, a rejection or a throw refuses, with fixed text (law 4).
 */
async function refusedAdmission<V>(
  admit: NonNullable<HostWiring<V>["admit"]>,
  { package: pkg, libraries }: Loaded,
  viewer: V,
): Promise<LiveframeError[] | undefined> {
  const allows = async (item: WidgetPackage) => {
    try {
      return (await admit(identity(item), viewer)) === true;
    } catch {
      return false;
    }
  };
  if (!(await allows(pkg))) return refuse("not-admitted", "/widget", "Package not admitted");
  const unseen = new Map(libraries?.map((lib) => [lib.hash, lib]));
  const walk = async (hash: string): Promise<boolean> => {
    const lib = unseen.get(hash);
    if (!lib) return true;
    unseen.delete(hash);
    if (!(await allows(lib))) return false;
    for (const pin of lib.manifest.dependencies ?? []) if (!(await walk(pin.hash))) return false;
    return true;
  };
  for (const [i, pin] of (pkg.manifest.dependencies ?? []).entries())
    if (!(await walk(pin.hash))) return refuse("not-admitted", `/manifest/dependencies/${i}`, "Library not admitted");
  return undefined;
}

/**
 * R2. `loadPlacement`, then `admit` when the host gives one. Every pipeline load goes through here, so nothing runs,
 * writes or dispatches for a package the app refused. A failure raises `load-failed`.
 */
export async function loadAdmitted<V>(
  wiring: HostWiring<V> & { readonly viewer: V },
  install: Installs[string],
  placementId: string,
  inputs: { readonly scope: string; readonly state?: unknown },
): Promise<Result<Loaded>> {
  const limits = wiring.runOptions?.limits;
  const loaded = await loadPlacement(wiring.store, placementId, limits ? { ...install, limits } : install, {
    ...inputs,
    ...(wiring.verified ? { verified: wiring.verified } : {}),
  });
  const errors = !loaded.ok
    ? loaded.errors
    : wiring.admit && (await refusedAdmission(wiring.admit, loaded.value, wiring.viewer));
  if (!errors) return loaded;
  notifier(wiring.onEvent)?.({ type: "load-failed", placementId, errors });
  return { ok: false, errors };
}

/**
 * Load a placement, resolve its sources as the viewer, render, validate the tree on the host and diff it
 * against `previous` (spec §7.7, steps R1–R11). Stateless: every call is a function of its arguments and
 * the injected effects.
 */
export async function renderPlacement<V>(args: RenderArgs<V>): Promise<Result<Rendered>> {
  const { placementId, catalogId, installs } = args;
  const notify = notifier(args.onEvent);

  // R1. The install.
  if (!Object.hasOwn(installs, catalogId)) {
    const errors = refuse("catalog-mismatch", "/catalogId", "Unknown catalog");
    notify?.({ type: "load-failed", placementId, errors });
    return { ok: false, errors };
  }
  const install = installs[catalogId] as Installs[string];

  // R2. Load and verify the stored records, then let the app admit them.
  const loaded = await loadAdmitted(args, install, placementId, {
    scope: args.scope ?? "",
    ...(args.state === undefined ? {} : { state: args.state }),
  });
  if (!loaded.ok) return loaded;
  return renderLoaded(args, install, loaded.value);
}

/** R2 (reports) to R11 for a placement the caller has already loaded; `handleIntent` shares it after a state write. */
export async function renderLoaded<V>(
  args: RenderArgs<V>,
  install: Installs[string],
  loaded: Loaded,
): Promise<Result<Rendered>> {
  const { placementId, catalogId, context, previous } = args;
  const notify = notifier(args.onEvent);
  const scope = args.scope ?? "";
  const failed = (type: "render-failed" | "tree-rejected", errors: readonly LiveframeError[]) => {
    notify?.({ type, placementId, errors });
    return { ok: false, errors } as const;
  };
  const { package: pkg, params, state, reset, migrated, libraries } = loaded;
  if (reset) notify?.({ type: "state-reset", placementId, errors: reset });
  if (migrated) notify?.({ type: "state-migrated", placementId, errors: migrated });

  try {
    // R3. Bind the manifest's sources to this render's inputs.
    const actions = args.actions ?? {};
    const bound = bindSources(pkg.manifest, install.capabilities, { params, state, context });
    if (!bound.ok) return failed("render-failed", bound.errors);

    // R4–R5. Read as the viewer, then fit.
    const calls = Object.entries(bound.value).map(([alias, { source, params }]) => ({ alias, source, params }));
    const report = (alias: string, source: string, reason: Reason) =>
      notify?.(
        reason === "pending"
          ? { type: "source-pending", placementId, alias, source }
          : { type: "source-failed", placementId, alias, source, reason },
      );
    const fitted = fitData(install.capabilities, calls, await readSources(args, calls), report);
    if (!fitted.ok) return failed("render-failed", fitted.errors);
    const data = fitted.value;

    // R6. Skip when nothing the tree depends on has changed.
    const surfaceId = args.surfaceId ?? placementId;
    const key = placementKey(
      { hash: pkg.hash, catalogId, params, state, data, context, actions },
      install.capabilities,
      calls,
      report,
    );
    if (previous && unchanged(previous, { key, surfaceId, placementId, scope, floor: args.revision })) {
      notify?.({ type: "render-skipped", placementId, revision: previous.revision });
      return { ok: true, value: { served: previous, skipped: true } };
    }

    // R7. The revision: at least one past `previous`, and at least the caller's floor.
    const revision = previous ? Math.max(args.revision ?? 0, previous.revision + 1) : (args.revision ?? 1);

    // R8. Run the widget.
    const rendered = await runWidget(
      args,
      pkg,
      { params, state, context, data, actions },
      {
        ...install, // catalog, capabilities and urlHosts, as the host's validator is compiled
        surfaceId,
        revision,
        ...(libraries ? { libraries } : {}),
      },
    );
    if (!rendered.ok) return failed("render-failed", rendered.errors);

    // R9. Validate on the host. The validator is reused only for the same install and package.
    const validator = validatorFor(previous, pkg, install);
    const checked = checkTree(validator, rendered.value, surfaceId, revision, args.runOptions?.limits);
    if (!checked.ok) return failed("tree-rejected", checked.errors);
    const tree = checked.value;

    // R10. A patch when the last tree is comparable; a failure to diff simply means "send the whole tree".
    const patch = previous && comparable(previous, tree) ? diffTrees(previous.tree, tree) : undefined;

    // R11. The host stores `served` as `previous`; the rest belongs to this call.
    const served: Served = {
      placementId,
      scope,
      tree,
      key,
      revision,
      validator,
      package: { id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash },
      state,
      bound: bound.value,
      manifest: pkg.manifest,
    };
    return {
      ok: true,
      value: {
        served,
        skipped: false,
        ...(patch?.ok ? { patch: patch.value } : {}),
        ...(reset ? { reset } : {}),
        ...(migrated ? { migrated } : {}),
      },
    };
  } catch (error) {
    // A malformed installed document or a non-JSON input; the host still gets a typed answer.
    if (error instanceof LiveframeFailure) return failed("render-failed", error.errors);
    if (error instanceof TypeError) return failed("render-failed", refuse("invalid-document", "", error.message));
    throw error;
  }
}

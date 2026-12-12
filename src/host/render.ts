import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { bindSources } from "../formats/manifest.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { Json, UiTree } from "../formats/tree.ts";
import { at, withoutDebug } from "../internal.ts";
import { digest, isLoneSurrogateError, renderKey } from "../pack/hash.ts";
import { type RenderJob, type Runner, type RunnerOptions, renderAll } from "../preview/runner.ts";
import { validatorFor } from "../runner-kit/cache.ts";
import type { LanguageSchema } from "../schema.ts";
import type { WidgetInputs } from "../sdk/types.ts";
import { type LoadRequest, type loadPlacement, loadPlacements } from "../store/load.ts";
import { type CompiledValidator, factsOf } from "../validate/compile.ts";
import { reframe } from "../validate/framed.ts";
import { diffTrees } from "../validate/patch.ts";
import { compileSchema } from "../validate/schema.ts";
import { acceptedWithin } from "../validate/tree.ts";
import { notifier } from "./events.ts";
import { type Outcome, sharedRender } from "./render-cache.ts";
import type { Actions, HostWiring, Installs, Rendered, Served, SourceCall, SourceResult } from "./types.ts";

const MAX_MESSAGE = 500;
/** A host's free text, cut to what a widget may be shown. */
export const cut = (text: string): string => [...text].slice(0, MAX_MESSAGE).join("");
const FAILURES = ["unauthorized", "unavailable", "stale", "failed"] as const;

const refuse = (kind: LiveframeError["kind"], pointer: string, message: string): LiveframeError[] => [
  { kind, pointer, message },
];

/** A resolver's answer for one call, by its `id`; anything that is not a well-formed `SourceResult` counts as failed. */
function sourceResult(results: unknown, id: string): SourceResult {
  const raw =
    results !== null && typeof results === "object" && Object.hasOwn(results, id)
      ? (results as Record<string, unknown>)[id]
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
  /**
   * The override scopes to merge over the placement, most general first, as `loadPlacement` takes them (spec §7.4).
   * Build it on the server from the viewer's session; never take it from a widget or the browser.
   */
  readonly chain?: readonly string[];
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
async function readSources<V>(
  args: Pick<HostWiring<V>, "resolve"> & { readonly viewer: V },
  calls: readonly SourceCall[],
): Promise<unknown> {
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
  for (const { id, alias, source } of calls) {
    const schema = capabilities.sources[source]?.result;
    if (!schema) return { ok: false, errors: refuse("unknown-name", "/data", "Undeclared source") };
    const answer = sourceResult(results, id);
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

/**
 * R9. Validate on the host (law 2), then check the two fields `checkOffered` will later trust. A tree this very
 * validator already accepted in this realm, under totals within the host's limits, is not walked again: the
 * record is written only by this library's own walk and build (spec §10).
 */
function checkTree(
  validator: CompiledValidator,
  tree: unknown,
  surfaceId: string,
  revision: number,
  limits?: RunnerOptions["limits"],
): Result<UiTree> {
  const checked: Result<UiTree> = acceptedWithin(tree, factsOf(validator), limits)
    ? { ok: true, value: tree as UiTree }
    : validator.validateTree(tree, limits ? { limits } : undefined);
  if (!checked.ok) return checked;
  if (checked.value.surfaceId !== surfaceId)
    return { ok: false, errors: refuse("invalid-document", "/surfaceId", "Unexpected surface") };
  if (checked.value.revision !== revision)
    return { ok: false, errors: refuse("invalid-document", "/revision", "Unexpected revision") };
  return checked;
}

/**
 * The validator for a verified package under one install: the one `/runner-kit` keeps, so the reference runners
 * and R9 hold the same object and a new viewer compiles nothing. Exported for `reviveServed`; `/host` does not
 * re-export it.
 */
export const hostValidator = (pkg: WidgetPackage, install: Installs[string]): CompiledValidator =>
  validatorFor({ ...install, manifest: pkg.manifest }, pkg.hash);

/** R7a's key: the inputs' `renderKey` and every run option that can change what R8 and R9 answer. */
const runKey = (key: string, options: HostWiring<unknown>["runOptions"]): string =>
  JSON.stringify([key, options?.limits ?? null, options?.debug === true]);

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
 * R2. `loadPlacement`, then `admit` when the host gives one. Every pipeline load goes through here or `admitted`, so
 * nothing runs, writes or dispatches for a package the app refused. A failure raises `load-failed`.
 */
export async function loadAdmitted<V>(
  wiring: HostWiring<V> & { readonly viewer: V },
  install: Installs[string],
  placementId: string,
  inputs: LoadInputs,
): Promise<Result<Loaded>> {
  const [loaded] = await loadPlacements(
    wiring.store,
    [loadRequest(wiring, install, placementId, inputs)],
    wiring.verified,
  );
  return admitted(wiring, placementId, loaded as Result<Loaded>);
}

/** What the host loads a placement with: its scope, a state to use instead of the stored one, and the chain. */
type LoadInputs = { readonly scope: string; readonly state?: unknown; readonly chain?: readonly string[] };

/** What `loadPlacements` is asked for one placement, under the host's limits. */
function loadRequest<V>(wiring: HostWiring<V>, install: Installs[string], id: string, inputs: LoadInputs): LoadRequest {
  const limits = wiring.runOptions?.limits;
  return { id, options: limits ? { ...install, limits } : install, ...inputs };
}

/** R2a and the `load-failed` report for a placement already loaded. */
async function admitted<V>(
  wiring: HostWiring<V> & { readonly viewer: V },
  placementId: string,
  loaded: Result<Loaded>,
): Promise<Result<Loaded>> {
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
  const install = installFor(args);
  if (!install.ok) return install;

  // R2. Load and verify the stored records, then let the app admit them.
  const loaded = await loadAdmitted(args, install.value, args.placementId, loadInputs(args));
  if (!loaded.ok) return loaded;
  return renderLoaded(args, install.value, loaded.value);
}

/** R1. The install; an unknown catalog raises `load-failed`. */
function installFor<V>(args: RenderArgs<V>): Result<Installs[string]> {
  if (Object.hasOwn(args.installs, args.catalogId))
    return { ok: true, value: args.installs[args.catalogId] as Installs[string] };
  const errors = refuse("catalog-mismatch", "/catalogId", "Unknown catalog");
  notifier(args.onEvent)?.({ type: "load-failed", placementId: args.placementId, errors });
  return { ok: false, errors };
}

function loadInputs<V>(args: RenderArgs<V>): LoadInputs {
  return {
    scope: args.scope ?? "",
    ...(args.state === undefined ? {} : { state: args.state }),
    ...(args.chain === undefined ? {} : { chain: args.chain }),
  };
}

/** The most requests one `renderPlacements` call takes. */
const MAX_PAGE = 64;

/** One placement of a page: `renderPlacement`'s arguments without the wiring and the viewer, which the page shares. */
export type PageRequest = Omit<RenderArgs<unknown>, keyof HostWiring<unknown> | "viewer">;

/**
 * Render a page of placements (spec §7.7): one round of reads (one `Store.load` call when the store has it), one
 * `resolve` call with every source call of the page, then R5–R11 per placement. Each call's `id` is
 * `JSON.stringify([index, alias])`, so two placements that bind one alias get their own data. Resolves one result per
 * request, in order; one placement's failure is only its own.
 */
export async function renderPlacements<V>(
  wiring: HostWiring<V> & { readonly viewer: V },
  requests: readonly PageRequest[],
): Promise<Result<Rendered>[]> {
  if (requests.length > MAX_PAGE) {
    const errors = refuse("limit-exceeded", "/requests", `Expected at most ${MAX_PAGE} requests`);
    return requests.map(() => ({ ok: false, errors }));
  }
  const pages: RenderArgs<V>[] = requests.map((request) => ({ ...wiring, ...request }));

  // R1–R2 for every placement, the reads in one round.
  const installs = pages.map(installFor);
  const wanted = pages.flatMap((args, i) => {
    const install = installs[i] as Result<Installs[string]>;
    return install.ok ? [loadRequest(wiring, install.value, args.placementId, loadInputs(args))] : [];
  });
  const reads = await loadPlacements(wiring.store, wanted, wiring.verified);
  let next = 0;
  const loads = await Promise.all(
    pages.map((args, i) => {
      const install = installs[i] as Result<Installs[string]>;
      return install.ok ? admitted(args, args.placementId, reads[next++] as Result<Loaded>) : install;
    }),
  );

  // R3 for every placement, then R4 once for the page.
  const prepared = loads.map((loaded, i) =>
    loaded.ok
      ? prepare(pages[i] as RenderArgs<V>, (installs[i] as { value: Installs[string] }).value, loaded.value, (alias) =>
          JSON.stringify([i, alias]),
        )
      : loaded,
  );
  const results = await readSources(
    wiring,
    prepared.flatMap((step) => (step.ok ? step.value.calls : [])),
  );

  // R5–R11 per placement, the runner calls of R8 in one batch. A placement that shares a render (R7a) waits on it.
  const batch = batching(wiring.runner);
  const finished = prepared.map((step, i) =>
    step.ok ? finish({ ...(pages[i] as RenderArgs<V>), runner: batch.runner }, step.value, results) : step,
  );
  batch.flush();
  return Promise.all(finished);
}

/**
 * R8 for a page: every `render` the returned runner is asked for before `flush()` joins one `renderAll` batch.
 * `finish` reaches its runner call without awaiting, so each placement's call is made before `flush()`; one made
 * after it goes straight to the runner.
 */
function batching(runner: Runner): { readonly runner: Runner; flush(): void } {
  let held: { readonly job: RenderJob; readonly settle: (result: Result<UiTree>) => void }[] | undefined = [];
  return {
    runner: {
      render(pkg, inputs, options) {
        if (!held) return runner.render(pkg, inputs, options);
        const queue = held;
        return new Promise((settle) => queue.push({ job: { pkg, inputs, options }, settle }));
      },
    },
    flush() {
      const jobs = held ?? [];
      held = undefined;
      if (jobs.length === 0) return;
      void renderAll(
        runner,
        jobs.map(({ job }) => job),
      ).then((results) => {
        for (const [i, { settle }] of jobs.entries()) settle(results[i] as Result<UiTree>);
      });
    },
  };
}

/** R2 (reports) to R11 for a placement the caller has already loaded; `handleIntent` shares it after a state write. */
export async function renderLoaded<V>(
  args: RenderArgs<V>,
  install: Installs[string],
  loaded: Loaded,
): Promise<Result<Rendered>> {
  const prepared = prepare(args, install, loaded, (alias) => alias);
  if (!prepared.ok) return prepared;
  return finish(args, prepared.value, await readSources(args, prepared.value.calls));
}

/** A placement bound and ready to read: what R4 asks for and what R5–R11 continue from. */
type Prepared = {
  readonly install: Installs[string];
  readonly loaded: Loaded;
  readonly bound: Served["bound"];
  readonly calls: readonly SourceCall[];
};

/** `render-failed` or `tree-rejected`, reported for this placement. */
function failure<V>(args: RenderArgs<V>, type: "render-failed" | "tree-rejected", errors: readonly LiveframeError[]) {
  notifier(args.onEvent)?.({ type, placementId: args.placementId, errors });
  return { ok: false, errors } as const;
}

/** A malformed installed document or a non-JSON input; the host still gets a typed answer. */
function contain<V>(args: RenderArgs<V>, error: unknown): Result<never> {
  if (error instanceof LiveframeFailure) return failure(args, "render-failed", error.errors);
  if (error instanceof TypeError) return failure(args, "render-failed", refuse("invalid-document", "", error.message));
  throw error;
}

/** R2 (reports) and R3: bind the manifest's sources to this render's inputs, each call named by `id(alias)`. */
function prepare<V>(
  args: RenderArgs<V>,
  install: Installs[string],
  loaded: Loaded,
  id: (alias: string) => string,
): Result<Prepared> {
  const { placementId, context } = args;
  const notify = notifier(args.onEvent);
  const { package: pkg, params, state, reset, migrated } = loaded;
  if (reset) notify?.({ type: "state-reset", placementId, errors: reset });
  if (migrated) notify?.({ type: "state-migrated", placementId, errors: migrated });
  try {
    const bound = bindSources(pkg.manifest, install.capabilities, { params, state, context });
    if (!bound.ok) return failure(args, "render-failed", bound.errors);
    const calls = Object.entries(bound.value).map(([alias, { source, params }]) => ({
      id: id(alias),
      placementId,
      alias,
      source,
      params,
    }));
    return { ok: true, value: { install, loaded, bound: bound.value, calls } };
  } catch (error) {
    return contain(args, error);
  }
}

/** R5–R11 for a prepared placement, given the page's `resolve` answer. */
async function finish<V>(args: RenderArgs<V>, prepared: Prepared, results: unknown): Promise<Result<Rendered>> {
  const { placementId, catalogId, context, previous } = args;
  const { install, loaded, calls } = prepared;
  const notify = notifier(args.onEvent);
  const scope = args.scope ?? "";
  const failed = (type: "render-failed" | "tree-rejected", errors: readonly LiveframeError[]) =>
    failure(args, type, errors);
  const { package: pkg, params, state, reset, migrated, libraries } = loaded;

  try {
    const actions = args.actions ?? {};

    // R5. Fit what the viewer's read answered.
    const report = (alias: string, source: string, reason: Reason) =>
      notify?.(
        reason === "pending"
          ? { type: "source-pending", placementId, alias, source }
          : { type: "source-failed", placementId, alias, source, reason },
      );
    const fitted = fitData(install.capabilities, calls, results, report);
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

    // R8 and R9: run the widget and validate the tree on the host, once for every viewer with these inputs when the
    // host shares renders (R7a). A tree this validator already accepted is not walked again.
    const validator = hostValidator(pkg, install);
    const limits = args.runOptions?.limits;
    const produce = async (): Promise<Outcome> => {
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
      if (!rendered.ok) return { ok: false, type: "render-failed", errors: rendered.errors };
      const checked = checkTree(validator, rendered.value, surfaceId, revision, limits);
      return checked.ok ? checked : { ok: false, type: "tree-rejected", errors: checked.errors };
    };
    const { result, shared } = args.renderCache
      ? await sharedRender(args.renderCache, install, runKey(key, args.runOptions), produce)
      : { result: await produce(), shared: false };
    if (!result.ok) return failed(result.type, result.errors);
    let tree = result.value;
    if (shared) {
      // The shared body in this viewer's frame, recorded by difference, then R9's own check.
      const checked = checkTree(
        validator,
        reframe(tree, surfaceId, revision, validator, limits),
        surfaceId,
        revision,
        limits,
      );
      if (!checked.ok) return failed("tree-rejected", checked.errors);
      tree = checked.value;
      notify?.({ type: "render-shared", placementId, revision });
    }

    // R10. A patch when the last tree is comparable; a failure to diff simply means "send the whole tree".
    const patch =
      previous && comparable(previous, tree)
        ? diffTrees(previous.tree, tree, { fine: args.finePatches === true })
        : undefined;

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
      bound: prepared.bound,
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
    return contain(args, error);
  }
}

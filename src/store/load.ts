import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import type { WidgetPackage } from "../formats/package.ts";
import { boundValue, type Placement, validatePlacement, validateState } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import { libraryKey, MAX_GRAPH_DEPTH, MAX_GRAPH_PACKAGES } from "../pack/libraries.ts";
import type { verifyPackage } from "../pack/verify.ts";
import { absent, evaluate } from "../template/expr.ts";
import { compileSchema } from "../validate/schema.ts";
import { checkChain, resolvePlacement } from "./customize.ts";
import type { Store } from "./index.ts";
import { assertScope } from "./scope.ts";
import { type verifiedPackages, verifyStoredPackage } from "./verified.ts";

type Inputs = { params: Json; state: Json; reset?: readonly LiveframeError[]; migrated?: readonly LiveframeError[] };

/**
 * The manifest's `migrateState` applied to a stored state that no longer fits (spec §7.4): the initial state
 * overlaid with each evaluated key. Reads only `previous`; undefined when any expression fails or the
 * result still does not fit the schema, so the caller resets instead.
 */
function migrate(pkg: WidgetPackage, previous: Json): Json | undefined {
  const { migrateState, state, initialState } = pkg.manifest;
  if (!migrateState) return undefined;
  const next: Record<string, Json> = { ...(initialState as Record<string, Json>) };
  for (const [key, expr] of Object.entries(migrateState)) {
    const result = evaluate(expr, { previous });
    if (!result.ok) return undefined;
    if (result.value !== absent) next[key] = result.value;
  }
  const errors: LiveframeError[] = [];
  compileSchema(state)(next, "/state", { errors, maxErrors: 1 });
  return errors.length ? undefined : next;
}

type Install = Parameters<typeof verifyPackage>[1];

function problem(kind: LiveframeError["kind"], pointer: string, message: string): Result<never> {
  return { ok: false, errors: [{ kind, pointer, message }] };
}

type Pin = NonNullable<WidgetPackage["manifest"]["dependencies"]>[number];

/** One pinned library as read, verified; `not-found` when missing, `hash-mismatch` when it differs. */
function checkPin(
  doc: unknown,
  pin: Pin,
  at: string,
  install: Install,
  cache?: ReturnType<typeof verifiedPackages>,
): Result<WidgetPackage> {
  const key = libraryKey(pin.id, pin.version);
  if (doc === undefined) return problem("not-found", at, `Library ${key} not found`);
  const verified = verifyStoredPackage(doc, install, cache);
  if (!verified.ok) return verified;
  if (verified.value.hash !== pin.hash)
    return problem("hash-mismatch", `${at}/hash`, `Library ${key} does not match the pinned hash`);
  return verified;
}

/** `read`, marked handled so a read whose check is never reached cannot reject unobserved. */
function started<T>(read: Promise<T>): Promise<T> {
  read.catch(() => {});
  return read;
}

/** The raw records of one placement, from `Store.load` or separate reads; every one is still untrusted. */
type Records = {
  /** `undefined` when the placement is missing. */
  readonly placement: unknown;
  /**
   * Starts the package and state reads together for `widget`, the placement's own or the one its overrides chose;
   * each is awaited only when its check is reached. `library` reads the libraries that package pins.
   */
  rest(widget: Placement["widget"]): {
    readonly package: Promise<unknown>;
    readonly state: Promise<unknown>;
    library(id: string, version: string): Promise<unknown>;
  };
};

/** Separate reads: the placement first (a missing one costs one read), then its package and state together. */
async function separate(store: Store, id: string, scope: string, state: boolean): Promise<Result<Records>> {
  return {
    ok: true,
    value: {
      placement: await store.getPlacement(id),
      rest: (widget) => ({
        package: started(store.getPackage(widget.id, widget.version)),
        state: state ? started(store.getState(id, scope)) : Promise.resolve(undefined),
        library: (libId, version) => store.getPackage(libId, version),
      }),
    },
  };
}

/**
 * One answer of `Store.load`, at position `i` of its call, read as a placement's records. When overrides chose
 * another widget than the stored placement's, the answer's package and libraries are not that widget's, so they
 * are read from `store`; the state is the placement's either way.
 */
function answered(store: Store, raw: unknown, i: number): Result<Records> {
  // A missing placement answers `undefined`; read it as an answer with nothing in it.
  const answer: unknown = raw === undefined ? { libraries: [] } : raw;
  type Answer = { placement?: unknown; package?: unknown; libraries?: unknown; state?: unknown };
  const { placement, package: doc, libraries, state: stored } = (answer ?? {}) as Answer;
  if (typeof answer !== "object" || answer === null || !Array.isArray(libraries))
    return problem("invalid-document", `/load/${i}`, "Expected a placement's records");
  type Named = { manifest?: { id?: unknown; version?: unknown } } | null | undefined;
  const named = (libId: string, version: string) =>
    (libraries as Named[]).find((lib) => lib?.manifest?.id === libId && lib?.manifest?.version === version);
  const own = (placement as { widget?: { id?: unknown; version?: unknown } } | null | undefined)?.widget;
  return {
    ok: true,
    value: {
      placement,
      rest: (widget) =>
        own?.id === widget.id && own?.version === widget.version
          ? {
              package: Promise.resolve(doc),
              state: Promise.resolve(stored),
              library: async (libId, version) => named(libId, version),
            }
          : {
              package: started(store.getPackage(widget.id, widget.version)),
              state: Promise.resolve(stored),
              library: (libId, version) => store.getPackage(libId, version),
            },
    },
  };
}

/** One `Store.load` call for every request; an answer of another length fails each of them at `/load`. */
async function fromLoad(
  store: Store,
  requests: readonly { placementId: string; scope: string }[],
): Promise<Result<Records>[]> {
  const answers: unknown = await store.load?.(requests);
  if (!Array.isArray(answers) || answers.length !== requests.length) {
    const failure = problem("invalid-document", "/load", "Expected one answer per request");
    return requests.map(() => failure);
  }
  return answers.map((answer, i) => answered(store, answer, i));
}

/**
 * The library packages `pkg` pins, dependencies first and each once (spec §7.4): read by `(id, version)`,
 * verified like any stored package (through the host's cache when given), and required to have the
 * pinned hash. A pin whose package is missing is `not-found`; one whose content differs is
 * `hash-mismatch`. Nothing is returned for a package without dependencies. The pins of one package are read
 * together and checked in order, so the first bad pin wins as if they were read in turn.
 */
async function loadLibraries(
  library: ReturnType<Records["rest"]>["library"],
  pkg: WidgetPackage,
  install: Install,
  cache?: ReturnType<typeof verifiedPackages>,
): Promise<Result<readonly WidgetPackage[]>> {
  const ordered = new Map<string, WidgetPackage>();
  const visit = async (owner: WidgetPackage, trail: readonly string[]): Promise<Result<undefined>> => {
    const pins = owner.manifest.dependencies ?? [];
    const reads = pins.map((pin) =>
      trail.length >= MAX_GRAPH_DEPTH || trail.includes(libraryKey(pin.id, pin.version))
        ? Promise.resolve(undefined)
        : started(library(pin.id, pin.version)),
    );
    for (const [i, pin] of pins.entries()) {
      const at = `/manifest/dependencies/${i}`;
      const key = libraryKey(pin.id, pin.version);
      if (trail.includes(key)) return problem("invalid-document", at, `Dependency cycle at ${key}`);
      if (trail.length >= MAX_GRAPH_DEPTH)
        return problem("limit-exceeded", at, `Expected dependencies at most ${MAX_GRAPH_DEPTH} deep`);
      const found = checkPin(await reads[i], pin, at, install, cache);
      if (!found.ok) return found;
      const lib = found.value;
      if (ordered.has(lib.hash)) continue;
      const inner = await visit(lib, [...trail, key]);
      if (!inner.ok) return inner;
      ordered.set(lib.hash, lib);
      if (ordered.size > MAX_GRAPH_PACKAGES)
        return problem("limit-exceeded", at, `Expected at most ${MAX_GRAPH_PACKAGES} libraries in all`);
    }
    return { ok: true, value: undefined };
  };
  const walked = await visit(pkg, []);
  return walked.ok ? { ok: true, value: [...ordered.values()] } : walked;
}

/**
 * Start one state read per distinct source of `bind`, in the reader's scope (spec §7.4). A missing source
 * placement has no state, so it reads as `undefined` like any absent state.
 */
function startBound(
  bind: NonNullable<Placement["bind"]>,
  read: (placementId: string) => Promise<unknown>,
): ReadonlyMap<string, Promise<unknown>> {
  const reads = new Map<string, Promise<unknown>>();
  for (const { placement } of Object.values(bind))
    if (!reads.has(placement)) reads.set(placement, started(read(placement)));
  return reads;
}

/**
 * The stored params with each bound key read from its source's state. A stored state that is not JSON, or a path
 * that yields nothing, takes `default`; without one, the key is left out. The params schema then checks the result.
 */
async function resolveBound(placement: Placement, reads: ReadonlyMap<string, Promise<unknown>>): Promise<Json> {
  if (!placement.bind) return placement.params;
  const params: Record<string, Json> = { ...(placement.params as Record<string, Json>) };
  for (const [key, binding] of Object.entries(placement.bind)) {
    const stored = validateState(await reads.get(binding.placement));
    const value = stored.ok ? (boundValue(stored.value, binding.state) as Json | undefined) : undefined;
    if (value !== undefined) params[key] = value;
    else if (binding.default !== undefined) params[key] = binding.default;
  }
  return params;
}

/** Check host inputs against a verified package without reading or writing a store. */
export function verifyPlacementInputs(
  pkg: WidgetPackage,
  { params, state }: { params: unknown; state?: unknown },
): Result<Inputs> {
  const jsonParams = validateState(params);
  if (!jsonParams.ok)
    return { ok: false, errors: jsonParams.errors.map((error) => ({ ...error, pointer: `/params${error.pointer}` })) };
  const errors: LiveframeError[] = [];
  compileSchema(pkg.manifest.params)(params, "/params", { errors, maxErrors: DEFAULT_MAX_ERRORS });
  if (errors.length) return { ok: false, errors };
  const loaded = { params: jsonParams.value, state: pkg.manifest.initialState };
  if (state === undefined) return { ok: true, value: loaded };
  const json = validateState(state);
  if (!json.ok)
    return {
      ok: true,
      value: { ...loaded, reset: json.errors.map((error) => ({ ...error, pointer: `/state${error.pointer}` })) },
    };
  compileSchema(pkg.manifest.state)(state, "/state", { errors, maxErrors: DEFAULT_MAX_ERRORS });
  if (!errors.length) return { ok: true, value: { ...loaded, state: json.value } };
  const migrated = migrate(pkg, json.value);
  return {
    ok: true,
    value: migrated === undefined ? { ...loaded, reset: errors } : { ...loaded, state: migrated, migrated: errors },
  };
}

type Verified = ReturnType<typeof verifiedPackages>;
type Loaded = Inputs & { package: WidgetPackage; libraries?: readonly WidgetPackage[] };

/**
 * One placement to load: its id, the install to verify against, and `scope`, `state` and `chain` as `loadPlacement`
 * takes them.
 */
export type LoadRequest = {
  readonly id: string;
  readonly options: Install;
  readonly scope?: string;
  readonly state?: unknown;
  readonly chain?: readonly string[];
};

/** A store's typed refusal as a result; anything else (an I/O failure) still rejects. */
function contained(error: unknown): Result<never> {
  if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
  if (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    error.kind === "invalid-document" &&
    "pointer" in error &&
    typeof error.pointer === "string" &&
    "message" in error &&
    typeof error.message === "string"
  )
    return { ok: false, errors: [error as LiveframeError] };
  throw error;
}

const validScope = (scope: string): boolean => {
  try {
    assertScope(scope);
    return true;
  } catch {
    return false;
  }
};

/**
 * Load several placements: one `Store.load` call for every request that reads its stored state, when the store has
 * it, and separate reads otherwise, all started together; each chain's `getOverrides` read starts beside them. Each
 * answer is checked exactly as `loadPlacement` checks one, and one request's failure is only its own. Internal:
 * `renderPlacements` is the public way to load a page.
 */
export async function loadPlacements(
  store: Store,
  requests: readonly LoadRequest[],
  verified?: Verified,
): Promise<Result<Loaded>[]> {
  const scopes = requests.map((request) => request.scope ?? "");
  // An explicit state is never read, so that request reads separately; an invalid scope is refused before any read.
  const batched = store.load
    ? requests.flatMap((request, i) => (!Object.hasOwn(request, "state") && validScope(scopes[i] as string) ? [i] : []))
    : [];
  const answers =
    store.load && batched.length
      ? started(
          fromLoad(
            store,
            batched.map((i) => ({ placementId: (requests[i] as LoadRequest).id, scope: scopes[i] as string })),
          ),
        )
      : undefined;
  return Promise.all(
    requests.map(async (request, i) => {
      try {
        const scope = scopes[i] as string;
        assertScope(scope);
        const chain = request.chain === undefined ? undefined : checkChain(request.chain);
        if (chain && !chain.ok) return chain;
        // The overrides are read in one call, together with the placement.
        const overrides =
          chain && store.getOverrides ? started(store.getOverrides(request.id, chain.value)) : undefined;
        const at = batched.indexOf(i);
        const records =
          answers && at >= 0
            ? ((await answers)[at] as Result<Records>)
            : await separate(store, request.id, scope, !Object.hasOwn(request, "state"));
        const read = (source: string) => store.getState(source, scope);
        return records.ok ? await check(records.value, request, read, overrides, verified) : records;
      } catch (error) {
        return contained(error);
      }
    }),
  );
}

/**
 * Verify stored data without executing code or writing a reset back to the host's store. With `chain` and a store
 * that has `getOverrides`, the placement's overrides for those scopes are merged over it (`resolvePlacement`) before
 * every check; a merged record that does not fit is the load's error.
 */
export async function loadPlacement(
  store: Store,
  id: string,
  options: Install,
  inputs: {
    scope?: string;
    state?: unknown;
    chain?: readonly string[];
    verified?: ReturnType<typeof verifiedPackages>;
  } = {},
): Promise<Result<Inputs & { package: WidgetPackage; libraries?: readonly WidgetPackage[] }>> {
  const { verified, ...rest } = inputs;
  return (await loadPlacements(store, [{ id, options, ...rest }], verified))[0] as Result<Loaded>;
}

/** Every check of one placement's records, in the order that decides which error wins. */
async function check(
  records: Records,
  request: LoadRequest,
  readState: (placementId: string) => Promise<unknown>,
  overrides: Promise<unknown> | undefined,
  cache?: Verified,
): Promise<Result<Loaded>> {
  const { id, options } = request;
  const stored = records.placement;
  if (stored === undefined)
    return { ok: false, errors: [{ kind: "not-found", pointer: "", message: `Placement ${id} not found` }] };
  const checked = validatePlacement(stored);
  if (!checked.ok) return checked;
  if (checked.value.id !== id)
    return {
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/id", message: "Stored placement id does not match its key" }],
    };
  // Never a fall back to the base: a merge that fails is the load's error.
  const resolved = overrides ? resolvePlacement(checked.value, await overrides, request.chain) : checked;
  if (!resolved.ok) return resolved;
  const placement = resolved.value;
  const reads = records.rest(placement.widget);
  // Bound sources are always separate state reads, started with the package read (spec §7.4). A placement without
  // `bind` starts none and awaits nothing more.
  const bound = placement.bind ? startBound(placement.bind, readState) : undefined;
  const doc = await reads.package;
  if (doc === undefined)
    return {
      ok: false,
      errors: [
        {
          kind: "not-found",
          pointer: "/widget",
          message: `Package ${placement.widget.id}@${placement.widget.version} not found`,
        },
      ],
    };
  // A pin is checked before verification and the cache, so a swapped package with a recomputed hash never loads.
  const pin = placement.widget.hash;
  if (pin !== undefined && (doc as { readonly hash?: unknown } | null)?.hash !== pin)
    return {
      ok: false,
      errors: [
        {
          kind: "hash-mismatch",
          pointer: "/widget/hash",
          message: "Package hash does not match the placement's pin",
        },
      ],
    };
  const verified = verifyStoredPackage(doc, options, cache);
  if (!verified.ok) return verified;
  const pkg = verified.value;
  const manifest = pkg.manifest;
  if (manifest.id !== placement.widget.id || manifest.version !== placement.widget.version)
    return {
      ok: false,
      errors: [
        {
          kind: "invalid-document",
          pointer: "/widget",
          message: "Package identity does not match the placement's widget",
        },
      ],
    };
  const libraries = pkg.manifest.dependencies?.length
    ? await loadLibraries(reads.library, pkg, options, cache)
    : undefined;
  if (libraries && !libraries.ok) return libraries;
  const state = Object.hasOwn(request, "state") ? request.state : await reads.state;
  const params = bound ? await resolveBound(placement, bound) : placement.params;
  const loaded = verifyPlacementInputs(pkg, { params, state });
  return loaded.ok
    ? { ok: true, value: { package: pkg, ...loaded.value, ...(libraries ? { libraries: libraries.value } : {}) } }
    : loaded;
}

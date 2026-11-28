import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import type { WidgetPackage } from "../formats/package.ts";
import { type Placement, validatePlacement, validateState } from "../formats/records.ts";
import type { Json } from "../formats/tree.ts";
import { libraryKey, MAX_GRAPH_DEPTH, MAX_GRAPH_PACKAGES } from "../pack/libraries.ts";
import type { verifyPackage } from "../pack/verify.ts";
import { absent, evaluate } from "../template/expr.ts";
import { compileSchema } from "../validate/schema.ts";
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
  /** Starts the package and state reads together; each is awaited only when its check is reached. */
  rest(widget: Placement["widget"]): { readonly package: Promise<unknown>; readonly state: Promise<unknown> };
  library(id: string, version: string): Promise<unknown>;
};

/**
 * The one place records are read. With `Store.load`, one round trip for everything; otherwise the placement first
 * (a missing one costs one read), then its package and state together, then each dependency level together.
 * `state: false` when the caller passed its own: then nothing reads state, `load` included.
 */
async function read(store: Store, id: string, scope: string, state: boolean): Promise<Result<Records>> {
  // An explicit state is never read, so that call reads separately.
  if (!store.load || !state)
    return {
      ok: true,
      value: {
        placement: await store.getPlacement(id),
        rest: (widget) => ({
          package: started(store.getPackage(widget.id, widget.version)),
          state: state ? started(store.getState(id, scope)) : Promise.resolve(undefined),
        }),
        library: (libId, version) => store.getPackage(libId, version),
      },
    };
  const answers: unknown = await store.load([{ placementId: id, scope }]);
  if (!Array.isArray(answers) || answers.length !== 1)
    return problem("invalid-document", "/load", "Expected one answer per request");
  // A missing placement answers `undefined`; read it as an answer with nothing in it.
  const answer: unknown = answers[0] === undefined ? { libraries: [] } : answers[0];
  type Answer = { placement?: unknown; package?: unknown; libraries?: unknown; state?: unknown };
  const { placement, package: doc, libraries, state: stored } = (answer ?? {}) as Answer;
  if (typeof answer !== "object" || answer === null || !Array.isArray(libraries))
    return problem("invalid-document", "/load/0", "Expected a placement's records");
  type Named = { manifest?: { id?: unknown; version?: unknown } } | null | undefined;
  const named = (libId: string, version: string) =>
    (libraries as Named[]).find((lib) => lib?.manifest?.id === libId && lib?.manifest?.version === version);
  return {
    ok: true,
    value: {
      placement,
      rest: () => ({ package: Promise.resolve(doc), state: Promise.resolve(stored) }),
      library: async (libId, version) => named(libId, version),
    },
  };
}

/**
 * The library packages `pkg` pins, dependencies first and each once (spec §7.4): read by `(id, version)`,
 * verified like any stored package (through the host's cache when given), and required to have the
 * pinned hash. A pin whose package is missing is `not-found`; one whose content differs is
 * `hash-mismatch`. Nothing is returned for a package without dependencies. The pins of one package are read
 * together and checked in order, so the first bad pin wins as if they were read in turn.
 */
async function loadLibraries(
  library: Records["library"],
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

/** Verify stored data without executing code or writing a reset back to the host's store. */
export async function loadPlacement(
  store: Store,
  id: string,
  options: Install,
  inputs: { scope?: string; state?: unknown; verified?: ReturnType<typeof verifiedPackages> } = {},
): Promise<Result<Inputs & { package: WidgetPackage; libraries?: readonly WidgetPackage[] }>> {
  try {
    const scope = inputs.scope === undefined ? "" : inputs.scope;
    assertScope(scope);
    const records = await read(store, id, scope, !Object.hasOwn(inputs, "state"));
    if (!records.ok) return records;
    const stored = records.value.placement;
    if (stored === undefined)
      return { ok: false, errors: [{ kind: "not-found", pointer: "", message: `Placement ${id} not found` }] };
    const checked = validatePlacement(stored);
    if (!checked.ok) return checked;
    const placement = checked.value;
    if (placement.id !== id)
      return {
        ok: false,
        errors: [{ kind: "invalid-document", pointer: "/id", message: "Stored placement id does not match its key" }],
      };
    const reads = records.value.rest(placement.widget);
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
    const verified = verifyStoredPackage(doc, options, inputs.verified);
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
      ? await loadLibraries(records.value.library, pkg, options, inputs.verified)
      : undefined;
    if (libraries && !libraries.ok) return libraries;
    const state = Object.hasOwn(inputs, "state") ? inputs.state : await reads.state;
    const loaded = verifyPlacementInputs(pkg, { params: placement.params, state });
    return loaded.ok
      ? { ok: true, value: { package: pkg, ...loaded.value, ...(libraries ? { libraries: libraries.value } : {}) } }
      : loaded;
  } catch (error) {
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
}

import { DEFAULT_MAX_ERRORS, type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import { validateJson } from "../formats/json.ts";
import { bindSources } from "../formats/manifest.ts";
import type { Scenario, WidgetPackage } from "../formats/package.ts";
import type { ActionStatus, Intent, IntentOrigin, Json, UiTree } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { canonicalJson, isLoneSurrogateError } from "../pack/hash.ts";
import { indexLibraries } from "../pack/libraries.ts";
import { pack } from "../pack/pack.ts";
import { verifyPackage } from "../pack/verify.ts";
import { checkValue } from "../schema.ts";
import { type CompiledValidator, checkUrlHosts, compileValidator } from "../validate/compile.ts";
import { checkOffered } from "../validate/offered.ts";
import { compileSchema } from "../validate/schema.ts";
import type { AuthoringHooks, PackageRef, PreviewSession } from "./authoring.ts";
import type { Runner, RunnerOptions } from "./runner.ts";

let nextSession = 0;

/**
 * Backend-only draft iteration through the same packer and runner as production. `libraries` are the
 * packages the host supplies to drafts that import `liveframe:lib/<id>@<version>`: the host chooses
 * them, the draft only names them, exactly as `renderPlacement` resolves a placement's pins.
 */
export function createPreview(
  options: Pick<RunnerOptions, "catalog" | "capabilities" | "urlHosts" | "limits"> & {
    runner: Runner;
    readonly libraries?: readonly WidgetPackage[];
  } & Pick<AuthoringHooks, "resolvePreviewSource">,
): PreviewSession {
  return createDraftSession(options);
}

export function livePreviewError(
  live: unknown,
  resolve: AuthoringHooks["resolvePreviewSource"],
): LiveframeError | undefined {
  if (live !== undefined && typeof live !== "boolean")
    return { kind: "invalid-document", pointer: "/live", message: "Expected a boolean" };
  if (live && !resolve)
    return { kind: "not-offered", pointer: "/live", message: "This host does not offer resolvePreviewSource" };
}

/** Verifies a package document and optional `(id, version, hash)` pin without mutating any session. */
export function verifyPinned(
  doc: unknown,
  ref: PackageRef | undefined,
  options: Parameters<typeof verifyPackage>[1],
): Result<WidgetPackage> {
  const result = verifyPackage(doc, options);
  if (!result.ok) return result;
  if (ref) {
    const { manifest, hash } = result.value;
    if (manifest.id !== ref.id)
      return {
        ok: false,
        errors: [
          { kind: "invalid-document", pointer: "/id", message: "Package id does not match the requested reference" },
        ],
      };
    if (manifest.version !== ref.version)
      return {
        ok: false,
        errors: [
          {
            kind: "invalid-document",
            pointer: "/version",
            message: "Package version does not match the requested reference",
          },
        ],
      };
    if (hash !== ref.hash)
      return {
        ok: false,
        errors: [
          { kind: "hash-mismatch", pointer: "/hash", message: "Package hash does not match the requested reference" },
        ],
      };
  }
  return result;
}

// Authoring checks the requested pin in the same verification pass as direct adoption.
export function createDraftSession({
  catalog,
  capabilities,
  urlHosts,
  runner,
  limits,
  libraries,
  resolvePreviewSource,
}: Parameters<typeof createPreview>[0]): PreviewSession & {
  adopt(doc: unknown, ref: PackageRef): Result<WidgetPackage>;
} {
  // Checked here so a malformed list fails at creation, not at the first draft.
  const checkedHosts = checkUrlHosts(urlHosts);
  const deployment = checkedHosts ? { urlHosts: checkedHosts } : {};
  if (libraries !== undefined) {
    const indexed = indexLibraries(libraries);
    if (!indexed.ok) throw new LiveframeFailure(indexed.errors);
    libraries = Object.freeze([...libraries]);
  }
  if (limits !== undefined) {
    if (
      !isRecord(limits) ||
      Object.entries(limits).some(
        ([key, value]) =>
          !["nodes", "depth", "bytes"].includes(key) ||
          typeof value !== "number" ||
          !Number.isSafeInteger(value) ||
          value < 1,
      )
    )
      throw new LiveframeFailure([
        {
          kind: "invalid-document",
          pointer: "/limits",
          message: "Expected limits to contain only nodes, depth and bytes as positive safe integers",
        },
      ]);
    limits = Object.freeze({ ...limits });
  }
  const surfaceId = `preview-${++nextSession}`;
  let revision = 0;
  let pkg: WidgetPackage | undefined;
  let validator: CompiledValidator | undefined;
  type Selection = {
    scenario: Scenario;
    state: Json;
    context: Json;
    actions: Readonly<Record<string, ActionStatus>>;
    live: boolean;
    result?: Result<UiTree>;
  };
  let current: Selection | undefined;
  let log: readonly Intent[] = [];

  function failure(kind: LiveframeError["kind"], pointer: string, message: string): Result<never> {
    return { ok: false, errors: [{ kind, pointer, message }] };
  }

  function selection(
    pkg: WidgetPackage,
    scenario: Scenario,
    live: boolean,
    state?: Json,
    context?: Json,
    actions?: Readonly<Record<string, ActionStatus>>,
  ): Selection {
    return {
      scenario,
      live,
      state: state === undefined ? (scenario.state ?? pkg.manifest.initialState) : state,
      context: context === undefined ? scenario.context : context,
      actions: actions === undefined ? (scenario.actions ?? {}) : actions,
    };
  }

  async function liveData(
    active: WidgetPackage,
    inputs: { params: Json; state: Json; context: Json },
    resolve: NonNullable<AuthoringHooks["resolvePreviewSource"]>,
  ): Promise<Result<Readonly<Record<string, Json>>>> {
    const bound = bindSources(active.manifest, capabilities, inputs);
    if (!bound.ok) return bound;
    const data: Record<string, Json> = {};
    for (const [alias, call] of Object.entries(bound.value)) {
      const pointer = at("/data", alias);
      const schema = capabilities.sources[call.source]?.result;
      if (!schema) return failure("unknown-name", pointer, "Undeclared source");
      let resolved: unknown;
      try {
        resolved = await resolve(call);
      } catch {
        return failure("render-failed", pointer, "Preview source failed");
      }
      let value: Json;
      try {
        const json = validateJson(resolved);
        if (!json.ok)
          return { ok: false, errors: json.errors.map((error) => ({ ...error, pointer: pointer + error.pointer })) };
        // Snapshot each answer before another source can mutate a previously validated object.
        value = JSON.parse(canonicalJson(json.value)) as Json;
      } catch (error) {
        return failure(
          "render-failed",
          pointer,
          isLoneSurrogateError(error) ? "Input contains a lone surrogate" : "Preview source failed",
        );
      }
      const errors: LiveframeError[] = [];
      if (!compileSchema(schema)(value, pointer, { errors, maxErrors: DEFAULT_MAX_ERRORS }))
        return { ok: false, errors };
      data[alias] = value;
    }
    return { ok: true, value: data };
  }

  async function run(active: WidgetPackage, selected: Selection): Promise<Result<UiTree>> {
    const inputs = {
      params: selected.scenario.params,
      state: selected.state,
      context: selected.context,
      actions: selected.actions,
    };
    // A custom runner is host code the session does not trust: its tree is validated before anyone sees it.
    const checker = validator ?? compileValidator({ catalog, capabilities, manifest: active.manifest, ...deployment });
    const frameRevision = ++revision;
    const data =
      selected.live && resolvePreviewSource
        ? await liveData(active, inputs, resolvePreviewSource)
        : { ok: true as const, value: selected.scenario.data };
    const rendered = data.ok
      ? await runner.render(
          active,
          { ...inputs, data: data.value },
          {
            catalog,
            capabilities,
            ...deployment,
            surfaceId,
            revision: frameRevision,
            debug: true,
            ...(limits ? { limits } : {}),
            ...(libraries ? { libraries } : {}),
          },
        )
      : data;
    const result = rendered.ok ? checker.validateTree(rendered.value, limits ? { limits } : undefined) : rendered;
    if (pkg === active && current === selected) selected.result = result;
    return result;
  }

  /** Applies one `setState` intent to the current selection and renders it. */
  async function setState(active: WidgetPackage, intent: Record<string, unknown>): Promise<Result<UiTree>> {
    const { key } = intent;
    if (typeof key !== "string" || !Object.hasOwn(active.manifest.state.properties, key))
      return failure("invalid-prop", "/key", "Undeclared state key");
    if (Object.keys(intent).some((field) => !["type", "key", "value"].includes(field)))
      return failure("invalid-prop", "", "Unexpected intent field");
    const schema = active.manifest.state.properties[key];
    if (!schema) return failure("invalid-prop", "/key", "Undeclared state key");
    const checked = checkValue(schema, intent.value);
    if (!checked.ok)
      return {
        ok: false,
        errors: checked.errors.map((error) => ({ ...error, kind: "invalid-prop", pointer: `/value${error.pointer}` })),
      };
    if (!current || !isRecord(current.state)) return failure("invalid-prop", "/state", "Expected object state");
    current = {
      ...current,
      state: { ...current.state, [key]: JSON.parse(JSON.stringify(intent.value)) },
    };
    return run(active, current);
  }

  /** Applies one completed `action` intent: validate its arguments, log it, re-render nothing. */
  async function action(intent: Record<string, unknown>): Promise<Result<UiTree>> {
    const { name, args } = intent;
    if (typeof name !== "string" || !pkg?.manifest.actions.includes(name) || !Object.hasOwn(capabilities.actions, name))
      return failure("undeclared-action", "/name", "Undeclared action");
    if (
      Object.keys(intent).some((field) => !["type", "name", "args", "bind"].includes(field)) ||
      intent.bind !== undefined
    )
      return failure("invalid-prop", "", "Expected a completed action");
    const capability = capabilities.actions[name];
    if (!capability) return failure("undeclared-action", "/name", "Undeclared action");
    const checked = checkValue(capability.args, args);
    if (!checked.ok)
      return {
        ok: false,
        errors: checked.errors.map((error) => ({ ...error, kind: "invalid-prop", pointer: `/args${error.pointer}` })),
      };
    log = [...log, JSON.parse(JSON.stringify(intent)) as Intent];
    return current?.result ?? failure("not-found", "", "No current render");
  }

  function activate(result: Result<WidgetPackage>): Result<WidgetPackage> {
    if (result.ok) {
      pkg = result.value;
      validator = compileValidator({ catalog, capabilities, manifest: pkg.manifest, ...deployment });
      current = undefined;
      log = [];
    }
    return result;
  }

  return {
    adopt(doc: unknown, ref?: PackageRef) {
      return activate(verifyPinned(doc, ref, { catalog, capabilities, limits, ...(libraries ? { libraries } : {}) }));
    },
    update(draft: Parameters<typeof pack>[0]): Result<WidgetPackage> {
      const packed = pack(draft, { catalog, capabilities, limits, ...(libraries ? { libraries } : {}) });
      // `pack()` reports a missing library as not supplied; in a session the host is the supplier, not the agent.
      const result: Result<WidgetPackage> = packed.ok
        ? packed
        : {
            ok: false,
            errors: packed.errors.map((error) =>
              error.kind === "not-found"
                ? { ...error, message: `${error.message}: the host did not supply this library to this session` }
                : error,
            ),
          };
      return activate(result);
    },
    async render({
      scenario,
      state,
      context,
      actions,
      preserveState = false,
      live = false,
    }: Parameters<PreviewSession["render"]>[0]): Promise<Result<UiTree>> {
      const problem = livePreviewError(live, resolvePreviewSource);
      if (problem) return { ok: false, errors: [problem] };
      if (!pkg) return failure("not-found", "", "No draft has been packed");
      const found = pkg.scenarios.find((entry) => entry.name === scenario);
      if (!found) return failure("not-found", "/scenario", "Unknown scenario");
      const previous = preserveState && current?.scenario === found ? current : undefined;
      current = selection(
        pkg,
        found,
        live,
        state === undefined ? previous?.state : state,
        context === undefined ? previous?.context : context,
        actions === undefined ? previous?.actions : actions,
      );
      return run(pkg, current);
    },
    async intent(intent: Intent, origin?: IntentOrigin): Promise<Result<UiTree>> {
      if (!pkg || !current?.result) return failure("not-found", "", "No current render");
      if (origin !== undefined) {
        if (!current.result.ok || !validator) return failure("not-found", "", "No current valid render");
        const offered = checkOffered(current.result.value, origin, intent, validator);
        if (!offered.ok) return offered;
      }
      if (!isRecord(intent)) return failure("invalid-prop", "", "Expected an intent");
      if (intent.type === "setState") return setState(pkg, intent);
      if (intent.type !== "action") return failure("invalid-prop", "/type", "Unknown intent type");
      return action(intent);
    },
    intents(): readonly Intent[] {
      return log;
    },
    async check({ live = false } = {}): ReturnType<PreviewSession["check"]> {
      const problem = livePreviewError(live, resolvePreviewSource);
      if (problem) return { ok: false, errors: [problem] };
      if (!pkg) return failure("not-found", "", "No draft has been packed");
      const active = pkg;
      const results: { scenario: string; result: Result<UiTree> }[] = [];
      for (const scenario of active.scenarios)
        results.push({ scenario: scenario.name, result: await run(active, selection(active, scenario, live)) });
      return { ok: true, value: results };
    },
  };
}

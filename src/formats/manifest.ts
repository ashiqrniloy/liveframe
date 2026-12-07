import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import {
  arr,
  bool,
  checkValue,
  handleForms,
  type Infer,
  isScalarSchema,
  type LanguageSchema,
  obj,
  str,
} from "../schema.ts";
import { checkExpression } from "../template/expr.ts";
import { rootScope } from "../template/scope.ts";
import { compileSchema } from "../validate/schema.ts";
import {
  at,
  type Capabilities,
  capabilityName,
  checkMeta,
  documentChecks,
  isRecord,
  namedMap,
  type ObjectSchema,
  validateCapabilities,
} from "./capabilities.ts";
import type { Catalog } from "./catalog.ts";
import { checkFormat } from "./check.ts";
import { validateJson } from "./json.ts";
import { jsonSchema, languageForms, objectSchema } from "./language.ts";
import { checkScalarForm, LOCAL_FORM } from "./local.ts";

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
const binding = obj({
  from: str({ maxLength: 7, enum: ["params", "state", "context"] }),
  path: str({ maxLength: 512, pattern: "^[a-zA-Z_$][a-zA-Z0-9_$]*(\\.[a-zA-Z_$][a-zA-Z0-9_$]*){0,7}$" }),
});
/** A pinned library package (spec §7.3): the exact `(id, version)` and the hash `pack()` recorded. */
const dependency = obj({
  id: str({ maxLength: 128, pattern: "^[a-z][a-zA-Z0-9.-]*$" }),
  version: str({ maxLength: 128, pattern: "^[A-Za-z0-9._+-]+$" }),
  hash: str({ maxLength: 71, pattern: "^sha256-[0-9a-f]{64}$" }),
});
export const MAX_DIRECT_DEPENDENCIES = 16;
/** At most this many state keys may be bound to the URL (spec §7.1). */
const MAX_URL_STATE_KEYS = 32;
const fields = obj(
  {
    format: str({ maxLength: 32, enum: ["liveframe-manifest/1"] }),
    id: str({ maxLength: 128, pattern: "^[a-z][a-zA-Z0-9.-]*$" }),
    version: str({ maxLength: 128, pattern: "^.+$" }),
    catalogId: str({ maxLength: 128, pattern: "^[a-z][a-z0-9.-]*@[1-9][0-9]*$" }),
    params: bool(),
    state: bool(),
    context: bool(),
    initialState: bool(),
    sources: bool(),
    actions: arr(capabilityName, { maxItems: 512 }),
  },
  {
    description: str({ maxLength: 500 }),
    meta: bool(),
    local: bool(),
    initialLocal: bool(),
    migrateState: bool(),
    exports: arr(str({ maxLength: 64, pattern: "^[A-Za-z_$][A-Za-z0-9_$]*$" }), { maxItems: 64 }),
    dependencies: arr(dependency, { maxItems: MAX_DIRECT_DEPENDENCIES }),
    navigate: bool(),
    urlState: arr(str({ maxLength: 128 }), { maxItems: MAX_URL_STATE_KEYS }),
  },
);
const sourceFields = obj({ source: capabilityName, params: bool() });
export type Manifest = Omit<
  Infer<typeof fields>,
  | "params"
  | "state"
  | "context"
  | "initialState"
  | "sources"
  | "meta"
  | "local"
  | "initialLocal"
  | "migrateState"
  | "navigate"
> & {
  /** The widget may navigate (spec §8): its tree may hold `navigate` intents, checked against `capabilities.navigation`. */
  readonly navigate?: true;
  readonly meta?: Json;
  /** Scalar state the renderer keeps per mounted surface and `setLocal` writes (spec §8); absent means none. */
  readonly local?: ObjectSchema;
  readonly initialLocal?: Json;
  /**
   * Declarative state migration (spec §7.4): per state key, a template expression over one root,
   * `previous` (the stored state). Run only when the stored state no longer fits `state`.
   */
  readonly migrateState?: Readonly<Record<string, Json>>;
  readonly params: ObjectSchema;
  readonly state: ObjectSchema;
  readonly context: ObjectSchema;
  readonly initialState: Json;
  readonly sources: Readonly<
    Record<string, { readonly source: string; readonly params: Readonly<Record<string, Json | Infer<typeof binding>>> }>
  >;
};
const json = { $ref: "#/$defs/json" };
const MAX_MIGRATED_KEYS = 64;
export const manifestSchema = {
  ...fields,
  properties: {
    ...fields.properties,
    params: { $ref: "#/$defs/objectSchema" },
    state: { $ref: "#/$defs/objectSchema" },
    context: { $ref: "#/$defs/objectSchema" },
    local: { $ref: "#/$defs/objectSchema" },
    migrateState: { type: "object", additionalProperties: json, maxProperties: MAX_MIGRATED_KEYS },
    initialState: json,
    initialLocal: json,
    meta: json,
    actions: { ...fields.properties.actions, uniqueItems: true },
    exports: { ...fields.properties.exports, uniqueItems: true },
    navigate: { const: true },
    urlState: { ...fields.properties.urlState, minItems: 1, uniqueItems: true },
    sources: namedMap({
      ...sourceFields,
      properties: {
        ...sourceFields.properties,
        params: {
          type: "object",
          additionalProperties: {
            if: { type: "object", properties: { from: {} }, required: ["from"] },
            // biome-ignore lint/suspicious/noThenProperty: JSON Schema conditional keyword, not a promise.
            then: binding,
            else: json,
          },
        },
      },
    }),
  },
  $defs: {
    // The handle form parses so that `noManifestHandles` can refuse it with one error at the form (spec §5).
    ...languageForms(false, false, true),
    objectSchema,
    json: jsonSchema,
  },
};

const noPattern = "no pattern in widget schemas; use enum or a capability";

type Checks = ReturnType<typeof documentChecks>;
type Source = Capabilities["sources"][string];

/** The schema `local` takes when a manifest declares none: a closed object with no properties. */
export const NO_LOCAL: ObjectSchema = { type: "object", properties: {}, required: [], additionalProperties: false };

/** The `local` schema is a language schema first, then the narrower scalar form. */
function checkLocalSchema(manifest: Manifest, c: Checks): void {
  if (!manifest.local) return;
  c.schemaRelationships(manifest.local, "/local");
  if (!c.errors.length) checkScalarForm(manifest.local, c, LOCAL_FORM);
}

/** `initialLocal` defaults to `{}`; with every property required, a manifest that declares `local` must give one. */
function checkInitialLocal(manifest: Manifest, c: Checks): void {
  if (c.errors.length) return;
  const errors: LiveframeError[] = [];
  compileSchema(manifest.local ?? NO_LOCAL)(manifest.initialLocal ?? {}, "/initialLocal", { errors, maxErrors: 20 });
  for (const error of errors) c.reject(error.pointer, error.message, "invalid-document", error.expected);
}

/** Each migrated key names a state property; each expression sees `previous` only, so it cannot reach data or the host. */
function checkMigrateState(manifest: Manifest, c: Checks): void {
  if (!manifest.migrateState) return;
  for (const [key, expr] of Object.entries(manifest.migrateState)) {
    if (c.errors.length >= 20) break;
    const pointer = at("/migrateState", key);
    if (!Object.hasOwn(manifest.state.properties, key)) {
      c.reject(pointer, "Expected a key of the state schema", "unknown-name");
      continue;
    }
    c.collect(checkExpression(expr, rootScope({ previous: "dynamic" })), pointer);
  }
}

/**
 * Library fields (spec §7.3). An export name may not be `default` (the gallery) or start with the
 * linker's `__lf_` prefix; dependencies are strictly ascending by id, which is also unique by id and
 * the order of the linker header lines, so one set of pins has one canonical manifest.
 */
function checkLibraryFields(manifest: Manifest, c: Checks): void {
  for (const [i, name] of (manifest.exports ?? []).entries()) {
    if (c.errors.length >= 20) break;
    if (name === "default" || name.startsWith("__lf_"))
      c.reject(`/exports/${i}`, "Expected an export name other than default and __lf_*", "invalid-document");
  }
  const dependencies = manifest.dependencies ?? [];
  for (let i = 1; i < dependencies.length && c.errors.length < 20; i++)
    if ((dependencies[i - 1] as { id: string }).id >= (dependencies[i] as { id: string }).id)
      c.reject(`/dependencies/${i}/id`, "Expected dependencies in ascending id order, one per id", "invalid-document");
}

/** Whether a string form admits the empty text, which the URL codec reserves for `null` and `[]`. */
function admitsEmpty(schema: LanguageSchema): boolean {
  return schema.type === "string" && checkValue({ ...schema, nullable: false }, "").ok;
}

/**
 * `urlState` names top-level state properties whose value has a flat text form (spec §7.1): a scalar, optionally
 * nullable, or a non-nullable array of non-nullable scalars. The empty text means `null` or `[]`, so a form that
 * could also mean `""` there is refused.
 */
function checkUrlState(manifest: Manifest, c: Checks): void {
  for (const [i, key] of (manifest.urlState ?? []).entries()) {
    if (c.errors.length >= 20) break;
    const pointer = `/urlState/${i}`;
    if (!Object.hasOwn(manifest.state.properties, key)) {
      c.reject(pointer, "Expected a state property", "unknown-name");
      continue;
    }
    const schema = manifest.state.properties[key] as LanguageSchema;
    const array = schema.type === "array";
    const scalar = array ? schema.items : schema;
    if (!isScalarSchema(scalar) || (array && (schema.nullable === true || scalar.nullable === true)))
      c.reject(pointer, "Expected a scalar or an array of non-nullable scalars", "invalid-document");
    else if ((array || scalar.nullable === true) && admitsEmpty(scalar))
      c.reject(pointer, "Expected a string form that refuses the empty text (minLength: 1)", "invalid-document");
  }
}

/** What the manifest asks of the capabilities: its actions, and the navigation rule when it navigates (spec §8). */
function checkCapabilityUse(manifest: Manifest, capabilities: Capabilities, c: Checks): void {
  for (const [i, name] of manifest.actions.entries()) {
    if (c.errors.length >= 20) break;
    if (!Object.hasOwn(capabilities.actions, name)) c.reject(`/actions/${i}`, "Undeclared action", "unknown-name");
  }
  // Installing a widget that navigates shows it: the opt-in needs the app's rule.
  if (manifest.navigate === true && !capabilities.navigation)
    c.reject("/navigate", "Undeclared navigation rule", "unknown-name");
}

/** Walks a dotted binding path from a top-level manifest schema to the bound schema. */
function resolveBindingPath(from: string, path: string, manifest: Manifest): LanguageSchema | undefined {
  let resolved: LanguageSchema | undefined = manifest[from as "params" | "state" | "context"];
  for (const segment of path.split("."))
    resolved =
      resolved?.type === "object" && Object.hasOwn(resolved.properties, segment)
        ? resolved.properties[segment]
        : undefined;
  return resolved;
}

function checkSourceParam(
  key: string,
  input: unknown,
  pointer: string,
  source: Source,
  manifest: Manifest,
  c: Checks,
): void {
  const target = Object.hasOwn(source.params.properties, key) ? source.params.properties[key] : undefined;
  if (!target) {
    c.reject(pointer, "Undeclared source parameter", "unknown-name");
    return;
  }
  if (!isRecord(input) || !Object.hasOwn(input, "from")) {
    c.collect(checkValue(target, input), pointer);
    return;
  }
  const value = input as Infer<typeof binding>;
  const resolved = resolveBindingPath(value.from, value.path, manifest);
  if (!resolved) c.reject(`${pointer}/path`, "Binding path does not resolve");
  else if ((resolved.type ?? "object") !== (target.type ?? "object"))
    c.reject(pointer, "Binding type does not match source parameter");
}

function checkSource(
  entry: Manifest["sources"][string],
  pointer: string,
  manifest: Manifest,
  capabilities: Capabilities,
  c: Checks,
): void {
  const source = Object.hasOwn(capabilities.sources, entry.source) ? capabilities.sources[entry.source] : undefined;
  if (!source) {
    c.reject(`${pointer}/source`, "Undeclared source", "unknown-name");
    return;
  }
  for (const key of source.params.required)
    if (!Object.hasOwn(entry.params, key))
      c.reject(at(`${pointer}/params`, key), "Required source parameter is unbound");
  for (const [key, input] of Object.entries(entry.params)) {
    if (c.errors.length >= 20) break;
    checkSourceParam(key, input, at(`${pointer}/params`, key), source, manifest, c);
  }
}

/** Preserve the widget-pattern diagnostic while structure comes from the transport definition. */
function checkManifestStructure(doc: unknown, c: Checks): void {
  const result = checkFormat(manifestSchema, doc);
  if (!result.ok)
    c.collect(
      {
        ok: false,
        errors: result.errors.map((error) => {
          const key = error.pointer.split("/")[1] ?? "";
          const schema = isRecord(doc) ? doc[key] : undefined;
          if (["params", "state", "context", "local"].includes(key) && (!isRecord(schema) || schema.type !== "object"))
            return { ...error, pointer: `/${key}` };
          return error.expected === "no value" && error.pointer.endsWith("/pattern")
            ? { ...error, expected: noPattern, message: "Expected no pattern in widget schemas" }
            : error;
        }),
      },
      "",
    );
}

/**
 * No handle in `params`, `state`, `context` or `local` (spec §5): the app's placement code and the viewer's
 * browser write those, so a handle there would reach the widget without a resolver.
 */
function noManifestHandles(value: Manifest, c: Checks): void {
  for (const key of ["params", "state", "context", "local"] as const) {
    const schema = value[key];
    if (schema)
      for (const { pointer } of handleForms(schema, `/${key}`))
        c.reject(pointer, `Expected no handle form in a manifest's ${key}`);
  }
}

/** Context must contain an installed, validated catalog and capabilities. */
export function validateManifest(
  doc: unknown,
  { catalog, capabilities }: { catalog: Catalog; capabilities: Capabilities },
): Result<Manifest> {
  const json = validateJson(doc, true);
  if (!json.ok) return json;
  const c = documentChecks();
  if (!isRecord(doc)) c.reject("", "Expected a manifest object");
  else {
    if (Object.hasOwn(doc, "meta")) checkMeta(doc.meta, "/meta", c);
    if (c.errors.length) return { ok: false, errors: c.errors };
    checkManifestStructure(doc, c);
    if (c.errors.length) return { ok: false, errors: c.errors };
    for (const key of ["params", "state", "context"] as const) {
      c.schemaRelationships((doc as Manifest)[key], `/${key}`);
    }
    noManifestHandles(doc as Manifest, c);
    if (c.errors.length) return { ok: false, errors: c.errors };
    // Schema checks must pass before traversing author-supplied schemas.
    checkLocalSchema(doc as Manifest, c);
    if (c.errors.length) return { ok: false, errors: c.errors };
    const value = doc as Manifest;
    checkUrlState(value, c);
    if (value.catalogId !== catalog.catalogId) c.reject("/catalogId", "Catalog does not match", "catalog-mismatch");
    const stateErrors: LiveframeError[] = [];
    compileSchema(value.state)(value.initialState, "/initialState", { errors: stateErrors, maxErrors: 20 });
    for (const error of stateErrors) c.reject(error.pointer, error.message, "invalid-document", error.expected);
    checkInitialLocal(value, c);
    checkMigrateState(value, c);
    checkLibraryFields(value, c);
    checkCapabilityUse(value, capabilities, c);
    for (const [name, entry] of Object.entries(value.sources)) {
      if (c.errors.length >= 20) break;
      checkSource(entry, at("/sources", name), value, capabilities, c);
    }
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: doc as Manifest };
}

/** Package transport checks only; installation still requires validateManifest with host documents. */
export function validateManifestShape(doc: unknown): Result<Manifest> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  const c = documentChecks();
  if (isRecord(doc) && Object.hasOwn(doc, "meta")) checkMeta(doc.meta, "/meta", c);
  if (c.errors.length) return { ok: false, errors: c.errors };
  checkManifestStructure(doc, c);
  if (c.errors.length) return { ok: false, errors: c.errors };
  const value = doc as Manifest;
  for (const key of ["params", "state", "context"] as const) {
    c.schemaRelationships(value[key], `/${key}`);
  }
  noManifestHandles(value, c);
  if (c.errors.length) return { ok: false, errors: c.errors };
  checkLocalSchema(value, c);
  if (!c.errors.length) checkUrlState(value, c);
  checkLibraryFields(value, c);
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

/** Walks a dotted binding path through one input; anything absent answers undefined. */
function boundValue(input: unknown, path: string): unknown {
  let value = input;
  for (const segment of path.split(".")) {
    if (!isRecord(value) || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
}

/** One source entry's resolved parameters, or undefined when a required binding is absent. */
function bindSourceParams(
  entry: Manifest["sources"][string],
  source: Source,
  present: Record<string, unknown>,
  pointer: string,
  c: Checks,
): Readonly<Record<string, Json>> | undefined {
  const params: Record<string, unknown> = {};
  let unbound = false;
  for (const [name, input] of Object.entries(entry.params)) {
    if (c.errors.length >= 20) break;
    if (!isRecord(input) || typeof input.from !== "string" || typeof input.path !== "string") {
      params[name] = input;
      continue;
    }
    const value = boundValue(present[input.from], input.path);
    if (value !== undefined) params[name] = value;
    else if (source.params.required.includes(name)) {
      // One clear error per required binding beats the schema's own "required" complaint too.
      unbound = true;
      c.reject(at(at(pointer, "params"), name), "Expected a bound source parameter", "invalid-prop");
    }
  }
  if (unbound) return undefined;
  c.collect(checkValue(source.params, params), at(pointer, "params"));
  return params as Readonly<Record<string, Json>>;
}

/**
 * A manifest's source bindings evaluated for one render's inputs (spec §7.1). Pure: it reads the
 * inputs and never resolves a source or runs an action, so the host still authorises each read as
 * the viewer. A binding to an absent value is omitted when its parameter is optional and
 * `invalid-prop` when it is required; the resolved parameters then face the source's schema.
 */
export function bindSources(
  manifest: unknown,
  capabilities: unknown,
  // One render's inputs, the values a binding path walks; an absent input leaves its bindings unbound.
  inputs: { readonly params?: unknown; readonly state?: unknown; readonly context?: unknown },
): Result<Readonly<Record<string, { readonly source: string; readonly params: Json }>>> {
  const install = validateCapabilities(capabilities);
  if (!install.ok) throw new LiveframeFailure(install.errors);
  // No catalog here, so the manifest gets its shape check; installing it is what checks the
  // catalog. Both throw like compileValidator does, so a host fails at the same place either way.
  const shape = validateManifestShape(manifest);
  if (!shape.ok) throw new LiveframeFailure(shape.errors);
  const sources = install.value.sources;
  const present: Record<string, unknown> = {};
  for (const key of ["params", "state", "context"] as const) {
    if (inputs[key] !== undefined) present[key] = inputs[key];
  }
  const c = documentChecks();
  // Cycles, accessors, functions and non-finite numbers in any input are rejected here, at the
  // pointer of the offending member, so later reads only ever see JSON.
  c.collect(validateJson(present), "");
  if (c.errors.length) return { ok: false, errors: c.errors };
  const bound: Record<string, { source: string; params: Json }> = {};
  for (const [key, entry] of Object.entries(shape.value.sources)) {
    if (c.errors.length >= 20) break;
    const pointer = at("/sources", key);
    if (!Object.hasOwn(sources, entry.source)) {
      c.reject(at(pointer, "source"), "Undeclared source", "unknown-name", "a declared source");
      continue;
    }
    const params = bindSourceParams(entry, sources[entry.source] as Source, present, pointer, c);
    if (params) bound[key] = { source: entry.source, params };
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: bound };
}

/**
 * Internal: checks a `local` schema on its own, as a manifest's `local` is checked, for the tools that
 * take one beside a document (`liveframe gen --elements-schema --local`, MCP `generated_types`).
 */
export function validateLocal(local: unknown): Result<ObjectSchema> {
  const empty = NO_LOCAL;
  const checked = validateManifestShape({
    format: "liveframe-manifest/1",
    id: "local",
    version: "0",
    catalogId: "local@1",
    params: empty,
    state: empty,
    context: empty,
    initialState: {},
    sources: {},
    actions: [],
    local,
  });
  if (!checked.ok) return checked;
  return { ok: true, value: checked.value.local as ObjectSchema };
}

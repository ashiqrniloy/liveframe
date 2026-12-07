import type { LiveframeError, Result } from "../errors.ts";
import { at } from "../internal.ts";
import {
  bool,
  checkSchemaRelationships,
  handleForms,
  type Infer,
  isRecord,
  type LanguageSchema,
  obj,
  record,
  str,
} from "../schema.ts";
import type { UrlRule } from "../url.ts";
import { stringBytes } from "../validate/bytes.ts";
import { checkFormat } from "./check.ts";
import { validateJson } from "./json.ts";
import { CAPABILITY_NAME, jsonSchema, objectSchema, schemaLanguage, urlRule } from "./language.ts";
import type { Manifest } from "./manifest.ts";
import type { Json } from "./tree.ts";

export type ObjectSchema = Extract<LanguageSchema, { readonly type: "object" }>;
export const capabilityName = str({ maxLength: 128, pattern: CAPABILITY_NAME });
const description = str({ maxLength: 500 });
const actionFields = obj(
  { description, args: bool() },
  { confirm: bool(), irreversible: bool(), result: bool(), meta: bool() },
);
const sourceFields = obj({ description, params: bool(), result: bool() }, { meta: bool() });
const json = { $ref: "#/$defs/json" };
const fields = obj(
  {
    format: str({ maxLength: 32, enum: ["liveframe-capabilities/1"] }),
    actions: bool(),
    sources: bool(),
  },
  { resources: bool(), navigation: bool() },
);
export type Capabilities = {
  readonly format: "liveframe-capabilities/1";
  readonly actions: Readonly<
    Record<
      string,
      Omit<Infer<typeof actionFields>, "args" | "result" | "meta"> & {
        readonly args: ObjectSchema;
        /** The shape of an `ok` action result's `value` (spec §8). */
        readonly result?: LanguageSchema;
        readonly meta?: Json;
      }
    >
  >;
  readonly sources: Readonly<
    Record<
      string,
      Omit<Infer<typeof sourceFields>, "params" | "result" | "meta"> & {
        readonly params: ObjectSchema;
        readonly result: LanguageSchema;
        readonly meta?: Json;
      }
    >
  >;
  /**
   * Resources a handle may name (spec §7.1): collections a primitive reads in validated pages, and files it
   * uploads through the app. Absent means none.
   */
  readonly resources?: Readonly<Record<string, Resource>>;
  /**
   * Where a widget may navigate (spec §8): the app's router performs every `navigate` whose `to` passes this rule,
   * narrowed by `compileValidator({ urlHosts })`. Absent means no widget navigates. `{ schemes: [], relative: true }`
   * allows relative references only.
   */
  readonly navigation?: UrlRule;
};
/** A paged collection: every page's rows fit `row`, at most `maxPage` of them (spec §7.1). */
export type CollectionResource = {
  readonly resource: "collection";
  readonly row: ObjectSchema;
  readonly maxPage: number;
  readonly description?: string;
};
/** A file the app's uploader stores: `accept` and `maxBytes` are data for the primitive and the uploader. */
export type FileResource = {
  readonly resource: "file";
  readonly accept: readonly string[];
  readonly maxBytes: number;
  readonly description?: string;
};
export type Resource = CollectionResource | FileResource;
/** At most this many declared resources (spec §7.1). */
export const MAX_RESOURCES = 256;
/** A media type (`type/subtype`, `type/*`) or an extension (`.pdf`), as the HTML `accept` attribute takes. */
const ACCEPT =
  "^(\\.[A-Za-z0-9][A-Za-z0-9._+-]*|[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*/(\\*|[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*))$";
const resourceSchema = {
  oneOf: [
    {
      type: "object",
      properties: {
        resource: { const: "collection" },
        row: { $ref: "#/$defs/objectSchema" },
        maxPage: { type: "integer", minimum: 1, maximum: 1000 },
        description,
      },
      required: ["resource", "row", "maxPage"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        resource: { const: "file" },
        accept: {
          type: "array",
          items: { type: "string", maxLength: 128, pattern: ACCEPT },
          minItems: 1,
          maxItems: 32,
          uniqueItems: true,
        },
        maxBytes: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
        description,
      },
      required: ["resource", "accept", "maxBytes"],
      additionalProperties: false,
    },
  ],
};

export function namedMap<S>(values: S, max = 512) {
  return { ...record(CAPABILITY_NAME, values, max), propertyNames: capabilityName };
}
export const capabilitiesSchema = {
  ...fields,
  properties: {
    ...fields.properties,
    actions: namedMap({
      ...actionFields,
      properties: {
        ...actionFields.properties,
        args: { $ref: "#/$defs/objectSchema" },
        result: { $ref: "#/$defs/schema" },
        meta: json,
      },
    }),
    sources: namedMap({
      ...sourceFields,
      properties: {
        ...sourceFields.properties,
        params: { $ref: "#/$defs/objectSchema" },
        result: { $ref: "#/$defs/schema" },
        meta: json,
      },
    }),
    resources: namedMap(resourceSchema, MAX_RESOURCES),
    navigation: urlRule,
  },
  $defs: { ...schemaLanguage.$defs, objectSchema, json: jsonSchema },
};

// Shared document checks preserve pointed, bounded failures for both formats.
export function documentChecks() {
  const errors: LiveframeError[] = [];
  function reject(
    pointer: string,
    message: string,
    kind: LiveframeError["kind"] = "invalid-document",
    expected?: string,
  ) {
    if (errors.length < 20) errors.push({ kind, pointer, message, ...(expected === undefined ? {} : { expected }) });
  }
  function collect(result: Result<unknown>, pointer: string) {
    if (!result.ok)
      for (const error of result.errors)
        if (errors.length < 20) errors.push({ ...error, pointer: pointer + error.pointer });
  }
  function schemaRelationships(value: LanguageSchema, pointer: string): void {
    const start = errors.length;
    const valid = checkSchemaRelationships(value, (path, expected) =>
      reject(pointer + path, `Expected ${expected}`, "invalid-document", expected),
    );
    if (!valid && errors.length === start) reject(pointer, "Expected a language schema");
  }
  return { errors, reject, collect, schemaRelationships };
}
export { isRecord };

const metaDepth = 8;
const metaBytes = 4096;
/** Compact JSON bytes of a scalar, or undefined when the value is not a JSON scalar. */
function scalarBytes(value: unknown, remaining: number): number | undefined {
  if (value === null || typeof value === "boolean") return value === false ? 5 : 4;
  if (typeof value === "number") return Number.isFinite(value) ? String(value).length : undefined;
  return typeof value === "string" ? stringBytes(value, remaining) : undefined;
}
const isContainer = (value: unknown): value is object =>
  typeof value === "object" &&
  value !== null &&
  (Array.isArray(value) || [Object.prototype, null].includes(Object.getPrototypeOf(value)));

/** A container's members in document order; an array longer than the byte bound is refused (each element costs a byte). */
function membersOf(value: object): [string | number, unknown][] | undefined {
  if (!Array.isArray(value)) return Object.entries(value);
  return value.length > metaBytes ? undefined : Array.from(value, (child, i) => [i, child]);
}

/**
 * Host `meta` is JSON the library never reads (law 4). Bounded by nesting depth and compact UTF-8
 * bytes, counted while walking so an oversized or cyclic value stops early without serialising.
 */
export function checkMeta(meta: unknown, pointer: string, c: ReturnType<typeof documentChecks>): void {
  let bytes = 0;
  const fail = (path: string, message: string, expected?: string) => {
    c.reject(path, message, expected ? "limit-exceeded" : "invalid-document", expected);
    return false;
  };
  const tooLarge = () => fail(pointer, `Expected at most ${metaBytes} bytes of JSON`, `at most ${metaBytes} bytes`);
  const walk = (value: unknown, path: string, depth: number): boolean => {
    if (!isContainer(value)) {
      const size = scalarBytes(value, metaBytes - bytes);
      if (size === undefined) return fail(path, "Expected a JSON value without cycles or non-finite numbers");
      bytes += size;
      return bytes <= metaBytes || tooLarge();
    }
    if (depth > metaDepth)
      return fail(path, `Expected at most ${metaDepth} levels of nesting`, `at most ${metaDepth} levels`);
    bytes += 2;
    const members = membersOf(value);
    if (!members) return tooLarge();
    for (const [i, [key, child]] of members.entries()) {
      bytes += (i > 0 ? 1 : 0) + (typeof key === "string" ? stringBytes(key, metaBytes - bytes) + 1 : 0);
      if (bytes > metaBytes) return tooLarge();
      if (!walk(child, at(path, key), depth + 1)) return false;
    }
    return bytes <= metaBytes || tooLarge();
  };
  walk(meta, pointer, 1);
}
export { at };

/** Refuses every handle form inside `schema`, at the form (spec §5). */
function noHandles(c: ReturnType<typeof documentChecks>, schema: LanguageSchema, pointer: string, where: string): void {
  for (const { pointer: form } of handleForms(schema, pointer)) c.reject(form, `Expected no handle form in ${where}`);
}

/** Each handle form names, with `of`, a declared resource of its own kind (spec §5). */
function namedHandles(
  c: ReturnType<typeof documentChecks>,
  schema: LanguageSchema,
  pointer: string,
  resources: Capabilities["resources"],
): void {
  for (const {
    pointer: form,
    form: { resource, of },
  } of handleForms(schema, pointer)) {
    const declared = of !== undefined && resources && Object.hasOwn(resources, of) ? resources[of] : undefined;
    if (declared?.resource === resource) continue;
    const expected = `a declared ${resource} resource`;
    c.reject(
      `${form}/of`,
      of === undefined
        ? `Expected the ${resource} resource this handle names`
        : declared
          ? `${of} is a ${declared.resource} resource; expected ${expected}`
          : `Undeclared resource: ${of}`,
      "unknown-name",
      expected,
    );
  }
}

/** The language schemas of one action or source entry: arguments or parameters, and the result when there is one. */
function entrySchemas(
  c: ReturnType<typeof documentChecks>,
  pointer: string,
  entry: Capabilities["actions"][string] | Capabilities["sources"][string],
  resources: Capabilities["resources"],
): void {
  const action = "args" in entry;
  const parameters = action ? entry.args : entry.params;
  const where = `${pointer}/${action ? "args" : "params"}`;
  c.schemaRelationships(parameters, where);
  if (action) namedHandles(c, parameters, where, resources);
  else noHandles(c, parameters, where, "a source's params");
  if (entry.result === undefined) return;
  c.schemaRelationships(entry.result, `${pointer}/result`);
  if (action) noHandles(c, entry.result, `${pointer}/result`, "an action's result");
  else namedHandles(c, entry.result, `${pointer}/result`, resources);
}
/** Each collection's `row`: a language object schema with no handle form inside (spec §7.1). */
function resourceRows(c: ReturnType<typeof documentChecks>, resources: Capabilities["resources"]): void {
  for (const [name, resource] of Object.entries(resources ?? {}))
    if (resource.resource === "collection") {
      const pointer = `${at("/resources", name)}/row`;
      c.schemaRelationships(resource.row, pointer);
      noHandles(c, resource.row, pointer, "a resource's row");
    }
}

/** Describes available operations; the host still authorises every request. */
export function validateCapabilities(doc: unknown): Result<Capabilities> {
  const json = validateJson(doc, true);
  if (!json.ok) return json;
  const c = documentChecks();
  if (isRecord(doc))
    for (const key of ["actions", "sources"] as const) {
      if (!isRecord(doc[key])) continue;
      for (const [name, entry] of Object.entries(doc[key]))
        if (isRecord(entry) && Object.hasOwn(entry, "meta")) checkMeta(entry.meta, `${at(`/${key}`, name)}/meta`, c);
    }
  if (c.errors.length) return { ok: false, errors: c.errors };
  c.collect(checkFormat(capabilitiesSchema, doc), "");
  if (c.errors.length) return { ok: false, errors: c.errors };
  const value = doc as Capabilities;
  resourceRows(c, value.resources);
  for (const [key, entries] of Object.entries({ actions: value.actions, sources: value.sources }))
    for (const [name, entry] of Object.entries(entries)) entrySchemas(c, at(`/${key}`, name), entry, value.resources);
  if (value.navigation?.schemes.length === 0 && value.navigation.relative !== true)
    c.reject(
      "/navigation/schemes",
      "Expected at least one scheme, or relative: true",
      "invalid-document",
      "at least one scheme, or relative: true",
    );
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: doc as Capabilities };
}

/** Selects from installed documents, preserving capability entry order and metadata. */
export function capabilitiesFor(capabilities: Capabilities, manifest: Manifest): Result<Capabilities> {
  const c = documentChecks();
  const actions = new Set(manifest.actions);
  const sources = new Set(Object.values(manifest.sources).map((entry) => entry.source));
  for (const [i, name] of manifest.actions.entries())
    if (!Object.hasOwn(capabilities.actions, name)) c.reject(`/actions/${i}`, "Undeclared action", "unknown-name");
  for (const [alias, entry] of Object.entries(manifest.sources))
    if (!Object.hasOwn(capabilities.sources, entry.source))
      c.reject(`${at("/sources", alias)}/source`, "Undeclared source", "unknown-name");
  if (manifest.navigate === true && !capabilities.navigation)
    c.reject("/navigate", "Undeclared navigation rule", "unknown-name");
  if (c.errors.length) return { ok: false, errors: c.errors };
  const kept = {
    actions: Object.fromEntries(Object.entries(capabilities.actions).filter(([name]) => actions.has(name))),
    sources: Object.fromEntries(Object.entries(capabilities.sources).filter(([name]) => sources.has(name))),
  };
  const resources = keptResources({ ...capabilities, ...kept });
  return {
    ok: true,
    value: {
      format: capabilities.format,
      ...kept,
      ...(resources.size ? { resources: Object.fromEntries(resources) } : {}),
      ...(manifest.navigate === true && capabilities.navigation ? { navigation: capabilities.navigation } : {}),
    },
  };
}

/**
 * The resources a handle form names in `capabilities`' actions' `args` and sources' `result`, in declaration
 * order (spec §7.1). Pass a document `capabilitiesFor` kept to read the resources one manifest reaches.
 */
export function keptResources(capabilities: Capabilities): ReadonlyMap<string, Resource> {
  const named = new Set<string>();
  const schemas = [
    ...Object.values(capabilities.actions).map((action) => action.args),
    ...Object.values(capabilities.sources).map((source) => source.result),
  ];
  for (const schema of schemas)
    for (const { form } of handleForms(schema)) if (form.of !== undefined) named.add(form.of);
  return new Map(Object.entries(capabilities.resources ?? {}).filter(([name]) => named.has(name)));
}

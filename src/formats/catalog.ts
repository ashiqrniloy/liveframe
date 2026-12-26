import type { Result } from "../errors.ts";
import {
  arr,
  bool,
  handleForms,
  type Infer,
  iconForms,
  int,
  type LanguageSchema,
  literal,
  obj,
  record,
  str,
} from "../schema.ts";
import type { UrlRule } from "../url.ts";
import { maxAxisValues, maxCatalogCombinations, maxCombinations } from "./axes.ts";
import { at, documentChecks, isRecord } from "./capabilities.ts";
import { checkFormat } from "./check.ts";
import { reorderCarries } from "./drag.ts";
import { carriesSchema, type SelectionItems } from "./events.ts";
import { semantics, styleProps } from "./fixed.ts";
import { sameJson, validateJson } from "./json.ts";
import { languageForms, objectSchema } from "./language.ts";
import { checkScalarForm } from "./local.ts";
import { checkStructure, type Structure, structureSchema } from "./structure.ts";
import { type Vocabulary, validateVocabulary, vocabularySchema } from "./vocabulary.ts";

const token = str({ maxLength: 64, pattern: "^[a-z][A-Za-z0-9-]*$" });
const description = str({ maxLength: 500 });
const eventName = str({ maxLength: 64, pattern: "^on[A-Z][A-Za-z]*$" });
/** A host intent's rate bound in milliseconds (spec §5): at least one frame, at most five seconds. */
const rate = int({ minimum: 16, maximum: 5000 });
/**
 * `drop`: a drop target raises the event with a source's payload, so it carries a scalar. `reorder`: the node's
 * children reorder, and the event carries the moved child's key and its new neighbour's (spec §5).
 */
const eventRole = str({ maxLength: 7, enum: ["drop", "reorder"] });
const event = obj(
  {
    carries: bool(),
    description,
  },
  { debounceMs: rate, throttleMs: rate, role: eventRole },
);
const child = obj({ kind: token, min: int({ minimum: 0 }), max: int({ minimum: 0 }) });
const childRules = arr(child, { maxItems: 256 });
const definitionFields = obj(
  {
    kind: token,
    description,
    variants: arr(token, { maxItems: 256 }),
    defaultVariant: token,
    slots: arr(token, { maxItems: 256 }),
    styleProps: arr(str({ maxLength: 64, enum: styleProps }), { maxItems: styleProps.length }),
    a11y: obj({ role: str({ maxLength: 32, pattern: "^[a-z]+$" }) }, { name: str({ maxLength: 64 }) }),
    props: bool(),
    children: bool(),
    events: bool(),
  },
  {
    deprecated: description,
    refProps: arr(str({ maxLength: 64 }), { maxItems: 8 }),
    axes: bool(),
    /** The kinds a node of this kind may be a direct child of; absent means any parent (spec §5). */
    parents: arr(token, { minItems: 1, maxItems: 256, uniqueItems: true }),
    /** What one node of this kind remembers for the viewer, validated by the surface and saved by the app (spec §5). */
    viewState: bool(),
    /** A node of this kind may carry `drag`, offering a payload to drop targets (spec §5). */
    draggable: bool(),
    /** A slot kind: a node of it names a place the host fills with other surfaces, and nothing else (spec §5). */
    slot: bool(),
  },
);
const axis = obj({ default: str({ maxLength: 64 }) });
const catalogFields = obj(
  {
    format: str({ maxLength: 20, enum: ["liveframe-catalog/1"] }),
    catalogId: str({ maxLength: 128, pattern: "^[a-z][a-z0-9.-]*@[1-9][0-9]*$" }),
    description,
    vocabulary: bool(),
    definitions: arr(bool(), { maxItems: 256 }),
  },
  { structure: bool() },
);

export type Definition = Omit<
  Infer<typeof definitionFields>,
  "props" | "children" | "events" | "axes" | "viewState"
> & {
  /** Enum props the recipes address as `kind.axis:value…` overlays; each names the value an absent prop takes. */
  readonly axes?: Readonly<Record<string, Infer<typeof axis>>>;
  readonly props: Extract<LanguageSchema, { readonly type: "object" }>;
  /**
   * Per-node view state (spec §5, §11): scalars, arrays of scalars and selections only, as `local` holds, except that
   * arrays may repeat members. The surface validates it both ways; the app stores it; the widget never sees it.
   */
  readonly viewState?: Extract<LanguageSchema, { readonly type: "object" }>;
  readonly children: "none" | "any" | Infer<typeof childRules>;
  readonly events: Readonly<
    Record<
      string,
      Omit<Infer<typeof event>, "carries"> & {
        readonly carries:
          | "none"
          | "string"
          | "boolean"
          | "number"
          | "integer"
          | { readonly object: Definition["props"] }
          | {
              /** A bounded array of one scalar type (spec §5). */
              readonly array: {
                readonly items: Extract<LanguageSchema, { readonly type: "string" | "number" | "integer" | "boolean" }>;
                readonly maxItems: number;
              };
            }
          | {
              /** "These keys", or "every key except these": `{ mode, keys }` (spec §5). */
              readonly selection: { readonly items: SelectionItems; readonly maxItems: number };
            }
          | {
              /** A handle the app's uploader returned for a kept file resource (spec §5, §11). */
              readonly handle: "file";
            };
      }
    >
  >;
};
export type Catalog = Omit<Infer<typeof catalogFields>, "vocabulary" | "definitions" | "structure"> & {
  readonly vocabulary: Vocabulary;
  readonly definitions: readonly Definition[];
  /** How each part of a primitive is built (spec §5), as `structureCss` projects it; recipes keep the look. */
  readonly structure?: Structure;
};

/** Keeps the literal contract for SDK generation; validateCatalog checks installed data. */
export function defineComponent<const D extends Definition>(definition: D): D {
  return definition;
}

function unique<S>(schema: S) {
  return { ...schema, uniqueItems: true };
}
const definitionSchema = {
  ...definitionFields,
  properties: {
    ...definitionFields.properties,
    props: { $ref: "#/$defs/objectSchema" },
    viewState: { $ref: "#/$defs/objectSchema" },
    children: { oneOf: [str({ maxLength: 4, enum: ["none", "any"] }), childRules] },
    events: {
      ...record(
        eventName.pattern,
        {
          ...event,
          properties: {
            ...event.properties,
            carries: {
              oneOf: [
                str({ maxLength: 7, enum: ["none", "string", "boolean", "number", "integer"] }),
                {
                  type: "object",
                  required: ["object"],
                  additionalProperties: false,
                  properties: {
                    object: {
                      allOf: [
                        { $ref: "#/$defs/objectSchema" },
                        {
                          type: "object",
                          properties: {
                            nullable: { const: false },
                            properties: {
                              type: "object",
                              maxProperties: 32,
                              // A scalar, or a bounded array of scalars (spec §5).
                              additionalProperties: {
                                type: "object",
                                properties: {
                                  type: { enum: ["string", "number", "integer", "boolean", "array"] },
                                  items: {
                                    type: "object",
                                    properties: { type: { enum: ["string", "number", "integer", "boolean"] } },
                                    required: ["type"],
                                  },
                                  maxItems: { type: "integer", minimum: 1, maximum: 256 },
                                },
                                required: ["type"],
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
                {
                  type: "object",
                  required: ["array"],
                  additionalProperties: false,
                  properties: {
                    array: {
                      type: "object",
                      required: ["items", "maxItems"],
                      additionalProperties: false,
                      properties: {
                        items: {
                          allOf: [
                            { $ref: "#/$defs/schema" },
                            {
                              type: "object",
                              properties: { type: { enum: ["string", "number", "integer", "boolean"] } },
                              required: ["type"],
                            },
                          ],
                        },
                        maxItems: { type: "integer", minimum: 1, maximum: 256 },
                      },
                    },
                  },
                },
                {
                  type: "object",
                  required: ["selection"],
                  additionalProperties: false,
                  properties: {
                    selection: {
                      type: "object",
                      required: ["items", "maxItems"],
                      additionalProperties: false,
                      properties: {
                        // A non-nullable string of at most 256 characters, or an integer (spec §5).
                        items: {
                          allOf: [
                            { $ref: "#/$defs/schema" },
                            {
                              type: "object",
                              properties: {
                                type: { enum: ["string", "integer"] },
                                maxLength: { type: "integer", maximum: 256 },
                                nullable: { const: false },
                              },
                              required: ["type"],
                            },
                          ],
                        },
                        maxItems: { type: "integer", minimum: 1, maximum: 256 },
                      },
                    },
                  },
                },
                {
                  type: "object",
                  required: ["handle"],
                  additionalProperties: false,
                  properties: { handle: str({ maxLength: 4, enum: ["file"] }) },
                },
              ],
            },
          },
        },
        256,
      ),
      propertyNames: eventName,
    },
    refProps: unique(definitionFields.properties.refProps),
    axes: { ...record(token.pattern, axis, 3), propertyNames: token },
    variants: unique(definitionFields.properties.variants),
    slots: { ...unique(definitionFields.properties.slots), contains: literal("root") },
    styleProps: unique(definitionFields.properties.styleProps),
  },
} as const;
export const catalogSchema = {
  ...catalogFields,
  properties: {
    ...catalogFields.properties,
    vocabulary: { $ref: "#/$defs/vocabulary" },
    definitions: { type: "array", items: definitionSchema, maxItems: 256 },
    structure: structureSchema,
  },
  $defs: { vocabulary: vocabularySchema, ...languageForms(true, true, true), objectSchema },
} as const;

type Checks = ReturnType<typeof documentChecks>;
/** Records one difference: `major` when a value valid before may be invalid after. */
export type Change = (major: boolean, reason: string) => void;

function checkChildren(
  children: readonly Infer<typeof childRules>[number][],
  pointer: string,
  kinds: Set<string>,
  c: Checks,
): void {
  const childKinds = new Set<string>();
  for (const [j, rule] of children.entries()) {
    if (!kinds.has(rule.kind))
      c.reject(`${pointer}/children/${j}/kind`, `Undeclared kind: ${rule.kind}`, "unknown-name");
    if (childKinds.has(rule.kind)) c.reject(`${pointer}/children/${j}/kind`, "Duplicate child kind");
    childKinds.add(rule.kind);
    if (rule.min > rule.max) c.reject(`${pointer}/children/${j}/max`, "Maximum must be at least minimum");
  }
}

/** An axis names an enum string prop whose values can appear in a recipe key and a class name. */
const tokenPattern = new RegExp(token.pattern ?? "");
function checkAxes(d: Definition, pointer: string, c: Checks): void {
  const start = c.errors.length;
  for (const [name, { default: fallback }] of Object.entries(d.axes ?? {})) {
    const schema = d.props.properties[name];
    const where = at(`${pointer}/axes`, name);
    if (schema?.type !== "string" || !schema.enum) {
      c.reject(where, "Axis must name an enum string prop", "unknown-name");
      continue;
    }
    if (schema.enum.length > maxAxisValues) c.reject(where, `At most ${maxAxisValues} values per axis`);
    for (const value of schema.enum)
      if (!tokenPattern.test(value))
        c.reject(`${pointer}/props/properties/${name}/enum`, `Axis value is not a name: ${value}`);
    if (!schema.enum.includes(fallback)) c.reject(`${where}/default`, "Axis default must be one of the prop's values");
  }
  const combinations = definitionCombinations(d);
  if (d.axes && c.errors.length === start && combinations > maxCombinations)
    c.reject(`${pointer}/axes`, `At most ${maxCombinations} variant and axis combinations`);
}

/** Variants times the value count of each axis, multiplied rather than expanded so a hostile catalog allocates nothing. */
function definitionCombinations(d: Definition): number {
  return Object.keys(d.axes ?? {}).reduce(
    (count, name) =>
      count * (d.props.properties[name]?.type === "string" ? (d.props.properties[name].enum?.length ?? 1) : 1),
    d.variants.length,
  );
}

/** The expansion is one recipe table entry and one rule set per combination, so the total is bounded too (spec §5). */
function checkAxisBudget(value: Catalog, c: Checks): void {
  const total = value.definitions.reduce((sum, d) => sum + (d.axes ? definitionCombinations(d) : 0), 0);
  if (total > maxCatalogCombinations)
    c.reject(
      "/definitions",
      `At most ${maxCatalogCombinations} variant and axis combinations across all kinds with axes`,
    );
}

/** A `semantics` enum holds library values and the vocabulary's declared names, nothing else (spec §5). */
function checkSemantics(d: Definition, pointer: string, vocabulary: Vocabulary, c: Checks): void {
  const schema = d.props.properties.semantics;
  if (schema?.type !== "string" || !schema.enum) return;
  for (const [i, value] of schema.enum.entries())
    if (!(semantics as readonly string[]).includes(value) && !Object.hasOwn(vocabulary.semantics ?? {}, value))
      c.reject(
        `${pointer}/props/properties/semantics/enum/${i}`,
        `Undeclared semantics value: ${value}`,
        "unknown-name",
      );
}

/** References between definitions: unique kinds, declared variants, a11y props and child rules. */
function checkDefinitionReferences(value: Catalog, c: Checks): void {
  const kinds = new Set(value.definitions.map((d) => d.kind));
  const seen = new Set<string>();
  for (const [i, d] of value.definitions.entries()) {
    const pointer = `/definitions/${i}`;
    if (seen.has(d.kind)) c.reject(`${pointer}/kind`, `Duplicate kind: ${d.kind}`);
    seen.add(d.kind);
    if (!d.variants.includes(d.defaultVariant))
      c.reject(`${pointer}/defaultVariant`, "Undeclared variant", "unknown-name");
    if (
      d.a11y.name !== undefined &&
      (!Object.hasOwn(d.props.properties, d.a11y.name) || d.props.properties[d.a11y.name]?.type !== "string")
    )
      c.reject(`${pointer}/a11y/name`, "Accessible name must name a string prop", "unknown-name");
    checkAxes(d, pointer, c);
    checkSemantics(d, pointer, value.vocabulary, c);
    for (const [j, name] of (d.refProps ?? []).entries())
      if (!Object.hasOwn(d.props.properties, name) || d.props.properties[name]?.type !== "string")
        c.reject(`${pointer}/refProps/${j}`, "Reference must name a string prop", "unknown-name");
    if (Array.isArray(d.children)) checkChildren(d.children, pointer, kinds, c);
  }
  for (const [i, d] of value.definitions.entries()) if (d.parents) checkParents(d, i, value, kinds, c);
}

/** Each parent is a declared kind whose child rules admit this kind (spec §5). */
function checkParents(d: Definition, i: number, value: Catalog, kinds: Set<string>, c: Checks): void {
  for (const [j, name] of (d.parents ?? []).entries()) {
    const pointer = `/definitions/${i}/parents/${j}`;
    if (!kinds.has(name)) {
      c.reject(pointer, `Undeclared kind: ${name}`, "unknown-name");
      continue;
    }
    const rule = value.definitions.find((parent) => parent.kind === name)?.children;
    if (rule === "none" || (Array.isArray(rule) && !rule.some((child) => child.kind === d.kind && child.max > 0)))
      c.reject(pointer, `${name} does not admit ${d.kind} as a child`);
  }
}

/** Most slot names one catalog's slot kind may allow (spec §5). */
export const MAX_SLOT_NAME = 128;

/**
 * A slot kind holds a name and nothing else: no children, no events, props exactly a required string `name` of 1 to
 * 128 characters, and none of `refProps`, `viewState` or `draggable`. At most one kind per catalog (spec §5).
 */
function checkSlotKinds(value: Catalog, c: Checks): void {
  let first: number | undefined;
  for (const [i, d] of value.definitions.entries()) {
    if (d.slot !== true) continue;
    const pointer = `/definitions/${i}`;
    if (first !== undefined)
      c.reject(`${pointer}/slot`, `A catalog has one slot kind; ${value.definitions[first]?.kind} is one`);
    first ??= i;
    if (d.children !== "none") c.reject(`${pointer}/children`, "A slot kind has no children");
    if (Object.keys(d.events).length) c.reject(`${pointer}/events`, "A slot kind has no events");
    for (const key of ["refProps", "viewState", "draggable"] as const)
      if (d[key] !== undefined) c.reject(`${pointer}/${key}`, `A slot kind sets no ${key}`);
    const { props } = d;
    const name = props.properties.name;
    if (
      Object.keys(props.properties).length !== 1 ||
      name?.type !== "string" ||
      props.required.length !== 1 ||
      props.required[0] !== "name" ||
      props.nullable === true
    )
      c.reject(`${pointer}/props`, "A slot kind's props are exactly a required string name");
    else if (
      name.nullable === true ||
      (name.minLength ?? 0) < 1 ||
      name.maxLength > MAX_SLOT_NAME ||
      name.icon !== undefined ||
      name.url !== undefined
    )
      c.reject(
        `${pointer}/props/properties/name`,
        `A slot name is a non-nullable string with minLength at least 1 and maxLength at most ${MAX_SLOT_NAME}`,
      );
  }
}

/** An event's carried schema, and its rate: one at most, on an event with a value to keep (spec §5). */
function checkEvents(definition: Definition, i: number, c: Checks): void {
  for (const [name, event] of Object.entries(definition.events)) {
    const pointer = at(`/definitions/${i}/events`, name);
    if (typeof event.carries === "object" && !("handle" in event.carries)) {
      const path = `${pointer}/carries`;
      const [schema, where] =
        "object" in event.carries
          ? [event.carries.object, `${path}/object`]
          : "selection" in event.carries
            ? [event.carries.selection.items, `${path}/selection/items`]
            : [event.carries.array.items, `${path}/array/items`];
      c.schemaRelationships(schema, where);
      for (const form of iconForms(schema, where))
        c.reject(`${form}/icon`, "Expected no icon form outside a definition's props");
    }
    const rated = event.throttleMs === undefined ? "debounceMs" : "throttleMs";
    if (event.debounceMs !== undefined && event.throttleMs !== undefined)
      c.reject(`${pointer}/throttleMs`, "An event declares debounceMs or throttleMs, not both");
    else if (event[rated] !== undefined && event.carries === "none")
      c.reject(`${pointer}/${rated}`, "A rate needs an event that carries a value");
    checkRole(event, pointer, c);
  }
}

/** A drop event carries one scalar; a reorder event carries exactly `reorderCarries` (spec §5). */
function checkRole(event: Definition["events"][string], pointer: string, c: Checks): void {
  if (event.role === "drop" && !isDropCarries(event.carries))
    c.reject(`${pointer}/carries`, "A drop event carries string, number, integer or boolean");
  if (event.role === "reorder" && !isReorderCarries(event.carries))
    c.reject(
      `${pointer}/carries`,
      "A reorder event carries { object: { moved, before } }, both strings of at most 128",
    );
}

/** The carries a drop event may declare: one scalar, which a drag source's payload must fit (spec §5). */
export function isDropCarries(carries: Definition["events"][string]["carries"]): boolean {
  return carries === "string" || carries === "number" || carries === "integer" || carries === "boolean";
}

/** The carries a reorder event may declare: exactly `reorderCarries`, `required` in either order (spec §5). */
export function isReorderCarries(carries: Definition["events"][string]["carries"]): boolean {
  if (typeof carries !== "object" || !("object" in carries)) return false;
  const { object } = carries;
  const fixed = reorderCarries.object;
  return (
    sameJson({ ...object, required: undefined }, { ...fixed, required: undefined }) &&
    object.required?.length === 2 &&
    fixed.required.every((name) => object.required?.includes(name))
  );
}

/** `viewState` is a language schema first, then the `local` form with arrays that may repeat (spec §5). */
function checkViewState(definition: Definition, i: number, c: Checks): void {
  if (!definition.viewState) return;
  const pointer = `/definitions/${i}/viewState`;
  const start = c.errors.length;
  c.schemaRelationships(definition.viewState, pointer);
  if (c.errors.length === start)
    checkScalarForm(definition.viewState, c, { pointer, noun: "view state", unique: false });
}

/** Validates structure first, then references; returns at most 20 pointed errors. */
export function validateCatalog(doc: unknown): Result<Catalog> {
  const json = validateJson(doc, true);
  if (!json.ok) return json;
  const c = documentChecks();
  if (!isRecord(doc))
    return { ok: false, errors: [{ kind: "invalid-document", pointer: "", message: "Expected a catalog object" }] };
  const shape = checkFormat(catalogSchema, doc);
  if (!shape.ok) {
    const seen = new Set<string>();
    for (const error of shape.errors) {
      const pointer = error.pointer.replace(/^(\/definitions\/\d+\/(?:props|viewState))\/.*/, "$1");
      if (!seen.has(pointer)) c.collect({ ok: false, errors: [{ ...error, pointer }] }, "");
      seen.add(pointer);
    }
  }
  if (c.errors.length) return { ok: false, errors: c.errors };
  c.collect(validateVocabulary(doc.vocabulary), "/vocabulary");
  const icons = (doc as Catalog).vocabulary.icons !== undefined;
  for (const [i, definition] of (doc as Catalog).definitions.entries()) {
    c.schemaRelationships(definition.props, `/definitions/${i}/props`);
    if (!icons)
      for (const form of iconForms(definition.props, `/definitions/${i}/props`))
        c.reject(`${form}/icon`, "An icon prop needs a declared vocabulary.icons");
    for (const { pointer, form } of handleForms(definition.props, `/definitions/${i}/props`))
      if (form.of !== undefined)
        c.reject(
          `${pointer}/of`,
          "A definition's handle names a resource kind only; the capabilities document names the resource",
        );
    checkEvents(definition, i, c);
    checkViewState(definition, i, c);
  }
  if (c.errors.length) return { ok: false, errors: c.errors };
  const value = doc as Catalog;
  checkDefinitionReferences(value, c);
  checkSlotKinds(value, c);
  if (!c.errors.length) checkAxisBudget(value, c);
  if (!c.errors.length) checkStructure(value, c);
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

function compareNames(before: readonly string[], after: readonly string[], path: string, change: Change): void {
  for (const name of before) if (!after.includes(name)) change(true, `${path} ${name} removed`);
  for (const name of after) if (!before.includes(name)) change(false, `${path} ${name} added`);
}

function compareObjectSchema(
  before: Extract<LanguageSchema, { readonly type: "object" }>,
  after: Extract<LanguageSchema, { readonly type: "object" }>,
  path: string,
  change: Change,
): void {
  compareNames(Object.keys(before.properties), Object.keys(after.properties), `${path} prop`, change);
  for (const key of after.required) if (!before.required.includes(key)) change(true, `${path}.${key} made required`);
  for (const key of before.required) if (!after.required.includes(key)) change(false, `${path}.${key} made optional`);
  for (const [key, property] of Object.entries(before.properties))
    if (Object.hasOwn(after.properties, key))
      compareSchemas(property, after.properties[key] as LanguageSchema, `${path}.${key}`, change);
}

/** A `url` rule narrows when it appears, loses a scheme, loses `relative`, gains `hosts` or loses a host; the opposite widens. */
function compareUrl(before: UrlRule | undefined, after: UrlRule | undefined, path: string, change: Change): void {
  if (!before || !after) {
    if (before || after) change(after !== undefined, `${path} url changed`);
    return;
  }
  compareNames(before.schemes, after.schemes, `${path} url scheme`, change);
  if ((before.relative === true) !== (after.relative === true))
    change(before.relative === true, `${path} url relative changed`);
  if (before.hosts && after.hosts) compareNames(before.hosts, after.hosts, `${path} url host`, change);
  else if (before.hosts || after.hosts) change(after.hosts !== undefined, `${path} url hosts changed`);
}

function compareStringSchema(
  before: Extract<LanguageSchema, { readonly type: "string" }>,
  after: Extract<LanguageSchema, { readonly type: "string" }>,
  path: string,
  change: Change,
): void {
  if (before.maxLength !== after.maxLength) change(after.maxLength < before.maxLength, `${path} maxLength changed`);
  if ((before.minLength ?? 0) !== (after.minLength ?? 0))
    change((after.minLength ?? 0) > (before.minLength ?? 0), `${path} minLength changed`);
  if (before.pattern !== after.pattern) change(after.pattern !== undefined, `${path} pattern changed`);
  compareUrl(before.url, after.url, path, change);
  if ((before.icon === true) !== (after.icon === true)) change(after.icon === true, `${path} icon changed`);
  if (before.enum && after.enum) compareNames(before.enum, after.enum, `${path} enum value`, change);
  else if (before.enum || after.enum) change(after.enum !== undefined, `${path} enum changed`);
}

function compareArraySchema(
  before: Extract<LanguageSchema, { readonly type: "array" }>,
  after: Extract<LanguageSchema, { readonly type: "array" }>,
  path: string,
  change: Change,
): void {
  if (before.maxItems !== after.maxItems) change(after.maxItems < before.maxItems, `${path} maxItems changed`);
  if ((before.minItems ?? 0) !== (after.minItems ?? 0))
    change((after.minItems ?? 0) > (before.minItems ?? 0), `${path} minItems changed`);
  if (before.uniqueItems !== after.uniqueItems) change(after.uniqueItems === true, `${path} uniqueItems changed`);
  compareSchemas(before.items, after.items, `${path} items`, change);
}

type NumericSchema = Extract<LanguageSchema, { readonly type: "number" | "integer" }>;

function compareNumericSchema(before: NumericSchema, after: NumericSchema, path: string, change: Change): void {
  for (const key of ["minimum", "maximum"] as const)
    if (before[key] !== after[key])
      change(
        key === "minimum"
          ? (after[key] ?? -Infinity) > (before[key] ?? -Infinity)
          : (after[key] ?? Infinity) < (before[key] ?? Infinity),
        `${path} ${key} changed`,
      );
}

/** Two schemas of which at least one is a discriminated union. */
function compareUnions(before: LanguageSchema, after: LanguageSchema, path: string, change: Change): void {
  if (!("discriminator" in before) || !("discriminator" in after) || before.discriminator !== after.discriminator) {
    change(true, `${path} discriminator changed`);
    return;
  }
  compareNames(Object.keys(before.mapping), Object.keys(after.mapping), `${path} tag`, change);
  for (const [tag, entry] of Object.entries(before.mapping))
    if (Object.hasOwn(after.mapping, tag))
      compareObjectSchema(entry, after.mapping[tag] as typeof entry, `${path}.${tag}`, change);
}

/**
 * One language schema against another: a narrowing is major, a widening is minor. Internal: shared with
 * `classifyPackageChange` (`src/pack/change.ts`), never exported from a public entry point.
 */
export function compareSchemas(before: LanguageSchema, after: LanguageSchema, path: string, change: Change): void {
  if ((before.nullable === true) !== (after.nullable === true))
    change(before.nullable === true, `${path} nullable changed`);
  if ("discriminator" in before || "discriminator" in after) {
    compareUnions(before, after, path, change);
    return;
  }
  const numeric = (type: string) => type === "number" || type === "integer";
  if (before.type !== after.type) {
    change(!(before.type === "integer" && after.type === "number"), `${path} type changed`);
    if (!(numeric(before.type) && numeric(after.type))) return;
  }
  if (before.type === "handle" && after.type === "handle" && before.resource !== after.resource)
    change(true, `${path} handle resource changed`);
  else if (before.type === "object" && after.type === "object") compareObjectSchema(before, after, path, change);
  else if (before.type === "string" && after.type === "string") compareStringSchema(before, after, path, change);
  else if (before.type === "array" && after.type === "array") compareArraySchema(before, after, path, change);
  else if (numeric(before.type) && numeric(after.type))
    compareNumericSchema(before as NumericSchema, after as NumericSchema, path, change);
}

type ChildRule = Infer<typeof childRules>[number];

function compareChildren(
  before: Definition["children"],
  after: Definition["children"],
  path: string,
  change: Change,
): void {
  if (typeof before === "string" || typeof after === "string") {
    if (before === after) return;
    const major =
      before === "any" ||
      (after === "none" && Array.isArray(before) && before.some((rule) => rule.max > 0)) ||
      (before === "none" && Array.isArray(after) && after.some((rule) => rule.min > 0));
    change(major, `${path} children changed`);
    return;
  }
  const rules = new Map(after.map((rule) => [rule.kind, rule]));
  for (const rule of before) {
    const updated = rules.get(rule.kind);
    if (!updated) change(true, `${path} child ${rule.kind} removed`);
    else if (rule.min !== updated.min || rule.max !== updated.max)
      change(updated.min > rule.min || updated.max < rule.max, `${path} child ${rule.kind} bounds changed`);
  }
  for (const rule of after)
    if (!before.some((old: ChildRule) => old.kind === rule.kind))
      change(rule.min > 0, `${path} child ${rule.kind} added`);
}

/** Adding an axis or value is minor; removing an axis or changing a default changes classes and recipes: major. */
function compareAxes(before: Definition, after: Definition, path: string, change: Change): void {
  const was = before.axes ?? {};
  const now = after.axes ?? {};
  compareNames(Object.keys(was), Object.keys(now), `${path} axis`, change);
  for (const [name, entry] of Object.entries(was))
    if (now[name] && now[name].default !== entry.default) change(true, `${path} axis ${name} default changed`);
}

/** One definition present in both catalogs. */
function compareDefinition(before: Definition, after: Definition, change: Change): void {
  const path = `kind ${before.kind}`;
  compareSchemas(before.props, after.props, path, change);
  // A stored value that fit before must fit after (spec §5): adding view state is minor, removing it major.
  if (before.viewState && after.viewState)
    compareSchemas(before.viewState, after.viewState, `${path} viewState`, change);
  else if (before.viewState || after.viewState)
    change(!after.viewState, `${path} viewState ${after.viewState ? "added" : "removed"}`);
  if (
    (before.refProps ?? []).some((name) => !after.refProps?.includes(name)) ||
    (after.refProps ?? []).some((name) => !before.refProps?.includes(name))
  )
    change(true, `${path} refProps changed`);
  compareAxes(before, after, path, change);
  for (const key of ["variants", "slots", "styleProps"] as const)
    compareNames(before[key], after[key], `${path} ${key}`, change);
  compareNames(Object.keys(before.events), Object.keys(after.events), `${path} event`, change);
  for (const [key, event] of Object.entries(before.events)) {
    const next = after.events[key];
    if (!next) continue;
    const changed = () => change(true, `${path} event ${key} carries changed`);
    const was = carriesSchema(event.carries);
    const now = carriesSchema(next.carries);
    const form = (carries: typeof event.carries) => (typeof carries === "object" ? Object.keys(carries)[0] : carries);
    if (was && now && form(event.carries) === form(next.carries))
      compareSchemas(was, now, `${path} event ${key}`, changed);
    else if (event.carries !== next.carries) changed();
  }
  compareDragDrop(before, after, path, change);
  // A slot node's place in a layout is the host's contract, so flipping the flag either way is major (spec §5).
  if ((before.slot === true) !== (after.slot === true))
    change(true, `${path} slot ${after.slot === true ? "added" : "removed"}`);
  if (before.defaultVariant !== after.defaultVariant) change(true, `${path} defaultVariant changed`);
  if (before.a11y.role !== after.a11y.role || before.a11y.name !== after.a11y.name)
    change(true, `${path} a11y changed`);
  compareChildren(before.children, after.children, path, change);
  compareParents(before, after, path, change);
}

/** A tree's `drag` needs a draggable kind and its `drop` a drop event: losing either is major, gaining either minor. */
function compareDragDrop(before: Definition, after: Definition, path: string, change: Change): void {
  for (const [key, event] of Object.entries(before.events)) {
    const next = after.events[key];
    if (next && event.role !== next.role)
      change(event.role !== undefined, `${path} event ${key} role ${next.role === undefined ? "removed" : "changed"}`);
  }
  if ((before.draggable === true) !== (after.draggable === true))
    change(before.draggable === true, `${path} draggable ${after.draggable === true ? "added" : "removed"}`);
}

/** Adding `parents` or removing an entry admits fewer trees: major. Removing it or adding an entry: minor. */
function compareParents(before: Definition, after: Definition, path: string, change: Change): void {
  if (!before.parents && !after.parents) return;
  if (!before.parents) change(true, `${path} parents added`);
  else if (!after.parents) change(false, `${path} parents removed`);
  else compareNames(before.parents, after.parents, `${path} parent`, change);
}

/** An installed design system may set an extension, so removing one or changing its type is major. */
function compareExtensions(before: Vocabulary, after: Vocabulary, change: Change): void {
  const was = before.extensions ?? {};
  const now = after.extensions ?? {};
  compareNames(Object.keys(was), Object.keys(now), "vocabulary extension", change);
  for (const [name, extension] of Object.entries(was)) {
    const next = now[name];
    if (next && (extension.type !== next.type || extension.kind !== next.kind))
      change(true, `vocabulary extension ${name} type changed`);
  }
}

/** An installed design system may key an app state, and a catalog enum may name a semantics value. */
function compareAppNames(before: Vocabulary, after: Vocabulary, change: Change): void {
  for (const key of ["states", "semantics"] as const) {
    const was = before[key] ?? {};
    const now = after[key] ?? {};
    compareNames(Object.keys(was), Object.keys(now), `vocabulary ${key}`, change);
    for (const [name, entry] of Object.entries(was)) {
      const next = now[name];
      if (!next) continue;
      const field = key === "states" ? "attribute" : "role";
      if ((entry as Record<string, string>)[field] !== (next as Record<string, string>)[field])
        change(true, `vocabulary ${key} ${name} ${field} changed`);
    }
  }
}

/** Removing a layer breaks trees that name it; adding or reordering one only restacks (spec §6.5). */
function compareLayers(from: Vocabulary, to: Vocabulary, change: Change): void {
  const [before, after] = [from.layers ?? [], to.layers ?? []];
  compareNames(before, after, "vocabulary layers", change);
  const kept = (a: readonly string[], b: readonly string[]) => a.filter((name) => b.includes(name));
  if (kept(before, after).join() !== kept(after, before).join()) change(false, "vocabulary layers reordered");
}

/** Removing a density or changing the default (index 0) breaks installed systems or hosts; adding one is minor. */
function compareDensities(from: Vocabulary, to: Vocabulary, change: Change): void {
  const [before, after] = [from.densities ?? [], to.densities ?? []];
  compareNames(before, after, "vocabulary densities", change);
  if (before.length && after.length && before[0] !== after[0]) change(true, "vocabulary densities default changed");
}

/**
 * Vocabulary fields with their own comparison below (`contrast` is compared as one contract). Every other
 * field is `tones`, `surfaceTypography` or a required name list.
 */
const comparedApart = new Set<keyof Vocabulary>([
  "contrast",
  "contrastBase",
  "extensions",
  "states",
  "semantics",
  "layers",
  "densities",
  "icons",
]);

function compareVocabulary(before: Vocabulary, after: Vocabulary, change: Change): void {
  for (const key of Object.keys(before) as (keyof Vocabulary)[]) {
    if (comparedApart.has(key)) continue;
    if (key === "tones") {
      compareNames(Object.keys(before.tones), Object.keys(after.tones), "vocabulary tone", change);
      for (const [tone, role] of Object.entries(before.tones))
        if (Object.hasOwn(after.tones, tone) && role !== after.tones[tone])
          change(true, `vocabulary tone ${tone} mapping changed`);
    } else if (key === "surfaceTypography") {
      if (before[key] !== after[key]) change(true, `vocabulary ${key} mapping changed`);
    } else compareNames(before[key] as readonly string[], after[key] as readonly string[], `vocabulary ${key}`, change);
  }
  compareLayers(before, after, change);
  compareDensities(before, after, change);
  // A tree may name any declared icon, so removing one breaks it; adding one is minor (spec §6.5).
  compareNames(before.icons ?? [], after.icons ?? [], "vocabulary icons", change);
  compareExtensions(before, after, change);
  compareAppNames(before, after, change);
  const gates = (v: Vocabulary) =>
    (v.contrast ?? []).map((p) => [p.foreground, p.background, p.minimum, p.maximum ?? 21, p.lessThan ?? null]);
  if (JSON.stringify(gates(before)) !== JSON.stringify(gates(after)) || before.contrastBase !== after.contrastBase)
    change(true, "vocabulary contrast contract changed");
}

/** No tree or package depends on the table, so any difference is minor (spec §5). */
function compareStructure(before: Structure, after: Structure, change: Change): void {
  compareNames(Object.keys(before), Object.keys(after), "structure", (_major, reason) => change(false, reason));
  for (const [key, entry] of Object.entries(before))
    if (Object.hasOwn(after, key) && !sameJson(entry, after[key as keyof Structure]))
      change(false, `structure ${key} changed`);
}

/** Inputs must be validated catalogs. A major result requires a new catalogId major. */
export function classifyCatalogChange(
  prev: Catalog,
  next: Catalog,
): { level: "major" | "minor" | "none"; reasons: string[] } {
  let level: "major" | "minor" | "none" = "none";
  const reasons: string[] = [];
  const change: Change = (major, reason) => {
    if (major) level = "major";
    else if (level === "none") level = "minor";
    reasons.push(reason);
  };
  const nextKinds = new Map(next.definitions.map((d) => [d.kind, d]));
  compareNames(
    prev.definitions.map((d) => d.kind),
    next.definitions.map((d) => d.kind),
    "kind",
    change,
  );
  for (const before of prev.definitions) {
    const after = nextKinds.get(before.kind);
    if (after) compareDefinition(before, after, change);
  }
  compareVocabulary(prev.vocabulary, next.vocabulary, change);
  compareStructure(prev.structure ?? {}, next.structure ?? {}, change);
  return { level, reasons };
}

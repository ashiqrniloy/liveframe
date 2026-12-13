import { INVALID_CHILDREN, LiveframeFailure, UNKNOWN_COMPONENT } from "../errors.ts";
import {
  at,
  type Capabilities,
  capabilitiesFor,
  isRecord,
  keptResources,
  type ObjectSchema,
  type Resource,
  validateCapabilities,
} from "../formats/capabilities.ts";
import { type Catalog, type Definition, validateCatalog } from "../formats/catalog.ts";
import { frozenJsonCopy, sameJson } from "../formats/json.ts";
import { type Manifest, NO_LOCAL, validateManifest } from "../formats/manifest.ts";
import { type Json, treeSchema } from "../formats/tree.ts";
import { realmError } from "../internal.ts";
import { handleForms, type LanguageSchema } from "../schema.ts";
import { hostListProblem, MAX_HOST_LIST } from "../url.ts";
import { actionsSchema, compileActions } from "./actions.ts";
import { type BindingCheck, compileBindings } from "./bindings.ts";
import { closed, field, reject } from "./checks.ts";
import { compileDrag, type DragCheck, type DropCarries, dropEvents } from "./drag.ts";
import { carriesCheck, compileIntents } from "./intent.ts";
import { compileKeys, type KeysCheck } from "./keys.ts";
import type { OfferedEvent } from "./offered.ts";
import { slotKindOf } from "./slots.ts";
import { compileSchema, type ResourceKinds, type SchemaCheck, type SchemaSink } from "./schema.ts";
import { type ChildRules, type CompiledStructure, compileStructure } from "./structure.ts";
import { compileStyles } from "./style.ts";
import { compileTree, type TreeValidator } from "./tree.ts";

export type CompileValidatorOptions = {
  readonly catalog: unknown;
  readonly capabilities: unknown;
  readonly manifest: unknown;
  /**
   * The hosts this deployment allows in every `url` rule the validator compiles, in catalog props and the
   * manifest's schemas: entries in the `hosts` grammar, at most 64. A rule's own `hosts` is intersected,
   * never widened; `[]` allows no absolute URL. Absent, the rules apply as written.
   */
  readonly urlHosts?: readonly string[];
};
/** Per-kind facts `render()` needs to split props and check children while it builds. */
export type KindFacts = {
  readonly variants: ReadonlySet<string>;
  readonly styleProps: ReadonlySet<string>;
  readonly events: ReadonlySet<string>;
  readonly children: ChildRules | undefined;
  readonly refProps: ReadonlySet<string> | undefined;
  /** The kind's drop events and the scalar each carries; undefined when it has none. */
  readonly drops: ReadonlyMap<string, DropCarries> | undefined;
};
/** @internal The per-kind facts `render()` and template validation read from a catalog definition. */
export function kindFacts(definition: Definition, structure: CompiledStructure): KindFacts {
  const drops = dropEvents(definition);
  return {
    variants: new Set(definition.variants),
    refProps: definition.refProps?.length ? new Set(definition.refProps) : undefined,
    styleProps: new Set(definition.styleProps),
    events: new Set(Object.keys(definition.events)),
    children: structure.children.get(definition.kind),
    drops: drops.size ? drops : undefined,
  };
}

/** @internal Which node field a prop goes to: `on…` names are events even when the kind declares none. */
export function propTarget(definition: KindFacts, name: string): "variant" | "events" | "style" | "props" {
  if (name === "variant") return "variant";
  if (definition.events.has(name) || /^on[A-Z]/.test(name)) return "events";
  return definition.styleProps.has(name) ? "style" : "props";
}

/** @internal The `data` input's schema: one required property per manifest source, shaped by its result. */
export function dataSchema(manifest: Manifest, capabilities: Capabilities): ObjectSchema {
  const properties: Record<string, LanguageSchema> = {};
  for (const [alias, declared] of Object.entries(manifest.sources)) {
    const source = Object.hasOwn(capabilities.sources, declared.source)
      ? capabilities.sources[declared.source]
      : undefined;
    if (source) properties[alias] = source.result;
  }
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

/** @internal Not part of the published surface; `render()` reads it from the validator. */
export type CompiledBuild = {
  readonly catalogId: string;
  readonly kinds: ReadonlyMap<string, KindFacts>;
  /** The catalog's slot kind: its nodes are checked for unique names, and element JSON may not name it (spec §5). */
  readonly slotKind: string | undefined;
  readonly structure: CompiledStructure;
  /** The manifest's input schemas, plus a `data` schema built from each source's result. */
  readonly inputs: CompiledInputs;
  /** The same four schemas as documents, for template widgets to type their paths against. */
  readonly schemas: InputSchemas;
  /** The manifest's library pins; a template links its imported components through them (spec §7.3). */
  readonly dependencies: Manifest["dependencies"];
  /** The manifest's `initialState`, frozen: a bound surface's state when its caller gives none (spec §7.2). */
  readonly initialState: Json;
};
/** @internal */
export type InputSchemas = {
  readonly params: ObjectSchema;
  readonly state: ObjectSchema;
  readonly context: ObjectSchema;
  readonly data: ObjectSchema;
  /** One optional status per manifest action; templates type `actions` paths against it. */
  readonly actions: ObjectSchema;
};
/** @internal `render()` checks the four inputs against these before it runs the widget. */
export type CompiledInputs = {
  readonly params: SchemaCheck;
  readonly state: SchemaCheck;
  readonly context: SchemaCheck;
  readonly data: SchemaCheck;
  /** The host's action statuses, keyed by result key (spec §8). */
  readonly actions: SchemaCheck;
};
export type CompiledValidator = {
  readonly checkNode: SchemaCheck;
  readonly validateTree: TreeValidator;
};

/** @internal What a surface core needs to hold local state (spec §8, `setLocal`). */
export type LocalFacts = {
  readonly schema: ObjectSchema;
  /** The manifest's `initialLocal`, frozen; `{}` when it declares none. */
  readonly initial: Readonly<Record<string, Json>>;
  /** One check per declared local key, for the value a `setLocal` writes. */
  readonly checks: ReadonlyMap<string, SchemaCheck>;
};
/** @internal Each declared action's renderer-side flags, from the capabilities. */
export type ActionFacts = ReadonlyMap<
  string,
  Readonly<{
    confirm: boolean;
    irreversible: boolean;
    /** Whether the action's `args` declare a handle form, so `handleIntent` verifies its handles (spec §7.7 H4a). */
    handles: boolean;
  }>
>;
/** @internal What `checkOffered` matches an intent against. */
export type OfferedChecks = {
  readonly intent: SchemaCheck;
  readonly events: ReadonlyMap<string, ReadonlyMap<string, OfferedEvent>>;
};
/** @internal Everything a validator was compiled from that its callers read back. */
export type ValidatorFacts = {
  readonly build: CompiledBuild;
  readonly actions: ActionFacts;
  readonly local: LocalFacts;
  readonly offered: OfferedChecks;
  /** The resources this manifest's sources and actions name, in declaration order (spec §7.1). */
  readonly resources: ReadonlyMap<string, Resource>;
  /** Each kept collection's compiled `row` check and `maxPage`, which a surface checks a page against (spec §11). */
  readonly pages: ReadonlyMap<string, PageFacts>;
};
/** @internal What a page of one collection must fit. */
export type PageFacts = { readonly row: SchemaCheck; readonly maxPage: number };

/**
 * The facts behind each validator. A `WeakMap` keeps them off the public type, so no consumer can read or
 * replace them (forging an action's `confirm` flag or the offered-intent schema), and one lookup serves a
 * whole render rather than one per node.
 */
const table = new WeakMap<CompiledValidator, ValidatorFacts>();

/** @internal The message every caller gives for a validator this copy of the library did not compile. */
export const UNKNOWN_VALIDATOR = "Expected a validator compiled by this copy of `compileValidator`";

/** @internal The facts of a validator this copy compiled, or `undefined` for any other value. */
export function factsOf(validator: CompiledValidator): ValidatorFacts | undefined {
  return table.get(validator);
}

function known(validator: CompiledValidator): ValidatorFacts {
  const facts = table.get(validator);
  if (!facts) throw new LiveframeFailure([{ kind: "invalid-document", pointer: "", message: UNKNOWN_VALIDATOR }]);
  return facts;
}

/** @internal `render()`'s one-pass builder facts; throws `LiveframeFailure` for an unknown validator. */
export const buildFacts = (validator: CompiledValidator): CompiledBuild => known(validator).build;
/** @internal All of a validator's facts, which `render()` also records accepted trees under; throws like `buildFacts`. */
export const knownFacts = (validator: CompiledValidator): ValidatorFacts => known(validator);
/** @internal The renderer's action flags; throws `LiveframeFailure` for an unknown validator. */
export const actionFacts = (validator: CompiledValidator): ActionFacts => known(validator).actions;
/** @internal The manifest's local state; throws `LiveframeFailure` for an unknown validator. */
export const localFacts = (validator: CompiledValidator): LocalFacts => known(validator).local;

type NodeCheckSpec = {
  readonly fields: ReadonlySet<string>;
  readonly props: SchemaCheck;
  readonly style: SchemaCheck;
  readonly events: SchemaCheck;
  readonly variants: ReadonlySet<string>;
  readonly variantExpected: string;
  /** Checks a node's `when` and `bind` against this manifest's local state and the kind's props. */
  readonly bindings: BindingCheck;
  /** Checks a node's `keys` against its own events. */
  readonly keys: KeysCheck;
  /** Checks a node's `drag` and `drop` against its kind. */
  readonly drag: DragCheck;
};

/** The event-to-intent check for one kind; `events` is already bound to this call's manifest. */
function eventMapCheck(events: ReadonlyMap<string, SchemaCheck>, eventExpected: string): SchemaCheck {
  return (value, path, sink) => {
    if (!isRecord(value)) return reject(sink, path, "an event-to-intent object");
    let valid = true;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      const check = events.get(key);
      if (!check) valid = reject(sink, at("", key), eventExpected, "undeclared-event");
      else if (!field(check, value[key], sink, key)) valid = false;
      if (!valid && sink.errors.length >= sink.maxErrors) break;
    }
    return valid;
  };
}

/**
 * A node's interaction fields, each when present: its `when` and `bind` expressions, its `keys` shortcuts, and its
 * `drag` source and `drop` target.
 */
function browserFields(spec: NodeCheckSpec, node: Record<string, unknown>, sink: SchemaSink): boolean {
  let valid = true;
  if ((Object.hasOwn(node, "when") || Object.hasOwn(node, "bind")) && !spec.bindings(node, sink)) valid = false;
  if (Object.hasOwn(node, "keys") && !spec.keys(node, sink)) valid = false;
  if ((Object.hasOwn(node, "drag") || Object.hasOwn(node, "drop")) && !spec.drag(node, sink)) valid = false;
  return valid;
}

/** One kind's node check; the dispatcher has already checked the node object and its kind. */
function nodeCheck(spec: NodeCheckSpec): SchemaCheck {
  return (value, _path, sink) => {
    const node = value as Record<string, unknown>;
    let valid = closed(node, spec.fields, sink);
    if (!Object.hasOwn(node, "id") || typeof node.id !== "string" || node.id.length === 0)
      valid = reject(sink, "/id", "a non-empty key-path id");
    if (Object.hasOwn(node, "variant") && (typeof node.variant !== "string" || !spec.variants.has(node.variant)))
      valid = reject(sink, "/variant", spec.variantExpected);
    if (!field(spec.props, Object.hasOwn(node, "props") ? node.props : undefined, sink, "props")) valid = false;
    if (Object.hasOwn(node, "style") && !field(spec.style, node.style, sink, "style")) valid = false;
    if (Object.hasOwn(node, "events") && !field(spec.events, node.events, sink, "events")) valid = false;
    if (!browserFields(spec, node, sink)) valid = false;
    if (Object.hasOwn(node, "children") && !Array.isArray(node.children))
      valid = reject(sink, "/children", "an array of child nodes", INVALID_CHILDREN);
    return valid;
  };
}

/** Moves a node's failures to its tree path, attributing them to the node's own id. */
function rebaseErrors(sink: SchemaSink, start: number, path: string, node: unknown): void {
  for (let i = start; i < sink.errors.length; i++) {
    const error = sink.errors[i];
    if (error)
      sink.errors[i] = {
        ...error,
        pointer: path + error.pointer,
        ...(isRecord(node) && typeof node.id === "string"
          ? { nodeId: node.id }
          : sink.nodeId === undefined
            ? {}
            : { nodeId: sink.nodeId }),
      };
  }
}

const nodeFields = Object.keys(treeSchema.$defs.node.properties);
// Keep existing diagnostic order; the schema owns membership.
const fields = new Set(
  ["id", "kind", "variant", "props", "style", "events", "children"]
    .filter((name) => nodeFields.includes(name))
    .concat(nodeFields),
);

/** Catalog-level work: everything a validator needs that depends only on the catalog and capabilities. */
type CatalogKind = {
  /** Compiled once per catalog; `undefined` when the props hold a handle form, which needs the manifest's resources. */
  readonly props: SchemaCheck | undefined;
  readonly propsSchema: ObjectSchema;
  readonly style: SchemaCheck;
  readonly variants: ReadonlySet<string>;
  readonly variantExpected: string;
  readonly events: Definition["events"];
  readonly eventExpected: string;
  readonly keys: KeysCheck;
  readonly drag: DragCheck;
  readonly facts: KindFacts;
};
type CatalogWork = {
  readonly catalog: Catalog;
  readonly capabilities: Capabilities;
  readonly urlHosts: readonly string[] | undefined;
  readonly icons: ReadonlySet<string>;
  readonly structure: CompiledStructure;
  readonly kinds: ReadonlyMap<string, CatalogKind>;
  readonly offered: ReadonlyMap<string, ReadonlyMap<string, OfferedEvent>>;
};

/**
 * Catalog work kept per equal `(catalog, capabilities, urlHosts)`, least recently used evicted first. A lookup
 * is one keyed read, so the bound caps memory, not the cost of a miss.
 */
const MAX_CATALOGS = 64;
type CatalogEntry = {
  readonly catalog: string;
  readonly capabilities: string;
  readonly work: CatalogWork;
  /** The keys parsed back, kept after the first hit so later hits compare without parsing. */
  parsed?: { readonly catalog: unknown; readonly capabilities: unknown };
};
/** Keyed by both documents' text; `Map` order is use order, oldest first. */
const catalogs = new Map<string, CatalogEntry>();

/** @internal For tests only; counts catalog-level compiles, not the validators built from them. */
export function catalogCompileCount(): number {
  return catalogCompiles;
}
let catalogCompiles = 0;

/** The canonical key without the cost: equal JSON content always spells the same text. */
function key(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined; // A cycle or a BigInt: leave caching out of the failure path.
  }
}

/**
 * Catalog-level work, keyed by the text of the two documents: a stored string cannot be changed by
 * a later mutation of the caller's object, and re-reading it proves the hit is the content that
 * compiled. The entry holds no copy of the documents, so a first compile pays only the key. Two
 * equal documents whose keys were written in a different order miss and compile again.
 */
function catalogWork(catalog: unknown, capabilities: unknown, urlHosts: readonly string[] | undefined): CatalogWork {
  const catalogKey = key(catalog);
  const capabilitiesKey = key(capabilities);
  if (catalogKey === undefined || capabilitiesKey === undefined) return compileCatalog(catalog, capabilities, urlHosts);
  // JSON text never holds a raw newline, so the joined key names one triple. The host list is a checked,
  // frozen copy, so its text is the whole of it.
  const pair = `${catalogKey}\n${capabilitiesKey}\n${JSON.stringify(urlHosts ?? null)}`;
  const entry = catalogs.get(pair);
  if (entry) {
    entry.parsed ??= { catalog: JSON.parse(catalogKey), capabilities: JSON.parse(capabilitiesKey) };
    if (sameJson(entry.parsed.catalog, catalog) && sameJson(entry.parsed.capabilities, capabilities)) {
      catalogs.delete(pair);
      // The entry reads the documents of the call that compiled it; a caller may have changed them since.
      if (
        sameJson(entry.parsed.catalog, entry.work.catalog) &&
        sameJson(entry.parsed.capabilities, entry.work.capabilities)
      ) {
        catalogs.set(pair, entry);
        return entry.work;
      }
    }
  }
  const work = compileCatalog(catalog, capabilities, urlHosts);
  catalogCompiles++;
  catalogs.delete(pair);
  catalogs.set(pair, { catalog: catalogKey, capabilities: capabilitiesKey, work });
  if (catalogs.size > MAX_CATALOGS) catalogs.delete(catalogs.keys().next().value as string);
  return work;
}

/** Validate installed documents once, then compile specialised per-kind checks. */
export function compileValidator(options: CompileValidatorOptions): CompiledValidator {
  for (const name of ["catalog", "capabilities", "manifest"] as const) {
    const error = realmError(options[name], `/${name}`);
    if (error) throw new LiveframeFailure([error]);
  }
  const urlHosts = checkUrlHosts(options.urlHosts);
  const work = catalogWork(options.catalog, options.capabilities, urlHosts);
  const manifestResult = validateManifest(options.manifest, work);
  if (!manifestResult.ok) throw new LiveframeFailure(manifestResult.errors);
  return compile(work, manifestResult.value);
}

/**
 * @internal The `urlHosts` option checked as data and copied, so a later change by the caller cannot reach a
 * validator. Throws `LiveframeFailure` (`invalid-document` at `/urlHosts`) when it is malformed.
 */
export function checkUrlHosts(value: unknown): readonly string[] | undefined {
  if (value === undefined) return undefined;
  const problem = hostListProblem(value);
  if (problem !== undefined)
    throw new LiveframeFailure([
      {
        kind: "invalid-document",
        pointer: `/urlHosts${problem}`,
        message: problem
          ? "Expected a lowercase ASCII host or a *.suffix form"
          : `Expected an array of at most ${MAX_HOST_LIST} hosts`,
      },
    ]);
  const hosts = [...(value as string[])];
  return Object.freeze(hosts as string[]);
}

function compileCatalog(
  catalogDoc: unknown,
  capabilitiesDoc: unknown,
  urlHosts: readonly string[] | undefined,
): CatalogWork {
  const catalogResult = validateCatalog(catalogDoc);
  if (!catalogResult.ok) throw new LiveframeFailure(catalogResult.errors);
  const capabilitiesResult = validateCapabilities(capabilitiesDoc);
  if (!capabilitiesResult.ok) throw new LiveframeFailure(capabilitiesResult.errors);
  const { value: catalog } = catalogResult;
  const { value: capabilities } = capabilitiesResult;
  const styles = compileStyles(catalog.vocabulary);
  const structure = compileStructure(catalog);
  const icons = new Set(catalog.vocabulary.icons);
  const kinds = new Map<string, CatalogKind>();
  for (const definition of catalog.definitions) {
    const facts = kindFacts(definition, structure);
    const allowedStyles = new Map(definition.styleProps.map((prop) => [prop, styles.get(prop)]));
    const styleExpected = `a declared style prop: ${definition.styleProps.join(", ") || "none"}`;
    const style: SchemaCheck = (value, path, sink) => {
      if (!isRecord(value)) return reject(sink, path, "a style object");
      let valid = true;
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue;
        const check = allowedStyles.get(key as (typeof definition.styleProps)[number]);
        if (!check) valid = reject(sink, at("", key), styleExpected);
        else if (!field(check, value[key], sink, key)) valid = false;
        if (!valid && sink.errors.length >= sink.maxErrors) break;
      }
      return valid;
    };
    kinds.set(definition.kind, {
      props: handleForms(definition.props).length ? undefined : compileSchema(definition.props, urlHosts, icons),
      propsSchema: definition.props,
      style,
      variants: facts.variants,
      variantExpected: `one of: ${definition.variants.join(", ")}`,
      events: definition.events,
      eventExpected: `a declared event: ${Object.keys(definition.events).join(", ") || "none"}`,
      keys: compileKeys(definition.events),
      drag: compileDrag(definition),
      facts,
    });
  }
  const offered = new Map(
    catalog.definitions.map((definition) => [
      definition.kind,
      new Map(
        Object.entries(definition.events).map(([name, { carries, role }]) => [
          name,
          { carries, check: carriesCheck(carries), role },
        ]),
      ),
    ]),
  );
  return { catalog, capabilities, urlHosts, icons, structure, kinds, offered };
}

/** A row holds no handle (spec §7.1), so it compiles without the resource table. Empty when nothing is declared. */
function pageFacts(resources: ReadonlyMap<string, Resource>, urlHosts: readonly string[] | undefined) {
  const pages = new Map<string, PageFacts>();
  for (const [name, entry] of resources)
    if (entry.resource === "collection")
      pages.set(name, Object.freeze({ row: compileSchema(entry.row, urlHosts), maxPage: entry.maxPage }));
  return pages;
}

/**
 * The catalog's offered events, with each handle carry compiled against this manifest's kept resources (spec §5):
 * the same map when no event carries a handle.
 */
function offeredFor(offered: OfferedChecks["events"], resources: ResourceKinds): OfferedChecks["events"] {
  const carriesHandle = (events: ReadonlyMap<string, OfferedEvent>) =>
    [...events.values()].some(({ carries }) => typeof carries === "object" && "handle" in carries);
  if (![...offered.values()].some(carriesHandle)) return offered;
  return new Map(
    [...offered].map(([kind, events]) => [
      kind,
      carriesHandle(events)
        ? new Map(
            [...events].map(([name, event]) => [
              name,
              typeof event.carries === "object" && "handle" in event.carries
                ? { carries: event.carries, check: carriesCheck(event.carries, resources) }
                : event,
            ]),
          )
        : events,
    ]),
  );
}

function compile(work: CatalogWork, manifest: Manifest): CompiledValidator {
  const { catalog } = work;
  const intent = compileIntents(work.capabilities, manifest, work.urlHosts);
  // `validateManifest` has checked every name the manifest reaches, so the selection succeeds.
  const kept = capabilitiesFor(work.capabilities, manifest);
  const resources = kept.ok ? keptResources(kept.value) : new Map<string, Resource>();
  const resourceKinds: ResourceKinds = new Map([...resources].map(([name, entry]) => [name, entry.resource]));
  const kinds = new Map<string, SchemaCheck>();
  const facts = new Map<string, KindFacts>();
  for (const [kind, spec] of work.kinds) {
    const events = new Map<string, SchemaCheck>();
    for (const [name, event] of Object.entries(spec.events)) events.set(name, intent(event.carries));
    kinds.set(
      kind,
      nodeCheck({
        fields,
        props: spec.props ?? compileSchema(spec.propsSchema, work.urlHosts, work.icons, resourceKinds),
        style: spec.style,
        events: eventMapCheck(events, spec.eventExpected),
        variants: spec.variants,
        variantExpected: spec.variantExpected,
        bindings: compileBindings({
          local: manifest.local ?? NO_LOCAL,
          props: spec.propsSchema,
          refProps: spec.facts.refProps,
        }),
        keys: spec.keys,
        drag: spec.drag,
      }),
    );
    facts.set(kind, spec.facts);
  }
  const kindExpected = `a catalog kind: ${[...kinds.keys()].join(", ")}`;
  const checkNode: SchemaCheck = (node, path, sink) => {
    const start = sink.errors.length;
    let valid: boolean;
    if (!isRecord(node)) valid = reject(sink, "", "a UI node object");
    else {
      const check = Object.hasOwn(node, "kind") && typeof node.kind === "string" ? kinds.get(node.kind) : undefined;
      valid = check ? check(node, "", sink) : reject(sink, "/kind", kindExpected, UNKNOWN_COMPONENT);
    }
    if (!valid) rebaseErrors(sink, start, path, node);
    return valid;
  };
  const local = manifest.local ?? NO_LOCAL;
  const data = dataSchema(manifest, work.capabilities);
  const validatorFacts: ValidatorFacts = {
    build: {
      catalogId: catalog.catalogId,
      kinds: facts,
      slotKind: slotKindOf(catalog),
      dependencies: manifest.dependencies,
      initialState: frozenJsonCopy(manifest.initialState as Json),
      structure: work.structure,
      inputs: {
        params: compileSchema(manifest.params, work.urlHosts),
        state: compileSchema(manifest.state, work.urlHosts),
        context: compileSchema(manifest.context, work.urlHosts),
        data: compileSchema(data, work.urlHosts),
        actions: compileActions(manifest, work.capabilities),
      },
      schemas: {
        params: manifest.params,
        state: manifest.state,
        context: manifest.context,
        data,
        actions: actionsSchema(manifest, work.capabilities),
      },
    },
    actions: new Map(
      manifest.actions.map((name) => {
        const action = work.capabilities.actions[name];
        return [
          name,
          Object.freeze({
            confirm: action?.confirm === true,
            irreversible: action?.irreversible === true,
            handles: action !== undefined && handleForms(action.args).length > 0,
          }),
        ];
      }),
    ),
    local: {
      schema: local,
      initial: frozenJsonCopy((manifest.initialLocal ?? {}) as Json) as Readonly<Record<string, Json>>,
      checks: new Map(Object.entries(local.properties).map(([key, schema]) => [key, compileSchema(schema)])),
    },
    offered: { intent: intent("none"), events: offeredFor(work.offered, resourceKinds) },
    resources,
    pages: pageFacts(resources, work.urlHosts),
  };
  // The facts entry is also the key the walk records accepted trees under (spec §10).
  const validator: CompiledValidator = {
    checkNode,
    validateTree: compileTree(catalog, checkNode, work.structure, validatorFacts),
  };
  table.set(validator, validatorFacts);
  return validator;
}

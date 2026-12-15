import {
  addBoundMarker,
  DEFAULT_MAX_ERRORS,
  INVALID_CHILDREN,
  type LiveframeError,
  type Result,
  UNKNOWN_COMPONENT,
} from "../errors.ts";
import type { ObjectSchema } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { Manifest } from "../formats/manifest.ts";
import type { Json, NodeRef, TreeIntent, UiTree } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { arr, bool, type Infer, int, isRecord, type LanguageSchema, num, obj, str } from "../schema.ts";
import { type Template, validateBoundTemplate, validateTemplateShape } from "../template/document.ts";
import { EXPR_LIMITS } from "../template/expr.ts";
import { type ExpansionBudget, expandPart, renderTemplateAs, type TemplateRenderOptions } from "../template/render.ts";
import { buildFacts } from "../validate/compile.ts";
import { compileSchema } from "../validate/schema.ts";
import type { Expr } from "./bindings.ts";
import { Element } from "./element.ts";
import { ELEMENT_KEYS, mergeSections, Reject, rejectFragmentFields, rejectUnknownFields } from "./element-node.ts";
import { Fragment } from "./jsx-runtime.ts";
import { checkedInputs, type RenderOptions, renderPrepared } from "./render.ts";
import type { WidgetInputs } from "./types.ts";

/** JSON input for an ephemeral surface: an element tree with no ids, drawn from one catalog (spec §7.2). */
type ElementFor<C extends Catalog, D> = D extends Catalog["definitions"][number]
  ? {
      readonly kind: D["kind"];
      readonly key?: string | number;
      readonly variant?: D["variants"][number];
      readonly $anchor?: string;
      readonly props?: {
        readonly [K in keyof Infer<D["props"]>]: D extends { readonly refProps: readonly string[] }
          ? K extends D["refProps"][number]
            ? NodeRef
            : Infer<D["props"]>[K]
          : Infer<D["props"]>[K];
      };
      readonly style?: Readonly<Record<string, Json>>;
      readonly events?: { readonly [E in keyof D["events"]]?: TreeIntent };
      /** Draws the node only while this boolean expression holds (spec §8). */
      readonly when?: Expr;
      /** Browser-evaluated values for the kind's bindable props, never its reference props (spec §8). */
      readonly bind?: {
        readonly [K in Exclude<
          keyof Infer<D["props"]>,
          D extends { readonly refProps: readonly string[] } ? D["refProps"][number] : never
        >]?: Expr;
      };
      /** Marks the node the tree's focus moves to (spec §9); at most one per tree. */
      readonly focus?: boolean;
      readonly children?: readonly Elements<C>[];
    }
  : never;

export type Elements<C extends Catalog> =
  | ElementFor<C, C["definitions"][number]>
  | { readonly kind: "fragment"; readonly key?: string | number; readonly children: readonly Elements<C>[] };

const INPUT_DEPTH = 128;
const STATE_MAX_LENGTH = 4096;
const STATE_MAX_ITEMS = 256;
const STATE_MAX_PROPERTIES = 64;
const STATE_MAX_DEPTH = 16;
/** Bounded share of frozen `{ kind }` tags across calls; a hostile catalog cannot grow it without bound. */
const kindTags = new Map<string, Readonly<{ kind: string }>>();

function kindTag(kind: string): Readonly<{ kind: string }> {
  let tag = kindTags.get(kind);
  if (!tag) {
    tag = Object.freeze({ kind });
    if (kindTags.size < 256) kindTags.set(kind, tag);
  }
  return tag;
}

function elementProps(
  value: Record<string, unknown>,
  pointer: string,
  reject: Reject,
): Record<string, unknown> | undefined {
  const merged = mergeSections(value, pointer, reject);
  if (!merged) return undefined;
  if (Object.hasOwn(value, "$anchor")) merged.$anchor = value.$anchor;
  if (value.variant !== undefined) merged.variant = value.variant;
  for (const name of ["when", "bind", "keys", "drag", "drop", "focus"] as const)
    if (Object.hasOwn(value, name)) merged[name] = value[name];
  return merged;
}

function elementChildren(
  value: unknown,
  pointer: string,
  depth: number,
  ancestors: Set<object>,
  reject: Reject,
  pointers: WeakMap<Element, string>,
): Element[] | undefined {
  if (!Array.isArray(value)) {
    reject.at(pointer, "an array of elements", INVALID_CHILDREN);
    return undefined;
  }
  ancestors.add(value);
  const children: Element[] = [];
  for (const [index, child] of value.entries()) {
    const converted = convert(child, `${pointer}/${index}`, depth + 1, ancestors, reject, pointers);
    if (!converted) break;
    children.push(converted);
  }
  ancestors.delete(value);
  return reject.stopped ? undefined : children;
}

function convertFragment(
  value: Record<string, unknown>,
  pointer: string,
  depth: number,
  ancestors: Set<object>,
  reject: Reject,
  pointers: WeakMap<Element, string>,
): Element | undefined {
  rejectFragmentFields(value, pointer, reject);
  const children = elementChildren(value.children, at(pointer, "children"), depth, ancestors, reject, pointers);
  if (!children) return undefined;
  const element = new Element(Fragment, { children }, value.key, true);
  pointers.set(element, pointer);
  return element;
}

/** Converts element JSON to SDK elements, recording each element's input pointer for error reporting. */
function convert(
  value: unknown,
  pointer: string,
  depth: number,
  ancestors: Set<object>,
  reject: Reject,
  pointers: WeakMap<Element, string>,
): Element | undefined {
  if (reject.stopped) return undefined;
  if (!isRecord(value)) {
    reject.at(pointer, "an element object");
    return undefined;
  }
  if (depth >= INPUT_DEPTH) {
    reject.at(pointer, `element JSON nested at most ${INPUT_DEPTH} deep`);
    return undefined;
  }
  if (ancestors.has(value)) {
    reject.at(pointer, "acyclic element JSON");
    return undefined;
  }
  const head = elementHead(value, pointer, reject);
  if (!head) return undefined;
  const { kind, key } = head;
  if (kind === "fragment") return convertFragment(value, pointer, depth, ancestors, reject, pointers);

  const merged = elementProps(value, pointer, reject);
  if (!merged) return undefined;
  const children =
    value.children === undefined
      ? []
      : elementChildren(value.children, at(pointer, "children"), depth, ancestors, reject, pointers);
  if (!children) return undefined;
  if (children.length) merged.children = children;
  // The element is internal to this call and never escapes; freezing it would only add work.
  const element = new Element(kindTag(kind), merged, key, true);
  pointers.set(element, pointer);
  return element;
}

/** What every element object carries: no unknown fields, a catalog-shaped kind and a usable key. */
function elementHead(
  value: Record<string, unknown>,
  pointer: string,
  reject: Reject,
): { readonly kind: string; readonly key: unknown } | undefined {
  rejectUnknownFields(value, pointer, ELEMENT_KEYS, reject);
  const kind = value.kind;
  if (typeof kind !== "string" || kind.length === 0) {
    reject.at(pointer, "a nonempty catalog kind", UNKNOWN_COMPONENT);
    return undefined;
  }
  const key = value.key;
  if (key !== undefined && !(typeof key === "string" || (typeof key === "number" && Number.isFinite(key))))
    reject.at(at(pointer, "key"), "a string or finite number key");
  return { kind, key };
}

/**
 * Internal: converts one element object's own fields, leaving `children` to the caller, for a stream
 * that has seen everything but the children (`streamElements`). A fragment gives a fragment with no children.
 */
export function convertShell(
  value: Record<string, unknown>,
  pointer: string,
  reject: Reject,
  pointers: WeakMap<Element, string>,
): Element | undefined {
  const head = elementHead(value, pointer, reject);
  if (!head) return undefined;
  if (head.kind === "fragment") {
    rejectFragmentFields(value, pointer, reject);
    const fragment = new Element(Fragment, {}, head.key, true);
    pointers.set(fragment, pointer);
    return fragment;
  }
  const merged = elementProps(value, pointer, reject);
  if (!merged) return undefined;
  const element = new Element(kindTag(head.kind), merged, head.key, true);
  pointers.set(element, pointer);
  return element;
}

/** Internal: converts a whole element subtree that sits `depth` levels down, as `renderElements` does. */
export function convertElement(
  value: unknown,
  pointer: string,
  depth: number,
  reject: Reject,
  pointers: WeakMap<Element, string>,
): Element | undefined {
  return convert(value, pointer, depth, new Set<object>(), reject, pointers);
}

/**
 * Builds a `UiTree` from agent element JSON, with `render()`'s ids, validation, limits and error
 * kinds. Errors carry a JSON pointer into the input; `nodeId` is the derived key-path id.
 */
function prepareElements(input: unknown, maxErrors = DEFAULT_MAX_ERRORS) {
  const reject = new Reject(maxErrors);
  const pointers = new WeakMap<Element, string>();
  const root = convert(input, "", 1, new Set<object>(), reject, pointers);
  if (reject.stopped) addBoundMarker(reject.errors, "root");
  return { root, pointers, errors: reject.errors };
}

export function renderElements(input: unknown, options: RenderOptions): Result<UiTree> {
  const { root, pointers, errors } = prepareElements(input, options.maxErrors);
  if (errors.length || !root) return { ok: false, errors };
  return renderPrepared(root, options, pointers);
}

/** What a bound document reads: `data` as the host resolved it, and optionally `state` and `context`. */
export type BoundInputs = { readonly data: unknown; readonly state?: unknown; readonly context?: unknown };

/**
 * Renders a data-bound ephemeral surface (spec §7.2): one template node, without `$use`, whose expressions
 * read `data`, `state` and `context`. It runs through `renderTemplate` with the validator's manifest, so
 * `data` is checked against each source's result schema before expansion, and a read of a source the
 * manifest does not declare is `unknown-name`. Errors point into `input`. The library resolves nothing.
 */
export function renderBound(input: unknown, inputs: BoundInputs, options: TemplateRenderOptions): Result<UiTree> {
  const template = checkBound(input);
  if (!template.ok) return template;
  const rendered = renderTemplateAs(template.value, boundInputs(inputs, options), options, true);
  return rendered.ok ? rendered : { ok: false, errors: rendered.errors.map(unwrap) };
}

/** The inputs `renderBound` renders with: `state` defaults to the manifest's initial state. */
function boundInputs(inputs: BoundInputs, options: TemplateRenderOptions): WidgetInputs {
  const state = inputs.state === undefined ? buildFacts(options.validator).initialState : inputs.state;
  return { params: {}, data: inputs.data, state, context: inputs.context ?? {} } as WidgetInputs;
}

/**
 * Internal: expands a bound document one node at a time for `streamElements` (spec §7.2). The node at
 * `pointer` (a whole node, or a shell without `children`) becomes zero or more elements, whose source
 * pointers go into `pointers`, or the errors that stopped it, pointing into the bound text as
 * `renderBound`'s do. Undefined in place of the expander when the inputs or the step limit fail
 * `renderBound`'s checks, so nothing is drawn and `end()` reports them.
 */
export function boundExpander(
  inputs: BoundInputs,
  options: TemplateRenderOptions,
): ((node: unknown, pointer: string, pointers: WeakMap<Element, string>) => Result<readonly Element[]>) | undefined {
  const { steps = EXPR_LIMITS.steps, ...limits } = options.limits ?? {};
  if (!Number.isSafeInteger(steps) || steps < 1) return undefined;
  const { limits: given, libraries: _, ...rest } = options;
  const render: RenderOptions = given ? { ...rest, limits } : rest;
  const owned = checkedInputs(boundInputs(inputs, options) as Readonly<Record<string, unknown>>, render);
  if (!owned) return undefined;
  const budget: ExpansionBudget = { steps, nodes: 0 };
  return (node, pointer, pointers) => {
    const template = checkBound(node);
    if (!template.ok) return { ok: false, errors: template.errors.map((error) => moved(error, pointer)) };
    const local = new WeakMap<Element, string>();
    const expanded = expandPart(template.value, owned, options, budget, local);
    if (!expanded.ok) return { ok: false, errors: expanded.errors.map((error) => moved(unwrap(error), pointer)) };
    rebase(expanded.value, local, pointers, pointer);
    return expanded;
  };
}

/** An error relative to a node, moved to where the node sits in the bound text. */
function moved(error: LiveframeError, base: string): LiveframeError {
  return base ? { ...error, pointer: base + error.pointer } : error;
}

/** Moves template pointers (under `/root`) to where the node sits in the bound text. */
function rebase(
  elements: readonly unknown[],
  local: WeakMap<Element, string>,
  pointers: WeakMap<Element, string>,
  base: string,
): void {
  for (const element of elements) {
    if (!(element instanceof Element)) continue;
    const pointer = local.get(element);
    if (pointer !== undefined) pointers.set(element, base + pointer.slice(5));
    const { children } = element.props;
    if (Array.isArray(children)) rebase(children, local, pointers, base);
  }
}

// A frozen document that passed keeps one frozen wrapper, so `renderTemplate` compiles it once per validator.
const checked = new WeakMap<object, Template>();

/** Internal: wraps the node as a template with no components; checks the shape, and that it holds no `$use`. */
export function checkBound(input: unknown): Result<Template> {
  const frozen = typeof input === "object" && input !== null && Object.isFrozen(input);
  const known = frozen ? checked.get(input) : undefined;
  if (known) return { ok: true, value: known };
  const template = { format: "liveframe-template/1", root: input } as Template;
  const shape = validateTemplateShape(template);
  const errors = shape.ok ? usesIn(input, "") : shape.errors;
  if (errors.length) return { ok: false, errors: errors.map(unwrap) };
  if (frozen) checked.set(input, Object.freeze(template));
  return { ok: true, value: template };
}

/** Internal: validate the bound node and count guaranteed emissions without resolving data. */
export function checkBoundNodes(input: unknown, context: Parameters<typeof validateBoundTemplate>[1]): Result<number> {
  const template = checkBound(input);
  if (!template.ok) return { ok: false, errors: template.errors.slice(0, DEFAULT_MAX_ERRORS) };
  const checked = validateBoundTemplate(template.value, context);
  return checked.ok ? checked : { ok: false, errors: checked.errors.map(unwrap) };
}

/** A bound document has no components, so each `$use` in it is refused at its pointer. */
function usesIn(node: unknown, pointer: string): LiveframeError[] {
  if (!isRecord(node)) return [];
  if (Object.hasOwn(node, "$use"))
    return [
      { kind: "invalid-document", pointer: at(pointer, "$use"), message: "Expected no $use in a bound document" },
    ];
  const children = Array.isArray(node.children) ? node.children : [];
  return children.flatMap((child, i) => usesIn(child, at(at(pointer, "children"), i)));
}

/** Template errors point under `/root`; a bound document is that root. */
function unwrap(error: LiveframeError): LiveframeError {
  const { pointer } = error;
  if (pointer === "/root") return { ...error, pointer: "" };
  return pointer.startsWith("/root/") ? { ...error, pointer: pointer.slice(5) } : error;
}

function stateSchema(value: unknown, pointer: string, depth: number): LanguageSchema {
  if (value === null) throw new TypeError(`Expected JSON state at ${pointer}, not null`);
  if (typeof value === "string") return str({ maxLength: Math.max(STATE_MAX_LENGTH, value.length) });
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`Expected a finite number at ${pointer}`);
    return Number.isInteger(value) ? int() : num();
  }
  if (typeof value === "boolean") return bool();
  if (depth >= STATE_MAX_DEPTH) throw new TypeError(`State at ${pointer} nests deeper than ${STATE_MAX_DEPTH}`);
  if (Array.isArray(value)) {
    if (value.length > STATE_MAX_ITEMS)
      throw new TypeError(`Expected at most ${STATE_MAX_ITEMS} state items at ${pointer}`);
    const first = value[0];
    if (value.length === 0) return arr(str({ maxLength: 0 }), { maxItems: 0 });
    const items = stateSchema(first, at(pointer, 0), depth + 1);
    for (let i = 1; i < value.length; i++)
      if (JSON.stringify(stateSchema(value[i], at(pointer, i), depth + 1)) !== JSON.stringify(items))
        throw new TypeError(`Expected homogeneous state items at ${pointer}`);
    return arr(items, { maxItems: Math.max(STATE_MAX_ITEMS, value.length) });
  }
  if (!isRecord(value)) throw new TypeError(`Expected JSON state at ${pointer}`);
  const entries = Object.entries(value);
  if (entries.length > STATE_MAX_PROPERTIES)
    throw new TypeError(`Expected at most ${STATE_MAX_PROPERTIES} state properties at ${pointer}`);
  const properties: Record<string, LanguageSchema> = {};
  for (const [name, child] of entries) properties[name] = stateSchema(child, at(pointer, name), depth + 1);
  return obj(properties);
}

/**
 * A manifest an ephemeral surface validates against; `state` is its initial value (spec §7.2). `local`,
 * `initialLocal` and `sources` are the caller's (spec §7.2, §8): a document can never declare them.
 * `compileValidator` checks them as for every manifest, so a source the capabilities lack is refused there.
 */
export function ephemeralManifest({
  catalogId,
  actions,
  state = {},
  local,
  initialLocal,
  navigate,
  sources = {},
}: {
  readonly catalogId: string;
  readonly actions: readonly string[];
  readonly state?: Json;
  /** What a bound document may read under `data`, by alias; the host resolves each as the viewer. */
  readonly sources?: Manifest["sources"];
  readonly local?: ObjectSchema;
  readonly initialLocal?: Json;
  /** The document may navigate (spec §8): `compileValidator` then needs `capabilities.navigation`. */
  readonly navigate?: true;
}): Manifest {
  const initialState = state === undefined ? {} : state;
  if (!isRecord(initialState)) throw new TypeError("Expected a state object");
  if ((local === undefined) !== (initialLocal === undefined))
    throw new TypeError("Expected local and initialLocal together");
  if (local !== undefined) checkInitialLocal(local, initialLocal);
  return {
    format: "liveframe-manifest/1",
    id: "ephemeral",
    version: "0",
    catalogId,
    params: obj({}),
    state: stateSchema(initialState, "/state", 0) as ObjectSchema,
    context: obj({}),
    initialState,
    sources: { ...sources },
    actions: [...actions],
    ...(local === undefined ? {} : { local, initialLocal }),
    ...(navigate === true ? { navigate } : {}),
  };
}

/** `initialLocal` must satisfy `local`; a malformed `local` is left to `compileValidator`'s manifest check. */
function checkInitialLocal(local: ObjectSchema, initialLocal: unknown): void {
  if (!isRecord(initialLocal)) throw new TypeError("Expected an initialLocal object");
  let check: ReturnType<typeof compileSchema>;
  try {
    check = compileSchema(local);
  } catch {
    return;
  }
  const errors: LiveframeError[] = [];
  check(initialLocal, "/initialLocal", { errors, maxErrors: 1 });
  const error = errors[0];
  if (error) throw new TypeError(`Expected initialLocal to fit local at ${error.pointer}: ${error.message}`);
}

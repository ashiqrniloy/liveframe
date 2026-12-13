// `renderTemplate` (spec §7.6): a template is compiled once to closures, run
// over the checked inputs to SDK elements, and those go through the SDK's one build-and-validate
// pass. Nothing here builds a tree node, assigns an id or checks a prop: `render()` owns those rules.
import { addBoundMarker, DEFAULT_MAX_ERRORS, type LiveframeError, type Result } from "../errors.ts";
import { documentChecks } from "../formats/capabilities.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { UiTree } from "../formats/tree.ts";
import { at } from "../internal.ts";
import { isRecord } from "../schema.ts";
import { Element } from "../sdk/element.ts";
import { isPrototypeName } from "../sdk/element-node.ts";
import { Fragment } from "../sdk/jsx-runtime.ts";
import { type RenderLimits, type RenderOptions, renderExpansion } from "../sdk/render.ts";
import type { WidgetInputs } from "../sdk/types.ts";
import { EMBED } from "../validate/bindings.ts";
import { buildFacts, type CompiledValidator, type InputSchemas } from "../validate/compile.ts";
import { encodeSegment } from "../validate/structure.ts";
import { DEFAULT_LIMITS } from "../validate/tree.ts";
import { TEMPLATE_LIMITS, type Template, validateTemplateShape } from "./document.ts";
import { fail, tick } from "./expr/types.ts";
import {
  absent,
  analyzeExpression,
  analyzeOperand,
  EXPR_LIMITS,
  ExprFailure,
  type Fn,
  type Frame,
  itemsOf,
} from "./expr.ts";
import { linkTemplate, type Origin, relocate } from "./link.ts";
import {
  assume,
  bindName,
  componentScope,
  DYNAMIC,
  type ExprType,
  nameProblem,
  narrowedBy,
  newBudget,
  rootScope,
  type Scope,
  typeOf,
} from "./scope.ts";

export type TemplateLimits = RenderLimits & { readonly steps?: number };
export type TemplateRenderOptions = Omit<RenderOptions, "limits"> & {
  readonly limits?: TemplateLimits;
  /**
   * The template libraries the validator's manifest pins (spec §7.3), as `loadPlacement` returns them.
   * Each is matched by `(id, version)` and must have the pinned hash. Ignored by a template that uses none.
   */
  readonly libraries?: readonly WidgetPackage[];
};

type Raw = Record<string, unknown>;

/** What one run collects: errors up to the bound, and the key path of the element being built. */
type Run = {
  readonly pointers: WeakMap<Element, string>;
  readonly errors: LiveframeError[];
  readonly maxErrors: number;
  readonly maxNodes: number;
  nodes: number;
  /** Id segments of the enclosing elements, root first. */
  readonly path: string[];
  stopped: boolean;
  bounded: boolean;
};

/** Appends the elements one template node expands to; `key` replaces the node's own key (`$each`, `$use`). */
type Emitter = (run: Run, frame: Frame, out: Element[], key?: unknown) => void;

type Component = {
  /** Parameter slots, in declaration order: a scope numbers its first names from 0. */
  readonly params: readonly string[];
  size: number;
  emit: Emitter;
};

type Compiled = {
  readonly root: Emitter;
  readonly size: number;
  /** Imported components by linked name, so a render error inside one is reported at the dependent's `$use`. */
  readonly origins: ReadonlyMap<string, Origin>;
};

const NOTHING: Emitter = () => {};
/** `rootScope` numbers its roots from 0 in this order, and `expand` fills the frame the same way. */
const ROOTS = ["params", "state", "data", "context", "actions"] as const;

function nodeId(path: readonly string[]): string {
  let id = "root";
  for (let i = 1; i < path.length; i++) id += `/${encodeSegment(path[i] as string)}`;
  return id;
}

function report(run: Run, error: LiveframeError): void {
  if (run.stopped) return;
  run.errors.push(run.path.length && !error.nodeId ? { ...error, nodeId: nodeId(run.path) } : error);
  if (error.kind === "limit-exceeded") run.stopped = true;
  if (run.errors.length >= run.maxErrors) run.stopped = run.bounded = true;
}

/** An emitter that records an expression failure at its node and carries on with the siblings. */
function guarded(emit: Emitter): Emitter {
  return (run, frame, out, key) => {
    if (run.stopped) return;
    const depth = run.path.length;
    const emitted = out.length;
    try {
      emit(run, frame, out, key);
    } catch (thrown) {
      if (!(thrown instanceof ExprFailure)) throw thrown;
      run.path.length = depth;
      out.length = emitted;
      report(run, thrown.error);
    }
  };
}

/** Deepest nesting an expression is searched for `$embed`; tree expressions are shallower (16). */
const EMBED_DEPTH = 17;

function hasEmbed(value: unknown, depth: number): boolean {
  if (depth > EMBED_DEPTH || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((member) => hasEmbed(member, depth + 1));
  return Object.hasOwn(value, EMBED) || Object.values(value).some((member) => hasEmbed(member, depth + 1));
}

function failure(pointer: string, expected: string, message = `Expected ${expected}`): never {
  throw new ExprFailure({ kind: "invalid-prop", pointer, expected, message });
}

/**
 * Compiles a template against the validator's input schemas, with the scope rules of `validateTemplate`
 * and its type inference: the same analysis that passed at install, so a template that does not fit this
 * validator's manifest fails here with the install errors rather than at some later value.
 */
class Compiler {
  readonly c = documentChecks();
  readonly components = new Map<string, Component>();
  /** For each component (and "" for the widget), the components it uses and where. */
  readonly uses = new Map<string, Map<string, string>>();
  owner = "";
  budget = newBudget();

  constructor(
    readonly template: Template,
    readonly schemas: InputSchemas,
  ) {}

  reject(pointer: string, expected: string, kind: LiveframeError["kind"] = "invalid-document"): void {
    this.c.reject(pointer, `Expected ${expected}`, kind, expected);
  }

  run(): Result<Compiled> {
    const declared = Object.hasOwn(this.template, "components") ? (this.template.components ?? {}) : {};
    for (const [name, component] of Object.entries(declared))
      this.components.set(name, { params: Object.keys(component.params.properties), size: 0, emit: NOTHING });
    for (const [name, component] of Object.entries(declared)) {
      this.owner = name;
      this.budget = newBudget();
      const scope = componentScope(component.params, this.budget);
      const emit = this.node(component.root as Raw, at(at("/components", name), "root"), scope, 1);
      Object.assign(this.components.get(name) as Component, { emit, size: this.budget.slots });
    }
    this.owner = "";
    this.budget = newBudget();
    const scope = rootScope(Object.fromEntries(ROOTS.map((name) => [name, this.schemas[name]])), this.budget);
    const root = this.node(this.template.root as Raw, "/root", scope, 1);
    this.checkGraph();
    if (this.c.errors.length) return { ok: false, errors: this.c.errors };
    return { ok: true, value: { root, size: this.budget.slots, origins: new Map() } };
  }

  /** The component graph is acyclic and shallow, so expansion cannot recurse without end. */
  checkGraph(): void {
    const heights = new Map<string, number>();
    const height = (owner: string): number => {
      heights.set(owner, -1);
      let tallest = 0;
      for (const [callee, pointer] of this.uses.get(owner) ?? []) {
        const known = heights.get(callee);
        if (known === -1) {
          this.reject(pointer, "an acyclic component graph");
          continue;
        }
        const below = known ?? height(callee);
        if (below + 1 > TEMPLATE_LIMITS.useDepth)
          this.reject(pointer, `components used at most ${TEMPLATE_LIMITS.useDepth} deep`, "limit-exceeded");
        tallest = Math.max(tallest, below + 1);
      }
      heights.set(owner, tallest);
      return tallest;
    };
    for (const owner of ["", ...this.components.keys()]) if (!heights.has(owner)) height(owner);
  }

  expr(value: unknown, scope: Scope, pointer: string): Fn {
    return analyzeExpression(value, scope, pointer, this.c).run;
  }

  /** A drag source with its `value` rendered; an absent value leaves the node without one. */
  drag(drag: Raw, scope: Scope, pointer: string): Fn {
    const value = this.expr(drag.value, scope, at(pointer, "value"));
    const { type } = drag;
    return (frame) => {
      const rendered = value(frame);
      return rendered === absent ? absent : { type, value: rendered };
    };
  }

  operand(value: unknown, kind: "bool" | "arr", scope: Scope, pointer: string): Fn {
    return analyzeOperand(value, kind, scope, pointer, this.c).run;
  }

  /** Binds `name` to a value of `type`; returns the new scope and the name's slot. */
  bind(scope: Scope, name: unknown, type: ExprType, pointer: string): { scope: Scope; slot: number } {
    const problem = nameProblem(name, scope);
    if (problem) this.reject(pointer, problem);
    const next = problem ? scope : bindName(scope, name as string, type);
    return { scope: next, slot: next.names.get(name as string)?.slot ?? 0 };
  }

  /** `$let`, then `$if`, then `$each`, then the body: `$let` cannot see `$each` names (spec §7.6). */
  node(node: Raw, pointer: string, outer: Scope, depth: number): Emitter {
    if (depth > TEMPLATE_LIMITS.nesting) {
      this.reject(pointer, `nodes nested at most ${TEMPLATE_LIMITS.nesting} deep`, "limit-exceeded");
      return NOTHING;
    }
    let scope = outer;
    const lets: { slot: number; fn: Fn }[] = [];
    if (Array.isArray(node.$let))
      for (const [i, entry] of (node.$let as Raw[]).entries()) {
        const where = at(at(pointer, "$let"), i);
        const value = analyzeExpression(entry.value, scope, at(where, "value"), this.c);
        const bound = this.bind(scope, entry.as, value.type, at(where, "as"));
        scope = bound.scope;
        lets.push({ slot: bound.slot, fn: value.run });
      }
    const test = Object.hasOwn(node, "$if") ? this.operand(node.$if, "bool", scope, at(pointer, "$if")) : undefined;
    if (test) scope = assume(scope, narrowedBy(node.$if));
    let each: { list: Fn; item: number; index: number; key: Fn } | undefined;
    if (isRecord(node.$each)) {
      const spec = node.$each;
      const where = at(pointer, "$each");
      const source = analyzeOperand(spec.in, "arr", scope, at(where, "in"), this.c);
      const items = itemsOf(source.type);
      const item = this.bind(scope, spec.as, items ? typeOf(items) : DYNAMIC, at(where, "as"));
      scope = item.scope;
      let index = -1;
      if (Object.hasOwn(spec, "index")) {
        const bound = this.bind(scope, spec.index, typeOf({ type: "integer", minimum: 0 }), at(where, "index"));
        scope = bound.scope;
        index = bound.slot;
      }
      each = { list: source.run, item: item.slot, index, key: this.expr(spec.key, scope, at(where, "key")) };
    }
    const ownKey = Object.hasOwn(node, "key") ? this.expr(node.key, scope, at(pointer, "key")) : undefined;
    const body = Object.hasOwn(node, "$use")
      ? this.use(node, pointer, scope, ownKey)
      : this.element(node, pointer, scope, depth, ownKey);

    return guarded((run, frame, out, over) => {
      for (const entry of lets) frame.slots[entry.slot] = entry.fn(frame);
      if (test && test(frame) !== true) return;
      if (!each) return body(run, frame, out, over);
      const items = each.list(frame) as readonly unknown[];
      for (let i = 0; i < items.length && !run.stopped; i++) {
        frame.slots[each.item] = items[i];
        if (each.index >= 0) frame.slots[each.index] = i;
        const key = each.key(frame);
        body(run, frame, out, key === absent ? undefined : key);
      }
    });
  }

  /** A `$use` node: its `with` evaluates in this frame and fills the component's own. */
  use(node: Raw, pointer: string, scope: Scope, ownKey: Fn | undefined): Emitter {
    const name = node.$use as string;
    const component = this.components.get(name);
    if (!component) {
      this.reject(
        at(pointer, "$use"),
        `a declared component: ${[...this.components.keys()].join(", ") || "none"}`,
        "unknown-name",
      );
      return NOTHING;
    }
    const edges = this.uses.get(this.owner) ?? new Map<string, string>();
    this.uses.set(this.owner, edges);
    if (!edges.has(name)) edges.set(name, at(pointer, "$use"));
    const given = isRecord(node.with) ? node.with : {};
    const values: Fn[] = [];
    for (const key of Object.keys(given))
      if (!component.params.includes(key))
        this.reject(
          at(at(pointer, "with"), key),
          `a param of ${name}: ${component.params.join(", ") || "none"}`,
          "unknown-name",
        );
    for (const param of component.params) {
      const where = at(at(pointer, "with"), param);
      values.push(Object.hasOwn(given, param) ? this.expr(given[param], scope, where) : () => absent);
    }
    return (run, frame, out, over) => {
      tick(frame, pointer);
      const inner: Frame = { slots: new Array<unknown>(component.size), steps: frame.steps };
      for (let i = 0; i < values.length; i++) inner.slots[i] = (values[i] as Fn)(frame);
      const key = over ?? (ownKey ? ownKey(frame) : undefined);
      inner.steps = frame.steps;
      try {
        component.emit(run, inner, out, key === absent ? undefined : key);
      } finally {
        frame.steps = inner.steps;
      }
    };
  }

  element(node: Raw, pointer: string, scope: Scope, depth: number, ownKey: Fn | undefined): Emitter {
    const kind = node.kind as string;
    const kids = this.children(node, pointer, scope, depth);
    const enter = (run: Run, frame: Frame) => {
      tick(frame, pointer);
      if (++run.nodes > run.maxNodes) {
        const expected = `at most ${run.maxNodes} nodes`;
        fail(pointer, `Expected ${expected}`, "limit-exceeded", expected);
      }
    };
    const keyOf = (frame: Frame, over: unknown): unknown => {
      if (over !== undefined) return over;
      const key = ownKey?.(frame);
      return key === absent ? undefined : key;
    };
    if (kind === "fragment")
      return (run, frame, out, over) => {
        enter(run, frame);
        const key = keyOf(frame, over);
        if (key !== undefined) run.path.push(String(key));
        const children: Element[] = [];
        for (const child of kids) {
          child(run, frame, children);
          if (run.stopped) break;
        }
        if (key !== undefined) run.path.pop();
        if (run.stopped) return;
        const element = new Element(Fragment, { children }, key, true);
        run.pointers.set(element, pointer);
        out.push(element);
      };

    const tag = Object.freeze({ kind });
    const props: (readonly [string, Fn])[] = [];
    const fixed: (readonly [string, unknown])[] = [];
    if (typeof node.variant === "string") fixed.push(["variant", node.variant]);
    if (typeof node.$anchor === "string") fixed.push(["$anchor", node.$anchor]);
    // Shortcuts are literal data, never a template value: `render()` checks them as any tree's (spec §7.6).
    if (Object.hasOwn(node, "keys")) fixed.push(["keys", node.keys]);
    // So is a drop target; a drag source's `value` is a template value, so each row of a list offers its own (spec §9).
    if (Object.hasOwn(node, "drop")) fixed.push(["drop", node.drop]);
    if (isRecord(node.drag)) props.push(["drag", this.drag(node.drag, scope, at(pointer, "drag"))]);
    for (const section of ["props", "style", "events"] as const) {
      const members = isRecord(node[section]) ? node[section] : {};
      for (const [name, value] of Object.entries(members)) {
        const place = at(at(pointer, section), name);
        if (isPrototypeName(name)) this.reject(place, `no ${name} in ${section}`, "invalid-prop");
        else
          props.push([
            name,
            section === "events" ? this.intent(value as Raw, scope, place) : this.expr(value, scope, place),
          ]);
      }
    }
    if (Object.hasOwn(node, "focus")) props.push(["focus", this.expr(node.focus, scope, at(pointer, "focus"))]);

    // `when` and `bind` are tree expressions, copied verbatim but for each `$embed`, which becomes a literal (spec §7.6).
    const expressions: (readonly [string, Fn])[] = [];
    for (const field of ["when", "bind"])
      if (Object.hasOwn(node, field))
        expressions.push([field, this.embedded(node[field], scope, at(pointer, field), 0)]);

    return (run, frame, out, over) => {
      enter(run, frame);
      const key = keyOf(frame, over);
      const record: Record<string, unknown> = {};
      for (const [name, value] of fixed) record[name] = value;
      for (const [name, fn] of props) {
        const value = fn(frame);
        if (value !== absent) record[name] = value;
      }
      for (const [name, fn] of expressions) record[name] = fn(frame);
      run.path.push(key === undefined ? kind : String(key));
      const children: Element[] = [];
      for (const child of kids) {
        child(run, frame, children);
        if (run.stopped) break;
      }
      run.path.pop();
      if (run.stopped) return;
      if (children.length) record.children = children;
      const element = new Element(tag, record, key, true);
      run.pointers.set(element, pointer);
      out.push(element);
    };
  }

  /** A tree expression with each `{ "$embed": Expr }` replaced by that template value, as a literal. */
  embedded(raw: unknown, scope: Scope, pointer: string, depth: number): Fn {
    if (!hasEmbed(raw, depth)) return () => raw;
    if (Array.isArray(raw)) {
      const parts = raw.map((member, i) => this.embedded(member, scope, at(pointer, i), depth + 1));
      return (frame) => parts.map((part) => part(frame));
    }
    const record = raw as Raw;
    const keys = Object.keys(record);
    if (keys.length === 1 && keys[0] === EMBED) {
      const where = at(pointer, EMBED);
      const value = this.expr(record[EMBED], scope, where);
      return (frame) => {
        const v = value(frame);
        if (v === absent) failure(where, "a value", "An $embed value is absent");
        return { $lit: v };
      };
    }
    const members = keys.map((key) => [key, this.embedded(record[key], scope, at(pointer, key), depth + 1)] as const);
    return (frame) => Object.fromEntries(members.map(([key, part]) => [key, part(frame)]));
  }

  children(node: Raw, pointer: string, scope: Scope, depth: number): Emitter[] {
    if (!Array.isArray(node.children)) return [];
    return node.children.map((child, i) => this.node(child as Raw, at(at(pointer, "children"), i), scope, depth + 1));
  }

  /** Compiles an intent's optional `local` writes, evaluating each `value` expression during expansion. */
  localWrites(intent: Raw, scope: Scope, pointer: string): ((frame: Frame) => Record<string, unknown>[]) | undefined {
    if (!Object.hasOwn(intent, "local") || !Array.isArray(intent.local)) return undefined;
    const writesPointer = at(pointer, "local");
    const entries = intent.local.map((raw, i) => {
      const entry = raw as Raw;
      const key = entry.key as string;
      const fixed = {
        ...(entry.until === "revision" ? { until: "revision" as const } : {}),
        ...(Object.hasOwn(entry, "op") ? { op: entry.op } : {}),
      };
      const valuePointer = at(at(writesPointer, i), "value");
      const fn = Object.hasOwn(entry, "value") ? this.expr(entry.value, scope, valuePointer) : undefined;
      return { key, fixed, valuePointer, fn };
    });
    return (frame) =>
      entries.map((item) => {
        if (!item.fn) return { key: item.key, ...item.fixed };
        const v = item.fn(frame);
        if (v === absent) failure(item.valuePointer, "a value", "A local write value is absent");
        return { key: item.key, value: v, ...item.fixed };
      });
  }

  /** An intent whose `value` and `args` members are expressions; its other fields are static. */
  intent(intent: Raw, scope: Scope, pointer: string): Fn {
    if (intent.type === "navigate") {
      const where = at(pointer, "to");
      const to = this.expr(intent.to, scope, where);
      return (frame) => {
        const v = to(frame);
        if (v === absent) failure(where, "a navigation target", "A navigate target is absent");
        return { type: "navigate", to: v };
      };
    }
    if (intent.type === "setState" || intent.type === "setLocal") {
      const { type } = intent;
      const key = intent.key as string;
      const localFn = type === "setState" ? this.localWrites(intent, scope, pointer) : undefined;
      const fromLocal =
        type === "setState" && typeof intent.fromLocal === "string" ? { fromLocal: intent.fromLocal } : {};
      const op = type === "setLocal" && Object.hasOwn(intent, "op") ? { op: intent.op } : {};
      if (!Object.hasOwn(intent, "value")) {
        return localFn
          ? (frame) => ({ type, key, ...fromLocal, local: localFn(frame) })
          : () => ({ type, key, ...fromLocal, ...op });
      }
      const value = this.expr(intent.value, scope, at(pointer, "value"));
      const where = at(pointer, "value");
      return (frame) => {
        const v = value(frame);
        if (v === absent) failure(where, "a value", "A setState value is absent");
        return localFn ? { type, key, value: v, local: localFn(frame) } : { type, key, value: v, ...op };
      };
    }
    const args = isRecord(intent.args) ? intent.args : {};
    const members = Object.entries(args).map(
      ([name, value]) => [name, this.expr(value, scope, at(at(pointer, "args"), name))] as const,
    );
    const base: Record<string, unknown> = { type: "action", name: intent.name };
    const where = at(pointer, "resultKey");
    const resultKey = Object.hasOwn(intent, "resultKey") ? this.expr(intent.resultKey, scope, where) : undefined;
    const localFn = this.localWrites(intent, scope, pointer);
    return (frame) => {
      const record: Record<string, unknown> = {};
      for (const [name, fn] of members) {
        const v = fn(frame);
        if (v !== absent) record[name] = v;
      }
      const built: Record<string, unknown> = { ...base, args: record };
      if (Object.hasOwn(intent, "bind")) built.bind = intent.bind;
      if (intent.bindAll === true) built.bindAll = true;
      if (resultKey) {
        const v = resultKey(frame);
        if (v === absent) failure(where, "a result key", "A resultKey is absent");
        built.resultKey = v;
      }
      if (localFn) built.local = localFn(frame);
      if (isRecord(intent.fromLocal)) built.fromLocal = intent.fromLocal;
      return built;
    };
  }
}

// A frozen template compiles once per validator; an unfrozen one could change under the cache.
const cache = new WeakMap<object, WeakMap<CompiledValidator, Result<Compiled>>>();

/**
 * The validator's pins choose each library, so once linking succeeds the result depends on the template
 * and the validator only; a link failure (a library not supplied) is not cached.
 */
function compile(
  template: Template,
  validator: CompiledValidator,
  libraries: readonly WidgetPackage[] | undefined,
): Result<Compiled> {
  const frozen = typeof template === "object" && template !== null && Object.isFrozen(template);
  const cached = frozen ? cache.get(template)?.get(validator) : undefined;
  if (cached) return cached;
  const shape = validateTemplateShape(template);
  if (!shape.ok) return shape;
  const facts = buildFacts(validator);
  const supplied = new Map((libraries ?? []).map((lib) => [`${lib.manifest.id}@${lib.manifest.version}`, lib]));
  const linked = linkTemplate(shape.value, facts.dependencies, supplied);
  if (!linked.ok) return linked;
  const { origins } = linked.value;
  const run = new Compiler(linked.value.template, facts.schemas).run();
  const compiled: Result<Compiled> = run.ok
    ? { ok: true, value: { ...run.value, origins } }
    : { ok: false, errors: relocate(run.errors, origins) };
  if (frozen) {
    const byValidator = cache.get(template) ?? new WeakMap<CompiledValidator, Result<Compiled>>();
    cache.set(template, byValidator);
    byValidator.set(validator, compiled);
  }
  return compiled;
}

/** @internal The steps left and the template nodes emitted, shared by the expansions of one bound stream. */
export type ExpansionBudget = { steps: number; nodes: number };

/** Runs the compiled root over the inputs, spending from `budget`; the elements and the run's errors. */
function emitRoot(
  compiled: Compiled,
  owned: Readonly<Record<string, unknown>>,
  budget: ExpansionBudget,
  maxNodes: number,
  pointers: WeakMap<Element, string>,
  maxErrors: number,
): { readonly run: Run; readonly out: Element[] } {
  const run: Run = {
    pointers,
    errors: [],
    maxErrors,
    maxNodes,
    nodes: budget.nodes,
    path: [],
    stopped: false,
    bounded: false,
  };
  const frame: Frame = { slots: new Array<unknown>(compiled.size), steps: budget.steps };
  ROOTS.forEach((name, slot) => {
    frame.slots[slot] = owned[name];
  });
  const out: Element[] = [];
  compiled.root(run, frame, out);
  budget.steps = frame.steps;
  budget.nodes = run.nodes;
  if (run.bounded) addBoundMarker(run.errors, run.errors.at(-1)?.nodeId ?? "root");
  return { run, out };
}

function expand(
  compiled: Compiled,
  owned: Readonly<Record<string, unknown>>,
  steps: number,
  maxNodes: number,
  pointers: WeakMap<Element, string>,
  maxErrors: number,
): Element | readonly LiveframeError[] {
  const { run, out } = emitRoot(compiled, owned, { steps, nodes: 0 }, maxNodes, pointers, maxErrors);
  if (!run.errors.length && out.length !== 1)
    report(run, {
      kind: "invalid-children",
      pointer: "/root",
      expected: "exactly one root element",
      message: "Expected exactly one root element",
    });
  return run.errors.length ? run.errors : (out[0] as Element);
}

/**
 * @internal One node of a bound document for `streamElements` (spec §7.2): `template.root` expanded in
 * the root scope over inputs `renderExpansion` already checked, into zero or more elements. The steps
 * and nodes come from `budget`, so the nodes of one stream stop where one render of them would.
 */
export function expandPart(
  template: Template,
  owned: Readonly<Record<string, unknown>>,
  options: TemplateRenderOptions,
  budget: ExpansionBudget,
  pointers: WeakMap<Element, string>,
): Result<readonly Element[]> {
  const compiled = compile(template, options.validator, undefined);
  if (!compiled.ok) return compiled;
  const maxNodes = options.limits?.nodes ?? DEFAULT_LIMITS.nodes;
  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  const { run, out } = emitRoot(compiled.value, owned, budget, maxNodes, pointers, maxErrors);
  return run.errors.length ? { ok: false, errors: run.errors } : { ok: true, value: out };
}

/**
 * Runs a template over its inputs and returns the validated tree: the same ids, limits and error
 * kinds as `render()`. Errors point at their place in the template.
 */
export function renderTemplate(
  template: Template,
  inputs: WidgetInputs,
  options: TemplateRenderOptions,
): Result<UiTree> {
  return renderTemplateAs(template, inputs, options, false);
}

/** @internal `renderTemplate`; `ephemeral` builds an agent surface, which may not name the slot kind (spec §7.2). */
export function renderTemplateAs(
  template: Template,
  inputs: WidgetInputs,
  options: TemplateRenderOptions,
  ephemeral: boolean,
): Result<UiTree> {
  const { steps = EXPR_LIMITS.steps, ...limits } = options.limits ?? {};
  if (!Number.isSafeInteger(steps) || steps < 1)
    return {
      ok: false,
      errors: [
        {
          kind: "invalid-prop",
          pointer: "",
          nodeId: "root",
          expected: "limits.steps to be a positive safe integer",
          message: "Expected limits.steps to be a positive safe integer",
        },
      ],
    };
  const compiled = compile(template, options.validator, options.libraries);
  if (!compiled.ok) return compiled;
  const pointers = new WeakMap<Element, string>();
  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  const { limits: given, libraries: _, ...rest } = options;
  const render: RenderOptions = given ? { ...rest, limits } : rest;
  const { origins } = compiled.value;
  const rendered = renderExpansion(
    (owned) => expand(compiled.value, owned, steps, limits.nodes ?? DEFAULT_LIMITS.nodes, pointers, maxErrors),
    inputs as Readonly<Record<string, unknown>>,
    render,
    pointers,
    ephemeral,
  );
  return rendered.ok || !origins.size ? rendered : { ok: false, errors: relocate(rendered.errors, origins) };
}

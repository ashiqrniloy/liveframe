import { addBoundMarker, DEFAULT_MAX_ERRORS, INVALID_CHILDREN, type LiveframeError, type Result } from "../errors.ts";
import { at, isRecord } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import { validateJson } from "../formats/json.ts";
import { treeSchema, type UiTree } from "../formats/tree.ts";
import { realmError } from "../internal.ts";
import { str } from "../schema.ts";
import {
  type Accepted,
  RELEASED,
  type RecordedDrag,
  type RecordedDrop,
  type RecordedShortcut,
  type RecordedSlot,
  recordAccepted,
  recordOf,
} from "./accepted.ts";
import { isGated } from "./bindings.ts";
import { CONTAINER_BYTES, memberBytes, SEPARATOR_BYTES } from "./bytes.ts";
import { closed, field } from "./checks.ts";
import { checkPayloads as checkTreePayloads, type DropCarries, dragEntry, dropEntry, dropEvents } from "./drag.ts";
import { checkShortcuts as checkTreeShortcuts, shortcutEntries } from "./keys.ts";
import { compileSchema, type SchemaCheck, type SchemaSink } from "./schema.ts";
import { checkSlots as checkTreeSlots, slotKindOf } from "./slots.ts";
import {
  type CompiledStructure,
  compileStructure,
  type JsonWalk,
  isKeyPath,
  newTally,
  type StructureSink,
  tallyKind,
  walkJson,
} from "./structure.ts";

export type ValidateTreeOptions = {
  readonly limits?: { readonly nodes?: number; readonly depth?: number; readonly bytes?: number };
  readonly maxErrors?: number;
};
export type TreeValidator = (tree: unknown, options?: ValidateTreeOptions) => Result<UiTree>;

/** The tree budget every surface starts from (spec §10). */
export const DEFAULT_LIMITS = { nodes: 5000, depth: 64, bytes: 1024 * 1024 } as const;

const treeFields = new Set(Object.keys(treeSchema.properties));
type Mode = "tree" | "node" | "children" | "json";

/**
 * @internal Asked before the walk enters a node: true when the caller already knows the node and its subtree, so
 * the walk counts its place among its siblings but does not enter it (`validatePatched`, spec §10).
 */
export type Skip = (ctx: TreeContext, node: unknown, depth: number, parentId: string, parentKind: string) => boolean;

/** One validation's state, passed to every step of the walk. A plain object, so each step is a module-level function. */
export type TreeContext = {
  readonly checkNode: SchemaCheck;
  readonly structure: CompiledStructure;
  readonly metadata: ReadonlyMap<string, SchemaCheck>;
  readonly budget: { readonly nodes: number; readonly depth: number; readonly bytes: number };
  readonly maxErrors: number;
  readonly errors: LiveframeError[];
  readonly path: (string | number)[];
  readonly sink: SchemaSink & { readonly expressions: { nodes: number } };
  readonly ids: Set<string>;
  /** Ids of nodes carrying a `when`; a node is gated when it or an ancestor is in here (spec §8). */
  readonly gated: Set<string>;
  readonly refProps: ReadonlyMap<string, readonly string[]>;
  readonly references: { target: string; nodeId: string; path: readonly (string | number)[]; name: string }[];
  /** The tree's `focus` mark once it passed its own check; resolved after the walk like a reference. */
  focus: string | undefined;
  /** Shortcuts of valid nodes, checked after the walk for the tree budget and conflicts (spec §10). */
  readonly shortcuts: RecordedShortcut[];
  /** Drag sources and drop targets of valid nodes, checked after the walk for the budget and payload fit (spec §10). */
  readonly drags: RecordedDrag[];
  readonly drops: RecordedDrop[];
  /** Slot nodes of valid nodes, checked after the walk for unique names and the count (spec §10). */
  readonly slots: RecordedSlot[];
  /** The catalog's slot kind; unset when it declares none, and then no node is collected. */
  readonly slotKind: string | undefined;
  /** Each kind's drop events and the scalar each carries. */
  readonly dropCarries: ReadonlyMap<string, ReadonlyMap<string, DropCarries>>;
  readonly ancestors: Set<object>;
  readonly jsonSink: JsonWalk;
  readonly structureSink: StructureSink & { nodeId: string };
  bytes: number;
  nodes: number;
  /** The deepest node level entered. */
  depth: number;
  stopped: boolean;
  bounded: boolean;
  lastNodeId: string;
  /** Unset for a whole walk. */
  readonly skip: Skip | undefined;
};

/** What a compiled walk was built from, by its validator's facts entry, so a seeded walk can run the same checks. */
type Parts = {
  readonly checkNode: SchemaCheck;
  readonly structure: CompiledStructure;
  readonly metadata: ReadonlyMap<string, SchemaCheck>;
  readonly refProps: ReadonlyMap<string, readonly string[]>;
  readonly dropCarries: ReadonlyMap<string, ReadonlyMap<string, DropCarries>>;
  readonly slotKind: string | undefined;
};
const compiled = new WeakMap<object, Parts>();

/**
 * One walk checks node relationships and counts the bytes of all accepted JSON values. With `key` (the
 * validator's facts entry), each tree it accepts is recorded under that key with the walk's totals (spec §10).
 */
export function compileTree(
  catalog: Catalog,
  checkNode: SchemaCheck,
  structure: CompiledStructure = compileStructure(catalog),
  key?: object,
): TreeValidator {
  const { pattern: _installedPattern, ...catalogId } = treeSchema.properties.catalogId;
  const metadata = new Map([
    ["format", compileSchema(treeSchema.properties.format)],
    ["catalogId", compileSchema(str({ ...catalogId, enum: [catalog.catalogId] }))],
    ["surfaceId", compileSchema(treeSchema.properties.surfaceId)],
    ["revision", compileSchema({ ...treeSchema.properties.revision, maximum: Number.MAX_SAFE_INTEGER })],
  ]);
  const refProps = new Map(
    catalog.definitions.filter((d) => d.refProps?.length).map((d) => [d.kind, d.refProps?.slice() ?? []]),
  );
  const dropCarries = new Map(
    catalog.definitions.map((d) => [d.kind, dropEvents(d)] as const).filter(([, events]) => events.size),
  );
  const parts: Parts = { checkNode, structure, metadata, refProps, dropCarries, slotKind: slotKindOf(catalog) };
  if (key) compiled.set(key, parts);
  return (tree, options = {}) => {
    const ctx = createContext(parts, options);
    const { budget, errors, maxErrors } = ctx;
    if (!Number.isSafeInteger(maxErrors) || maxErrors < 1)
      return {
        ok: false,
        errors: [
          {
            kind: "invalid-prop",
            nodeId: "root",
            pointer: "",
            expected: "maxErrors to be a positive safe integer",
            message: "Invalid maxErrors",
          },
        ],
      };
    for (const key of ["nodes", "depth", "bytes"] as const) {
      if (!Number.isSafeInteger(budget[key]) || budget[key] < 1)
        fail(ctx, `limits.${key} to be a positive safe integer`, "root");
    }
    if (errors.length) return { ok: false, errors };
    try {
      walk(ctx, tree, "tree", 0, "root", "");
    } catch (error) {
      // Even caller-configured depths beyond the runtime's stack capacity fail closed.
      limit(
        ctx,
        error instanceof RangeError ? "a tree within the runtime's nesting capacity" : "readable JSON data",
        ctx.lastNodeId,
      );
    }
    checkReferences(ctx);
    checkFocus(ctx);
    checkShortcuts(ctx);
    checkPayloads(ctx);
    checkSlots(ctx);
    if (ctx.bounded) addBoundMarker(errors, ctx.lastNodeId);
    if (errors.length) return { ok: false, errors };
    if (key) recordAccepted(tree as UiTree, key, totals(ctx));
    return { ok: true, value: tree as UiTree };
  };
}

/** @internal The totals a walk counted, as its record (spec §10). */
export function totals(ctx: TreeContext): Accepted {
  const { nodes, bytes, depth, ids, gated, references, focus, shortcuts, drags, drops, slots } = ctx;
  return Object.freeze({
    nodes,
    bytes,
    depth,
    expressions: ctx.sink.expressions.nodes,
    ids,
    gated,
    references,
    focus,
    shortcuts,
    drags,
    drops,
    slots,
  });
}

/**
 * @internal What the walk compiled with facts `key` recorded for this very object, when its totals fit `limits`
 * as a walk under them would apply them; otherwise `undefined`, and the caller walks the tree.
 */
export function acceptedWithin(
  tree: unknown,
  key: object | undefined,
  limits?: ValidateTreeOptions["limits"],
): Accepted | undefined {
  const found = recordOf(tree, key);
  const accepted = found === RELEASED ? rewalk(tree, key as object, limits) : found;
  if (!accepted) return undefined;
  const budget = { ...DEFAULT_LIMITS, ...limits };
  for (const name of ["nodes", "depth", "bytes"] as const) {
    const bound = budget[name];
    if (!Number.isSafeInteger(bound) || bound < 1 || accepted[name] > bound) return undefined;
  }
  return accepted;
}

/**
 * The record of a tree whose record was handed on to a patched result (`validatePatched`), rebuilt by a whole walk
 * with the checks compiled for `key` under `limits`; `undefined` when that walk rejects it.
 */
function rewalk(tree: unknown, key: object, limits: ValidateTreeOptions["limits"]): Accepted | undefined {
  const ctx = seededWalk(key, limits, () => false);
  if (!ctx) return undefined;
  try {
    walk(ctx, tree, "tree", 0, "root", "");
  } catch {
    return undefined;
  }
  checkReferences(ctx);
  checkFocus(ctx);
  checkShortcuts(ctx);
  checkPayloads(ctx);
  checkSlots(ctx);
  if (ctx.errors.length) return undefined;
  const accepted = totals(ctx);
  recordAccepted(tree as UiTree, key, accepted);
  return accepted;
}

function collectReferences(ctx: TreeContext, props: unknown, names: readonly string[], nodeId: string): void {
  if (!isRecord(props)) return;
  for (const name of names) {
    const target = props[name];
    if (typeof target === "string") ctx.references.push({ target, nodeId, path: ctx.path.slice(), name });
  }
}

/** @internal Checks `references` (by default all the walk collected) against the tree's ids and gates. */
export function checkReferences(ctx: TreeContext, references: TreeContext["references"] = ctx.references): void {
  for (const reference of references) {
    if (ctx.stopped) break;
    const found = ctx.ids.has(reference.target);
    // A `refProps` target may not be gated: a hidden node has no DOM id for `aria-labelledby` to resolve (spec §8).
    if (found && !isGated(ctx.gated, reference.target)) continue;
    let prefix = "";
    for (const key of reference.path) prefix = at(prefix, key);
    fail(
      ctx,
      found
        ? `a node that is always rendered, without a when on it or an ancestor: ${reference.target}`
        : `a node in this tree for reference ${reference.target}`,
      reference.nodeId,
      found ? "invalid-prop" : "not-found",
      at(`${prefix}/props`, reference.name),
    );
  }
}

/** The focus mark names a node of this tree that is always rendered, as a `refProps` target does (spec §9). */
export function checkFocus(ctx: TreeContext): void {
  const { focus } = ctx;
  if (focus === undefined || ctx.stopped) return;
  const found = ctx.ids.has(focus);
  if (found && !isGated(ctx.gated, focus)) return;
  ctx.path.length = 0;
  fail(
    ctx,
    found
      ? `a focus node that is always rendered, without a when on it or an ancestor: ${focus}`
      : `a node in this tree for focus ${focus}`,
    "root",
    found ? "invalid-prop" : "not-found",
    "/focus",
  );
}

/** @internal The tree's shortcut budget and certain conflicts, over the shortcuts the walk collected (spec §10). */
export function checkShortcuts(ctx: TreeContext): void {
  if (ctx.stopped) return;
  checkTreeShortcuts(ctx.shortcuts, ctx.gated, (entry, kind, expected) => {
    ctx.path.length = 0;
    ctx.path.push(...entry.path, "keys", entry.chord);
    if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId);
    else fail(ctx, expected, entry.nodeId, kind);
    ctx.path.length = 0;
    return ctx.stopped;
  });
}

/** @internal The tree's drag-source budget and payload fit, over the sources and targets the walk collected (spec §10). */
export function checkPayloads(ctx: TreeContext): void {
  if (ctx.stopped) return;
  checkTreePayloads(ctx.drags, ctx.drops, (entry, kind, expected) => {
    ctx.path.length = 0;
    ctx.path.push(...entry.path, "drag");
    if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId);
    else fail(ctx, expected, entry.nodeId, kind, "/value");
    ctx.path.length = 0;
    return ctx.stopped;
  });
}

/** @internal The tree's slot rules, over the slot nodes the walk collected (spec §10). */
export function checkSlots(ctx: TreeContext): void {
  if (ctx.stopped || !ctx.slots.length) return;
  checkTreeSlots(ctx.slots, (entry, kind, expected) => {
    ctx.path.length = 0;
    ctx.path.push(...entry.path);
    if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId);
    else fail(ctx, expected, entry.nodeId, kind, "/props/name");
    ctx.path.length = 0;
    return ctx.stopped;
  });
}

/** A node id: `root`, or an encoded key path under it. */
export function isNodeId(value: unknown): value is string {
  return typeof value === "string" && (value === "root" || (value.startsWith("root/") && isKeyPath(value, 5)));
}

/** @internal Totals a seeded walk starts from: what the caller already counted for the nodes it will skip. */
export type Seed = {
  readonly nodes: number;
  readonly bytes: number;
  readonly depth: number;
  readonly expressions: number;
  readonly ids: Set<string>;
  readonly gated: Set<string>;
  readonly references: TreeContext["references"];
  readonly shortcuts: RecordedShortcut[];
  readonly drags: RecordedDrag[];
  readonly drops: RecordedDrop[];
  readonly slots: RecordedSlot[];
};

/**
 * @internal A walk with the checks the validator with facts `key` compiled, which asks `skip` before entering a
 * node and starts from `seed`; `undefined` for a key no compiled walk registered. It stops at its first error.
 */
export function seededWalk(
  key: object,
  limits: ValidateTreeOptions["limits"],
  skip: Skip,
  seed?: Seed,
): TreeContext | undefined {
  const parts = compiled.get(key);
  if (!parts) return undefined;
  const ctx = createContext(parts, limits === undefined ? { maxErrors: 1 } : { limits, maxErrors: 1 }, skip, seed);
  if (seed) {
    ctx.nodes = seed.nodes;
    ctx.bytes = seed.bytes;
    ctx.depth = seed.depth;
    ctx.sink.expressions.nodes = seed.expressions;
  }
  return ctx;
}

function createContext(parts: Parts, options: ValidateTreeOptions, skip?: Skip, seed?: Seed): TreeContext {
  const { checkNode, structure, metadata, refProps, dropCarries, slotKind } = parts;
  const errors: LiveframeError[] = [];
  const budget = { ...DEFAULT_LIMITS, ...options.limits };
  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  const path: (string | number)[] = [];
  const ancestors = new Set<object>();
  const ctx: TreeContext = {
    checkNode,
    structure,
    metadata,
    budget,
    maxErrors,
    errors,
    path,
    sink: { errors, maxErrors, expressions: { nodes: 0 } },
    ids: seed?.ids ?? new Set<string>(),
    gated: seed?.gated ?? new Set<string>(),
    refProps,
    references: seed?.references ?? [],
    focus: undefined,
    shortcuts: seed?.shortcuts ?? [],
    drags: seed?.drags ?? [],
    drops: seed?.drops ?? [],
    slots: seed?.slots ?? [],
    slotKind,
    dropCarries,
    ancestors,
    jsonSink: {
      nodeId: "root",
      ancestors,
      path,
      bytes: 0,
      maximum: budget.bytes,
      stopped: false,
      fail(expected, value) {
        const error = realmError(value, pointer(ctx));
        if (error) {
          ctx.errors.push(error);
          full(ctx);
        } else fail(ctx, expected, ctx.jsonSink.nodeId, "invalid-prop");
        ctx.jsonSink.stopped = ctx.stopped;
      },
      limit() {
        limit(ctx, `a tree of at most ${budget.bytes} UTF-8 JSON bytes`, ctx.jsonSink.nodeId);
      },
    },
    structureSink: {
      nodeId: "root",
      reject(expected, pointer = "") {
        fail(ctx, expected, ctx.structureSink.nodeId, INVALID_CHILDREN, pointer);
      },
    },
    bytes: 0,
    nodes: 0,
    depth: 0,
    stopped: false,
    bounded: false,
    lastNodeId: "root",
    skip,
  };
  return ctx;
}

function pointer(ctx: TreeContext): string {
  let result = "";
  for (const key of ctx.path) result = at(result, key);
  return result;
}
function full(ctx: TreeContext): boolean {
  if (ctx.errors.length >= ctx.maxErrors) ctx.stopped = ctx.bounded = true;
  return ctx.stopped;
}
function fail(
  ctx: TreeContext,
  expected: string,
  nodeId: string,
  kind: LiveframeError["kind"] = "invalid-prop",
  suffix = "",
): undefined {
  if (ctx.stopped) return;
  ctx.errors.push({ kind, nodeId, pointer: pointer(ctx) + suffix, expected, message: `Expected ${expected}` });
  ctx.lastNodeId = nodeId;
  full(ctx);
}
function limit(ctx: TreeContext, expected: string, nodeId: string): undefined {
  fail(ctx, expected, nodeId, "limit-exceeded");
  ctx.stopped = true;
}
/** @internal Counts `amount` bytes, reporting the limit once they pass it. */
export function add(ctx: TreeContext, amount: number, nodeId: string): undefined {
  ctx.bytes += amount;
  if (ctx.bytes > ctx.budget.bytes) limit(ctx, `a tree of at most ${ctx.budget.bytes} UTF-8 JSON bytes`, nodeId);
}
/** Rebases errors a nested check reported relative to the current pointer, and attributes them to `nodeId`. */
function annotate(ctx: TreeContext, start: number, nodeId: string): void {
  const { errors } = ctx;
  if (errors.length > start) {
    const prefix = pointer(ctx);
    for (let i = start; i < errors.length; i++) {
      const error = errors[i];
      if (error) errors[i] = { ...error, nodeId, pointer: prefix + error.pointer };
    }
    ctx.lastNodeId = nodeId;
    full(ctx);
  }
}

/**
 * Walks one value in its mode: the tree object, a node, a node's children array, or a JSON value.
 * Node and tree modes check the value first, then every mode but `json` walks the container itself.
 */
export function walk(
  ctx: TreeContext,
  value: unknown,
  mode: Mode,
  depth: number,
  parentId: string,
  parentKind: string,
): undefined {
  if (ctx.stopped) return;
  // A JSON value is checked and byte-counted by the shared piece; it contains no nodes.
  if (mode === "json") {
    const { jsonSink } = ctx;
    jsonSink.bytes = ctx.bytes;
    walkJson(value, jsonSink);
    ctx.bytes = jsonSink.bytes;
    return;
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      const error = realmError(value, pointer(ctx));
      if (error) {
        ctx.errors.push(error);
        full(ctx);
        return;
      }
      return fail(ctx, "a plain JSON object", parentId);
    }
  }
  let nodeId = parentId;
  let nodeKind = parentKind;
  let valid = true;
  if (mode === "node") {
    const checked = enterNode(ctx, value, depth, parentId, parentKind);
    if (checked === undefined) return;
    valid = checked;
    const node = value as Record<string, unknown>;
    if (typeof node.id === "string") nodeId = node.id;
    nodeKind = typeof node.kind === "string" ? node.kind : "";
  } else if (mode === "tree" && !enterTree(ctx, value)) return;
  if (ctx.stopped) return;
  // Node and children modes returned early for anything but an object or array.
  if (typeof value !== "object" || value === null) return;
  const { ancestors } = ctx;
  if (ancestors.has(value)) return fail(ctx, "an acyclic JSON tree", nodeId);
  const array = Array.isArray(value);
  ancestors.add(value);
  add(ctx, CONTAINER_BYTES, nodeId);
  if (array) walkItems(ctx, value, mode, depth, parentId, parentKind, nodeId);
  else walkMembers(ctx, value, mode, depth, nodeId, nodeKind, valid);
  ancestors.delete(value);
}

/**
 * Checks one node against the node and depth budgets, its schema, its id and its place under its
 * parent. Returns whether its payload is valid, or undefined when the walk must not enter it.
 */
function enterNode(
  ctx: TreeContext,
  value: unknown,
  depth: number,
  parentId: string,
  parentKind: string,
): boolean | undefined {
  if (ctx.skip?.(ctx, value, depth, parentId, parentKind)) return;
  const { budget } = ctx;
  if (ctx.nodes >= budget.nodes) return limit(ctx, `at most ${budget.nodes} nodes`, parentId);
  if (depth > budget.depth) return limit(ctx, `at most ${budget.depth} node levels (root is level 1)`, parentId);
  ctx.nodes++;
  if (depth > ctx.depth) ctx.depth = depth;
  const nodeId = isRecord(value) && typeof value.id === "string" ? value.id : parentId;
  const start = ctx.errors.length;
  const valid = ctx.checkNode(value, "", ctx.sink);
  if (!valid) {
    const realm = validateJson(value, true);
    if (!realm.ok) ctx.errors.splice(start, ctx.errors.length - start, ...realm.errors.slice(0, ctx.maxErrors - start));
  }
  annotate(ctx, start, nodeId);
  if (ctx.stopped || !isRecord(value)) return;
  const names = ctx.refProps.get(value.kind as string);
  if (names) collectReferences(ctx, value.props, names, nodeId);
  if (typeof value.id === "string") checkId(ctx, value.id, depth, parentId, nodeId);
  if (Object.hasOwn(value, "when")) ctx.gated.add(nodeId);
  if (valid && Object.hasOwn(value, "keys")) {
    const path = ctx.path.slice();
    shortcutEntries(value.keys, nodeId, (entry) => ({ ...entry, path }), ctx.shortcuts);
  }
  if (valid && (Object.hasOwn(value, "drag") || Object.hasOwn(value, "drop"))) collectPayloads(ctx, value, nodeId);
  if (valid && value.kind === ctx.slotKind && ctx.slotKind !== undefined)
    ctx.slots.push({ name: (value.props as { name: string }).name, nodeId, path: ctx.path.slice() });
  ctx.structureSink.nodeId = nodeId;
  ctx.jsonSink.nodeId = nodeId;
  ctx.structure.node(
    parentKind,
    typeof value.kind === "string" ? value.kind : "",
    depth,
    Object.hasOwn(value, "children"),
    ctx.structureSink,
  );
  return valid;
}

/** A valid node's drag source and drop target, for the checks after the walk (spec §10). */
function collectPayloads(ctx: TreeContext, node: Record<string, unknown>, nodeId: string): void {
  const path = ctx.path.slice();
  const drag = dragEntry(node, nodeId);
  if (drag) ctx.drags.push({ ...drag, path });
  const drop = dropEntry(node, nodeId, ctx.dropCarries.get(node.kind as string));
  if (drop) ctx.drops.push({ ...drop, path });
}

/** A node id is `root` at the root, otherwise an encoded key path under its parent, and unique. */
function checkId(ctx: TreeContext, id: string, depth: number, parentId: string, nodeId: string): void {
  const at = parentId.length + 1;
  if (depth === 1 ? id !== "root" : id.charCodeAt(at - 1) !== 47 || !id.startsWith(parentId) || !isKeyPath(id, at))
    fail(
      ctx,
      depth === 1 ? "root as the root id" : `an encoded key path under ${parentId}`,
      nodeId,
      "invalid-prop",
      "/id",
    );
  if (ctx.ids.has(id)) fail(ctx, "a unique key-path id", nodeId, "duplicate-key", "/id");
  ctx.ids.add(id);
}

/** The tree object's closed field set and metadata checks. False when it is not an object. */
function enterTree(ctx: TreeContext, value: unknown): boolean {
  if (!isRecord(value)) {
    fail(ctx, "a UI tree object", "root");
    return false;
  }
  const start = ctx.errors.length;
  closed(value, treeFields, ctx.sink);
  for (const [key, check] of ctx.metadata) {
    if (ctx.errors.length >= ctx.maxErrors) break;
    field(check, Object.hasOwn(value, key) ? value[key] : undefined, ctx.sink, key);
  }
  annotate(ctx, start, "root");
  if (Object.hasOwn(value, "focus")) {
    if (isNodeId(value.focus)) ctx.focus = value.focus;
    else fail(ctx, "a node id for focus", "root", "invalid-prop", "/focus");
  }
  if (!Object.hasOwn(value, "root")) fail(ctx, "a root UI node", "root", "invalid-prop", "/root");
  return true;
}

/** Array items, with a comma between them; in children mode each item is a node, and the kinds are counted. */
function walkItems(
  ctx: TreeContext,
  value: readonly unknown[],
  mode: Mode,
  depth: number,
  parentId: string,
  parentKind: string,
  nodeId: string,
): void {
  const { path, structure, structureSink } = ctx;
  const counts = mode === "children" && structure.children.get(parentKind) instanceof Map ? newTally() : undefined;
  if (mode === "children" && structure.forbidsChildren(parentKind) && value.length)
    fail(ctx, "no children for this kind", nodeId, INVALID_CHILDREN);
  for (let i = 0; i < value.length && !ctx.stopped; i++) {
    path.push(i);
    if (i) add(ctx, SEPARATOR_BYTES, nodeId);
    if (ctx.stopped) {
      path.pop();
      break;
    }
    const child: unknown = value[i];
    if (counts && isRecord(child) && typeof child.kind === "string")
      tallyKind(counts, child.kind, Object.hasOwn(child, "when"));
    walk(
      ctx,
      child,
      mode === "children" ? "node" : "json",
      mode === "children" ? depth + 1 : depth,
      parentId,
      parentKind,
    );
    path.pop();
  }
  if (mode === "children" && counts) {
    structureSink.nodeId = nodeId;
    structure.counts(parentKind, counts.all, structureSink, counts.gated);
  }
}

/**
 * @internal A rebuilt node's children member counted from its child count alone: the key framing, the brackets and
 * the separators, as `walkItems` counts them. With `rules`, the parent's forbidden-children and count rules run
 * over `children` as well. The children are the caller's to walk (`validatePatched`, spec §10).
 */
export function frameChildren(
  ctx: TreeContext,
  children: readonly unknown[],
  nodeId: string,
  nodeKind: string,
  rules: boolean,
): void {
  const separators = children.length ? (children.length - 1) * SEPARATOR_BYTES : 0;
  add(ctx, memberBytes("children", false) + CONTAINER_BYTES + separators, nodeId);
  if (!rules || ctx.stopped) return;
  const { structure, structureSink } = ctx;
  if (structure.forbidsChildren(nodeKind) && children.length)
    fail(ctx, "no children for this kind", nodeId, INVALID_CHILDREN);
  if (!(structure.children.get(nodeKind) instanceof Map)) return;
  const counts = newTally();
  for (const child of children)
    if (isRecord(child) && typeof child.kind === "string") tallyKind(counts, child.kind, Object.hasOwn(child, "when"));
  structureSink.nodeId = nodeId;
  structure.counts(nodeKind, counts.all, structureSink, counts.gated);
}

/** The mode a member's value is walked in: the tree's `root` is a node, a node's `children` its children. */
function memberMode(mode: Mode, key: string): Mode {
  if (mode === "tree" && key === "root") return "node";
  return mode === "node" && key === "children" ? "children" : "json";
}

/** Object members, each with its key framing; a node's `children` and the tree's `root` hold nodes. */
function walkMembers(
  ctx: TreeContext,
  value: object,
  mode: Mode,
  depth: number,
  nodeId: string,
  nodeKind: string,
  valid: boolean,
): void {
  const { path } = ctx;
  let first = true;
  for (const key in value) {
    if (ctx.stopped) break;
    if (!Object.hasOwn(value, key)) continue;
    // Rejected payloads need no byte count; still inspect their child nodes for independent errors.
    if (mode === "node" && !valid && key !== "children") continue;
    if (mode === "tree" && !treeFields.has(key)) continue;
    path.push(key);
    add(ctx, memberBytes(key, first, ctx.budget.bytes - ctx.bytes), nodeId);
    if (ctx.stopped) {
      path.pop();
      break;
    }
    const entry = (value as Record<string, unknown>)[key];
    if (mode === "node" && key === "children" && !Array.isArray(entry)) {
      path.pop();
      continue;
    }
    first = false;
    const next = memberMode(mode, key);
    // The only member that holds a node is the tree's `root`, which is level 1.
    walk(ctx, entry, next, next === "node" ? 1 : depth, nodeId, nodeKind);
    path.pop();
  }
}

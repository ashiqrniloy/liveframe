import {
  addBoundMarker,
  DEFAULT_MAX_ERRORS,
  INVALID_CHILDREN,
  type LiveframeError,
  type Result,
  UNKNOWN_COMPONENT,
} from "../errors.ts";
import { at, isRecord } from "../formats/capabilities.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { isThenable, widgetThrown } from "../internal.ts";
import { type Accepted, markSealed, recordAccepted } from "../validate/accepted.ts";
import { isGated, MAX_TREE_EXPRESSION_NODES } from "../validate/bindings.ts";
import {
  BIND_MEMBER_BYTES,
  BRACKET_BYTES,
  childrenFramingBytes,
  DRAG_MEMBER_BYTES,
  DROP_MEMBER_BYTES,
  EVENTS_MEMBER_BYTES,
  KEYS_MEMBER_BYTES,
  nodeOpenBytes,
  PROPS_MEMBER_BYTES,
  STYLE_MEMBER_BYTES,
  stringBytes,
  treeFieldBytes,
  VARIANT_MEMBER_BYTES,
  WHEN_MEMBER_BYTES,
} from "../validate/bytes.ts";
import {
  type CompiledBuild,
  type CompiledValidator,
  type KindFacts,
  knownFacts,
  propTarget,
  type ValidatorFacts,
} from "../validate/compile.ts";
import { checkPayloads, type DragEntry, type DropEntry, dragEntry, dropEntry, payloadsHold } from "../validate/drag.ts";
import { checkShortcuts, type ShortcutEntry, shortcutEntries, shortcutsHold } from "../validate/keys.ts";
import type { SchemaCheck, SchemaSink } from "../validate/schema.ts";
import { checkSlots, type SlotEntry, slotsHold } from "../validate/slots.ts";
import { encodeSegment, type JsonWalk, newTally, tallyKind, walkJson } from "../validate/structure.ts";
import { DEFAULT_LIMITS } from "../validate/tree.ts";
import { type Element, isElement } from "./element.ts";
import { Fragment } from "./jsx-runtime.ts";
import type { ActionStatuses, WidgetInputs, WidgetProps } from "./types.ts";

const FORMAT = "liveframe/1" as const;
/** Matches the tree walker: JSON never nests deeper than this (spec §10). */
const INPUT_DEPTH = 128;

/*
 * What membership of each table means, and who may add to it. Only the copying input walk
 * (`checkInputs` → `isJsonContainer` → `checkChild`) writes the first three; every entry is a
 * caller's object, held weakly and never changed.
 * - `deepFrozen`: a caller container that is frozen, holds only data properties, and whose child
 *   containers are all in `deepFrozen` too, so its contents can never change. `isJsonContainer`
 *   adds it after walking it, unless `mutableChildren` holds it.
 * - `mutableChildren`: a caller container that holds a child container not in `deepFrozen`, or,
 *   being frozen, an accessor property. `checkChild` adds it; it never enters `deepFrozen`, and so
 *   neither does any container above it.
 * - `inputCopies`: a top-level input in `deepFrozen` that passed its input check, mapped to that
 *   check and the frozen copy the widget received. `checkInputs` adds it and hands the same copy to
 *   a later render whose validator has the same check; any other input is copied every render.
 * - `ownedCopies`: frozen copies the SDK made itself (and `NO_ACTIONS`). `isJsonContainer` adds a
 *   copy once its walk found it valid; `isJson` then skips walking it again when a composed
 *   component passes it on as a prop.
 */
const deepFrozen = new WeakSet<object>();
const mutableChildren = new WeakSet<object>();
const inputCopies = new WeakMap<object, { check: SchemaCheck; copy: unknown }>();
const ownedCopies = new WeakSet<object>();

export type RenderLimits = {
  readonly nodes?: number;
  readonly depth?: number;
  readonly bytes?: number;
};
export type RenderOptions = {
  readonly validator: CompiledValidator;
  readonly surfaceId: string;
  readonly revision: number;
  readonly limits?: RenderLimits;
  readonly maxErrors?: number;
  /** Include bounded, untrusted widget exception text in errors. Defaults to false. */
  readonly debug?: boolean;
};

/**
 * Runs the widget once and builds its tree, checking every node as it is emitted (spec §7.2,
 * §10): ids, props, intents, child rules, and the node, depth and byte budgets.
 */
export function render<P, S, D, C, A = ActionStatuses>(
  widget: (props: WidgetProps<P, S, D, C, A>) => unknown,
  inputs: WidgetInputs<P, S, D, C, A>,
  options: RenderOptions,
): Result<UiTree> {
  return renderValue((owned) => widget(owned as WidgetProps<P, S, D, C, A>), inputs, options, true);
}

/** Internal: builds a tree from an already-built root element, for element JSON (spec §7.2). */
export function renderPrepared(
  root: Element,
  options: RenderOptions,
  sourcePointers: WeakMap<Element, string>,
): Result<UiTree> {
  return renderValue(() => root, {}, options, false, sourcePointers, true);
}

/**
 * Internal: renders what `expand` builds from the checked, frozen inputs, for template widgets
 * (spec §7.6). `expand` returns the root element, or the errors that stopped it, which are then the
 * result as they are.
 */
export function renderExpansion(
  expand: (owned: Readonly<Record<string, unknown>>) => Element | readonly LiveframeError[],
  inputs: Readonly<Record<string, unknown>>,
  options: RenderOptions,
  sourcePointers: WeakMap<Element, string>,
  ephemeral = false,
): Result<UiTree> {
  let rejected: readonly LiveframeError[] | undefined;
  const result = renderValue(
    (owned) => {
      const built = expand(owned);
      if (!isElement(built)) rejected = built;
      return built;
    },
    inputs,
    options,
    true,
    sourcePointers,
    ephemeral,
  );
  return rejected ? { ok: false, errors: rejected } : result;
}

/**
 * Internal: the checked, frozen inputs `renderExpansion` hands `expand`, for a bound stream (spec §7.2),
 * or undefined when the options or inputs fail its checks (the stream's end then reports them).
 */
export function checkedInputs(
  inputs: Readonly<Record<string, unknown>>,
  options: RenderOptions,
): Readonly<Record<string, unknown>> | undefined {
  const ctx = createContext(options, undefined, true);
  if (!checkOptions(ctx, options)) return undefined;
  const owned = checkInputs(ctx, inputs);
  return ctx.errors.length ? undefined : owned;
}

/** A node a stream has opened: its own fields are checked, its children are still arriving. */
export type StreamNode = OpenNode;
/** Where a stream places a node: an opened node, or a keyed fragment's id scope under one. */
export type StreamParent = Parent;
/** A range of indexes, `[from, to)`, into one of the build's lists. */
export type Span = readonly [number, number];
/**
 * What a stream step added to its parent: the nodes, and the references and deferred node checks
 * made while they were built, as spans of the build's lists (`targets` and `settle` read them).
 */
export type Placed = { readonly nodes: readonly UiNode[]; readonly refs: Span; readonly checks: Span };

/** What the open shells drawn in one stream tree add to the build's counts, which cover only closed nodes. */
export type ShellTotals = { bytes: number; expressions: number };

export type StreamBuild = {
  /** True once a limit or the error bound stopped the build; nothing more can be added. */
  readonly stopped: boolean;
  readonly errors: LiveframeError[];
  /** Opens a node under `parent` (null for the root) without its children; undefined after recording why. */
  open(element: Element, parent: StreamParent | null): StreamNode | undefined;
  /** Emits a complete element, children and all, under `parent`. Undefined (and nothing kept) if it was invalid. */
  whole(element: Element, parent: StreamParent | null): Placed | undefined;
  /** Checks a fragment's own fields under `parent`: the scope its children are placed in, or undefined after recording why. */
  fragment(element: Element, parent: StreamParent): StreamParent | undefined;
  /** The indexes of the references in `refs` not settled yet. */
  pending(refs: Span): number[];
  /** The node id reference `index` names now: undefined for a `$ref` whose anchor is not registered yet. */
  target(index: number): string | undefined;
  /**
   * Resolves the placed nodes' references as `resolveReferences` will (spec §7.2), once the stream
   * knows each target is drawn, and checks their deferred nodes. False when a target is gated or a
   * node fails its check: the nodes are then never drawn, and the end reports why.
   */
  settle(placed: Placed): boolean;
  /** Resolves an open node's own references into the shell that `shell` draws; false when a target is gated. */
  drawable(node: StreamNode): boolean;
  /** Finishes an opened node once its children are all in. Undefined (and nothing kept) if it was invalid. */
  close(node: StreamNode): Placed | undefined;
  /**
   * The node as it stands with the children `shown` (`counts` is how many of each kind), or undefined
   * when that is not a valid node yet. A drawn shell adds its own bytes, its children's framing and its
   * expression nodes to `totals`.
   */
  shell(
    node: StreamNode,
    shown: readonly UiNode[],
    counts: ReadonlyMap<string, number>,
    totals: ShellTotals,
  ): UiNode | undefined;
  /**
   * A tree around a root, with the framing `renderElements` would give it, or undefined when it would
   * pass the byte budget or the tree's expression bound, or its shortcuts break the tree's rules. The count is the closed nodes, the shells
   * `shell` drew into `totals`, the closing bracket and the revision's digits. Invalid nodes, and shells
   * a left-out ancestor drops, stay in it: it may overcount, which only delays drawing, and never undercounts.
   */
  tree(root: UiNode, revision: number, totals: ShellTotals): UiTree | undefined;
  /** The end of the document: the same closing steps `renderElements` takes. */
  finish(revision: number): Result<UiTree>;
  /** The errors of a stopped build, with the bound marker. */
  failure(): LiveframeError[];
};

/**
 * Internal: `renderElements`'s single pass, resumable, for `streamElements` (spec §7.2). The
 * caller feeds nodes as they complete, in document order; the steps and their order are the ones
 * `emit` takes, so a stream with no errors ends in exactly the tree `renderElements` builds.
 * Returns the option errors instead when the options are unusable.
 */
export function streamBuild(
  options: RenderOptions,
  sourcePointers: WeakMap<Element, string>,
): StreamBuild | LiveframeError[] {
  const ctx = createContext(options, sourcePointers, true);
  const { catalogId } = ctx.build;
  if (!checkOptions(ctx, options)) return ctx.errors;
  addFraming(ctx, options, catalogId);
  const roots: UiNode[] = [];
  const root = rootParent(roots);
  const scratch: LiveframeError[] = [];
  const scratchSink = { errors: scratch, maxErrors: 1, expressions: { nodes: 0 } };
  const measure: JsonWalk = {
    ancestors: new Set(),
    path: [],
    nodeId: "",
    bytes: 0,
    maximum: Number.POSITIVE_INFINITY,
    stopped: false,
    fail() {},
    limit() {},
  };
  /** The digits a revision adds to the framing, which was counted for the first one. */
  const revisionBytes = (revision: number) => String(revision).length - String(options.revision).length;
  /** What settled references and their checked nodes add before `resolveReferences` counts them at the end. */
  const early = { bytes: 0, expressions: 0 };
  /** The node id a reference names now: its string, or its anchor's node once the anchor is registered. */
  const targetOf = (reference: RenderContext["references"][number]) =>
    reference.anchor === undefined ? (reference.props[reference.name] as string) : ctx.anchors.get(reference.anchor);
  let silent = true;
  const quiet = {
    reject() {
      silent = false;
    },
  };

  return {
    get stopped() {
      return ctx.stopped;
    },
    errors: ctx.errors,
    open(element, parent) {
      if (ctx.stopped) return;
      const at = parent ?? root;
      if (element.key !== undefined && !isValidKey(element.key)) {
        rejectKey(ctx, sourcePointers.get(element), at.id);
        return;
      }
      return openNode(ctx, element, element.key, at, false);
    },
    whole(element, parent) {
      if (ctx.stopped) return;
      const at = parent ?? root;
      const into = at.out;
      const before = into.length;
      const errors = ctx.errors.length;
      const refs = ctx.references.length;
      const checks = ctx.deferred.length;
      emit(ctx, element, at, false);
      if (ctx.errors.length > errors) {
        into.length = before;
        return undefined;
      }
      return {
        nodes: into.slice(before),
        refs: [refs, ctx.references.length],
        checks: [checks, ctx.deferred.length],
      };
    },
    fragment(element, parent) {
      if (ctx.stopped) return;
      if (element.key !== undefined && !isValidKey(element.key)) {
        rejectKey(ctx, sourcePointers.get(element), parent.id);
        return;
      }
      return fragmentScope(ctx, element, element.key, parent, false);
    },
    close(node) {
      if (ctx.stopped) return;
      const before = node.into.length;
      const errors = ctx.errors.length;
      closeNode(ctx, node);
      if (ctx.errors.length > errors) {
        node.into.length = before;
        return undefined;
      }
      // References made while the node's children arrived count too.
      return {
        nodes: node.into.slice(before),
        refs: [node.referenceStart, ctx.references.length],
        checks: [node.deferredStart, ctx.deferred.length],
      };
    },
    pending([from, to]) {
      const out: number[] = [];
      for (let i = from; i < to; i++)
        if (!(ctx.references[i] as RenderContext["references"][number]).settled) out.push(i);
      return out;
    },
    target(index) {
      return targetOf(ctx.references[index] as RenderContext["references"][number]);
    },
    settle({ refs: [from, to], checks: [checkFrom, checkTo] }) {
      for (let i = from; i < to; i++) {
        const reference = ctx.references[i] as RenderContext["references"][number];
        if (!reference.settled && isGated(ctx.gated, targetOf(reference) as string)) return false;
      }
      for (let i = from; i < to; i++) {
        const reference = ctx.references[i] as RenderContext["references"][number];
        if (reference.settled) continue;
        reference.settled = true;
        if (reference.anchor === undefined) continue;
        // The same value `resolveReferences` sets at the end; the bytes it adds then are counted early here.
        const target = targetOf(reference) as string;
        reference.props[reference.name] = target;
        early.bytes += stringBytes(target) - 2;
      }
      for (let i = checkFrom; i < checkTo; i++) {
        const entry = ctx.deferred[i] as RenderContext["deferred"][number];
        if (entry.checked) continue;
        scratch.length = 0;
        scratchSink.expressions.nodes = 0;
        if (!options.validator.checkNode(entry.node, "", scratchSink)) return false;
        entry.checked = true;
        early.expressions += scratchSink.expressions.nodes;
      }
      return true;
    },
    drawable(node) {
      if (!node.hasReferences || node.drawnProps) return true;
      const props = { ...(node.record.props as Record<string, unknown>) };
      for (let i = node.referenceStart; i < node.referenceEnd; i++) {
        const reference = ctx.references[i] as RenderContext["references"][number];
        const target = targetOf(reference) as string;
        if (isGated(ctx.gated, target)) return false;
        props[reference.name] = target;
      }
      node.drawnProps = props;
      return true;
    },
    shell(node, shown, counts, totals) {
      if (node.hasReferences && !node.drawnProps) return undefined;
      if (node.fieldsValid === undefined) {
        scratch.length = 0;
        scratchSink.expressions.nodes = 0;
        node.fieldsValid = options.validator.checkNode(drawnRecord(node), "", scratchSink);
        node.ownExpressions = scratchSink.expressions.nodes;
      }
      if (!node.fieldsValid) return undefined;
      const { structure } = ctx;
      const has = shown.length > 0 ? 1 : 0;
      node.placement ??= [undefined, undefined];
      let placed = node.placement[has];
      if (placed === undefined) {
        silent = true;
        structure.node(node.parentKind, node.kind, node.depth, has === 1, quiet);
        placed = node.placement[has] = silent;
      }
      if (!placed) return undefined;
      if (has) {
        const last = (shown[shown.length - 1] as UiNode).kind;
        if (node.countsLength !== shown.length || node.countsKind !== last) {
          silent = true;
          structure.counts(node.kind, counts, quiet);
          node.countsLength = shown.length;
          node.countsKind = last;
          node.countsValid = silent;
        }
        if (!node.countsValid) return undefined;
      }
      addShell(totals, node, shown.length, measure);
      return copyNode(drawnRecord(node), has ? shown : undefined);
    },
    tree(root, revision, totals) {
      const bytes = ctx.bytes + early.bytes + totals.bytes + BRACKET_BYTES + revisionBytes(revision);
      const expressions = (ctx.sink.expressions?.nodes ?? 0) + early.expressions + totals.expressions;
      if (bytes > ctx.budget.bytes || expressions > MAX_TREE_EXPRESSION_NODES) return undefined;
      // A stream only appends, so shortcuts that break the tree's rules now break the final tree too.
      if (ctx.shortcuts.length && !shortcutsHold(ctx.shortcuts, ctx.gated)) return undefined;
      if (ctx.drags.length && !payloadsHold(ctx.drags, ctx.drops)) return undefined;
      if (ctx.slots.length && !slotsHold(ctx.slots)) return undefined;
      return { format: FORMAT, catalogId, surfaceId: options.surfaceId, revision, root } as UiTree;
    },
    finish(revision) {
      addBytes(ctx, revisionBytes(revision), "/root", "root");
      return conclude(ctx, roots, { ...options, revision }, catalogId);
    },
    failure() {
      return finish(ctx);
    },
  };
}

/**
 * One render's state, passed to every step below. A plain object, not closures over locals, so
 * each step is a module-level function with explicit inputs.
 */
type RenderContext = {
  readonly validator: CompiledValidator;
  /** The validator's facts, read once per render; accepted trees are recorded under them. */
  readonly facts: ValidatorFacts;
  readonly build: CompiledBuild;
  readonly kinds: ReadonlyMap<string, KindFacts>;
  readonly structure: CompiledBuild["structure"];
  readonly budget: { readonly nodes: number; readonly depth: number; readonly bytes: number };
  readonly maxErrors: number;
  readonly debug: boolean;
  readonly errors: LiveframeError[];
  readonly ids: Set<string>;
  /** Ids of nodes carrying a `when`; a node is gated when it or an ancestor is in here (spec §8). */
  readonly gated: Set<string>;
  readonly anchors: Map<string, string>;
  /** `settled`: a stream resolved it early (spec §7.2); `resolveReferences` still resolves and counts it at the end. */
  readonly references: {
    props: Record<string, unknown>;
    name: string;
    anchor?: string;
    id: string;
    pointer: string;
    settled?: boolean;
  }[];
  /** `checked`: a stream checked it early to draw it; the end still checks it. */
  readonly deferred: { node: UiNode; id: string; pointer: string; checked?: boolean }[];
  /** The element marked `focus`, and where; at most one per tree (spec §9). */
  focus: { readonly id: string; readonly pointer: string } | undefined;
  /** Every shortcut in emit order, and where its node's `keys` is; checked once the tree is built (spec §10). */
  readonly shortcuts: (ShortcutEntry & { readonly pointer: string })[];
  /** Every drag source and drop target in emit order, and where its field is; checked once the tree is built. */
  readonly drags: (DragEntry & { readonly pointer: string })[];
  readonly drops: DropEntry[];
  /** Every slot node in close order, and where its name is; checked once the tree is built (spec §10). */
  readonly slots: (SlotEntry & { readonly pointer: string })[];
  /** Element JSON builds an ephemeral surface, which has no placements and so no slot kind (spec §7.2). */
  readonly ephemeral: boolean;
  readonly idPointers: Map<string, string>;
  readonly path: (string | number)[];
  readonly ancestors: Set<object>;
  readonly sink: SchemaSink;
  readonly jsonSink: JsonWalk;
  readonly structureSink: { nodeId: string; reject(expected: string, suffix?: string): void };
  readonly sourcePointers: WeakMap<Element, string> | undefined;
  bytes: number;
  nodes: number;
  stopped: boolean;
  bounded: boolean;
  lastNodeId: string;
  /** Pointer of the emitted field `count` is walking; the JSON walk's errors are relative to it. */
  fieldPointer: string;
  /** Where the data walk `isJson` is on started; its errors are relative to it. */
  dataPointer: string;
  /** The composed component whose props the data walk is checking, by node id; undefined for an input. */
  dataOwner: string | undefined;
};

/**
 * Where an element is emitted: the open node it goes under (an `OpenNode` is one), or the root
 * value for the tree's single root. A keyed fragment gets its own, with its id scope and sibling set.
 */
type Parent = {
  /** The parent node's id (or a keyed fragment's id scope); null at the root. */
  readonly id: string | null;
  readonly kind: string;
  /** The parent's level: its children are at `depth + 1`, so the root value's is 0. */
  readonly depth: number;
  /** The id segments its children have taken. */
  readonly siblings: Set<string>;
  /** Where its finished children go. */
  readonly out: UiNode[];
};

function rootParent(roots: UiNode[]): Parent {
  return { id: null, kind: "", depth: 0, siblings: new Set<string>(), out: roots };
}

function createContext(
  options: RenderOptions,
  sourcePointers: WeakMap<Element, string> | undefined,
  ephemeral = false,
): RenderContext {
  const facts = knownFacts(options.validator);
  const { build } = facts;
  const { kinds, structure } = build;
  const budget = options.limits ? { ...DEFAULT_LIMITS, ...options.limits } : DEFAULT_LIMITS;
  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
  const errors: LiveframeError[] = [];
  const path: (string | number)[] = [];
  const ancestors = new Set<object>();
  const ctx: RenderContext = {
    validator: options.validator,
    facts,
    build,
    kinds,
    structure,
    budget,
    maxErrors,
    debug: options.debug === true,
    errors,
    ids: new Set<string>(),
    gated: new Set<string>(),
    anchors: new Map(),
    references: [],
    deferred: [],
    focus: undefined,
    shortcuts: [],
    drags: [],
    drops: [],
    slots: [],
    ephemeral,
    idPointers: new Map<string, string>(),
    path,
    ancestors,
    sink: { errors, maxErrors, expressions: { nodes: 0 } },
    jsonSink: {
      nodeId: "root",
      ancestors,
      path,
      bytes: 0,
      maximum: budget.bytes,
      stopped: false,
      fail(expected) {
        fail(ctx, "invalid-prop", ctx.fieldPointer + jsonPointer(path), expected, ctx.jsonSink.nodeId);
      },
      limit() {
        limit(
          ctx,
          `a tree of at most ${budget.bytes} UTF-8 JSON bytes`,
          ctx.jsonSink.nodeId,
          ctx.fieldPointer + jsonPointer(path),
        );
      },
    },
    structureSink: {
      nodeId: "root",
      reject(expected: string, suffix = "") {
        const nodeId = ctx.structureSink.nodeId;
        const base = ctx.idPointers.get(nodeId) ?? `/${nodeId}`;
        fail(ctx, INVALID_CHILDREN, `${base}${suffix}`, expected, nodeId);
      },
    },
    sourcePointers,
    bytes: 0,
    nodes: 0,
    stopped: false,
    bounded: false,
    lastNodeId: "root",
    fieldPointer: "",
    dataPointer: "",
    dataOwner: undefined,
  };
  return ctx;
}

/** Checks the options; false after reporting what is wrong with them. */
function checkOptions(ctx: RenderContext, options: RenderOptions): boolean {
  const { surfaceId, revision } = options;
  for (const key of ["nodes", "depth", "bytes"] as const) {
    if (!Number.isSafeInteger(ctx.budget[key]) || ctx.budget[key] < 1)
      fail(ctx, "invalid-prop", "", `limits.${key} to be a positive safe integer`, "root");
  }
  if (!Number.isSafeInteger(ctx.maxErrors) || ctx.maxErrors < 1)
    fail(ctx, "invalid-prop", "", "maxErrors to be a positive safe integer", "root");
  if (typeof surfaceId !== "string" || surfaceId.length === 0 || surfaceId.length > 128)
    fail(ctx, "invalid-prop", "", "a nonempty surfaceId of at most 128 characters", "root");
  if (!Number.isSafeInteger(revision) || revision < 0)
    fail(ctx, "invalid-prop", "", "a revision that is a non-negative safe integer", "root");
  return ctx.errors.length === 0;
}

/** Counts the tree's own framing against the byte budget; false once a limit stopped the build. */
function addFraming(ctx: RenderContext, options: RenderOptions, catalogId: string): boolean {
  addBytes(ctx, BRACKET_BYTES, "/root", "root");
  addBytes(ctx, treeFieldBytes("format", true, stringBytes(FORMAT)), "/root", "root");
  addBytes(ctx, treeFieldBytes("catalogId", false, stringBytes(catalogId)), "/root", "root");
  addBytes(ctx, treeFieldBytes("surfaceId", false, stringBytes(options.surfaceId)), "/root", "root");
  addBytes(ctx, treeFieldBytes("revision", false, String(options.revision).length), "/root", "root");
  addBytes(ctx, treeFieldBytes("root", false, 0), "/root", "root");
  return !ctx.stopped;
}

/** The end of a build: the root count, the closing bracket, forward references, then the tree or the errors. */
function conclude(
  ctx: RenderContext,
  roots: readonly UiNode[],
  options: RenderOptions,
  catalogId: string,
): Result<UiTree> {
  if (roots.length !== 1 && !ctx.stopped) fail(ctx, INVALID_CHILDREN, "", "exactly one root element", "root");
  const { focus } = ctx;
  if (focus) addBytes(ctx, treeFieldBytes("focus", false, stringBytes(focus.id)), focus.pointer, focus.id);
  addBytes(ctx, BRACKET_BYTES, "", "root");
  resolveReferences(ctx);
  if (!ctx.stopped)
    checkShortcuts(ctx.shortcuts, ctx.gated, (entry, kind, expected) => {
      const pointer = at(entry.pointer, entry.chord);
      if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId, pointer);
      else fail(ctx, kind, pointer, expected, entry.nodeId);
      return ctx.stopped;
    });
  if (!ctx.stopped)
    checkPayloads(ctx.drags, ctx.drops, (entry, kind, expected) => {
      if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId, entry.pointer);
      else fail(ctx, kind, `${entry.pointer}/value`, expected, entry.nodeId);
      return ctx.stopped;
    });
  if (!ctx.stopped && ctx.slots.length)
    checkSlots(ctx.slots, (entry, kind, expected) => {
      if (kind === "limit-exceeded") limit(ctx, expected, entry.nodeId, entry.pointer);
      else fail(ctx, kind, entry.pointer, expected, entry.nodeId);
      return ctx.stopped;
    });

  if (ctx.errors.length) return { ok: false, errors: finish(ctx) };
  const { surfaceId, revision } = options;
  const root = roots[0];
  const tree = (
    focus
      ? { format: FORMAT, catalogId, surfaceId, revision, focus: focus.id, root }
      : { format: FORMAT, catalogId, surfaceId, revision, root }
  ) as UiTree;
  seal(ctx, tree);
  return { ok: true, value: tree };
}

/**
 * Deep-freezes a built tree and records it as the validator's walk would have (spec §10), so the host's
 * R9 and the first `checkOffered` find it accepted and do not walk it again. The freeze is what makes the
 * record safe: a widget that kept a prop container cannot change the tree after it was checked.
 */
function seal(ctx: RenderContext, tree: UiTree): void {
  const entries: Entries = { references: [], shortcuts: [], drags: [], drops: [], slots: [] };
  // Only a node that took a reference prop can hold one; most trees have none, so no node looks up its kind.
  const referring = ctx.references.length ? new Set(ctx.references.map((reference) => reference.id)) : undefined;
  const path: (string | number)[] = ["root"];
  let depth = 0;
  const visit = (node: UiNode, level: number): void => {
    if (level > depth) depth = level;
    const record = node as unknown as Record<string, unknown>;
    recordEntries(ctx, node, path, referring, entries);
    for (const field in record) if (field !== "children") freezeValue(record[field]);
    const { children } = node;
    if (children) {
      path.push("children", 0);
      for (let i = 0; i < children.length; i++) {
        path[path.length - 1] = i;
        visit(children[i] as UiNode, level + 1);
      }
      path.length -= 2;
      Object.freeze(children);
    }
    Object.freeze(node);
  };
  visit(tree.root, 1);
  Object.freeze(tree);
  markSealed(tree);
  recordAccepted(
    tree,
    ctx.facts,
    Object.freeze({
      nodes: ctx.nodes,
      bytes: ctx.bytes,
      depth,
      expressions: ctx.sink.expressions?.nodes ?? 0,
      ids: ctx.ids,
      gated: ctx.gated,
      focus: tree.focus,
      ...entries,
    }),
  );
}

/** What the record keeps per node, as the walk collects it (spec §10). */
type Entries = { readonly [K in "references" | "shortcuts" | "drags" | "drops" | "slots"]: Accepted[K][number][] };

/** One sealed node's record entries: its references, shortcuts, drag source, drop target and slot, with its path. */
function recordEntries(
  ctx: RenderContext,
  node: UiNode,
  path: readonly (string | number)[],
  referring: ReadonlySet<string> | undefined,
  entries: Entries,
): void {
  const record = node as unknown as Record<string, unknown>;
  // The walk's `collectReferences`: each declared reference prop holding a string, in declaration order.
  const names = referring?.has(node.id) ? ctx.kinds.get(node.kind)?.refProps : undefined;
  if (names)
    for (const name of names) {
      const target = (node.props as Record<string, unknown>)[name];
      if (typeof target === "string") entries.references.push({ target, nodeId: node.id, path: path.slice(), name });
    }
  if (ctx.shortcuts.length) recordShortcuts(record, path, entries.shortcuts);
  if (ctx.drags.length || ctx.drops.length) recordPayloads(ctx, record, path, entries.drags, entries.drops);
  if (ctx.slots.length && node.kind === ctx.build.slotKind)
    entries.slots.push({ name: (node.props as { name: string }).name, nodeId: node.id, path: path.slice() });
}

/** The walk's drag and drop entries for one sealed node, with the node's path (spec §10). */
function recordPayloads(
  ctx: RenderContext,
  record: Readonly<Record<string, unknown>>,
  path: readonly (string | number)[],
  drags: Accepted["drags"][number][],
  drops: Accepted["drops"][number][],
): void {
  const id = record.id as string;
  const drag = Object.hasOwn(record, "drag") ? dragEntry(record, id) : undefined;
  if (drag) drags.push({ ...drag, path: path.slice() });
  const drop = Object.hasOwn(record, "drop")
    ? dropEntry(record, id, ctx.kinds.get(record.kind as string)?.drops)
    : undefined;
  if (drop) drops.push({ ...drop, path: path.slice() });
}

/** The walk's shortcut entries for one sealed node, with the node's path (spec §10). */
function recordShortcuts(
  record: Readonly<Record<string, unknown>>,
  path: readonly (string | number)[],
  into: Accepted["shortcuts"][number][],
): void {
  if (!Object.hasOwn(record, "keys")) return;
  const nodePath = path.slice();
  shortcutEntries(record.keys, record.id as string, (entry) => ({ ...entry, path: nodePath }), into);
}

/** Freezes a JSON value in place; the SDK's own copies and deeply frozen caller data are already immutable. */
function freezeValue(value: unknown): void {
  if (value === null || typeof value !== "object") return;
  if (Object.isFrozen(value)) {
    if (ownedCopies.has(value) || deepFrozen.has(value)) return;
  } else Object.freeze(value);
  if (Array.isArray(value)) for (const item of value) freezeValue(item);
  else for (const key in value) if (Object.hasOwn(value, key)) freezeValue((value as Record<string, unknown>)[key]);
}

function renderValue(
  getResult: (inputs: Readonly<Record<string, unknown>>) => unknown,
  inputs: Readonly<Record<string, unknown>>,
  options: RenderOptions,
  validateInputs: boolean,
  sourcePointers?: WeakMap<Element, string>,
  ephemeral = false,
): Result<UiTree> {
  const ctx = createContext(options, sourcePointers, ephemeral);
  const { catalogId } = ctx.build;
  const { errors } = ctx;

  if (!checkOptions(ctx, options)) return { ok: false, errors };
  const owned = validateInputs ? checkInputs(ctx, inputs) : inputs;
  if (errors.length) return { ok: false, errors: finish(ctx) };
  if (!addFraming(ctx, options, catalogId)) return { ok: false, errors: finish(ctx) };

  let result: unknown;
  try {
    result = getResult(owned);
  } catch (thrown) {
    failThrown(ctx, "", "root", thrown);
    return { ok: false, errors: finish(ctx) };
  }
  if (isThenable(result)) {
    fail(ctx, "async-render", "", "a synchronous element", "root");
    return { ok: false, errors: finish(ctx) };
  }
  if (!isElement(result)) {
    fail(ctx, INVALID_CHILDREN, "", "one SDK element from the widget", "root");
    return { ok: false, errors: finish(ctx) };
  }
  const roots: UiNode[] = [];
  emit(ctx, result, rootParent(roots), false);
  return conclude(ctx, roots, options, catalogId);
}

/** Resolves forward references without walking nodes again; empty placeholders counted two bytes. */
function resolveReferences(ctx: RenderContext): void {
  for (const reference of ctx.references) {
    if (ctx.stopped) break;
    const { props, name, anchor, id, pointer } = reference;
    const target = anchor === undefined ? (props[name] as string) : ctx.anchors.get(anchor);
    if (target === undefined || !ctx.ids.has(target))
      fail(ctx, "not-found", pointer, `a node in this tree for reference ${anchor ?? target}`, id);
    else if (isGated(ctx.gated, target))
      fail(
        ctx,
        "invalid-prop",
        pointer,
        `a node that is always rendered, without a when on it or an ancestor: ${target}`,
        id,
      );
    else if (anchor !== undefined) {
      props[name] = target;
      addBytes(ctx, stringBytes(target) - 2, pointer, id);
    }
  }
  if (ctx.errors.length) return;
  for (const { node, id, pointer } of ctx.deferred) {
    if (ctx.stopped) break;
    checkNode(ctx, node, id, pointer);
  }
}

function finish(ctx: RenderContext): LiveframeError[] {
  if (ctx.bounded) addBoundMarker(ctx.errors, ctx.lastNodeId);
  return ctx.errors;
}

function jsonPointer(path: readonly (string | number)[]): string {
  let pointer = "";
  for (const key of path) pointer = at(pointer, key);
  return pointer;
}

function full(ctx: RenderContext): void {
  if (ctx.errors.length >= ctx.maxErrors) ctx.stopped = ctx.bounded = true;
}
function fail(
  ctx: RenderContext,
  kind: LiveframeError["kind"],
  pointer: string,
  expected: string,
  nodeId?: string,
): void {
  if (ctx.stopped) return;
  report(ctx, { kind, pointer, ...(nodeId ? { nodeId } : {}), expected, message: `Expected ${expected}` });
}
function failThrown(ctx: RenderContext, pointer: string, nodeId: string, thrown: unknown): void {
  if (ctx.stopped) return;
  report(ctx, { ...widgetThrown(thrown, ctx.debug, pointer), nodeId, expected: "the widget to run without throwing" });
}
function report(ctx: RenderContext, error: LiveframeError): void {
  ctx.errors.push(error);
  if (error.nodeId) ctx.lastNodeId = error.nodeId;
  full(ctx);
}
function limit(ctx: RenderContext, expected: string, nodeId: string, pointer: string): void {
  fail(ctx, "limit-exceeded", pointer, expected, nodeId);
  ctx.stopped = true;
}
function addBytes(ctx: RenderContext, amount: number, pointer: string, nodeId: string): void {
  ctx.bytes += amount;
  if (ctx.bytes > ctx.budget.bytes)
    limit(ctx, `a tree of at most ${ctx.budget.bytes} UTF-8 JSON bytes`, nodeId, pointer);
}

/** Byte-counts one emitted JSON value, the same way the tree walker does (spec §10). */
function count(ctx: RenderContext, value: unknown, pointer: string, nodeId: string): void {
  const { jsonSink } = ctx;
  ctx.fieldPointer = pointer;
  jsonSink.nodeId = nodeId;
  jsonSink.bytes = ctx.bytes;
  ctx.path.length = 0;
  walkJson(value, jsonSink);
  ctx.bytes = jsonSink.bytes;
}

/** Where an element that failed before it got an id sits: its parent's input pointer. */
function parentPointer(ctx: RenderContext, parentId: string | null): string {
  return parentId === null ? "" : (ctx.idPointers.get(parentId) ?? `/${parentId}`);
}

/**
 * Rejects a non-JSON value (function, promise, class instance, NaN, cycle) at its pointer, within
 * the depth bound every input walk uses. The walk starts at `ctx.dataPointer`; `ctx.dataOwner` is a
 * composed component's node id: its props are data too, so a nested function or promise keeps its
 * own kind (spec §7.1). Optionally builds a frozen copy during this same walk.
 */
function isJson(ctx: RenderContext, value: unknown, depth = 0, copy?: unknown): boolean {
  if (copy === undefined && typeof value === "object" && value !== null && ownedCopies.has(value)) return true;
  const shape = shapeOf(value);
  if (shape === "json") return true;
  const composed = ctx.dataOwner;
  if (shape === "function")
    return rejectData(ctx, composed ? "function-prop" : "invalid-prop", "JSON data, not a function");
  if (shape === "promise")
    return rejectData(ctx, composed ? "async-render" : "invalid-prop", "JSON data, not a promise");
  if (shape === "number") return rejectData(ctx, "invalid-prop", "a finite number");
  if (shape === "other") return rejectData(ctx, "invalid-prop", "plain JSON data");
  return isJsonContainer(ctx, value as object, depth, copy);
}

function rejectData(ctx: RenderContext, kind: LiveframeError["kind"], expected: string): false {
  fail(ctx, kind, ctx.dataPointer + jsonPointer(ctx.path), expected, ctx.dataOwner);
  return false;
}

/** A container the copying walk is in, for `checkChild`. */
type CopyLevel = {
  readonly ctx: RenderContext;
  /** The caller's container, and the copy being filled in its place. */
  readonly value: object;
  readonly copy: unknown;
  readonly depth: number;
  /** The container is frozen, so an accessor in it can still change what it holds. */
  readonly immutable: boolean;
};

/** The recursion half of `isJson`: depth bound, cycle guard, then every child. */
function isJsonContainer(ctx: RenderContext, value: object, depth: number, copy?: unknown): boolean {
  if (depth >= INPUT_DEPTH) return rejectData(ctx, "invalid-prop", `data nested at most ${INPUT_DEPTH} deep`);
  const { ancestors } = ctx;
  if (ancestors.has(value)) return rejectData(ctx, "invalid-prop", "acyclic data");
  ancestors.add(value);
  const immutable = copy !== undefined && Object.isFrozen(value);
  const level: CopyLevel | undefined = copy === undefined ? undefined : { ctx, value, copy, depth, immutable };
  const valid = walkEntries(ctx, value, depth, level);
  ancestors.delete(value);
  if (copy !== undefined) {
    Object.freeze(copy);
    if (valid && copy !== null) ownedCopies.add(copy);
    if (immutable && !mutableChildren.has(value)) deepFrozen.add(value);
  }
  return valid;
}

/** Every entry of a container, in order, until one is not JSON; into `level`'s copy when there is one. */
function walkEntries(ctx: RenderContext, value: object, depth: number, level: CopyLevel | undefined): boolean {
  const { path } = ctx;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      path.push(i);
      const valid = level ? checkChild(level, value[i], i) : isJson(ctx, value[i], depth + 1);
      path.pop();
      if (!valid) return false;
    }
    return true;
  }
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    path.push(key);
    const child = (value as Record<string, unknown>)[key];
    const valid = level ? checkChild(level, child, key) : isJson(ctx, child, depth + 1);
    path.pop();
    if (!valid) return false;
  }
  return true;
}

/** Cheapest-first classification of one value; `container` means a non-empty recursion is due. */
function shapeOf(value: unknown): "json" | "container" | "function" | "promise" | "number" | "other" {
  if (value === null || typeof value === "string" || typeof value === "boolean") return "json";
  if (typeof value === "number") return Number.isFinite(value) ? "json" : "number";
  if (typeof value === "function") return "function";
  if (isThenable(value)) return "promise";
  return Array.isArray(value) || isRecord(value) ? "container" : "other";
}

const NO_ACTIONS = Object.freeze({});
ownedCopies.add(NO_ACTIONS);

function checkInputs(ctx: RenderContext, inputs: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const checks = ctx.build.inputs;
  const owned: Record<string, unknown> = {};
  for (const name of ["params", "state", "context", "data", "actions"] as const) {
    const value = inputs[name];
    if (name === "actions" && value === undefined) {
      owned.actions = NO_ACTIONS; // Absent means no action has reported yet, so existing hosts keep working.
      continue;
    }
    const cached = value !== null && typeof value === "object" ? inputCopies.get(value) : undefined;
    if (cached?.check === checks[name]) {
      owned[name] = cached.copy;
      continue;
    }
    const copy = inputCopy(value);
    const before = ctx.errors.length;
    const pointer = `/${name}`;
    ctx.dataPointer = pointer;
    ctx.dataOwner = undefined;
    if (isJson(ctx, value, 0, copy)) checks[name](copy, pointer, ctx.sink);
    if (ctx.errors.length === before) {
      owned[name] = copy;
      if (value !== null && typeof value === "object" && deepFrozen.has(value))
        inputCopies.set(value, { check: checks[name], copy });
    }
  }
  return Object.freeze(owned);
}

function dataKind(value: unknown): LiveframeError["kind"] | undefined {
  if (typeof value === "function") return "function-prop";
  if (isThenable(value)) return "async-render";
  return undefined;
}

/**
 * Emits an element's `children` under `parent`. A child directly under the element needs no key;
 * neither does an entry of the element's own static list (`jsxs`); every other list entry does.
 */
function children(ctx: RenderContext, child: unknown, parent: Parent, staticChildren: boolean, nesting = 0): void {
  if (ctx.stopped || child === null || child === undefined || typeof child === "boolean") return;
  if (Array.isArray(child)) {
    if (nesting > ctx.budget.depth) {
      limit(ctx, `at most ${ctx.budget.depth} nested child arrays`, parent.id ?? "root", parentPointer(ctx, parent.id));
      return;
    }
    for (const entry of child) {
      if (ctx.stopped) return;
      children(ctx, entry, parent, staticChildren, nesting + 1);
    }
    return;
  }
  emit(ctx, child as Element, parent, nesting > 1 || (nesting === 1 && !staticChildren));
}

/**
 * Emits one element: expands composed components, then emits a fragment's children or one checked,
 * byte-counted node. One pass builds, validates and counts each node, so the budget is checked once
 * per node.
 */
function emit(ctx: RenderContext, start: Element, parent: Parent, requireKey: boolean): void {
  if (ctx.stopped) return;
  if (parent.id === null && parent.out.length) {
    fail(ctx, INVALID_CHILDREN, "", "exactly one root element", "root");
    return;
  }
  let element = start;
  let key = start.key;
  if (typeof element.type === "function" && element.type !== Fragment) {
    const expanded = expand(ctx, start, parent);
    if (!expanded) return;
    [element, key] = expanded;
  }
  if (key !== undefined && !isValidKey(key)) {
    rejectKey(ctx, ctx.sourcePointers?.get(start), parent.id);
    return;
  }
  if (element.type === Fragment) {
    emitFragment(ctx, element, key, parent, requireKey);
    return;
  }
  const open = openNode(ctx, element, key, parent, requireKey);
  if (!open) return;
  if (Object.hasOwn(element.props, "children")) children(ctx, element.props.children, open, element.staticChildren);
  closeNode(ctx, open);
}

function rejectKey(ctx: RenderContext, sourcePointer: string | undefined, parentId: string | null): void {
  fail(
    ctx,
    "invalid-prop",
    sourcePointer ?? parentPointer(ctx, parentId),
    "a nonempty bounded string without lone surrogates or finite number key",
    parentId ?? "root",
  );
}

/** The node's record with `children`, as a new object: the record itself becomes the final node. */
function copyNode(record: Readonly<Record<string, unknown>>, children: readonly UiNode[] | undefined): UiNode {
  const copy: Record<string, unknown> = { id: record.id, kind: record.kind };
  if (record.variant !== undefined) copy.variant = record.variant;
  copy.props = record.props;
  if (record.style !== undefined) copy.style = record.style;
  if (record.events !== undefined) copy.events = record.events;
  if (record.when !== undefined) copy.when = record.when;
  if (record.bind !== undefined) copy.bind = record.bind;
  if (children) copy.children = children;
  return copy as unknown as UiNode;
}

/**
 * Adds what a drawn shell holds to `totals`: its own bytes, measured once by the shared JSON walk
 * (spec §10), the framing of its `children`, and its expression nodes.
 */
function addShell(totals: ShellTotals, node: OpenNode, children: number, measure: JsonWalk): void {
  if (node.ownBytes === undefined) {
    measure.bytes = 0;
    walkJson(copyNode(drawnRecord(node), undefined), measure);
    node.ownBytes = measure.bytes;
  }
  totals.bytes += node.ownBytes + (children ? childrenFramingBytes(children) : 0);
  totals.expressions += node.ownExpressions ?? 0;
}

/** The open node's fields as a stream draws them: with its own references resolved, once they can be. */
function drawnRecord(node: OpenNode): Readonly<Record<string, unknown>> {
  return node.drawnProps ? { ...node.record, props: node.drawnProps } : node.record;
}

/**
 * A node whose id is claimed but whose children are not yet emitted; the parent of those children.
 * `openNode` fills `record` with the node's own fields and returns it once they are classified.
 */
type OpenNode = {
  readonly id: string;
  readonly kind: string;
  readonly pointer: string;
  readonly record: Record<string, unknown>;
  hasReferences: boolean;
  /** The node's own references are `[referenceStart, referenceEnd)`; its subtree's run on from `referenceStart`. */
  readonly referenceStart: number;
  referenceEnd: number;
  /** Where the deferred node checks of its subtree start. */
  readonly deferredStart: number;
  /** A stream's copy of `record.props` with the node's own references resolved, to draw its shell. */
  drawnProps?: Record<string, unknown>;
  /** The node's level; the root is level 1. */
  readonly depth: number;
  readonly parentKind: string;
  /** Where the finished node goes. */
  readonly into: UiNode[];
  /** The node's children as they are emitted, and the ids already taken among them. */
  readonly out: UiNode[];
  readonly siblings: Set<string>;
  /** What a stream learned about the node's own fields and placement, so a shell is checked once. */
  fieldsValid?: boolean;
  placement?: [boolean | undefined, boolean | undefined];
  /** The last children-count check: children only ever arrive, so a length and a last kind identify the counts. */
  countsLength?: number;
  countsKind?: string;
  countsValid?: boolean;
  /** A drawn shell's own bytes (its fields, without children) and expression nodes, measured once. */
  ownBytes?: number;
  ownExpressions?: number;
};

/**
 * The first half of a node: kind, id, budgets and its own fields. Undefined after reporting why.
 * The source pointer is the element's own: elements that carry one (element JSON, templates) are
 * never composed components, so it is the pointer of the element as written.
 */
function openNode(
  ctx: RenderContext,
  element: Element,
  key: Element["key"],
  parent: Parent,
  requireKey: boolean,
): OpenNode | undefined {
  const sourcePointer = ctx.sourcePointers?.get(element);
  const at = sourcePointer ?? parentPointer(ctx, parent.id);
  const kind = kindOf(ctx, element, at, parent.id);
  if (kind === undefined) return;
  const definition = ctx.kinds.get(kind) as KindFacts;
  if (requireKey && key === undefined) {
    fail(ctx, "missing-key", at, "a key on every element in a list", parent.id ?? "root");
    return;
  }
  const segment = siblingSegment(ctx, key, kind, parent, at);
  if (segment === undefined) return;
  const id = parent.id === null ? "root" : `${parent.id}/${encodeSegment(segment)}`;
  const pointer = sourcePointer ?? `/${id}`;
  const depth = parent.depth + 1;
  if (!admitNode(ctx, id, pointer, depth)) return;

  const referenceStart = ctx.references.length;
  const open: OpenNode = {
    id,
    kind,
    pointer,
    record: { id, kind },
    hasReferences: false,
    referenceStart,
    referenceEnd: referenceStart,
    deferredStart: ctx.deferred.length,
    depth,
    parentKind: parent.kind,
    into: parent.out,
    out: [],
    siblings: new Set<string>(),
  };
  if (!classifyProps(ctx, element, definition, open)) return;
  open.referenceEnd = ctx.references.length;
  open.hasReferences = open.referenceEnd !== referenceStart;
  return open;
}

/** The second half: the children rules, the node check and the byte count. Pushes the node into its parent. */
function closeNode(ctx: RenderContext, open: OpenNode): UiNode | undefined {
  const { id, kind, pointer, record, out: childrenOut } = open;
  if (ctx.structure.forbidsChildren(kind) && childrenOut.length)
    fail(ctx, INVALID_CHILDREN, `${pointer}/children`, "no children for this kind", id);
  checkStructure(ctx, open);
  if (ctx.stopped) return;
  if (childrenOut.length) record.children = childrenOut;
  const node = record as unknown as UiNode;
  checkNode(ctx, node, id, pointer, open.hasReferences);
  const name = kind === ctx.build.slotKind ? (record.props as Record<string, unknown>).name : undefined;
  if (typeof name === "string") ctx.slots.push({ name, nodeId: id, pointer: `${pointer}/props/name` });
  countNode(ctx, open);
  open.into.push(node);
  return node;
}

/**
 * Expands composed components until a primitive or fragment remains, returning it with the first key
 * along the chain. Composed components are ordinary functions: expand them here, never inside `jsx`
 * (spec §7.1).
 */
function expand(ctx: RenderContext, start: Element, parent: Parent): readonly [Element, Element["key"]] | undefined {
  const at = parentPointer(ctx, parent.id);
  const nodeId = parent.id ?? "root";
  let element = start;
  let key = start.key;
  let expansion = 0;
  ctx.dataPointer = at;
  ctx.dataOwner = nodeId;
  while (typeof element.type === "function" && element.type !== Fragment) {
    if (++expansion > ctx.budget.depth) {
      limit(ctx, `at most ${ctx.budget.depth} component expansions`, nodeId, at);
      return;
    }
    // A composed component sees its props as data, so the whole value is checked: a callback
    // nested in one it would discard is still not JSON (spec §7.1).
    for (const name in element.props) {
      if (name === "children" || !Object.hasOwn(element.props, name)) continue;
      ctx.path.push(name);
      const valid = isJson(ctx, element.props[name]);
      ctx.path.pop();
      if (!valid && ctx.stopped) return;
    }
    let expanded: unknown;
    try {
      expanded = (element.type as (props: Record<string, unknown>) => unknown)(element.props);
    } catch (thrown) {
      failThrown(ctx, at, nodeId, thrown);
      return;
    }
    if (isThenable(expanded)) {
      fail(ctx, "async-render", at, "a synchronous element", nodeId);
      return;
    }
    if (!isElement(expanded)) {
      fail(ctx, UNKNOWN_COMPONENT, at, "one SDK element from a component", nodeId);
      return;
    }
    element = expanded;
    key ??= element.key;
  }
  return [element, key];
}

function isValidKey(key: unknown): boolean {
  const text = typeof key === "number" && Number.isFinite(key) ? String(key) : typeof key === "string" ? key : "";
  return text.length > 0 && text.length <= 128 && !/[\ud800-\udfff]/u.test(text);
}

/** A fragment adds no node: it checks its own props and key, then emits its children in place. */
function emitFragment(
  ctx: RenderContext,
  element: Element,
  key: Element["key"],
  parent: Parent,
  requireKey: boolean,
): void {
  const scope = fragmentScope(ctx, element, key, parent, requireKey);
  if (scope) children(ctx, element.props.children, scope, element.staticChildren);
}

/** A fragment's own props and key checked: where its children go, or undefined after reporting why. */
function fragmentScope(
  ctx: RenderContext,
  element: Element,
  key: Element["key"],
  parent: Parent,
  requireKey: boolean,
): Parent | undefined {
  const at = parentPointer(ctx, parent.id);
  const nodeId = parent.id ?? "root";
  for (const name in element.props) {
    if (name === "children" || !Object.hasOwn(element.props, name)) continue;
    fail(ctx, "invalid-prop", `${at}/${name}`, "only children and a key on a fragment", nodeId);
    return;
  }
  if (requireKey && key === undefined) {
    fail(ctx, "missing-key", at, "a key on every element in a list", nodeId);
    return;
  }
  if (key !== undefined) {
    const segment = String(key);
    if (parent.siblings.has(segment)) {
      fail(ctx, "duplicate-key", at, "siblings with distinct keys", nodeId);
      return;
    }
    parent.siblings.add(segment);
  }
  // A keyed fragment scopes ids without adding a primitive to the tree.
  return key === undefined
    ? parent
    : {
        id: parent.id === null ? null : `${parent.id}/${encodeSegment(String(key))}`,
        kind: parent.kind,
        depth: parent.depth,
        siblings: new Set<string>(),
        out: parent.out,
      };
}

/** The element's catalog kind, or undefined after reporting a host element or an unknown kind at `at`. */
function kindOf(ctx: RenderContext, element: Element, at: string, parentId: string | null): string | undefined {
  if (typeof element.type === "string") {
    fail(ctx, "host-element", at, `no host element <${element.type}>`, parentId ?? "root");
    return;
  }
  const kind = isRecord(element.type) ? element.type.kind : undefined;
  if (typeof kind !== "string" || !ctx.kinds.has(kind)) {
    fail(ctx, UNKNOWN_COMPONENT, at, `a catalog kind: ${[...ctx.kinds.keys()].join(", ")}`, parentId ?? "root");
    return;
  }
  // An ephemeral surface has no placements to fill a slot with (spec §7.2).
  if (ctx.ephemeral && kind === ctx.build.slotKind) {
    fail(ctx, UNKNOWN_COMPONENT, at, `a catalog kind that is not a slot kind: ${kind}`, parentId ?? "root");
    return;
  }
  return kind;
}

/** The node's id segment among its siblings (its key, else its kind), or undefined after a key error. */
function siblingSegment(
  ctx: RenderContext,
  key: Element["key"],
  kind: string,
  parent: Parent,
  at: string,
): string | undefined {
  const segment = key === undefined ? kind : String(key);
  if (parent.siblings.has(segment)) {
    fail(
      ctx,
      key === undefined ? "missing-key" : "duplicate-key",
      at,
      "siblings with distinct keys",
      parent.id ?? "root",
    );
    return;
  }
  parent.siblings.add(segment);
  return segment;
}

/** Claims the id and counts the node against the node and depth budgets. */
function admitNode(ctx: RenderContext, id: string, pointer: string, depth: number): boolean {
  if (ctx.ids.has(id)) {
    fail(ctx, "duplicate-key", ctx.sourcePointers ? pointer : `${pointer}/id`, "a unique key-path id", id);
    return false;
  }
  ctx.ids.add(id);
  ctx.idPointers.set(id, pointer);
  const { budget } = ctx;
  if (ctx.nodes >= budget.nodes) {
    limit(ctx, `at most ${budget.nodes} nodes`, id, pointer);
    return false;
  }
  if (depth > budget.depth) {
    limit(ctx, `at most ${budget.depth} node levels (root is level 1)`, id, pointer);
    return false;
  }
  ctx.nodes++;
  return true;
}

/** An author-only anchor, or one of the kind's reference props. */
function isAuthorReference(definition: KindFacts, name: string): boolean {
  return name === "$anchor" || definition.refProps?.has(name) === true;
}

/**
 * Consumes an author-only anchor or reference marker (`name` is `$anchor` or one of the kind's
 * reference props) before normal prop classification. False when `entry` is an ordinary value.
 */
function authorReference(
  ctx: RenderContext,
  open: OpenNode,
  props: Record<string, unknown>,
  name: string,
  entry: unknown,
): boolean {
  const { id, pointer } = open;
  if (name === "$anchor") {
    if (typeof entry !== "string") fail(ctx, "invalid-prop", `${pointer}/$anchor`, "a string anchor", id);
    else if (ctx.anchors.has(entry)) fail(ctx, "duplicate-key", `${pointer}/$anchor`, "a tree-unique anchor", id);
    else ctx.anchors.set(entry, id);
    return true;
  }
  const marker =
    isRecord(entry) &&
    (Object.getPrototypeOf(entry) === Object.prototype || Object.getPrototypeOf(entry) === null) &&
    Object.keys(entry).length === 1 &&
    Object.hasOwn(entry, "$ref") &&
    typeof entry.$ref === "string";
  if (!marker && typeof entry !== "string") return false;
  props[name] = marker ? "" : entry;
  ctx.references.push({
    props,
    name,
    ...(marker ? { anchor: entry.$ref as string } : {}),
    id,
    pointer: at(`${pointer}/props`, name),
  });
  return true;
}

/**
 * Adds a node's `when`, `bind`, `keys`, `drag` and `drop`, which must be JSON data like any prop, and takes its `focus` mark; false
 * after a stopping error.
 */
function attachExpressions(ctx: RenderContext, open: OpenNode, props: Readonly<Record<string, unknown>>): boolean {
  const { id, pointer, record } = open;
  if (Object.hasOwn(props, "focus")) markFocus(ctx, open, props.focus);
  for (const name of ["when", "bind", "keys", "drag", "drop"] as const) {
    const entry = Object.hasOwn(props, name) ? props[name] : undefined;
    if (entry === undefined) continue;
    const rejected = dataKind(entry);
    if (rejected) {
      fail(ctx, rejected, `${pointer}/${name}`, "JSON data, not a function or a promise", id);
      if (ctx.stopped) return false;
      continue;
    }
    record[name] = entry;
    if (name === "when") ctx.gated.add(id);
    else if (name === "keys")
      shortcutEntries(entry, id, (shortcut) => ({ ...shortcut, pointer: `${pointer}/keys` }), ctx.shortcuts);
  }
  if (record.drag !== undefined || record.drop !== undefined) collectPayloads(ctx, open);
  // Ancestors are open before their descendants, so the gated set already holds every `when` above this node.
  if (ctx.focus?.id === id && isGated(ctx.gated, id))
    fail(
      ctx,
      "invalid-prop",
      `${pointer}/focus`,
      "focus on a node that is always rendered, without a when on it or an ancestor",
      id,
    );
  return !ctx.stopped;
}

/** A node's drag source and drop target, for the tree's payload rules once the tree is built (spec §10). */
function collectPayloads(ctx: RenderContext, open: OpenNode): void {
  const { id, pointer, record } = open;
  const drag = dragEntry(record, id);
  if (drag) ctx.drags.push({ ...drag, pointer: `${pointer}/drag` });
  const drop = dropEntry(record, id, ctx.kinds.get(open.kind)?.drops);
  if (drop) ctx.drops.push(drop);
}

/** `focus={true}` marks the node the tree's focus moves to; one per tree, never on a gated node (spec §9). */
function markFocus(ctx: RenderContext, open: OpenNode, value: unknown): void {
  const { id, pointer } = open;
  if (value === undefined || value === false) return;
  if (value !== true) fail(ctx, "invalid-prop", `${pointer}/focus`, "a boolean focus", id);
  else if (ctx.focus)
    fail(ctx, "duplicate-key", `${pointer}/focus`, `one focus mark per tree (${ctx.focus.id} has it)`, id);
  else ctx.focus = { id, pointer };
}

/** Element attributes that are never props: children, the node's browser-evaluated expressions (spec §8), its shortcuts and its focus mark. */
const NOT_PROPS: ReadonlySet<string> = new Set(["children", "when", "bind", "keys", "drag", "drop", "focus"]);

/** Sorts props into the node's wire sections, rejecting function and promise values; false after a stopping error. */
function classifyProps(ctx: RenderContext, element: Element, definition: KindFacts, open: OpenNode): boolean {
  const { id, pointer, record } = open;
  const props: Record<string, unknown> = {};
  const style: Record<string, unknown> = {};
  const events: Record<string, unknown> = {};
  let variant: unknown;
  let hasVariant = false;
  let hasStyle = false;
  let hasEvents = false;
  for (const name in element.props) {
    if (NOT_PROPS.has(name) || !Object.hasOwn(element.props, name)) continue;
    const entry = element.props[name];
    if (isAuthorReference(definition, name) && authorReference(ctx, open, props, name, entry)) continue;
    const target = propTarget(definition, name);
    const rejected = dataKind(entry);
    if (rejected) {
      const data = rejected === "function-prop" ? "JSON data, not a function" : "JSON data, not a promise";
      fail(ctx, rejected, `${pointer}/${target}/${name}`, data, id);
      if (ctx.stopped) return false;
      continue;
    }
    if (target === "variant") {
      variant = entry;
      hasVariant = true;
    } else if (target === "events") {
      events[name] = entry;
      hasEvents = true;
    } else if (target === "style") {
      style[name] = entry;
      hasStyle = true;
    } else props[name] = entry;
  }
  if (hasVariant) record.variant = variant;
  record.props = props;
  if (hasStyle) record.style = style;
  if (hasEvents) record.events = events;
  return attachExpressions(ctx, open, element.props);
}

/** The node's place under its parent, and its children's counts (spec §5). */
function checkStructure(ctx: RenderContext, open: OpenNode): void {
  const { id, kind, out: childrenOut } = open;
  const { structure, structureSink } = ctx;
  structureSink.nodeId = id;
  structure.node(open.parentKind, kind, open.depth, childrenOut.length > 0, structureSink);
  if (childrenOut.length) {
    const tally = newTally();
    for (const child of childrenOut) tallyKind(tally, child.kind, child.when !== undefined);
    structure.counts(kind, tally.all, structureSink, tally.gated);
  }
}

/** The compiled node check, its errors rebased onto the node's pointer. */
function checkNode(ctx: RenderContext, node: UiNode, id: string, pointer: string, defer = false): void {
  if (defer) {
    ctx.deferred.push({ node, id, pointer });
    return;
  }
  const { errors } = ctx;
  const before = errors.length;
  ctx.validator.checkNode(node, "", ctx.sink);
  if (errors.length > before) {
    for (let i = before; i < errors.length; i++) {
      const error = errors[i];
      if (error) errors[i] = { ...error, pointer: `${pointer}${error.pointer}` };
    }
    ctx.lastNodeId = id;
    full(ctx);
  }
  // The tree's expression bound is a limit like its bytes: past it, nothing more is built or drawn (spec §8).
  if ((ctx.sink.expressions?.nodes ?? 0) > MAX_TREE_EXPRESSION_NODES) ctx.stopped = true;
}

/** The node's bytes: its shell from the framing rules, and its values through the shared JSON walk. */
function countNode(ctx: RenderContext, open: OpenNode): void {
  const { id, kind, pointer, record } = open;
  const childCount = open.out.length;
  addBytes(ctx, nodeOpenBytes(id, kind), pointer, id);
  if (Object.hasOwn(record, "variant")) {
    addBytes(ctx, VARIANT_MEMBER_BYTES, `${pointer}/variant`, id);
    count(ctx, record.variant, `${pointer}/variant`, id);
  }
  addBytes(ctx, PROPS_MEMBER_BYTES, `${pointer}/props`, id);
  count(ctx, record.props, `${pointer}/props`, id);
  if (Object.hasOwn(record, "style")) {
    addBytes(ctx, STYLE_MEMBER_BYTES, `${pointer}/style`, id);
    count(ctx, record.style, `${pointer}/style`, id);
  }
  if (Object.hasOwn(record, "events")) {
    addBytes(ctx, EVENTS_MEMBER_BYTES, `${pointer}/events`, id);
    count(ctx, record.events, `${pointer}/events`, id);
  }
  if (Object.hasOwn(record, "when")) {
    addBytes(ctx, WHEN_MEMBER_BYTES, `${pointer}/when`, id);
    count(ctx, record.when, `${pointer}/when`, id);
  }
  if (Object.hasOwn(record, "bind")) {
    addBytes(ctx, BIND_MEMBER_BYTES, `${pointer}/bind`, id);
    count(ctx, record.bind, `${pointer}/bind`, id);
  }
  if (Object.hasOwn(record, "keys")) {
    addBytes(ctx, KEYS_MEMBER_BYTES, `${pointer}/keys`, id);
    count(ctx, record.keys, `${pointer}/keys`, id);
  }
  if (Object.hasOwn(record, "drag")) {
    addBytes(ctx, DRAG_MEMBER_BYTES, `${pointer}/drag`, id);
    count(ctx, record.drag, `${pointer}/drag`, id);
  }
  if (Object.hasOwn(record, "drop")) {
    addBytes(ctx, DROP_MEMBER_BYTES, `${pointer}/drop`, id);
    count(ctx, record.drop, `${pointer}/drop`, id);
  }
  addBytes(ctx, BRACKET_BYTES, pointer, id);
  if (childCount) addBytes(ctx, childrenFramingBytes(childCount), `${pointer}/children`, id);
}

function inputCopy(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  return Array.isArray(value) ? [] : Object.create(null);
}

/** One child of a container the copying walk is in: walks it into its own copy, then records what it means for the container. */
function checkChild(level: CopyLevel, child: unknown, key: string | number): boolean {
  const { value: parent, copy, immutable } = level;
  const owned = inputCopy(child);
  const valid = isJson(level.ctx, child, level.depth + 1, owned);
  (copy as Record<string | number, unknown>)[key] = owned;
  if (
    (child !== null && typeof child === "object" && !deepFrozen.has(child)) ||
    (immutable && !Object.hasOwn(Object.getOwnPropertyDescriptor(parent, key) ?? {}, "value"))
  )
    mutableChildren.add(parent);
  return valid;
}

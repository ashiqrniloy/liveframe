import type { Catalog } from "../formats/catalog.ts";
import { CONTAINER_BYTES, memberBytes, SEPARATOR_BYTES, stringBytes } from "./bytes.ts";

/** The characters a key-path segment keeps as written: `[a-zA-Z0-9_.!~*'():-]`. */
const segmentChar = new Uint8Array(128);
for (const char of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.!~*'():-")
  segmentChar[char.charCodeAt(0)] = 1;
/** `0-9` or `A-F`: an escape's digit. `NaN`, past the end, is neither. */
const isHexDigit = (code: number) => (code >= 48 && code <= 57) || (code >= 65 && code <= 70);

/**
 * Whether `value` from `start` to its end is a key path: one or more encoded segments joined by `/`, each
 * segment one or more of `segmentChar` or `%XX` (spec §7.1, §9). `encodeSegment` writes it; this accepts it.
 * The grammar `/^(?:[a-zA-Z0-9_.!~*'():-]|%[0-9A-F]{2})+(?:\/(?:[a-zA-Z0-9_.!~*'():-]|%[0-9A-F]{2})+)*$/`
 * tested in place, since every node id is tested and a slice and a regular expression cost a fifth of the walk.
 */
export function isKeyPath(value: string, start: number): boolean {
  let segment = 0;
  for (let i = start; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 47) {
      if (segment === 0) return false;
      segment = 0;
    } else if (code === 37) {
      if (!isHexDigit(value.charCodeAt(i + 1)) || !isHexDigit(value.charCodeAt(i + 2))) return false;
      i += 2;
      segment++;
    } else if (code < 128 && segmentChar[code]) segment++;
    else return false;
  }
  return segment > 0;
}

/**
 * Encodes one key-path segment. Keys and kinds may contain `/`, spaces or CJK; the
 * grammar's own characters stay readable, so a key `row:4812` keeps its colon (spec §7.1).
 */
export function encodeSegment(segment: string): string {
  return plain.test(segment) ? segment : encodeURIComponent(segment).replaceAll("%3A", ":");
}

/** The characters `encodeURIComponent` leaves as they are, plus the colon `encodeSegment` restores. */
const plain = /^[a-zA-Z0-9_.!~*'():-]*$/;

export type ChildBounds = { readonly min: number; readonly max: number };
export type ChildRules = "any" | "none" | ReadonlyMap<string, ChildBounds>;

/** Reports a violated structural rule; `pointer` is relative to the node. */
export type StructureSink = { readonly reject: (expected: string, pointer?: string) => void };

/**
 * The structural rules a catalog declares, compiled once. The validator walk and
 * `render()`'s builder share this, so a rule has one owner and owes one message.
 */
export type CompiledStructure = {
  readonly children: ReadonlyMap<string, ChildRules>;
  /**
   * Rejects a node's placement under its parent (the parent's child rules and the node's own
   * `parents`), the `terms` rule, and the children its kind requires but does not have.
   * `depth` 1 is the root, which has no parent, so a kind with `parents` may not be the root.
   */
  node(parentKind: string, childKind: string, depth: number, hasChildren: boolean, sink: StructureSink): void;
  /**
   * Rejects a parent's children that break their min or max counts. `gated` counts, per kind, the children
   * that carry a `when`: they may be absent, so they count toward the maximum but not the minimum, so a `when` never pushes a parent outside its bounds (spec §8).
   */
  counts(
    parentKind: string,
    counts: ReadonlyMap<string, number>,
    sink: StructureSink,
    gated?: ReadonlyMap<string, number>,
  ): void;
  /** True when the kind forbids children. */
  forbidsChildren(kind: string): boolean;
};

/** `terms` accepts only term and detail children, and only `terms` accepts them. */
function checkTerms(parentKind: string, childKind: string, sink: StructureSink): void {
  const term = childKind === "term" || childKind === "detail";
  if (term && parentKind !== "terms") sink.reject("term and detail nodes directly inside terms", "/kind");
  else if (!term && parentKind === "terms") sink.reject("only term or detail children inside terms", "/kind");
}

/** A node below the root must be a child kind its parent's rule declares. */
function checkPlacement(
  children: ReadonlyMap<string, ChildRules>,
  placementExpected: ReadonlyMap<string, string>,
  parentKind: string,
  childKind: string,
  depth: number,
  sink: StructureSink,
): void {
  if (depth <= 1) return;
  const rule = children.get(parentKind);
  if (rule === undefined || typeof rule === "string" || rule.has(childKind)) return;
  const expected = placementExpected.get(parentKind);
  if (expected) sink.reject(expected, "/kind");
}

/** Child kinds counted for `counts`, with the ones that carry a `when` counted again. */
export type KindTally = { readonly all: Map<string, number>; gated: Map<string, number> | undefined };
export const newTally = (): KindTally => ({ all: new Map(), gated: undefined });
export function tallyKind(tally: KindTally, kind: string, gated: boolean): void {
  tally.all.set(kind, (tally.all.get(kind) ?? 0) + 1);
  if (!gated) return;
  tally.gated ??= new Map();
  tally.gated.set(kind, (tally.gated.get(kind) ?? 0) + 1);
}

/** A kind's declared parents and the failure text naming them. */
type Parents = { readonly kinds: ReadonlySet<string>; readonly expected: string };

export function compileStructure(catalog: Catalog): CompiledStructure {
  const parents = new Map<string, Parents>();
  for (const { kind, parents: kinds } of catalog.definitions)
    if (kinds) parents.set(kind, { kinds: new Set(kinds), expected: `a child of ${kinds.join(", ")}` });
  const children = new Map<string, ChildRules>(
    catalog.definitions.map((definition) => [
      definition.kind,
      typeof definition.children === "string"
        ? definition.children
        : new Map(definition.children.map((rule) => [rule.kind, rule])),
    ]),
  );
  // Failure text is compiled once: the walk only builds it when a rule is broken.
  const placementExpected = new Map<string, string>();
  const missingExpected = new Map<string, readonly string[]>();
  for (const [kind, rule] of children) {
    if (typeof rule === "string") continue;
    placementExpected.set(kind, `a child kind declared by ${kind}: ${[...rule.keys()].join(", ") || "none"}`);
    const required = [...rule]
      .filter(([, bounds]) => bounds.min > 0)
      .map(([childKind, bounds]) => `at least ${bounds.min} ${childKind} children`);
    if (required.length) missingExpected.set(kind, required);
  }
  return {
    children,
    node(parentKind, childKind, depth, hasChildren, sink) {
      checkTerms(parentKind, childKind, sink);
      checkPlacement(children, placementExpected, parentKind, childKind, depth, sink);
      const allowed = parents.size ? parents.get(childKind) : undefined;
      if (allowed && (depth <= 1 || !allowed.kinds.has(parentKind))) sink.reject(allowed.expected);
      if (!hasChildren) {
        const required = missingExpected.get(childKind);
        if (required) for (const expected of required) sink.reject(expected, "/children");
      }
    },
    counts(parentKind, counts, sink, gated) {
      const rule = children.get(parentKind);
      if (rule === undefined || typeof rule === "string") return;
      for (const [kind, bounds] of rule) {
        const count = counts.get(kind) ?? 0;
        if (count - (gated?.get(kind) ?? 0) < bounds.min || count > bounds.max)
          sink.reject(`between ${bounds.min} and ${bounds.max} ${kind} children`);
      }
    },
    forbidsChildren(kind) {
      return children.get(kind) === "none";
    },
  };
}

/** Bytes of a JSON scalar (`JSON.stringify` length), or undefined when it is not one. */
function jsonScalarBytes(value: unknown, maximum: number): number | undefined {
  if (value === null) return 4;
  if (typeof value === "string") return stringBytes(value, maximum);
  if (typeof value === "boolean") return value ? 4 : 5;
  if (typeof value === "number" && Number.isFinite(value)) return String(value).length;
  return undefined;
}

/**
 * A JSON walk's shared state. The validator and `render()`'s builder each supply
 * one, so value rules and byte counting have one owner and no per-value setup.
 * Fields are read and written directly: this walk is on the render hot path.
 */
export type JsonWalk = {
  readonly ancestors: Set<object>;
  readonly path: (string | number)[];
  /** Node id any error is attributed to; the caller keeps it current. */
  nodeId: string;
  /** Bytes counted so far in the whole tree, and the limit they may not pass. */
  bytes: number;
  readonly maximum: number;
  /** Optional ceiling for untrusted documents without an enclosing depth check. */
  readonly maximumDepth?: number;
  /** Set once the byte limit or an error bound ends the walk. */
  stopped: boolean;
  /** Cold: reports a broken value rule. */
  fail(expected: string, value?: unknown): void;
  /** Cold: reports the byte limit. */
  limit(): void;
};

/**
 * Checks one JSON value and counts its UTF-8 `JSON.stringify` bytes without
 * serialising: plain objects only, acyclic, finite numbers, `stringBytes` strings.
 * The one shared walk (validator and `render()`'s builder both use it) because both need the byte
 * total; the other walkers stop at yes/no, at a thrown error, or at canonical text.
 */
export function walkJson(value: unknown, ctx: JsonWalk): void {
  const scalar = jsonScalarBytes(value, ctx.maximum - ctx.bytes);
  if (scalar !== undefined) {
    ctx.bytes += scalar;
    if (ctx.bytes > ctx.maximum) {
      ctx.limit();
      ctx.stopped = true;
    }
    return;
  }
  if (value === null || typeof value !== "object") {
    ctx.fail("a JSON value");
    return;
  }
  if (ctx.maximumDepth !== undefined && ctx.path.length >= ctx.maximumDepth) {
    ctx.limit();
    ctx.stopped = true;
    return;
  }
  if (ctx.ancestors.has(value)) {
    ctx.fail("an acyclic JSON tree");
    return;
  }
  const array = Array.isArray(value);
  if (!array) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      ctx.fail("a plain JSON object", value);
      return;
    }
  }
  ctx.ancestors.add(value);
  ctx.bytes += CONTAINER_BYTES;
  if (ctx.bytes > ctx.maximum) {
    ctx.limit();
    ctx.stopped = true;
    return;
  }
  if (array) walkArray(value, ctx);
  else walkObject(value, ctx);
  ctx.ancestors.delete(value);
}

/** Array elements, counting a comma between them. */
function walkArray(value: readonly unknown[], ctx: JsonWalk): void {
  for (let i = 0; i < value.length && !ctx.stopped; i++) {
    ctx.path.push(i);
    if (i) {
      ctx.bytes += SEPARATOR_BYTES;
      if (ctx.bytes > ctx.maximum) {
        ctx.limit();
        ctx.stopped = true;
      }
    }
    if (ctx.stopped) {
      ctx.path.pop();
      break;
    }
    walkJson(value[i], ctx);
    ctx.path.pop();
  }
}

/** Object members, counting the quotes and colon of each key and commas between them. */
function walkObject(value: object, ctx: JsonWalk): void {
  let first = true;
  for (const key in value) {
    if (ctx.stopped) break;
    if (!Object.hasOwn(value, key)) continue;
    ctx.path.push(key);
    ctx.bytes += memberBytes(key, first, ctx.maximum - ctx.bytes);
    first = false;
    if (ctx.bytes > ctx.maximum) {
      ctx.limit();
      ctx.stopped = true;
      ctx.path.pop();
      break;
    }
    walkJson((value as Record<string, unknown>)[key], ctx);
    ctx.path.pop();
  }
}

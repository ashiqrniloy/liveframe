// Progressive drawing of streamed element JSON (spec §7.2). One incremental JSON
// reader, and a driver that feeds `renderElements`'s own build steps (`streamBuild`) as nodes complete.

import { addBoundMarker, DEFAULT_MAX_ERRORS, type LiveframeError, type Result } from "../errors.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import type { PatchOp, TreePatch } from "../formats/tree-patch.ts";
import type { TemplateLimits } from "../template/render.ts";
import type { CompiledValidator } from "../validate/compile.ts";
import { diffTrees, ownChanged } from "../validate/patch.ts";
import { DEFAULT_LIMITS } from "../validate/tree.ts";
import type { Element } from "./element.ts";
import { Reject } from "./element-node.ts";
import {
  type BoundInputs,
  boundExpander,
  checkBound,
  convertElement,
  convertShell,
  renderBound,
  renderElements,
} from "./elements.ts";
import {
  type Placed,
  type ShellTotals,
  type StreamBuild,
  type StreamNode,
  type StreamParent,
  streamBuild,
} from "./render.ts";

export type StreamElementsOptions = {
  readonly validator: CompiledValidator;
  readonly surfaceId: string;
  /** The revision before the first tree: trees are numbered `revision + 1`, `revision + 2`, … (default 0). */
  readonly revision?: number;
  /** `steps` bounds a bound document's expressions, as in `renderBound`; element JSON has none. */
  readonly limits?: TemplateLimits;
  /** Bounds the errors of a result, and the errors `push` reports over the whole stream (default 20). */
  readonly maxErrors?: number;
  /**
   * What a push does once it reports a dropped node (default `"continue"`): `"continue"` keeps
   * drawing the valid nodes, and `end()` still gives the whole text's result; `"stop"` fails that
   * push with the errors it reports, and every later push and `end()` with the same failure.
   */
  readonly onInvalid?: "continue" | "stop";
  /**
   * Reads a data-bound document (spec §7.2) with these inputs, as `renderBound` does: open element
   * shells draw with their expressions evaluated, and a `$let`, `$if` or `$each` node draws, expanded,
   * when it closes. `data` is resolved once per stream: restart the stream when it changes.
   */
  readonly bound?: BoundInputs;
};

/** What a push read: whether the drawable nodes changed, and the errors of the nodes it dropped. */
export type StreamStep = {
  readonly changed: boolean;
  /**
   * Present when not empty: the errors of the nodes this chunk completed and the stream left out,
   * each with the kind, pointer and `nodeId` the whole-text render gives the same node. A node under
   * a dropped node is not checked, and a reference that never resolves is `not-found`: `end()` reports those.
   */
  readonly errors?: readonly LiveframeError[];
  /**
   * Set once, on the push that met it: the JSON pointer of an element with a member after its
   * `children`. Nothing more is drawn; `end()` still gives the whole text's result.
   */
  readonly lateMember?: string;
};

export type ElementStream = {
  /**
   * Reads the next chunk of the JSON text. It builds no tree. `changed` is true when the nodes that
   * can be drawn changed since the last `take()`; `errors` are the nodes the chunk dropped. Returns
   * the failure (the same one from then on) when the JSON is malformed, a limit was reached, or a
   * node was dropped under `onInvalid: "stop"`.
   */
  push(chunk: string): Result<StreamStep>;
  /**
   * The tree of the nodes completed so far, numbered one above the last taken tree (the first is
   * `revision + 1`), or undefined when nothing changed since the last take, nothing can be drawn
   * yet, or the stream failed. After a successful `end()`, one more take returns the final tree
   * when it differs from the last taken one. `patch` goes from the last taken tree to this one; the
   * first take has none, and so does a take whose patch cannot be built (send the tree then).
   */
  take(): { readonly tree: UiTree; readonly patch?: TreePatch } | undefined;
  /** Ends the document: the result `renderElements` (or `renderBound`, with `bound`) gives the whole text. */
  end(): Result<UiTree>;
};

const CHANGED: Result<StreamStep> = Object.freeze({
  ok: true,
  value: Object.freeze({ changed: true }),
});
const UNCHANGED: Result<StreamStep> = Object.freeze({
  ok: true,
  value: Object.freeze({ changed: false }),
});

/** Same bound as element JSON nesting in `renderElements`. */
const ELEMENT_DEPTH = 128;
/** JSON containers nested deeper than this are refused before any tree is built. */
const CONTAINER_DEPTH = 1024;
/** The reader keeps the document, so its size is bounded: a multiple of the tree's byte budget. */
const INPUT_FACTOR = 4;
/** A bound node with one of these expands as a whole, once it closes (spec §7.2). */
const DIRECTIVES = ["$let", "$if", "$each"] as const;

// Reader states: what the next structural character must be.
const TOP = 0;
const DONE = 1;
const OBJECT_FIRST = 2;
const OBJECT_KEY = 3;
const OBJECT_COLON = 4;
const OBJECT_VALUE = 5;
const OBJECT_NEXT = 6;
const ARRAY_FIRST = 7;
const ARRAY_VALUE = 8;
const ARRAY_NEXT = 9;
// Token modes: a string, number or literal may span chunks.
const NONE = 0;
const STRING = 1;
const ESCAPE = 2;
const UNICODE = 3;
const NUMBER = 4;
const LITERAL = 5;
/** A value no element structure depends on, found by bracket matching and parsed natively. */
const RAW = 6;
/**
 * An element object in a `children` array, found by bracket matching too: parsed natively when it
 * closes with no `children` of its own, else read again member by member from its first brace.
 */
const ELEMENT = 7;

const NUMBER_TEXT = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const ESCAPES: Readonly<Record<number, string>> = {
  34: '"',
  92: "\\",
  47: "/",
  98: "\b",
  102: "\f",
  110: "\n",
  114: "\r",
  116: "\t",
};

/** What the reader reports about the element objects it meets; the driver decides what to do. */
interface Sink<F> {
  /** An object at an element position: the root, or entry `index` of an element's `children` array. */
  element(object: Record<string, unknown>, parent: F | undefined, index: number): F;
  /** The `children` array of this element begins: every member written before it is known. */
  childrenStart(frame: F): void;
  /** A member arrived after `children` began, so the fields the children were built on may change. */
  late(frame: F): void;
  /** An entry of a `children` array that is not an object. */
  stray(owner: F): void;
  /** The element object closed. */
  closed(frame: F): void;
}

type Container<F> = {
  readonly value: Record<string, unknown> | unknown[];
  readonly parent: Container<F> | undefined;
  /** The element this object is, when it sits at an element position. */
  readonly element: F | undefined;
  /** The element whose `children` this array holds. */
  readonly owner: F | undefined;
  key: string;
  sawChildren: boolean;
};

function setMember(object: Record<string, unknown>, key: string, value: unknown): void {
  // `__proto__` is an ordinary member in JSON, as `JSON.parse` has it.
  if (key === "__proto__")
    Object.defineProperty(object, key, { value, enumerable: true, writable: true, configurable: true });
  else object[key] = value;
}

/** What the exact reader reports to when it only locates an error. */
const NO_SINK: Sink<object> = {
  element: (object) => object,
  childrenStart() {},
  late() {},
  stray() {},
  closed() {},
};

/**
 * An incremental JSON reader: linear in the input. It builds the whole document (the stream needs
 * it to answer `end()` exactly) and tells the sink where element objects begin and end. Only the
 * elements with `children`, and their `children` arrays, are read character by character: every
 * other container (props, style, events, an element without `children`) is found by matching
 * brackets and parsed by `JSON.parse`. An element read that way that turns out to have `children`
 * (or that `JSON.parse` refuses) is read again member by member, once, from its first brace, so
 * the sink and the errors are the same; the exact reader names the offset of an error in a value.
 */
class Reader<F> {
  error: LiveframeError | undefined;
  root: unknown;
  private base = 0;
  private state = TOP;
  private token = NONE;
  private text = "";
  private isKey = false;
  private hex = 0;
  private hexDigits = 0;
  private current: Container<F> | undefined;
  private depth = 0;
  private rawDepth = 0;
  private rawStart = 0;
  private inString = false;
  private escaped = false;
  /** In an `ELEMENT` token: a member name may start next, and where the one being read starts (or -1). */
  private expectKey = false;
  private keyStart = -1;
  private keyEscaped = false;
  /** The element object about to be read again member by member: read its first brace as an element. */
  private replaying = false;
  private readonly sink: Sink<F>;
  private readonly maxChars: number;
  private readonly exact: boolean;

  constructor(sink: Sink<F>, maxChars: number, exact = false, base = 0) {
    this.sink = sink;
    this.maxChars = maxChars;
    this.exact = exact;
    this.base = base;
  }

  feed(chunk: string): void {
    if (this.error) return;
    const n = chunk.length;
    if (this.base + n > this.maxChars) {
      this.fail("limit-exceeded", this.maxChars, `a document of at most ${this.maxChars} characters`);
      return;
    }
    this.scan(chunk);
    this.base += n;
  }

  /** Reads `chunk`, which starts at offset `base`. */
  private scan(chunk: string): void {
    const n = chunk.length;
    let i = 0;
    while (i < n && !this.error) {
      if (this.token !== NONE) {
        i = this.continueToken(chunk, i);
        continue;
      }
      const c = chunk.charCodeAt(i);
      if (c === 34 && this.state !== OBJECT_COLON) {
        // A string that sits whole in this chunk needs no token state.
        const end = this.closingQuote(chunk, i);
        if (end > 0) {
          const key = this.state === OBJECT_FIRST || this.state === OBJECT_KEY;
          if (key || this.valueExpected()) {
            this.stringDone(chunk.slice(i + 1, end), key);
            i = end + 1;
            continue;
          }
        }
      }
      if (c !== 32 && c !== 10 && c !== 13 && c !== 9) this.structural(c, this.base + i);
      i++;
    }
  }

  /** The end of input: a number or literal may end the document, anything else open is an error. */
  finish(): void {
    if (this.error) return;
    if (this.token === NUMBER) this.endNumber(this.base);
    else if (this.token === LITERAL) this.endLiteral(this.base);
    else if (this.token !== NONE) this.fail("invalid-document", this.base, "a complete value");
    if (!this.error && this.state !== DONE) this.fail("invalid-document", this.base, "a complete JSON document");
  }

  private fail(kind: "invalid-document" | "limit-exceeded", offset: number, expected: string): void {
    this.error = { kind, pointer: `/$stream/${offset}`, expected, message: `Expected ${expected}` };
  }

  private structural(c: number, offset: number): void {
    switch (this.state) {
      case TOP:
      case OBJECT_VALUE:
      case ARRAY_VALUE:
        this.startValue(c, offset);
        break;
      case ARRAY_FIRST:
        if (c === 93) this.closeArray();
        else this.startValue(c, offset);
        break;
      case OBJECT_FIRST:
        if (c === 125) this.closeObject();
        else this.startKey(c, offset);
        break;
      case OBJECT_KEY:
        this.startKey(c, offset);
        break;
      case OBJECT_COLON:
        if (c === 58) this.state = OBJECT_VALUE;
        else this.fail("invalid-document", offset, "a colon after the property name");
        break;
      case OBJECT_NEXT:
        if (c === 44) this.state = OBJECT_KEY;
        else if (c === 125) this.closeObject();
        else this.fail("invalid-document", offset, "a comma or a closing brace");
        break;
      case ARRAY_NEXT:
        if (c === 44) this.state = ARRAY_VALUE;
        else if (c === 93) this.closeArray();
        else this.fail("invalid-document", offset, "a comma or a closing bracket");
        break;
      default:
        this.fail("invalid-document", offset, "the end of the document");
    }
  }

  private startKey(c: number, offset: number): void {
    if (c !== 34) {
      this.fail("invalid-document", offset, "a property name");
      return;
    }
    this.token = STRING;
    this.isKey = true;
    this.text = "";
  }

  /** Whether the container starting here is an element object or a `children` array, which the stream follows. */
  private followed(c: number): boolean {
    const parent = this.current;
    if (this.exact) return true;
    if (c === 123) return !parent || parent.owner !== undefined;
    return parent?.element !== undefined && parent.key === "children";
  }

  private startValue(c: number, offset: number): void {
    if (c === 123 && this.current?.owner !== undefined && !this.exact && this.depth < CONTAINER_DEPTH) {
      if (this.replaying) this.replaying = false;
      else {
        this.token = ELEMENT;
        this.text = "{";
        this.rawDepth = 1;
        this.rawStart = offset;
        this.inString = this.escaped = false;
        this.expectKey = true;
        this.keyStart = -1;
        return;
      }
    }
    if ((c === 123 || c === 91) && !this.followed(c)) {
      if (c === 91 && this.current?.owner !== undefined) this.sink.stray(this.current.owner);
      this.token = RAW;
      this.text = String.fromCharCode(c);
      this.rawDepth = 1;
      this.rawStart = offset;
      this.inString = this.escaped = false;
    } else if (c === 123) this.openObject(offset);
    else if (c === 91) this.openArray(offset);
    else if (c === 34) {
      this.token = STRING;
      this.isKey = false;
      this.text = "";
    } else if (c === 45 || (c >= 48 && c <= 57)) {
      this.token = NUMBER;
      this.text = String.fromCharCode(c);
    } else if (c === 116 || c === 102 || c === 110) {
      this.token = LITERAL;
      this.text = String.fromCharCode(c);
    } else this.fail("invalid-document", offset, "a JSON value");
  }

  private nest(offset: number): boolean {
    if (++this.depth <= CONTAINER_DEPTH) return true;
    this.fail("limit-exceeded", offset, `JSON nested at most ${CONTAINER_DEPTH} deep`);
    return false;
  }

  private openObject(offset: number): void {
    if (!this.nest(offset)) return;
    const parent = this.current;
    const value: Record<string, unknown> = {};
    let element: F | undefined;
    if (!parent) element = this.sink.element(value, undefined, 0);
    else if (parent.owner !== undefined)
      element = this.sink.element(value, parent.owner, (parent.value as unknown[]).length);
    this.current = { value, parent, element, owner: undefined, key: "", sawChildren: false };
    this.state = OBJECT_FIRST;
  }

  private openArray(offset: number): void {
    if (!this.nest(offset)) return;
    const parent = this.current;
    let owner: F | undefined;
    if (parent?.owner !== undefined) this.sink.stray(parent.owner);
    else if (parent?.element !== undefined && parent.key === "children" && !Array.isArray(parent.value)) {
      owner = parent.element;
      parent.sawChildren = true;
      this.sink.childrenStart(owner);
    }
    this.current = { value: [], parent, element: undefined, owner, key: "", sawChildren: false };
    this.state = ARRAY_FIRST;
  }

  private closeObject(): void {
    const container = this.current as Container<F>;
    this.depth--;
    this.current = container.parent;
    if (container.element !== undefined) this.sink.closed(container.element);
    this.deliver(container.value);
  }

  private closeArray(): void {
    const container = this.current as Container<F>;
    this.depth--;
    this.current = container.parent;
    this.deliver(container.value);
  }

  private deliver(value: unknown): void {
    const container = this.current;
    if (!container) {
      this.root = value;
      this.state = DONE;
    } else if (Array.isArray(container.value)) {
      if (container.owner !== undefined && (value === null || typeof value !== "object"))
        this.sink.stray(container.owner);
      container.value.push(value);
      this.state = ARRAY_NEXT;
    } else {
      setMember(container.value as Record<string, unknown>, container.key, value);
      this.state = OBJECT_NEXT;
    }
  }

  /** Continues the token the last chunk ended in, from `i`; returns where reading goes on. */
  private continueToken(chunk: string, i: number): number {
    const n = chunk.length;
    switch (this.token) {
      case STRING:
        return this.scanString(chunk, i);
      case RAW:
        return this.scanRaw(chunk, i);
      case ELEMENT:
        return this.scanElement(chunk, i);
      case ESCAPE: {
        const c = chunk.charCodeAt(i);
        if (c === 117) {
          this.token = UNICODE;
          this.hex = 0;
          this.hexDigits = 0;
        } else {
          const escaped = ESCAPES[c];
          if (escaped === undefined) {
            this.fail("invalid-document", this.base + i, "a valid escape");
            return n;
          }
          this.text += escaped;
          this.token = STRING;
        }
        return i + 1;
      }
      case UNICODE: {
        let j = i;
        while (j < n && this.hexDigits < 4) {
          const c = chunk.charCodeAt(j);
          const digit = c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : c >= 65 && c <= 70 ? c - 55 : -1;
          if (digit < 0) {
            this.fail("invalid-document", this.base + j, "four hexadecimal digits");
            return n;
          }
          this.hex = this.hex * 16 + digit;
          this.hexDigits++;
          j++;
        }
        if (this.hexDigits === 4) {
          this.text += String.fromCharCode(this.hex);
          this.token = STRING;
        }
        return j;
      }
      default:
        return this.scanWord(chunk, i);
    }
  }

  /** Matches brackets, skipping strings, until the container that started the token closes. */
  private scanRaw(chunk: string, start: number): number {
    const n = chunk.length;
    let { rawDepth: depth, inString, escaped } = this;
    for (let i = start; i < n; i++) {
      const c = chunk.charCodeAt(i);
      if (inString) {
        if (escaped) escaped = false;
        else if (c === 92) escaped = true;
        else if (c === 34) inString = false;
      } else if (c === 34) inString = true;
      else if (c === 123 || c === 91) {
        if (++depth > CONTAINER_DEPTH) {
          this.fail("limit-exceeded", this.base + i, `JSON nested at most ${CONTAINER_DEPTH} deep`);
          return n;
        }
      } else if ((c === 125 || c === 93) && --depth === 0) {
        this.text += chunk.slice(start, i + 1);
        this.token = NONE;
        this.endRaw();
        return i + 1;
      }
    }
    this.rawDepth = depth;
    this.inString = inString;
    this.escaped = escaped;
    this.text += chunk.slice(start);
    return n;
  }

  /**
   * Matches the brackets of an element object, noting its own member names, until it closes. A
   * member named `children`, or written with an escape, or nesting past the bound, reads the object
   * again member by member.
   */
  private scanElement(chunk: string, start: number): number {
    const n = chunk.length;
    let depth = this.rawDepth;
    for (let i = start; i < n; i++) {
      if (this.inString) {
        i = this.stringEnd(chunk, i);
        if (i < n && this.rereads(chunk, start, i)) return this.replay(chunk, start, i);
        continue;
      }
      const c = chunk.charCodeAt(i);
      if (c === 34) {
        this.inString = true;
        this.stringAt(depth, i);
      } else if (c === 44) {
        if (depth === 1) this.expectKey = true;
      } else if (c === 123 || c === 91) {
        if (++depth > CONTAINER_DEPTH) return this.replay(chunk, start, i);
      } else if ((c === 125 || c === 93) && --depth === 0) {
        this.text += chunk.slice(start, i + 1);
        this.token = NONE;
        this.endElement();
        return i + 1;
      }
    }
    this.rawDepth = depth;
    this.text += chunk.slice(start);
    return n;
  }

  /** The closing quote of the string being read, from `i` of the chunk, or the chunk's length. */
  private stringEnd(chunk: string, i: number): number {
    const n = chunk.length;
    for (let j = i; j < n; j++) {
      const c = chunk.charCodeAt(j);
      if (this.escaped) this.escaped = false;
      else if (c === 92) {
        this.escaped = true;
        this.keyEscaped = true;
      } else if (c === 34) {
        this.inString = false;
        return j;
      }
    }
    return n;
  }

  /** A string starts at `i` of the chunk, `depth` brackets into the element: a member name, if one is due. */
  private stringAt(depth: number, i: number): void {
    this.keyEscaped = false;
    if (depth !== 1 || !this.expectKey) return;
    this.keyStart = this.base + i;
    this.expectKey = false;
  }

  /** A string closed at `end`: whether it named a member that the member-by-member reader must read. */
  private rereads(chunk: string, start: number, end: number): boolean {
    if (this.keyStart < 0) return false;
    const again = this.keyEscaped || this.isChildren(chunk, start, end);
    this.keyStart = -1;
    return again;
  }

  /** Whether the member name that closed at `end` of `chunk` is `children`. */
  private isChildren(chunk: string, start: number, end: number): boolean {
    const from = this.keyStart + 1;
    if (this.base + end - from !== 8) return false;
    const name =
      from >= this.base + start
        ? chunk.slice(from - this.base, end)
        : (this.text + chunk.slice(start, end)).slice(from - this.rawStart);
    return name === "children";
  }

  /** Reads the element object again member by member, from its first brace to `end` of `chunk`. */
  private replay(chunk: string, start: number, end: number): number {
    this.text += chunk.slice(start, end + 1);
    this.again();
    return end + 1;
  }

  /** Reads the buffered text of an element object again through the member-by-member reader. */
  private again(): void {
    const { text, base } = this;
    this.token = NONE;
    this.replaying = true;
    this.base = this.rawStart;
    this.scan(text);
    this.base = base;
  }

  /** An element object without `children` closed: parsed natively, then reported as one closed element. */
  private endElement(): void {
    let value: Record<string, unknown>;
    try {
      value = JSON.parse(this.text);
    } catch {
      // The member-by-member reader finds the error, and its offset, as it would have.
      this.again();
      return;
    }
    const parent = this.current as Container<F>;
    const element = this.sink.element(value, parent.owner as F, (parent.value as unknown[]).length);
    this.sink.closed(element);
    this.deliver(value);
  }

  private endRaw(): void {
    let value: unknown;
    try {
      value = JSON.parse(this.text);
    } catch {
      // Native parsing says only that the text is wrong; the exact reader says where.
      const exact = new Reader<object>(NO_SINK, Number.POSITIVE_INFINITY, true, this.rawStart);
      exact.feed(this.text);
      exact.finish();
      this.error = exact.error ?? {
        kind: "invalid-document",
        pointer: `/$stream/${this.rawStart}`,
        expected: "valid JSON",
        message: "Expected valid JSON",
      };
      return;
    }
    this.deliver(value);
  }

  private scanString(chunk: string, start: number): number {
    const n = chunk.length;
    for (let i = start; i < n; i++) {
      const c = chunk.charCodeAt(i);
      if (c === 34) {
        this.text += chunk.slice(start, i);
        this.token = NONE;
        this.endString();
        return i + 1;
      }
      if (c === 92) {
        this.text += chunk.slice(start, i);
        this.token = ESCAPE;
        return i + 1;
      }
      if (c < 32) {
        this.fail("invalid-document", this.base + i, "no raw control character in a string");
        return n;
      }
    }
    this.text += chunk.slice(start);
    return n;
  }

  private endString(): void {
    this.stringDone(this.text, this.isKey);
  }

  /** A property name or a string value is complete. */
  private stringDone(text: string, key: boolean): void {
    if (!key) {
      this.deliver(text);
      return;
    }
    const container = this.current as Container<F>;
    container.key = text;
    if (container.element !== undefined && container.sawChildren) this.sink.late(container.element);
    this.state = OBJECT_COLON;
  }

  private valueExpected(): boolean {
    const { state } = this;
    return state === TOP || state === OBJECT_VALUE || state === ARRAY_FIRST || state === ARRAY_VALUE;
  }

  /** The closing quote of the string opening at `start`, when it is in this chunk with no escape or control character. */
  private closingQuote(chunk: string, start: number): number {
    for (let j = start + 1; j < chunk.length; j++) {
      const c = chunk.charCodeAt(j);
      if (c === 34) return j;
      if (c === 92 || c < 32) return -1;
    }
    return -1;
  }

  /** A number or literal runs until a character that cannot be part of it. */
  private scanWord(chunk: string, start: number): number {
    const n = chunk.length;
    const number = this.token === NUMBER;
    let i = start;
    for (; i < n; i++) {
      const c = chunk.charCodeAt(i);
      const part = number
        ? (c >= 48 && c <= 57) || c === 43 || c === 45 || c === 46 || c === 101 || c === 69
        : c >= 97 && c <= 122;
      if (!part) break;
    }
    this.text += chunk.slice(start, i);
    if (i < n) {
      if (number) this.endNumber(this.base + i);
      else this.endLiteral(this.base + i);
    }
    return i;
  }

  private endNumber(offset: number): void {
    this.token = NONE;
    if (!NUMBER_TEXT.test(this.text)) this.fail("invalid-document", offset - this.text.length, "a JSON number");
    else this.deliver(Number(this.text));
  }

  private endLiteral(offset: number): void {
    this.token = NONE;
    if (this.text === "true") this.deliver(true);
    else if (this.text === "false") this.deliver(false);
    else if (this.text === "null") this.deliver(null);
    else this.fail("invalid-document", offset - this.text.length, "true, false or null");
  }
}

type Failure = Extract<Result<never>, { readonly ok: false }>;

/** One element object as the stream sees it. */
type Frame = {
  readonly object: Record<string, unknown>;
  readonly parent: Frame | undefined;
  /** The element's JSON pointer into the document, so errors point where `renderElements` points. */
  readonly pointer: string;
  /** The root is level 1, as in `renderElements`. */
  readonly depth: number;
  /** Whether the element sits on the path the stream draws: every ancestor was opened. */
  readonly live: boolean;
  /** Set once the element's own fields were final and it was opened, before its children. */
  opened: Opened | undefined;
  /** Set for an opened fragment under an element: the id scope its children are built in. */
  scope: StreamParent | undefined;
  /** The opened element whose drawn children this element's children join: its own, or a fragment's parent's. */
  host: Opened | undefined;
  /** The element could not be opened (an error was recorded), so nothing under it is drawn. */
  skip: boolean;
};

/**
 * An element in progress: its build node, the children completed so far that are drawn, and the
 * children held back until the nodes they reference are drawn, with every later sibling (spec §7.2).
 */
type Opened = {
  readonly open: StreamNode;
  readonly shown: UiNode[];
  readonly counts: Map<string, number>;
  readonly held: Unit[];
  /** The ids of the nodes in `held`. */
  readonly heldIds: Set<string>;
  /** The references in `held` that name no node drawn or held yet, by index into the build's list. */
  waiting: number[];
  /** A held child failed its checks once its targets were drawn: nothing more under this element is drawn. */
  stuck: boolean;
  /** The element's own references resolve to drawn nodes, so its shell may be drawn. */
  ready: boolean;
};

/** Nodes a step placed, the ids in them not drawn yet, and, for a closed element, its drawn part. */
type Unit = { readonly placed: Placed; readonly ids: readonly string[]; readonly partial?: Opened };

/** A bound document's node, or a shell without `children`, expanded to elements, or why it failed. */
type Expand = (node: unknown, pointer: string, pointers: WeakMap<Element, string>) => Result<readonly Element[]>;

class Stream implements Sink<Frame> {
  private readonly options: StreamElementsOptions;
  private readonly reader: Reader<Frame>;
  private readonly build: StreamBuild | undefined;
  /** Set for a bound document whose inputs passed: how its nodes become elements. */
  private readonly expand: Expand | undefined;
  private readonly reject: Reject;
  /** The errors of the nodes dropped since the last push returned, and how many were reported in all. */
  private readonly report: LiveframeError[] = [];
  private reported = 0;
  private readonly maxErrors: number;
  /** How many of the build's errors were reported already: its errors only grow. */
  private buildSeen = 0;
  private readonly pointers = new WeakMap<Element, string>();
  /** The elements opened and not yet closed, outermost first. */
  private readonly chain: Opened[] = [];
  /** What the open shells drawn in the tree being taken add to the build's counts. */
  private readonly totals: ShellTotals = { bytes: 0, expressions: 0 };
  private result: Result<UiTree> | undefined;
  private revision: number;
  private rootNode: UiNode | undefined;
  private rootPlaced = false;
  /** The drawn nodes changed since the last take. */
  private changed = false;
  /** The last taken tree; the final tree is taken once when its root differs. */
  private taken: UiTree | undefined;
  /** The final tree was taken, or is the last taken tree. */
  private finalTaken = false;
  /** Something was invalid: the drawn trees stay valid, and `end()` reports through `renderElements`. */
  private dirty = false;
  /** A member followed `children`, so the opened shells may be wrong: nothing more is drawn. */
  private poisoned = false;
  /** The pointer of the element whose late member poisoned the stream, until a push returns it. */
  private lateMember: string | undefined;
  /**
   * The ids of the nodes drawn, or drawn once the held nodes before them are: what a reference may
   * name. Built from the drawn children the first time a reference is checked (`names`).
   */
  private visible: Set<string> | undefined;
  /** The root, closed, while it waits on a reference that never came. */
  private rootHeld: Unit | undefined;

  constructor(options: StreamElementsOptions) {
    this.options = options;
    this.maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS;
    this.reject = new Reject(this.maxErrors);
    this.revision = options.revision ?? 0;
    const { revision: _start, bound, limits, onInvalid: _policy, ...rest } = options;
    const { steps: _steps, ...render } = limits ?? {};
    const revision = this.revision + 1;
    const built = streamBuild({ ...rest, ...(limits ? { limits: render } : {}), revision }, this.pointers);
    this.expand = bound && boundExpander(bound, { ...rest, ...(limits ? { limits } : {}), revision });
    if (Array.isArray(built)) this.result = { ok: false, errors: built };
    // A bound document whose inputs fail draws nothing, and `end()` reports them through `renderBound`.
    else if (!bound || this.expand) this.build = built;
    this.reader = new Reader<Frame>(this, INPUT_FACTOR * (options.limits?.bytes ?? DEFAULT_LIMITS.bytes));
  }

  push(chunk: string): Result<StreamStep> {
    if (this.result) return this.result.ok ? UNCHANGED : this.result;
    this.reader.feed(chunk);
    const fatal = this.fatal() ?? this.stopped();
    if (fatal) return fatal;
    const changed = this.changed && !this.poisoned;
    const { lateMember } = this;
    if (!this.report.length && lateMember === undefined) return changed ? CHANGED : UNCHANGED;
    this.lateMember = undefined;
    const errors = this.report.splice(0);
    return {
      ok: true,
      value: { changed, ...(errors.length ? { errors } : {}), ...(lateMember === undefined ? {} : { lateMember }) },
    };
  }

  take(): { readonly tree: UiTree; readonly patch?: TreePatch } | undefined {
    const tree = this.next();
    if (!tree) return undefined;
    const last = this.taken;
    this.taken = tree;
    const patch = last && streamPatch(last, tree);
    return patch ? { tree, patch } : { tree };
  }

  end(): Result<UiTree> {
    if (this.result) return this.result;
    this.reader.finish();
    this.result = this.fatal() ?? this.stopped() ?? this.conclude();
    return this.result;
  }

  // What the reader tells the stream about the elements it meets.

  element(object: Record<string, unknown>, parent: Frame | undefined, index: number): Frame {
    return {
      object,
      parent,
      pointer: parent ? `${parent.pointer}/children/${index}` : "",
      depth: parent ? parent.depth + 1 : 1,
      live: parent === undefined || scopeOf(parent) !== undefined,
      opened: undefined,
      scope: undefined,
      host: undefined,
      skip: false,
    };
  }

  childrenStart(frame: Frame): void {
    const { build } = this;
    if (!build || !frame.live || this.poisoned) return;
    const { kind } = frame.object;
    // A node nested this deep is an error `end()` reports.
    if (typeof kind !== "string" || frame.depth >= ELEMENT_DEPTH) return;
    if (kind === "fragment") {
      this.openFragment(build, frame);
      return;
    }
    // A directive node binds names or repeats its subtree, so it waits until it closes.
    if (this.expand && DIRECTIVES.some((name) => Object.hasOwn(frame.object, name))) return;
    const element = this.expand
      ? this.expanded(frame.object, frame.pointer, true)?.[0]
      : this.checked(convertShell(frame.object, frame.pointer, this.reject, this.pointers));
    const open = element && build.open(element, frame.parent ? (scopeOf(frame.parent) as StreamParent) : null);
    if (!open) {
      this.dirty = frame.skip = true;
      this.dropped(build);
      return;
    }
    frame.opened = frame.host = {
      open,
      shown: [],
      counts: new Map(),
      held: [],
      heldIds: new Set(),
      waiting: [],
      stuck: false,
      ready: false,
    };
    this.chain.push(frame.opened);
  }

  late(frame: Frame): void {
    if (this.poisoned || !(frame.opened || frame.scope)) return;
    this.poisoned = true;
    this.lateMember = frame.pointer;
  }

  stray(): void {
    this.dirty = true;
  }

  closed(frame: Frame): void {
    const { build } = this;
    // An opened fragment adds no node: its children were placed as each closed.
    if (!build || !frame.live || frame.skip || frame.scope || this.poisoned) return;
    const parentScope = frame.parent ? (scopeOf(frame.parent) as StreamParent) : null;
    const { opened } = frame;
    let placed: ReturnType<StreamBuild["close"]>;
    if (opened) placed = build.close(opened.open);
    else if (this.expand) {
      placed = this.wholeBound(build, frame, parentScope);
    } else {
      const element = this.checked(
        convertElement(frame.object, frame.pointer, frame.depth, this.reject, this.pointers),
      );
      placed = element && build.whole(element, parentScope);
    }
    // What references may name is read while the closing element's drawn children are on the chain.
    if (placed && references(placed)) this.names();
    if (opened) this.chain.pop();
    if (!placed) {
      this.dirty = true;
      this.dropped(build);
      // The nodes drawn under a dropped element leave the tree, so nothing may reference them.
      if (opened) this.forget(opened.open.id);
      return;
    }
    this.changed = true;
    const host = frame.parent?.host;
    if (host) this.placeChild(build, host, placed, opened);
    else this.placeRoot(build, placed, opened);
  }

  // The stream's own steps.

  /** A closed child: drawn at once when it references nothing and nothing before it is held. */
  private placeChild(build: StreamBuild, host: Opened, placed: Placed, opened: Opened | undefined): void {
    if (!references(placed) && !host.held.length) this.show(host, placed.nodes, opened ? [opened.open.id] : undefined);
    else this.place(build, host, unitOf(placed, opened));
  }

  /** The closed root: drawn once every node it references is in it. */
  private placeRoot(build: StreamBuild, placed: Placed, opened: Opened | undefined): void {
    this.rootPlaced = true;
    const unit = references(placed) ? unitOf(placed, opened) : undefined;
    if (!unit || (this.within(build, unit, new Set(unit.ids)) && build.settle(placed))) this.rootNode = placed.nodes[0];
    else this.rootHeld = unit;
  }

  /** A fragment under an element opens once its key is in: its children are drawn as each closes. */
  private openFragment(build: StreamBuild, frame: Frame): void {
    // A root fragment draws at close: only the whole of it shows whether it is one root. A bound one too.
    if (!frame.parent || this.expand) return;
    const element = this.checked(convertShell(frame.object, frame.pointer, this.reject, this.pointers));
    const scope = element && build.fragment(element, scopeOf(frame.parent) as StreamParent);
    if (!scope) {
      this.dirty = frame.skip = true;
      this.dropped(build);
      return;
    }
    frame.scope = scope;
    frame.host = frame.parent.host;
  }

  /**
   * A placed child joins its parent's drawn children once every node it references is drawn, and
   * after every child held before it, so each tree adds to the last (spec §7.2). Held children are
   * drawn together: a later one may hold the node an earlier one names.
   */
  private place(build: StreamBuild, host: Opened, unit: Unit): void {
    const { held, heldIds } = host;
    held.push(unit);
    for (const id of unit.ids) heldIds.add(id);
    if (host.stuck) return;
    const visible = this.names();
    const named = (index: number) => {
      const target = build.target(index);
      return target !== undefined && (visible.has(target) || heldIds.has(target));
    };
    if (host.waiting.length) host.waiting = host.waiting.filter((index) => !named(index));
    for (const index of build.pending(unit.placed.refs)) if (!named(index)) host.waiting.push(index);
    if (host.waiting.length) return;
    // An invalid document from here on: the end reports why, and nothing more under this element is drawn.
    for (const each of held)
      if (!build.settle(each.placed)) {
        host.stuck = true;
        return;
      }
    for (const each of held) this.show(host, each.placed.nodes, each.ids);
    held.length = 0;
    heldIds.clear();
  }

  /** Whether every node the unit references is drawn or among `ids`. */
  private within(build: StreamBuild, unit: Unit, ids: ReadonlySet<string>): boolean {
    const visible = this.names();
    for (const index of build.pending(unit.placed.refs)) {
      const target = build.target(index);
      if (target === undefined || !(visible.has(target) || ids.has(target))) return false;
    }
    return true;
  }

  /** Adds placed nodes to the element's drawn children; `ids` are theirs, else read from the nodes. */
  private show(host: Opened, nodes: readonly UiNode[], ids: readonly string[] | undefined): void {
    for (const node of nodes) {
      host.shown.push(node);
      host.counts.set(node.kind, (host.counts.get(node.kind) ?? 0) + 1);
    }
    const { visible } = this;
    if (visible) for (const id of ids ?? subtreeIds(nodes)) visible.add(id);
  }

  /** What references may name: built from the drawn children the first time it is needed. */
  private names(): Set<string> {
    if (this.visible) return this.visible;
    const visible = new Set<string>();
    for (const opened of this.chain) for (const id of subtreeIds(opened.shown)) visible.add(id);
    this.visible = visible;
    return visible;
  }

  /** Takes the nodes under a dropped element out of what references may name. */
  private forget(id: string): void {
    const { visible } = this;
    if (visible) for (const drawn of visible) if (within(drawn, id)) visible.delete(drawn);
  }

  /** Whether the element's own references name drawn nodes outside its open child, so its shell may be drawn. */
  private ownReady(build: StreamBuild, opened: Opened, openChild: string | undefined): boolean {
    if (opened.ready) return true;
    const { open } = opened;
    if (!open.hasReferences) {
      opened.ready = true;
      return true;
    }
    const visible = this.names();
    for (const index of build.pending([open.referenceStart, open.referenceEnd])) {
      const target = build.target(index);
      if (target === undefined || !visible.has(target) || (openChild !== undefined && within(target, openChild)))
        return false;
    }
    opened.ready = build.drawable(open);
    return opened.ready;
  }

  /**
   * The element as it can be drawn: its drawn children, then the drawn part of its first held child,
   * or, with none held, its open child. Undefined when its own references are not drawn yet.
   */
  private drawn(build: StreamBuild, opened: Opened, open: UiNode | undefined, openId?: string): UiNode | undefined {
    if (!this.ownReady(build, opened, openId)) return undefined;
    const head = opened.held[0];
    const last = head ? head.partial && this.drawn(build, head.partial, undefined) : open;
    const { shown, counts } = opened;
    if (!last) return build.shell(opened.open, shown.slice(), counts, this.totals);
    counts.set(last.kind, (counts.get(last.kind) ?? 0) + 1);
    const children = shown.slice();
    children.push(last);
    const shell = build.shell(opened.open, children, counts, this.totals);
    counts.set(last.kind, (counts.get(last.kind) as number) - 1);
    return shell;
  }

  /**
   * A bound node expanded: a shell (its own fields, no children) must give one element; a closed node
   * gives zero or more. Undefined when the expansion failed.
   */
  private expanded(object: Record<string, unknown>, pointer: string, shell: boolean): readonly Element[] | undefined {
    const { expand } = this;
    if (!expand) return undefined;
    let node: Record<string, unknown> = object;
    if (shell) {
      const { children: _children, ...own } = object;
      node = own;
    }
    const expanded = expand(node, pointer, this.pointers);
    if (!expanded.ok) {
      this.note(expanded.errors);
      return undefined;
    }
    return shell && expanded.value.length !== 1 ? undefined : expanded.value;
  }

  /** A closed bound node: each element it expands to goes through `build.whole`, in order. */
  private wholeBound(build: StreamBuild, frame: Frame, parent: StreamParent | null): Placed | undefined {
    const elements = this.expanded(frame.object, frame.pointer, false);
    // The root expands to exactly one element, or `renderBound` reports why at the end.
    if (!elements || (!frame.parent && elements.length !== 1)) return undefined;
    const nodes: UiNode[] = [];
    let first: Placed | undefined;
    let last: Placed | undefined;
    for (const element of elements) {
      const placed = build.whole(element, parent);
      if (!placed) return undefined;
      nodes.push(...placed.nodes);
      first ??= placed;
      last = placed;
    }
    if (!first || !last) return { nodes, refs: [0, 0], checks: [0, 0] };
    return { nodes, refs: [first.refs[0], last.refs[1]], checks: [first.checks[0], last.checks[1]] };
  }

  /** A conversion's element, or undefined when it recorded any error, which is then reported. */
  private checked<T>(converted: T | undefined): T | undefined {
    const { errors } = this.reject;
    if (errors.length === 0) return converted;
    this.note(errors);
    errors.length = 0;
    this.reject.stopped = false;
    return undefined;
  }

  /** A node was left out: report what the build recorded about it since the last report. */
  private dropped(build: StreamBuild): void {
    const { errors } = build;
    if (errors.length > this.buildSeen) this.note(errors.slice(this.buildSeen));
    this.buildSeen = errors.length;
  }

  /** Reports errors until `maxErrors` were reported over the stream, then the bound marker once. */
  private note(errors: readonly LiveframeError[]): void {
    const left = this.maxErrors - this.reported;
    if (left <= 0) return;
    const taken = errors.length > left ? errors.slice(0, left) : errors;
    this.report.push(...taken);
    this.reported += taken.length;
    if (this.reported >= this.maxErrors) addBoundMarker(this.report, taken.at(-1)?.nodeId ?? "root");
  }

  /** Under `onInvalid: "stop"`, a reported error ends the stream with what was reported. */
  private stopped(): Failure | undefined {
    if (this.options.onInvalid !== "stop" || !this.report.length) return undefined;
    const failure: Failure = { ok: false, errors: this.report.splice(0) };
    this.result = failure;
    return failure;
  }

  /** A malformed document or a stopped build ends the stream where it is. */
  private fatal(): Failure | undefined {
    const { error } = this.reader;
    const errors = error ? [error] : this.build?.stopped ? this.build.failure() : undefined;
    if (!errors) return undefined;
    const failure: Failure = { ok: false, errors };
    this.result = failure;
    return failure;
  }

  /**
   * The tree of the nodes completed so far: each open shell around its drawn children, innermost
   * first. Undefined when it would pass the byte budget or the expression bound with its shells.
   */
  private snapshot(): UiTree | undefined {
    const { build, totals, chain } = this;
    if (!build || !this.changed || this.poisoned) return undefined;
    this.changed = false;
    totals.bytes = totals.expressions = 0;
    let child: UiNode | undefined;
    for (let k = chain.length - 1; k >= 0; k--)
      child = this.drawn(build, chain[k] as Opened, child, chain[k + 1]?.open.id);
    const held = this.rootHeld?.partial;
    const root = chain.length ? child : (this.rootNode ?? (held && this.drawn(build, held, undefined)));
    const tree = root && build.tree(root, this.revision + 1, totals);
    if (tree) this.revision++;
    return tree;
  }

  /** The tree to take: a snapshot while the text arrives, then the final tree once. */
  private next(): UiTree | undefined {
    const { result } = this;
    if (!result) return this.snapshot();
    if (!result.ok || this.finalTaken) return undefined;
    this.finalTaken = true;
    const tree = result.value;
    // A snapshot never carries focus, so a final tree with focus always differs.
    if (tree.root === this.taken?.root && tree.focus === undefined) return undefined;
    return tree;
  }

  private conclude(): Result<UiTree> {
    const revision = ++this.revision;
    const { revision: _start, bound, onInvalid: _policy, ...rest } = this.options;
    if (bound) {
      // Each node was checked alone, so the whole document's shape (its depth, say) is checked once here.
      const clean = this.build && this.rootPlaced && !this.dirty && !this.poisoned;
      if (clean && checkBound(this.reader.root).ok) return (this.build as StreamBuild).finish(revision);
      return renderBound(this.reader.root, bound, { ...rest, revision });
    }
    if (this.build && this.rootPlaced && !this.dirty && !this.poisoned) return this.build.finish(revision);
    const { limits, ...plain } = rest;
    const { steps: _steps, ...render } = limits ?? {};
    return renderElements(this.reader.root, { ...plain, ...(limits ? { limits: render } : {}), revision });
  }
}

/** The element's parent scope: an opened element's node or an opened fragment's scope. */
function scopeOf(frame: Frame): StreamParent | undefined {
  return frame.opened?.open ?? frame.scope;
}

/** Placed nodes as a held unit: a closed element's ids are its own and its held children's. */
function unitOf(placed: Placed, opened: Opened | undefined): Unit {
  return opened
    ? { placed, ids: [opened.open.id, ...opened.heldIds], partial: opened }
    : { placed, ids: subtreeIds(placed.nodes) };
}

/** Whether any reference was made while the placed nodes were built. */
function references(placed: Placed): boolean {
  return placed.refs[0] !== placed.refs[1];
}

/** Whether node `id` is `ancestor` or sits under it. */
function within(id: string, ancestor: string): boolean {
  return id === ancestor || (id.startsWith(ancestor) && id.charCodeAt(ancestor.length) === 47);
}

/** Every node id in these subtrees. */
function subtreeIds(nodes: readonly UiNode[]): string[] {
  const ids: string[] = [];
  const visit = (node: UiNode): void => {
    ids.push(node.id);
    for (const child of node.children ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return ids;
}

/**
 * The patch between two trees a stream took in order (spec §7.2). A stream only appends in document
 * order: every node left of the open path is the same object in both trees, so only the last child
 * of each node on that path is compared. When the trees are not such an append (a member after
 * `children`, the whole text rendered again) it diffs them once, and gives no patch when that fails.
 */
function streamPatch(before: UiTree, after: UiTree): TreePatch | undefined {
  const ops: PatchOp[] = [];
  if (before.root.id !== after.root.id || !appended(before.root, after.root, ops)) {
    const diffed = diffTrees(before, after);
    return diffed.ok ? diffed.value : undefined;
  }
  return {
    format: "liveframe/tree-patch/1",
    catalogId: after.catalogId,
    surfaceId: after.surfaceId,
    base: before.revision,
    revision: after.revision,
    ...(before.focus === after.focus ? {} : { focus: after.focus ?? null }),
    ops,
  };
}

/**
 * Adds the operations from `before` to `after`, one node of the open path in both trees, or returns
 * false when they are not an append. New children follow the last old one, in one insert.
 */
function appended(before: UiNode, after: UiNode, ops: PatchOp[]): boolean {
  if (ownChanged(before, after)) {
    const { children: _children, ...own } = after;
    ops.push({ op: "set", ...own });
  }
  const next = after.children ?? [];
  const from = lastChild(before.children ?? [], next, ops);
  if (from === undefined) return false;
  if (next.length - from === 1) ops.push({ op: "insert", parent: after.id, index: from, node: next[from] as UiNode });
  else if (next.length > from) ops.push({ op: "insert", parent: after.id, index: from, nodes: next.slice(from) });
  return true;
}

/**
 * Adds the operations for the last of the `prior` children and returns the index new children start
 * at, or undefined when the lists are not an append. A last child that is a new object with the same
 * id is the same node drawn again; one whose id is gone was dropped by the child rules.
 */
function lastChild(prior: readonly UiNode[], next: readonly UiNode[], ops: PatchOp[]): number | undefined {
  const last = prior.length - 1;
  if (last < 0) return 0;
  // Everything left of the last child is unchanged, so checking its neighbour is enough.
  if (last > 0 && prior[last - 1] !== next[last - 1]) return undefined;
  const old = prior[last] as UiNode;
  const now = next[last];
  if (now === old) return prior.length;
  if (now?.id === old.id) return appended(old, now, ops) ? prior.length : undefined;
  // Drawn again further right is a reorder, which an append never makes.
  for (let i = last + 1; i < next.length; i++) if ((next[i] as UiNode).id === old.id) return undefined;
  ops.push({ op: "remove", id: old.id });
  return last;
}

/**
 * Draws agent element JSON while it is still arriving (spec §7.2). Feed it chunks of the JSON text
 * with `push`, which says whether anything drawable changed; `take()` then builds a valid tree of
 * the nodes completed so far — a node whose object closed and passed the same checks
 * `renderElements` makes, and the shells of the nodes still open, once their own fields are in.
 * The host takes at its own rate, say once per frame. Taken trees are numbered upward from
 * `revision`, and each take after the first carries the patch from the last taken tree, so a host
 * sends patches without diffing. `end()` returns what `renderElements` returns for the whole text,
 * and one more `take()` gives that final tree and its patch.
 *
 * Progressive drawing needs an element's `children` to come after its other members, which is how
 * `generateElementsSchema` orders them; a member after `children` ends it and `end()` still gives
 * the right answer, and the push that meets it returns the element's pointer as `lateMember`. An
 * invalid node is left out of the trees; the push whose chunk closed it returns its errors, and
 * `end()` reports it as `renderElements` does (`onInvalid: "stop"` fails the stream there instead).
 * A node holding a `$ref` or a reference prop is drawn once every node it names is drawn (closed,
 * checked, its own ancestors outside the referencing node's closed, and not gated); until then it
 * and the siblings after it are held, so every tree adds to the last. A fragment under an element
 * draws its children as each closes; a root fragment draws when it closes.
 *
 * With `bound`, it reads a data-bound document as `renderBound` does: shells draw with their own
 * expressions evaluated, a `$let`, `$if` or `$each` node draws, expanded, when it closes, and `end()`
 * returns what `renderBound` returns for the whole text.
 */
export function streamElements(options: StreamElementsOptions): ElementStream {
  const stream = new Stream(options);
  return { push: (chunk) => stream.push(chunk), take: () => stream.take(), end: () => stream.end() };
}

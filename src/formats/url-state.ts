import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { checkValue, isRecord, type LanguageSchema } from "../schema.ts";
import { compileSchema, type SchemaCheck } from "../validate/schema.ts";
import { sameJson } from "./json.ts";
import { type Manifest, validateManifestShape } from "./manifest.ts";
import type { Json } from "./tree.ts";

/** One query pair, unescaped: the app's query serialiser percent-encodes it (spec §7.1). */
export type UrlStatePair = readonly [name: string, text: string];
/** `prefix` namespaces the pairs of one placement, so several on one page do not collide. */
export type UrlStateOptions = { readonly prefix?: string };

type Bound = { readonly key: string; readonly schema: LanguageSchema };
type Codec = { readonly bound: readonly Bound[]; readonly initial: Readonly<Record<string, Json>>; check: SchemaCheck };

const PREFIX = /^[A-Za-z0-9._~-]{0,32}$/;
/** The JSON number grammar: no `0x`, no `Infinity`, no leading `+`, no blank. */
const NUMBER = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/;
const MAX_ERRORS = 20;

// A manifest object is shape-checked once, like a compiled validator; the host treats it as immutable.
const codecs = new WeakMap<object, Codec>();

function codecOf(manifest: unknown): Codec {
  const cached = isRecord(manifest) ? codecs.get(manifest) : undefined;
  if (cached) return cached;
  const shape = validateManifestShape(manifest);
  if (!shape.ok) throw new LiveframeFailure(shape.errors);
  const value: Manifest = shape.value;
  const codec: Codec = {
    bound: (value.urlState ?? []).map((key) => ({ key, schema: value.state.properties[key] as LanguageSchema })),
    initial: (isRecord(value.initialState) ? value.initialState : {}) as Readonly<Record<string, Json>>,
    check: compileSchema(value.state),
  };
  codecs.set(manifest as object, codec);
  return codec;
}

function prefixOf(options: UrlStateOptions | undefined): string {
  const prefix = options?.prefix ?? "";
  if (typeof prefix !== "string" || !PREFIX.test(prefix))
    throw new TypeError("Expected a URL state prefix of 0–32 characters of A–Z, a–z, 0–9, '.', '_', '~' or '-'");
  return prefix;
}

/** A scalar's text: a string is itself, `null` is the empty text, anything else is `String(value)`. */
const textOf = (value: Json): string => (value === null ? "" : String(value));

/** One scalar back from its text, or `undefined` when the text has no meaning for the schema. */
function parseScalar(schema: LanguageSchema, text: string): Json | undefined {
  if (text === "" && schema.nullable === true) return null;
  if (schema.type === "string") return text;
  if (schema.type === "boolean") return text === "true" ? true : text === "false" ? false : undefined;
  if (!NUMBER.test(text)) return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
}

/** A bound key's value back from its texts: one per scalar, one per array member, one empty text for `[]`. */
function parseValue(schema: LanguageSchema, texts: readonly string[]): Json | undefined {
  if (schema.type !== "array") return texts.length === 1 ? parseScalar(schema, texts[0] as string) : undefined;
  if (texts.length === 1 && texts[0] === "") return [];
  const members: Json[] = [];
  for (const text of texts) {
    const member = parseScalar(schema.items, text);
    if (member === undefined) return undefined;
    members.push(member);
  }
  return members;
}

/**
 * The manifest's URL-bound state keys (`urlState`) as ordered, unescaped query pairs (spec §7.1). A key absent from
 * `state`, or equal to its `initialState` value, is omitted, so a default view has a clean URL. Pure and
 * host-API-free: it never reads or writes history. Throws `LiveframeFailure` for a malformed manifest or a bound
 * value that does not fit its schema, and `TypeError` for a bad prefix.
 */
export function encodeUrlState(manifest: unknown, state: unknown, options?: UrlStateOptions): readonly UrlStatePair[] {
  const prefix = prefixOf(options);
  const { bound, initial } = codecOf(manifest);
  if (!isRecord(state)) throw new TypeError("Expected a state object");
  const pairs: UrlStatePair[] = [];
  for (const { key, schema } of bound) {
    if (!Object.hasOwn(state, key)) continue;
    const value = state[key] as Json;
    if (Object.hasOwn(initial, key) && sameJson(value, initial[key])) continue;
    const fits = checkValue(schema, value);
    if (!fits.ok)
      throw new LiveframeFailure(fits.errors.map((error) => ({ ...error, pointer: `/state/${key}${error.pointer}` })));
    const name = prefix + key;
    if (!Array.isArray(value)) pairs.push([name, textOf(value)]);
    else if (value.length === 0) pairs.push([name, ""]);
    else for (const member of value) pairs.push([name, textOf(member)]);
  }
  return pairs;
}

/**
 * The next state from a URL's query pairs (spec §7.1): unbound keys from `current`, each bound key from its pairs,
 * and a bound key with no pair from `initialState` (removed when `initialState` lacks it), so the URL fully
 * describes the bound keys. Pairs that name no bound key are ignored. A URL is attacker-controlled input: the whole
 * next state is checked against `manifest.state`, and on any failure nothing becomes state. Decoded state is an
 * ordinary state write; the app still authorises it as it does `setState`.
 */
export function decodeUrlState(
  manifest: unknown,
  pairs: Iterable<readonly [string, string]>,
  current: unknown,
  options?: UrlStateOptions,
): Result<Readonly<Record<string, Json>>> {
  const prefix = prefixOf(options);
  const { bound, initial, check } = codecOf(manifest);
  const errors: LiveframeError[] = [];
  const reject = (key: string, message: string) => {
    if (errors.length < MAX_ERRORS)
      errors.push({
        kind: "invalid-prop",
        pointer: `/state/${key}`,
        message: `Expected ${message}`,
        expected: message,
      });
  };
  if (!isRecord(current)) {
    errors.push({ kind: "invalid-prop", pointer: "/state", message: "Expected a state object" });
    return { ok: false, errors };
  }
  // Only bound names are looked up, so no pair can name `__proto__` or a key the manifest did not bind.
  const byName = new Map(bound.map((entry) => [prefix + entry.key, entry]));
  const texts = new Map<Bound, string[]>();
  for (const [name, text] of pairs) {
    const entry = byName.get(name);
    if (!entry) continue;
    if (typeof text !== "string") reject(entry.key, "a text value");
    else texts.get(entry)?.push(text) ?? texts.set(entry, [text]);
  }
  const next = new Map(Object.entries(current));
  for (const entry of bound) {
    const given = texts.get(entry);
    if (!given) {
      if (Object.hasOwn(initial, entry.key)) next.set(entry.key, initial[entry.key] as Json);
      else next.delete(entry.key);
      continue;
    }
    if (entry.schema.type !== "array" && given.length > 1) {
      reject(entry.key, "one value");
      continue;
    }
    const value = parseValue(entry.schema, given);
    if (value === undefined) reject(entry.key, `text for a ${entry.schema.type ?? "value"}`);
    else next.set(entry.key, value);
  }
  if (errors.length) return { ok: false, errors };
  // `fromEntries` defines properties, so even a state key named `__proto__` stays an own data property.
  const value = Object.fromEntries(next) as Record<string, Json>;
  if (!check(value, "/state", { errors, maxErrors: MAX_ERRORS })) return { ok: false, errors };
  return { ok: true, value };
}

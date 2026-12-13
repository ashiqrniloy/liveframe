// The special forms, whose operands are not plain expressions, and the walk that checks and compiles
// every expression node: constants, arrays, object constructors and operators.
import type { LiveframeError } from "../../errors.ts";
import type { Json } from "../../formats/tree.ts";
import { at, freezeCopy } from "../../internal.ts";
import { isRecord, type LanguageSchema } from "../../schema.ts";
import {
  absent,
  arrayType,
  assume,
  bindName,
  constantType,
  DYNAMIC,
  type ExprType,
  joinTypes,
  MAX_ITEMS,
  nameProblem,
  narrowedBy,
  objectType,
  resolvePath,
  type Scope,
  typeOf,
} from "../scope.ts";
import {
  type Bad,
  type DateOptions,
  formatDate,
  formatNumber,
  isLocaleRecordSchema,
  type LocaleRecord,
  maxFractionOf,
  type NumberOptions,
} from "../format.ts";
import { EAGER, type Eager } from "./operators.ts";
import {
  arrayOf,
  BAD,
  BOOL,
  type Checks,
  charge,
  EXPR_LIMITS,
  type Fn,
  type Frame,
  fail,
  guard,
  INT,
  itemsOf,
  type Kind,
  kindProblem,
  lang,
  type Plain,
  RATE,
  STR,
  type Typed,
  tick,
} from "./types.ts";

type Special = (operand: unknown, scope: Scope, base: string, depth: number, c: Checks) => Typed;

const sub = (expr: unknown, scope: Scope, pointer: string, depth: number, c: Checks) =>
  analyze(expr, scope, pointer, depth + 1, c);

/** Rejects a missing or unknown key of an operator's object operand. */
function exactKeys(operand: unknown, p: string, required: readonly string[], optional: readonly string[], c: Checks) {
  if (!isRecord(operand)) {
    c.reject(p, "Expected an object operand", "invalid-document", `an object with ${required.join(", ")}`);
    return false;
  }
  let ok = true;
  for (const key of Object.keys(operand))
    if (!required.includes(key) && !optional.includes(key)) {
      c.reject(
        at(p, key),
        `Unknown key "${key}"`,
        "invalid-document",
        `one of: ${[...required, ...optional].join(", ")}`,
      );
      ok = false;
    }
  for (const key of required)
    if (!Object.hasOwn(operand, key)) {
      c.reject(at(p, key), `Missing "${key}"`, "invalid-document", `an object with ${required.join(", ")}`);
      ok = false;
    }
  return ok;
}

/** An operand list of the right length, or undefined after reporting. */
function listOf(operand: unknown, p: string, min: number, max: number, c: Checks): readonly unknown[] | undefined {
  if (!Array.isArray(operand) || operand.length < min || operand.length > max) {
    const expected =
      min === max
        ? `a list of ${min} operands`
        : `a list of ${min}${max === Infinity ? " or more" : `–${max}`} operands`;
    c.reject(p, `Expected ${expected}`, "invalid-document", expected);
    return undefined;
  }
  return operand;
}

/** Analyses an operand and reports when it cannot be of `kind`. */
export function operand(expr: unknown, kind: Kind, scope: Scope, pointer: string, depth: number, c: Checks): Typed {
  const typed = sub(expr, scope, pointer, depth, c);
  const problem = kindProblem(typed.type, kind);
  if (problem) {
    c.reject(pointer, `Expected ${problem}`, "invalid-prop", problem);
    return BAD;
  }
  return typed.type.schema === "dynamic" ? { type: typed.type, run: guard(typed.run, kind, pointer) } : typed;
}

function eagerNode(
  name: string,
  def: Eager,
  raw: unknown,
  scope: Scope,
  base: string,
  depth: number,
  c: Checks,
): Typed {
  const p = at(base, name);
  let exprs: readonly unknown[];
  let pointers: string[];
  if (def.single) {
    exprs = [raw];
    pointers = [p];
  } else {
    const fixed = def.args?.length ?? 0;
    const list = listOf(raw, p, def.min ?? fixed, def.rest ? Infinity : fixed, c);
    if (!list) return BAD;
    exprs = list;
    pointers = list.map((_, i) => at(p, i));
  }
  const kindAt = (i: number) => (def.args?.[i] ?? def.rest) as Kind;
  const errors = c.errors.length;
  const typed = exprs.map((e, i) => sub(e, scope, pointers[i] as string, depth, c));
  let ok = true;
  typed.forEach((t, i) => {
    const problem = kindProblem(t.type, kindAt(i));
    if (problem) {
      c.reject(pointers[i] as string, `Expected ${problem}`, "invalid-prop", problem);
      ok = false;
    }
  });
  if (!ok || c.errors.length > errors) return BAD;
  const types = typed.map((t) => t.type);
  def.check?.(types, (i, expected) => {
    c.reject(pointers[i] as string, `Expected ${expected}`, "invalid-prop", expected);
    ok = false;
  });
  if (!ok) return BAD;
  const fns = typed.map((t, i) =>
    t.type.schema === "dynamic" ? guard(t.run, kindAt(i), pointers[i] as string) : t.run,
  );
  const run = def.run;
  const type = def.type(types);
  const [a, b] = fns;
  if (a && fns.length === 1)
    return {
      type,
      run: (f) => {
        tick(f, p);
        return run([a(f)], f, p);
      },
    };
  if (a && b && fns.length === 2)
    return {
      type,
      run: (f) => {
        tick(f, p);
        return run([a(f), b(f)], f, p);
      },
    };
  return {
    type,
    run: (f) => {
      tick(f, p);
      const values = new Array<unknown>(fns.length);
      for (let i = 0; i < fns.length; i++) values[i] = (fns[i] as Fn)(f);
      return run(values, f, p);
    },
  };
}

const SPECIAL: Readonly<Record<string, Special>> = {
  $path(raw, scope, base, _depth, c) {
    const p = at(base, "$path");
    if (typeof raw !== "string") {
      c.reject(p, "Expected a path string", "invalid-document", 'a dotted path like "data.queue.rows"');
      return BAD;
    }
    const found = resolvePath(scope, raw);
    if (!found.ok) {
      c.reject(p, found.message, found.kind, found.expected);
      return BAD;
    }
    const { slot, segments } = found;
    const keys = segments.map(String);
    const indexes = segments.map((s) => (typeof s === "number" ? s : -1));
    const n = segments.length;
    return {
      type: found.type,
      run: (f) => {
        tick(f, p);
        let v = f.slots[slot];
        for (let i = 0; i < n; i++) {
          if (v === null || typeof v !== "object") return absent;
          if (Array.isArray(v)) {
            const j = indexes[i] as number;
            if (j < 0 || j >= v.length) return absent;
            v = v[j];
          } else {
            if (!Object.hasOwn(v, keys[i] as string)) return absent;
            v = (v as Record<string, unknown>)[keys[i] as string];
          }
        }
        return v;
      },
    };
  },

  $lit(raw, scope, base, depth, c) {
    const p = at(base, "$lit");
    const problem = literalProblem(raw, depth, scope);
    if (problem) {
      c.reject(p, problem[1], problem[0], problem[0] === "limit-exceeded" ? "a smaller literal" : "a JSON value");
      return BAD;
    }
    const value = freezeCopy(raw as Json);
    return {
      type: constantType(raw as Json),
      run: (f) => {
        tick(f, p);
        return value;
      },
    };
  },

  $ref(raw, scope, base, _depth, c) {
    const p = at(base, "$ref");
    if (typeof raw !== "string" || raw === "" || raw.length > 128) {
      c.reject(p, "Expected an anchor name", "invalid-document", "a non-empty anchor name");
      return BAD;
    }
    scope.budget.refs.push({ anchor: raw, pointer: p });
    const value = Object.freeze({ $ref: raw });
    const type = typeOf({
      type: "object",
      properties: { $ref: { type: "string", maxLength: 128, enum: [raw] } },
      required: ["$ref"],
      additionalProperties: false,
    });
    return {
      type,
      run: (f) => {
        tick(f, p);
        return value;
      },
    };
  },

  $omit(raw, _scope, base, _depth, c) {
    const p = at(base, "$omit");
    if (raw !== null) {
      c.reject(p, "Expected null", "invalid-document", "null");
      return BAD;
    }
    return {
      type: typeOf("absent", true),
      run: (f) => {
        tick(f, p);
        return absent;
      },
    };
  },

  $has(raw, scope, base, depth, c) {
    const p = at(base, "$has");
    const inner = sub(raw, scope, p, depth, c);
    return {
      type: BOOL,
      run: (f) => {
        tick(f, p);
        return inner.run(f) !== absent;
      },
    };
  },

  $cond(raw, scope, base, depth, c) {
    const p = at(base, "$cond");
    const list = listOf(raw, p, 3, 3, c);
    if (!list) return BAD;
    const test = operand(list[0], "bool", scope, at(p, 0), depth, c);
    const then = sub(list[1], assume(scope, narrowedBy(list[0])), at(p, 1), depth, c);
    const otherwise = sub(list[2], scope, at(p, 2), depth, c);
    const [t, y, n] = [test.run, then.run, otherwise.run];
    return {
      type: joinTypes(then.type, otherwise.type),
      run: (f) => {
        tick(f, p);
        return t(f) === true ? y(f) : n(f);
      },
    };
  },

  $coalesce(raw, scope, base, depth, c) {
    const p = at(base, "$coalesce");
    const list = listOf(raw, p, 2, Infinity, c);
    if (!list) return BAD;
    const typed = list.map((e, i) => sub(e, scope, at(p, i), depth, c));
    const fns = typed.map((t) => t.run);
    let type = typed[0]?.type as ExprType;
    for (const t of typed.slice(1)) type = joinTypes(type, t.type);
    // The result is absent only when every operand is.
    type = typeOf(
      type.schema,
      typed.every((t) => t.type.optional || t.type.schema === "absent"),
    );
    return {
      type,
      run: (f) => {
        tick(f, p);
        for (const fn of fns) {
          const v = fn(f);
          if (v !== absent) return v;
        }
        return absent;
      },
    };
  },

  $and: (raw, scope, base, depth, c) => logic("$and", raw, scope, base, depth, c),
  $or: (raw, scope, base, depth, c) => logic("$or", raw, scope, base, depth, c),

  $let(raw, scope, base, depth, c) {
    const p = at(base, "$let");
    if (!exactKeys(raw, p, ["bind", "in"], [], c)) return BAD;
    const spec = raw as Record<string, unknown>;
    const list = listOf(spec.bind, at(p, "bind"), 1, EXPR_LIMITS.bindings, c);
    if (!list) return BAD;
    let inner = scope;
    const slots: number[] = [];
    const values: Fn[] = [];
    for (const [i, entry] of list.entries()) {
      const ep = at(at(p, "bind"), i);
      if (!exactKeys(entry, ep, ["as", "value"], [], c)) return BAD;
      const item = entry as Record<string, unknown>;
      const value = sub(item.value, inner, at(ep, "value"), depth, c);
      const problem = nameProblem(item.as, inner);
      if (problem) {
        c.reject(at(ep, "as"), `Cannot bind "${String(item.as)}"`, "invalid-document", problem);
        return BAD;
      }
      inner = bindName(inner, item.as as string, value.type);
      slots.push(inner.names.get(item.as as string)?.slot as number);
      values.push(value.run);
    }
    const body = sub(spec.in, inner, at(p, "in"), depth, c);
    return {
      type: body.type,
      run: (f) => {
        tick(f, p);
        for (let i = 0; i < slots.length; i++) f.slots[slots[i] as number] = (values[i] as Fn)(f);
        return body.run(f);
      },
    };
  },

  $filter: (raw, scope, base, depth, c) => iterate("$filter", raw, scope, base, depth, c),
  $map: (raw, scope, base, depth, c) => iterate("$map", raw, scope, base, depth, c),
  $findIndex: (raw, scope, base, depth, c) => iterate("$findIndex", raw, scope, base, depth, c),
  $sort: (raw, scope, base, depth, c) => iterate("$sort", raw, scope, base, depth, c),
  $groupBy: (raw, scope, base, depth, c) => iterate("$groupBy", raw, scope, base, depth, c),
  $formatNumber: (raw, scope, base, depth, c) => format("$formatNumber", raw, scope, base, depth, c),
  $formatDate: (raw, scope, base, depth, c) => format("$formatDate", raw, scope, base, depth, c),
};

/** Every operator the language defines. */
export const OPERATORS: readonly string[] = [...Object.keys(SPECIAL), ...Object.keys(EAGER)];

/** `$and` / `$or`: boolean operands, evaluated left to right until the answer is known. */
function logic(name: "$and" | "$or", raw: unknown, scope: Scope, base: string, depth: number, c: Checks): Typed {
  const p = at(base, name);
  const list = listOf(raw, p, 2, Infinity, c);
  if (!list) return BAD;
  const fns: Fn[] = [];
  let seen = scope;
  list.forEach((e, i) => {
    fns.push(operand(e, "bool", seen, at(p, i), depth, c).run);
    // Later operands of `$and` run only when the earlier ones were true.
    if (name === "$and") seen = assume(seen, narrowedBy(e));
  });
  const stop = name === "$or";
  return {
    type: BOOL,
    run: (f) => {
      tick(f, p);
      for (const fn of fns) if ((fn(f) === true) === stop) return stop;
      return !stop;
    },
  };
}

/** Each literal option a formatting operator takes: its test and what it expects (design N.4, N.7). */
type Option = readonly [(v: unknown) => boolean, string];
const fraction: Option = [
  (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6,
  "an integer from 0 to 6",
];
const OPTIONS: Record<"$formatNumber" | "$formatDate", Readonly<Record<string, Option>>> = {
  $formatNumber: {
    style: [(v) => v === "decimal" || v === "percent", '"decimal" or "percent"'],
    minFraction: fraction,
    maxFraction: fraction,
    grouping: [(v) => typeof v === "boolean", "a boolean"],
  },
  $formatDate: {
    date: [
      (v) => v === "short" || v === "medium" || v === "long" || v === "full",
      '"short", "medium", "long" or "full"',
    ],
    time: [(v) => v === "short" || v === "medium", '"short" or "medium"'],
  },
};
const MAX_OFFSET = 840;

type Format = "$formatNumber" | "$formatDate";

/** The literal options of a formatting operator and its `offset` expression, reported at each bad member. */
function formatOptions(name: Format, raw: unknown, scope: Scope, op: string, depth: number, c: Checks) {
  const fixed: Record<string, unknown> = {};
  let offset: Fn | undefined;
  if (!isRecord(raw) || Object.keys(raw).some((key) => key.startsWith("$"))) {
    c.reject(op, "Expected an object of literal options", "invalid-prop", "an options object");
    return { fixed, offset };
  }
  const allowed = OPTIONS[name];
  const names = [...Object.keys(allowed), ...(name === "$formatDate" ? ["offset"] : [])].join(", ");
  for (const [key, v] of Object.entries(raw)) {
    const mp = at(op, key);
    if (name === "$formatDate" && key === "offset") {
      const typed = operand(v, "int", scope, mp, depth, c);
      const literal = typed.type.literal;
      if (typeof literal === "number" && !(literal >= -MAX_OFFSET && literal <= MAX_OFFSET))
        c.reject(mp, "Expected an offset from -840 to 840 minutes", "invalid-prop", "an integer from -840 to 840");
      offset = typed.run;
    } else if (!Object.hasOwn(allowed, key))
      c.reject(mp, `Unknown option "${key}"`, "invalid-prop", `one of: ${names}`);
    else {
      const [accepts, expected] = allowed[key] as Option;
      if (accepts(v)) fixed[key] = v;
      else c.reject(mp, `Expected a literal ${expected}`, "invalid-prop", expected);
    }
  }
  return { fixed, offset };
}

/** Rejections that need every option: fraction digits out of order, a date with no style. */
function formatOptionsAgree(name: Format, fixed: Record<string, unknown>, op: string, c: Checks) {
  const min = fixed.minFraction;
  if (name === "$formatNumber" && typeof min === "number" && min > maxFractionOf(fixed))
    c.reject(at(op, "minFraction"), "minFraction is above maxFraction", "invalid-prop", "at most maxFraction");
  if (name === "$formatDate" && fixed.date === undefined && fixed.time === undefined)
    c.reject(op, "Expected a date or a time style", "invalid-prop", "an options object with date, time or both");
}

/**
 * `$formatNumber` and `$formatDate`: `[value, options, record]`. The options are literals (a date's `offset` is an
 * integer expression), and the record's static schema is `localeRecordSchema` (design N.1–N.3).
 */
function format(name: Format, raw: unknown, scope: Scope, base: string, depth: number, c: Checks): Typed {
  const p = at(base, name);
  const list = listOf(raw, p, 3, 3, c);
  if (!list) return BAD;
  const errors = c.errors.length;
  const number = name === "$formatNumber";
  const value = operand(list[0], number ? "num" : "str", scope, at(p, 0), depth, c);
  const { fixed, offset } = formatOptions(name, list[1], scope, at(p, 1), depth, c);
  if (c.errors.length === errors) formatOptionsAgree(name, fixed, at(p, 1), c);
  const record = sub(list[2], scope, at(p, 2), depth, c);
  const schema = lang(record.type);
  if (c.errors.length === errors && (record.type.optional || !schema || !isLocaleRecordSchema(schema)))
    c.reject(at(p, 2), "Expected a locale record", "invalid-prop", "the locale record schema (localeRecordSchema)");
  if (c.errors.length > errors) return BAD;
  const [read, readRecord] = [value.run, record.run];
  const rate = number ? RATE.formatNumber : RATE.formatDate;
  const bad: Bad = (i, message, member) => fail(member ? at(at(p, i), member) : at(p, i), message);
  return {
    type: STR,
    run: (f) => {
      tick(f, p);
      const v = read(f);
      const minutes = offset ? (offset(f) as number) : 0;
      const locale = readRecord(f) as LocaleRecord;
      charge(f, p, 1, rate);
      const out = number
        ? formatNumber(v as number, fixed as NumberOptions, locale, bad)
        : formatDate(v as string, fixed as DateOptions, minutes, locale, bad);
      charge(f, p, out.length * 2, RATE.stringCopy);
      return out;
    },
  };
}

type Iteration = "$filter" | "$map" | "$findIndex" | "$sort" | "$groupBy";
const BODY = { $filter: "where", $map: "value", $findIndex: "where", $sort: "by", $groupBy: "key" } as const;
const RESULT: Record<Iteration, Kind> = {
  $filter: "bool",
  $map: "any",
  $findIndex: "bool",
  $sort: "numOrStr",
  $groupBy: "scalar",
};

/** The operand's keys, and for `$sort` its `as`/`by` pairing and literal `order`. */
function iterationKeys(name: Iteration, raw: unknown, p: string, c: Checks): boolean {
  if (name !== "$sort") return exactKeys(raw, p, ["in", "as", BODY[name]], ["index"], c);
  if (!exactKeys(raw, p, ["in"], ["as", "by", "order"], c)) return false;
  const spec = raw as Record<string, unknown>;
  if (Object.hasOwn(spec, "as") !== Object.hasOwn(spec, "by")) {
    c.reject(p, "`as` and `by` come together or not at all", "invalid-document", "both as and by, or neither");
    return false;
  }
  if (Object.hasOwn(spec, "order") && spec.order !== "asc" && spec.order !== "desc") {
    c.reject(at(p, "order"), 'Expected "asc" or "desc"', "invalid-prop", '"asc" or "desc"');
    return false;
  }
  return true;
}

type Bind = (f: Frame, item: unknown, i: number) => void;

/** Binds `as` (and `index`) when present: the inner scope and a binder, or undefined after reporting. */
function bindItem(
  spec: Record<string, unknown>,
  itemSchema: LanguageSchema | undefined,
  scope: Scope,
  p: string,
  c: Checks,
): { inner: Scope; bind: Bind } | undefined {
  let inner = scope;
  let itemSlot = -1;
  let indexSlot = -1;
  for (const [key, type] of [
    ["as", itemSchema ? typeOf(itemSchema) : DYNAMIC],
    ["index", typeOf({ type: "integer", minimum: 0 })],
  ] as const) {
    if (!Object.hasOwn(spec, key)) continue;
    const problem = nameProblem(spec[key], inner);
    if (problem) {
      c.reject(at(p, key), `Cannot bind "${String(spec[key])}"`, "invalid-document", problem);
      return undefined;
    }
    inner = bindName(inner, spec[key] as string, type);
    const slot = inner.names.get(spec[key] as string)?.slot as number;
    if (key === "as") itemSlot = slot;
    else indexSlot = slot;
  }
  const bind: Bind = (f, item, i) => {
    if (itemSlot >= 0) f.slots[itemSlot] = item;
    if (indexSlot >= 0) f.slots[indexSlot] = i;
  };
  return { inner, bind };
}

/**
 * `$filter`, `$map`, `$findIndex`, `$sort` and `$groupBy` over an input array, binding the item (and
 * optionally its index). `$sort` binds nothing when it sorts the items themselves.
 */
function iterate(name: Iteration, raw: unknown, scope: Scope, base: string, depth: number, c: Checks): Typed {
  const p = at(base, name);
  const body = BODY[name];
  if (!iterationKeys(name, raw, p, c)) return BAD;
  const spec = raw as Record<string, unknown>;
  const source = operand(spec.in, "arr", scope, at(p, "in"), depth, c);
  const itemSchema = itemsOf(source.type);
  const bound = bindItem(spec, itemSchema, scope, p, c);
  if (!bound) return BAD;
  const keyed = Object.hasOwn(spec, body);
  const result = keyed ? operand(spec[body], RESULT[name], bound.inner, at(p, body), depth, c) : undefined;
  // A `$sort` without `by` sorts the items themselves.
  const itemProblem = !keyed && itemSchema ? kindProblem(typeOf(itemSchema), "numOrStr") : undefined;
  if (itemProblem) c.reject(at(p, "in"), `Expected ${itemProblem}`, "invalid-prop", itemProblem);
  if (source === BAD || result === BAD || itemProblem) return BAD;
  const list = source.run;
  const test = result?.run as Fn;
  const { bind } = bound;
  const sourceSchema = lang(source.type);
  if (name === "$sort")
    return {
      type: typeOf(sourceSchema ?? "dynamic"),
      run: sortRun(p, at(p, keyed ? "by" : "in"), list, result?.run, bind, spec.order === "desc"),
    };
  if (name === "$groupBy") return groupBy(p, source.type, (result as Typed).type, list, test, bind);
  if (name === "$findIndex") return { type: INT, run: findIndexRun(p, list, test, bind) };
  if (name === "$filter") return { type: typeOf(sourceSchema ?? "dynamic"), run: filterRun(p, list, test, bind) };
  const outSchema = lang((result as Typed).type);
  return { type: outSchema ? arrayOf(outSchema, maxItemsOf(source.type)) : DYNAMIC, run: mapRun(p, list, test, bind) };
}

const maxItemsOf = (t: ExprType) => (lang(t) as Extract<Plain, { type: "array" }> | undefined)?.maxItems ?? MAX_ITEMS;

function findIndexRun(p: string, list: Fn, test: Fn, bind: Bind): Fn {
  return (f) => {
    tick(f, p);
    const items = list(f) as readonly unknown[];
    for (let i = 0; i < items.length; i++) {
      charge(f, p, 1, RATE.collectionItem);
      bind(f, items[i], i);
      if (test(f) === true) return i;
    }
    return -1;
  };
}

function filterRun(p: string, list: Fn, test: Fn, bind: Bind): Fn {
  return (f) => {
    tick(f, p);
    const items = list(f) as readonly unknown[];
    charge(f, p, items.length, RATE.collectionItem);
    const out: unknown[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      bind(f, item, i);
      if (test(f) === true) {
        charge(f, p, 1, RATE.collectionItem);
        out.push(item);
      }
    }
    return out;
  };
}

function mapRun(p: string, list: Fn, value: Fn, bind: Bind): Fn {
  return (f) => {
    tick(f, p);
    const items = list(f) as readonly unknown[];
    charge(f, p, items.length * 2, RATE.collectionItem);
    const out = new Array<unknown>(items.length);
    for (let i = 0; i < items.length; i++) {
      bind(f, items[i], i);
      out[i] = value(f);
    }
    return out;
  };
}

/** `$groupBy`: `[{ key, items }]` in first-seen order, keys compared by type and value (SameValueZero). */
function groupBy(p: string, source: ExprType, keyType: ExprType, list: Fn, key: Fn, bind: Bind): Typed {
  const group = lang(
    objectType([
      ["key", typeOf(lang(keyType) ?? "dynamic")],
      ["items", typeOf(lang(source) ?? "dynamic")],
    ]),
  );
  return {
    type: group ? arrayOf(group, maxItemsOf(source)) : DYNAMIC,
    run: (f) => {
      tick(f, p);
      const items = list(f) as readonly unknown[];
      charge(f, p, items.length * 2, RATE.collectionItem);
      charge(f, p, items.length, RATE.groupItem);
      const groups = new Map<unknown, unknown[]>();
      let units = 0;
      for (let i = 0; i < items.length; i++) {
        bind(f, items[i], i);
        const k = key(f);
        if (typeof k === "string") units += k.length;
        const members = groups.get(k);
        if (members) members.push(items[i]);
        else groups.set(k, [items[i]]);
      }
      charge(f, p, units, RATE.objectKey);
      return Array.from(groups, ([k, members]) => ({ key: k, items: members }));
    },
  };
}

/**
 * `$sort`: keys of one type, numbers ascending and strings by code point, through the library's own
 * stable merge sort, so every engine makes the same comparisons and spends the same steps (spec §7.6).
 */
function sortRun(p: string, keyPointer: string, list: Fn, key: Fn | undefined, bind: Bind, desc: boolean): Fn {
  return (f) => {
    tick(f, p);
    const items = list(f) as readonly unknown[];
    const n = items.length;
    charge(f, p, n * 2, RATE.collectionItem);
    charge(f, p, n < 2 ? 0 : n * (32 - Math.clz32(n - 1)), RATE.compare);
    const keys = new Array<unknown>(n);
    let text: boolean | undefined;
    for (let i = 0; i < n; i++) {
      if (key) bind(f, items[i], i);
      const k = key ? key(f) : items[i];
      const isText = typeof k === "string";
      if (!isText && typeof k !== "number")
        fail(keyPointer, "Expected a number or a string", "invalid-prop", "a number or a string");
      if (text !== undefined && text !== isText)
        fail(keyPointer, "Expected keys of one type", "invalid-prop", "keys of one type");
      text = isText;
      keys[i] = k;
    }
    const ascending = text
      ? (a: number, b: number) => compareText(keys[a] as string, keys[b] as string, f, p)
      : (a: number, b: number) => (keys[a] as number) - (keys[b] as number);
    const order = mergeSort(n, desc ? (a, b) => ascending(b, a) : ascending);
    return order.map((i) => items[i]);
  };
}

/** Bottom-up merge sort of the indexes 0..n-1: stable, at most n·⌈log₂ n⌉ comparisons. */
function mergeSort(n: number, compare: (a: number, b: number) => number): number[] {
  let from = Array.from({ length: n }, (_, i) => i);
  let to = new Array<number>(n);
  for (let width = 1; width < n; width *= 2) {
    for (let low = 0; low < n; low += 2 * width) {
      const middle = Math.min(low + width, n);
      const high = Math.min(low + 2 * width, n);
      let i = low;
      let j = middle;
      let k = low;
      while (i < middle && j < high)
        to[k++] = compare(from[i] as number, from[j] as number) <= 0 ? (from[i++] as number) : (from[j++] as number);
      while (i < middle) to[k++] = from[i++] as number;
      while (j < high) to[k++] = from[j++] as number;
    }
    [from, to] = [to, from];
  }
  return from;
}

/** Code-point order over UTF-16: surrogates rank above U+E000–U+FFFF. Pays for the units it read. */
function compareText(a: string, b: string, f: Frame, p: string): number {
  const shorter = Math.min(a.length, b.length);
  let i = 0;
  while (i < shorter && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  charge(f, p, i + 1, RATE.compareUnit);
  if (i === shorter) return a.length - b.length;
  return codePointRank(a.charCodeAt(i)) - codePointRank(b.charCodeAt(i));
}

const codePointRank = (unit: number) => (unit < 0xd800 ? unit : unit >= 0xe000 ? unit - 0x800 : unit + 0x2000);

const limitsOf = (scope: Scope) => scope.restrict ?? EXPR_LIMITS;

/** Why a `$lit` payload is not a JSON value within bounds, counting its values as expression nodes. */
function literalProblem(value: unknown, depth: number, scope: Scope): [LiveframeError["kind"], string] | undefined {
  const { depth: maxDepth, nodes: maxNodes } = limitsOf(scope);
  if (++scope.budget.nodes > maxNodes) return ["limit-exceeded", `Expected at most ${maxNodes} expression nodes`];
  if (depth > maxDepth) return ["limit-exceeded", `Expected at most ${maxDepth} levels of nesting`];
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number")
    return Number.isFinite(value) ? undefined : ["invalid-document", "Expected a finite number"];
  if (Array.isArray(value)) {
    for (const member of value) {
      const problem = literalProblem(member, depth + 1, scope);
      if (problem) return problem;
    }
    return;
  }
  if (!isRecord(value)) return ["invalid-document", "Expected a JSON value"];
  for (const member of Object.values(value)) {
    const problem = literalProblem(member, depth + 1, scope);
    if (problem) return problem;
  }
}

function constant(value: Json, p: string): Typed {
  return {
    type: constantType(value),
    run: (f) => {
      tick(f, p);
      return value;
    },
  };
}

export function analyze(expr: unknown, scope: Scope, base: string, depth: number, c: Checks): Typed {
  const limits = limitsOf(scope);
  if (depth > limits.depth) {
    c.reject(
      base,
      `Expected at most ${limits.depth} levels of nesting`,
      "limit-exceeded",
      `at most ${limits.depth} levels`,
    );
    return BAD;
  }
  if (++scope.budget.nodes > limits.nodes) {
    // Reported where the bound is crossed; the nodes after it only repeat the news.
    if (scope.budget.nodes === limits.nodes + 1)
      c.reject(
        base,
        `Expected at most ${limits.nodes} expression nodes`,
        "limit-exceeded",
        `at most ${limits.nodes} nodes`,
      );
    return BAD;
  }
  if (expr === null || typeof expr === "string" || typeof expr === "boolean") return constant(expr, base);
  if (typeof expr === "number") {
    if (Number.isFinite(expr)) return constant(expr, base);
    c.reject(base, "Expected a finite number", "invalid-document", "a finite number");
    return BAD;
  }
  if (Array.isArray(expr)) {
    const typed = expr.map((member, i) => sub(member, scope, at(base, i), depth, c));
    const fns = typed.map((t) => t.run);
    return {
      type: arrayType(typed.map((t) => t.type)),
      run: (f) => {
        tick(f, base);
        const out: unknown[] = [];
        for (const fn of fns) {
          const v = fn(f);
          if (v !== absent) out.push(v);
        }
        return out;
      },
    };
  }
  if (!isRecord(expr)) {
    c.reject(base, "Expected a JSON value", "invalid-document", "a JSON value");
    return BAD;
  }
  const keys = Object.keys(expr);
  const operators = keys.filter((key) => key.startsWith("$"));
  if (!operators.length) return objectConstructor(expr, keys, scope, base, depth, c);
  const name = keys[0] as string;
  if (keys.length !== 1) {
    c.reject(
      base,
      "An operator object has exactly one $-key and nothing else",
      "invalid-document",
      "exactly one $-key",
    );
    return BAD;
  }
  // Only a template's tree expression may hold `$embed`; it is replaced before any expression runs (spec §7.6).
  if (name === "$embed" && scope.restrict?.operators.has(name))
    return {
      type: DYNAMIC,
      run: () => {
        throw new Error("A $embed was evaluated before its template expanded");
      },
    };
  const known = Object.hasOwn(SPECIAL, name) || Object.hasOwn(EAGER, name);
  if (known && scope.restrict && !scope.restrict.operators.has(name)) {
    c.reject(
      at(base, name),
      `Operator ${name} is not allowed here`,
      "invalid-prop",
      "an operator allowed in a tree expression",
    );
    return BAD;
  }
  if (Object.hasOwn(SPECIAL, name)) return (SPECIAL[name] as Special)(expr[name], scope, base, depth, c);
  if (Object.hasOwn(EAGER, name)) return eagerNode(name, EAGER[name] as Eager, expr[name], scope, base, depth, c);
  c.reject(at(base, name), `Unknown operator ${name}`, "invalid-document", `one of: ${OPERATORS.join(", ")}`);
  return BAD;
}

function objectConstructor(
  expr: Record<string, unknown>,
  keys: readonly string[],
  scope: Scope,
  base: string,
  depth: number,
  c: Checks,
): Typed {
  const typed: (readonly [string, Typed])[] = [];
  for (const key of keys) {
    const pointer = at(base, key);
    if (key === "__proto__") c.reject(pointer, 'The key "__proto__" is not allowed', "invalid-document", "another key");
    else typed.push([key, sub(expr[key], scope, pointer, depth, c)]);
  }
  return {
    type: objectType(typed.map(([key, t]) => [key, t.type])),
    run: (f) => {
      tick(f, base);
      const out: Record<string, unknown> = {};
      for (const [key, t] of typed) {
        const v = t.run(f);
        if (v !== absent) out[key] = v;
      }
      return out;
    },
  };
}

import { LiveframeFailure } from "../errors.ts";
import type { Catalog } from "../formats/catalog.ts";

type PlainObject = Record<string, unknown>;
type ValueNorm = (value: unknown, pointer: string) => unknown;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const UNARY_OPS = new Set([
  "$path",
  "$lit",
  "$ref",
  "$omit",
  "$has",
  "$not",
  "$len",
  "$text",
  "$lower",
  "$sum",
  "$min",
  "$max",
  "$flat",
  "$fromEntries",
]);
const BINDER_BODY: Readonly<Record<string, string>> = {
  $filter: "where",
  $map: "value",
  $findIndex: "where",
  $groupBy: "key",
};

function isRecord(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEntries(value: unknown): value is { readonly $entries: readonly unknown[] } {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === "$entries" && Array.isArray(value.$entries);
}

function assertSafeKey(key: string, pointer: string): void {
  if (FORBIDDEN_KEYS.has(key))
    throw new LiveframeFailure([{ kind: "invalid-prop", pointer, message: `Forbidden key: ${key}` }]);
}

function expandEntriesArray(items: readonly unknown[], pointer: string, mapValue: ValueNorm): PlainObject {
  const out: PlainObject = {};
  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    if (!isRecord(entry) || typeof entry.key !== "string") continue;
    assertSafeKey(entry.key, `${pointer}/${i}/key`);
    out[entry.key] = mapValue(entry.value, `${pointer}/${i}/value`);
  }
  return out;
}

function normStrictValue(value: unknown, pointer: string): unknown {
  if (Array.isArray(value)) return value.map((item, i) => normStrictValue(item, `${pointer}/${i}`));
  if (!isRecord(value)) return value;
  if (isEntries(value)) return expandEntriesArray(value.$entries, `${pointer}/$entries`, normStrictValue);
  const out: PlainObject = {};
  for (const [k, v] of Object.entries(value)) {
    assertSafeKey(k, `${pointer}/${k}`);
    out[k] = normStrictValue(v, `${pointer}/${k}`);
  }
  return out;
}

function normBinderOp(op: string, args: readonly unknown[], pointer: string): PlainObject {
  const bodyKey = BINDER_BODY[op] as string;
  const out: PlainObject = {
    in: normStrictExpr(args[0], `${pointer}/0`),
    as: args[1],
    [bodyKey]: normStrictExpr(args[2], `${pointer}/2`),
  };
  if (typeof args[3] === "string" && args[3].length > 0) out.index = args[3];
  return { [op]: out };
}

function normSortOp(args: readonly unknown[], pointer: string): PlainObject {
  const out: PlainObject = { in: normStrictExpr(args[0], `${pointer}/0`) };
  if (typeof args[1] === "string" && args[1].length > 0) out.order = args[1];
  if (typeof args[2] === "string" && args[2].length > 0) out.as = args[2];
  if (args[3] !== undefined && args[3] !== null) out.by = normStrictExpr(args[3], `${pointer}/3`);
  return { $sort: out };
}

function normLetOp(args: readonly unknown[], pointer: string): PlainObject {
  const bind: PlainObject[] = [];
  for (let i = 0; i + 1 < args.length - 1; i += 2) {
    bind.push({ as: args[i], value: normStrictExpr(args[i + 1], `${pointer}/${i + 1}`) });
  }
  const body = args.length > 0 ? normStrictExpr(args[args.length - 1], `${pointer}/${args.length - 1}`) : null;
  return { $let: { bind, in: body } };
}

function normOpCall(op: string, args: readonly unknown[], pointer: string): PlainObject {
  if (op === "$omit") return { $omit: null };
  if (op in BINDER_BODY) return normBinderOp(op, args, pointer);
  if (op === "$sort") return normSortOp(args, pointer);
  if (op === "$let") return normLetOp(args, pointer);
  if (op === "$lit")
    return {
      $lit:
        args.length === 1
          ? normStrictValue(args[0], `${pointer}/0`)
          : args.map((item, i) => normStrictValue(item, `${pointer}/${i}`)),
    };
  if (UNARY_OPS.has(op)) return { [op]: args.length > 0 ? normStrictExpr(args[0], `${pointer}/0`) : null };
  return { [op]: args.map((item, i) => normStrictExpr(item, `${pointer}/${i}`)) };
}

function normStrictExpr(value: unknown, pointer: string): unknown {
  if (Array.isArray(value)) return value.map((item, i) => normStrictExpr(item, `${pointer}/${i}`));
  if (!isRecord(value)) return value;
  if (isEntries(value)) return expandEntriesArray(value.$entries, `${pointer}/$entries`, normStrictExpr);
  if (typeof value.$op === "string" && Array.isArray(value.args) && Object.keys(value).length === 2) {
    return normOpCall(value.$op, value.args, `${pointer}/args`);
  }
  const out: PlainObject = {};
  for (const [k, v] of Object.entries(value)) {
    assertSafeKey(k, `${pointer}/${k}`);
    out[k] = normStrictExpr(v, `${pointer}/${k}`);
  }
  return out;
}

function applyIntentExtras(out: PlainObject, args: PlainObject): void {
  if ("$bind" in args) out.bind = args.$bind;
  if (args.$bindAll === true) out.bindAll = true;
  if ("$local" in args) out.local = args.$local;
  if ("$fromLocal" in args) out.fromLocal = args.$fromLocal;
  if ("$op" in args) out.op = args.$op;
}

function normStrictIntent(value: unknown, pointer: string, normVal: ValueNorm): unknown {
  if (!isRecord(value)) return value;
  const type = value.type;
  const target = value.target;
  const hasValue = value.hasValue === true;
  const rawArgs = Array.isArray(value.args) ? expandEntriesArray(value.args, `${pointer}/args`, normVal) : {};

  if (type === "setState") {
    const out: PlainObject = { type: "setState", key: target };
    if (hasValue) out.value = normVal(value.value, `${pointer}/value`);
    applyIntentExtras(out, rawArgs);
    return out;
  }
  if (type === "setLocal") {
    const out: PlainObject = { type: "setLocal", key: target };
    if (hasValue) out.value = normVal(value.value, `${pointer}/value`);
    applyIntentExtras(out, rawArgs);
    return out;
  }
  if (type === "navigate") {
    return { type: "navigate", to: typeof target === "string" ? normVal(target, `${pointer}/target`) : target };
  }
  if (type === "action") {
    const actionArgs: PlainObject = {};
    for (const [k, v] of Object.entries(rawArgs)) {
      if (!k.startsWith("$")) actionArgs[k] = v;
    }
    const out: PlainObject = { type: "action", name: target, args: actionArgs };
    applyIntentExtras(out, rawArgs);
    return out;
  }
  return { ...value };
}

function buildElementNode(raw: PlainObject, pointer: string): PlainObject {
  const kind = raw.kind;
  const out: PlainObject = { kind };
  if (typeof raw.variant === "string" && raw.variant.length > 0) out.variant = raw.variant;
  if (Array.isArray(raw.props) && raw.props.length > 0)
    out.props = expandEntriesArray(raw.props, `${pointer}/props`, normStrictValue);
  if (Array.isArray(raw.style) && raw.style.length > 0)
    out.style = expandEntriesArray(raw.style, `${pointer}/style`, normStrictValue);
  if (Array.isArray(raw.events) && raw.events.length > 0)
    out.events = expandEntriesArray(raw.events, `${pointer}/events`, (ev, p) =>
      normStrictIntent(ev, p, normStrictValue),
    );
  if (Array.isArray(raw.attrs)) {
    for (let i = 0; i < raw.attrs.length; i++) {
      const entry = raw.attrs[i];
      if (!isRecord(entry) || typeof entry.key !== "string") continue;
      assertSafeKey(entry.key, `${pointer}/attrs/${i}/key`);
      out[entry.key] = normStrictValue(entry.value, `${pointer}/attrs/${i}/value`);
    }
  }
  return out;
}

function applyTemplateDirectives(
  out: PlainObject,
  directives: readonly unknown[],
  pointer: string,
): string | undefined {
  let useName: string | undefined;
  const each: PlainObject = {};
  const lets: PlainObject[] = [];
  let pendingLetAs: string | undefined;

  for (let i = 0; i < directives.length; i++) {
    const entry = directives[i];
    if (!isRecord(entry) || typeof entry.key !== "string") continue;
    const val = normStrictExpr(entry.value, `${pointer}/directives/${i}/value`);
    const k = entry.key;
    if (k === "$use" && typeof val === "string") useName = val;
    else if (k === "eachIn") each.in = val;
    else if (k === "eachAs") each.as = val;
    else if (k === "eachIndex" && typeof val === "string" && val.length > 0) each.index = val;
    else if (k === "eachKey") each.key = val;
    else if (k === "letAs" && typeof val === "string") pendingLetAs = val;
    else if (k === "letValue" && pendingLetAs !== undefined) {
      lets.push({ as: pendingLetAs, value: val });
      pendingLetAs = undefined;
    } else {
      assertSafeKey(k, `${pointer}/directives/${i}/key`);
      out[k] = val;
    }
  }
  if (lets.length > 0) out.$let = lets;
  if (Object.keys(each).length > 0) out.$each = each;
  return useName;
}

function buildTemplateNode(raw: PlainObject, pointer: string): PlainObject {
  const out: PlainObject = {};
  const useName = Array.isArray(raw.directives) ? applyTemplateDirectives(out, raw.directives, pointer) : undefined;
  if (raw.kind === "$use") {
    const useNode: PlainObject = { $use: useName ?? "" };
    if (Array.isArray(raw.props) && raw.props.length > 0)
      useNode.with = expandEntriesArray(raw.props, `${pointer}/props`, normStrictExpr);
    return { ...useNode, ...out };
  }
  const node: PlainObject = { kind: raw.kind };
  if (typeof raw.variant === "string" && raw.variant.length > 0) node.variant = raw.variant;
  if (Array.isArray(raw.props) && raw.props.length > 0)
    node.props = expandEntriesArray(raw.props, `${pointer}/props`, normStrictExpr);
  if (Array.isArray(raw.style) && raw.style.length > 0)
    node.style = expandEntriesArray(raw.style, `${pointer}/style`, normStrictExpr);
  if (Array.isArray(raw.events) && raw.events.length > 0)
    node.events = expandEntriesArray(raw.events, `${pointer}/events`, (ev, p) =>
      normStrictIntent(ev, p, normStrictExpr),
    );
  return { ...node, ...out };
}

type NodeRecord = {
  readonly id: string;
  readonly parent: string;
  readonly node: PlainObject;
  readonly pointer: string;
};

function parseNodeTable(
  nodes: readonly unknown[],
  buildNode: (raw: PlainObject, pointer: string) => PlainObject,
): NodeRecord[] {
  const records: NodeRecord[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < nodes.length; i++) {
    const raw = nodes[i];
    const pointer = `/nodes/${i}`;
    if (!isRecord(raw) || typeof raw.id !== "string" || raw.id.length === 0)
      throw new LiveframeFailure([
        { kind: "invalid-document", pointer: `${pointer}/id`, message: "Expected non-empty node id" },
      ]);
    if (seen.has(raw.id))
      throw new LiveframeFailure([
        { kind: "invalid-document", pointer: `${pointer}/id`, message: `Duplicate node id: ${raw.id}` },
      ]);
    seen.add(raw.id);
    const parent = raw.parent === null ? "" : typeof raw.parent === "string" ? raw.parent : undefined;
    if (parent === undefined)
      throw new LiveframeFailure([
        { kind: "invalid-document", pointer: `${pointer}/parent`, message: "Expected parent id string" },
      ]);
    records.push({ id: raw.id, parent, node: buildNode(raw, pointer), pointer });
  }
  return records;
}

function wireChildren(records: readonly NodeRecord[], byId: ReadonlyMap<string, NodeRecord>): void {
  const childrenByParent = new Map<string, PlainObject[]>();
  for (const record of records) {
    if (record.parent === "" || record.parent.startsWith("@")) continue;
    if (!byId.has(record.parent))
      throw new LiveframeFailure([
        {
          kind: "invalid-document",
          pointer: `${record.pointer}/parent`,
          message: `Unknown parent node: ${record.parent}`,
        },
      ]);
    const list = childrenByParent.get(record.parent) ?? [];
    list.push(record.node);
    childrenByParent.set(record.parent, list);
  }
  for (const [parentId, children] of childrenByParent) {
    const parent = byId.get(parentId);
    if (parent) parent.node.children = children;
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const checkCycle = (id: string, pointer: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id))
      throw new LiveframeFailure([
        { kind: "invalid-document", pointer, message: `Cyclic parent reference at node: ${id}` },
      ]);
    visiting.add(id);
    const rec = byId.get(id);
    if (rec && rec.parent !== "" && !rec.parent.startsWith("@")) checkCycle(rec.parent, rec.pointer);
    visiting.delete(id);
    visited.add(id);
  };
  for (const record of records) checkCycle(record.id, record.pointer);
}

function findRoot(records: readonly NodeRecord[], rootParent: string): PlainObject | undefined {
  let root: NodeRecord | undefined;
  for (const record of records) {
    if (record.parent !== rootParent) continue;
    if (root)
      throw new LiveframeFailure([
        {
          kind: "invalid-document",
          pointer: `${record.pointer}/parent`,
          message: `Multiple root nodes for "${rootParent}"`,
        },
      ]);
    root = record;
  }
  return root?.node;
}

function buildComponentParams(params: readonly unknown[], pointer: string): PlainObject {
  const properties: PlainObject = {};
  const required: string[] = [];
  for (let i = 0; i < params.length; i++) {
    const field = params[i];
    if (!isRecord(field) || typeof field.name !== "string") continue;
    assertSafeKey(field.name, `${pointer}/${i}/name`);
    const type = field.type;
    properties[field.name] = type === "string" ? { type: "string", maxLength: 1024 } : { type };
    if (field.required === true) required.push(field.name);
  }
  return { type: "object", properties, required, additionalProperties: false };
}

/**
 * Convert a strict structured-output element document (from `generateElementsSchema(..., { strict: true })`)
 * into the ordinary element JSON shape for `renderElements`. Reconstructs the tree from the flat `nodes`
 * table (`id`/`parent`), expands entry arrays and `{ $entries }` maps, and leaves catalog validation to
 * `renderElements` (law 2).
 */
export function normalizeStrictElements(input: unknown, _catalog: Catalog): unknown {
  if (!isRecord(input) || !Array.isArray(input.nodes)) return input;
  const records = parseNodeTable(input.nodes, buildElementNode);
  const byId = new Map(records.map((record) => [record.id, record]));
  wireChildren(records, byId);
  const root = findRoot(records, "");
  if (!root)
    throw new LiveframeFailure([
      { kind: "invalid-document", pointer: "/nodes", message: 'Expected one root node with parent ""' },
    ]);
  return root;
}

/**
 * Convert a strict structured-output template or `{ bound: true }` document (from
 * `generateTemplateSchema(..., { strict: true })`) into the ordinary template shape for `validateTemplate`
 * or `renderBound`. Reconstructs the root (and any `@ComponentName` component roots) from `nodes`, expands
 * uniform `{ $op, args }` expressions and entry arrays, and leaves validation as the sole authority (law 2).
 */
export function normalizeStrictTemplate(
  input: unknown,
  _catalog: Catalog,
  options?: { readonly bound?: boolean },
): unknown {
  if (!isRecord(input) || !Array.isArray(input.nodes)) return input;
  const records = parseNodeTable(input.nodes, buildTemplateNode);
  const byId = new Map(records.map((record) => [record.id, record]));
  wireChildren(records, byId);
  const root = findRoot(records, "");
  if (!root)
    throw new LiveframeFailure([
      { kind: "invalid-document", pointer: "/nodes", message: 'Expected one root node with parent ""' },
    ]);
  if (options?.bound) return root;

  const out: PlainObject = { format: input.format, root };
  if (Array.isArray(input.components) && input.components.length > 0) {
    const components: PlainObject = {};
    for (let i = 0; i < input.components.length; i++) {
      const comp = input.components[i];
      if (!isRecord(comp) || typeof comp.name !== "string") continue;
      assertSafeKey(comp.name, `/components/${i}/name`);
      const compRoot = findRoot(records, `@${comp.name}`);
      if (!compRoot)
        throw new LiveframeFailure([
          {
            kind: "invalid-document",
            pointer: `/components/${i}`,
            message: `Missing root node with parent "@${comp.name}"`,
          },
        ]);
      components[comp.name] = {
        params: buildComponentParams(Array.isArray(comp.params) ? comp.params : [], `/components/${i}/params`),
        root: compRoot,
      };
    }
    out.components = components;
  }
  return out;
}

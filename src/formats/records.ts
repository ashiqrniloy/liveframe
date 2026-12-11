import type { LiveframeError, Result } from "../errors.ts";
import { at } from "../internal.ts";
import { bool, type Infer, int, isRecord, obj, record, str } from "../schema.ts";
import { checkFormat } from "./check.ts";
import { validateJson } from "./json.ts";
import { type Json, treeSchema } from "./tree.ts";

const name = str({ maxLength: 128, pattern: "^.+$" });
const id = str({ maxLength: 128, pattern: "^[a-z][a-zA-Z0-9.-]*$" });
/** The package hash form (`src/formats/package.ts`); a pin names the content a placement approved. */
const hash = str({ maxLength: 71, pattern: "^sha256-[0-9a-f]{64}$" });
/** Where a placement sits among its slot's placements: a host draws them by `(order ?? 0, id)` (spec §7.4). */
const order = int({ minimum: 0, maximum: 2147483647 });
/** A placement's revision for `putPlacementIf`; a placement without one reads as revision 0 (spec §7.4). */
const revision = int({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
/** A dotted path of at most 8 identifiers: the manifest's binding path and a placement binding's `state`. */
export const bindingPath = str({
  maxLength: 512,
  pattern: "^[a-zA-Z_$][a-zA-Z0-9_$]*(\\.[a-zA-Z_$][a-zA-Z0-9_$]*){0,7}$",
});
/** At most this many params keys a placement binds to other placements' state (spec §7.4). */
export const MAX_BINDINGS = 16;
const bindingFields = obj({ placement: name, state: bindingPath }, { default: bool() });
/** One bound params key: read `state` from placement `placement`'s state in the reader's scope (spec §7.4). */
type Binding = { readonly placement: string; readonly state: string; readonly default?: Json };
const widget = obj({ id, version: name }, { hash });
const placementFields = obj({ id: name, slot: name, widget, params: bool() }, { order, hidden: bool(), revision });
export type Placement = Omit<Infer<typeof placementFields>, "params"> & {
  readonly params: Json;
  readonly bind?: Readonly<Record<string, Binding>>;
};
/** The scope an override applies in: 1–128 code points of host data, like a state scope (spec §7.4). */
const overrideScope = str({ minLength: 1, maxLength: 128 });
const overrideFields = obj({
  placementId: name,
  scope: overrideScope,
  revision,
  set: { ...obj({}, { params: bool(), widget, slot: name, order, hidden: bool() }), minProperties: 1 },
});
/** What one scope changes on a base placement (spec §7.4); `resolvePlacement` merges it. Grants nothing. */
export type PlacementOverride = Omit<Infer<typeof overrideFields>, "set"> & {
  readonly set: {
    readonly params?: Readonly<Record<string, Json>>;
    readonly widget?: Placement["widget"];
    readonly slot?: string;
    readonly order?: number;
    readonly hidden?: boolean;
  };
};
const styleFields = obj({
  kind: str({ maxLength: 12, enum: ["theme", "designSystem"] }),
  id,
  version: name,
  body: bool(),
});
export type StyleRecord = Omit<Infer<typeof styleFields>, "body"> & { readonly body: Json };
const json = { $ref: "#/$defs/json" } as const;
export const placementSchema = {
  ...placementFields,
  properties: {
    ...placementFields.properties,
    params: json,
    bind: {
      ...record("^.+$", { ...bindingFields, properties: { ...bindingFields.properties, default: json } }, MAX_BINDINGS),
      minProperties: 1,
      propertyNames: name,
    },
  },
  $defs: { json: treeSchema.$defs.json },
} as const;
export const placementOverrideSchema = {
  ...overrideFields,
  properties: {
    ...overrideFields.properties,
    set: {
      ...overrideFields.properties.set,
      properties: {
        ...overrideFields.properties.set.properties,
        params: { type: "object", additionalProperties: json },
      },
    },
  },
  $defs: { json: treeSchema.$defs.json },
} as const;
export const styleRecordSchema = {
  ...styleFields,
  properties: { ...styleFields.properties, body: json },
  $defs: { json: treeSchema.$defs.json },
} as const;

export function validatePlacement(doc: unknown): Result<Placement> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  const checked = checkFormat(placementSchema, doc) as Result<Placement>;
  return checked.ok ? checkBindings(checked.value) : checked;
}

/** `bind` needs object params, sets no key `params` sets, and never reads the placement's own state. */
function checkBindings(placement: Placement): Result<Placement> {
  const { bind, params } = placement;
  if (!bind) return { ok: true, value: placement };
  if (!isRecord(params))
    return {
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/params", message: "Expected object params with bind" }],
    };
  const errors: LiveframeError[] = [];
  for (const [key, binding] of Object.entries(bind)) {
    if (Object.hasOwn(params, key))
      errors.push({ kind: "invalid-document", pointer: at("/bind", key), message: "Key is set in params too" });
    else if (binding.placement === placement.id)
      errors.push({
        kind: "invalid-document",
        pointer: `${at("/bind", key)}/placement`,
        message: "A placement cannot bind to its own state",
      });
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: placement };
}

/** An override record (spec §7.4): `set` holds at least one of `params`, `widget`, `slot`, `order` and `hidden`. */
export function validatePlacementOverride(doc: unknown): Result<PlacementOverride> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  return checkFormat(placementOverrideSchema, doc) as Result<PlacementOverride>;
}

/** The body is JSON here; theme/design-system installation applies its own semantic checks. */
export function validateStyleRecord(doc: unknown): Result<StyleRecord> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  return checkFormat(styleRecordSchema, doc) as Result<StyleRecord>;
}

/** Walks a dotted binding path through one input, object members only; anything absent answers undefined. */
export function boundValue(input: unknown, path: string): unknown {
  let value = input;
  for (const segment of path.split(".")) {
    if (!isRecord(value) || !Object.hasOwn(value, segment)) return undefined;
    value = value[segment];
  }
  return value;
}

/** State has no record envelope; placement id and host scope form its storage key. */
export function validateState(doc: unknown): Result<Json> {
  return validateJson(doc);
}

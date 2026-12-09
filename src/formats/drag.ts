// A node's `drag` and `drop` fields (spec §9): a drag source's typed scalar payload, and a drop target's event and
// the payload types it accepts. Structure only; the compiled validator owns the rules (spec §10).
import { arr, codePointsWithin, type Infer, obj, str } from "../schema.ts";

/** The longest string a drag source may offer, in characters. */
export const MAX_DRAG_VALUE = 256;
/** The most payload types one drop target accepts. */
export const MAX_DROP_ACCEPTS = 8;
/** The most drag sources one tree may declare. */
export const MAX_TREE_DRAGS = 512;

const dragType = str({ maxLength: 64, pattern: "^[a-z][A-Za-z0-9-]*$" });

/** A drag payload: a string of at most 256 characters, a finite number or a boolean. */
export type DragValue = string | number | boolean;

/** What a drag source offers (spec §9): a payload `value` of a `type` drop targets name. Static: `bind` cannot set it. */
export type Drag = { readonly type: string; readonly value: DragValue };

/** The structure of `drop`; the compiled validator checks that `event` is one of the node's drop events. */
export const dropSchema = obj({
  event: str({ maxLength: 64, pattern: "^on[A-Z][A-Za-z]*$" }),
  accepts: arr(dragType, { minItems: 1, maxItems: MAX_DROP_ACCEPTS, uniqueItems: true }),
});
/** What a drop target takes (spec §9): the drop event `E` it raises, and the payload types it accepts. */
export type Drop<E extends string = string> = Omit<Infer<typeof dropSchema>, "event"> & { readonly event: E };

/** The structure of `drag`, for the published schemas. */
export const dragSchema = {
  type: "object",
  additionalProperties: false,
  required: ["type", "value"],
  properties: {
    type: dragType,
    value: {
      oneOf: [{ type: "string", maxLength: MAX_DRAG_VALUE }, { type: "number" }, { type: "boolean" }],
    },
  },
} as const;

/** The pattern a payload type matches. */
export const DRAG_TYPE_PATTERN = new RegExp(dragType.pattern);

/** Whether `value` is a payload a drag source may offer. Code points are counted as every string bound is. */
export function isDragValue(value: unknown): value is DragValue {
  if (typeof value === "string") return codePointsWithin(value, MAX_DRAG_VALUE);
  return typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

/** The longest child key a reorder names, in characters: a node id's bound. */
export const MAX_CHILD_KEY = 128;

/** The one `carries` a reorder event declares (spec §5): the moved child's key and the key it now precedes. */
export const reorderCarries = {
  object: {
    type: "object",
    properties: {
      moved: { type: "string", maxLength: MAX_CHILD_KEY },
      before: { type: "string", maxLength: MAX_CHILD_KEY },
    },
    required: ["moved", "before"],
    additionalProperties: false,
  },
} as const;

/** What a reorder event carries: child keys, `before` empty when the child moves to the end (spec §5). */
export type Reorder = { readonly moved: string; readonly before: string };

/**
 * A child's key (spec §9): the last segment of its id, decoded. Undefined for `root` or a segment that does not
 * decode.
 */
export function childKey(id: string): string | undefined {
  const slash = id.lastIndexOf("/");
  if (slash < 0) return undefined;
  try {
    return decodeURIComponent(id.slice(slash + 1));
  } catch {
    return undefined;
  }
}

/**
 * Whether `value` is a reorder of the children whose ids `children` yields (spec §8): `moved` is one child's key, and
 * `before` is empty or the key of a different child.
 */
export function reorders(value: unknown, children: Iterable<{ readonly id: string }>): value is Reorder {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { moved, before } = value as Record<string, unknown>;
  if (typeof moved !== "string" || typeof before !== "string" || moved === before) return false;
  let found = 0;
  for (const child of children) {
    const key = childKey(child.id);
    if (key === moved) found |= 1;
    else if (key === before) found |= 2;
  }
  return found === (before === "" ? 1 : 3);
}

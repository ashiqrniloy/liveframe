import type { LanguageSchema } from "../schema.ts";
import type { Definition } from "./catalog.ts";

export function carriesValue(carries: "number" | "integer", value: unknown): value is number;
export function carriesValue(carries: Definition["events"][string]["carries"] | undefined, value: unknown): boolean;
export function carriesValue(carries: Definition["events"][string]["carries"] | undefined, value: unknown): boolean {
  if (carries === "none") return value === undefined;
  if (carries === "number" || carries === "integer")
    return typeof value === "number" && Number.isFinite(value) && (carries !== "integer" || Number.isInteger(value));
  return carries !== undefined && typeof value === carries;
}

/**
 * The schema an object, array, selection or handle carry checks its value against; scalar carries use
 * `carriesValue`. A handle carry's form names no resource: it takes any kept resource of its kind (spec §5).
 */
export function carriesSchema(
  carries: Definition["events"][string]["carries"] | undefined,
): LanguageSchema | undefined {
  if (typeof carries !== "object") return undefined;
  if ("object" in carries) return carries.object;
  if ("selection" in carries) return selectionSchema(carries.selection.items, carries.selection.maxItems);
  if ("handle" in carries) return { type: "handle", resource: carries.handle };
  return { type: "array", items: carries.array.items, maxItems: carries.array.maxItems };
}

/** The keys a selection names: strings of at most 256 characters, or integers, never null (spec §5). */
export type SelectionItems =
  | Extract<LanguageSchema, { readonly type: "string" }>
  | (Extract<LanguageSchema, { readonly type: "number" | "integer" }> & { readonly type: "integer" });

/**
 * "These keys", or "every key except these" (spec §5). A selection carry, an action argument, a state key and a
 * local key built by this one helper fit each other. The library never expands a selection: `exclude` means
 * something only against a collection the app defines.
 */
export function selectionSchema<const I extends SelectionItems, const N extends number>(items: I, maxItems: N) {
  return {
    type: "object",
    properties: {
      mode: { type: "string", maxLength: 7, enum: ["include", "exclude"] },
      keys: { type: "array", items, maxItems, uniqueItems: true },
    },
    required: ["mode", "keys"],
    additionalProperties: false,
  } as const;
}

/** The keywords of `schema`, without the annotations that do not change what it accepts. */
function keywords(schema: object): string {
  return Object.keys(schema)
    .filter((key) => key !== "description" && key !== "deprecated")
    .sort()
    .join();
}

/**
 * The `keys` items of a schema in selection form, the structure `selectionSchema` builds, with annotations allowed
 * and `nullable` not; `undefined` for any other schema (spec §5).
 */
export function selectionItems(schema: LanguageSchema): SelectionItems | undefined {
  if (schema.type !== "object" || keywords(schema) !== "additionalProperties,properties,required,type") return;
  const { mode, keys } = schema.properties;
  if (
    keywords(schema.properties) !== "keys,mode" ||
    schema.required.length !== 2 ||
    !schema.required.includes("mode") ||
    !schema.required.includes("keys")
  )
    return;
  if (
    mode?.type !== "string" ||
    keywords(mode) !== "enum,maxLength,type" ||
    mode.maxLength < 7 ||
    mode.enum?.length !== 2 ||
    !mode.enum.includes("include") ||
    !mode.enum.includes("exclude")
  )
    return;
  if (keys?.type !== "array" || keywords(keys) !== "items,maxItems,type,uniqueItems" || keys.uniqueItems !== true)
    return;
  const items = keys.items;
  return (items.type === "string" || items.type === "integer") && items.nullable !== true
    ? (items as SelectionItems)
    : undefined;
}

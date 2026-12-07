// The narrow scalar form shared by a manifest's `local` (spec §7.1, §8) and a definition's `viewState` (spec §5, §11):
// at most 32 properties, each a bounded scalar, a bounded array of scalars or a selection, within one capacity.
import type { LanguageSchema } from "../schema.ts";
import { at, type documentChecks, type ObjectSchema } from "./capabilities.ts";
import { selectionItems } from "./events.ts";

type Checks = ReturnType<typeof documentChecks>;

const MAX_LOCAL_PROPERTIES = 32;
const MAX_LOCAL_STRING = 256;
const MAX_LOCAL_ITEMS = 256;
/** Σ (`maxItems`, or 1) × (string length, else 16) over the properties (spec §7.1). */
const MAX_LOCAL_CAPACITY = 65_536;
/** Local keys are path segments (`local.q`), so they follow the template name rule. */
const LOCAL_NAME = /^[a-z][A-Za-z0-9]{0,31}$/;
const LOCAL_TYPES: readonly (string | undefined)[] = ["boolean", "integer", "number", "string"];

/**
 * Where the form sits and how it reads in messages. `unique` requires distinct array members: `local` arrays take
 * `add`, `remove` and `toggle`, while `viewState` arrays are written whole and may repeat, as column widths do.
 */
export type ScalarForm = { readonly pointer: string; readonly noun: string; readonly unique: boolean };

export const LOCAL_FORM: ScalarForm = { pointer: "/local", noun: "local", unique: true };

/** One scalar form: a property, or an array's items. Reports and returns false on a failure. */
function checkScalar(schema: LanguageSchema, pointer: string, c: Checks, what: string, form: ScalarForm): boolean {
  if ("discriminator" in schema || !LOCAL_TYPES.includes(schema.type)) {
    c.reject(pointer, `Expected a boolean, integer, number or string ${what}`, "invalid-document");
    return false;
  }
  if (schema.type === "string" && schema.url !== undefined) {
    c.reject(`${pointer}/url`, `Expected no url rule on a ${form.noun} ${what}`, "invalid-document");
    return false;
  }
  if (schema.type === "string" && schema.icon === true) {
    c.reject(`${pointer}/icon`, `Expected no icon form on a ${form.noun} ${what}`, "invalid-document");
    return false;
  }
  if (schema.type === "string" && !schema.enum && schema.maxLength > MAX_LOCAL_STRING) {
    c.reject(
      `${pointer}/maxLength`,
      `Expected maxLength of at most ${MAX_LOCAL_STRING}`,
      "limit-exceeded",
      `at most ${MAX_LOCAL_STRING} characters`,
    );
    return false;
  }
  return true;
}

/** An array holds 1–256 non-nullable scalars, distinct where the form says so (spec §7.1). */
function checkArray(
  schema: Extract<LanguageSchema, { type: "array" }>,
  pointer: string,
  c: Checks,
  form: ScalarForm,
): void {
  if (schema.nullable === true)
    c.reject(`${pointer}/nullable`, `Expected a non-nullable ${form.noun} array`, "invalid-document");
  if (schema.maxItems < 1) c.reject(`${pointer}/maxItems`, "Expected maxItems of at least 1", "invalid-document");
  else if (schema.maxItems > MAX_LOCAL_ITEMS)
    c.reject(
      `${pointer}/maxItems`,
      `Expected maxItems of at most ${MAX_LOCAL_ITEMS}`,
      "limit-exceeded",
      `at most ${MAX_LOCAL_ITEMS} items`,
    );
  const items = schema.items;
  if (!checkScalar(items, `${pointer}/items`, c, "item", form)) return;
  if (items.nullable === true)
    c.reject(`${pointer}/items/nullable`, `Expected non-nullable ${form.noun} array items`, "invalid-document");
  // Reported at the property, where a 0.4 validator refused every local array.
  if (form.unique && schema.uniqueItems !== true)
    c.reject(pointer, `Expected a ${form.noun} array with uniqueItems: true`, "invalid-document");
}

/**
 * The characters one property can hold: its count times its widest scalar (16 for a non-string); a selection counts
 * its keys.
 */
function weight(schema: LanguageSchema): number {
  if (schema.type === "object") return weight(schema.properties.keys as LanguageSchema);
  if (schema.type === "array") return schema.maxItems * weight(schema.items);
  if (schema.type !== "string") return 16;
  return schema.enum ? Math.max(...schema.enum.map((value) => value.length)) : schema.maxLength;
}

/**
 * The form holds bounded scalars, bounded arrays of scalars and selections, and every property is required, so
 * `local.<key>` is always present (spec §8).
 */
export function checkScalarForm(schema: ObjectSchema, c: Checks, form: ScalarForm): void {
  const names = Object.keys(schema.properties);
  const { pointer: base, noun } = form;
  if (names.length > MAX_LOCAL_PROPERTIES)
    c.reject(
      `${base}/properties`,
      `Expected at most ${MAX_LOCAL_PROPERTIES} ${noun} properties`,
      "limit-exceeded",
      `at most ${MAX_LOCAL_PROPERTIES} properties`,
    );
  for (const name of names) {
    if (c.errors.length >= 20) break;
    const property = schema.properties[name] as LanguageSchema;
    const pointer = at(`${base}/properties`, name);
    if (!LOCAL_NAME.test(name))
      c.reject(pointer, `Expected a ${noun} name of 1–32 letters and digits starting with a lowercase letter`);
    if (property.type === "array") checkArray(property, pointer, c, form);
    else if (property.type === "object" && selectionItems(property))
      // A selection's keys are distinct in every form.
      checkArray(
        property.properties.keys as Extract<LanguageSchema, { type: "array" }>,
        `${pointer}/properties/keys`,
        c,
        {
          ...form,
          unique: true,
        },
      );
    else checkScalar(property, pointer, c, "property", form);
    if (!schema.required.includes(name))
      c.reject(`${base}/required`, `Expected ${noun} property ${name} to be required`, "invalid-document");
  }
  if (c.errors.length) return;
  const capacity = names.reduce((sum, name) => sum + weight(schema.properties[name] as LanguageSchema), 0);
  if (capacity > MAX_LOCAL_CAPACITY)
    c.reject(
      base,
      `Expected a ${noun} capacity of at most ${MAX_LOCAL_CAPACITY} characters, got ${capacity}`,
      "limit-exceeded",
      `a capacity of at most ${MAX_LOCAL_CAPACITY} characters (Σ maxItems × item length)`,
    );
}

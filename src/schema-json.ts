// The schema language spelled as JSON Schema 2020-12, for the generators and the published schemas.
import { type LanguageSchema, MAX_HANDLE_TOKEN } from "./schema.ts";
import { urlPattern } from "./url.ts";

function discriminatedSchema(
  schema: Extract<LanguageSchema, { readonly discriminator: string }>,
): Record<string, unknown> {
  return {
    oneOf: Object.entries(schema.mapping).map(([tag, entry]) => {
      const branch = languageJsonSchema(entry);
      return {
        ...branch,
        properties: { ...(branch.properties as Record<string, unknown>), [schema.discriminator]: { const: tag } },
        required: [schema.discriminator, ...((branch.required as string[] | undefined) ?? [])],
      };
    }),
  };
}

/** JSON Schema 2020-12 for the schema language; keywords only, no annotations a port would ignore. */
export function languageJsonSchema(schema: LanguageSchema): Record<string, unknown> {
  const base = "discriminator" in schema ? discriminatedSchema(schema) : formSchema(schema);
  return schema.nullable === true ? { anyOf: [base, { type: "null" }] } : base;
}

/** One non-discriminated schema form, with only the keywords it sets. */
function formSchema(schema: Exclude<LanguageSchema, { readonly discriminator: string }>): Record<string, unknown> {
  switch (schema.type) {
    case "string":
      return stringSchema(schema);
    case "number":
    case "integer": {
      const out: Record<string, unknown> = { type: schema.type };
      if (schema.minimum !== undefined) out.minimum = schema.minimum;
      if (schema.maximum !== undefined) out.maximum = schema.maximum;
      return out;
    }
    case "boolean":
      return { type: "boolean" };
    case "array": {
      const out: Record<string, unknown> = {
        type: "array",
        items: languageJsonSchema(schema.items),
        maxItems: schema.maxItems,
      };
      if (schema.minItems !== undefined) out.minItems = schema.minItems;
      if (schema.uniqueItems) out.uniqueItems = true;
      return out;
    }
    case "object":
      return objectSchema(schema);
    case "handle":
      return {
        type: "object",
        properties: {
          $handle: { type: "string", minLength: 1, maxLength: MAX_HANDLE_TOKEN },
          of: schema.of === undefined ? { type: "string", maxLength: 128 } : { const: schema.of },
        },
        required: ["$handle", "of"],
        additionalProperties: false,
      };
  }
}

function stringSchema(schema: Extract<LanguageSchema, { readonly type: "string" }>): Record<string, unknown> {
  const out: Record<string, unknown> = { type: "string", maxLength: schema.maxLength };
  if (schema.minLength !== undefined) out.minLength = schema.minLength;
  if (schema.pattern !== undefined) out.pattern = schema.pattern;
  if (schema.url !== undefined) out.pattern = urlPattern(schema.url);
  if (schema.enum !== undefined) out.enum = [...schema.enum];
  return out;
}

function objectSchema(schema: Extract<LanguageSchema, { readonly type: "object" }>): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(schema.properties)) properties[key] = languageJsonSchema(child);
  const out: Record<string, unknown> = { type: "object", properties, additionalProperties: false };
  if (schema.required.length) out.required = [...schema.required];
  return out;
}

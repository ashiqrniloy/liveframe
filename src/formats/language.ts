import { literal } from "../schema.ts";
import { HOST_ENTRY } from "../url.ts";

const annotations = {
  description: { type: "string" },
  deprecated: { type: "boolean" },
  nullable: { type: "boolean" },
} as const;
const bound = { type: "integer", minimum: 0 } as const;
const schemaRef = { $ref: "#/$defs/schema" } as const;
/**
 * The `url` keyword (spec §5). Widget schemas keep it: it is a closed check, not a regular expression. `hosts`
 * entries follow `HOST_ENTRY`. An empty `schemes` is a relative-only rule, so it needs `relative: true`.
 */
export const urlRule = {
  type: "object",
  properties: {
    schemes: {
      type: "array",
      items: { type: "string", maxLength: 32, pattern: "^[a-z][a-z0-9+.-]*$" },
      minItems: 0,
      maxItems: 16,
      uniqueItems: true,
    },
    relative: { type: "boolean" },
    hosts: {
      type: "array",
      items: { type: "string", maxLength: 253, pattern: HOST_ENTRY },
      minItems: 1,
      maxItems: 64,
      uniqueItems: true,
    },
  },
  required: ["schemes"],
  additionalProperties: false,
} as const;

function form(type: string, properties: Record<string, unknown>, required: readonly string[]) {
  return {
    type: "object",
    properties: { type: literal(type), ...annotations, ...properties },
    required: ["type", ...required],
    additionalProperties: false,
  };
}

export const objectSchema = form(
  "object",
  {
    properties: { type: "object", additionalProperties: schemaRef },
    required: { type: "array", items: { type: "string" }, uniqueItems: true },
    additionalProperties: literal(false),
  },
  ["properties", "required", "additionalProperties"],
);

/** The grammar of a capability name, which also names a declared resource (spec §7.1). */
export const CAPABILITY_NAME = "^[a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)*$";

/**
 * Manifest params, state and context may not use pattern (spec §5), so its schema omits it. Only a catalog's
 * definitions may use `icon`, which names the catalog's `vocabulary.icons`. A manifest may hold no `handle`
 * form (spec §5): the form is in the language only where `handle` is true.
 */
export function languageForms(pattern: boolean, icon = false, handle = false) {
  return {
    schema: {
      oneOf: [
        form(
          "string",
          {
            maxLength: bound,
            minLength: bound,
            ...(pattern ? { pattern: { type: "string", maxLength: 256, format: "regex" } } : {}),
            url: urlRule,
            enum: { type: "array", items: { type: "string" }, minItems: 1, uniqueItems: true },
            ...(icon ? { icon: literal(true) } : {}),
          },
          ["maxLength"],
        ),
        form("number", { minimum: { type: "number" }, maximum: { type: "number" } }, []),
        form("integer", { minimum: { type: "number" }, maximum: { type: "number" } }, []),
        form("boolean", {}, []),
        form("array", { items: schemaRef, maxItems: bound, minItems: bound, uniqueItems: literal(true) }, [
          "items",
          "maxItems",
        ]),
        objectSchema,
        ...(handle
          ? [
              form(
                "handle",
                {
                  resource: { type: "string", enum: ["collection", "file"] },
                  of: { type: "string", maxLength: 128, pattern: CAPABILITY_NAME },
                },
                ["resource"],
              ),
            ]
          : []),
        {
          type: "object",
          properties: {
            ...annotations,
            discriminator: { type: "string" },
            mapping: {
              type: "object",
              minProperties: 1,
              maxProperties: 64,
              propertyNames: { maxLength: 64 },
              additionalProperties: {
                ...objectSchema,
                properties: { ...objectSchema.properties, nullable: literal(false) },
              },
            },
          },
          required: ["discriminator", "mapping"],
          additionalProperties: false,
        },
      ],
    },
  };
}

export const schemaLanguage = { $ref: "#/$defs/schema", $defs: languageForms(true, false, true) } as const;

export const jsonSchema = {
  anyOf: [
    { type: "null" },
    { type: "boolean" },
    { type: "number" },
    { type: "string" },
    { type: "array", items: { $ref: "#/$defs/json" } },
    { type: "object", additionalProperties: { $ref: "#/$defs/json" } },
  ],
} as const;

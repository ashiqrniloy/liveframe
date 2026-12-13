// The transport schema of `liveframe-template/1` (spec §7.6): structure only. The catalog,
// manifest and expression rules, and every limit, are `validateTemplate`'s. Kept apart from the
// validator so the schema publisher imports it without the validation code.
import { jsonSchema, languageForms, objectSchema } from "../formats/language.ts";
import { treeSchema } from "../formats/tree.ts";
import { str } from "../schema.ts";

/** The most UTF-8 bytes of JSON text a template document may hold. */
export const TEMPLATE_BYTES = 1_048_576;

const json = { $ref: "#/$defs/json" } as const;
const jsonMap = { type: "object", additionalProperties: json } as const;
const nameForm = str({ maxLength: 32, pattern: "^[a-z][A-Za-z0-9]{0,31}$" });
const componentName = "^[A-Z][A-Za-z0-9]{0,63}$";
/** A component of this template, or `<libraryId>/<Component>` from a template library it depends on (spec §7.3). */
const componentUse = "^(?:[a-z][a-zA-Z0-9.-]{0,127}/)?[A-Z][A-Za-z0-9]{0,63}$";
const token = str({ maxLength: 64, pattern: "^[a-z][A-Za-z0-9-]*$" });

export const templateSchema = {
  type: "object",
  properties: {
    format: str({ maxLength: 24, enum: ["liveframe-template/1"] }),
    components: {
      type: "object",
      patternProperties: { [componentName]: { $ref: "#/$defs/component" } },
      additionalProperties: false,
    },
    root: { $ref: "#/$defs/node" },
  },
  required: ["format", "root"],
  additionalProperties: false,
  $defs: {
    ...languageForms(false),
    objectSchema,
    json: jsonSchema,
    localWrite: treeSchema.$defs.localWrite,
    // An action's `resultKey` is a label and may be an expression, so a row can key its own result (spec §8).
    intent: {
      ...treeSchema.$defs.intent,
      oneOf: [
        treeSchema.$defs.intent.oneOf[0],
        {
          ...treeSchema.$defs.intent.oneOf[1],
          properties: { ...treeSchema.$defs.intent.oneOf[1].properties, resultKey: json },
        },
        treeSchema.$defs.intent.oneOf[2],
        // A navigation's `to` is an expression; the expanded tree checks it against the app's rule (spec §8).
        {
          ...treeSchema.$defs.intent.oneOf[3],
          properties: { ...treeSchema.$defs.intent.oneOf[3].properties, to: json },
        },
      ],
    },
    component: {
      type: "object",
      properties: { params: { $ref: "#/$defs/objectSchema" }, root: { $ref: "#/$defs/node" } },
      required: ["params", "root"],
      additionalProperties: false,
    },
    node: {
      type: "object",
      properties: {
        kind: token,
        key: json,
        variant: token,
        $anchor: str({ maxLength: 128, pattern: "^.+$" }),
        props: jsonMap,
        style: jsonMap,
        events: { type: "object", additionalProperties: { $ref: "#/$defs/intent" } },
        // Tree expressions, copied verbatim; only `{ "$embed": Expr }` inside them is a template value (spec §7.6).
        when: json,
        bind: jsonMap,
        // Shortcuts are literal data, as on a tree node (spec §9).
        keys: treeSchema.$defs.node.properties.keys,
        // A drag source's `value` is a template value; its `type` and a drop target are literal data (spec §9).
        drag: {
          ...treeSchema.$defs.node.properties.drag,
          properties: { ...treeSchema.$defs.node.properties.drag.properties, value: json },
        },
        drop: treeSchema.$defs.node.properties.drop,
        // A template value: the boolean that marks the node the tree's focus moves to (spec §9).
        focus: json,
        children: { type: "array", items: { $ref: "#/$defs/node" } },
        $let: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: { as: nameForm, value: json },
            required: ["as", "value"],
            additionalProperties: false,
          },
        },
        $if: json,
        $each: {
          type: "object",
          properties: { in: json, as: nameForm, index: nameForm, key: json },
          required: ["in", "as"],
          additionalProperties: false,
        },
        $use: str({ maxLength: 192, pattern: componentUse }),
        with: jsonMap,
      },
      additionalProperties: false,
      not: { properties: { kind: {}, $use: {} }, required: ["kind", "$use"] },
    },
  },
} as const;

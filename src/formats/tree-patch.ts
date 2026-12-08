import type { Result } from "../errors.ts";
import { bool, int, obj, str } from "../schema.ts";
import { documentChecks } from "./capabilities.ts";
import { checkFormat } from "./check.ts";
import { validateJson } from "./json.ts";
import { type Json, treeSchema, type UiNode } from "./tree.ts";

export type PatchOp =
  | ({ readonly op: "set" } & Omit<UiNode, "children">)
  | { readonly op: "insert"; readonly parent: string; readonly index: number; readonly node: UiNode }
  /** Several children inserted together, in order, from `index` (spec §9.1). */
  | { readonly op: "insert"; readonly parent: string; readonly index: number; readonly nodes: readonly UiNode[] }
  | { readonly op: "remove"; readonly id: string }
  | { readonly op: "move"; readonly id: string; readonly index: number }
  /** Sets the value at `path`, a JSON Pointer of 1 to 8 segments inside the node's `props`; no `value` deletes it. */
  | { readonly op: "prop"; readonly id: string; readonly path: string; readonly value?: Json }
  /** Removes `remove` items of the array at `path` from `index` and inserts `items` there. */
  | {
      readonly op: "splice";
      readonly id: string;
      readonly path: string;
      readonly index: number;
      readonly remove: number;
      readonly items?: readonly Json[];
    };
export type TreePatch = {
  readonly format: "liveframe/tree-patch/1";
  readonly catalogId: string;
  readonly surfaceId: string;
  readonly base: number;
  readonly revision: number;
  /** The tree's focus mark: omitted keeps the base's, a node id sets it, `null` clears it (spec §9.1). */
  readonly focus?: string | null;
  readonly ops: readonly PatchOp[];
};
const natural = int({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const tag = (value: string) => str({ maxLength: value.length, enum: [value] });
const fields = obj(
  {
    format: tag("liveframe/tree-patch/1"),
    catalogId: treeSchema.properties.catalogId,
    surfaceId: treeSchema.properties.surfaceId,
    base: natural,
    revision: natural,
    ops: bool(),
  },
  { focus: bool() },
);
// Patch transport checks JSON shape; applyPatch validates style domains against the installation.
const nodeProperties = {
  ...treeSchema.$defs.node.properties,
  style: { type: "object", additionalProperties: { $ref: "#/$defs/json" } },
} as const;
const { children: _children, ...ownFields } = nodeProperties;
const id = str({ ...ownFields.id, maxLength: Number.MAX_SAFE_INTEGER });
const setFields = obj(
  { op: tag("set"), id, kind: ownFields.kind, props: bool() },
  {
    variant: ownFields.variant,
    style: bool(),
    events: bool(),
    when: bool(),
    bind: bool(),
    keys: bool(),
    drag: bool(),
    drop: bool(),
  },
);
const insertFields = obj({ op: tag("insert"), parent: id, index: natural }, { node: bool(), nodes: bool() });
const removeFields = obj({ op: tag("remove"), id });
const moveFields = obj({ op: tag("move"), id, index: natural });
/** A JSON Pointer inside `props`: 1 to 8 segments, each escaped as RFC 6901 says. */
const path = str({ maxLength: Number.MAX_SAFE_INTEGER, pattern: "^(/([^/~]|~[01])*){1,8}$" });
const json = { $ref: "#/$defs/json" } as const;
const propFields = obj({ op: tag("prop"), id, path }, { value: bool() });
const spliceFields = obj({ op: tag("splice"), id, path, index: natural, remove: natural }, { items: bool() });

export const treePatchSchema = {
  ...fields,
  properties: {
    format: fields.properties.format,
    catalogId: fields.properties.catalogId,
    surfaceId: fields.properties.surfaceId,
    base: fields.properties.base,
    revision: fields.properties.revision,
    focus: { anyOf: [treeSchema.properties.focus, { type: "null" }] },
    ops: {
      type: "array",
      items: {
        oneOf: [
          { ...setFields, properties: { op: tag("set"), ...ownFields } },
          // One alternative per `op`, so the checker selects it by tag; an insert has exactly one of the two.
          {
            ...insertFields,
            properties: {
              ...insertFields.properties,
              node: { $ref: "#/$defs/node" },
              nodes: { type: "array", minItems: 1, items: { $ref: "#/$defs/node" } },
            },
            oneOf: [
              { type: "object", properties: { node: true }, required: ["node"] },
              { type: "object", properties: { nodes: true }, required: ["nodes"] },
            ],
          },
          removeFields,
          moveFields,
          { ...propFields, properties: { ...propFields.properties, value: json } },
          { ...spliceFields, properties: { ...spliceFields.properties, items: { type: "array", items: json } } },
        ],
      },
    },
  },
  $defs: { ...treeSchema.$defs, node: { ...treeSchema.$defs.node, properties: nodeProperties } },
} as const;

/** Structural checks only; validate the complete applied tree before accepting it. */
export function validateTreePatch(doc: unknown): Result<TreePatch> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  const c = documentChecks();
  c.collect(checkFormat(treePatchSchema, doc), "");
  if (!c.errors.length) {
    const patch = doc as TreePatch;
    if (patch.revision <= patch.base) c.reject("/revision", "Expected revision greater than base");
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value: doc as TreePatch };
}

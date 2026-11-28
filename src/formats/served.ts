import type { Result } from "../errors.ts";
import { bool, type Infer, int, obj, str } from "../schema.ts";
import { capabilityName, namedMap } from "./capabilities.ts";
import { checkFormat } from "./check.ts";
import { validateJson } from "./json.ts";
import { type ActionStatus, type Json, treeSchema, type UiTree } from "./tree.ts";

const name = str({ maxLength: 128, pattern: "^.+$" });
const id = str({ maxLength: 128, pattern: "^[a-z][a-zA-Z0-9.-]*$" });
const hash = str({ maxLength: 71, pattern: "^sha256-[0-9a-f]{64}$" });
const fields = obj({
  format: str({ maxLength: 18, enum: ["liveframe-served/1"] }),
  placementId: name,
  /** At most 128 code points, as `Store` scopes are (`src/store/scope.ts`). */
  scope: str({ maxLength: 128 }),
  tree: bool(),
  /** `renderKey` of the inputs the tree was rendered from. */
  key: str({ maxLength: 64, pattern: "^[0-9a-f]{64}$" }),
  revision: int({ minimum: 0 }),
  package: obj({ id, version: name, hash }),
  state: bool(),
  bound: bool(),
});

/** The data half of a `Served` (spec §7.7): what a host may persist and hand to `reviveServed` on any replica. */
export type ServedRecord = Omit<Infer<typeof fields>, "tree" | "state" | "bound"> & {
  readonly tree: UiTree;
  readonly state: Json;
  readonly bound: Readonly<Record<string, { readonly source: string; readonly params: Json }>>;
};

const sessionFields = obj({ version: int({ minimum: 1 }), served: bool(), actions: bool() });

/**
 * What a `ServedStore` holds under one key (spec §7.7): the served record and the action statuses it was rendered
 * with, so the two move together. `version` is the store's compare-and-set token: 1 for the first write, then
 * `expected + 1`. Covered by the `liveframe-served/1` format id; published under `$defs/session`.
 */
export type SessionRecord = Omit<Infer<typeof sessionFields>, "served" | "actions"> & {
  readonly served: ServedRecord;
  readonly actions: Readonly<Record<string, ActionStatus>>;
};

const json = { $ref: "#/$defs/json" } as const;
const binding = obj({ source: capabilityName, params: bool() });
export const servedRecordSchema = {
  ...fields,
  properties: {
    ...fields.properties,
    tree: { $ref: "urn:liveframe:ui-tree:1" },
    state: json,
    bound: namedMap({ ...binding, properties: { ...binding.properties, params: json } }),
  },
  $defs: {
    json: treeSchema.$defs.json,
    session: {
      ...sessionFields,
      properties: {
        ...sessionFields.properties,
        served: { $ref: "urn:liveframe:served:1" },
        actions: { type: "object", additionalProperties: json },
      },
    },
  },
} as const;

/** The record with `tree` checked only as an object: for `reviveServed`, whose validator then checks the tree. */
const envelopeSchema = {
  ...servedRecordSchema,
  properties: { ...servedRecordSchema.properties, tree: { type: "object" } },
} as const;

/**
 * `validateServedRecord` without the structural walk of `tree`, which `reviveServed` leaves to the compiled
 * validator: stricter than the tree's structure (the published schema accepts everything it accepts) and run anyway.
 */
export function validateServedEnvelope(doc: unknown): Result<Omit<ServedRecord, "tree"> & { readonly tree: unknown }> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  return checkFormat(envelopeSchema, doc) as Result<Omit<ServedRecord, "tree"> & { readonly tree: unknown }>;
}

/**
 * Structure and format only (spec §7.7): a record that passes is still untrusted. `reviveServed` re-derives every
 * trusted part (the package, the validator, the tree's validity) from verified sources.
 */
export function validateServedRecord(doc: unknown): Result<ServedRecord> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  return checkFormat(servedRecordSchema, doc, "", { "urn:liveframe:ui-tree:1": treeSchema }) as Result<ServedRecord>;
}

/** Structure only, as `validateServedRecord`: the `served` half is still untrusted until `reviveServed` passes. */
export function validateSessionRecord(doc: unknown): Result<SessionRecord> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  return checkFormat(servedRecordSchema, doc, "/$defs/session", {
    "urn:liveframe:served:1": servedRecordSchema,
    "urn:liveframe:ui-tree:1": treeSchema,
  }) as Result<SessionRecord>;
}

/** `validateSessionRecord` with its `served` half checked as `validateServedEnvelope` does: for `createSession`. */
export function validateSessionEnvelope(
  doc: unknown,
): Result<Omit<SessionRecord, "served"> & { readonly served: unknown }> {
  const json = validateJson(doc);
  if (!json.ok) return json;
  // Compiled from `envelopeSchema`: `checkFormat` caches by schema and fragment, so the strict form keeps its own.
  return checkFormat(envelopeSchema, doc, "/$defs/session", { "urn:liveframe:served:1": envelopeSchema }) as Result<
    Omit<SessionRecord, "served"> & { readonly served: unknown }
  >;
}

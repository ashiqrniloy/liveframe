import { LiveframeFailure } from "../errors.ts";
import type { Capabilities, ObjectSchema } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { Manifest } from "../formats/manifest.ts";
import type { UrlRule } from "../url.ts";

export const STRICT_DEPTH_MIN = 1;
export const STRICT_DEPTH_MAX = 12;
export const DEFAULT_STRICT_ELEMENTS_DEPTH = 2;
export const DEFAULT_STRICT_TEMPLATE_DEPTH = 3;

const STRICT_PROVIDERS = "Anthropic Claude and OpenAI Structured Outputs";

/**
 * Published provider limits checked 2026-12-15 (`plans/evidence/055-strict-schema-run.md`):
 * - OpenAI Structured Outputs: 5,000 properties, 10 nesting levels, 1,000 enum values,
 *   15,000 chars for a single string enum >250 values, 120,000 total string chars.
 * - Anthropic Claude Structured Outputs: 24 optional parameters (ours is 0), 16 union-typed parameters.
 */
const STRICT_LIMITS = {
  maxProperties: 5_000,
  maxNestingDepth: 10,
  maxEnumValues: 1_000,
  maxSingleEnumValues: 250,
  maxSingleEnumChars: 15_000,
  maxStringChars: 120_000,
  maxUnionParams: 16,
} as const;

const ref = (name: string) => ({ $ref: `#/$defs/${name}` });
const unique = (items: readonly string[]) => [...new Set(items)];

export function resolveStrictDepth(
  strict: boolean | undefined,
  depth: number | undefined,
  defaultDepth: number,
  structuredSubsetFlag?: boolean,
): number | undefined {
  if (strict !== true) {
    if (depth !== undefined)
      throw new LiveframeFailure([
        { kind: "invalid-document", pointer: "/depth", message: "depth requires strict: true" },
      ]);
    return undefined;
  }
  if (structuredSubsetFlag === true)
    throw new LiveframeFailure([
      {
        kind: "invalid-document",
        pointer: "/structuredSubset",
        message: "strict already produces a structured-output subset",
      },
    ]);
  const resolved = depth ?? defaultDepth;
  if (!Number.isInteger(resolved) || resolved < STRICT_DEPTH_MIN || resolved > STRICT_DEPTH_MAX)
    throw new LiveframeFailure([
      {
        kind: "invalid-document",
        pointer: "/depth",
        message: `Expected an integer depth from ${STRICT_DEPTH_MIN} to ${STRICT_DEPTH_MAX}`,
        expected: `integer ${STRICT_DEPTH_MIN}..${STRICT_DEPTH_MAX}`,
      },
    ]);
  return resolved;
}

type StrictMetrics = {
  properties: number;
  enumValues: number;
  maxSingleEnumChars: number;
  stringChars: number;
  maxStaticNesting: number;
  unionParams: number;
};

function measureEnum(items: readonly unknown[], metrics: StrictMetrics): void {
  metrics.enumValues += items.length;
  let singleChars = 0;
  for (const item of items) {
    if (typeof item === "string") {
      metrics.stringChars += item.length;
      singleChars += item.length;
    }
  }
  if (items.length > STRICT_LIMITS.maxSingleEnumValues && singleChars > metrics.maxSingleEnumChars)
    metrics.maxSingleEnumChars = singleChars;
}

function isUnionSchema(node: unknown, defs: Record<string, unknown>): boolean {
  if (!node || typeof node !== "object" || Array.isArray(node)) return false;
  const record = node as Record<string, unknown>;
  if (Array.isArray(record.anyOf) || Array.isArray(record.type)) return true;
  if (typeof record.$ref === "string") {
    const target = defs[record.$ref.replace(/^#\/\$defs\//, "")];
    return Boolean(target && typeof target === "object" && Array.isArray((target as Record<string, unknown>).anyOf));
  }
  return false;
}

function measureStrictNode(
  node: unknown,
  nesting: number,
  defs: Record<string, unknown>,
  metrics: StrictMetrics,
): void {
  if (!node || typeof node !== "object" || Array.isArray(node)) return;
  const record = node as Record<string, unknown>;
  const props =
    record.type === "object" && record.properties && typeof record.properties === "object"
      ? (record.properties as Record<string, unknown>)
      : undefined;
  const nextNesting = props ? nesting + 1 : nesting;
  if (nextNesting > metrics.maxStaticNesting) metrics.maxStaticNesting = nextNesting;
  if (props) {
    for (const [key, child] of Object.entries(props)) {
      metrics.properties++;
      metrics.stringChars += key.length;
      if (isUnionSchema(child, defs)) metrics.unionParams++;
      measureStrictNode(child, nextNesting, defs, metrics);
    }
  }
  if (Array.isArray(record.enum)) measureEnum(record.enum, metrics);
  if (typeof record.const === "string") metrics.stringChars += record.const.length;
  if (Array.isArray(record.anyOf))
    for (const branch of record.anyOf) measureStrictNode(branch, nextNesting, defs, metrics);
  if (record.items && typeof record.items === "object") measureStrictNode(record.items, nextNesting, defs, metrics);
  if (record.$defs && typeof record.$defs === "object") {
    for (const [defName, defSchema] of Object.entries(record.$defs as Record<string, unknown>)) {
      metrics.stringChars += defName.length;
      measureStrictNode(defSchema, 0, defs, metrics);
    }
  }
}

function assertStrictLimits(schemaDoc: Record<string, unknown>): StrictMetrics {
  const defs = (schemaDoc.$defs ?? {}) as Record<string, unknown>;
  const metrics: StrictMetrics = {
    properties: 0,
    enumValues: 0,
    maxSingleEnumChars: 0,
    stringChars: 0,
    maxStaticNesting: 0,
    unionParams: 0,
  };
  measureStrictNode(schemaDoc, 0, defs, metrics);

  const fail = (message: string): never => {
    throw new LiveframeFailure([{ kind: "limit-exceeded", pointer: "/depth", message }]);
  };
  if (metrics.properties > STRICT_LIMITS.maxProperties)
    fail(`Strict schema has ${metrics.properties} object properties, over the limit of ${STRICT_LIMITS.maxProperties}`);
  if (metrics.enumValues > STRICT_LIMITS.maxEnumValues)
    fail(`Strict schema has ${metrics.enumValues} enum values, over the limit of ${STRICT_LIMITS.maxEnumValues}`);
  if (metrics.maxSingleEnumChars > STRICT_LIMITS.maxSingleEnumChars)
    fail(
      `Strict schema enum has ${metrics.maxSingleEnumChars} characters, over the limit of ${STRICT_LIMITS.maxSingleEnumChars}`,
    );
  if (metrics.stringChars > STRICT_LIMITS.maxStringChars)
    fail(
      `Strict schema string total is ${metrics.stringChars} characters, over the limit of ${STRICT_LIMITS.maxStringChars}`,
    );
  if (metrics.maxStaticNesting > STRICT_LIMITS.maxNestingDepth)
    fail(
      `Strict schema nesting depth is ${metrics.maxStaticNesting}, over the limit of ${STRICT_LIMITS.maxNestingDepth}`,
    );
  if (metrics.unionParams > STRICT_LIMITS.maxUnionParams)
    fail(
      `Strict schema has ${metrics.unionParams} union-typed properties, over the Anthropic Claude limit of ${STRICT_LIMITS.maxUnionParams}`,
    );
  return metrics;
}

function strictValueDefs(depth: number): Record<string, unknown> {
  const scalars = [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }];
  const defs: Record<string, unknown> = { val_0: { anyOf: scalars } };
  for (let k = 1; k <= depth; k++) {
    const prev = ref(`val_${k - 1}`);
    defs[`val_${k}`] = {
      anyOf: [
        ...scalars,
        { type: "array", items: prev },
        {
          type: "object",
          additionalProperties: false,
          required: ["$entries"],
          properties: {
            $entries: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["key", "value"],
                properties: { key: { type: "string" }, value: prev },
              },
            },
          },
        },
      ],
    };
  }
  return defs;
}

function strictExprDefs(
  depth: number,
  operators: readonly string[],
  paths?: readonly string[],
): Record<string, unknown> {
  const scalars = [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }];
  const pathSchema =
    paths && paths.length > 0 && paths.length <= 64
      ? { anyOf: [{ type: "string", enum: [...paths] }, { type: "string" }] }
      : { type: "string" };
  const defs: Record<string, unknown> = {
    op: { type: "string", enum: [...operators] },
    expr_0: {
      anyOf: [
        ...scalars,
        {
          type: "object",
          additionalProperties: false,
          required: ["$path"],
          properties: { $path: pathSchema },
        },
      ],
    },
  };
  for (let e = 1; e <= depth; e++) {
    const prev = ref(`expr_${e - 1}`);
    defs[`expr_${e}`] = {
      anyOf: [
        ...scalars,
        {
          type: "object",
          additionalProperties: false,
          required: ["$op", "args"],
          properties: { $op: ref("op"), args: { type: "array", items: prev } },
        },
      ],
    };
  }
  return defs;
}

function strictIntentDef(intentTypes: readonly string[], valueRef: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["type", "target", "hasValue", "value", "args"],
    properties: {
      type: { type: "string", enum: [...intentTypes] },
      target: { type: "string" },
      hasValue: { type: "boolean" },
      value: valueRef,
      args: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["key", "value"],
          properties: { key: { type: "string" }, value: valueRef },
        },
      },
    },
  };
}

function entryArrayDef(keys: readonly string[], valueRef: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["key", "value"],
    properties: { key: { type: "string", enum: [...keys] }, value: valueRef },
  };
}

function catalogEnumSets(definitions: Catalog["definitions"]) {
  return {
    variants: ["", ...unique(definitions.flatMap((d) => d.variants))],
    propNames: unique(definitions.flatMap((d) => Object.keys(d.props.properties))),
    styleNames: unique(definitions.flatMap((d) => d.styleProps)),
    eventNames: unique(definitions.flatMap((d) => Object.keys(d.events))),
    hasKeys: definitions.some((d) => Object.values(d.events).some((ev) => ev.carries === "none")),
    hasDrag: definitions.some((d) => d.draggable === true),
    hasDrop: definitions.some((d) => Object.values(d.events).some((ev) => ev.role === "drop")),
  };
}

export function buildStrictElementsSchema(
  catalog: Catalog,
  definitions: Catalog["definitions"],
  options: { readonly local?: ObjectSchema; readonly navigation?: UrlRule },
  depth: number,
  cleanSubset: (schema: unknown) => unknown,
): string {
  const { local, navigation } = options;
  const sets = catalogEnumSets(definitions);
  const kinds = ["fragment", ...definitions.map((d) => d.kind)];
  const intentTypes = ["setState", "action", ...(local ? ["setLocal"] : []), ...(navigation ? ["navigate"] : [])];
  const attrNames = [
    "key",
    "$anchor",
    "focus",
    ...(sets.hasKeys ? ["keys"] : []),
    ...(sets.hasDrag ? ["drag"] : []),
    ...(sets.hasDrop ? ["drop"] : []),
    ...(local ? ["when", "bind"] : []),
  ];

  const topVal = ref(`val_${depth}`);
  const defs: Record<string, unknown> = {
    ...strictValueDefs(depth),
    attrEntry: entryArrayDef(attrNames, topVal),
  };
  const nodeProps: Record<string, unknown> = {
    id: { type: "string" },
    parent: { type: "string" },
    kind: { type: "string", enum: kinds },
    variant: { type: "string", enum: sets.variants },
  };
  if (sets.propNames.length) {
    defs.propEntry = entryArrayDef(sets.propNames, topVal);
    nodeProps.props = { type: "array", items: ref("propEntry") };
  }
  if (sets.styleNames.length) {
    defs.styleEntry = entryArrayDef(sets.styleNames, topVal);
    nodeProps.style = { type: "array", items: ref("styleEntry") };
  }
  if (sets.eventNames.length) {
    defs.intent = strictIntentDef(intentTypes, ref("val_0"));
    defs.eventEntry = entryArrayDef(sets.eventNames, ref("intent"));
    nodeProps.events = { type: "array", items: ref("eventEntry") };
  }
  nodeProps.attrs = { type: "array", items: ref("attrEntry") };
  defs.node = {
    type: "object",
    additionalProperties: false,
    required: Object.keys(nodeProps),
    properties: nodeProps,
  };

  const document = cleanSubset({
    title: `Liveframe elements for ${catalog.catalogId}`,
    description: `Cross-provider strict structured-output schema for ${STRICT_PROVIDERS} (value depth ${depth}; flat node table with id/parent links where parent "" is the root; pass output through normalizeStrictElements before renderElements).`,
    type: "object",
    additionalProperties: false,
    required: ["nodes"],
    properties: { nodes: { type: "array", items: ref("node") } },
    $defs: defs,
  }) as Record<string, unknown>;
  assertStrictLimits(document);
  return `${JSON.stringify(document, null, 2)}\n`;
}

function allowedTemplateIntentTypes(manifest: Manifest | undefined, capabilities: Capabilities | undefined): string[] {
  const stateKeys = manifest ? Object.keys(manifest.state.properties) : undefined;
  const localKeys = manifest ? Object.keys(manifest.local?.properties ?? {}) : undefined;
  const hasLocal = !localKeys || localKeys.length > 0;
  const actionNames = manifest ? manifest.actions : capabilities ? Object.keys(capabilities.actions) : undefined;
  const types: string[] = [];
  if (!stateKeys || stateKeys.length > 0) types.push("setState");
  if (hasLocal) types.push("setLocal");
  if (manifest ? manifest.navigate === true : capabilities?.navigation !== undefined || !capabilities)
    types.push("navigate");
  if (!actionNames || actionNames.length > 0) types.push("action");
  return types;
}

export function buildStrictTemplateSchema(
  catalog: Catalog,
  definitions: Catalog["definitions"],
  operators: readonly string[],
  options: {
    readonly manifest?: Manifest;
    readonly capabilities?: Capabilities;
    readonly bound?: boolean;
    readonly paths?: readonly string[];
  },
  depth: number,
  cleanSubset: (schema: unknown) => unknown,
): string {
  const { manifest, capabilities, bound, paths } = options;
  const sets = catalogEnumSets(definitions);
  const kinds = bound
    ? ["fragment", ...definitions.map((d) => d.kind)]
    : ["fragment", "$use", ...definitions.map((d) => d.kind)];
  const intentTypes = allowedTemplateIntentTypes(manifest, capabilities);
  const dirNames = [
    "key",
    "$anchor",
    ...(bound ? [] : ["$use"]),
    "when",
    "bind",
    "focus",
    ...(sets.hasKeys ? ["keys"] : []),
    ...(sets.hasDrag ? ["drag"] : []),
    ...(sets.hasDrop ? ["drop"] : []),
    "$if",
    "eachIn",
    "eachAs",
    "eachIndex",
    "eachKey",
    "letAs",
    "letValue",
  ];

  const topExpr = ref(`expr_${depth}`);
  const defs: Record<string, unknown> = {
    ...strictExprDefs(depth, operators, paths),
    dirEntry: entryArrayDef(dirNames, topExpr),
  };
  const nodeProps: Record<string, unknown> = {
    id: { type: "string" },
    parent: { type: "string" },
    kind: { type: "string", enum: kinds },
    variant: { type: "string", enum: sets.variants },
  };
  if (sets.propNames.length) {
    defs.propEntry = entryArrayDef(sets.propNames, topExpr);
    nodeProps.props = { type: "array", items: ref("propEntry") };
  }
  if (sets.styleNames.length) {
    defs.styleEntry = entryArrayDef(sets.styleNames, topExpr);
    nodeProps.style = { type: "array", items: ref("styleEntry") };
  }
  if (sets.eventNames.length && intentTypes.length) {
    defs.intent = strictIntentDef(intentTypes, ref("expr_0"));
    defs.eventEntry = entryArrayDef(sets.eventNames, ref("intent"));
    nodeProps.events = { type: "array", items: ref("eventEntry") };
  }
  nodeProps.directives = { type: "array", items: ref("dirEntry") };
  defs.node = {
    type: "object",
    additionalProperties: false,
    required: Object.keys(nodeProps),
    properties: nodeProps,
  };

  const root = bound
    ? {
        title: `Liveframe data-bound surface for ${catalog.catalogId}`,
        description: `Cross-provider strict structured-output schema for ${STRICT_PROVIDERS} (expression depth ${depth}; flat node table with id/parent links where parent "" is the root and uniform {$op, args} expressions; pass output through normalizeStrictTemplate with bound: true before renderBound).`,
        type: "object",
        additionalProperties: false,
        required: ["nodes"],
        properties: { nodes: { type: "array", items: ref("node") } },
        $defs: defs,
      }
    : {
        title: `Liveframe template for ${catalog.catalogId}`,
        description: `Cross-provider strict structured-output schema for ${STRICT_PROVIDERS} (expression depth ${depth}; flat node table where parent "" is the root and parent "@ComponentName" is a component root, with uniform {$op, args} expressions; pass output through normalizeStrictTemplate before validateTemplate).`,
        type: "object",
        additionalProperties: false,
        required: ["format", "components", "nodes"],
        properties: {
          format: { type: "string", enum: ["liveframe-template/1"] },
          components: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "params"],
              properties: {
                name: { type: "string" },
                params: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["name", "type", "required"],
                    properties: {
                      name: { type: "string" },
                      type: { type: "string", enum: ["string", "number", "integer", "boolean"] },
                      required: { type: "boolean" },
                    },
                  },
                },
              },
            },
          },
          nodes: { type: "array", items: ref("node") },
        },
        $defs: defs,
      };

  const document = cleanSubset(root) as Record<string, unknown>;
  assertStrictLimits(document);
  return `${JSON.stringify(document, null, 2)}\n`;
}

import { existsSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pkg from "../../package.json" with { type: "json" };
import capabilitiesDoc from "../../schemas/capabilities.json" with { type: "json" };
import catalogDoc from "../../schemas/catalog.json" with { type: "json" };
import manifestDoc from "../../schemas/manifest.json" with { type: "json" };
import templateDoc from "../../schemas/template.json" with { type: "json" };
import treePatchDoc from "../../schemas/tree-patch.json" with { type: "json" };
import treeDoc from "../../schemas/ui-tree.json" with { type: "json" };
import packageDoc from "../../schemas/widget-package.json" with { type: "json" };
import {
  type AuthoringCaptureCell,
  type CaptureInput,
  createAuthoring,
  type DiffInput,
  type PackageRef,
  type PackInput,
  type RenderInput,
} from "../authoring/index.ts";
import { type Capabilities, validateCapabilities } from "../formats/capabilities.ts";
import { type Catalog, validateCatalog } from "../formats/catalog.ts";
import { type LiveframeError, LiveframeFailure, type Result } from "../index.ts";
import { errorMessage, MAX_WIDGET_DEBUG_LENGTH, queue } from "../internal.ts";
import type { AuthoringConfig } from "../preview/authoring.ts";
import type { CaptureBackend } from "../preview/capture/index.ts";
import type { Runner } from "../preview/runner.ts";
import { workerRunner } from "../preview/worker/index.ts";
import { defaultCaptureBackend } from "./capture.ts";
import { readDraftDirectory } from "./draft-dir.ts";

// Kept for existing internal consumers; business logic lives in /authoring.
export { checkAll } from "../authoring/checks.ts";

export class McpSdkMissing extends Error {
  override name = "McpSdkMissing";
  constructor() {
    super("The MCP SDK is required: run `bun add @modelcontextprotocol/server` in the app.");
  }
}

type Sdk = {
  readonly McpServer: typeof import("@modelcontextprotocol/server").McpServer;
  readonly fromJsonSchema: typeof import("@modelcontextprotocol/server").fromJsonSchema;
  readonly StdioServerTransport: typeof import("@modelcontextprotocol/server/stdio").StdioServerTransport;
};

type Server = InstanceType<Sdk["McpServer"]>;

const loadSdk = async (): Promise<Sdk> => {
  const [server, stdio] = await Promise.all([
    import("@modelcontextprotocol/server"),
    import("@modelcontextprotocol/server/stdio"),
  ]);
  return {
    McpServer: server.McpServer,
    fromJsonSchema: server.fromJsonSchema,
    StdioServerTransport: stdio.StdioServerTransport,
  };
};

type ConfigResult =
  | {
      readonly ok: true;
      readonly config: AuthoringConfig;
      readonly catalog: Catalog;
      readonly capabilities: Capabilities;
    }
  | { readonly ok: false; readonly errors: readonly LiveframeError[] };

const invalid = (message: string): LiveframeError => ({ kind: "invalid-document", pointer: "", message });

async function loadConfig(path: string): Promise<ConfigResult> {
  let module: { default?: unknown };
  try {
    module = await import(pathToFileURL(resolve(path)).href);
  } catch (error) {
    return { ok: false, errors: [invalid(errorMessage(error))] };
  }
  const config = module.default as AuthoringConfig | undefined;
  if (typeof config !== "object" || config === null)
    return { ok: false, errors: [invalid("The module has no default export")] };
  const catalog = validateCatalog(config.catalog);
  if (!catalog.ok) return { ok: false, errors: catalog.errors };
  const capabilities = validateCapabilities(config.capabilities);
  if (!capabilities.ok) return { ok: false, errors: capabilities.errors };
  if (config.draftRoot !== undefined) {
    try {
      if (typeof config.draftRoot !== "string" || !config.draftRoot) throw new Error("Expected a directory path");
      const draftRoot = await realpath(resolve(config.draftRoot));
      if (!(await lstat(draftRoot)).isDirectory()) throw new Error("Expected a directory");
      return { ok: true, config: { ...config, draftRoot }, catalog: catalog.value, capabilities: capabilities.value };
    } catch (error) {
      return {
        ok: false,
        errors: [{ ...invalid(errorMessage(error)), pointer: "/draftRoot" }],
      };
    }
  }
  return { ok: true, config, catalog: catalog.value, capabilities: capabilities.value };
}

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const structured = (value: unknown) => ({ ...text(value), structuredContent: value });
const failure = (value: unknown) => ({ ...text(value), isError: true });

const kindsSchema = {
  type: "object",
  properties: {
    kinds: { type: "array", items: { type: "string", minLength: 1 }, minItems: 1, uniqueItems: true },
  },
  required: [],
  additionalProperties: false,
} as const;

type Authoring = ReturnType<typeof createAuthoring>;
const mapped = <T>(result: Result<T>) => (result.ok ? structured(result.value) : failure(result.errors));

function registerCatalogTools(sdk: Sdk, server: Server, authoring: Authoring): void {
  server.registerTool(
    "list_primitives",
    {
      title: "List primitives",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "The catalog's component definitions — props schema, children, events, variants, slots, style props, description and deprecation — so a draft uses only valid kinds, props and events. Pass `kinds` to narrow it.",
      inputSchema: sdk.fromJsonSchema<{ kinds?: string[] }>(kindsSchema),
      outputSchema: sdk.fromJsonSchema(outputSchemas.list_primitives),
    },
    async (input) => mapped(await authoring.listPrimitives(input)),
  );
  server.registerTool(
    "list_vocabulary",
    {
      title: "List vocabulary",
      outputSchema: sdk.fromJsonSchema(outputSchemas.list_vocabulary),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "The catalog's id and closed vocabulary — colour, surface, fillable and typography roles, tones, surfaceTypography, and the space, radius, size and bp names — so style props, recipes and themes use installed names, and a manifest names the catalog it was authored against.",
    },
    async () => mapped(await authoring.listVocabulary()),
  );
  server.registerTool(
    "list_capabilities",
    {
      title: "List capabilities",
      outputSchema: sdk.fromJsonSchema(outputSchemas.list_capabilities),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "Every declared source's params and result schemas, every action's args schema and the declared resources a handle may name, so a draft reads and dispatches only declared capabilities. Declarations only: nothing is resolved or called.",
    },
    async () => mapped(await authoring.listCapabilities()),
  );
  server.registerTool(
    "list_libraries",
    {
      title: "List libraries",
      outputSchema: sdk.fromJsonSchema(outputSchemas.list_libraries),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "The shared library packages the host supplies to drafts: each one's id, version, hash, the names it exports and the specifier to import it from (`liveframe:lib/<id>@<version>`). A draft imports only these, and only the exported names. The list is the host's: no tool adds, changes or removes a library, and an empty list means the host supplied none.",
    },
    async () => mapped(await authoring.listLibraries()),
  );
  server.registerTool(
    "generated_types",
    {
      title: "Generate catalog module",
      outputSchema: sdk.fromJsonSchema(outputSchemas.generated_types),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "A generated catalog module, byte-identical to `liveframe gen` output: types (default), implementations, elementsSchema, templateSchema (a JSON Schema for template drafts, from this server's capabilities; pass `manifest` to enumerate the widget's own paths, state keys and actions) or digest (a Markdown description of the catalog and this server's capabilities for an agent that writes element JSON; pass `index: true` for a one-line-per-kind index or `kinds` for full detail on named kinds). With elementsSchema or templateSchema, pass `strict: true` (and optional `depth`, 1..12) for a non-recursive, all-required strict structured-output schema. With elementsSchema or digest, pass `local` to describe `when`, `bind` and local intents. With templateSchema or digest, pass `bound: true` and the ephemeral `manifest` for the data-bound surface form renderBound reads (its `data` paths, never a value). The result's note names the file to save.",
      inputSchema: sdk.fromJsonSchema<Parameters<Authoring["generatedTypes"]>[0]>({
        type: "object",
        properties: {
          module: {
            description:
              'Optional module: "types" (default, ui.gen.ts), "implementations" (--implementations, ui.definitions.gen.ts), "elementsSchema" (--elements-schema, elements.schema.json), "templateSchema" (--template-schema, template.schema.json) or "digest" (--digest, catalog.digest.md).',
          },
          manifest: {
            description:
              'Optional, with module "templateSchema", or "digest" with `bound`: a draft manifest, or with `bound` the ephemeral manifest the host builds. The output then lists the `$path`s it can read and the state keys and actions it can use.',
          },
          bound: {
            type: "boolean",
            description:
              'Optional, with module "templateSchema" or "digest" and a `manifest`: describe a data-bound surface (one node over `data`, no components) instead of a template or element JSON.',
          },
          local: {
            description:
              'Optional, with module "elementsSchema" or "digest" only: the `local` object schema the host passes to ephemeralManifest. The output then describes `when`, `bind`, the tree expression grammar and the local intents for those keys.',
          },
          index: {
            type: "boolean",
            description:
              'Optional, with module "digest" only: emit a short one-line-per-kind index with writing rules and no per-kind prop detail. Cannot be combined with `kinds`.',
          },
          kinds: {
            type: "array",
            items: { type: "string" },
            description:
              'Optional, with module "digest" only: emit full per-kind detail only for the named kinds (and any resources they reference). Cannot be combined with `index`.',
          },
          strict: {
            type: "boolean",
            description:
              'Optional, with module "elementsSchema" or "templateSchema" only: emit a strict structured-output schema for Anthropic Claude and OpenAI Structured Outputs (flat node table, uniform expression calls, no recursive `$ref`, every property required).',
          },
          depth: {
            type: "integer",
            description:
              "Optional, with `strict: true`: unrolled value/expression nesting depth (integer 1..12; default 2 for elementsSchema, 3 for templateSchema).",
          },
        },
      }),
    },
    async (input) => mapped(await authoring.generatedTypes(input)),
  );
  server.registerTool(
    "check_elements",
    {
      title: "Check elements",
      description:
        "Validate element JSON without a draft. Returns the node count or input errors. No sources are resolved or actions dispatched.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      outputSchema: sdk.fromJsonSchema({
        type: "object",
        properties: { nodes: { type: "integer", minimum: 0 } },
        required: ["nodes"],
        additionalProperties: false,
      }),
      inputSchema: sdk.fromJsonSchema<Parameters<Authoring["checkElements"]>[0]>({
        type: "object",
        properties: {
          elements: { description: "Required. Element JSON or one bound template node when sources is supplied." },
          actions: { description: "Allowed action names from list_capabilities." },
          state: { description: "Initial state object." },
          local: { description: "Local state schema, paired with initialLocal." },
          initialLocal: { description: "Initial local state object." },
          navigate: { description: "Allow navigation when the host offers it." },
          sources: { description: "Manifest source map by alias. Enables bound validation." },
          data: { description: "Sample results by alias to count expanded nodes instead of guaranteed nodes." },
          strict: { description: "Normalize strict structured output before validation." },
        },
      }),
    },
    async (input) => mapped(await authoring.checkElements(input)),
  );
}

type JsonObject = Record<string, unknown>;
const strip = (schema: JsonObject, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(schema).filter(([key]) => !keys.includes(key)));

const stringSchema = { type: "string" };
const stringsSchema = { type: "array", items: stringSchema };
const errorProperties = {
  kind: stringSchema,
  pointer: stringSchema,
  message: stringSchema,
  expected: stringSchema,
  nodeId: stringSchema,
  debug: { type: "string", maxLength: MAX_WIDGET_DEBUG_LENGTH },
};
const errorSchema = {
  type: "object",
  properties: errorProperties,
  required: ["kind", "pointer", "message"],
  additionalProperties: false,
};
const statusesSchema = {
  type: "array",
  items: {
    anyOf: [
      {
        type: "object",
        properties: { scenario: stringSchema, ok: { const: true }, nodes: { type: "integer", minimum: 1 } },
        required: ["scenario", "ok", "nodes"],
        additionalProperties: false,
      },
      {
        type: "object",
        properties: { ...errorProperties, ok: { const: false }, scenarios: stringsSchema },
        required: ["kind", "pointer", "message", "ok", "scenarios"],
        additionalProperties: false,
      },
    ],
  },
};

const booleanSchema = { type: "boolean" };
const packageRefSchema = {
  type: "object",
  properties: {
    id: manifestDoc.properties.id,
    version: manifestDoc.properties.version,
    hash: packageDoc.properties.hash,
  },
  required: ["id", "version", "hash"],
  additionalProperties: false,
};
const pinSchema = {
  type: "object",
  properties: { version: manifestDoc.properties.version, hash: packageDoc.properties.hash },
  required: ["version", "hash"],
  additionalProperties: false,
};
const schemaChangeProperties = {
  level: { enum: ["none", "compatible", "breaking"] },
  reasons: stringsSchema,
};
const schemaChangeSchema = {
  type: "object",
  properties: schemaChangeProperties,
  required: ["level", "reasons"],
  additionalProperties: false,
};
const addedRemovedSchema = {
  type: "object",
  properties: { added: stringsSchema, removed: stringsSchema },
  required: ["added", "removed"],
  additionalProperties: false,
};
const packageChangeSchema = {
  type: "object",
  properties: {
    privilege: {
      type: "object",
      properties: {
        actionsAdded: {
          type: "array",
          items: {
            type: "object",
            properties: { name: stringSchema, confirm: booleanSchema, irreversible: booleanSchema },
            required: ["name", "confirm", "irreversible"],
            additionalProperties: false,
          },
        },
        actionsRemoved: stringsSchema,
        sourcesAdded: {
          type: "array",
          items: {
            type: "object",
            properties: { alias: stringSchema, source: stringSchema },
            required: ["alias", "source"],
            additionalProperties: false,
          },
        },
        sourcesRemoved: {
          type: "array",
          items: {
            type: "object",
            properties: { alias: stringSchema, source: stringSchema },
            required: ["alias", "source"],
            additionalProperties: false,
          },
        },
        sourcesRebound: {
          type: "array",
          items: {
            type: "object",
            properties: {
              alias: stringSchema,
              before: stringSchema,
              after: stringSchema,
              paramsChanged: booleanSchema,
            },
            required: ["alias", "before", "after", "paramsChanged"],
            additionalProperties: false,
          },
        },
        navigate: { enum: ["unchanged", "added", "removed"] },
        dependenciesAdded: { type: "array", items: packageRefSchema },
        dependenciesRemoved: { type: "array", items: packageRefSchema },
        dependenciesRepinned: {
          type: "array",
          items: {
            type: "object",
            properties: { id: manifestDoc.properties.id, before: pinSchema, after: pinSchema },
            required: ["id", "before", "after"],
            additionalProperties: false,
          },
        },
      },
      required: [
        "actionsAdded",
        "actionsRemoved",
        "sourcesAdded",
        "sourcesRemoved",
        "sourcesRebound",
        "navigate",
        "dependenciesAdded",
        "dependenciesRemoved",
        "dependenciesRepinned",
      ],
      additionalProperties: false,
    },
    contract: {
      type: "object",
      properties: {
        params: schemaChangeSchema,
        state: {
          type: "object",
          properties: { ...schemaChangeProperties, migrateState: { enum: ["declared", "absent"] } },
          required: ["level", "reasons", "migrateState"],
          additionalProperties: false,
        },
        context: schemaChangeSchema,
        local: schemaChangeSchema,
        urlState: addedRemovedSchema,
        exports: addedRemovedSchema,
      },
      required: ["params", "state", "context", "local", "urlState", "exports"],
      additionalProperties: false,
    },
    content: {
      type: "object",
      properties: {
        code: booleanSchema,
        scenarios: booleanSchema,
        description: booleanSchema,
        meta: booleanSchema,
        initialState: booleanSchema,
        initialLocal: booleanSchema,
      },
      required: ["code", "scenarios", "description", "meta", "initialState", "initialLocal"],
      additionalProperties: false,
    },
  },
  required: ["privilege", "contract", "content"],
  additionalProperties: false,
};
const captureCellsSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      scenario: stringSchema,
      width: { type: "integer" },
      theme: stringSchema,
      designSystem: stringSchema,
      errors: { type: "array", items: errorSchema },
      media: {
        type: "object",
        properties: {
          textScale: { type: "number" },
          forcedColors: { type: "string", enum: ["none", "active"] },
          reducedMotion: { type: "string", enum: ["no-preference", "reduce"] },
        },
        additionalProperties: false,
      },
      layout: {
        anyOf: [
          { type: "null" },
          {
            type: "object",
            properties: {
              width: { type: "number" },
              height: { type: "number" },
              overflowX: { type: "boolean" },
              overflowing: { type: "array", items: stringSchema },
              nodes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: stringSchema,
                    x: { type: "number" },
                    y: { type: "number" },
                    width: { type: "number" },
                    height: { type: "number" },
                  },
                  required: ["id", "x", "y", "width", "height"],
                  additionalProperties: false,
                },
              },
            },
            required: ["width", "height", "overflowX", "overflowing", "nodes"],
            additionalProperties: false,
          },
        ],
      },
    },
    required: ["scenario", "width", "theme", "designSystem", "errors"],
    additionalProperties: false,
  },
};

// Each output is self-contained; lift tree definitions so union branches retain local references.
const outputSchemas = {
  list_primitives: { type: "array", items: catalogDoc.properties.definitions.items, $defs: catalogDoc.$defs },
  list_vocabulary: {
    type: "object",
    properties: { catalogId: catalogDoc.properties.catalogId, vocabulary: catalogDoc.properties.vocabulary },
    required: ["catalogId", "vocabulary"],
    additionalProperties: false,
    $defs: catalogDoc.$defs,
  },
  list_capabilities: strip(capabilitiesDoc, ["$id", "$schema"]),
  list_libraries: {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: manifestDoc.properties.id,
        version: manifestDoc.properties.version,
        hash: packageDoc.properties.hash,
        exports: { type: "array", items: stringSchema },
        specifier: stringSchema,
        description: stringSchema,
      },
      required: ["id", "version", "hash", "exports", "specifier"],
      additionalProperties: false,
    },
  },
  generated_types: {
    type: "object",
    properties: { note: stringSchema, types: stringSchema },
    required: ["note", "types"],
    additionalProperties: false,
  },
  open_package: {
    type: "object",
    properties: {
      id: manifestDoc.properties.id,
      version: manifestDoc.properties.version,
      hash: packageDoc.properties.hash,
      kind: { enum: ["template", "code"] },
      manifest: strip(manifestDoc, ["$id", "$schema", "$defs"]),
      scenarios: packageDoc.properties.scenarios,
      template: strip(templateDoc, ["$id", "$schema", "$defs"]),
      sourcesAvailable: { type: "boolean" },
      files: { type: "object", additionalProperties: stringSchema },
      entry: stringSchema,
    },
    required: ["id", "version", "hash", "kind", "manifest", "scenarios"],
    oneOf: [
      {
        properties: { kind: { const: "template" }, files: false, entry: false, sourcesAvailable: false },
        required: ["template"],
      },
      {
        properties: { kind: { const: "code" }, template: false, sourcesAvailable: { const: true } },
        required: ["sourcesAvailable", "files", "entry"],
      },
      {
        properties: {
          kind: { const: "code" },
          template: false,
          sourcesAvailable: { const: false },
          files: false,
          entry: false,
        },
        required: ["sourcesAvailable"],
      },
    ],
    additionalProperties: false,
    $defs: { ...manifestDoc.$defs, ...templateDoc.$defs, ...packageDoc.$defs },
  },
  pack_draft: {
    type: "object",
    properties: {
      hash: packageDoc.properties.hash,
      id: manifestDoc.properties.id,
      version: manifestDoc.properties.version,
      description: manifestDoc.properties.description,
      meta: manifestDoc.properties.meta,
      scenarios: { type: "array", items: packageDoc.$defs.scenario.properties.name },
    },
    required: ["hash", "id", "version", "scenarios"],
    additionalProperties: false,
    $defs: { json: manifestDoc.$defs.json },
  },
  render_scenarios: {
    anyOf: [strip(treeDoc, ["$id", "$schema", "$defs"]), statusesSchema],
    $defs: treeDoc.$defs,
  },
  set_state: strip(treeDoc, ["$id", "$schema"]),
  diff_packages: {
    type: "object",
    properties: {
      a: packageRefSchema,
      b: packageRefSchema,
      manifest: packageChangeSchema,
      scenarios: {
        type: "array",
        items: {
          oneOf: [
            {
              type: "object",
              properties: { scenario: stringSchema, patch: strip(treePatchDoc, ["$id", "$schema", "$defs"]) },
              required: ["scenario", "patch"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: { scenario: stringSchema, only: { enum: ["a", "b"] } },
              required: ["scenario", "only"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                scenario: stringSchema,
                errors: {
                  type: "object",
                  properties: {
                    a: { type: "array", items: errorSchema },
                    b: { type: "array", items: errorSchema },
                  },
                  minProperties: 1,
                  additionalProperties: false,
                },
              },
              required: ["scenario", "errors"],
              additionalProperties: false,
            },
          ],
        },
      },
      captures: {
        type: "object",
        properties: { a: captureCellsSchema, b: captureCellsSchema },
        required: ["a", "b"],
        additionalProperties: false,
      },
    },
    required: ["a", "b", "manifest", "scenarios"],
    additionalProperties: false,
    $defs: treePatchDoc.$defs,
  },
  capture_preview: captureCellsSchema,
  propose_install: {
    type: "object",
    properties: {
      proposalId: { type: "string", minLength: 1, maxLength: 256 },
      package: packageRefSchema,
    },
    required: ["proposalId", "package"],
    additionalProperties: false,
  },
  propose_placement: {
    type: "object",
    properties: {
      proposalId: { type: "string", minLength: 1, maxLength: 256 },
    },
    required: ["proposalId"],
    additionalProperties: false,
  },
} satisfies Record<string, Parameters<Sdk["fromJsonSchema"]>[0]>;

/**
 * `pack_draft` and `render_scenarios` take a permissive top-level object: the
 * handler validates the nested documents itself, so every argument error is a
 * `LiveframeError` with a document-root pointer (`/manifest/id`) rather than the
 * SDK's bare validation string. The published schemas stay in `$defs` so an agent
 * reading `tools/list` still sees the shapes it must author against.
 */
const packSchema = {
  type: "object",
  properties: {
    dir: {
      description:
        "Optional directory beneath config.draftRoot. Reads top-level .ts/.tsx, manifest.json and scenarios.json; entry defaults to entry.tsx. A directory holding template.json is a template draft: it reads template.json, manifest.json and scenarios.json and takes no source files or entry. Cannot combine with files, template, manifest or scenarios.",
    },
    template: {
      description:
        'Alternative to files and entry: a template widget document (format "liveframe-template/1"), data only and never executed. Generate its schema with generated_types({ module: "templateSchema" }).',
    },
    files: {
      description:
        'Required for inline code drafts. Source files by path: a non-empty object of file path to module source. See "$defs".',
    },
    entry: {
      description:
        "Required for inline code drafts; defaults to entry.tsx with dir. The entry file path: one of `files`' keys.",
    },
    manifest: {
      description:
        'Required for inline drafts. The widget manifest. Its published schema is "$defs" (urn:liveframe:manifest:1).',
    },
    scenarios: {
      description:
        'Required for inline drafts. One to 64 scenarios: name, params, context, optional state, data sources and action statuses. See "$defs.scenario".',
    },
  },
  // `json` is byte-identical in both published schemas, so one copy serves both.
  $defs: { ...(manifestDoc.$defs as JsonObject), ...(packageDoc.$defs as JsonObject) },
};

const renderSchema = {
  type: "object",
  properties: {
    scenario: { description: "A scenario name from the packed draft. Omit it to check every scenario at once." },
    state: {
      description: 'Optional state override for this render: any JSON value. "$defs.json" is the value schema.',
    },
    context: {
      description: 'Optional context override for this render: any JSON value. "$defs.json" is the value schema.',
    },
    actions: {
      description:
        'Optional action statuses for this render: an object keyed by action name or result key, each {status: "pending"|"ok"|"failed"|"refused", action?, reason?, value?, at?}. Checked against the manifest; defaults to the scenario\'s actions.',
    },
    outcomes: {
      description:
        "Optional boolean: true expands each selected scenario's single sourceOutcome source into ok, unauthorized, unavailable, stale, failed and, when declared, pending. Scenarios with no outcome source render once; more than one is an error. Always returns scenario statuses when true, even with scenario.",
    },
    live: { description: "Optional boolean: true reads live source data from the host. Incompatible with outcomes." },
  },
  $defs: { json: (packageDoc.$defs as JsonObject).json },
};

function registerDraftTools(sdk: Sdk, server: Server, authoring: Authoring): void {
  const schema = (value: object) => value as Parameters<Sdk["fromJsonSchema"]>[0];
  server.registerTool(
    "open_package",
    {
      title: "Open package",
      outputSchema: sdk.fromJsonSchema(schema(outputSchemas.open_package)),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "Open an installed package by id, semantic version and hash as the current draft. Returns the template or available verified sources.",
      inputSchema: sdk.fromJsonSchema<PackageRef>({
        type: "object",
        properties: {
          id: { description: "Manifest id (up to 64 characters)" },
          version: { description: "Semantic version (up to 64 characters)" },
          hash: { description: "sha256- followed by 64 lowercase hex digits" },
        },
      }),
    },
    async (input) => mapped(await authoring.open(input)),
  );
  server.registerTool(
    "pack_draft",
    {
      title: "Pack draft",
      outputSchema: sdk.fromJsonSchema(outputSchemas.pack_draft),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description:
        "Packs a draft — inline files, entry, manifest and scenarios; a template, manifest and scenarios; or dir beneath config.draftRoot with optional entry — through the same packer production uses, and returns its hash plus manifest id, version, description and scenario names. A failed pack returns its LiveframeErrors and keeps the previous draft current.",
      inputSchema: sdk.fromJsonSchema<PackInput>(schema(packSchema)),
    },
    async (input) => mapped(await authoring.packDraft(input)),
  );
  server.registerTool(
    "patch_template",
    {
      title: "Patch template",
      outputSchema: sdk.fromJsonSchema(outputSchemas.pack_draft),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      description: "Edit the current template and return the pack_draft summary. Failed edits keep the previous draft.",
      inputSchema: sdk.fromJsonSchema<Parameters<Authoring["patchTemplate"]>[0]>({
        type: "object",
        properties: {
          operations: {
            description:
              "Required array of 1–64 edits (256 KiB total). Each has op (set, insert or remove), a non-empty JSON pointer in pointer, and value for set or insert. Insert at /- to append.",
          },
        },
      }),
    },
    async (input) => mapped(await authoring.patchTemplate(input)),
  );
  server.registerTool(
    "set_state",
    {
      title: "Apply offered state event",
      outputSchema: sdk.fromJsonSchema(outputSchemas.set_state),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      description:
        "Applies an offered setState event from the current single-scenario render and returns its new tree (at most 256 KiB). Origin requires nodeId and event. Literal values are preserved; otherwise value completes the event, or stands for the local key a fromLocal event reads. Actions are refused. Call render_scenarios with a scenario first.",
      inputSchema: sdk.fromJsonSchema<Parameters<Authoring["setState"]>[0]>({
        type: "object",
        properties: {
          origin: { description: "Required. An object with nodeId and event from the current tree's own events." },
          value: {
            description:
              "Optional JSON value carried by the event, or the local value a fromLocal event reads; ignored when the intent has a literal value.",
          },
        },
      }),
    },
    async (input) => mapped(await authoring.setState(input)),
  );
  server.registerTool(
    "render_scenarios",
    {
      title: "Render scenarios",
      outputSchema: sdk.fromJsonSchema(outputSchemas.render_scenarios),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      description:
        "Renders the packed draft through the app's runner. With `scenario`, returns that scenario's UI tree (at most 256 KiB) or its LiveframeErrors, optionally overridden by `state` and `context`. Without it, returns every scenario's status — ok with its node count — plus each distinct error once, listing the scenarios that share it. With `outcomes: true`, expands sourceOutcome sources and always returns statuses, even with `scenario`.",
      inputSchema: sdk.fromJsonSchema<RenderInput>(schema(renderSchema)),
    },
    async (input) => mapped(await authoring.renderScenarios(input)),
  );
  server.registerTool(
    "propose_install",
    {
      title: "Propose install",
      outputSchema: sdk.fromJsonSchema(schema(outputSchemas.propose_install)),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      description:
        "Hand the current packed draft to the app's proposeInstall hook and return its opaque proposalId and package reference. Installs and approves nothing.",
    },
    async () => mapped(await authoring.proposeInstall()),
  );
  server.registerTool(
    "propose_placement",
    {
      title: "Propose placement",
      outputSchema: sdk.fromJsonSchema(schema(outputSchemas.propose_placement)),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      description:
        "Hand a placement proposal ({ package, slot, params }) to the app's proposePlacement hook and return its opaque proposalId. Validates params against the current draft when package matches it. Places and approves nothing.",
      inputSchema: sdk.fromJsonSchema<Parameters<Authoring["proposePlacement"]>[0]>(
        schema({
          type: "object",
          properties: {
            package: { description: "Required. Package reference: { id, version, hash }." },
            slot: { description: "Required. Placement slot name (1–64 characters of A-Z, a-z, 0-9, ., _, -)." },
            params: { description: 'Required. Placement params: any JSON value. "$defs.json" is the value schema.' },
          },
          $defs: { json: (packageDoc.$defs as JsonObject).json },
        }),
      ),
    },
    async (input) => mapped(await authoring.proposePlacement(input)),
  );
}

const captureSchema = {
  type: "object",
  properties: {
    scenarios: { type: "array", items: { type: "string" } },
    widths: { type: "array", items: { type: "integer" } },
    themes: { type: "array", items: { type: "string" } },
    designSystems: { type: "array", items: { type: "string" } },
    layout: { type: "boolean" },
    media: {
      type: "object",
      properties: {
        textScale: { type: "array", items: { type: "number" } },
        forcedColors: { type: "array", items: { type: "string", enum: ["none", "active"] } },
        reducedMotion: { type: "array", items: { type: "string", enum: ["no-preference", "reduce"] } },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: "image/png" };

const cellMetadata = ({ scenario, width, theme, designSystem, errors, layout, media }: AuthoringCaptureCell) => ({
  scenario,
  width,
  theme,
  designSystem,
  errors,
  ...(layout === undefined ? {} : { layout }),
  ...(media === undefined ? {} : { media }),
});

function appendCells(content: Content[], cells: readonly AuthoringCaptureCell[], prefix = ""): void {
  for (const cell of cells) {
    content.push({
      type: "text",
      text: `${prefix}${cell.scenario} @${cell.width}px\n${cell.aria ?? ""}`,
    });
    content.push({ type: "image", data: Buffer.from(cell.png).toString("base64"), mimeType: "image/png" });
  }
}

function registerCaptureTool(sdk: Sdk, server: Server, authoring: Authoring, maxCaptureCells: number): void {
  server.registerTool(
    "diff_packages",
    {
      title: "Diff packages",
      outputSchema: sdk.fromJsonSchema(outputSchemas.diff_packages as Parameters<Sdk["fromJsonSchema"]>[0]),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      description: `Compare two versions of one widget ("draft" or { id, version, hash }) without changing the current draft. Returns the manifest delta from classifyPackageChange, one tree patch (at most 256 KiB) per shared scenario or added/removed/error entries, and an optional capture pair counting both sides together against maxCaptureCells (at most ${maxCaptureCells} total).`,
      inputSchema: sdk.fromJsonSchema<DiffInput>({
        type: "object",
        properties: {
          a: { description: 'Required. First side: "draft" or { id, version, hash }.' },
          b: { description: 'Required. Second side: "draft" or { id, version, hash }.' },
          capture: {
            description: `Optional capture options ({ scenarios?, widths?, themes?, designSystems?, layout?, media? }). Both sides together count against maxCaptureCells (at most ${maxCaptureCells} total).`,
          },
        },
      }),
    },
    async (input) => {
      const result = await authoring.diff(input);
      if (!result.ok) return failure(result.errors);
      const { captures, ...rest } = result.value;
      if (!captures) return structured(rest);
      const response = structured({
        ...rest,
        captures: { a: captures.a.map(cellMetadata), b: captures.b.map(cellMetadata) },
      });
      const content: Content[] = response.content;
      appendCells(content, captures.a, "a: ");
      appendCells(content, captures.b, "b: ");
      return { ...response, content };
    },
  );
  server.registerTool(
    "capture_preview",
    {
      title: "Capture preview",
      outputSchema: sdk.fromJsonSchema(outputSchemas.capture_preview),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      description: `Captures the bound preview page's cells — at most ${maxCaptureCells} per call — and returns each cell's coordinates, LiveframeErrors and accessibility snapshot as text with its PNG as an image. Omit an axis to keep every value the page declares. With \`layout: true\`, each cell also carries its layout — \`{ width, height, overflowX, overflowing, nodes: [{ id, x, y, width, height }] }\` in CSS pixels relative to the cell, or null when the capture backend cannot measure — so a row and a stack, or an overflowing row, are told apart by numbers rather than by image height. With \`media\` — \`{ textScale?: number[], forcedColors?: ("none"|"active")[], reducedMotion?: ("no-preference"|"reduce")[] }\` — every requested value multiplies the cells and each cell reports its own \`media\` coordinates: \`textScale: [2]\` captures at a 200% root font-size (WCAG 1.4.4), and the other two emulate the media features of the same names. A backend that cannot emulate refuses the call with \`not-found\` naming the axis.`,
      inputSchema: sdk.fromJsonSchema<CaptureInput>({
        ...captureSchema,
        properties: {
          ...captureSchema.properties,
          local: {
            type: "object",
            description: "Initial browser-local values matching manifest.local (16 KiB maximum).",
          },
          live: { description: "Optional boolean: true renders with live source data during capture." },
        },
      } as Parameters<Sdk["fromJsonSchema"]>[0]),
    },
    async (input) => {
      const result = await authoring.capturePreview(input);
      if (!result.ok) return failure(result.errors);
      const response = structured(result.value.map(cellMetadata));
      const content: Content[] = response.content;
      appendCells(content, result.value);
      return { ...response, content };
    },
  );
}

function lazyCaptureBackend(): CaptureBackend {
  let backend: CaptureBackend | undefined;
  return {
    async open(url) {
      backend ??= await defaultCaptureBackend();
      return backend.open(url);
    },
    async close() {
      await backend?.close?.();
      backend = undefined;
    },
  };
}

const QUICKJS_PACKAGE = "@arnilo/liveframe-runner-quickjs";

/** The notice's second sentence when the isolated runner package sits in the config's module tree; nothing changes but the text. */
function quickjsAdvice(configPath: string): string {
  // Walk the tree by hand: `Bun.resolveSync` also answers from Bun's global install cache, which the config cannot import.
  for (let dir = dirname(resolve(configPath)); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "node_modules", QUICKJS_PACKAGE, "package.json"))) break;
    if (dirname(dir) === dir) return "";
  }
  return ` ${QUICKJS_PACKAGE} is installed: set \`runner: await quickjsRunner()\` in the config (import { quickjsRunner } from "${QUICKJS_PACKAGE}").`;
}

/** Runs the authoring MCP server until stdin ends or a signal arrives. Returns the exit code. */
export async function mcp(path: string, load: () => Promise<Sdk> = loadSdk): Promise<number> {
  const sdk = await load().catch(() => {
    throw new McpSdkMissing();
  });
  const loaded = await loadConfig(path);
  if (!loaded.ok) {
    console.error(JSON.stringify(loaded.errors, null, 2));
    return 2;
  }
  const { config, catalog, capabilities } = loaded;
  // Draft code runs with this process's permissions only when the operator says so, in exactly these words.
  if (config.runner === undefined && config.trustDrafts !== true) {
    const message = `Choose how drafts run: set \`runner\` to an isolated runner, or set \`trustDrafts: true\` to run them in workerRunner() with this process's permissions.${quickjsAdvice(path)}`;
    console.error(JSON.stringify([{ kind: "invalid-document", pointer: "/runner", message }], null, 2));
    return 2;
  }
  const owned = config.runner === undefined;
  const runner: Runner & { close?(): void } = config.runner ?? workerRunner();
  let authoring: Authoring;
  try {
    authoring = createAuthoring({
      ...config,
      catalog,
      capabilities,
      runner,
      capture: config.capture ?? lazyCaptureBackend(),
    });
  } catch (error) {
    if (owned) runner.close?.();
    if (!(error instanceof LiveframeFailure)) throw error;
    console.error(JSON.stringify(error.errors, null, 2));
    return 2;
  }
  // Say plainly what trusting drafts means: agent-written code runs with this process's permissions.
  if (owned)
    console.error(
      `liveframe mcp: trustDrafts is true and no runner is configured, so drafts run in workerRunner() with this process's permissions. Give an untrusted agent an isolated runner (config.runner).${quickjsAdvice(path)}`,
    );
  const server = new sdk.McpServer({ name: "liveframe", version: pkg.version });
  // Include disk reads in arrival order, before the host-free authoring queue.
  const queued = queue();
  const drafts: Authoring = {
    ...authoring,
    open: (input) => queued(() => authoring.open(input)),
    packDraft: (input) =>
      queued(async () => {
        // A `libraries` argument goes straight to the authoring layer, which refuses it by name.
        if (!Object.hasOwn(input, "dir") || Object.hasOwn(input, "libraries")) return authoring.packDraft(input);
        const read = await readDraftDirectory(config.draftRoot, input);
        return read.ok ? authoring.packDraft(read.value) : read;
      }),
    patchTemplate: (input) => queued(() => authoring.patchTemplate(input)),
    diff: (input) => queued(() => authoring.diff(input)),
    renderScenarios: (input) => queued(() => authoring.renderScenarios(input)),
    setState: (input) => queued(() => authoring.setState(input)),
    capturePreview: (input) => queued(() => authoring.capturePreview(input)),
    proposeInstall: () => queued(() => authoring.proposeInstall()),
    proposePlacement: (input) => queued(() => authoring.proposePlacement(input)),
  };
  registerCatalogTools(sdk, server, authoring);
  registerDraftTools(sdk, server, drafts);
  registerCaptureTool(sdk, server, drafts, config.maxCaptureCells ?? 12);
  await server.connect(new sdk.StdioServerTransport());
  await new Promise<void>((resolveStop) => {
    const stop = () => resolveStop();
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
    process.stdin.once("end", stop);
    process.stdin.once("close", stop);
  });
  await server.close().catch(() => {});
  await queued(async () => {}); // drain the queue
  await authoring.close();
  if (owned) runner.close?.();
  return 0;
}

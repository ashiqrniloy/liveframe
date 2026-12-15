import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import boundCapabilitiesJson from "../../conformance/corpus/common/bound-capabilities.json" with { type: "json" };
import boundManifestJson from "../../conformance/corpus/common/bound-manifest.json" with { type: "json" };
import starterCatalogJson from "../../packages/starter/src/catalog.json" with { type: "json" };
import { createAuthoring } from "../authoring/index.ts";
import {
  bool,
  type Capabilities,
  type Catalog,
  compileValidator,
  defineComponent,
  type LiveframeError,
  LiveframeFailure,
  num,
  obj,
  str,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../index.ts";
import { inProcessRunner } from "../preview/index.ts";
import { generateElementsSchema, generateTemplateSchema } from "../sdk/gen.ts";
import {
  ephemeralManifest,
  normalizeStrictElements,
  normalizeStrictTemplate,
  renderBound,
  renderElements,
} from "../sdk/index.ts";
import { validateTemplate } from "../template/index.ts";
import proofCatalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import proofCapabilitiesJson from "./fixtures/widgets/capabilities.json" with { type: "json" };

function unwrap<T>(result: { ok: true; value: T } | { ok: false; errors: readonly unknown[] }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const proofCatalog = unwrap(validateCatalog(proofCatalogJson));
const proofCapabilities = unwrap(validateCapabilities(proofCapabilitiesJson));
const starterCatalog = unwrap(validateCatalog(starterCatalogJson));
const boundCapabilities = unwrap(validateCapabilities(boundCapabilitiesJson));
const boundManifest = unwrap(
  validateManifest(boundManifestJson, { catalog: proofCatalog, capabilities: boundCapabilities }),
);

const STRICT_FORBIDDEN_KEYWORDS = new Set([
  "oneOf",
  "allOf",
  "not",
  "const",
  "dependentRequired",
  "dependentSchemas",
  "if",
  "then",
  "else",
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "multipleOf",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
  "patternProperties",
  "propertyNames",
  "$schema",
  "$id",
]);

/** Assert every cross-provider strict JSON Schema invariant (Anthropic Claude + OpenAI). */
function assertStrictSchemaInvariants(schema: Record<string, unknown>, label: string): void {
  expect(schema.type, `${label}: root must be object`).toBe("object");
  expect(schema.additionalProperties, `${label}: root must forbid additionalProperties`).toBe(false);
  expect(typeof schema.description, `${label}: description must name providers`).toBe("string");
  expect(schema.description as string, `${label}: description must name Anthropic Claude`).toContain(
    "Anthropic Claude",
  );
  expect(schema.description as string, `${label}: description must name OpenAI`).toContain("OpenAI");

  const defs = (schema.$defs ?? {}) as Record<string, unknown>;
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const checkAcyclic = (node: unknown, path: string): void => {
    if (typeof node === "boolean") throw new Error(`${label}: boolean schema at ${path}`);
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) checkAcyclic(node[i], `${path}/${i}`);
      return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.$ref === "string") {
      expect(Object.keys(record), `${label}: sibling keys on $ref at ${path}`).toEqual(["$ref"]);
      const target = record.$ref.replace(/^#\/\$defs\//, "");
      if (!(target in defs)) throw new Error(`${label}: unresolved $ref ${record.$ref} at ${path}`);
      if (visiting.has(target)) throw new Error(`${label}: recursive $ref cycle on ${target} at ${path}`);
      if (visited.has(target)) return;
      visiting.add(target);
      checkAcyclic(defs[target], `#/$defs/${target}`);
      visiting.delete(target);
      visited.add(target);
      return;
    }
    for (const [key, value] of Object.entries(record)) {
      if (STRICT_FORBIDDEN_KEYWORDS.has(key)) throw new Error(`${label}: forbidden keyword "${key}" at ${path}`);
      if (key === "$defs") continue;
      if (key === "properties" && value && typeof value === "object") {
        for (const [pk, pv] of Object.entries(value as Record<string, unknown>))
          checkAcyclic(pv, `${path}/properties/${pk}`);
      } else if (key === "anyOf" && Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) checkAcyclic(value[i], `${path}/anyOf/${i}`);
      } else if (key === "items") {
        checkAcyclic(value, `${path}/items`);
      }
    }
    if (record.type === "object") {
      expect(record.additionalProperties, `${label}: additionalProperties at ${path}`).toBe(false);
      const propKeys = Object.keys((record.properties ?? {}) as Record<string, unknown>);
      const req = (record.required ?? []) as string[];
      expect([...req].sort(), `${label}: every property required at ${path}`).toEqual([...propKeys].sort());
    }
    if (Array.isArray(record.enum)) {
      expect(typeof record.type, `${label}: enum missing explicit type at ${path}`).toBe("string");
    }
  };

  checkAcyclic(schema, "#");
  for (const [name, def] of Object.entries(defs)) checkAcyclic(def, `#/$defs/${name}`);

  // Must compile cleanly under Ajv 2020-12 strict mode.
  const ajv = new Ajv2020({ strict: true });
  ajv.compile(schema);
}

test("strict_schema_has_no_recursive_reference_and_every_member_required", async () => {
  const local = obj({ query: str({ maxLength: 64 }), open: bool() });
  const nav = { schemes: ["https"] as const, relative: true };
  const manifest = unwrap(
    validateManifest(
      {
        format: "liveframe-manifest/1",
        id: "strict.check",
        version: "1.0.0",
        catalogId: proofCatalog.catalogId,
        params: obj({ title: str({ maxLength: 64 }) }),
        state: obj({ filter: str({ maxLength: 32 }) }),
        initialState: { filter: "all" },
        context: obj({}),
        sources: {},
        actions: [],
      },
      { catalog: proofCatalog, capabilities: proofCapabilities },
    ),
  );

  const schemas: [string, string][] = [
    ["proof elements", generateElementsSchema(proofCatalog, { strict: true })],
    [
      "proof elements+local+nav",
      generateElementsSchema(proofCatalog, { local, navigation: nav, strict: true, depth: 3 }),
    ],
    ["proof template", generateTemplateSchema(proofCatalog, { capabilities: proofCapabilities, strict: true })],
    [
      "proof template+manifest",
      generateTemplateSchema(proofCatalog, { capabilities: proofCapabilities, manifest, strict: true, depth: 3 }),
    ],
    [
      "proof bound",
      generateTemplateSchema(proofCatalog, {
        capabilities: boundCapabilities,
        manifest: boundManifest,
        bound: true,
        strict: true,
      }),
    ],
    ["starter elements", generateElementsSchema(starterCatalog, { strict: true })],
    ["starter template", generateTemplateSchema(starterCatalog, { strict: true })],
  ];

  for (const [label, text] of schemas) {
    assertStrictSchemaInvariants(JSON.parse(text), label);
  }

  // Deterministic and matches committed fixtures.
  expect(generateElementsSchema(proofCatalog, { strict: true })).toBe(
    await Bun.file("src/__tests__/fixtures/widgets/elements.strict.schema.json").text(),
  );
  expect(generateTemplateSchema(proofCatalog, { capabilities: proofCapabilities, strict: true })).toBe(
    await Bun.file("src/__tests__/fixtures/widgets/template.strict.schema.json").text(),
  );
  expect(
    generateTemplateSchema(proofCatalog, {
      capabilities: boundCapabilities,
      manifest: boundManifest,
      bound: true,
      strict: true,
    }),
  ).toBe(await Bun.file("src/__tests__/fixtures/widgets/bound.strict.schema.json").text());
});

test("strict_document_normalises_to_the_same_tree", () => {
  const nullableCatalog = unwrap(
    validateCatalog({
      format: "liveframe-catalog/1",
      catalogId: "test.strict@1",
      description: "Strict normaliser fixture.",
      vocabulary: {
        colourRoles: ["text.primary", "surface.base"],
        surfaceRoles: ["surface.base"],
        fillableRoles: [],
        typographyRoles: ["body"],
        space: ["space.1", "space.2"],
        radius: ["radius.control"],
        size: ["size.glyph"],
        breakpoints: ["bp.sm"],
        tones: { default: "text.primary" },
        surfaceTypography: "body",
      },
      definitions: [
        defineComponent({
          kind: "stack",
          description: "Vertical container.",
          props: obj({}),
          children: "any",
          variants: ["default"],
          defaultVariant: "default",
          slots: ["root"],
          events: {},
          styleProps: ["gap"],
          a11y: { role: "group" },
        }),
        defineComponent({
          kind: "meter",
          description: "Shows a nullable progress value.",
          props: obj(
            { label: str({ maxLength: 64 }) },
            {
              hint: str({ maxLength: 64 }),
              value: num({ minimum: 0, maximum: 100, nullable: true }),
            },
          ),
          children: "none",
          variants: ["default", "compact"],
          defaultVariant: "default",
          slots: ["root"],
          events: {
            onReset: { carries: "none", description: "Reset meter." },
          },
          styleProps: ["tone"],
          a11y: { role: "progressbar" },
        }),
      ],
    } satisfies Catalog),
  );
  const caps: Capabilities = unwrap(
    validateCapabilities({
      format: "liveframe-capabilities/1",
      sources: {},
      actions: {
        "meter.reset": {
          description: "Reset the meter.",
          args: obj({ reason: str({ maxLength: 32 }) }),
        },
      },
    }),
  );

  // 1. Elements round-trip: strict flat node table validates against strict schema and normalizes to the exact same tree.
  const strictElementsSchema = JSON.parse(generateElementsSchema(nullableCatalog, { strict: true, depth: 2 }));
  const validateStrictElements = new Ajv2020({ strict: true }).compile(strictElementsSchema);

  const strictElementsDoc = {
    nodes: [
      {
        id: "root",
        parent: "",
        kind: "stack",
        variant: "",
        props: [],
        style: [{ key: "gap", value: { $entries: [{ key: "base", value: "space.1" }] } }],
        events: [],
        attrs: [],
      },
      {
        // Nullable optional prop explicitly present as null -> MUST stay null!
        id: "m1",
        parent: "root",
        kind: "meter",
        variant: "compact",
        props: [
          { key: "label", value: "Loading" },
          { key: "value", value: null },
        ],
        style: [],
        events: [
          {
            key: "onReset",
            value: {
              type: "action",
              target: "meter.reset",
              hasValue: false,
              value: null,
              args: [{ key: "reason", value: "manual" }],
            },
          },
        ],
        attrs: [
          { key: "key", value: "present-null" },
          {
            key: "keys",
            value: {
              $entries: [
                {
                  key: "r",
                  value: {
                    $entries: [
                      { key: "event", value: "onReset" },
                      { key: "scope", value: "node" },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
      {
        // Nullable optional prop omitted from props array -> MUST remain omitted!
        id: "m2",
        parent: "root",
        kind: "meter",
        variant: "",
        props: [
          { key: "label", value: "Idle" },
          { key: "hint", value: "Waiting" },
        ],
        style: [{ key: "tone", value: "default" }],
        events: [
          {
            key: "onReset",
            value: {
              type: "setState",
              target: "selected",
              hasValue: true,
              value: null,
              args: [],
            },
          },
        ],
        attrs: [
          { key: "key", value: "absent-prop" },
          { key: "focus", value: false },
        ],
      },
    ],
  };
  expect(validateStrictElements(strictElementsDoc), JSON.stringify(validateStrictElements.errors)).toBe(true);

  const ordinaryElementsDoc = {
    kind: "stack",
    style: { gap: { base: "space.1" } },
    children: [
      {
        kind: "meter",
        key: "present-null",
        variant: "compact",
        props: { label: "Loading", value: null },
        events: { onReset: { type: "action", name: "meter.reset", args: { reason: "manual" } } },
        keys: { r: { event: "onReset", scope: "node" } },
      },
      {
        kind: "meter",
        key: "absent-prop",
        props: { label: "Idle", hint: "Waiting" },
        style: { tone: "default" },
        events: { onReset: { type: "setState", key: "selected", value: null } },
        focus: false,
      },
    ],
  };

  const normalizedElements = normalizeStrictElements(strictElementsDoc, nullableCatalog);
  expect(normalizedElements).toEqual(ordinaryElementsDoc);

  const eManifest = ephemeralManifest({
    catalogId: nullableCatalog.catalogId,
    actions: ["meter.reset"],
    state: { selected: "none" },
  });
  const nullableStateManifest = unwrap(
    validateManifest(
      {
        ...eManifest,
        state: obj({ selected: str({ maxLength: 32, nullable: true }) }),
        initialState: { selected: null },
      },
      { catalog: nullableCatalog, capabilities: caps },
    ),
  );
  const validator = compileValidator({ catalog: nullableCatalog, capabilities: caps, manifest: nullableStateManifest });
  const fromStrict = unwrap(renderElements(normalizedElements, { validator, surfaceId: "s", revision: 1 }));
  const fromOrdinary = unwrap(renderElements(ordinaryElementsDoc, { validator, surfaceId: "s", revision: 1 }));
  expect(fromStrict).toEqual(fromOrdinary);
  expect(fromStrict.root.children?.[0]?.props).toEqual({ label: "Loading", value: null });
  expect("value" in (fromStrict.root.children?.[1]?.props ?? {})).toBe(false);

  // 2. Template round-trip: components (@Row), $use, $op expressions, nullable props, events.
  const strictTemplateSchema = JSON.parse(
    generateTemplateSchema(nullableCatalog, { capabilities: caps, manifest: nullableStateManifest, strict: true }),
  );
  const validateStrictTemplate = new Ajv2020({ strict: true }).compile(strictTemplateSchema);

  const strictTemplateDoc = {
    format: "liveframe-template/1",
    components: [{ name: "Row", params: [{ name: "title", type: "string", required: true }] }],
    nodes: [
      {
        id: "comp-row",
        parent: "@Row",
        kind: "meter",
        variant: "",
        props: [{ key: "label", value: { $op: "$path", args: ["title"] } }],
        style: [],
        events: [],
        directives: [],
      },
      {
        id: "root",
        parent: "",
        kind: "stack",
        variant: "",
        props: [],
        style: [{ key: "gap", value: "space.2" }],
        events: [],
        directives: [],
      },
      {
        id: "u1",
        parent: "root",
        kind: "$use",
        variant: "",
        props: [{ key: "title", value: "Done" }],
        style: [],
        events: [],
        directives: [
          { key: "$use", value: "Row" },
          { key: "key", value: "r1" },
        ],
      },
      {
        id: "m2",
        parent: "root",
        kind: "meter",
        variant: "",
        props: [
          { key: "label", value: "Null value" },
          { key: "value", value: null },
        ],
        style: [],
        events: [
          {
            key: "onReset",
            value: {
              type: "action",
              target: "meter.reset",
              hasValue: false,
              value: null,
              args: [{ key: "reason", value: "click" }],
            },
          },
        ],
        directives: [{ key: "key", value: "m2" }],
      },
    ],
  };
  // Note: $use prop key "title" is not a catalog prop name; test $use with a catalog prop name "label".
  strictTemplateDoc.components[0]!.params[0]!.name = "label";
  (strictTemplateDoc.nodes[0]!.props[0]!.value as { args: string[] }).args[0] = "label";
  strictTemplateDoc.nodes[2]!.props[0]!.key = "label";

  expect(validateStrictTemplate(strictTemplateDoc), JSON.stringify(validateStrictTemplate.errors)).toBe(true);

  const normalizedTemplate = normalizeStrictTemplate(strictTemplateDoc, nullableCatalog);
  const ordinaryTemplate = {
    format: "liveframe-template/1",
    components: {
      Row: {
        params: {
          type: "object",
          properties: { label: { type: "string", maxLength: 1024 } },
          required: ["label"],
          additionalProperties: false,
        },
        root: {
          kind: "meter",
          props: { label: { $path: "label" } },
        },
      },
    },
    root: {
      kind: "stack",
      style: { gap: "space.2" },
      children: [
        { $use: "Row", with: { label: "Done" }, key: "r1" },
        {
          kind: "meter",
          key: "m2",
          props: { label: "Null value", value: null },
          events: { onReset: { type: "action", name: "meter.reset", args: { reason: "click" } } },
        },
      ],
    },
  };
  expect(normalizedTemplate).toEqual(ordinaryTemplate);

  const checkedStrict = unwrap(
    validateTemplate(normalizedTemplate, {
      catalog: nullableCatalog,
      capabilities: caps,
      manifest: nullableStateManifest,
    }),
  );
  const checkedOrdinary = unwrap(
    validateTemplate(ordinaryTemplate, {
      catalog: nullableCatalog,
      capabilities: caps,
      manifest: nullableStateManifest,
    }),
  );
  expect(checkedStrict).toEqual(checkedOrdinary);

  // 3. Bound template round-trip with nested $op expressions ($concat -> $text -> $len -> $path) and $each.
  const strictBoundSchema = JSON.parse(
    generateTemplateSchema(proofCatalog, {
      capabilities: boundCapabilities,
      manifest: boundManifest,
      bound: true,
      strict: true,
      depth: 3,
    }),
  );
  const validateStrictBound = new Ajv2020({ strict: true }).compile(strictBoundSchema);
  const strictBoundDoc = {
    nodes: [
      {
        id: "root",
        parent: "",
        kind: "stack",
        variant: "",
        props: [],
        style: [],
        directives: [],
      },
      {
        id: "summary",
        parent: "root",
        kind: "text",
        variant: "",
        props: [
          {
            key: "text",
            value: {
              $op: "$concat",
              args: ["Rows: ", { $op: "$text", args: [{ $op: "$len", args: [{ $path: "data.rows" }] }] }],
            },
          },
        ],
        style: [],
        directives: [{ key: "key", value: "summary" }],
      },
      {
        id: "row",
        parent: "root",
        kind: "text",
        variant: "",
        props: [{ key: "text", value: { $op: "$path", args: ["r.region"] } }],
        style: [],
        directives: [
          { key: "eachIn", value: { $op: "$path", args: ["data.rows"] } },
          { key: "eachAs", value: "r" },
          { key: "eachKey", value: { $op: "$path", args: ["r.region"] } },
        ],
      },
    ],
  };
  expect(validateStrictBound(strictBoundDoc), JSON.stringify(validateStrictBound.errors)).toBe(true);
  const normBound = normalizeStrictTemplate(strictBoundDoc, proofCatalog, { bound: true });
  const boundValidator = compileValidator({
    catalog: proofCatalog,
    capabilities: boundCapabilities,
    manifest: boundManifest,
  });
  const renderedBound = unwrap(
    renderBound(
      normBound,
      { data: { rows: [{ region: "North", total: 10 }] } },
      { validator: boundValidator, surfaceId: "b", revision: 1 },
    ),
  );
  expect(renderedBound.root.children?.[0]?.props.text).toBe("Rows: 1");
  expect(renderedBound.root.children?.[1]?.props.text).toBe("North");
});

test("strict_valid_but_catalog_invalid_document_is_still_rejected", () => {
  // Law 2: the schema guides generation; renderElements / validateTemplate stay the sole authority.
  const strictSchema = JSON.parse(generateElementsSchema(proofCatalog, { strict: true }));
  const validateStrict = new Ajv2020({ strict: true }).compile(strictSchema);

  const strictValidBadStyle = {
    nodes: [
      {
        id: "root",
        parent: "",
        kind: "text",
        variant: "",
        props: [{ key: "text", value: "ok" }],
        style: [{ key: "tone", value: "not-a-declared-tone" }],
        events: [],
        attrs: [],
      },
    ],
  };
  expect(validateStrict(strictValidBadStyle), JSON.stringify(validateStrict.errors)).toBe(true);
  const normalized = normalizeStrictElements(strictValidBadStyle, proofCatalog);
  const manifest = ephemeralManifest({ catalogId: proofCatalog.catalogId, actions: [] });
  const validator = compileValidator({ catalog: proofCatalog, capabilities: proofCapabilities, manifest });
  const rendered = renderElements(normalized, { validator, surfaceId: "s", revision: 1 });
  expect(rendered.ok).toBe(false);
  if (!rendered.ok) expect(rendered.errors[0]?.kind).toBe("invalid-prop");

  // Prototype-pollution keys inside $entries / props are refused with LiveframeFailure.
  for (const forbidden of ["__proto__", "constructor", "prototype"]) {
    expect(() =>
      normalizeStrictElements(
        {
          nodes: [
            {
              id: "root",
              parent: "",
              kind: "text",
              variant: "",
              props: [{ key: forbidden, value: "x" }],
              style: [],
              events: [],
              attrs: [],
            },
          ],
        },
        proofCatalog,
      ),
    ).toThrow(LiveframeFailure);
  }

  // Malformed node-table graphs (missing root, unknown parent, cycle) are refused with LiveframeFailure.
  expect(() => normalizeStrictElements({ nodes: [] }, proofCatalog)).toThrow(LiveframeFailure);
  expect(() =>
    normalizeStrictElements(
      {
        nodes: [{ id: "a", parent: "missing", kind: "text", variant: "", props: [], style: [], events: [], attrs: [] }],
      },
      proofCatalog,
    ),
  ).toThrow(LiveframeFailure);
  expect(() =>
    normalizeStrictElements(
      {
        nodes: [
          { id: "root", parent: "", kind: "stack", variant: "", props: [], style: [], events: [], attrs: [] },
          { id: "a", parent: "b", kind: "stack", variant: "", props: [], style: [], events: [], attrs: [] },
          { id: "b", parent: "a", kind: "stack", variant: "", props: [], style: [], events: [], attrs: [] },
        ],
      },
      proofCatalog,
    ),
  ).toThrow(LiveframeFailure);
});

test("structured_subset_output_is_unchanged_and_strict_options_and_limits_enforced", () => {
  // Existing structuredSubset without strict is untouched.
  const subset = JSON.parse(
    generateTemplateSchema(proofCatalog, { capabilities: proofCapabilities, structuredSubset: true }),
  );
  expect(subset.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
  expect(subset.$defs.node).toBeDefined();
  expect(subset.properties.nodes).toBeUndefined();

  const expectFailure = (fn: () => unknown, kind: LiveframeError["kind"], pointer: string) => {
    try {
      fn();
      throw new Error("Expected LiveframeFailure");
    } catch (error) {
      if (!(error instanceof LiveframeFailure)) throw error;
      expect(error.errors[0]?.kind).toBe(kind);
      expect(error.errors[0]?.pointer).toBe(pointer);
    }
  };

  expectFailure(() => generateElementsSchema(proofCatalog, { depth: 3 }), "invalid-document", "/depth");
  expectFailure(() => generateElementsSchema(proofCatalog, { strict: true, depth: 0 }), "invalid-document", "/depth");
  expectFailure(() => generateElementsSchema(proofCatalog, { strict: true, depth: 13 }), "invalid-document", "/depth");
  expectFailure(() => generateElementsSchema(proofCatalog, { strict: true, depth: 2.5 }), "invalid-document", "/depth");
  expectFailure(
    () => generateTemplateSchema(proofCatalog, { strict: true, structuredSubset: true }),
    "invalid-document",
    "/structuredSubset",
  );
  expectFailure(() => generateTemplateSchema(proofCatalog, { depth: 2 }), "invalid-document", "/depth");

  // Depth 12 on starter elements exceeds Anthropic Claude's 16-union-property limit -> limit-exceeded at /depth.
  expect(() => generateElementsSchema(starterCatalog, { strict: true, depth: 2 })).not.toThrow();
  expectFailure(() => generateElementsSchema(starterCatalog, { strict: true, depth: 12 }), "limit-exceeded", "/depth");
});

test("strict_cli_and_authoring_match_generators", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-strict-"));
  const out = join(dir, "elements.strict.schema.json");
  const run = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, "--conditions", "liveframe:source", "src/cli/liveframe.ts", ...args], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const timer = setTimeout(() => child.kill(), 15_000);
    try {
      return { code: await child.exited, stderr: await new Response(child.stderr).text() };
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    expect(
      (
        await run(
          "gen",
          "src/__tests__/fixtures/proof/catalog.json",
          "--elements-schema",
          "--strict",
          "--depth",
          "3",
          "--out",
          out,
        )
      ).code,
    ).toBe(0);
    expect(await Bun.file(out).text()).toBe(generateElementsSchema(proofCatalog, { strict: true, depth: 3 }));
    expect(
      (
        await run(
          "gen",
          "src/__tests__/fixtures/proof/catalog.json",
          "--elements-schema",
          "--strict",
          "--depth",
          "3",
          "--out",
          out,
          "--check",
        )
      ).code,
    ).toBe(0);
    expect(
      (
        await run(
          "gen",
          "src/__tests__/fixtures/proof/catalog.json",
          "--template-schema",
          "--strict",
          "--structured-subset",
          "--out",
          out,
        )
      ).code,
    ).toBe(2);
    expect(
      (await run("gen", "src/__tests__/fixtures/proof/catalog.json", "--elements-schema", "--depth", "3", "--out", out))
        .code,
    ).toBe(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  const authoring = createAuthoring({
    catalog: proofCatalog,
    capabilities: proofCapabilities,
    runner: inProcessRunner(),
  });
  try {
    const elStrict = unwrap(await authoring.generatedTypes({ module: "elementsSchema", strict: true, depth: 3 }));
    expect(elStrict.types).toBe(
      generateElementsSchema(proofCatalog, {
        ...(proofCapabilities.navigation ? { navigation: proofCapabilities.navigation } : {}),
        strict: true,
        depth: 3,
      }),
    );
    const tmplStrict = unwrap(await authoring.generatedTypes({ module: "templateSchema", strict: true, depth: 2 }));
    expect(tmplStrict.types).toBe(
      generateTemplateSchema(proofCatalog, { capabilities: proofCapabilities, strict: true, depth: 2 }),
    );
    const badModule = await authoring.generatedTypes({ module: "digest", strict: true });
    expect(badModule).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/strict" }] });
    const badDepth = await authoring.generatedTypes({ module: "elementsSchema", depth: 3 });
    expect(badDepth).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/depth" }] });
  } finally {
    await authoring.close();
  }
});

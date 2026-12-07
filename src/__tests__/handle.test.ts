/** Plan 051 Task 2: the `handle` schema form and declared resources (spec §5, §7.1, §9, §10). */
import { expect, test } from "bun:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { schemaDocument } from "../formats/registry.ts";
import {
  type Capabilities,
  type Catalog,
  capabilitiesFor,
  checkValue,
  classifyCatalogChange,
  compileValidator,
  type Handle,
  handle,
  type Infer,
  isLanguageSchema,
  type Manifest,
  obj,
  str,
  type UiTree,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../index.ts";
import { generate } from "../sdk/gen.ts";
import capabilitiesDoc from "../../conformance/corpus/common/handle-capabilities.json" with { type: "json" };
import catalogDoc from "../../conformance/corpus/common/handle-catalog.json" with { type: "json" };
import manifestDoc from "../../conformance/corpus/common/handle-manifest.json" with { type: "json" };

const capabilities = capabilitiesDoc as unknown as Capabilities;
const catalog = catalogDoc as unknown as Catalog;
const manifest = manifestDoc as unknown as Manifest;
/** A deep copy, typed as the mutable shape a case edits. */
const copy = <T>(value: unknown): T => structuredClone(value) as T;

function treeWith(rows: unknown): UiTree {
  return {
    format: "liveframe/1",
    catalogId: "corpus.ui@1",
    surfaceId: "handles",
    revision: 1,
    root: { id: "root", kind: "pagedRows", props: { label: "Audit", rows } },
  } as UiTree;
}

const validator = () => compileValidator({ catalog, capabilities, manifest });

test("handle_form_schema_and_type_agree", () => {
  const ajv = new Ajv2020({ strict: true, unicodeRegExp: true });
  ajv.addFormat("regex", { type: "string", validate: () => true });
  const validate = ajv.compile(schemaDocument("schema-language"));
  for (const schema of [
    handle({ resource: "collection" }),
    handle({ resource: "file", of: "documents.upload", nullable: true }),
    { type: "handle" },
    { type: "handle", resource: "table" },
    { type: "handle", resource: "collection", of: "Bad Name" },
    { type: "handle", resource: "collection", row: {} },
  ])
    expect(validate(schema)).toBe(isLanguageSchema(schema));
  expect(isLanguageSchema(handle({ resource: "collection" }))).toBe(true);

  const audit = handle({ resource: "collection", of: "audit.rows" });
  const exact: Handle<"collection", "audit.rows"> = { $handle: "t", of: "audit.rows" } satisfies Infer<typeof audit>;
  const generic: Infer<ReturnType<typeof handle<{ resource: "collection" }>>> = exact;
  void generic;
  // @ts-expect-error: a capability form names its resource
  const other: Infer<typeof audit> = { $handle: "t", of: "other.rows" };
  void other;
  const file = {} as Handle<"file", string>;
  // @ts-expect-error: a file handle does not fit a collection
  const wrong: Handle<"collection", string> = file;
  void wrong;

  expect(checkValue(audit, { $handle: "t", of: "audit.rows" }).ok).toBe(true);
  expect(checkValue(audit, { $handle: "t", of: "other.rows" }).ok).toBe(false);
  expect(checkValue(audit, { $handle: "", of: "audit.rows" }).ok).toBe(false);
  expect(checkValue(audit, { $handle: "x".repeat(513), of: "audit.rows" }).ok).toBe(false);
  expect(checkValue(audit, { $handle: "t", of: "audit.rows", extra: 1 }).ok).toBe(false);
  expect(checkValue(audit, "audit.rows").ok).toBe(false);
});

test("handle_of_undeclared_resource_is_unknown_name", () => {
  expect(validateCapabilities(capabilities).ok).toBe(true);
  const missing = copy<{ actions: { "documents.attach": { args: { properties: { file: { of?: string } } } } } }>(
    capabilities,
  );
  delete missing.actions["documents.attach"].args.properties.file.of;
  const cases: [unknown, string][] = [
    [missing, "/actions/documents.attach/args/properties/file/of"],
    [
      {
        ...capabilities,
        sources: {
          "audit.query": {
            ...capabilities.sources["audit.query"],
            result: obj({ rows: handle({ resource: "collection", of: "nowhere.rows" }) }),
          },
        },
      },
      "/sources/audit.query/result/properties/rows/of",
    ],
    [
      {
        ...capabilities,
        sources: {
          "audit.query": {
            ...capabilities.sources["audit.query"],
            result: obj({ rows: handle({ resource: "collection", of: "documents.upload" }) }),
          },
        },
      },
      "/sources/audit.query/result/properties/rows/of",
    ],
  ];
  for (const [doc, pointer] of cases) {
    const result = validateCapabilities(doc);
    expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
      ["unknown-name", pointer],
    ]);
  }
});

test("handle_form_rejected_in_a_row_a_source_params_and_an_action_result", () => {
  const file = handle({ resource: "file", of: "documents.upload" });
  const cases: [Capabilities, string][] = [
    [
      {
        ...capabilities,
        resources: {
          ...capabilities.resources,
          "nested.rows": { resource: "collection", row: obj({ inner: file }), maxPage: 10 },
        },
      },
      "/resources/nested.rows/row/properties/inner",
    ],
    [
      {
        ...capabilities,
        actions: { "documents.attach": { description: "Attach.", args: obj({ file }), result: file } },
      },
      "/actions/documents.attach/result",
    ],
    [
      { ...capabilities, sources: { "audit.query": { description: "Rows.", params: obj({ file }), result: obj({}) } } },
      "/sources/audit.query/params/properties/file",
    ],
  ];
  for (const [doc, pointer] of cases) {
    const result = validateCapabilities(doc);
    expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
      ["invalid-document", pointer],
    ]);
  }
});

test("capabilities_for_keeps_the_resources_a_manifest_reaches", () => {
  const kept = capabilitiesFor(capabilities, manifest);
  if (!kept.ok) throw new Error(JSON.stringify(kept.errors));
  expect(Object.keys(kept.value.resources ?? {})).toEqual(["audit.rows", "documents.upload"]);
  expect(validateCapabilities(kept.value).ok).toBe(true);
  const none = capabilitiesFor(capabilities, { ...manifest, sources: {}, actions: [] });
  expect(none.ok && none.value.resources).toBeUndefined();
});

test("definition_handle_with_of_is_invalid_document", () => {
  expect(validateCatalog(catalog).ok).toBe(true);
  const named = copy<{ definitions: { props: { properties: Record<string, object> } }[] }>(catalog);
  Object.assign(named.definitions[1]?.props.properties.rows ?? {}, { of: "audit.rows" });
  const result = validateCatalog(named);
  expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
    ["invalid-document", "/definitions/1/props/properties/rows/of"],
  ]);
  // An event's carries take only their own scalar and object forms (spec §5), so no handle passes them.
  const carried = copy<{ definitions: { events: Record<string, object> }[] }>(catalog);
  if (carried.definitions[1])
    carried.definitions[1].events = {
      onPick: { description: "Picked.", carries: { object: obj({ rows: handle({ resource: "collection" }) }) } },
    };
  expect(validateCatalog(carried).ok).toBe(false);
});

test("handle_form_rejected_in_params_state_context_and_local", () => {
  const form = handle({ resource: "collection", of: "audit.rows" });
  for (const key of ["params", "state", "context", "local"] as const) {
    const doc = { ...manifest, [key]: obj({}, { rows: form }) };
    const result = validateManifest(doc, { catalog, capabilities });
    expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
      ["invalid-document", `/${key}/properties/rows`],
    ]);
  }
});

test("handle_of_wrong_kind_is_invalid_prop", () => {
  const result = validator().validateTree(treeWith({ $handle: "t", of: "documents.upload" }));
  expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer, error.expected])).toEqual([
    [
      "invalid-prop",
      "/root/props/rows",
      "a handle whose of names a declared collection resource; documents.upload is a file resource",
    ],
  ]);
});

test("handle_of_undeclared_resource_is_invalid_prop", () => {
  const check = validator();
  expect(check.validateTree(treeWith({ $handle: "t", of: "audit.rows" })).ok).toBe(true);
  expect(check.validateTree(treeWith(null)).ok).toBe(true);
  // `other.rows` is declared, but no source or action of this manifest names it.
  for (const of of ["other.rows", "missing.rows"]) {
    const result = check.validateTree(treeWith({ $handle: "t", of }));
    expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
      ["invalid-prop", "/root/props/rows"],
    ]);
  }
});

test("malformed_handle_value_is_invalid_prop", () => {
  const check = validator();
  for (const rows of [
    "audit.rows",
    { $handle: "", of: "audit.rows" },
    { $handle: "x".repeat(513), of: "audit.rows" },
    { $handle: "t" },
    { $handle: 1, of: "audit.rows" },
    { $handle: "t", of: "audit.rows", extra: true },
    ["t"],
  ]) {
    const result = check.validateTree(treeWith(rows));
    expect(result.ok ? [] : result.errors.map((error) => [error.kind, error.pointer])).toEqual([
      ["invalid-prop", "/root/props/rows"],
    ]);
  }
});

test("handle_prop_change_is_major", () => {
  const withProp = (rows: object): Catalog => {
    const next = copy<{ definitions: { props: { properties: Record<string, object> } }[] }>(catalog);
    if (next.definitions[1]) next.definitions[1].props.properties.rows = rows;
    return next as unknown as Catalog;
  };
  const collection = withProp(handle({ resource: "collection", nullable: true }));
  for (const after of [
    withProp(handle({ resource: "file", nullable: true })),
    withProp({ ...str({ maxLength: 512 }), nullable: true }),
  ]) {
    expect(classifyCatalogChange(collection, after).level).toBe("major");
    expect(classifyCatalogChange(after, collection).level).toBe("major");
  }
  expect(classifyCatalogChange(collection, withProp(handle({ resource: "collection", nullable: true }))).level).toBe(
    "none",
  );
});

test("generated_types_name_the_handle", () => {
  const source = generate(catalog);
  expect(source).toContain('import type { Handle as _Handle } from "@arnilo/liveframe";');
  expect(source).toContain('readonly rows?: _Handle<"collection"> | null;');
});

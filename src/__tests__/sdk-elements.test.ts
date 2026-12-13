import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Elements, ephemeralManifest, renderBound, renderElements } from "@arnilo/liveframe/sdk";
import { Ajv2020 } from "ajv/dist/2020.js";
import { toElements } from "../../scripts/fixtures/elements.ts";
import type { Capabilities } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import { defineComponent, validateCatalog } from "../formats/catalog.ts";
import { bindSources, validateManifest } from "../formats/manifest.ts";
import { compileValidator, LiveframeFailure } from "../index.ts";
import { arr, num, obj, sourceOutcome, str } from "../schema.ts";
import { mergeSections, Reject } from "../sdk/element-node.ts";
import { generateElementsSchema } from "../sdk/gen.ts";
import { renderTemplate } from "../template/render.ts";
import cases from "./fixtures/elements.json" with { type: "json" };
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import { renderWorkloads } from "./fixtures/render-workloads.ts";

const installed = validateCatalog(catalogJson);
if (!installed.ok) throw new Error(JSON.stringify(installed.errors));
const validator = compileValidator({ catalog: installed.value, capabilities, manifest });
const workloads = renderWorkloads();

test("render_elements_matches_render_for_fixtures", () => {
  expect(cases.map((entry) => entry.name)).toEqual(workloads.map((entry) => entry.name));
  for (const [index, entry] of cases.entries()) {
    const workload = workloads[index];
    if (!workload) throw new Error("Missing workload");
    expect(entry.elements as unknown).toEqual(toElements(workload.run(0).root));
    const result = renderElements(entry.elements, {
      validator: workload.validator,
      surfaceId: "proof",
      revision: 0,
    });
    if (!result.ok) throw new Error(`${entry.name}: ${JSON.stringify(result.errors)}`);
    expect(result.value).toEqual(workload.run(0));
  }
});

test("render_elements_error_pointers_into_json", () => {
  const cases: readonly [unknown, string, string, number?][] = [
    [{ kind: "nope", props: {} }, "unknown-component", ""],
    [{ kind: "text", props: { text: "x" }, bogus: 1 }, "invalid-prop", "/bogus"],
    [{ kind: "text", props: { text: 1 } }, "invalid-prop", "/props/text"],
    [
      { kind: "text", props: { text: "x" }, children: [{ kind: "text", props: { text: "y" } }] },
      "invalid-children",
      "/children",
    ],
    [
      {
        kind: "stack",
        props: {},
        children: [
          { kind: "text", key: "a", props: { text: "x" } },
          { kind: "text", key: "a", props: { text: "y" } },
        ],
      },
      "duplicate-key",
      "/children/1",
    ],
    [
      {
        kind: "stack",
        props: {},
        children: [
          { kind: "text", props: { text: "x" } },
          { kind: "text", props: { text: "y" } },
        ],
      },
      "missing-key",
      "/children/1",
    ],
    [
      { kind: "stack", props: {}, children: [{ kind: "text", props: { text: "x" } }] },
      "limit-exceeded",
      "/children/0",
      1,
    ],
    [{ props: { text: "x" } }, "unknown-component", ""],
    [{ kind: "", props: { text: "x" } }, "unknown-component", ""],
    [{ kind: "text", props: { text: "x" }, children: {} }, "invalid-children", "/children"],
  ];
  for (const [input, kind, pointer, nodes] of cases) {
    const result = renderElements(input, {
      validator,
      surfaceId: "proof",
      revision: 0,
      ...(nodes === undefined ? {} : { limits: { nodes } }),
    });
    if (result.ok) throw new Error(`Expected ${kind} at ${pointer}`);
    expect(result.errors).toContainEqual(expect.objectContaining({ kind, pointer }));
  }
});

test("proto_section_names_are_refused", () => {
  const options = { validator, surfaceId: "proof", revision: 0 };
  const inputs = { params: {}, state: {}, context: {}, data: {} };
  for (const section of ["props", "style", "events"]) {
    for (const name of ["__proto__", "constructor", "prototype"]) {
      const member = section === "events" ? { type: "setState", key: "selected", value: "task:0" } : "reserved";
      const root = {
        kind: "text",
        props: { text: "x" },
        [section]: { ...(section === "props" ? { text: "x" } : {}), [name]: member },
      };
      const pointer = `/${section}/${name}`;
      const reject = new Reject(20);
      const merged = mergeSections(root, "", reject);
      expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
      expect(Object.hasOwn(merged ?? {}, name)).toBe(false);
      expect(reject.errors).toMatchObject([{ pointer }]);

      const element = renderElements(root, options);
      if (element.ok) throw new Error("Expected element rejection");
      expect(element.errors).toMatchObject([{ pointer }]);

      const template = renderTemplate({ format: "liveframe-template/1", root }, inputs, options);
      if (template.ok) throw new Error("Expected template rejection");
      expect(template.errors).toMatchObject([{ pointer: `/root${pointer}` }]);
    }
  }
});

test("ephemeral_manifest_validates", () => {
  const ephemeral = ephemeralManifest({
    catalogId: catalogJson.catalogId,
    actions: ["tasks.claim"],
    state: { selected: "task:0", open: true, count: 1 },
  });
  const checked = validateManifest(ephemeral, {
    catalog: catalogJson as Catalog,
    capabilities: capabilities as Capabilities,
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
  const compiled = compileValidator({ catalog: catalogJson, capabilities, manifest: checked.value });
  const result = renderElements(
    {
      kind: "button",
      props: { label: "Claim" },
      events: { onPress: { type: "action", name: "tasks.claim", args: { id: "task:0" } } },
    },
    { validator: compiled, surfaceId: "ephemeral", revision: 0 },
  );
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  expect(ephemeral.state.required).toEqual(["selected", "open", "count"]);
  expect(() => ephemeralManifest({ catalogId: catalogJson.catalogId, actions: [], state: null as never })).toThrow(
    "state object",
  );
  expect(() =>
    ephemeralManifest({ catalogId: catalogJson.catalogId, actions: [], state: { nested: { bad: null } } as never }),
  ).toThrow("not null");
});

test("elements_schema_deterministic_and_drift_checked", async () => {
  const schema = generateElementsSchema(installed.value);
  expect(generateElementsSchema(installed.value)).toBe(schema);
  expect(schema).toBe(await Bun.file("src/__tests__/fixtures/widgets/elements.schema.json").text());
  const ajv = new Ajv2020({ strict: true });
  const validate = ajv.compile(JSON.parse(schema));
  for (const entry of cases) {
    if (!validate(entry.elements)) throw new Error(`${entry.name}: ${JSON.stringify(validate.errors?.slice(0, 3))}`);
  }
});

const small = {
  format: "liveframe-catalog/1",
  catalogId: "test.elements@1",
  description: "Element type fixture.",
  vocabulary: {
    colourRoles: ["text.primary", "surface.base"],
    surfaceRoles: ["surface.base"],
    fillableRoles: [],
    typographyRoles: ["body"],
    space: ["space.1"],
    radius: ["radius.control"],
    size: ["size.glyph"],
    breakpoints: ["bp.sm"],
    tones: { default: "text.primary" },
    surfaceTypography: "body",
  },
  definitions: [
    defineComponent({
      kind: "label",
      description: "One label.",
      props: obj({ text: str({ maxLength: 80 }) }),
      children: "none",
      variants: ["default", "muted"],
      defaultVariant: "default",
      slots: ["root"],
      events: {},
      styleProps: ["tone"],
      a11y: { role: "paragraph" },
    }),
  ],
} as const satisfies Catalog;

test("cli_writes_and_checks_elements_schema", async () => {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-elements-"));
  const out = join(dir, "elements.schema.json");
  const run = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, "--conditions", "liveframe:source", "src/cli/liveframe.ts", ...args], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const timer = setTimeout(() => child.kill(), 10_000);
    try {
      return { code: await child.exited, stderr: await new Response(child.stderr).text() };
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    expect(
      (await run("gen", "src/__tests__/fixtures/proof/catalog.json", "--elements-schema", "--out", out)).code,
    ).toBe(0);
    expect(await Bun.file(out).text()).toBe(generateElementsSchema(installed.value));
    expect(
      (await run("gen", "src/__tests__/fixtures/proof/catalog.json", "--elements-schema", "--out", out, "--check"))
        .code,
    ).toBe(0);
    await Bun.write(out, "drift");
    const drift = await run(
      "gen",
      "src/__tests__/fixtures/proof/catalog.json",
      "--elements-schema",
      "--out",
      out,
      "--check",
    );
    expect(drift.code).toBe(1);
    expect(drift.stderr).toContain("drift");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("elements_type_and_schema_agree", () => {
  const installed = validateCatalog(small);
  if (!installed.ok) throw new Error(JSON.stringify(installed.errors));
  const doc = { kind: "label", variant: "muted", props: { text: "Hi" } } satisfies Elements<typeof small>;
  const validate = new Ajv2020({ strict: true }).compile(JSON.parse(generateElementsSchema(installed.value)));
  expect(validate(doc)).toBe(true);
  // @ts-expect-error only declared kinds
  const wrongKind = { kind: "missing" } satisfies Elements<typeof small>;
  expect(validate(wrongKind)).toBe(false);
  // @ts-expect-error a schema-declared prop is required in the type
  const wrongProps = { kind: "label", props: { text: 1 } } satisfies Elements<typeof small>;
  expect(validate(wrongProps)).toBe(false);
});

// Data-bound ephemeral surfaces (spec §7.2; plan 054 Task 6).
const sales = arr(obj({ region: str({ maxLength: 32 }), total: num() }), { maxItems: 100 });
const boundCapabilities: Capabilities = {
  format: "liveframe-capabilities/1",
  sources: {
    "sales.byRegion": { description: "Sales by region.", params: obj({}), result: sales },
    "sales.latest": { description: "Latest sales, or why not.", params: obj({}), result: sourceOutcome(sales) },
  },
  actions: {},
};
const boundManifest = ephemeralManifest({
  catalogId: installed.value.catalogId,
  actions: [],
  sources: { rows: { source: "sales.byRegion", params: {} } },
});
const boundOptions = {
  validator: compileValidator({ catalog: installed.value, capabilities: boundCapabilities, manifest: boundManifest }),
  surfaceId: "agent",
  revision: 0,
};
const salesTable = {
  kind: "stack",
  children: [
    { kind: "heading", key: "title", props: { text: "Sales", level: 2 } },
    {
      kind: "text",
      $each: { in: { $path: "data.rows" }, as: "row", key: { $path: "row.region" } },
      props: { text: { $path: "row.region" } },
    },
  ],
};

function boundErrors(result: ReturnType<typeof renderBound>) {
  if (result.ok) throw new Error("Expected errors");
  return result.errors.map(({ kind, pointer }) => ({ kind, pointer }));
}

test("bound_surface_draws_rows_the_document_never_held", () => {
  // The host's resolver answers as the viewer; the library resolves nothing.
  const store: Record<string, (viewer: string) => unknown> = {
    "sales.byRegion": (viewer) => [
      { region: `North for ${viewer}`, total: 3 },
      { region: `South for ${viewer}`, total: 4 },
    ],
  };
  const calls = bindSources(boundManifest, boundCapabilities, { state: {} });
  if (!calls.ok) throw new Error(JSON.stringify(calls.errors));
  const data = Object.fromEntries(
    Object.entries(calls.value).map(([alias, call]) => [alias, store[call.source]?.("ada")]),
  );
  const tree = renderBound(salesTable, { data }, boundOptions);
  if (!tree.ok) throw new Error(JSON.stringify(tree.errors));
  const texts = tree.value.root.children?.map((node) => node.props.text);
  expect(texts).toEqual(["Sales", "North for ada", "South for ada"]);
  expect(JSON.stringify(salesTable)).not.toContain("North");
});

test("document_reading_an_undeclared_source_is_refused", () => {
  const read = { kind: "text", props: { text: { $path: "data.orders" } } };
  const result = renderBound(read, { data: { rows: [] } }, boundOptions);
  expect(boundErrors(result)).toEqual([{ kind: "unknown-name", pointer: "/props/text/$path" }]);
  if (result.ok) throw new Error("Expected errors");
  expect(result.errors[0]?.message).toBe('No property "orders" on "data"');
});

test("document_cannot_declare_or_widen_sources", () => {
  const orders = { orders: { source: "orders.list", params: {} } };
  const data = { rows: [] };
  expect(boundErrors(renderBound({ ...salesTable, sources: orders }, { data }, boundOptions))).toEqual([
    { kind: "invalid-document", pointer: "/sources" },
  ]);
  const nested = { kind: "stack", children: [{ kind: "text", props: { text: "x" }, sources: orders }] };
  expect(boundErrors(renderBound(nested, { data }, boundOptions))).toEqual([
    { kind: "invalid-document", pointer: "/children/0/sources" },
  ]);
  // No components either: a bound document is one node, and a `$use` names nothing.
  const used = { kind: "stack", children: [{ $use: "Row" }] };
  expect(boundErrors(renderBound(used, { data }, boundOptions))).toEqual([
    { kind: "invalid-document", pointer: "/children/0/$use" },
  ]);
});

test("ephemeral_manifest_with_an_unknown_capability_source_is_refused", () => {
  const manifest = ephemeralManifest({
    catalogId: installed.value.catalogId,
    actions: [],
    sources: { rows: { source: "sales.missing", params: {} } },
  });
  expect(manifest.sources).toEqual({ rows: { source: "sales.missing", params: {} } });
  let thrown: unknown;
  try {
    compileValidator({ catalog: installed.value, capabilities: boundCapabilities, manifest });
  } catch (error) {
    thrown = error;
  }
  if (!(thrown instanceof LiveframeFailure)) throw new Error("Expected a LiveframeFailure");
  expect(thrown.errors.map(({ kind, pointer }) => ({ kind, pointer }))).toEqual([
    { kind: "unknown-name", pointer: "/sources/rows/source" },
  ]);
});

test("bound_data_is_checked_against_the_source_schema_before_expansion", () => {
  const malformed = { rows: [{ region: "<b>North</b>".repeat(10), total: 3 }, { region: "South" }] };
  expect(boundErrors(renderBound(salesTable, { data: malformed }, boundOptions))).toEqual([
    { kind: "invalid-prop", pointer: "/data/rows/0/region" },
    { kind: "invalid-prop", pointer: "/data/rows/1/total" },
  ]);
  // A source that declares the outcome envelope shows its status, and a failed answer draws no rows.
  const manifest = ephemeralManifest({
    catalogId: installed.value.catalogId,
    actions: [],
    sources: { latest: { source: "sales.latest", params: {} } },
  });
  const options = {
    ...boundOptions,
    validator: compileValidator({ catalog: installed.value, capabilities: boundCapabilities, manifest }),
  };
  const status = { kind: "text", props: { text: { $path: "data.latest.status" } } };
  const failed = renderBound(status, { data: { latest: { status: "failed" } } }, options);
  if (!failed.ok) throw new Error(JSON.stringify(failed.errors));
  expect(failed.value.root.props.text).toBe("failed");
});

test("plain_element_json_renders_byte_identically", () => {
  // Declared sources change nothing for element JSON: an object prop with a `$`-key is never evaluated there.
  for (const entry of cases) {
    const workload = workloads.find((candidate) => candidate.name === entry.name);
    if (!workload) throw new Error("Missing workload");
    const rendered = renderElements(entry.elements, { validator: workload.validator, surfaceId: "proof", revision: 0 });
    expect(JSON.stringify(rendered.ok && rendered.value)).toBe(JSON.stringify(workload.run(0)));
  }
  const literal = { kind: "text", props: { text: { $path: "data.rows" } } };
  expect(renderElements(literal, boundOptions).ok).toBe(false);
});

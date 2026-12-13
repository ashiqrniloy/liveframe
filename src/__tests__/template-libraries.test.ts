// Plan 054 Task 5: a template package depends on template libraries (LF-53, design rules T.1–T.6).
import { expect, test } from "bun:test";
import { type Result, validateCapabilities, validateCatalog, validateManifest } from "@arnilo/liveframe";
import { checkPackages, pack, packageHash, verifyPackage, type WidgetPackage } from "@arnilo/liveframe/pack";
import { createAuthoring } from "@arnilo/liveframe/authoring";
import { inProcessRunner, type RunnerOptions, templateRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { renderTemplate, type Template, validateTemplate } from "@arnilo/liveframe/template";
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";
import { checkFormat } from "../formats/check.ts";
import { canonicalJson } from "../pack/hash.ts";
import { renderTemplatePackage } from "../runner-kit/index.ts";
import { generateTemplateSchema } from "../sdk/gen.ts";
import { templateSchema } from "../template/schema.ts";
import { compileValidator } from "../validate/compile.ts";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilitiesDoc from "./fixtures/widgets/capabilities.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
function rejects(result: Result<unknown>, kind: string, pointer?: string | RegExp) {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.errors).toContainEqual(
    expect.objectContaining({
      kind,
      ...(typeof pointer === "string" ? { pointer } : pointer ? { pointer: expect.stringMatching(pointer) } : {}),
    }),
  );
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(validateCapabilities(capabilitiesDoc));
const install = { catalog, capabilities };
const str = { type: "string", maxLength: 200 } as const;
const params = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const empty = params({});

function manifest(id: string, extra: Record<string, unknown> = {}) {
  return {
    format: "liveframe-manifest/1",
    id,
    version: "1.0.0",
    catalogId: "proof.ui@1",
    params: empty,
    state: empty,
    context: empty,
    initialState: {},
    sources: {},
    actions: [],
    ...extra,
  };
}
const scenarios = [{ name: "ready", params: {}, context: {}, data: {} }];
const text = (value: unknown) => ({ kind: "text", props: { text: value } });

/** `acme.rows`: `TaskRow` (exported) draws its title through the internal `Label`. */
const rowsTemplate = (label: unknown = { $path: "text" }): Template =>
  ({
    format: "liveframe-template/1",
    components: {
      Label: { params: params({ text: str }), root: text(label) },
      TaskRow: {
        params: params({ title: str }),
        root: { kind: "stack", children: [{ $use: "Label", with: { text: { $path: "title" } } }] },
      },
    },
    root: { kind: "stack", children: [{ $use: "TaskRow", with: { title: "preview" } }] },
  }) as Template;

function library(template: Template = rowsTemplate(), id = "acme.rows", exports = ["TaskRow"]) {
  return value(pack({ template, manifest: manifest(id, { exports }), scenarios }, install));
}

const homeManifest = manifest("acme.home", { params: params({ title: str }) });
const homeScenarios = [{ name: "ready", params: { title: "Ship the importer" }, context: {}, data: {} }];
const homeTemplate = (use = "acme.rows/TaskRow"): Template =>
  ({
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: [{ $use: use, with: { title: { $path: "params.title" } } }, text("own")],
    },
  }) as Template;

function dependent(libraries: readonly WidgetPackage[], template = homeTemplate(), extra = {}) {
  return pack(
    { template, manifest: { ...homeManifest, ...extra }, scenarios: homeScenarios },
    { ...install, libraries },
  );
}

/** A package whose content was changed and re-hashed: it verifies on its own, but no pin made for the original names it. */
function forged(pkg: WidgetPackage, change: Partial<WidgetPackage>): WidgetPackage {
  const { hash: _, ...body } = { ...pkg, ...change };
  return { ...body, hash: packageHash(body) } as WidgetPackage;
}

const options: RunnerOptions = { ...install, surfaceId: "s", revision: 1 };
const inputs = { params: { title: "Ship the importer" }, state: {}, context: {}, data: {}, actions: {} };
const texts = (tree: unknown): string[] =>
  [...JSON.stringify(tree).matchAll(/"text":"([^"]*)"/g)].map((m) => m[1] as string);

test("template_package_uses_a_template_library_component", async () => {
  const lib = library();
  const pkg = value(dependent([lib]));
  expect(pkg.manifest.dependencies).toEqual([{ id: "acme.rows", version: "1.0.0", hash: lib.hash }]);
  value(verifyPackage(pkg, { ...install, libraries: [lib] }));
  // Without libraries only the pins are checked, as for code; loadPlacement verifies the package before its libraries.
  value(verifyPackage(pkg, install));
  const tree = value(await templateRunner().render(pkg, inputs, { ...options, libraries: [lib] }));
  expect(texts(tree)).toEqual(["Ship the importer", "own"]);
  // The pin is recorded from the template: a declared pin must equal it, and a missing library is not found.
  value(dependent([lib], homeTemplate(), { dependencies: pkg.manifest.dependencies }));
  rejects(dependent([]), "not-found", "/template/root/children/0/$use");
  rejects(await templateRunner().render(pkg, inputs, options), "not-found", "/manifest/dependencies/0");
  // Only exported names can be used; an internal component is not one.
  rejects(dependent([lib], homeTemplate("acme.rows/Label")), "unknown-name", "/template/root/children/0/$use");
  // Exports name components of the library's own template.
  rejects(
    pack({ template: rowsTemplate(), manifest: manifest("acme.rows", { exports: ["Nope"] }), scenarios }, install),
    "unknown-name",
    "/manifest/exports/0",
  );
  // Two versions of one library cannot both be pinned.
  const next = value(
    pack(
      {
        template: rowsTemplate(),
        manifest: { ...manifest("acme.rows", { exports: ["TaskRow"] }), version: "1.1.0" },
        scenarios,
      },
      install,
    ),
  );
  rejects(dependent([lib, next]), "invalid-document", "/manifest/dependencies");
  // checkPackages verifies and renders against the libraries it is given.
  const [report] = await checkPackages([pkg], { ...install, libraries: [lib], runner: templateRunner() });
  expect(report).toMatchObject({ ok: true, errors: [] });
  // The schema generator lists the library's exported names.
  const schema = generateTemplateSchema(catalog, { libraries: [lib] });
  expect(schema).toContain('"acme.rows/TaskRow"');
  expect(schema).not.toContain('"acme.rows/Label"');
});

test("swapped_template_library_is_hash_mismatch_before_expansion", async () => {
  const lib = library();
  const pkg = value(dependent([lib]));
  // The swap would fail if it were ever expanded: `nope` is not a catalog kind.
  const swapped = forged(lib, {
    template: {
      ...rowsTemplate(),
      components: { ...rowsTemplate().components, Label: { params: params({ text: str }), root: { kind: "nope" } } },
    } as Template,
  });
  rejects(verifyPackage(pkg, { ...install, libraries: [swapped] }), "hash-mismatch", "/manifest/dependencies/0/hash");
  for (const runner of [templateRunner(), inProcessRunner()])
    rejects(await runner.render(pkg, inputs, { ...options, libraries: [swapped] }), "hash-mismatch");
  const validator = compileValidator({ ...install, manifest: pkg.manifest });
  rejects(
    renderTemplate(pkg.template as Template, inputs, { validator, surfaceId: "s", revision: 1, libraries: [swapped] }),
    "hash-mismatch",
    "/root/children/0/$use",
  );
  const checked = value(validateManifest(pkg.manifest, install));
  const index = new Map([["acme.rows@1.0.0", swapped]]);
  rejects(
    validateTemplate(pkg.template, { ...install, manifest: checked, libraries: index }),
    "hash-mismatch",
    "/root/children/0/$use",
  );
});

test("template_library_graph_limits_are_enforced", () => {
  // A cycle: a library that pins itself. Content addressing makes a real cycle unbuildable; the key trail still catches one.
  const loopBody = forged(library(), {});
  const loop = forged(loopBody, {
    manifest: { ...loopBody.manifest, dependencies: [{ id: "acme.rows", version: "1.0.0", hash: loopBody.hash }] },
    template: { ...rowsTemplate(), root: { $use: "acme.rows/TaskRow", with: { title: "x" } } } as Template,
  });
  rejects(verifyPackage(loop, { ...install, libraries: [loop] }), "invalid-document", "/manifest/dependencies/0");

  // A `$use` chain over 16 hops across packages: 9 in the library, 8 in the dependent and the hop between.
  const chain = (prefix: string, length: number, last: Record<string, unknown>) =>
    Object.fromEntries(
      Array.from({ length }, (_, i) => [
        `${prefix}${i}`,
        { params: empty, root: i === length - 1 ? last : { kind: "stack", children: [{ $use: `${prefix}${i + 1}` }] } },
      ]),
    );
  const deep = library(
    {
      format: "liveframe-template/1",
      components: chain("C", 10, text("end")),
      root: { kind: "stack", children: [{ $use: "C0" }] },
    } as Template,
    "acme.deep",
    ["C0"],
  );
  const tall = {
    format: "liveframe-template/1",
    components: chain("D", 8, { kind: "stack", children: [{ $use: "acme.deep/C0" }] }),
    root: { kind: "stack", children: [{ $use: "D0" }] },
  } as Template;
  rejects(dependent([deep], tall), "limit-exceeded", /^\/template\//);
  // The same chain one package shorter fits.
  const shorter = {
    ...tall,
    components: chain("D", 4, { kind: "stack", children: [{ $use: "acme.deep/C0" }] }),
  } as Template;
  value(dependent([deep], shorter));

  // More than 64 components, own and imported together, though each package alone is within 64.
  const many = (prefix: string, n: number) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`${prefix}${i}`, { params: empty, root: text(`${prefix}${i}`) }]),
    );
  const names = Array.from({ length: 40 }, (_, i) => `B${i}`);
  const big = library(
    {
      format: "liveframe-template/1",
      components: many("B", 40),
      root: { kind: "stack", children: [{ $use: "B0" }] },
    } as Template,
    "acme.big",
    names,
  );
  const crowded = (own: number) =>
    ({
      format: "liveframe-template/1",
      components: many("O", own),
      root: { kind: "stack", children: names.map((name) => ({ $use: `acme.big/${name}` })) },
    }) as Template;
  rejects(dependent([big], crowded(30)), "limit-exceeded", /^\/template\/root\/children\/\d+\/\$use$/);
  value(dependent([big], crowded(24)));
});

test("imported_component_sees_only_its_params_and_errors_point_at_the_use", () => {
  const lib = library();
  const pkg = value(dependent([lib]));
  const checked = value(validateManifest(pkg.manifest, install));
  // A library component that reads widget scope: it fails its own install, so it is forged here.
  const leaky = forged(lib, { template: rowsTemplate({ $path: "params.title" }) });
  const pinned = { ...checked, dependencies: [{ id: "acme.rows", version: "1.0.0", hash: leaky.hash }] };
  const result = validateTemplate(pkg.template, {
    ...install,
    manifest: pinned,
    libraries: new Map([["acme.rows@1.0.0", leaky]]),
  });
  rejects(result, "unknown-name", "/root/children/0/$use");
  if (!result.ok)
    expect(result.errors[0]?.message).toContain("library acme.rows@1.0.0 at /components/Label/root/props/text");
});

test("mixed_code_and_template_dependency_is_refused", async () => {
  const ui = await Bun.file(new URL("./fixtures/widgets/ui.gen.ts", import.meta.url)).text();
  const header = '/** @jsxImportSource @arnilo/liveframe/sdk */\nimport { Text } from "./ui.gen.ts";\n';
  const codeLib = value(
    pack(
      {
        files: {
          "ui.gen.ts": ui,
          "lib.tsx": `${header}export function TaskRow() { return <Text text="code" />; }\nexport default () => <TaskRow />;`,
        },
        entry: "lib.tsx",
        manifest: manifest("acme.cards", { exports: ["TaskRow"] }),
        scenarios,
      },
      install,
    ),
  );
  // A template that pins a code library.
  rejects(dependent([codeLib], homeTemplate("acme.cards/TaskRow")), "invalid-document", "/manifest/dependencies/0");
  // A code package that pins a template library.
  const lib = library();
  const code = pack(
    {
      files: {
        "ui.gen.ts": ui,
        "entry.tsx": `${header}import { TaskRow } from "liveframe:lib/acme.rows@1.0.0";\nexport default () => <TaskRow />;`,
      },
      entry: "entry.tsx",
      manifest: manifest("acme.page"),
      scenarios,
    },
    { ...install, libraries: [lib] },
  );
  rejects(code, "invalid-document", "/manifest/dependencies/0");
  // A library made for another catalog.
  const pkg = value(dependent([lib]));
  const elsewhere = forged(lib, { manifest: { ...lib.manifest, catalogId: "other.ui@1" } });
  const repinned = forged(pkg, {
    manifest: { ...pkg.manifest, dependencies: [{ id: "acme.rows", version: "1.0.0", hash: elsewhere.hash }] },
  });
  rejects(
    verifyPackage(repinned, { ...install, libraries: [elsewhere] }),
    "catalog-mismatch",
    "/manifest/dependencies/0",
  );
});

test("old_validator_shape_refuses_a_dependent_template", () => {
  // The 0.4.x `$use` form (`schemas/template.json` at v0.4.1): a bare component name of at most 64 characters.
  const old = structuredClone(templateSchema) as { $defs: { node: { properties: Record<string, unknown> } } };
  old.$defs.node.properties.$use = { type: "string", maxLength: 64, pattern: "^[A-Z][A-Za-z0-9]{0,63}$" };
  expect(checkFormat(old as never, homeTemplate()).ok).toBe(false);
  expect(checkFormat(templateSchema, homeTemplate()).ok).toBe(true);
  // A linked name (`<id>@<version>/<Component>`) is never authorable, so a template cannot name a library's internals.
  expect(checkFormat(templateSchema, homeTemplate("acme.rows@1.0.0/Label")).ok).toBe(false);
  expect(checkFormat(templateSchema, homeTemplate("acme.rows/Label/X")).ok).toBe(false);
});

test("dependent_template_renders_identically_in_every_runner", async () => {
  const lib = library();
  const pkg = value(dependent([lib]));
  const withLibraries = { ...options, libraries: [lib] };
  const expected = canonicalJson(value(await templateRunner().render(pkg, inputs, withLibraries)) as never);
  const worker = workerRunner({ timeoutMs: 5000 });
  const quickjs = await quickjsRunner();
  try {
    for (const runner of [inProcessRunner(), worker, quickjs])
      expect(canonicalJson(value(await runner.render(pkg, inputs, withLibraries)) as never)).toBe(expected);
    const kit = renderTemplatePackage(pkg.template as Template, inputs, { ...withLibraries, manifest: pkg.manifest });
    expect(canonicalJson(value(kit) as never)).toBe(expected);
  } finally {
    worker.close();
    if ("close" in quickjs) quickjs.close();
  }
}, 60_000);

test("template_package_without_dependencies_keeps_its_hash", () => {
  const body = { template: rowsTemplate(), manifest: manifest("acme.rows"), scenarios };
  const plain = value(pack(body, install));
  // Supplying libraries the template does not use changes nothing.
  expect(value(pack(body, { ...install, libraries: [library()] })).hash).toBe(plain.hash);
  expect(plain.manifest.dependencies).toBeUndefined();
  expect(plain.hash).toBe(
    packageHash({
      format: "liveframe-package/1",
      manifest: plain.manifest,
      scenarios: plain.scenarios,
      template: plain.template,
    } as never),
  );
});

test("authoring_session_packs_and_renders_a_dependent_template", async () => {
  const lib = library();
  const authoring = createAuthoring({ ...install, runner: templateRunner(), libraries: [lib] });
  try {
    const packed = value(
      await authoring.packDraft({ template: homeTemplate(), manifest: homeManifest, scenarios: homeScenarios }),
    );
    expect(packed.hash).toBe(value(dependent([lib])).hash);
    const statuses = value(await authoring.renderScenarios());
    expect(statuses).toEqual([expect.objectContaining({ scenario: "ready", ok: true })]);
    expect(texts(value(await authoring.renderScenarios({ scenario: "ready" })))).toEqual(["Ship the importer", "own"]);
  } finally {
    await authoring.close();
  }
});

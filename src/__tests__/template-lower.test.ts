// Plan 054 Task 3: `$lower`, case-insensitive matching in templates and tree expressions (LF-53, design K.1–K.5).
import { expect, test } from "bun:test";
import { type Result, validateCapabilities, validateCatalog, validateManifest } from "@arnilo/liveframe";
import { pack, type Scenario } from "@arnilo/liveframe/pack";
import { inProcessRunner, type RunnerOptions, templateRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { ephemeralManifest, renderElements } from "@arnilo/liveframe/sdk";
import { createSurfaceCore, type NodeContext } from "@arnilo/liveframe/surface";
import type { Template } from "@arnilo/liveframe/template";
import releaseSyncModule from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import catalogDoc from "../../conformance/corpus/common/proof-catalog.json" with { type: "json" };
import capabilitiesDoc from "../../conformance/corpus/common/template-capabilities.json" with { type: "json" };
import manifestDoc from "../../conformance/corpus/common/template-manifest.json" with { type: "json" };
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";
import type { UiNode } from "../formats/tree.ts";
import { compileValidator } from "../index.ts";
import { renderTemplatePackage } from "../runner-kit/index.ts";
import { obj, str } from "../schema.ts";
import { ex } from "../sdk/bindings.ts";
import { generateDigest, generateElementsSchema, generateTemplateSchema } from "../sdk/gen.ts";
import { compileExpression, EXPR_LIMITS, evaluate } from "../template/expr.ts";
import { dynamicScope, MAX_STRING } from "../template/scope.ts";
import { TREE_OPERATORS } from "../validate/bindings.ts";
import { LOWER_TABLE } from "./fixtures/lower-table.ts";
import proofCapabilities from "./fixtures/proof/capabilities.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(validateCapabilities(capabilitiesDoc));
const manifest = value(validateManifest(manifestDoc, { catalog, capabilities }));
const install = { catalog, capabilities };
const path = (p: string) => ({ $path: p });

/** The evaluated value, or the first error as `kind@pointer`. */
function run(expr: unknown, values: Record<string, unknown> = {}): unknown {
  const result = evaluate(expr, values);
  return result.ok ? result.value : `${result.errors[0]?.kind}@${result.errors[0]?.pointer}`;
}

/** Steps one evaluation spends, with every name dynamic and no step limit in the way. */
function spent(expr: unknown, slots: Record<string, unknown>): number {
  const compiled = compileExpression(expr, dynamicScope(Object.keys(slots)));
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.errors));
  const budget = 1e9;
  const frame = { slots: Object.values(slots), steps: budget };
  compiled.value(frame);
  return budget - frame.steps;
}

const lowerTemplate = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      {
        $each: { in: path("data.rows"), as: "row", key: path("row.id") },
        kind: "text",
        props: { text: { $lower: path("row.title") } },
      },
    ],
  },
} as unknown as Template;
type Inputs = Scenario & { state: unknown };
const scenario: Inputs = {
  name: "table",
  params: { canEdit: false },
  state: { filter: "all", selected: "", title: "" },
  context: { size: "small" },
  data: { rows: LOWER_TABLE.map(([title], i) => ({ id: `r${i}`, title, count: 0 })) },
};
const pkg = value(pack({ template: lowerTemplate, manifest, scenarios: [scenario] }, install));
const options: RunnerOptions = { ...install, surfaceId: "s", revision: 1 };

test("lower_folds_the_same_in_every_engine", async () => {
  // Bun, through the operator.
  for (const [input, lowered] of LOWER_TABLE) expect(run({ $lower: input }), input).toBe(lowered);
  // QuickJS, through the engine itself: the template runners below all evaluate on the host.
  const quickjsEngine = await newQuickJSWASMModuleFromVariant(releaseSyncModule as never);
  const inputs = LOWER_TABLE.map(([input]) => input);
  const inQuickjs = quickjsEngine.evalCode(`JSON.stringify(${JSON.stringify(inputs)}.map((s) => s.toLowerCase()))`);
  expect(JSON.parse(inQuickjs as string)).toEqual(LOWER_TABLE.map(([, lowered]) => lowered));
  // Every template runner: the runner kit in Node `vm`, a worker and the QuickJS runner draw the same texts.
  const worker = workerRunner({ timeoutMs: 5000 });
  const quickjs = await quickjsRunner();
  const renders = [
    () => templateRunner().render(pkg, scenario, options),
    () => inProcessRunner().render(pkg, scenario, options),
    () => worker.render(pkg, scenario, options),
    () => quickjs.render(pkg, scenario, options),
    async () => renderTemplatePackage(lowerTemplate, scenario, { ...options, manifest }),
  ];
  try {
    for (const render of renders) {
      const tree = value(await render()) as { root: UiNode };
      expect(tree.root.children?.map((node) => node.props.text)).toEqual(LOWER_TABLE.map(([, lowered]) => lowered));
    }
  } finally {
    worker.close();
    if ("close" in quickjs) quickjs.close();
  }
}, 60_000);

test("hostile_lower_hits_limit_exceeded_by_length", () => {
  const n = MAX_STRING;
  const lower = { $lower: path("text") };
  // 1 + ⌈a/6⌉ + ⌈(len − a)/2⌉, where `a` is the leading ASCII run, plus one step for reading `text`.
  expect(spent(lower, { text: "A".repeat(n) })).toBe(2 + Math.ceil(n / 6));
  expect(spent(lower, { text: "Ä".repeat(n) })).toBe(2 + n / 2);
  expect(spent(lower, { text: `${"A".repeat(n / 2)}${"Ä".repeat(n / 2)}` })).toBe(2 + Math.ceil(n / 12) + n / 4);
  // Text after the first non-ASCII unit pays the slower rate, ASCII or not.
  expect(spent(lower, { text: `Ä${"A".repeat(n - 1)}` })).toBe(2 + n / 2);
  // Three lowerings of 1 MiB fit the default budget in ASCII and exhaust it otherwise.
  const three = { $map: { in: [1, 2, 3], as: "i", value: { $len: lower } } };
  expect(run(three, { text: "A".repeat(n) })).toEqual([n, n, n]);
  expect(run(three, { text: "Ä".repeat(n) })).toMatch(/^limit-exceeded@/);
  // `İ` doubles in length, so a long enough run of it overflows the string cap instead of the budget.
  expect(run(lower, { text: "İ".repeat(n / 2 + 1) })).toBe("limit-exceeded@/$lower");
  expect(EXPR_LIMITS.steps).toBe(1_000_000);
});

test("live_filter_ignores_case_without_a_host_intent", () => {
  // The renderer suites run this in a browser (`live_filter_ignores_case_without_a_host_intent`); here the surface
  // core evaluates the element JSON the guide shows, with the filter text in another case.
  const local = obj({ q: str({ maxLength: 80 }) });
  const validator = compileValidator({
    catalog,
    capabilities: proofCapabilities,
    manifest: ephemeralManifest({ catalogId: catalog.catalogId, actions: [], local, initialLocal: { q: "" } }),
  });
  const row = (key: string, text: string) => ({
    kind: "text",
    key,
    props: { text },
    when: ex.contains(ex.lower({ $path: "self.text" }), ex.lower({ $path: "local.q" })),
  });
  const tree = value(
    renderElements(
      {
        kind: "stack",
        children: [
          {
            kind: "textField",
            key: "filter",
            props: { label: "Filter", value: "" },
            events: { onChange: { type: "setLocal", key: "q" } },
          },
          row("ship", "Ship the importer"),
          row("write", "Write the report"),
        ],
      },
      { validator, surfaceId: "agent", revision: 0 },
    ),
  );
  const sent: unknown[] = [];
  const core = createSurfaceCore({ catalog, validator, onIntent: (intent) => void sent.push(intent) });
  expect(core.accept(tree).ok).toBe(true);
  const drawn = (context: NodeContext | undefined) => (context?.items ?? []).map((item) => item.id);
  expect(drawn(core.snapshot().root)).toEqual(["root/filter", "root/ship", "root/write"]);
  core.snapshot().root?.items[0]?.emit("onChange", "SHIP");
  expect(drawn(core.snapshot().root)).toEqual(["root/filter", "root/ship"]);
  expect(sent).toEqual([]);
});

test("digest_and_schemas_list_lower", () => {
  expect(TREE_OPERATORS.size).toBe(28);
  expect(TREE_OPERATORS.has("$lower")).toBe(true);
  expect(ex.lower({ $path: "self.text" })).toEqual({ $lower: { $path: "self.text" } });
  const local = obj({ q: str({ maxLength: 80 }) });
  const elements = JSON.parse(generateElementsSchema(catalog, { local }));
  expect(JSON.stringify(elements.$defs.operator)).toContain('"$lower"');
  expect(generateDigest(catalog, { local })).toMatch(/\$lower/);
  expect(JSON.stringify(JSON.parse(generateTemplateSchema(catalog)))).toContain('"$lower"');
});

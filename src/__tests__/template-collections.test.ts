// Plan 054 Task 2: `$sort`, `$groupBy`, `$min` and `$max` (LF-53, design rules A.1–A.7).
import { expect, test } from "bun:test";
import { type Result, validateCapabilities, validateCatalog, validateManifest } from "@arnilo/liveframe";
import { pack, type Scenario } from "@arnilo/liveframe/pack";
import { inProcessRunner, type RunnerOptions, templateRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { type Template, validateTemplate } from "@arnilo/liveframe/template";
import catalogDoc from "../../conformance/corpus/common/proof-catalog.json" with { type: "json" };
import capabilitiesDoc from "../../conformance/corpus/common/template-capabilities.json" with { type: "json" };
import manifestDoc from "../../conformance/corpus/common/template-manifest.json" with { type: "json" };
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";
import { canonicalJson } from "../pack/hash.ts";
import { renderTemplatePackage } from "../runner-kit/index.ts";
import { absent, compileExpression, EXPR_LIMITS, evaluate } from "../template/expr.ts";
import { dynamicScope } from "../template/scope.ts";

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

test("sort_orders_numbers_and_strings_by_code_point_and_is_stable", () => {
  expect(run({ $sort: { in: [3, -0, 10, 0, -2.5, 1] } })).toEqual([-2.5, -0, 0, 1, 3, 10]);
  // Code points, not UTF-16 units and not locale: "B" < "a" < "é" < U+FFFF < U+1F600.
  expect(run({ $sort: { in: ["\u{1F600}", "￿", "é", "a", "B", "ab", ""] } })).toEqual([
    "",
    "B",
    "a",
    "ab",
    "é",
    "￿",
    "\u{1F600}",
  ]);
  const rows = [
    { id: "a", n: 2 },
    { id: "b", n: 1 },
    { id: "c", n: 2 },
    { id: "d", n: 1 },
  ];
  const ids = (order: "asc" | "desc") => ({
    $map: { in: { $sort: { in: path("rows"), as: "r", by: path("r.n"), order } }, as: "r", value: path("r.id") },
  });
  // Ties keep input order in both directions.
  expect(run(ids("asc"), { rows })).toEqual(["b", "d", "a", "c"]);
  expect(run(ids("desc"), { rows })).toEqual(["a", "c", "b", "d"]);
  expect(run({ $sort: { in: path("xs") } }, { xs: [] })).toEqual([]);
  expect(run({ $sort: { in: path("xs") } }, { xs: [1, "a"] })).toBe("invalid-prop@/$sort/in");
  expect(run({ $sort: { in: path("xs"), as: "x", by: path("x") } }, { xs: [true] })).toBe("invalid-prop@/$sort/by");
});

test("group_by_keeps_first_seen_order", () => {
  const items = [
    { id: "a", s: "open" },
    { id: "b", s: "done" },
    { id: "c", s: "open" },
  ];
  expect(run({ $groupBy: { in: path("items"), as: "x", key: path("x.s") } }, { items })).toEqual([
    { key: "open", items: [items[0], items[2]] },
    { key: "done", items: [items[1]] },
  ]);
  // Keys compare by type and value.
  expect(run({ $groupBy: { in: [1, "1", true, 1, null], as: "x", key: path("x") } })).toEqual([
    { key: 1, items: [1, 1] },
    { key: "1", items: ["1"] },
    { key: true, items: [true] },
    { key: null, items: [null] },
  ]);
});

test("min_max_of_empty_array_is_absent", () => {
  for (const op of ["$min", "$max"]) {
    expect(run({ [op]: path("xs") }, { xs: [] })).toBe(absent);
    expect(run({ $coalesce: [{ [op]: path("xs") }, "none"] }, { xs: [] })).toBe("none");
  }
  expect(run({ $min: [2, -0, 0.5] })).toBe(0);
  expect(Object.is(run({ $min: [-0] }), 0)).toBe(true);
  expect(run({ $max: [2, 7.5, 7] })).toBe(7.5);
});

/** A template whose second child's `text` prop is `text`. */
const withText = (text: unknown): unknown => ({
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { kind: "heading", props: { text: "Rows", level: 2 } },
      { kind: "text", props: { text } },
    ],
  },
});
const at = "/root/children/1/props/text";

test("collection_operators_are_typed_at_install", () => {
  const rows = path("data.rows");
  const counts = { $map: { in: rows, as: "r", value: path("r.count") } };
  const first = (list: unknown) => ({ $get: [{ $at: [list, 0] }, "title"] });
  const accepted = [
    { $text: { $coalesce: [{ $max: counts }, 0] } },
    { $text: { $coalesce: [{ $min: counts }, 0] } },
    { $coalesce: [first({ $sort: { in: rows, as: "r", by: path("r.title"), order: "desc" } }), ""] },
    { $text: { $len: { $groupBy: { in: rows, as: "r", key: { $gt: [path("r.count"), 5] } } } } },
    { $coalesce: [{ $get: [{ $at: [{ $groupBy: { in: rows, as: "r", key: path("r.id") } }, 0] }, "key"] }, ""] },
  ];
  for (const text of accepted) value(validateTemplate(withText(text), { catalog, capabilities, manifest }));
  const rejected: [unknown, string, string][] = [
    [{ $text: { $coalesce: [{ $max: rows }, 0] } }, "invalid-prop", `${at}/$text/$coalesce/0/$max`],
    [{ $text: { $coalesce: [{ $min: ["a"] }, 0] } }, "invalid-prop", `${at}/$text/$coalesce/0/$min`],
    [{ $text: { $len: { $sort: { in: rows } } } }, "invalid-prop", `${at}/$text/$len/$sort/in`],
    [{ $text: { $len: { $sort: { in: rows, as: "r", by: path("r") } } } }, "invalid-prop", `${at}/$text/$len/$sort/by`],
    [{ $text: { $len: { $sort: { in: rows, order: "up" } } } }, "invalid-prop", `${at}/$text/$len/$sort/order`],
    [{ $text: { $len: { $sort: { in: rows, by: 1 } } } }, "invalid-document", `${at}/$text/$len/$sort`],
    [{ $text: { $len: { $sort: { in: rows, as: "data", by: 1 } } } }, "invalid-document", `${at}/$text/$len/$sort/as`],
    [
      { $text: { $len: { $groupBy: { in: rows, as: "r", key: path("r") } } } },
      "invalid-prop",
      `${at}/$text/$len/$groupBy/key`,
    ],
    // The result type is the input's: a sorted row is not a string.
    [first({ $sort: { in: rows, as: "r", by: path("r.count") } }), "invalid-prop", at],
  ];
  for (const [text, kind, pointer] of rejected) {
    const result = validateTemplate(withText(text), { catalog, capabilities, manifest });
    expect(result.ok, pointer).toBe(false);
    if (!result.ok) expect(result.errors, pointer).toContainEqual(expect.objectContaining({ kind, pointer }));
  }
});

test("hostile_sort_groupby_min_max_hit_limit_exceeded", () => {
  const n = 65_536;
  const numbers = Array.from({ length: n }, (_, i) => (i * 7919) % n);
  // One call over n items costs in proportion to n, never one step per call.
  expect(spent({ $sort: { in: path("big") } }, { big: numbers })).toBe(2 + 2 * n + 3 * n * 16);
  expect(spent({ $groupBy: { in: path("big"), as: "x", key: path("x") } }, { big: numbers })).toBe(2 + 7 * n);
  // A dynamic input also pays the existing guard's n/4 to check its items are numbers.
  expect(spent({ $min: path("big") }, { big: numbers })).toBe(2 + n / 4 + n / 4);
  expect(spent({ $max: path("big") }, { big: numbers })).toBe(2 + n / 4 + n / 4);
  const loop = (body: unknown) => ({ $map: { in: path("xs"), as: "i", value: body } });
  const xs = Array.from({ length: 64 }, (_, i) => i);
  const cases: [unknown, string][] = [
    [{ $sort: { in: path("big") } }, "/$map/value/$sort"],
    [{ $sort: { in: path("big"), as: "x", by: { $text: path("x") } } }, "/$map/value/$sort"],
    [{ $groupBy: { in: path("big"), as: "x", key: path("x") } }, "/$map/value/$groupBy"],
    [{ $min: path("big") }, "/$map/value/$min"],
    [{ $max: path("big") }, "/$map/value/$max"],
  ];
  for (const [body, pointer] of cases) {
    const result = evaluate(loop(body), { xs, big: numbers });
    expect(result.ok, pointer).toBe(false);
    if (!result.ok) expect(result.errors[0], pointer).toMatchObject({ kind: "limit-exceeded", pointer });
  }
});

// A string sort whose comparisons pay for the shared prefix they read.
const sortTemplate = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      {
        $each: {
          in: { $sort: { in: path("data.rows"), as: "row", by: path("row.title"), order: "desc" } },
          as: "row",
          key: path("row.id"),
        },
        kind: "text",
        props: { text: path("row.title") },
      },
      {
        $each: {
          in: { $groupBy: { in: path("data.rows"), as: "row", key: { $gt: [path("row.count"), 5] } } },
          as: "group",
          key: { $text: path("group.key") },
        },
        kind: "text",
        props: { text: { $concat: [{ $text: path("group.key") }, ": ", { $text: { $len: path("group.items") } }] } },
      },
      {
        kind: "text",
        props: {
          text: {
            $concat: [
              {
                $text: {
                  $coalesce: [{ $min: { $map: { in: path("data.rows"), as: "r", value: path("r.count") } } }, 0],
                },
              },
              "–",
              {
                $text: {
                  $coalesce: [{ $max: { $map: { in: path("data.rows"), as: "r", value: path("r.count") } } }, 0],
                },
              },
            ],
          },
        },
      },
    ],
  },
} as unknown as Template;

const rowsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `r${i}`,
    title: `${"shared prefix ".repeat(10)}${["é", "B", "a", "\u{1F600}", "z"][i % 5]}${(i * 37) % n}`,
    count: (i * 13) % 11,
  }));
type Inputs = Scenario & { state: unknown };
const scenario = (n: number): Inputs => ({
  name: `rows-${n}`,
  params: { canEdit: false },
  state: { filter: "all", selected: "", title: "" },
  context: { size: "small" },
  data: { rows: rowsOf(n) },
});
const scenarios = [scenario(0), scenario(1), scenario(7), scenario(100)];
const pkg = value(pack({ template: sortTemplate, manifest, scenarios }, install));
const options: RunnerOptions = { ...install, surfaceId: "s", revision: 1 };

async function everyRunner(each: (render: (o: RunnerOptions, s: Inputs) => Promise<Result<unknown>>) => Promise<void>) {
  const worker = workerRunner({ timeoutMs: 5000 });
  const quickjs = await quickjsRunner();
  const renders = [
    (o: RunnerOptions, s: Inputs) => templateRunner().render(pkg, s, o),
    (o: RunnerOptions, s: Inputs) => inProcessRunner().render(pkg, s, o),
    (o: RunnerOptions, s: Inputs) => worker.render(pkg, s, o),
    (o: RunnerOptions, s: Inputs) => quickjs.render(pkg, s, o),
    async (o: RunnerOptions, s: Inputs) => renderTemplatePackage(sortTemplate, s, { ...o, manifest }),
  ];
  try {
    for (const render of renders) await each(render);
  } finally {
    worker.close();
    if ("close" in quickjs) quickjs.close();
  }
}

test("collection_operators_render_identically_in_every_engine", async () => {
  const expected = await Promise.all(
    scenarios.map(async (s) => canonicalJson(value(await templateRunner().render(pkg, s, options)) as never)),
  );
  expect(expected[3]).toContain("\u{1F600}");
  await everyRunner(async (render) => {
    for (const [i, s] of scenarios.entries())
      expect(canonicalJson(value(await render(options, s)) as never)).toBe(expected[i] as string);
  });
}, 60_000);

test("sort_spends_the_same_steps_in_every_engine", async () => {
  const big = scenario(100);
  const fits = async (steps: number) => (await templateRunner().render(pkg, big, { ...options, limits: { steps } })).ok;
  let low = 1;
  let high: number = EXPR_LIMITS.steps;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (await fits(middle)) high = middle;
    else low = middle + 1;
  }
  const exact = low;
  expect(exact).toBeGreaterThan(100 * 7 * 3);
  await everyRunner(async (render) => {
    expect((await render({ ...options, limits: { steps: exact } }, big)).ok).toBe(true);
    const short = await render({ ...options, limits: { steps: exact - 1 } }, big);
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.errors[0]?.kind).toBe("limit-exceeded");
  });
}, 60_000);

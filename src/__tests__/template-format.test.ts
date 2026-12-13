// Plan 054 Task 4: `$formatNumber` and `$formatDate` over a locale record the host supplies (LF-53, design N.1–N.10).
import { expect, test } from "bun:test";
import {
  arr,
  int,
  type LocaleRecord,
  localeRecordSchema,
  num,
  obj,
  type Result,
  str,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "@arnilo/liveframe";
import { pack, renderKey, type Scenario } from "@arnilo/liveframe/pack";
import { inProcessRunner, type RunnerOptions, templateRunner } from "@arnilo/liveframe/preview";
import { workerRunner } from "@arnilo/liveframe/preview/worker";
import { type Template, validateTemplate } from "@arnilo/liveframe/template";
import releaseSyncModule from "@jitl/quickjs-wasmfile-release-sync";
import { Ajv2020 } from "ajv/dist/2020.js";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import catalogDoc from "../../conformance/corpus/common/proof-catalog.json" with { type: "json" };
import { quickjsRunner } from "../../packages/runner-quickjs/src/index.ts";
import type { UiNode } from "../formats/tree.ts";
import { renderTemplatePackage } from "../runner-kit/index.ts";
import { checkValue } from "../schema.ts";
import { compileExpression } from "../template/expr.ts";
import { rootScope } from "../template/scope.ts";
import deDE from "./fixtures/locales/de-DE.json" with { type: "json" };
import enUS from "./fixtures/locales/en-US.json" with { type: "json" };
import hiIN from "./fixtures/locales/hi-IN-u-nu-deva.json" with { type: "json" };

// The records are written by hand from CLDR 48 (the data in ICU 78) and checked against it once, outside the
// library: hi-IN uses `-u-nu-deva` for Devanagari digits. CLDR puts U+202F before "AM" in en-US times.
const LOCALES = { "en-US": enUS, "de-DE": deDE, "hi-IN-u-nu-deva": hiIN } as unknown as Record<string, LocaleRecord>;

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const path = (p: string) => ({ $path: p });
const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    sources: {
      "app.locale": {
        description: "The viewer's locale record, with the host's own fallback.",
        params: obj({ locale: str({ maxLength: 35 }) }),
        result: localeRecordSchema,
      },
      "orders.list": {
        description: "Orders.",
        params: obj({}),
        result: arr(obj({ id: str({ maxLength: 16 }), total: num(), share: num(), due: str({ maxLength: 24 }) }), {
          maxItems: 100,
        }),
      },
    },
    actions: {},
  }),
);
const manifest = value(
  validateManifest(
    {
      format: "liveframe-manifest/1",
      id: "orders",
      version: "1.0.0",
      catalogId: catalog.catalogId,
      params: obj({}),
      state: obj({}),
      initialState: {},
      context: obj({ locale: str({ maxLength: 35 }), offset: int({ minimum: -840, maximum: 840 }) }),
      sources: {
        locale: { source: "app.locale", params: { locale: { from: "context", path: "locale" } } },
        orders: { source: "orders.list", params: {} },
      },
      actions: [],
    },
    { catalog, capabilities },
  ),
);
const install = { catalog, capabilities, manifest };

const record = path("data.locale");
const formatTemplate = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      {
        $each: { in: path("data.orders"), as: "row", key: path("row.id") },
        kind: "text",
        props: {
          text: {
            $concat: [
              { $formatNumber: [path("row.total"), { minFraction: 2, maxFraction: 2 }, record] },
              " | ",
              { $formatNumber: [path("row.share"), { style: "percent", maxFraction: 1 }, record] },
              " | ",
              {
                $formatDate: [
                  path("row.due"),
                  { date: "medium", time: "short", offset: path("context.offset") },
                  record,
                ],
              },
              " | ",
              { $formatDate: [path("row.due"), { date: "full" }, record] },
            ],
          },
        },
      },
    ],
  },
} as unknown as Template;

const orders = [
  { id: "a", total: 1234567.891, share: 0.256, due: "2026-01-05T09:07:03Z" },
  { id: "b", total: -0.004, share: -0.0004, due: "2024-02-29T23:30:00.500Z" },
  { id: "c", total: 12345678.125, share: 1, due: "2000-07-15T15:45:59Z" },
];
type Inputs = Scenario & { state: unknown };
const scenarioFor = (locale: string, offset = 0): Inputs => ({
  name: locale,
  params: {},
  state: {},
  context: { locale, offset },
  data: { locale: LOCALES[locale] as LocaleRecord, orders },
});
const scenarios = Object.keys(LOCALES).map((locale) => scenarioFor(locale));
const pkg = value(pack({ template: formatTemplate, manifest, scenarios }, install));
const options: RunnerOptions = { catalog, capabilities, surfaceId: "s", revision: 1 };
const texts = (tree: unknown) => (tree as { root: UiNode }).root.children?.map((node) => node.props.text);

const EXPECTED: Record<string, string[]> = {
  "en-US": [
    "1,234,567.89 | 25.6% | Jan 5, 2026, 9:07 AM | Monday, January 5, 2026",
    "0.00 | 0% | Feb 29, 2024, 11:30 PM | Thursday, February 29, 2024",
    "12,345,678.13 | 100% | Jul 15, 2000, 3:45 PM | Saturday, July 15, 2000",
  ],
  "de-DE": [
    "1.234.567,89 | 25,6 % | 05.01.2026, 09:07 | Montag, 5. Januar 2026",
    "0,00 | 0 % | 29.02.2024, 23:30 | Donnerstag, 29. Februar 2024",
    "12.345.678,13 | 100 % | 15.07.2000, 15:45 | Samstag, 15. Juli 2000",
  ],
  "hi-IN-u-nu-deva": [
    "१२,३४,५६७.८९ | २५.६% | ५ जन॰ २०२६, ९:०७ am | सोमवार, ५ जनवरी २०२६",
    "०.०० | ०% | २९ फ़र॰ २०२४, ११:३० pm | गुरुवार, २९ फ़रवरी २०२४",
    "१,२३,४५,६७८.१३ | १००% | १५ जुल॰ २०००, ३:४५ pm | शनिवार, १५ जुलाई २०००",
  ],
};

/** The formatter alone, bundled from its module, for evaluating inside another engine. */
async function formatterBundle(): Promise<string> {
  const built = await Bun.build({
    entrypoints: [new URL("../template/format.ts", import.meta.url).pathname],
    format: "cjs",
    target: "browser",
  });
  if (!built.success) throw new Error(built.logs.join("\n"));
  return `var module = { exports: {} }; (function (module, exports) { ${await built.outputs[0]?.text()} })(module, module.exports); var format = module.exports;`;
}
const CASES = [
  ...[1.005, 2.5, -2.5, 0.125, -0.0001, 1234567.891, 1e20, 0.5, 1.45].flatMap((x) =>
    [0, 2, 6].map((maxFraction) => ["number", x, { maxFraction }] as const),
  ),
  ["number", 0.256, { style: "percent", maxFraction: 1 }],
  ["date", "2026-01-05T09:07:03Z", { date: "full", time: "medium" }],
  ["date", "0001-01-01T00:00:00Z", { date: "long", time: "short" }],
  ["date", "9999-12-31", { date: "short" }],
] as const;
const runCases = `JSON.stringify(Object.values(LOCALES).flatMap((r) => CASES.map(([kind, v, o]) => kind === "number"
  ? format.formatNumber(v, o, r, (i, m) => { throw new Error(m); })
  : format.formatDate(v, o, 0, r, (i, m) => { throw new Error(m); }))))`;

test("format_number_and_date_match_the_fixture_in_every_engine", async () => {
  const worker = workerRunner({ timeoutMs: 5000 });
  const quickjs = await quickjsRunner();
  const renders = [
    (s: Inputs) => templateRunner().render(pkg, s, options),
    (s: Inputs) => inProcessRunner().render(pkg, s, options),
    (s: Inputs) => worker.render(pkg, s, options),
    (s: Inputs) => quickjs.render(pkg, s, options),
    async (s: Inputs) => renderTemplatePackage(formatTemplate, s, { ...options, manifest }),
  ];
  try {
    for (const render of renders)
      for (const s of scenarios) expect(texts(value(await render(s)))).toEqual(EXPECTED[s.name] as string[]);
  } finally {
    worker.close();
    if ("close" in quickjs) quickjs.close();
  }
  // Every template runner evaluates on the host, so the formatter also runs inside QuickJS itself.
  const source = `${await formatterBundle()} var LOCALES = ${JSON.stringify(LOCALES)}; var CASES = ${JSON.stringify(CASES)};`;
  const engine = await newQuickJSWASMModuleFromVariant(releaseSyncModule as never);
  const inQuickjs = engine.evalCode(`${source} ${runCases}`);
  const inBun = new Function(`${source} return ${runCases};`)();
  expect(inQuickjs).toBe(inBun);
  // 1.005 is just below 1.005 in binary, so `toFixed` gives 1.00 (trimmed to 1) and never 1.01.
  expect(JSON.parse(inBun).slice(0, 3)).toEqual(["1", "1", "1.005"]);
}, 60_000);

test("format_operators_never_reach_intl", async () => {
  const saved = {
    Intl: globalThis.Intl,
    Date: globalThis.Date,
    toLocaleString: Number.prototype.toLocaleString,
    localeCompare: String.prototype.localeCompare,
  };
  const trap = () => {
    throw new Error("The formatter reached the runtime's locale data");
  };
  const hi = LOCALES["hi-IN-u-nu-deva"] as LocaleRecord;
  const draw = () => [
    withRecord({ $formatNumber: [path("x"), { minFraction: 2, maxFraction: 2 }, path("r")] }, 12345678.125, hi).value,
    withRecord({ $formatDate: [path("x"), { date: "full", time: "short" }, path("r")] }, "2000-07-15T15:45:59Z", hi)
      .value,
  ];
  let drawn: unknown;
  try {
    Reflect.deleteProperty(globalThis, "Intl");
    Reflect.deleteProperty(globalThis, "Date");
    Number.prototype.toLocaleString = trap;
    String.prototype.localeCompare = trap;
    drawn = draw();
  } finally {
    Object.assign(globalThis, { Intl: saved.Intl, Date: saved.Date });
    Number.prototype.toLocaleString = saved.toLocaleString;
    String.prototype.localeCompare = saved.localeCompare;
  }
  expect(drawn).toEqual(["१,२३,४५,६७८.१३", "शनिवार, १५ जुलाई २०००, ३:४५ pm"]);
  // QuickJS without either global draws the same strings.
  const source = `delete globalThis.Intl; delete globalThis.Date; ${await formatterBundle()} var LOCALES = ${JSON.stringify(LOCALES)}; var CASES = ${JSON.stringify(CASES)};`;
  const engine = await newQuickJSWASMModuleFromVariant(releaseSyncModule as never);
  expect(JSON.parse(engine.evalCode(`${source} ${runCases}`) as string)).toHaveLength(3 * CASES.length);
});

/** A template whose one text prop is `text`. */
const withText = (text: unknown): unknown => ({
  format: "liveframe-template/1",
  root: { kind: "stack", children: [{ kind: "text", props: { text } }] },
});
const at = "/root/children/0/props/text";

test("format_rejects_unknown_options_and_a_record_of_another_schema_at_install", () => {
  const total = {
    $coalesce: [{ $at: [{ $map: { in: path("data.orders"), as: "o", value: path("o.total") } }, 0] }, 0],
  };
  const due = { $coalesce: [{ $get: [{ $at: [path("data.orders"), 0] }, "due"] }, ""] };
  const n = (o: unknown, r: unknown = record, v: unknown = total) => ({ $formatNumber: [v, o, r] });
  const d = (o: unknown, r: unknown = record, v: unknown = due) => ({ $formatDate: [v, o, r] });
  const accepted = [
    n({}),
    n({ style: "percent", minFraction: 1, maxFraction: 1, grouping: false }),
    n({ minFraction: 5 }),
    d({ date: "short" }),
    d({ time: "medium", offset: -840 }),
    d({ date: "long", time: "short", offset: path("context.offset") }),
    // The record of a narrowed `ok` envelope qualifies, as does the source's own value.
    { $let: { bind: [{ as: "r", value: record }], in: n({}, path("r")) } },
  ];
  for (const text of accepted) value(validateTemplate(withText(text), install));
  const op = `${at}/$formatNumber`;
  const dp = `${at}/$formatDate`;
  const rejected: [unknown, string][] = [
    [n({ currency: "EUR" }), `${op}/1/currency`],
    [n({ style: "currency" }), `${op}/1/style`],
    [n({ style: { $lit: "percent" } }), `${op}/1/style`],
    [n({ style: path("context.locale") }), `${op}/1/style`],
    [n({ maxFraction: 7 }), `${op}/1/maxFraction`],
    [n({ minFraction: 3, maxFraction: 2 }), `${op}/1/minFraction`],
    [n({ $lit: {} }), `${op}/1`],
    [n({}, path("context")), `${op}/2`],
    [n({}, { $get: [record, "number"] }), `${op}/2`],
    [n({}, record, due), `${op}/0`],
    [d({}), `${dp}/1`],
    [d({ date: "huge" }), `${dp}/1/date`],
    [d({ time: "long" }), `${dp}/1/time`],
    [d({ date: "short", offset: 900 }), `${dp}/1/offset`],
    [d({ date: "short", offset: 1.5 }), `${dp}/1/offset`],
    [d({ date: "short", zone: "Europe/Berlin" }), `${dp}/1/zone`],
    [d({ date: "short" }, record, total), `${dp}/0`],
    [{ $formatDate: [due, { date: "short" }] }, dp],
  ];
  for (const [text, pointer] of rejected) {
    const result = validateTemplate(withText({ $concat: [text, ""] }), install);
    expect(result.ok, pointer).toBe(false);
    const expected = pointer.replace(at, `${at}/$concat/0`);
    if (!result.ok)
      expect(result.errors, pointer).toContainEqual(
        expect.objectContaining({
          kind: pointer.endsWith("$formatDate") ? "invalid-document" : "invalid-prop",
          pointer: expected,
        }),
      );
  }
  // A dynamic record does not qualify: its schema is only known at render.
  const dynamic = compileExpression(n({}, path("r"), 1), rootScope({ r: "dynamic" }));
  expect(dynamic.ok).toBe(false);
  if (!dynamic.ok) expect(dynamic.errors[0]).toMatchObject({ kind: "invalid-prop", pointer: "/$formatNumber/2" });
});

test("format_reads_only_the_record_it_was_given", async () => {
  const spaced = { ...enUS, number: { ...enUS.number, group: " ", decimal: "·" } } as unknown as LocaleRecord;
  const plain = scenarioFor("en-US");
  const other: Inputs = { ...plain, state: {}, data: { locale: spaced, orders } };
  const first = await templateRunner().render(pkg, plain, options);
  const second = await templateRunner().render(pkg, other, options);
  expect(texts(value(first))?.[0]).toStartWith("1,234,567.89 | 25.6%");
  expect(texts(value(second))?.[0]).toStartWith("1 234 567·89 | 25·6%");
  // One `context.locale`, two records: the cache key follows the record, because it covers `data`.
  const key = (s: Inputs) => renderKey({ hash: pkg.hash, catalogId: catalog.catalogId, ...s });
  expect(key(plain)).not.toBe(key(other));
});

/** The evaluated value with one typed root `r` (the record) and dynamic `x`, or the first error as `kind@pointer`. */
function withRecord(expr: unknown, x: unknown, r: LocaleRecord = enUS as unknown as LocaleRecord, steps = 1e9) {
  const compiled = compileExpression(expr, rootScope({ r: localeRecordSchema, x: "dynamic" }));
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.errors));
  const frame = { slots: [r, x], steps };
  try {
    return { value: compiled.value(frame), spent: steps - frame.steps };
  } catch (error) {
    const e = (error as { error?: { kind: string; pointer: string } }).error;
    if (!e) throw error;
    return { value: `${e.kind}@${e.pointer}`, spent: steps - frame.steps };
  }
}
const fmt = (x: unknown, o: object = {}) => withRecord({ $formatNumber: [path("x"), o, path("r")] }, x).value;
const date = (x: unknown, o: object, r?: LocaleRecord) =>
  withRecord({ $formatDate: [path("x"), o, path("r")] }, x, r).value;

test("format_rounds_with_to_fixed_and_drops_negative_zero", () => {
  // `toFixed` rounds the exact binary value: 1.005 is just below 1.005, and 0.125 is a tie that goes up.
  expect(fmt(1.005, { minFraction: 2, maxFraction: 2 })).toBe("1.00");
  expect(fmt(1.005, { maxFraction: 3 })).toBe("1.005");
  expect(fmt(2.5, { maxFraction: 0 })).toBe("3");
  expect(fmt(-2.5, { maxFraction: 0 })).toBe("-3");
  expect(fmt(0.125, { maxFraction: 2 })).toBe("0.13");
  expect(fmt(-0.0001)).toBe("0");
  expect(fmt(-0)).toBe("0");
  expect(fmt(-0.0001, { minFraction: 2 })).toBe("0.00");
  expect(fmt(-1234.5)).toBe("-1,234.5");
  expect(fmt(1234.5, { grouping: false })).toBe("1234.5");
  expect(fmt(0.5, { style: "percent" })).toBe("50%");
  expect(fmt(999.9996)).toBe("1,000");
  expect(fmt(1e20)).toBe("100,000,000,000,000,000,000");
});

test("format_render_outcomes_are_invalid_prop_at_the_operand", () => {
  const n = "/$formatNumber";
  expect(fmt(1e21)).toBe(`invalid-prop@${n}/0`);
  expect(fmt(1e19, { style: "percent" })).toBe(`invalid-prop@${n}/0`);
  const d = "/$formatDate";
  expect(date("2026-02-29", { date: "short" })).toBe(`invalid-prop@${d}/0`);
  expect(date("2026-1-05", { date: "short" })).toBe(`invalid-prop@${d}/0`);
  expect(date("2026-01-05T24:00:00Z", { date: "short" })).toBe(`invalid-prop@${d}/0`);
  expect(date("2026-01-05T10:00:00+01:00", { date: "short" })).toBe(`invalid-prop@${d}/0`);
  expect(date("0000-01-01", { date: "short" })).toBe(`invalid-prop@${d}/0`);
  expect(date("2026-01-05", { time: "short" })).toBe(`invalid-prop@${d}/1/time`);
  expect(date("2026-01-05", { date: "short" })).toBe("1/5/26");
  expect(date("0001-01-01T00:30:00Z", { date: "short", offset: -60 })).toBe(`invalid-prop@${d}/0`);
  expect(date("2026-01-05T23:30:00Z", { date: "short", time: "short", offset: 60 })).toBe("1/6/26, 12:30 AM");
  // A dynamic offset is checked when it is read.
  const offset = (minutes: unknown) =>
    withRecord({ $formatDate: ["2026-01-05T00:00:00Z", { time: "short", offset: path("x") }, path("r")] }, minutes)
      .value;
  expect(offset(-841)).toBe(`invalid-prop@${d}/1/offset`);
  expect(offset(1.5)).toBe(`invalid-prop@${d}/1/offset`);
  expect(offset(-300)).toBe("7:00 PM");
  const misplaced = { ...enUS, date: { ...enUS.date, short: [{ part: "time" }] } } as unknown as LocaleRecord;
  expect(date("2026-01-05", { date: "short" }, misplaced)).toBe(`invalid-prop@${d}/2`);
  const percent = { ...enUS, number: { ...enUS.number, percent: [{ part: "date" }] } } as unknown as LocaleRecord;
  expect(withRecord({ $formatNumber: [path("x"), { style: "percent" }, path("r")] }, 1, percent).value).toBe(
    `invalid-prop@${n}/2`,
  );
});

test("hostile_format_loop_hits_limit_exceeded", () => {
  // 1 for the operator, 1 for each operand read, the rate, and ⌈2·out/32⌉ for the string it builds.
  const number = withRecord({ $formatNumber: [path("x"), {}, path("r")] }, 1234.5);
  expect(number).toEqual({ value: "1,234.5", spent: 3 + 48 + 1 });
  const instant = withRecord(
    { $formatDate: [path("x"), { date: "full", time: "medium" }, path("r")] },
    "2026-01-05T09:07:03Z",
  );
  expect(instant.value).toBe("Monday, January 5, 2026, 9:07:03 AM");
  expect(instant.spent).toBe(3 + 48 + Math.ceil((2 * (instant.value as string).length) / 32));
  // Formatting is charged by the call and by its output, so a loop over 65,536 items runs out of fuel.
  const xs = Array.from({ length: 65_536 }, (_, i) => i * 1001.5);
  for (const body of [
    { $formatNumber: [path("i"), {}, path("r")] },
    { $formatDate: ["2026-01-05T09:07:03Z", { date: "full", time: "medium" }, path("r")] },
  ]) {
    const result = withRecord({ $map: { in: path("x"), as: "i", value: body } }, xs, undefined, 1_000_000);
    expect(result.value).toMatch(/^limit-exceeded@\/\$map\/value\/\$format(Number|Date)$/);
  }
});

test("locale_record_is_validated_and_bounded", async () => {
  // Every fixture is a valid record, well under 8 KiB.
  for (const [name, r] of Object.entries(LOCALES)) {
    expect(checkValue(localeRecordSchema, r).ok, name).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(r)).length, name).toBeLessThan(8192);
  }
  const published = await Bun.file(new URL("../../schemas/locale-record.json", import.meta.url)).json();
  const validate = new Ajv2020({ strict: true }).compile(published);
  const broken: [unknown, string][] = [
    [{ ...enUS, number: { ...enUS.number, digits: [...enUS.number.digits, "x"] } }, "/data/locale/number/digits"],
    [{ ...enUS, number: { ...enUS.number, minus: "<b>-</b>!" } }, "/data/locale/number/minus"],
    [{ ...enUS, number: { ...enUS.number, primary: 10 } }, "/data/locale/number/primary"],
    [{ ...enUS, dateTime: [{ part: "pattern", pattern: "{1} {0}" }] }, "/data/locale/dateTime/0/part"],
    [{ ...enUS, date: { ...enUS.date, short: [{ part: "field", field: "era" }] } }, "/data/locale/date/short/0/field"],
    [
      { ...enUS, calendar: { ...enUS.calendar, months: enUS.calendar.months.slice(1) } },
      "/data/locale/calendar/months",
    ],
    [{ ...enUS, extra: true }, "/data/locale/extra"],
  ];
  for (const [locale, pointer] of broken) {
    expect(validate(locale), pointer).toBe(false);
    // The source's `result` schema refuses the record before the template expands.
    const result = await templateRunner().render(pkg, { ...scenarioFor("en-US"), data: { locale, orders } }, options);
    expect(result.ok, pointer).toBe(false);
    if (!result.ok) expect(result.errors[0]?.pointer, pointer).toStartWith(pointer);
  }
});

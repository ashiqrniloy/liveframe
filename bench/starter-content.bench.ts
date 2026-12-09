// The starter's content kinds at their bounds (plan 039 design, F12 budget): recorded, not gated. Production React is
// selected before React loads. The chart row is a server render of the whole surface, the React work a client frame
// also pays; layout and paint are the browser's, and the browser test draws the same chart at its bound.
import { strict as assert } from "node:assert";
import { chromium } from "playwright";
import { browserHost } from "../src/__tests__/fixtures/conformance-browser-host.ts";
import { metric, timed } from "./metrics.ts";
import { median } from "./stats.ts";

process.env.NODE_ENV = "production";
const { compileValidator } = await import("@arnilo/liveframe");
const { createRenderer } = await import("@arnilo/liveframe/react");
const { createElement } = await import("react");
const { renderToString } = await import("react-dom/server");
const { catalog, designSystem, implementations, styles, themes } = await import("../packages/starter/src/index.ts");
const { parseRichText } = await import("../packages/starter/src/rich-text.ts");
const { capabilities, dataTableNode, manifest, tree, uploadNode } = await import(
  "../packages/starter/src/__tests__/host.ts"
);

const text = Array.from(
  { length: 60 },
  (_, i) => `- item **${i}** with *emphasis*, \`code\` and a [link](https://example.com/${i})`,
)
  .join("\n")
  .slice(0, 4000);
assert(text.length === 4000, "formatted text at its bound");
for (let i = 0; i < 50; i++) parseRichText(text);
const parse = timed(() => parseRichText(text), 500);
metric("starter.richTextParse4000Ms", parse.wallMs);

const labels = Array.from({ length: 100 }, (_, i) => `d${i}`);
const series = Array.from({ length: 4 }, (_, n) => ({
  name: `s${n}`,
  values: labels.map((_, i) => Math.round(Math.sin(i / 7 + n) * 100)),
}));
const chart = tree("bench", { id: "root", kind: "chart", props: { label: "Bound", type: "bar", labels, series } });
const validator = compileValidator({ catalog, capabilities, manifest });
assert(validator.validateTree(chart).ok, "chart at its bound is valid");
const { Surface } = createRenderer({ catalog, implementations });
const [theme] = themes;
if (!theme) throw new Error("Missing theme");
const serverRender = (input: typeof chart) => () =>
  renderToString(
    createElement(Surface, { tree: input, validator, theme, designSystem, fallback: "Unavailable", onIntent() {} }),
  );
const draw = serverRender(chart);
assert((draw().match(/<rect /g) ?? []).length === 400, "every bar drawn");
for (let i = 0; i < 20; i++) draw();
const render = timed(draw, 100);
metric("starter.chart400RenderMs", render.wallMs);

// The server draws a `dataTable`'s header and no row: rows are read in the browser. Its bound is 64 columns.
const columns = Array.from({ length: 64 }, (_, i) => ({ key: `c${i}`, label: `Column ${i}`, sortable: i % 2 === 0 }));
const table = tree("bench", dataTableNode("root", { columns }));
assert(validator.validateTree(table).ok, "dataTable at its column bound is valid");
const drawTable = serverRender(table);
assert((drawTable().match(/role="columnheader"/g) ?? []).length === 65, "every column and the selection column drawn");
for (let i = 0; i < 20; i++) drawTable();
const tableRender = timed(drawTable, 100);
metric("starter.dataTable64ColumnsRenderMs", tableRender.wallMs);

const controls = tree("bench", {
  id: "root",
  kind: "stack",
  props: {},
  children: [
    { id: "root/meter", kind: "meter", props: { label: "Storage", value: 70, low: 20, high: 80, optimum: 10 } },
    uploadNode("root/upload"),
  ],
});
assert(validator.validateTree(controls).ok, "meter and upload are valid");
const drawControls = serverRender(controls);
for (let i = 0; i < 20; i++) drawControls();
const controlsRender = timed(drawControls, 200);
metric("starter.meterUploadRenderMs", controlsRender.wallMs);

console.log(`richText: parse ${text.length} characters: ${parse.wallMs.toFixed(3)} ms`);
console.log(`chart: 4 × 100 bars, production server render: ${render.wallMs.toFixed(3)} ms (frame 16 ms)`);
console.log(`dataTable: 64 columns, production server render: ${tableRender.wallMs.toFixed(3)} ms (frame 16 ms)`);
console.log(`meter and upload: production server render: ${controlsRender.wallMs.toFixed(3)} ms`);

// Mount of the starter's largest Task-8 fixture in Chromium (production build), DOM beside React: recorded, not gated.
const largest = tree("bench", {
  id: "root",
  kind: "stack",
  props: {},
  children: [
    { id: "root/rich", kind: "richText", props: { text } },
    { id: "root/chart", kind: "chart", props: { label: "Bound", type: "bar", labels, series } },
    { id: "root/meter", kind: "meter", props: { label: "Storage", value: 70, low: 20, high: 80, optimum: 10 } },
    uploadNode("root/upload"),
  ],
});
assert(validator.validateTree(largest).ok, "largest Task-8 fixture is valid");
const sheets = Object.values(styles()).join("\n");
const server = await browserHost(new URL("./starter-content-client.tsx", import.meta.url).pathname, sheets, true);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.starterContentBench);
  const measureFixture = async (label: string, key: string, input: typeof largest) => {
    const serialized = JSON.stringify(input);
    const samples = { react: [] as number[], dom: [] as number[] };
    for (let round = 0; round < 3; round++)
      for (const adapter of ["react", "dom"] as const) {
        const result = await page.evaluate(([which, json]) => window.starterContentBench.measure(which, json, 10), [
          adapter,
          serialized,
        ] as const);
        if (round > 0) samples[adapter].push(...result);
      }
    assert.equal(errors.length, 0, errors.join("\n"));
    const reactMount = median(samples.react);
    const domMount = median(samples.dom);
    metric(`starter.${key}.reactMs`, reactMount);
    metric(`starter.${key}.domMs`, domMount);
    console.log(
      `${label} (chromium production): react ${reactMount.toFixed(3)} ms → dom ${domMount.toFixed(3)} ms (×${(domMount / reactMount).toFixed(2)})`,
    );
  };
  await measureFixture("largest fixture mount", "mount", largest);
  await measureFixture("dataTable 64-column mount", "dataTable64Mount", table);
} finally {
  await browser.close();
  await server.stop(true);
}

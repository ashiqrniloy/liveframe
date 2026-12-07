import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import type { Intent, Json, UiNode } from "@arnilo/liveframe";
import type { Browser, Page } from "playwright";
import { browserName, launchBrowser } from "../../../../src/__tests__/fixtures/browser.ts";
import { styles } from "../styles.ts";
import { dataTableNode, tree } from "./host.ts";

// `dataTable` in a real engine: it pages a long collection with no intent, sorts with one, keeps column widths through
// the app, and is a grid with row selection.
let server: Bun.Server<undefined>;
let browser: Browser;
let page: Page;
beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [fileURLToPath(new URL("./data-table-client.tsx", import.meta.url))],
    target: "browser",
    conditions: ["liveframe:source"],
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
  });
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Data table page build failed");
  const sheets = Object.values(styles()).join("\n");
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Tables</title><style>${sheets}</style></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 60000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});
beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.tables);
});

// The view state crosses as JSON text: Playwright's serializable-argument type cannot expand `Json`.
const show = (node: UiNode, count: number, viewState: Record<string, Json> = {}) =>
  page.evaluate(({ json, count, saved }) => window.tables.mount(json, count, JSON.parse(saved)), {
    json: JSON.stringify(tree("tables", { id: "root", kind: "stack", props: {}, children: [node] })),
    count,
    saved: JSON.stringify(viewState),
  });
const record = () =>
  page.evaluate(() => window.tables.record) as Promise<{
    intents: Intent[];
    reads: number;
    saved: Record<string, Json>;
  }>;
const viewport = () => page.locator(".lf_dataTable_default_viewport");
const bodyRows = () => page.locator("tbody > tr");

test(`data_table_scrolls_a_long_source_without_an_intent (${browserName})`, async () => {
  await show(dataTableNode("root/rows"), 100000);
  await page.getByRole("row").filter({ hasText: "Row 0" }).first().waitFor();
  // Scroll in steps, as a user does: each step reads on only when the visible rows near the end of what is loaded.
  for (let i = 0; i < 40; i++) {
    await viewport().evaluate((element) => {
      element.scrollTop += element.clientHeight * 3;
    });
    await page.waitForTimeout(16);
  }
  // The slice follows the scroll on the next frame.
  await page.waitForFunction(() => /Row \d{4}/.test(document.querySelector("tbody > tr")?.textContent ?? ""));
  const reached = await page.evaluate(() => {
    const element = document.querySelector(".lf_dataTable_default_viewport");
    const rows = [...document.querySelectorAll("tbody > tr")];
    const box = element?.getBoundingClientRect();
    const visible = rows.find((row) => {
      const r = row.getBoundingClientRect();
      return box && r.bottom > box.top + 40 && r.top < box.bottom;
    });
    return visible?.textContent ?? "";
  });
  const index = Number(/Row (\d+)/.exec(reached)?.[1]);
  expect(index).toBeGreaterThan(1000);
  // Only the slice near the viewport is drawn, and it starts at an even index for the stripes.
  expect(await bodyRows().count()).toBeLessThan(120);
  const first = Number(/Row (\d+)/.exec((await bodyRows().first().textContent()) ?? "")?.[1]);
  expect(first % 2).toBe(0);
  const { intents, reads } = await record();
  expect(intents).toEqual([]);
  expect(reads).toBeGreaterThan(10);
}, 60000);

test(`data_table_sort_change_raises_one_intent (${browserName})`, async () => {
  await show(dataTableNode("root/rows"), 50);
  await page.getByRole("row").filter({ hasText: "Row 0" }).first().waitFor();
  await page.getByRole("columnheader", { name: "Title" }).click();
  expect((await record()).intents).toEqual([
    { type: "setState", key: "sort", value: { column: "title", direction: "ascending" } },
  ]);
  // A column the definition does not mark sortable raises nothing.
  await page.getByRole("columnheader", { name: "Owner" }).click();
  expect((await record()).intents).toHaveLength(1);
}, 60000);

test(`data_table_resized_column_survives_a_reload (${browserName})`, async () => {
  await show(dataTableNode("root/rows"), 50);
  const title = page.getByRole("columnheader", { name: "Title" });
  const before = (await title.boundingBox())?.width ?? 0;
  const box = await page.locator(".lf_dataTable_default_resizer").first().boundingBox();
  if (!box) throw new Error("Missing the column resizer");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const { saved, intents } = await record();
  const widths = (saved["root/rows"] as { widths: number[] } | undefined)?.widths;
  expect(widths?.[0]).toBeGreaterThan(before + 40);
  // View state is the app's to keep: it never reaches the host.
  expect(intents).toEqual([]);

  await page.evaluate(() => window.tables.unmount());
  await show(dataTableNode("root/rows"), 50, saved);
  expect(Math.round((await title.boundingBox())?.width ?? 0)).toBe(widths?.[0] ?? -1);
}, 60000);

test(`data_table_has_grid_focus_and_row_selection (${browserName})`, async () => {
  await show(dataTableNode("root/rows"), 50);
  await page.getByRole("row").filter({ hasText: "Row 0" }).first().waitFor();
  const grid = page.getByRole("grid", { name: "Tasks" });
  expect(await grid.getAttribute("aria-multiselectable")).toBe("true");
  const snapshot = await grid.ariaSnapshot();
  // The first column heads each row; the resizers are sliders a keyboard user can move.
  expect(snapshot).toContain('checkbox "Select All"');
  expect(snapshot).toContain('slider "Resizer Title"');
  expect(snapshot).toContain('rowheader "Row 0"');
  expect(snapshot).toContain('checkbox "Select Row 0"');
  // Arrow keys move through the rows, and Space selects the focused one.
  await grid.focus();
  await page.keyboard.press("ArrowDown");
  const focused = page.locator("tbody > tr:focus, tbody > tr:has(:focus)");
  expect(await focused.textContent()).toContain("Row 1");
  await page.keyboard.press("Space");
  expect(await focused.getAttribute("aria-selected")).toBe("true");
  // The selection is written to local state, which stays in the surface (the bulk-action conformance case sends it).
  expect((await record()).intents).toEqual([]);
  expect(await page.locator("tbody > tr[aria-selected=true]").count()).toBe(1);
}, 60000);

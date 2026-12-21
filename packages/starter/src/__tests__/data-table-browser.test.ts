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
// The hook loads a page, so it gets the page's own wait rather than bun's 5 s hook default: the first load in WebKit
// took longer than 5 s on a loaded CI runner (plan 056 Task 2, run 50736319256).
beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.tables);
}, 20000);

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
  // A step waits two frames, not a fixed 16 ms: the table reads on from the frame's `scroll` event, so steps faster
  // than the frames merge into one scroll that stops at the end of what is loaded. With fixed steps, the row never
  // passed 999 on loaded CI runners (WebKit and macOS Chromium, plan 056 Task 2).
  const drawn = await viewport().evaluate(async (element) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 400; i++) {
      element.scrollTop += element.clientHeight * 3;
      await frame();
      // The slice follows the scroll on the next frame.
      if (/Row \d{4}/.test(element.querySelector("tbody > tr")?.textContent ?? "")) return true;
    }
    return false;
  });
  expect(drawn).toBe(true);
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

// LF-37's acceptance: a collection far past the tree's 5,000-node bound, read a page at a time by the app's fetcher.
test(`million_row_source_scrolls_without_a_host_intent (${browserName})`, async () => {
  await show(dataTableNode("root/rows"), 1_000_000);
  await page.getByRole("row").filter({ hasText: "Row 0" }).first().waitFor();
  // Scroll to the end of what is loaded, frame after frame, until a row past 10,000 is drawn: the hundredth page.
  const last = await viewport().evaluate(async (element) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 2000; i++) {
      element.scrollTop = element.scrollHeight;
      await frame();
      const text = element.querySelector("tbody > tr:last-child")?.textContent ?? "";
      if (Number(/Row (\d+)/.exec(text)?.[1]) > 10000) return text;
    }
    return "";
  });
  expect(Number(/Row (\d+)/.exec(last)?.[1])).toBeGreaterThan(10000);
  expect(await bodyRows().count()).toBeLessThan(120);
  const { intents, reads } = await record();
  // Every page was the app's fetcher's, none an intent; and the table read on only as it scrolled.
  expect(intents).toEqual([]);
  expect(reads).toBeGreaterThanOrEqual(100);
  expect(reads).toBeLessThan(110);
}, 120000);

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

// Select-all is "every row except these": rows drawn later, from pages not read when the user selected, are selected
// too, and clearing one of them excludes only it.
test(`data_table_select_all_holds_across_a_scroll (${browserName})`, async () => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await show(dataTableNode("root/rows"), 1000);
  await page.getByRole("row").filter({ hasText: "Row 0" }).first().waitFor();
  await page.locator("thead .lf_dataTable_default_check").click();
  const row = (title: string) =>
    page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: title, exact: true }) });
  for (let i = 0; i < 40 && !(await row("Row 151").count()); i++) {
    await viewport().evaluate((element) => {
      element.scrollTop += element.clientHeight;
    });
    await page.waitForTimeout(50);
  }
  expect(await row("Row 151").getAttribute("aria-selected")).toBe("true");
  // React Aria cancels a press its scroll container scrolls under, and WebKit delivers the click's own scroll late:
  // bring the row into view and let the scroll settle first.
  for (const title of ["Row 150", "Row 151"]) {
    const check = row(title).locator(".lf_dataTable_default_check");
    await check.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await check.click();
  }
  // A click resolves before React commits the selection; wait for it, so a loaded host reads the committed row.
  await row("Row 151").and(page.locator('[aria-selected="false"]')).waitFor({ timeout: 10000 });
  expect(await row("Row 150").getAttribute("aria-selected")).toBe("false");
  expect(await row("Row 152").getAttribute("aria-selected")).toBe("true");
  expect(errors).toEqual([]);
  expect(await page.getByRole("grid", { name: "Tasks" }).count()).toBe(1);
}, 60000);

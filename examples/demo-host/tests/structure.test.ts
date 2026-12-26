import { afterAll, beforeAll, expect, test } from "bun:test";
import { type Browser, chromium } from "playwright";
import { comparePage, compareSheets, type Difference } from "../../../proof/scripts/compare-sheets.ts";
import { startHost } from "../server.ts";
import { readWidget } from "../widgets/draft.ts";
import { cleanup, client, type Host, hello, tempDir } from "./host.ts";
import { after, before, demoSubject } from "./structure-subject.ts";

let dir: string;
let host: Host;
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await host?.stop();
  await cleanup(dir);
});

/** A ghost button's text starts where the line does; the old rule said `left`, the same in left-to-right text. */
const unexpected = (found: readonly Difference[]) =>
  found.filter(({ property, before, after }) => !(property === "text-align" && before === "left" && after === "start"));

test("demo_structure_draws_the_same_boxes", async () => {
  const subject = demoSubject();
  const { found } = await compareSheets(browser, { ...subject, after: [subject.after] });
  expect(unexpected(found[0] ?? [])).toEqual([]);
}, 120_000);

// The old CSS had no state rule, so a state of the outer surface that reaches a surface in its slot is a difference.
test("demo_nested_surfaces_keep_their_structure", async () => {
  const api = client(host);
  expect((await api.install(await hello())).status).toBe(201);
  const put = async (id: string, slot: string, widget: string, params = {}) => {
    const response = await fetch(new URL(`/placements/${id}`, host.url), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot, widget: { id: widget, version: "1.0.0" }, params }),
    });
    expect(response.status).toBe(200);
  };
  for (const name of ["top", "main", "side"]) await put(name, `home.${name}`, "hello", { name });
  for (const layout of ["layout-stacked", "layout-columns"]) {
    const files = new URL(`../widgets/${layout}/`, import.meta.url).pathname;
    expect((await api.install(await readWidget(files))).status).toBe(201);
    await put("page", "page", layout);
    const page = await browser.newPage();
    try {
      await page.goto(new URL("/?layout=page", host.url).href);
      await page.waitForSelector("html[data-ready='true']", { timeout: 15_000 });
      expect(await page.locator("[data-lf-ds] [data-lf-ds] h2").count()).toBe(3);
      const { slots, found } = await comparePage(
        page,
        before,
        after,
        'link[href="/styles/structure.css"],link[href="/styles/primitives.css"]',
      );
      expect(slots).toBeGreaterThan(10);
      expect(unexpected(found)).toEqual([]);
    } finally {
      await page.close();
    }
  }
}, 120_000);

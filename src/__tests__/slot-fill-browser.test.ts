// Slotted surfaces in the browser (spec §11; plan 053 Task 4), in `/react` (hydrated from server markup) and `/dom`:
// intents stay with the surface that raised them, and focus continuity never crosses a slot boundary.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { renderToString } from "react-dom/server";
import { launchBrowser } from "./fixtures/browser.ts";
import { Page as LayoutPage, layoutTree, SLOTS, slottedTree } from "./fixtures/slot-layout.tsx";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/slot-client.tsx", import.meta.url).pathname],
    target: "browser",
    conditions: ["liveframe:source"],
  });
  if (!build.success) throw new AggregateError(build.logs);
  const bundle = await build.outputs[0]?.text();
  if (!bundle) throw new Error("Missing bundle");
  const slots = Object.fromEntries(SLOTS.map((name) => [name, slottedTree(name)]));
  const markup = renderToString(LayoutPage({ layout: layoutTree(1, { button: true }), slots, record: () => {} }));
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Slots</title></head><body><div id="react">${markup}</div><div id="dom"></div><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

async function withPage(run: (page: Page) => Promise<void>): Promise<void> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => {
      window.slotTest.hydrate();
      window.slotTest.mountDom();
    });
    await run(page);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}

const adapters = ["#react", "#dom"] as const;

test("server_rendered_layout_hydrates_with_its_slots", async () => {
  await withPage(async (page) => {
    for (const name of SLOTS) await page.locator(`#react [data-slot="${name}"] button`).waitFor();
    expect(await page.evaluate(() => window.slotTest.recoverable())).toEqual([]);
    // Hydrated, so the slotted surface answers a press.
    await page.locator('#react [data-slot="aside"] button').click();
    expect(await page.evaluate(() => window.slotTest.records())).toEqual([
      { surface: "aside", nodeId: "root/press", surfaceId: "slot-aside" },
    ]);
  });
});

test("intent_in_a_slotted_surface_never_reaches_the_layout", async () => {
  await withPage(async (page) => {
    for (const adapter of adapters) {
      await page.evaluate(() => window.slotTest.records());
      for (const name of SLOTS) await page.locator(`${adapter} [data-slot="${name}"] button`).click();
      await page.locator(`${adapter} button`, { hasText: "Outer" }).click();
      expect(await page.evaluate(() => window.slotTest.records())).toEqual([
        ...SLOTS.map((name) => ({ surface: name, nodeId: "root/press", surfaceId: `slot-${name}` })),
        { surface: "layout", nodeId: "root/outer", surfaceId: "layout" },
      ]);
    }
  });
});

test("focus_continuity_ignores_a_nested_surface", async () => {
  await withPage(async (page) => {
    for (const adapter of adapters) {
      const update = (revision: number) =>
        page.evaluate(
          ({ adapter, revision }) => {
            const tree = window.slotTest.layoutTree(revision);
            if (adapter === "#react") window.slotTest.render(tree);
            else window.slotTest.updateDom(tree);
          },
          { adapter, revision },
        );
      // The layout removes its focused button: the next tabbable in document order is a slotted surface's button,
      // which is not the layout's to take, so focus falls back to the layout's wrapper.
      await page.locator(`${adapter} button`, { hasText: "Outer" }).focus();
      await update(2);
      await page.waitForFunction((adapter) => !document.querySelector(`${adapter} button[id$=":root/outer"]`), adapter);
      expect(
        await page.evaluate(
          (adapter) => document.activeElement === document.querySelector(adapter)?.firstElementChild,
          adapter,
        ),
      ).toBe(true);
      // The reverse: a slotted surface removes its focused button and keeps focus inside itself.
      await page.locator(`${adapter} [data-slot="main"] button`).focus();
      await page.evaluate(
        ({ adapter }) => {
          const tree = window.slotTest.slottedTree("main", 2, { button: false });
          if (adapter === "#react") window.slotTest.render(window.slotTest.layoutTree(2), { main: tree });
          else window.slotTest.updateDomSlot("main", tree);
        },
        { adapter },
      );
      await page.waitForFunction((adapter) => !document.querySelector(`${adapter} [data-slot="main"] button`), adapter);
      expect(
        await page.evaluate(
          (adapter) => document.activeElement === document.querySelector(`${adapter} [data-slot="main"] [data-lf-ds]`),
          adapter,
        ),
      ).toBe(true);
    }
  });
});

test("dom_new_filler_draws_only_the_slot_nodes_again", async () => {
  await withPage(async (page) => {
    expect(await page.evaluate(() => window.slotTest.refillDom())).toBe(3);
    // The app's filler returned the holders it keeps, so the slotted surfaces stay mounted.
    expect(await page.evaluate(() => document.querySelector('#dom [data-slot="main"] button')?.textContent)).toBe(
      "Press main",
    );
  });
});

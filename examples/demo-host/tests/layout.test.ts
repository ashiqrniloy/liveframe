import { afterAll, beforeAll, expect, test } from "bun:test";
import { slotNames } from "@arnilo/liveframe";
import { type Browser, chromium } from "playwright";
import { catalog } from "../app.ts";
import { startHost } from "../server.ts";
import { readWidget } from "../widgets/draft.ts";
import { cleanup, client, type Host, hello, tempDir } from "./host.ts";

// A page layout is a widget (spec §5, §11): its tree names slots and nothing else, the host fills each slot with the
// placements it maps there, and replacing the layout is a placement write, with no restart and no rebuild.
let dir: string;
let host: Host;
let api: ReturnType<typeof client>;
let browser: Browser | undefined;
const dirOf = (name: string) => new URL(`../widgets/${name}/`, import.meta.url).pathname;
const put = (id: string, body: unknown) =>
  fetch(new URL(`/placements/${id}`, host.url), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const layout = (id: string) => ({ slot: "page", widget: { id, version: "1.0.0" }, params: {} });
const greeting = (slot: string, name: string, order?: number) => ({
  slot,
  widget: { id: "hello", version: "1.0.0" },
  params: { name },
  ...(order === undefined ? {} : { order }),
});

beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  api = client(host);
  expect((await api.install(await hello())).status).toBe(201);
  for (const name of ["layout-stacked", "layout-columns"])
    expect((await api.install(await readWidget(dirOf(name)))).status).toBe(201);
  expect((await put("page", layout("layout-stacked"))).status).toBe(200);
  expect((await put("top", greeting("home.top", "Top"))).status).toBe(200);
  expect((await put("main", greeting("home.main", "Main"))).status).toBe(200);
  // Two placements in one slot draw by `(order ?? 0, id)`: `side-b` comes first.
  expect((await put("side-a", greeting("home.side", "Side A", 2))).status).toBe(200);
  expect((await put("side-b", greeting("home.side", "Side B", 1))).status).toBe(200);
});
afterAll(async () => {
  await browser?.close();
  await host.stop();
  await cleanup(dir);
});

/** The headings in page order, with the slot each one sits in. */
async function arrangement(page: import("playwright").Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("#app h2")].map((heading) => [
      heading.closest("[data-region]")?.getAttribute("data-region") ?? "",
      heading.textContent ?? "",
    ]),
  );
}

test("a_layout_widget_names_slots_only", async () => {
  // The host lists a layout's slots from its tree, without drawing it.
  expect(slotNames((await api.surface("page")).tree, catalog)).toEqual(["top", "main", "side"]);
  expect((await put("bad", { ...greeting("home.main", "Bad"), order: -1 })).status).toBe(422);
});

test("replacing_the_layout_package_rearranges_the_page", async () => {
  browser ??= await chromium.launch();
  const page = await browser.newPage();
  try {
    await page.goto(new URL("/?layout=page", host.url).href);
    await page.waitForSelector("html[data-ready='true']", { timeout: 15000 });
    expect(await arrangement(page)).toEqual([
      ["top", "Hello, Top"],
      ["main", "Hello, Main"],
      ["side", "Hello, Side B"],
      ["side", "Hello, Side A"],
    ]);
    // Each slotted surface is its own: a press in `main` changes only `main`'s state.
    const main = page.locator('[data-region="main"]');
    await main.getByRole("button", { name: "Press" }).click();
    await main.getByText("Pressed 1 times").waitFor({ timeout: 15000 });
    expect(await page.getByText("Pressed 1 times").count()).toBe(1);

    // A placement write moves the page to the second layout: same server, same bundle.
    expect((await put("page", layout("layout-columns"))).status).toBe(200);
    await page.reload();
    await page.waitForSelector("html[data-ready='true']", { timeout: 15000 });
    expect(await arrangement(page)).toEqual([
      ["top", "Hello, Top"],
      ["side", "Hello, Side B"],
      ["side", "Hello, Side A"],
      ["main", "Hello, Main"],
    ]);
    // Widget state is stored, so it survives the move.
    expect(await page.locator('[data-region="main"]').getByText("Pressed 1 times").count()).toBe(1);
  } finally {
    await page.close();
  }
}, 60000);

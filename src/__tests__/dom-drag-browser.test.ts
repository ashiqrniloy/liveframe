// The drag, drop and reorder helpers (spec §11), shared by `/react` and `/dom`: the keyboard model with its
// announcements, a pointer drag with one intent at the drop, targets kept per surface, Escape, and a scan that the
// helpers style nothing but the transform and `touch-action` (law 3).
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { launchBrowser } from "./fixtures/browser.ts";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let page: Page;

async function open(search = "") {
  page = await browser.newPage();
  await page.goto(server.url.href + search);
  await page.waitForFunction(() => !!window.dragTest);
}
beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/dom-drag-client.ts", import.meta.url).pathname],
    target: "browser",
    conditions: ["liveframe:source"],
  });
  if (!build.success) throw new AggregateError(build.logs);
  const bundle = await build.outputs[0]?.text();
  if (!bundle) throw new Error("Missing bundle");
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Drag</title></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

const take = () => page.evaluate(() => window.dragTest.take());
const state = () => page.evaluate(() => window.dragTest.state());
const keys = async (...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key);
};
/** The centre of the element with `id`. */
async function centre(id: string) {
  const box = await page.locator(`[id="${id}"]`).boundingBox();
  if (!box) throw new Error(`No box: ${id}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, bottom: box.y + box.height };
}
async function drag(from: string, to: { x: number; y: number }, beforeUp?: () => Promise<void>) {
  const start = await centre(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 8, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await beforeUp?.();
  await page.mouse.up();
}

test("keyboard_reorder_is_announced_and_keeps_focus_on_the_moved_item", async () => {
  await open();
  await page.locator('[id="p:root/list/a"]').focus();
  await keys("Space", "ArrowDown");
  const moving = await state();
  expect(moving.lifted).toEqual(["p:root/list/a"]);
  // a takes b's slot and b takes a's: each moves by transform only.
  expect(moving.transforms.slice(0, 3).map(Boolean)).toEqual([true, true, false]);
  await keys("ArrowDown", "ArrowDown", "Space");
  expect(await take()).toEqual({
    raised: [{ node: "p:root/list", event: "onReorder", value: { moved: "a", before: "" } }],
    // The last ArrowDown is at the end already, so it says nothing.
    spoken: ["lifted a", "a before c", "a before end", "dropped"],
    clicks: [],
  });
  const after = await state();
  expect(after.focused).toBe("p:root/list/a");
  expect(after.lifted).toEqual([]);
  expect(after.transforms).toEqual(["", "", "", ""]);
  // Escape restores the order and sends nothing; so does a drop where the item started.
  await keys("Space", "ArrowDown", "Escape", "Space", "Space");
  expect(await take()).toEqual({
    raised: [],
    spoken: ["lifted a", "a before c", "cancelled", "lifted a", "cancelled"],
    clicks: [],
  });
  expect((await state()).transforms).toEqual(["", "", "", ""]);
});

test("pointer_reorder_sends_one_intent_at_the_drop_and_keeps_clicks", async () => {
  await open();
  expect((await state()).touch).toEqual(["none", "none", "none", "none"]);
  const c = await centre("p:root/list/c");
  await drag("p:root/list/a", { x: c.x, y: c.bottom - 2 }, async () => {
    // Nothing is sent while the pointer moves.
    expect((await take()).raised).toEqual([]);
  });
  const sent = await take();
  expect(sent.raised).toEqual([{ node: "p:root/list", event: "onReorder", value: { moved: "a", before: "" } }]);
  // The click that ends a drag is the drag's; a press that does not move is still a click.
  expect(sent.clicks).toEqual([]);
  await page.locator('[id="p:root/list/b"]').click();
  expect((await take()).clicks).toEqual(["b"]);
});

test("drag_source_reaches_only_accepting_targets_of_its_own_surface", async () => {
  await open();
  // Keyboard: the only target that accepts a task in surface p is its bin.
  await page.locator('[id="p:root/card"]').focus();
  await keys("Space", "ArrowDown");
  expect((await state()).over).toEqual(["p:root/bin"]);
  await keys("ArrowDown", "ArrowUp", "Space");
  expect(await take()).toEqual({
    raised: [{ node: "p:root/bin", event: "onDrop", value: "t1" }],
    spoken: ["lifted t1", "over p:root/bin", "dropped"],
    clicks: [],
  });
  // Pointer: the other surface's bin and p's note target are never over; a drop there sends nothing.
  for (const id of ["q:root/bin", "p:root/notes"]) {
    await drag("p:root/card", await centre(id));
    expect((await take()).raised).toEqual([]);
  }
  await drag("p:root/card", await centre("p:root/bin"));
  expect((await take()).raised).toEqual([{ node: "p:root/bin", event: "onDrop", value: "t1" }]);
  const after = await state();
  expect(after.over).toEqual([]);
  expect(after.transforms[3]).toBe("");
});

test("drag_and_drop_inside_a_shadow_root_stay_in_its_surface", async () => {
  // Surface p draws in a shadow root, q in another, r in the light DOM (plan 052 Task 6).
  await open("?shadow");
  await page.locator('[id="p:root/list/a"]').focus();
  await keys("Space", "ArrowDown", "Space");
  expect((await take()).raised).toEqual([
    { node: "p:root/list", event: "onReorder", value: { moved: "a", before: "c" } },
  ]);
  expect((await state()).focused).toBe("p:root/list/a");
  // Only p's bin takes p's card, by keyboard or pointer; a target of another surface, shadowed or not, never does.
  await page.locator('[id="p:root/card"]').focus();
  await keys("Space", "ArrowDown");
  expect((await state()).over).toEqual(["p:root/bin"]);
  await keys("ArrowDown", "Escape");
  for (const id of ["q:root/bin", "r:root/bin"]) {
    await drag("p:root/card", await centre(id));
    expect((await take()).raised).toEqual([]);
  }
  await drag("p:root/card", await centre("p:root/bin"));
  expect((await take()).raised).toEqual([{ node: "p:root/bin", event: "onDrop", value: "t1" }]);
  expect((await state()).over).toEqual([]);
});

test("escape_cancels_a_pointer_drag", async () => {
  await open();
  await page.locator('[id="p:root/card"]').focus();
  await drag("p:root/card", await centre("p:root/bin"), async () => {
    expect((await state()).over).toEqual(["p:root/bin"]);
    await page.keyboard.press("Escape");
  });
  expect((await take()).raised).toEqual([]);
  expect((await state()).lifted).toEqual([]);
});

test("disposed_helpers_listen_to_nothing_and_restore_touch_action", async () => {
  await open();
  await page.evaluate(() => window.dragTest.dispose());
  expect((await state()).touch).toEqual(["", "", "", ""]);
  await page.locator('[id="p:root/list/a"]').focus();
  await keys("Space", "ArrowDown", "Space");
  await page.locator('[id="p:root/card"]').focus();
  await keys("Space", "ArrowDown", "Space");
  expect((await take()).raised).toEqual([]);
});

test("drag_helpers_set_no_style_beyond_transform_and_touch_action", async () => {
  const source = await Bun.file(new URL("../dom/drag.ts", import.meta.url)).text();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(source);
  const styled = [...code.matchAll(/\.style\.([A-Za-z]+)/g)].map((match) => match[1]);
  expect(new Set(styled)).toEqual(new Set(["transform", "touchAction"]));
  expect(code).not.toMatch(/setProperty|cssText|className|classList|\.style\s*=/);
});

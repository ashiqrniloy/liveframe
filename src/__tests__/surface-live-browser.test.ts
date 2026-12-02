// The surface's live regions and portal breakpoints (plan 048 Task 11, design A.1–A.6 and P.1–P.7), through both
// adapters, in the engine LIVEFRAME_BROWSER names. The queue's bounds and drops are unit-tested in
// `surface-announce.test.ts`; these prove what reaches the page.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import type { UiNode, UiTree } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
// The host sizes the wrapper; `#app > :first-child` is the wrapper in both adapters.
const html = `<!doctype html><html lang="en"><head><title>Live tests</title><style>
  #app > :first-child { width: var(--surface-width, 400px) }
  [data-node="root/dialog/nest"] { width: 300px }
</style></head><body><div id="app"></div><script type="module" src="/client.js"></script></body></html>`;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/surface-live-client.tsx", import.meta.url).pathname],
    target: "browser",
  });
  if (!build.success) throw new AggregateError(build.logs);
  const bundle = await build.outputs[0]?.text();
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(html, { headers: { "Content-Type": "text/html" } }),
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

const adapters = ["dom", "react"] as const;
/** 4px below `bp.sm`, 12px from it and 32px from `bp.md` (384px and 720px in the certified system). */
const padding = { base: "space.1", "bp.sm": "space.3", "bp.md": "space.6" };
const box = (id: string, style: UiNode["style"] = {}, children?: UiNode[]): UiNode => ({
  id,
  kind: "box",
  props: {},
  style,
  ...(children ? { children } : {}),
});
function tree(open: boolean): UiTree {
  return {
    format: "liveframe/1",
    catalogId: "proof.ui@1",
    surfaceId: "live",
    revision: 1,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        box("root/pad", { padding }),
        {
          id: "root/dialog",
          kind: "dialog",
          props: { label: "Dialog", open },
          children: [
            box("root/dialog/pad", { padding }),
            box("root/dialog/nest", { container: "inline" }, [box("root/dialog/nest/inner", { padding })]),
          ],
        },
      ],
    },
  };
}

async function page(adapter: (typeof adapters)[number], open = false): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.live);
  // The tree crosses as JSON; its type is too deep for Playwright's serializable check.
  const json = JSON.stringify(tree(open));
  await page.evaluate(({ adapter, json }) => window.live.mount(adapter, JSON.parse(json)), { adapter, json });
  return page;
}
const paddingOf = (page: Page, id: string) =>
  page.locator(`[data-node="${id}"]`).evaluate((element) => getComputedStyle(element).paddingTop);
const resize = (page: Page, width: number) =>
  page.evaluate((width) => document.documentElement.style.setProperty("--surface-width", `${width}px`), width);
/** Two frames: the observation is delivered, then the attribute's restyle is visible. */
const frames = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** Records every text the polite and assertive regions hold, in order. */
async function listen(page: Page) {
  await page.waitForFunction(() => document.querySelectorAll("[data-lf-portal] > [data-lf-live]").length === 2);
  await page.evaluate(() => {
    const w = window as unknown as { heard: [string, string][] };
    w.heard = [];
    for (const region of document.querySelectorAll("[data-lf-live]"))
      new MutationObserver(() =>
        w.heard.push([region.getAttribute("aria-live") ?? "", region.textContent ?? ""]),
      ).observe(region, { childList: true, characterData: true, subtree: true });
  });
}
const heard = (page: Page) =>
  page.evaluate(() => (window as unknown as { heard: [string, string][] }).heard.filter(([, text]) => text));

test("announcement_reaches_the_live_region_in_order_and_repeats_speak_again", async () => {
  for (const adapter of adapters) {
    const p = await page(adapter);
    await listen(p);
    // The regions are the portal's first children, atomic and empty.
    expect(
      await p.evaluate(() =>
        [...(document.querySelector("[data-lf-portal]")?.children ?? [])]
          .slice(0, 2)
          .map((region) => [region.getAttribute("aria-live"), region.getAttribute("aria-atomic"), region.textContent]),
      ),
    ).toEqual([
      ["polite", "true", ""],
      ["assertive", "true", ""],
    ]);
    await p.evaluate(() => {
      window.live.announce("root", "Saved");
      window.live.announce("root", "Saved");
      window.live.announce("root", "Connection lost", "assertive");
    });
    await p.waitForFunction(
      () => (window as unknown as { heard: [string, string][] }).heard.filter(([, text]) => text).length === 3,
    );
    expect(await heard(p)).toEqual([
      ["polite", "Saved"],
      ["polite", "Saved"],
      ["assertive", "Connection lost"],
    ]);
    // Each message is cleared before the next, so the repeat was a change a screen reader speaks.
    const all = await p.evaluate(() => (window as unknown as { heard: [string, string][] }).heard);
    expect(all.slice(0, 3)).toEqual([
      ["polite", "Saved"],
      ["polite", ""],
      ["polite", "Saved"],
    ]);
    await p.close();
  }
}, 30000);

test("announcement_text_is_never_parsed_as_markup", async () => {
  for (const adapter of adapters) {
    const p = await page(adapter);
    await listen(p);
    const markup = '<img src="x" onerror="window.pwned = true"><b>bold</b>';
    await p.evaluate((markup) => window.live.announce("root", markup), markup);
    await p.waitForFunction(() => document.querySelector('[aria-live="polite"]')?.textContent);
    expect(
      await p.evaluate(() => {
        const region = document.querySelector('[aria-live="polite"]');
        return { text: region?.textContent, elements: region?.childElementCount, pwned: "pwned" in window };
      }),
    ).toEqual({ text: markup, elements: 0, pwned: false });
    await p.close();
  }
}, 30000);

test("announcement_is_spoken_while_a_modal_is_open", async () => {
  for (const adapter of adapters) {
    const p = await page(adapter, true);
    await listen(p);
    // The modal inerted the wrapper; the regions beside it in the portal stay audible.
    expect(
      await p.evaluate(() => ({
        wrapper: (document.querySelector("#app > :first-child") as HTMLElement).inert,
        regions: [...document.querySelectorAll("[data-lf-live]")].map((region) => region.closest("[inert]") === null),
      })),
    ).toEqual({ wrapper: true, regions: [true, true] });
    await p.evaluate(() => window.live.announce("root", "Dialog opened"));
    await p.waitForFunction(
      () => (window as unknown as { heard: [string, string][] }).heard.filter(([, text]) => text).length === 1,
    );
    expect(await heard(p)).toEqual([["polite", "Dialog opened"]]);
    await p.close();
  }
}, 30000);

test("overlay_responsive_values_follow_the_surface", async () => {
  for (const adapter of adapters) {
    // A 400px surface in a 1,400px viewport: the overlay draws the `bp.sm` value, as the surface does. Before 0.5.0
    // the portal was its own viewport-wide query container and drew the `bp.md` value.
    const p = await page(adapter);
    await frames(p);
    expect(await p.evaluate(() => document.querySelector("[data-lf-portal]")?.getAttribute("data-lf-bp"))).toBe(
      "bp.sm",
    );
    expect([await paddingOf(p, "root/pad"), await paddingOf(p, "root/dialog/pad")]).toEqual(["12px", "12px"]);
    for (const [width, expected] of [
      [800, "32px"],
      [300, "4px"],
      [500, "12px"],
    ] as const) {
      await resize(p, width);
      await frames(p);
      expect([await paddingOf(p, "root/pad"), await paddingOf(p, "root/dialog/pad")]).toEqual([expected, expected]);
    }
    await p.close();
  }
}, 30000);

test("overlay_position_is_unchanged_by_surface_width", async () => {
  for (const adapter of adapters) {
    const p = await page(adapter);
    await frames(p);
    // The portal stays a fixed, viewport-sized box and is not a query container.
    expect(
      await p.evaluate(() => {
        const portal = document.querySelector("[data-lf-portal]") as HTMLElement;
        const box = portal.getBoundingClientRect();
        const style = getComputedStyle(portal);
        return {
          box: [box.x, box.y, box.width, box.height],
          position: style.position,
          container: style.containerType,
          classes: portal.className,
        };
      }),
    ).toEqual({ box: [0, 0, 1400, 900], position: "fixed", container: "normal", classes: "lf_surface" });
    await p.close();
  }
}, 30000);

test("nested_container_in_an_overlay_keeps_container_resolution", async () => {
  for (const adapter of adapters) {
    // An 800px surface reaches `bp.md`, but the 300px container inside the overlay reaches no breakpoint.
    const p = await page(adapter);
    await resize(p, 800);
    await frames(p);
    expect([await paddingOf(p, "root/dialog/pad"), await paddingOf(p, "root/dialog/nest/inner")]).toEqual([
      "32px",
      "4px",
    ]);
    await p.close();
  }
}, 30000);

test("breakpoint_observer_and_live_regions_leave_with_the_surface", async () => {
  for (const adapter of adapters) {
    const p = await page(adapter);
    await frames(p);
    await p.evaluate(() => window.live.unmount());
    expect(await p.evaluate(() => document.querySelectorAll("[data-lf-live], [data-lf-bp]").length)).toBe(0);
    await p.close();
  }
}, 30000);

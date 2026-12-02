// `openOverlay` and `disposeOverlays` from `/dom` (plan 048 Task 10, design O.1–O.9), in the engine LIVEFRAME_BROWSER
// names. The conformance cases prove a dialog built on the helper in both adapters; these prove each rule alone.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { launchBrowser } from "./fixtures/browser.ts";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
const html = `<!doctype html><html lang="en"><head><title>Overlay tests</title><style>
  body { min-height: 3000px }
  @keyframes fade { from { opacity: 1 } to { opacity: 0 } }
  @keyframes spin { to { rotate: 1turn } }
  [data-lf-exiting] { animation: fade 300ms linear }
  .spinner { animation: spin 1s linear infinite }
  @media (prefers-reduced-motion: reduce) { [data-lf-exiting] { animation: none } }
</style></head><body>
  <div id="host"><div id="wrapper" class="lf_surface"><button id="opener">Open</button><button id="next">Next</button></div><div id="portal" data-lf-portal=""><div id="live" data-lf-live=""></div></div></div>
  <div id="other">Elsewhere</div><div id="app"></div>
  <script type="module" src="/client.js"></script></body></html>`;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/dom-overlay-client.tsx", import.meta.url).pathname],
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

async function page(): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.overlayTest);
  await page.evaluate(() => {
    // An overlay layer with two buttons, drawn into the portal; `window.dismissed` records `onDismiss` calls.
    const w = window as unknown as Record<string, unknown>;
    w.dismissed = [];
    w.layer = (name: string, extra = "") => {
      const content = document.createElement("div");
      content.id = name;
      content.innerHTML = `<button id="${name}-a">A</button><button id="${name}-b">B</button>${extra}`;
      document.getElementById("portal")?.append(content);
      return content;
    };
  });
  return page;
}
const active = (page: Page) => page.evaluate(() => document.activeElement?.id);

test("tab_cycles_inside_a_modal_overlay", async () => {
  const p = await page();
  await p.evaluate(() => {
    const w = window as unknown as { layer(name: string): HTMLElement };
    window.overlayTest.openOverlay(w.layer("one"));
  });
  expect(await active(p)).toBe("one-a");
  await p.keyboard.press("Tab");
  expect(await active(p)).toBe("one-b");
  await p.keyboard.press("Tab");
  expect(await active(p)).toBe("one-a");
  await p.keyboard.press("Shift+Tab");
  expect(await active(p)).toBe("one-b");
  // The background is inert, the live region and an element already inert are left as they were.
  expect(
    await p.evaluate(() => ({
      wrapper: (document.getElementById("wrapper") as HTMLElement).inert,
      live: (document.getElementById("live") as HTMLElement).inert,
      other: (document.getElementById("other") as HTMLElement).inert,
      overflow: document.documentElement.style.overflow,
    })),
  ).toEqual({ wrapper: true, live: false, other: false, overflow: "hidden" });
  await p.close();
});

test("escape_dismisses_only_the_top_overlay", async () => {
  const p = await page();
  await p.evaluate(() => {
    const w = window as unknown as { layer(name: string): HTMLElement; dismissed: string[]; handles: unknown[] };
    const one = window.overlayTest.openOverlay(w.layer("one"), { onDismiss: () => w.dismissed.push("one") });
    const two = window.overlayTest.openOverlay(w.layer("two"), { onDismiss: () => w.dismissed.push("two") });
    w.handles = [one, two];
  });
  await p.keyboard.press("Escape");
  expect(await p.evaluate(() => (window as unknown as { dismissed: string[] }).dismissed)).toEqual(["two"]);
  // The lower overlay is inert under the top one; closing the top hands it Escape and keeps the lock.
  expect(await p.evaluate(() => (document.getElementById("one") as HTMLElement).inert)).toBe(true);
  await p.evaluate(async () => {
    const [, two] = (window as unknown as { handles: { close(): Promise<void> }[] }).handles;
    await two?.close();
    document.getElementById("two")?.remove();
  });
  expect(
    await p.evaluate(() => [
      (document.getElementById("one") as HTMLElement).inert,
      (document.getElementById("wrapper") as HTMLElement).inert,
      document.documentElement.style.overflow,
    ]),
  ).toEqual([false, true, "hidden"]);
  await p.keyboard.press("Escape");
  expect(await p.evaluate(() => (window as unknown as { dismissed: string[] }).dismissed)).toEqual(["two", "one"]);
  // An outside press dismisses only the top overlay too, and a press inside dismisses nothing.
  await p.evaluate(() => {
    document.getElementById("one-a")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  });
  expect(await p.evaluate(() => (window as unknown as { dismissed: string[] }).dismissed)).toEqual([
    "two",
    "one",
    "one",
  ]);
  await p.close();
});

test("focus_returns_to_the_opener_or_its_nearest_sibling", async () => {
  const p = await page();
  for (const removeOpener of [false, true]) {
    await p.focus("#opener");
    await p.evaluate(async (removeOpener) => {
      const w = window as unknown as { layer(name: string): HTMLElement };
      const content = w.layer("one");
      const overlay = window.overlayTest.openOverlay(content);
      // The revision that closes the overlay also removes its opener.
      if (removeOpener) document.getElementById("opener")?.remove();
      await overlay.close();
      content.remove();
    }, removeOpener);
    expect(await active(p)).toBe(removeOpener ? "next" : "opener");
  }
  expect(
    await p.evaluate(() => [document.documentElement.style.overflow, document.querySelectorAll("[inert]").length]),
  ).toEqual(["", 0]);
  await p.close();
});

test("close_resolves_after_exit_motion_and_at_once_under_reduced_motion", async () => {
  const p = await page();
  for (const reduced of [false, true]) {
    await p.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    const result = await p.evaluate(async () => {
      const w = window as unknown as { layer(name: string, extra?: string): HTMLElement };
      // An infinite spinner inside is excluded from the wait.
      const content = w.layer("one", '<div class="spinner">Working</div>');
      const overlay = window.overlayTest.openOverlay(content);
      let fade: Animation | undefined;
      let framed = false;
      content.addEventListener("animationstart", () => {
        fade = content.getAnimations().find((animation) => (animation as CSSAnimation).animationName === "fade");
      });
      requestAnimationFrame(() => {
        framed = true;
      });
      await overlay.close();
      const result = {
        ended: fade?.playState === "finished",
        framed,
        exiting: content.hasAttribute("data-lf-exiting"),
      };
      content.remove();
      return result;
    });
    // Without reduced motion the exit has played out; with it, close resolves before the next frame, unmarked.
    expect(result).toEqual(
      reduced ? { ended: false, framed: false, exiting: false } : { ended: true, framed: true, exiting: true },
    );
  }
  await p.close();
});

test("scroll_lock_and_inertness_are_removed_when_the_surface_unmounts_with_an_open_overlay", async () => {
  for (const adapter of ["dom", "react"] as const) {
    const p = await page();
    const state = () =>
      p.evaluate(() => ({
        overflow: document.documentElement.style.overflow,
        inert: document.querySelectorAll("#app [inert]").length,
      }));
    await p.evaluate((adapter) => window.overlayTest.mount(adapter), adapter);
    expect(await state()).toEqual({ overflow: "hidden", inert: 1 });
    await p.evaluate(() => window.overlayTest.unmount());
    expect(await state()).toEqual({ overflow: "", inert: 0 });
    await p.close();
  }
}, 30000);

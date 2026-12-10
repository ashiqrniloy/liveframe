// Browser tests for `@arnilo/liveframe/dom/element` (plan 052 Task 7, design E.1–E.7, spec §11).
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { launchBrowser } from "./fixtures/browser.ts";
import { browserHost } from "./fixtures/conformance-browser-host.ts";

let server: Awaited<ReturnType<typeof browserHost>>;
let browser: Browser;

beforeAll(async () => {
  server = await browserHost(new URL("./fixtures/dom-element-client.ts", import.meta.url).pathname);
  browser = await launchBrowser();
}, 30000);

afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

async function openPage(): Promise<Page> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(server.url.href);
  await page
    .waitForFunction(() => !!window.elementTest, undefined, { timeout: 15000 })
    .catch((cause) => {
      throw new Error(`elementTest failed to load (${errors.join("; ") || String(cause)})`);
    });
  return page;
}

test("importing_the_element_module_registers_nothing", async () => {
  const page = await openPage();
  try {
    expect(await page.evaluate(() => window.elementTest.isRegistered("lf-surface"))).toBe(false);
    expect(await page.evaluate(() => window.elementTest.define())).toEqual({ ok: true });
    expect(await page.evaluate(() => window.elementTest.isRegistered("lf-surface"))).toBe(true);
  } finally {
    await page.close();
  }
}, 30000);

test("defining_a_taken_tag_is_a_typed_error", async () => {
  const page = await openPage();
  try {
    expect(await page.evaluate(() => window.elementTest.define("lf-surface"))).toEqual({ ok: true });
    expect(await page.evaluate(() => window.elementTest.define("lf-surface"))).toEqual({
      ok: false,
      name: "RendererError",
      kind: "duplicate-key",
      pointer: "/tag",
    });
    expect(await page.evaluate(() => window.elementTest.define("notvalid"))).toEqual({
      ok: false,
      name: "RendererError",
      kind: "invalid-prop",
      pointer: "/tag",
    });
  } finally {
    await page.close();
  }
}, 30000);

test("tree_set_before_connect_is_drawn_on_connect", async () => {
  const page = await openPage();
  try {
    // 1. Set options and tree before connecting to the document.
    const drawn = await page.evaluate(() => {
      const sheetsBefore = document.styleSheets.length;
      const el = window.elementTest.mountElement({ beforeConnect: true });
      return {
        shadow: Boolean(el.shadowRoot),
        text: el.shadowRoot?.querySelector("p")?.textContent,
        addedDocumentSheets: document.styleSheets.length - sheetsBefore + document.adoptedStyleSheets.length,
      };
    });
    expect(drawn).toEqual({ shadow: true, text: "Hello element", addedDocumentSheets: 0 });

    // 2. Pre-upgrade property promotion: options and tree set before `defineSurfaceElement` runs.
    const upgraded = await page.evaluate(() => {
      const el = window.elementTest.mountElement({ tag: "lf-pre-upgrade", preUpgrade: true, beforeConnect: true });
      return {
        shadow: Boolean(el.shadowRoot),
        text: el.shadowRoot?.querySelector("p")?.textContent,
      };
    });
    expect(upgraded).toEqual({ shadow: true, text: "Hello element" });
  } finally {
    await page.close();
  }
}, 30000);

test("disconnect_disposes_the_surface", async () => {
  const page = await openPage();
  try {
    const result = await page.evaluate(() => {
      const el = window.elementTest.mountElement();
      // Open the local-state gated button before moving.
      (el.shadowRoot?.querySelectorAll("button")[1] as HTMLButtonElement | undefined)?.click();
      const beforeMove = Boolean(
        [...(el.shadowRoot?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Secret"),
      );
      const beforeDispose = window.elementTest.counts().disposes;

      // Disconnect: disposes all drawn nodes, empties shadow root, clears snapshot/shortcut.
      el.remove();
      const afterDisconnect = {
        disposes: window.elementTest.counts().disposes - beforeDispose,
        children: el.shadowRoot?.children.length ?? -1,
        snapshot: el.snapshot(),
        shortcut: el.shortcut("mod+s"),
      };

      // Re-append elsewhere (move): re-mounts cleanly with local state reset.
      const next = document.createElement("section");
      document.body.append(next);
      next.append(el);
      const afterMove = {
        text: el.shadowRoot?.querySelector("p")?.textContent,
        secretShown: Boolean(
          [...(el.shadowRoot?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Secret"),
        ),
      };
      return { beforeMove, afterDisconnect, afterMove };
    });
    expect(result.beforeMove).toBe(true);
    expect(result.afterDisconnect.disposes).toBeGreaterThanOrEqual(4);
    expect(result.afterDisconnect.children).toBe(0);
    expect(result.afterDisconnect.snapshot).toBeUndefined();
    expect(result.afterDisconnect.shortcut).toBe(false);
    expect(result.afterMove).toEqual({ text: "Hello element", secretShown: false });
  } finally {
    await page.close();
  }
}, 30000);

test("attribute_change_runs_the_switching_sequence", async () => {
  const page = await openPage();
  try {
    const result = await page.evaluate(() => {
      const el = window.elementTest.mountElement();
      const titleBefore = el.shadowRoot?.querySelector("p");
      const drawsBefore = window.elementTest.counts().draws;

      // Theme attribute picks from `options.themes` and runs the switching sequence (`data-lf-switching`).
      el.setAttribute("theme", "rack@1.0.0");
      const scope = el.shadowRoot?.querySelector(".lf_surface");
      const switching = scope?.hasAttribute("data-lf-switching") ?? false;
      const afterTheme = {
        theme: scope?.getAttribute("data-lf-theme"),
        ds: scope?.getAttribute("data-lf-ds"),
        sameNode: el.shadowRoot?.querySelector("p") === titleBefore,
        drawsDelta: window.elementTest.counts().draws - drawsBefore,
      };

      // Unknown theme is ignored and keeps the current theme (`rack@1.0.0`), not reverting to `options.theme`.
      el.setAttribute("theme", "unknown@9.9.9");
      const afterUnknownTheme = scope?.getAttribute("data-lf-theme");

      // Design-system and transparency attributes.
      el.setAttribute("design-system", "rack@1.0.0");
      el.setAttribute("transparency", "reduced");
      const afterDsAndTransparency = {
        ds: scope?.getAttribute("data-lf-ds"),
        transparency: scope?.getAttribute("data-lf-transparency"),
      };
      el.setAttribute("transparency", "bogus");
      const afterUnknownTransparency = scope?.getAttribute("data-lf-transparency");

      // Removing `theme` falls back to `options.theme`.
      el.removeAttribute("theme");
      const afterRemoveTheme = scope?.getAttribute("data-lf-theme");

      // Switching `isolation` from `"shadow"` to `"none"` re-mounts in light DOM projected via `<slot>`,
      // and switching back to `"shadow"` re-mounts into the shadow root.
      el.setAttribute("isolation", "none");
      const lightWrapper = el.querySelector(".lf_surface");
      const inLight = {
        inLightDom: Boolean(lightWrapper),
        rootIsDoc: lightWrapper?.getRootNode() === document,
        hasSlot: Boolean(el.shadowRoot?.querySelector("slot")),
        text: lightWrapper?.querySelector("p")?.textContent,
      };
      // Unknown isolation is ignored.
      el.setAttribute("isolation", "scope");
      const stillLight = Boolean(el.querySelector(".lf_surface"));

      el.setAttribute("isolation", "shadow");
      const backInShadow = {
        inLightDom: Boolean(el.querySelector(".lf_surface")),
        inShadow: Boolean(el.shadowRoot?.querySelector(".lf_surface")),
        hasSlot: Boolean(el.shadowRoot?.querySelector("slot")),
        text: el.shadowRoot?.querySelector("p")?.textContent,
      };

      return {
        switching,
        afterTheme,
        afterUnknownTheme,
        afterDsAndTransparency,
        afterUnknownTransparency,
        afterRemoveTheme,
        inLight,
        stillLight,
        backInShadow,
      };
    });
    expect(result.switching).toBe(true);
    expect(result.afterTheme).toEqual({
      theme: "rack@1.0.0",
      ds: "certified@1.0.0",
      sameNode: true,
      drawsDelta: 0,
    });
    expect(result.afterUnknownTheme).toBe("rack@1.0.0");
    expect(result.afterDsAndTransparency).toEqual({ ds: "rack@1.0.0", transparency: "reduced" });
    expect(result.afterUnknownTransparency).toBe("reduced");
    expect(result.afterRemoveTheme).toBe("certified@1.0.0");
    expect(result.inLight).toEqual({ inLightDom: true, rootIsDoc: true, hasSlot: true, text: "Hello element" });
    expect(result.stillLight).toBe(true);
    expect(result.backInShadow).toEqual({
      inLightDom: false,
      inShadow: true,
      hasSlot: false,
      text: "Hello element",
    });
  } finally {
    await page.close();
  }
}, 30000);

test("invalid_tree_set_on_the_element_draws_the_fallback", async () => {
  const page = await openPage();
  try {
    const result = await page.evaluate(() => {
      const el = window.elementTest.mountElement({ tree: { format: "liveframe/1", root: { kind: "bogus" } } });
      const invalidDraws = window.elementTest.counts().draws;
      const invalidFallback = el.shadowRoot?.querySelector(".lf_surface")?.textContent;
      const invalidValid = el.snapshot()?.valid;

      // Recovers when a valid tree arrives.
      el.tree = window.elementTest.tree;
      return {
        invalidDraws,
        invalidFallback,
        invalidValid,
        recoveredText: el.shadowRoot?.querySelector("p")?.textContent,
        recoveredValid: el.snapshot()?.valid,
      };
    });
    expect(result).toEqual({
      invalidDraws: 0,
      invalidFallback: "Element fallback",
      invalidValid: false,
      recoveredText: "Hello element",
      recoveredValid: true,
    });
  } finally {
    await page.close();
  }
}, 30000);

test("element_exposes_snapshot_and_shortcut", async () => {
  const page = await openPage();
  try {
    const result = await page.evaluate(() => {
      const el = window.elementTest.mountElement();
      const initialShortcuts = el.snapshot()?.shortcuts.map((s) => ({ key: s.key, nodeId: s.nodeId, label: s.label }));
      const raisedSave = el.shortcut("mod+s");
      const raisedHidden = el.shortcut("mod+k");
      // Reveal the gated node through local state; `snapshot().shortcuts` reflects it immediately.
      (el.shadowRoot?.querySelectorAll("button")[1] as HTMLButtonElement | undefined)?.click();
      const afterToggleShortcuts = el.snapshot()?.shortcuts.map((s) => s.key);
      const raisedSecret = el.shortcut("mod+k");
      return {
        initialShortcuts,
        raisedSave,
        raisedHidden,
        afterToggleShortcuts,
        raisedSecret,
        intents: window.elementTest.intents(),
      };
    });
    expect(result.initialShortcuts).toEqual([{ key: "mod+s", nodeId: "root/save", label: "Save" }]);
    expect(result.raisedSave).toBe(true);
    expect(result.raisedHidden).toBe(false);
    expect(result.afterToggleShortcuts).toEqual(["mod+s", "mod+k"]);
    expect(result.raisedSecret).toBe(true);
    expect(result.intents).toEqual([
      {
        intent: { type: "setState", key: "reason", value: "saved" },
        origin: expect.objectContaining({
          surfaceId: "element-test",
          revision: 1,
          nodeId: "root/save",
          event: "onPress",
        }),
      },
      {
        intent: { type: "setState", key: "reason", value: "secret" },
        origin: expect.objectContaining({
          surfaceId: "element-test",
          revision: 1,
          nodeId: "root/secret",
          event: "onPress",
        }),
      },
    ]);
  } finally {
    await page.close();
  }
}, 30000);

test("hostile_page_css_does_not_change_the_element_surface", async () => {
  const hostile = [
    "*{color:rgb(255,0,0)!important;font:italic 900 31px/3 serif!important;text-transform:uppercase!important}",
    "lf-surface,div{display:none!important}",
    '[class^="lf_"],[data-lf-ds]{display:none!important;color:blue!important}',
  ].join("\n");
  const clean = await openPage();
  const attacked = await openPage();
  try {
    await attacked.addStyleTag({ content: hostile });
    const measure = (page: Page) =>
      page.evaluate(() => {
        const sheetsBefore = document.styleSheets.length;
        const el = window.elementTest.mountElement();
        const p = el.shadowRoot?.querySelector("p");
        const style = p ? getComputedStyle(p) : undefined;
        return {
          hostDisplay: getComputedStyle(el).display,
          display: style?.display,
          color: style?.color,
          fontSize: style?.fontSize,
          textTransform: style?.textTransform,
          addedDocumentSheets: document.styleSheets.length - sheetsBefore,
          adoptedSheets: document.adoptedStyleSheets.length,
        };
      });
    const cleanStats = await measure(clean);
    const attackedStats = await measure(attacked);
    expect(attackedStats.hostDisplay).toBe("block");
    expect(attackedStats.display).toBe(cleanStats.display);
    expect(attackedStats.color).toBe(cleanStats.color);
    expect(attackedStats.fontSize).toBe(cleanStats.fontSize);
    expect(attackedStats.textTransform).toBe(cleanStats.textTransform);
    expect(cleanStats.addedDocumentSheets).toBe(0);
    expect(cleanStats.adoptedSheets).toBe(0);
    expect(attackedStats.addedDocumentSheets).toBe(0);
    expect(attackedStats.adoptedSheets).toBe(0);
  } finally {
    await clean.close();
    await attacked.close();
  }
}, 30000);

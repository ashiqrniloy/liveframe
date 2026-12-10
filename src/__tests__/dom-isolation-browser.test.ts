// `/dom` inside a shadow root and its isolation mode (plan 052 Task 6, design I.1–I.8, spec §6.4): focus continuity,
// the focus mark and motion find their elements through the wrapper's root node; shadow mode keeps a hostile page's
// CSS out of the surface and the surface's sheets out of the document.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { primitiveCss } from "../../proof/renderer/primitives/base.ts";
import { colourVar, valueVar } from "../css/index.ts";
import { typographyVar } from "../css/names.ts";
import type { Catalog } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import { sheets as proofSheets } from "./fixtures/motion-browser.ts";

const catalog: Catalog = await Bun.file(new URL("./fixtures/proof/catalog.json", import.meta.url)).json();
/** Primitives first, then base, the systems and the themes, as the motion page orders them. */
const sheets = [primitiveCss, ...proofSheets];

/** One property of each `--lf-` family, set on the page's root (design I.5). */
const families = [
  colourVar(catalog.vocabulary.colourRoles[0] as string),
  valueVar(catalog.vocabulary.space[0] as string),
  typographyVar(catalog.vocabulary.surfaceTypography, "fontSize"),
  "--lf-alpha",
  "--lf-m",
  "--lf-motion",
];
/**
 * Also set on the page, but not compared: a responsive variable is reset on every element that reads it (the
 * `.lf_r_<prop>` rule), so the page's value shows only on elements that never read it.
 */
const responsive = "--lf-r-gap__base__gap";
const hostile = [
  // Universal `!important` resets.
  "*{color:rgb(255,0,0)!important;font:italic 900 31px/3 serif!important;letter-spacing:5px!important;text-transform:uppercase!important;box-sizing:content-box!important;background:rgb(255,255,0)!important;opacity:.5!important;transition:none!important}",
  // The host is a `div`: `:host{all:initial!important}` wins over these.
  "div{display:none!important;margin:11px!important;padding:9px!important;border:3px solid red!important}",
  '[class^="lf_"],[class*=" lf_"]{display:none!important;color:blue!important;gap:70px!important}',
  "[data-lf-ds],[data-lf-portal]{display:none!important;font-size:4px!important}",
  `:root{${responsive}:13px;${families.map((name) => `${name}:${name === "--lf-motion" ? "1" : name === "--lf-m" ? "fade-move" : "13px"}`).join(";")}}`,
].join("\n");
const typography =
  'body{font:italic 700 40px/2 "Comic Sans MS",cursive;color:rgb(255,0,0);letter-spacing:4px;word-spacing:9px;text-transform:uppercase;text-align:right;white-space:pre;text-decoration:underline}';
const properties = [
  "display",
  "visibility",
  "opacity",
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-transform",
  "text-align",
  "text-decoration-line",
  "white-space",
  "box-sizing",
  "margin-top",
  "padding-top",
  "border-top-width",
  "border-top-color",
  "border-top-left-radius",
  "gap",
  ...families,
];

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/dom-isolation-client.ts", import.meta.url).pathname],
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
            `<!doctype html><html lang="en"><head><title>Isolation</title></head><body><div id="app"></div><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

type Mount = Parameters<Window["isolationTest"]["mount"]>[0];

/** A page with `css` in the document (before the client runs) and a surface mounted with `options`. */
async function open(options: Mount, css = ""): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.isolationTest);
  if (css) await page.addStyleTag({ content: css });
  await page.evaluate((options) => window.isolationTest.mount(options), options);
  return page;
}
async function using<T>(page: Page, run: (page: Page) => Promise<T>): Promise<T> {
  try {
    const result = await run(page);
    expect(await page.evaluate(() => window.isolationTest.errors())).toEqual([]);
    return result;
  } finally {
    await page.close();
  }
}
const shadow = (extra: Partial<Mount> = {}): Mount => ({ isolation: "shadow", sheets, ...extra });
const styles = (page: Page) => page.evaluate((properties) => window.isolationTest.styles(properties), properties);

test("focus_continuity_holds_inside_a_shadow_root", async () => {
  await using(await open(shadow({ ids: ["a", "b", "c"] })), async (page) => {
    expect(await page.evaluate(() => window.isolationTest.focus("b"))).toBe(true);
    // The focused row leaves: focus goes to its nearest tabbable successor, inside the shadow root.
    await page.evaluate(() => window.isolationTest.arrive(["a", "c"]));
    expect(await page.evaluate(() => window.isolationTest.focused())).toBe("c");
  });
}, 30000);

test("focus_mark_moves_focus_inside_a_shadow_root", async () => {
  await using(await open(shadow({ ids: ["a", "b"] })), async (page) => {
    await page.evaluate(() => window.isolationTest.arrive(["a", "b"], "root/b"));
    expect(await page.evaluate(() => window.isolationTest.focused())).toBe("b");
  });
}, 30000);

test("motion_finds_its_element_inside_a_shadow_root", async () => {
  await using(await open(shadow({ ids: ["a", "b", "c"], designSystem: "motion" })), async (page) => {
    await page.evaluate(() => window.isolationTest.arrive(["a", "c"]));
    // The removed row is put back in the next frame while its exit plays: motion found it by `domId` in the shadow root.
    const exiting = await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => resolve(window.isolationTest.row("b")?.hasAttribute("data-lf-exiting"))),
        ),
    );
    expect(exiting).toBe(true);
    await page.waitForFunction(() => window.isolationTest.row("b") === null, undefined, { timeout: 3000 });
  });
}, 30000);

test("hostile_page_css_does_not_change_a_shadow_surface", async () => {
  // The same surface drawn in the light DOM of a clean page is the reference: shadow mode changes nothing on its own.
  const light = await using(await open({}, sheets.join("\n")), styles);
  const clean = await using(await open(shadow()), styles);
  const attacked = await using(await open(shadow(), hostile), async (page) => {
    // The host keeps its box: `display:none!important` on `div` does not reach it.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById("app") as Element).display)).toBe(
      "block",
    );
    return styles(page);
  });
  expect(clean.length).toBeGreaterThan(600);
  expect(clean).toEqual(light);
  for (const [i, row] of attacked.entries())
    for (const [j, value] of row.entries())
      if (value !== clean[i]?.[j])
        throw new Error(`element ${i}: ${properties[j]} is ${value}, ${clean[i]?.[j]} on a clean page`);
}, 30000);

test("shadow_mode_adds_no_sheet_to_the_document", async () => {
  await using(await open(shadow(), hostile), async (page) => {
    // The one document sheet is the page's hostile one; the shadow root adopts the isolation sheet and the app's.
    expect(await page.evaluate(() => window.isolationTest.sheets())).toEqual({
      document: 1,
      adopted: 0,
      shadow: sheets.length + 1,
    });
  });
}, 30000);

test("inherited_page_typography_does_not_reach_the_surface", async () => {
  const clean = await using(await open(shadow()), styles);
  const typed = await using(await open(shadow(), typography), styles);
  expect(typed).toEqual(clean);
}, 30000);

test("isolation_none_is_unchanged", async () => {
  await using(await open({ ids: ["a"] }, sheets.join("\n")), async (page) => {
    const drawn = await page.evaluate(() => {
      const app = document.getElementById("app") as HTMLElement;
      return {
        shadow: app.shadowRoot !== null,
        children: [...app.children].map((child) => (child.hasAttribute("data-lf-portal") ? "portal" : "wrapper")),
        adopted: document.adoptedStyleSheets.length,
      };
    });
    expect(drawn).toEqual({ shadow: false, children: ["wrapper", "portal"], adopted: 0 });
    // Sheets are ignored without isolation: the app's document sheets style the surface.
    expect(await page.evaluate(() => window.isolationTest.focus("a"))).toBe(true);
  });
}, 30000);

// What a strict style policy blocks today (plan 048 Task 12, `plans/evidence/048-strict-csp-evaluation.md`).
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import type { Browser } from "playwright";
import { primitiveCss } from "../../proof/renderer/primitives/base.ts";
import { baseCss, designSystemCss, themeCss } from "../css/index.ts";
import type { DesignSystem, Result, Theme, UiTree } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import { catalog, renderer, surfaceProps, tree as surfaceTree } from "./fixtures/react-surface.tsx";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const css = (result: Result<string>) => {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
};
const theme: Theme = await read("certified.theme");
const system: DesignSystem = await read("certified.design-system");
const sheets = [baseCss(catalog), themeCss(theme, catalog), designSystemCss(system, { catalog, registry: {} })]
  .map(css)
  .join("\n");

const NONCE = "bGl2ZWZyYW1lLWNzcA";
// `style-src` with a nonce and no `style-src-attr`: the policy an adopter wants and cannot use today.
const POLICY = `default-src 'none'; script-src 'self'; style-src 'self' 'nonce-${NONCE}' 'report-sample'`;
const tree: UiTree = {
  ...surfaceTree(),
  root: { ...surfaceTree().root, style: { gap: "space.2", padding: { base: "space.1", "bp.md": "space.3" } } },
};
// Loaded synchronously in <head>, so it sees the violations the parser raises for server-rendered attributes.
const listen = `window.cspViolations=[];document.addEventListener("securitypolicyviolation",e=>cspViolations.push(e.effectiveDirective+" "+e.sample))`;
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/css-csp-client.tsx", import.meta.url).pathname],
    target: "browser",
    conditions: ["liveframe:source"],
  });
  if (!build.success) throw new AggregateError(build.logs);
  const bundle = await build.outputs[0]?.text();
  if (!bundle) throw new Error("Missing bundle");
  const { Surface } = renderer();
  const markup = renderToString(createElement(Surface, { ...surfaceProps, tree }));
  const script = (body: string) => new Response(body, { headers: { "Content-Type": "text/javascript" } });
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/client.js") return script(bundle);
      if (pathname === "/listen.js") return script(listen);
      return new Response(
        `<!doctype html><html lang="en"><head><title>CSP</title><script src="/listen.js"></script>
        <style nonce="${NONCE}">${primitiveCss}${sheets}
          #ssr,#react,#dom{width:760px}.probe-nonced{display:inline}</style>
        <style>.probe-unnonced{display:inline}</style></head><body>
        <script type="application/json" id="tree">${JSON.stringify(tree)}</script>
        <div id="ssr">${markup}</div><div id="react"></div><div id="dom"></div><div id="raw"></div>
        <script type="module" src="/client.js"></script></body></html>`,
        { headers: { "Content-Type": "text/html", "Content-Security-Policy": POLICY } },
      );
    },
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

test("strict_style_csp_blocks_exactly_the_recorded_writes", async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.cspTest);
    const record = await page.evaluate(() => window.cspTest.run());
    const violations = await page.evaluate(() => window.cspViolations);
    expect(errors).toEqual([]);
    // Every attribute write is blocked; every CSSOM property write and every sheet the policy admits applies.
    expect(record).toEqual({
      serverAttributes: { gap: false, padding: false },
      // Hydration keeps the blocked attribute; it never rewrites matching styles.
      hydrated: { gap: false, padding: false },
      // A later change writes only the changed property through the CSSOM, so the unchanged one stays unapplied.
      hydratedThenPatched: { gap: true, padding: false },
      reactClient: { gap: true, padding: true },
      domClient: { gap: true, padding: true },
      domFixtureWrapper: false,
      setAttribute: false,
      // MDN says `cssText` is blocked; Chromium, Firefox and WebKit all apply it.
      cssText: true,
      styleProperty: true,
      customProperty: true,
      noncedSheet: true,
      unnoncedSheet: false,
      dynamicSheet: false,
      constructedSheet: true,
      insertRule: true,
    });

    // Each report names its directive and the start of the blocked text; Firefox also reports its favicon (img-src).
    expect(violations.filter((v) => v.startsWith("style-")).map((v) => v.slice(0, 30))).toEqual([
      "style-src-elem .probe-unnonced",
      "style-src-attr gap:var(--lf-v-",
      // The /dom fixture's three node wrappers.
      "style-src-attr display: conten",
      "style-src-attr display: conten",
      "style-src-attr display: conten",
      "style-src-elem .probe-dynamic{",
      "style-src-attr display:inline",
    ]);
  } finally {
    await page.close();
  }
});

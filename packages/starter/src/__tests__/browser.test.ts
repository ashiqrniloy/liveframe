import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { compileValidator } from "@arnilo/liveframe";
import { rendererBrowserSuite } from "@arnilo/liveframe/conformance/react";
import { createRenderer } from "@arnilo/liveframe/react";
import type { Browser } from "playwright";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { browserName, launchBrowser } from "../../../../src/__tests__/fixtures/browser.ts";
import { designSystem } from "../design-system.ts";
import { primitiveCss } from "../styles.ts";
import { themes } from "../themes.ts";
import { fixtures, hydrationExamples } from "./browser-fixtures.ts";
import { pageOptions } from "./host.ts";

let server: Bun.Server<undefined>;
let browser: Browser;
beforeAll(async () => {
  // The app bundles and serves its own page entry; the kit only drives it. Development React: its Profiler counts renders.
  const build = await Bun.build({
    entrypoints: [fileURLToPath(new URL("./client.tsx", import.meta.url))],
    target: "browser",
    conditions: ["liveframe:source"],
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
  });
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Conformance page build failed");
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Conformance</title><style>${primitiveCss}</style></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 60000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

describe(`starter_passes_renderer_browser_suite (${browserName})`, () => {
  // The cases request their own pages, so the suite is created at registration and reads `server` when a case runs.
  const cases = rendererBrowserSuite({
    ...pageOptions,
    page: () => browser.newPage(),
    get url() {
      return server.url.href;
    },
    examples: hydrationExamples,
    fixtures,
  });
  for (const c of cases) test(c.name, c.run, c.timeout);
});

test("starter_overlays_open_in_the_surface_portal_after_hydration", async () => {
  // The dialog is declared with `{ portal: true }`: absent from the server's markup, drawn into the portal after mount.
  const tree = hydrationExamples.find((example) => example.surfaceId.includes("hydrated-overlay"));
  if (!tree) throw new Error("Missing the hydrated-overlay example");
  const styles = {
    theme: { id: themes[0].id, version: themes[0].version },
    designSystem: { id: designSystem.id, version: designSystem.version },
  };
  const { Surface } = createRenderer(pageOptions);
  const props: Parameters<typeof Surface>[0] = {
    ...styles,
    validator: compileValidator(pageOptions),
    tree,
    fallback: pageOptions.fallback,
    onIntent: () => {},
  };
  const markup = renderToString(createElement(Surface, props));
  expect(markup).not.toContain("Deferred portal content");
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => window.liveframeConformance !== undefined);
    const result = await page.evaluate(
      ({ markup, tree, styles }) =>
        (window.liveframeConformance.hydrate as NonNullable<typeof window.liveframeConformance.hydrate>)(
          markup,
          tree,
          styles,
        ),
      { markup, tree: tree as unknown, styles },
    );
    expect(result).toEqual({ errors: [], retained: true });
    const dialog = page.locator("[data-lf-portal] [role=dialog]");
    await dialog.waitFor();
    expect(await dialog.textContent()).toContain("Deferred portal content");
  } finally {
    await page.close();
  }
});

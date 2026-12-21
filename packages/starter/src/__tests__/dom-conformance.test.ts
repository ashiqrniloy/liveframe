import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateCatalog } from "@arnilo/liveframe";
import { domRendererBrowserSuite } from "@arnilo/liveframe/conformance/dom";
import { createDomRenderer } from "@arnilo/liveframe/dom";
import type { Browser } from "playwright";
import { stagePackage } from "../../../../scripts/release/publish-manifest.ts";
import { browserName, launchBrowser } from "../../../../src/__tests__/fixtures/browser.ts";
import {
  catalog,
  catalogV2,
  designSystem,
  domImplementations,
  domImplementationsV2,
  primitiveCss,
  styles,
  themes,
} from "../dom/index.ts";
import { fixtures } from "./browser-fixtures.ts";
import { pageOptions, serverExamples, tree } from "./host.ts";

test("starter_dom_registry_covers_every_catalog_kind", () => {
  expect(domImplementations.length).toBe(catalog.definitions.length);
  expect(domImplementationsV2.length).toBe(catalogV2.definitions.length);
  expect(() => createDomRenderer({ catalog, implementations: domImplementations })).not.toThrow();
  expect(() => createDomRenderer({ catalog: catalogV2, implementations: domImplementationsV2 })).not.toThrow();

  // Fails closed when either catalog adds a kind without a DOM implementation.
  const baseDef = catalog.definitions.find((def) => def.kind === "separator");
  if (!baseDef) throw new Error("Missing separator definition");
  const extra = { ...baseDef, kind: "extraKind" };
  const extendedV1 = validateCatalog({ ...catalog, definitions: [...catalog.definitions, extra] });
  const extendedV2 = validateCatalog({ ...catalogV2, definitions: [...catalogV2.definitions, extra] });
  expect(extendedV1.ok).toBe(true);
  expect(extendedV2.ok).toBe(true);
  if (extendedV1.ok) {
    expect(() => createDomRenderer({ catalog: extendedV1.value, implementations: domImplementations })).toThrow(
      /extraKind/,
    );
  }
  if (extendedV2.ok) {
    expect(() => createDomRenderer({ catalog: extendedV2.value, implementations: domImplementationsV2 })).toThrow(
      /extraKind/,
    );
  }
});

let server: Bun.Server<undefined>;
let browser: Browser;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [fileURLToPath(new URL("./dom-client.ts", import.meta.url))],
    target: "browser",
    conditions: ["liveframe:source"],
  });
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Starter DOM conformance build failed");
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/client.js")
        return new Response(bundle, { headers: { "Content-Type": "text/javascript" } });
      // In `<lf-surface>` shadow mode, the element adopts `primitiveCss` itself; nothing enters `document.head`.
      const head = url.searchParams.has("element") ? "" : `<style>${primitiveCss}</style>`;
      return new Response(
        `<!doctype html><html lang="en"><head><title>DOM Conformance</title>${head}</head><body><script type="module" src="/client.js"></script></body></html>`,
        { headers: { "Content-Type": "text/html" } },
      );
    },
  });
  browser = await launchBrowser();
}, 60000);

afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

const suiteBase = {
  catalog: pageOptions.catalog,
  capabilities: pageOptions.capabilities,
  manifest: pageOptions.manifest,
  implementations: domImplementations,
  themes: pageOptions.themes,
  designSystems: pageOptions.designSystems,
  examples: serverExamples,
  fixtures,
};

describe(`starter_passes_dom_renderer_browser_suite (${browserName})`, () => {
  const cases = domRendererBrowserSuite({
    ...suiteBase,
    page: () => browser.newPage(),
    get url() {
      return server.url.href;
    },
  });
  for (const c of cases) test(c.name, c.run, c.timeout);
});

describe(`starter_passes_dom_renderer_browser_suite_inside_lf_surface_in_shadow_mode (${browserName})`, () => {
  const cases = domRendererBrowserSuite({
    ...suiteBase,
    page: () => browser.newPage(),
    get url() {
      return `${server.url.href}?element=1`;
    },
  });
  for (const c of cases) test(c.name, c.run, c.timeout);
});

test(`dom_dialog_traps_and_restores_focus_through_the_shared_helpers (${browserName})`, async () => {
  const page = await browser.newPage();
  const [theme] = themes;
  if (!theme) throw new Error("Missing theme");
  const styleIds = {
    theme: { id: theme.id, version: theme.version },
    designSystem: { id: designSystem.id, version: designSystem.version },
  };
  const makeTree = (open: boolean, revision: number) =>
    tree(
      "dom-dialog-focus",
      {
        id: "root",
        kind: "stack",
        props: {},
        children: [
          { id: "root/opener", kind: "button", props: { label: "Open dialog" } },
          {
            id: "root/dialog",
            kind: "dialog",
            props: { label: "Details", open },
            events: { onClose: { type: "setState", key: "help", value: false } },
            children: [{ id: "root/dialog/inner", kind: "button", props: { label: "Inside action" } }],
          },
        ],
      },
      revision,
    );
  try {
    await page.goto(`${server.url.href}?element=1`);
    await page.waitForFunction(() => window.liveframeConformance !== undefined);
    await page.evaluate(({ input, s }) => window.liveframeConformance.mount(JSON.parse(input), s), {
      input: JSON.stringify(makeTree(false, 1)),
      s: styleIds,
    });
    const opener = page.getByRole("button", { name: "Open dialog" });
    await opener.focus();
    expect(await opener.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);

    // Open the dialog; focus moves inside and Tab wraps within the dialog without reaching the inert background.
    await page.evaluate(({ input, s }) => window.liveframeConformance.mount(JSON.parse(input), s), {
      input: JSON.stringify(makeTree(true, 2)),
      s: styleIds,
    });
    const dialog = page.getByRole("dialog", { name: "Details" });
    await dialog.waitFor({ state: "visible" });
    const insideButton = page.getByRole("button", { name: "Inside action" });
    const closeButton = page.getByRole("button", { name: "Close" });
    await page.keyboard.press("Tab");
    expect(await insideButton.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);
    await page.keyboard.press("Tab");
    expect(await closeButton.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);
    // Wrapping Tab stays inside the dialog (trapped by openOverlay).
    await page.keyboard.press("Tab");
    expect(await insideButton.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);
    expect(await opener.evaluate((el) => Boolean(el.closest("[inert]")))).toBe(true);

    // Escape dismisses through openOverlay, emits onClose, detaches the dialog and restores focus to the opener.
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    expect(await opener.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);
    expect(await page.evaluate(() => window.liveframeConformance.intents())).toEqual([
      { type: "setState", key: "help", value: false },
    ]);
  } finally {
    await page.close();
  }
}, 30000);

test(`dom_menu_dismisses_on_escape_and_outside_press (${browserName})`, async () => {
  const page = await browser.newPage();
  const [theme] = themes;
  if (!theme) throw new Error("Missing theme");
  const styleIds = {
    theme: { id: theme.id, version: theme.version },
    designSystem: { id: designSystem.id, version: designSystem.version },
  };
  const menuTree = tree("dom-menu-dismiss", {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/outside", kind: "button", props: { label: "Outside" } },
      {
        id: "root/menu",
        kind: "menu",
        props: { label: "Actions" },
        children: [
          {
            id: "root/menu/rename",
            kind: "menuItem",
            props: { label: "Rename" },
            events: { onPress: { type: "action", name: "app.notify", args: { message: "renamed" } } },
          },
          { id: "root/menu/disabled", kind: "menuItem", props: { label: "Disabled", disabled: true } },
          {
            id: "root/menu/delete",
            kind: "menuItem",
            props: { label: "Delete" },
            events: { onPress: { type: "action", name: "app.notify", args: { message: "deleted" } } },
          },
        ],
      },
    ],
  });
  try {
    await page.goto(`${server.url.href}?element=1`);
    await page.waitForFunction(() => window.liveframeConformance !== undefined);
    await page.evaluate(({ input, s }) => window.liveframeConformance.mount(JSON.parse(input), s), {
      input: JSON.stringify(menuTree),
      s: styleIds,
    });
    const trigger = page.getByRole("button", { name: "Actions" });
    const menu = page.getByRole("menu", { name: "Actions" });

    // Open and dismiss with Escape: focus returns to the trigger.
    await trigger.click();
    await menu.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    expect(await trigger.evaluate((el) => (el.getRootNode() as ShadowRoot).activeElement === el)).toBe(true);

    // Open and dismiss with outside press.
    await trigger.click();
    await menu.waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Outside" }).click();
    await menu.waitFor({ state: "detached" });

    // Open, navigate with ArrowDown (skipping disabled item) and activate with Enter.
    await trigger.click();
    await menu.waitFor({ state: "visible" });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await menu.waitFor({ state: "detached" });
    expect(await page.evaluate(() => window.liveframeConformance.intents())).toEqual([
      { type: "action", name: "app.notify", args: { message: "deleted" } },
    ]);
  } finally {
    await page.close();
  }
}, 30000);

test("starter_dom_entry_resolves_without_react_installed", async () => {
  // Packs the built core and starter archives into a clean temp directory with no React peers installed.
  const work = await mkdtemp(join(tmpdir(), "liveframe-starter-dom-only-"));
  try {
    const run = (args: string[], cwd: string) => {
      // Bun's own timeout: the `timeout` executable is not on macOS, where the `platforms` job runs this file.
      const proc = Bun.spawnSync(args, { cwd, stdout: "pipe", stderr: "pipe", timeout: 60_000 });
      if (proc.exitCode !== 0) throw new Error(`${args.join(" ")} failed:\n${proc.stderr.toString()}`);
    };
    const pack = async (name: string, packageDir: string) => {
      const staging = join(work, `staging-${name}`);
      const dest = join(work, `pack-${name}`);
      await stagePackage(staging, packageDir);
      await mkdir(dest);
      run(["bun", "pm", "pack", "--destination", dest], staging);
      const [tgz] = (await readdir(dest)).filter((f) => f.endsWith(".tgz"));
      if (!tgz) throw new Error(`No tarball packed for ${name}`);
      return join(dest, tgz);
    };
    const coreTgz = await pack("core", ".");
    const starterTgz = await pack("starter", "packages/starter");
    const appDir = join(work, "app");
    await mkdir(appDir);
    await writeFile(
      join(appDir, "package.json"),
      JSON.stringify({ name: "dom-only-consumer", private: true, type: "module" }),
    );
    run(["bun", "add", coreTgz, starterTgz], appDir);
    for (const peer of ["react", "react-dom", "react-aria-components", "@internationalized/date"]) {
      expect(existsSync(join(appDir, "node_modules", peer))).toBe(false);
    }
    const probe = join(appDir, "probe.ts");
    await writeFile(
      probe,
      [
        'import { createDomRenderer } from "@arnilo/liveframe/dom";',
        'import { catalog, catalogV2, designSystem, domImplementations, domImplementationsV2, primitiveCss, styles, themes } from "@arnilo/liveframe-starter/dom";',
        'if (domImplementations.length !== catalog.definitions.length) throw new Error("v1 mismatch");',
        'if (domImplementationsV2.length !== catalogV2.definitions.length) throw new Error("v2 mismatch");',
        'if (themes.length !== 3 || !designSystem.id || !primitiveCss || !styles().base) throw new Error("missing exports");',
        "createDomRenderer({ catalog, implementations: domImplementations });",
        "createDomRenderer({ catalog: catalogV2, implementations: domImplementationsV2 });",
      ].join("\n"),
    );
    run(["bun", probe], appDir);
    expect(Object.values(styles()).every((sheet) => sheet.length > 0)).toBe(true);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}, 90000);

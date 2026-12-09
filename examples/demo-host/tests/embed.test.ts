import { afterAll, beforeAll, expect, test } from "bun:test";
import { type Browser, chromium } from "playwright";
import { startHost } from "../server.ts";
import { cleanup, client, type Host, hello, tempDir } from "./host.ts";

let dir: string;
let host: Host;
let browser: Browser;

beforeAll(async () => {
  dir = await tempDir();
  host = await startHost({ dataDir: dir, port: 0 });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await host?.stop();
  await cleanup(dir);
});

test("embed_page_renders_surface_through_lf_surface_in_shadow_mode", async () => {
  const api = client(host);
  await api.install(await hello());
  await api.place("hello", { name: "Ada" });

  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  try {
    await page.goto(new URL("/embed?placement=hello", host.url).href);
    await page.waitForFunction(() => document.documentElement.dataset.ready === "true", undefined, { timeout: 15000 });

    const info = await page.evaluate(() => {
      const el = document.getElementById("surface") as HTMLElement & {
        snapshot?: () => { valid: boolean } | undefined;
      };
      return {
        tag: el.localName,
        shadow: Boolean(el.shadowRoot),
        valid: el.snapshot?.()?.valid,
        documentSheets: document.styleSheets.length,
        adoptedSheets: document.adoptedStyleSheets.length,
        shadowSheets: el.shadowRoot?.adoptedStyleSheets.length ?? 0,
      };
    });
    expect(info.tag).toBe("lf-surface");
    expect(info.shadow).toBe(true);
    expect(info.valid).toBe(true);
    // Only the page's own `<style>` is in the document; the surface's sheets stay in the shadow root.
    expect(info.documentSheets).toBe(1);
    expect(info.adoptedSheets).toBe(0);
    expect(info.shadowSheets).toBe(5);

    // Switching the `theme` attribute updates the surface inside the shadow root without reloading.
    const nextTheme = await page.evaluate(() => {
      const el = document.getElementById("surface") as HTMLElement;
      el.setAttribute("theme", "demo-warm@1.0.0");
      return el.shadowRoot?.querySelector(".lf_surface")?.getAttribute("data-lf-theme");
    });
    expect(nextTheme).toBe("demo-warm@1.0.0");

    // Clicking buttons inside the shadow root sends offered intents to the host.
    await page.getByRole("button", { name: "Press", exact: true }).click();
    await page.getByText("Pressed 1 times").waitFor({ state: "visible", timeout: 15000 });
    await page.getByRole("button", { name: "Notify", exact: true }).click();
    await page.waitForFunction(() => (document.getElementById("actions")?.textContent ?? "").includes("demo.notify"), {
      timeout: 15000,
    });
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}, 60000);

import type * as Playwright from "playwright";
import {
  type CaptureAxes,
  type CaptureBackend,
  CaptureError,
  type CaptureMedia,
  type CellLayout,
  captureRequestAllowed,
} from "./index.ts";

/** Uses the caller's Playwright module; importing this adapter never loads the peer. */
export function playwrightBackend(playwright: typeof Playwright): CaptureBackend<Playwright.Locator> {
  let browser: Playwright.Browser | undefined;
  let context: Playwright.BrowserContext | undefined;
  // The page being captured decides what its requests may reach; nothing is allowed before the first open.
  let allowed = (_request: string) => false;
  return {
    async open(url, { allowHosts } = { allowHosts: [] }) {
      allowed = (request) => captureRequestAllowed(url, request, allowHosts);
      // Fixed messages: Playwright's text names host paths and URLs an MCP client must not see.
      browser ??= await playwright.chromium.launch({ headless: true }).catch((error: Error) => {
        // Playwright has no dedicated missing-browser error class.
        if (!/Executable doesn't exist|playwright install/i.test(error.message)) throw error;
        throw new CaptureError(
          "not-found",
          "Chromium is not installed for Playwright: run `bun add -d playwright && bunx playwright install chromium`.",
        );
      });
      // One context keeps cookies and storage across the per-scenario sessions. Its routes are set before any
      // page opens, so every request of every frame and socket passes `allowed`; service workers, which would
      // bypass routing, are blocked.
      context ??= await routedContext(browser, (request) => allowed(request));
      const page = await context.newPage();
      try {
        await page.goto(url).catch(() => {
          throw new CaptureError("not-found", "Cannot open the preview page");
        });
      } catch (error) {
        await page.close();
        throw error;
      }
      return {
        async waitReady(selector) {
          await page.waitForSelector(selector, { timeout: 30000 }).catch(() => {
            throw new CaptureError("not-found", "The preview page never became ready: is it a <Preview> page?");
          });
          await page.locator("html").evaluate((element) => element.ownerDocument.fonts.ready);
        },
        async emulate({ textScale, forcedColors, reducedMotion }: CaptureMedia) {
          // Playwright emulates both through the same call; the contrast axis needs 1.51, above the
          // ^1.49.0 peer floor, so it is not offered.
          const emulated: Parameters<Playwright.Page["emulateMedia"]>[0] = {};
          if (forcedColors !== undefined) emulated.forcedColors = forcedColors;
          if (reducedMotion !== undefined) emulated.reducedMotion = reducedMotion;
          if (forcedColors !== undefined || reducedMotion !== undefined) await page.emulateMedia(emulated);
          // WCAG 1.4.4 text resizing is what this exercises, and a root font-size is how a page
          // expresses it; Playwright has no zoom emulation.
          if (textScale !== undefined)
            await page.locator("html").evaluate(
              (element, percent) => {
                element.style.fontSize = `${percent}%`;
              },
              Math.round(textScale * 100),
            );
        },
        async axes() {
          const axes: CaptureAxes | null = JSON.parse(
            (await page.locator("[data-lf-preview]").getAttribute("data-lf-preview")) ?? "null",
          );
          if (!axes?.controlled) return axes;
          const shown = JSON.parse(
            (await page.locator("[data-lf-cell]").first().getAttribute("data-lf-cell")) ?? "null",
          )?.scenario;
          return { ...axes, shown };
        },
        async cells() {
          const elements = page.locator("[data-lf-cell]");
          const found = await elements.evaluateAll((all) =>
            all.map((element) => ({
              ...JSON.parse(element.getAttribute("data-lf-cell") ?? "null"),
              errors: JSON.parse(element.getAttribute("data-lf-errors") ?? "[]"),
            })),
          );
          return found.map((coordinates, index) => ({ ...coordinates, handle: elements.nth(index) }));
        },
        screenshot: (cell) => cell.screenshot({ type: "png" }),
        ariaSnapshot: (cell) => cell.ariaSnapshot(),
        layout: (cell) =>
          cell.evaluate((root): CellLayout => {
            const origin = root.getBoundingClientRect();
            // A `display: contents` wrapper has no box: measure its nearest boxed descendants instead.
            const boxes = (element: Element): DOMRect[] =>
              [...element.children].flatMap((child) =>
                getComputedStyle(child).display === "contents"
                  ? boxes(child)
                  : child.getClientRects().length > 0
                    ? [child.getBoundingClientRect()]
                    : [],
              );
            const none = { x: 0, y: 0, width: 0, height: 0 };
            const nodes = [...root.querySelectorAll("[data-lf-node]")].map((wrapper) => {
              const found = boxes(wrapper);
              const left = Math.min(...found.map((box) => box.left));
              const top = Math.min(...found.map((box) => box.top));
              const right = Math.max(...found.map((box) => box.right));
              const bottom = Math.max(...found.map((box) => box.bottom));
              return {
                id: wrapper.getAttribute("data-lf-node") ?? "",
                crosses: found.length > 0 && right > origin.right,
                ...(found.length === 0
                  ? none
                  : {
                      x: Math.round(left - origin.left),
                      y: Math.round(top - origin.top),
                      width: Math.round(right - left),
                      height: Math.round(bottom - top),
                    }),
              };
            });
            const overflowing = nodes.filter((node) => node.crosses).map((node) => node.id);
            return {
              width: Math.round(origin.width),
              height: Math.round(origin.height),
              overflowX: root.scrollWidth > root.clientWidth || overflowing.length > 0,
              overflowing,
              nodes: nodes.map(({ id, x, y, width, height }) => ({ id, x, y, width, height })),
            };
          }),
        close: () => page.close(),
      };
    },
    async close() {
      const previous = browser;
      browser = undefined;
      context = undefined;
      await previous?.close();
    },
  };
}

/** A context whose every request and WebSocket is refused unless `allowed` says otherwise (fails closed). */
async function routedContext(
  browser: Playwright.Browser,
  allowed: (url: string) => boolean,
): Promise<Playwright.BrowserContext> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  // A route settled after its page closed rejects; that request is gone either way.
  const ignore = () => {};
  await context.route("**/*", (route) =>
    (allowed(route.request().url()) ? route.continue() : route.abort("blockedbyclient")).catch(ignore),
  );
  await context.routeWebSocket(/.*/, (socket) => {
    if (allowed(socket.url())) socket.connectToServer();
    else socket.close().catch(ignore);
  });
  return context;
}

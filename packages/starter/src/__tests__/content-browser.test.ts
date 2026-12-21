import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import type { UiNode } from "@arnilo/liveframe";
import type { Browser, Page } from "playwright";
import { browserName, launchBrowser } from "../../../../src/__tests__/fixtures/browser.ts";
import { styles } from "../styles.ts";
import { tree } from "./host.ts";

// The 0.4 content kinds in a real engine: the chart's name, text alternative and recipe-owned colours.
let server: Bun.Server<undefined>;
let browser: Browser;
let page: Page;
beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [fileURLToPath(new URL("./controls-client.tsx", import.meta.url))],
    target: "browser",
    conditions: ["liveframe:source"],
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
  });
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "Content page build failed");
  const sheets = Object.values(styles()).join("\n");
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Content</title><style>${sheets}</style></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 60000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});
// The hook loads a page, so it gets more than bun's 5 s hook default: a first load on a loaded CI runner took longer
// (plan 056 Task 2).
beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(server.url.href);
  await page.waitForFunction(() => !!window.controls);
}, 20000);

const show = (node: UiNode, theme = 0) =>
  page.evaluate(([json, index]) => window.controls.mount(json, index), [
    JSON.stringify(tree("content", { id: "root", kind: "stack", props: {}, children: [node] })),
    theme,
  ] as const);
const chart: UiNode = {
  id: "root/chart",
  kind: "chart",
  props: {
    label: "Tasks closed per day",
    type: "bar",
    labels: ["Mon", "Tue"],
    series: [
      { name: "Closed", values: [3, 5] },
      { name: "Opened", values: [2, 4] },
    ],
    summary: "More closed than opened.",
  },
};

test(`chart_has_a_name_and_a_text_alternative (${browserName})`, async () => {
  await show(chart);
  const image = page.getByRole("img", { name: "Tasks closed per day" });
  expect(await image.count()).toBe(1);
  // The axes and legend repeat what the text alternative says, so only the image is in the accessibility tree.
  expect(await page.locator(".lf_surface:not([data-lf-portal])").ariaSnapshot()).toBe('- img "Tasks closed per day"');
  expect(await image.locator("desc").textContent()).toBe(
    "More closed than opened. Closed: Mon 3, Tue 5; Opened: Mon 2, Tue 4",
  );
  expect(await image.locator("title").textContent()).toBe("Tasks closed per day");
});

test(`chart_colours_come_from_the_design_system (${browserName})`, async () => {
  await show(chart, 0);
  const paint = () =>
    page.evaluate(() =>
      [1, 2].map((n) => {
        const series = document.querySelector(`.lf_chart_default_series${n}`);
        return series ? getComputedStyle(series).color : "";
      }),
    );
  const before = await paint();
  // Each series is a theme role, and the two differ.
  expect(before[0]).not.toBe(before[1]);
  // Mark the drawn plot; a theme switch must recolour it in place, without drawing it again.
  await page.evaluate(() => {
    (document.querySelector(".lf_chart_default_plot") as Element & { marked?: boolean }).marked = true;
  });
  await show(chart, 1);
  const after = await paint();
  expect(after).not.toEqual(before);
  expect(
    await page.evaluate(
      () => (document.querySelector(".lf_chart_default_plot") as Element & { marked?: boolean }).marked,
    ),
  ).toBe(true);
});

test(`chart_at_its_bound_draws_every_point (${browserName})`, async () => {
  const labels = Array.from({ length: 100 }, (_, i) => `d${i}`);
  const series = Array.from({ length: 4 }, (_, n) => ({
    name: `s${n}`,
    values: labels.map((_, i) => Math.sin(i / 7 + n) * 100),
  }));
  for (const type of ["bar", "line"] as const) {
    await show({ ...chart, props: { label: "Bound", type, labels, series } });
    if (type === "bar") expect(await page.locator(".lf_chart_default_plot rect").count()).toBe(400);
    else expect(await page.locator(".lf_chart_default_plot polyline").count()).toBe(4);
  }
});

const pinnedStyle = {
  position: "sticky",
  insetLeft: "space.0",
  layer: "layer.pinned",
  surface: "surface.raised",
  minWidth: "16ch",
} as const;

const pinnedTable: UiNode = {
  id: "root/scroll",
  kind: "scroll",
  props: { label: "Accounts", axis: "horizontal" },
  style: { width: "36ch" },
  children: [
    {
      id: "root/scroll/table",
      kind: "table",
      props: { label: "Accounts" },
      children: [
        {
          id: "root/scroll/table/head",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/scroll/table/head/c0",
              kind: "tableCell",
              props: { header: "column" },
              style: pinnedStyle,
              children: [{ id: "root/scroll/table/head/c0/t", kind: "text", props: { text: "Account" } }],
            },
            ...Array.from({ length: 7 }, (_, i) => ({
              id: `root/scroll/table/head/c${i + 1}`,
              kind: "tableCell",
              props: { header: "column" },
              style: { minWidth: "20ch" },
              children: [
                { id: `root/scroll/table/head/c${i + 1}/t`, kind: "text", props: { text: `Column ${i + 1}` } },
              ],
            })),
          ],
        },
        {
          id: "root/scroll/table/row",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/scroll/table/row/c0",
              kind: "tableCell",
              props: { header: "row" },
              style: pinnedStyle,
              children: [{ id: "root/scroll/table/row/c0/t", kind: "text", props: { text: "Northwind" } }],
            },
            ...Array.from({ length: 7 }, (_, i) => ({
              id: `root/scroll/table/row/c${i + 1}`,
              kind: "tableCell",
              props: {},
              style: { minWidth: "20ch" },
              children: [{ id: `root/scroll/table/row/c${i + 1}/t`, kind: "text", props: { text: `Value ${i + 1}` } }],
            })),
          ],
        },
      ],
    },
  ],
};

test(`starter_table_pins_a_column (${browserName})`, async () => {
  await show(pinnedTable);
  for (const dir of ["ltr", "rtl"] as const) {
    const measured = await page.evaluate((direction) => {
      document.documentElement.dir = direction;
      const viewport = document.querySelector(".lf_scroll_default_viewport") as HTMLElement;
      const rows = document.querySelectorAll("tbody tr");
      const headPinned = rows[0]?.children[0] as HTMLElement;
      const bodyPinned = rows[1]?.children[0] as HTMLElement;
      const unpinned = rows[1]?.children[1] as HTMLElement;
      viewport.scrollLeft = 0;
      const viewportRect = viewport.getBoundingClientRect();
      const headBefore = headPinned.getBoundingClientRect();
      const bodyBefore = bodyPinned.getBoundingClientRect();
      const unpinnedBefore = unpinned.getBoundingClientRect();
      viewport.scrollLeft = direction === "ltr" ? 400 : -400;
      const scrolled = Math.abs(viewport.scrollLeft);
      const headAfter = headPinned.getBoundingClientRect();
      const bodyAfter = bodyPinned.getBoundingClientRect();
      const unpinnedAfter = unpinned.getBoundingClientRect();
      document.documentElement.dir = "";
      return {
        scrolled,
        edge: direction === "ltr" ? "left" : "right",
        viewportEdge: direction === "ltr" ? viewportRect.left : viewportRect.right,
        headBefore: direction === "ltr" ? headBefore.left : headBefore.right,
        headAfter: direction === "ltr" ? headAfter.left : headAfter.right,
        bodyBefore: direction === "ltr" ? bodyBefore.left : bodyBefore.right,
        bodyAfter: direction === "ltr" ? bodyAfter.left : bodyAfter.right,
        unpinnedShift:
          direction === "ltr" ? unpinnedBefore.left - unpinnedAfter.left : unpinnedAfter.right - unpinnedBefore.right,
      };
    }, dir);
    expect(measured.scrolled).toBeGreaterThanOrEqual(399);
    expect(Math.abs(measured.headAfter - measured.headBefore)).toBeLessThan(1);
    expect(Math.abs(measured.bodyAfter - measured.bodyBefore)).toBeLessThan(1);
    expect(Math.abs(measured.bodyAfter - measured.viewportEdge)).toBeLessThan(1);
    expect(measured.unpinnedShift).toBeGreaterThanOrEqual(399);
  }
});

test(`pinned_cell_is_opaque (${browserName})`, async () => {
  const inspect = () =>
    page.evaluate(() => {
      const viewport = document.querySelector(".lf_scroll_default_viewport") as HTMLElement;
      const row = document.querySelectorAll("tbody tr")[1];
      const pinned = row?.children[0] as HTMLElement;
      const scrolled = row?.children[3] as HTMLElement;
      viewport.scrollLeft = 0;
      const shift = Math.round(scrolled.getBoundingClientRect().left - pinned.getBoundingClientRect().left);
      viewport.scrollLeft = shift;
      const pinnedRect = pinned.getBoundingClientRect();
      const scrolledRect = scrolled.getBoundingClientRect();
      const cx = pinnedRect.left + pinnedRect.width / 2;
      const cy = pinnedRect.top + pinnedRect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const pinnedComputed = getComputedStyle(pinned);
      const unpinnedComputed = getComputedStyle(scrolled);
      const surface = document.querySelector(".lf_surface") as HTMLElement;
      const probe = document.createElement("div");
      probe.style.backgroundColor = "var(--lf-c-surface_raised)";
      surface.append(probe);
      const expectedBg = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        overlaps:
          scrolledRect.left <= cx && cx <= scrolledRect.right && scrolledRect.top <= cy && cy <= scrolledRect.bottom,
        hitPinned: hit !== null && pinned.contains(hit),
        hitScrolled: hit !== null && scrolled.contains(hit),
        zIndex: pinnedComputed.zIndex,
        pinnedBg: pinnedComputed.backgroundColor,
        expectedBg,
        unpinnedBg: unpinnedComputed.backgroundColor,
        isolation: getComputedStyle(surface).isolation,
      };
    });

  await show(pinnedTable, 0);
  const light = await inspect();
  expect(light.overlaps).toBe(true);
  expect(light.hitPinned).toBe(true);
  expect(light.hitScrolled).toBe(false);
  expect(light.zIndex).toBe("1");
  expect(light.pinnedBg).toBe(light.expectedBg);
  expect(light.pinnedBg).not.toBe("rgba(0, 0, 0, 0)");
  expect(light.unpinnedBg).toBe("rgba(0, 0, 0, 0)");
  expect(light.isolation).toBe("isolate");

  await show(pinnedTable, 1);
  const dark = await inspect();
  expect(dark.pinnedBg).toBe(dark.expectedBg);
  expect(dark.pinnedBg).not.toBe(light.pinnedBg);
});

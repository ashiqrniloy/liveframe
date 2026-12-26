import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Catalog, type Intent, type UiNode, validateCatalog } from "@arnilo/liveframe";
import { createDomRenderer, type DomImplementation } from "@arnilo/liveframe/dom";
import type { Browser, Locator, Page } from "playwright";
import { browserName, launchBrowser } from "../../../../src/__tests__/fixtures/browser.ts";
import { catalog, catalogV2 } from "../catalog.ts";
import { domContent, domContentV2Entries } from "../dom/content.ts";
import { domControls, domControlsV2Entries } from "../dom/controls.ts";
import { domLayout } from "../dom/layout.ts";
import { styles } from "../styles.ts";
import { notify, tree, uploadNode } from "./host.ts";

const TASK8_KINDS = [
  "box",
  "stack",
  "inline",
  "grid",
  "scroll",
  "separator",
  "text",
  "hint",
  "heading",
  "icon",
  "image",
  "link",
  "button",
  "textField",
  "checkbox",
  "switch",
  "radioGroup",
  "radio",
  "slider",
  "progress",
  "dateField",
  "richText",
  "chart",
  "table",
  "tableRow",
  "tableCell",
  "meter",
  "upload",
] as const;

const task8Set = new Set<string>(TASK8_KINDS);

function filterCatalog({ structure: _wholeCatalogs, ...source }: Catalog): Catalog {
  // The table names every kind, so it goes when kinds go; the page's `styles()` keep the structure.
  const checked = validateCatalog({
    ...source,
    definitions: source.definitions.filter((def) => task8Set.has(def.kind)),
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
  return checked.value;
}

const domDir = fileURLToPath(new URL("../dom", import.meta.url));
const srcDir = fileURLToPath(new URL("..", import.meta.url));

test("starter_dom_files_import_no_react", () => {
  const files = readdirSync(domDir).filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"));
  expect(files.sort()).toEqual(["collections.ts", "content.ts", "controls.ts", "index.ts", "layout.ts", "overlays.ts"]);
  const forbidden = [
    /from\s+["']react["']/,
    /from\s+["']react-dom/,
    /from\s+["']react-aria-components["']/,
    /from\s+["']@internationalized\/date["']/,
    /from\s+["']@arnilo\/liveframe\/react["']/,
    /from\s+["']\.\.\/index\.ts["']/,
    /from\s+["']@arnilo\/liveframe-starter["']/,
  ];
  for (const name of [...files.map((f) => join(domDir, f)), join(srcDir, "shared.ts")]) {
    const source = readFileSync(name, "utf8");
    for (const pattern of forbidden) {
      expect(pattern.test(source), `${name} must not match ${pattern}`).toBe(false);
    }
  }
  // Root package entry keeps React separate from the DOM entry.
  const rootIndex = readFileSync(join(srcDir, "index.ts"), "utf8");
  expect(rootIndex).not.toContain("./dom/");
  // Startup registry check passes for both filtered v1 and v2 starter catalogs.
  const v1Impls: DomImplementation[] = [...domLayout, ...domContent, ...domControls];
  const v2Map = new Map<DomImplementation, DomImplementation>([...domContentV2Entries, ...domControlsV2Entries]);
  const v2Impls = v1Impls.map((entry) => v2Map.get(entry) ?? entry);
  expect(() => createDomRenderer({ catalog: filterCatalog(catalog), implementations: v1Impls })).not.toThrow();
  expect(() => createDomRenderer({ catalog: filterCatalog(catalogV2), implementations: v2Impls })).not.toThrow();
});

test("dom_rich_text_sets_no_inner_html_static", () => {
  const files = readdirSync(domDir).filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"));
  const banned = [["inner", "HTML"].join(""), ["outer", "HTML"].join(""), "insertAdjacentHTML", "document.write"];
  for (const name of files) {
    const source = readFileSync(join(domDir, name), "utf8");
    for (const token of banned) expect(source, `${name} must not use ${token}`).not.toContain(token);
  }
});

let server: Bun.Server<undefined>;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [fileURLToPath(new URL("./dom-kinds-client.tsx", import.meta.url))],
    target: "browser",
    conditions: ["liveframe:source"],
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
  });
  const [bundle] = build.outputs;
  if (!build.success || !bundle) throw new AggregateError(build.logs, "DOM kinds page build failed");
  const sheets = Object.values(styles()).join("\n");
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>DOM Kinds</title><style>${sheets}</style></head><body><script type="module" src="/client.js"></script></body></html>`,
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
  await page.waitForFunction(() => !!window.domKinds);
}, 20000);

const mountBoth = (root: UiNode, theme = 0) =>
  page.evaluate(([json, index]) => window.domKinds.mountBoth(json, index), [
    JSON.stringify(tree("dom-kinds", root)),
    theme,
  ] as const);
const intents = () => page.evaluate(() => window.domKinds.intents()) as Promise<{ react: Intent[]; dom: Intent[] }>;

const textNode = (id: string, text: string): UiNode => ({ id, kind: "text", props: { text } });
const setState = (key: string) => ({ onChange: { type: "setState" as const, key } });

/** Builds one surface containing all 28 Task-8 kinds, every variant and axis value, and every slot. */
function allKindsTree(): UiNode {
  const children: UiNode[] = [];
  for (const variant of ["default", "plate", "rule", "callout"])
    children.push({
      id: `root/box-${variant}`,
      kind: "box",
      variant,
      props: { label: `Box ${variant}` },
      children: [textNode(`root/box-${variant}/t`, "Box")],
    });
  children.push(
    {
      id: "root/inline",
      kind: "inline",
      props: { semantics: "nav", label: "Nav" },
      children: [textNode("root/inline/t", "Inline")],
    },
    {
      id: "root/grid",
      kind: "grid",
      props: { semantics: "section", label: "Grid" },
      children: [textNode("root/grid/t", "Grid")],
    },
    {
      id: "root/scroll",
      kind: "scroll",
      props: { label: "Results" },
      children: [textNode("root/scroll/t", "Scrollable")],
    },
    { id: "root/separator", kind: "separator", props: { orientation: "horizontal" } },
    textNode("root/text", "Text"),
    { id: "root/hint", kind: "hint", props: { text: "Helpful hint" } },
    { id: "root/heading", kind: "heading", props: { text: "Title", level: 2 } },
    { id: "root/icon", kind: "icon", props: { name: "check", label: "Done" } },
    { id: "root/image", kind: "image", props: { src: "/logo.png", alt: "Logo" } },
    { id: "root/link", kind: "link", props: { label: "Docs", href: "https://example.com" } },
  );
  for (const variant of ["default", "primary", "ghost"])
    for (const tone of ["neutral", "critical"])
      children.push({
        id: `root/button-${variant}-${tone}`,
        kind: "button",
        variant,
        props: { label: "Action", tone, icon: "check" },
      });
  children.push(
    {
      id: "root/field",
      kind: "textField",
      props: { label: "Draft", value: "hello", describedBy: "root/hint" },
      events: { onChange: { type: "setState", key: "query" }, onCommit: notify("", "message") },
    },
    { id: "root/checkbox", kind: "checkbox", props: { label: "Agree", checked: true } },
    { id: "root/switch", kind: "switch", props: { label: "Notify", checked: true } },
    {
      id: "root/radios",
      kind: "radioGroup",
      props: { label: "Priority", value: "low", describedBy: "root/hint" },
      events: setState("priority"),
      children: [
        { id: "root/radios/low", kind: "radio", props: { label: "Low", value: "low" } },
        { id: "root/radios/high", kind: "radio", props: { label: "High", value: "high" } },
      ],
    },
    {
      id: "root/slider",
      kind: "slider",
      props: { label: "Level", value: 40, valueText: "40 percent" },
      events: setState("level"),
    },
    { id: "root/progress", kind: "progress", props: { label: "Upload", value: 30 } },
    { id: "root/progress-indeterminate", kind: "progress", props: { label: "Waiting" } },
    {
      id: "root/date",
      kind: "dateField",
      props: { label: "Due", value: "2026-11-19", minimum: "2026-01-01" },
      events: setState("due"),
    },
    {
      id: "root/rich",
      kind: "richText",
      props: {
        text: "## Done\n\n**Closed** *three* tasks; see `log` or [report](https://example.com/r).\n\n- one\n- two",
      },
    },
    {
      id: "root/chart-bar",
      kind: "chart",
      props: {
        label: "Closed per day",
        type: "bar",
        labels: ["Mon", "Tue"],
        series: [
          { name: "Closed", values: [3, 5] },
          { name: "Opened", values: [2, 4] },
          { name: "Moved", values: [1, 0] },
          { name: "Dropped", values: [0, 1] },
        ],
      },
    },
    {
      id: "root/chart-line",
      kind: "chart",
      props: {
        label: "Backlog",
        type: "line",
        labels: ["Mon", "Tue"],
        series: [{ name: "Open", values: [8, 6] }],
        summary: "Shrinking.",
      },
    },
    {
      id: "root/table",
      kind: "table",
      props: { label: "Tasks", caption: "Open tasks" },
      children: [
        {
          id: "root/table/head",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/table/head/c0",
              kind: "tableCell",
              props: { header: "column" },
              children: [textNode("root/table/head/c0/t", "Name")],
            },
            {
              id: "root/table/head/c1",
              kind: "tableCell",
              props: { header: "column" },
              children: [textNode("root/table/head/c1/t", "Owner")],
            },
          ],
        },
        {
          id: "root/table/row",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/table/row/c0",
              kind: "tableCell",
              props: { header: "row", span: 2 },
              children: [textNode("root/table/row/c0/t", "Item")],
            },
          ],
        },
      ],
    },
    {
      id: "root/meter",
      kind: "meter",
      props: { label: "Storage", value: 90, low: 20, high: 80, optimum: 10, valueText: "90 of 100 GB" },
    },
    uploadNode("root/upload"),
  );
  return { id: "root", kind: "stack", props: {}, children };
}

test(`dom_and_react_kinds_take_the_same_slot_classes (${browserName})`, async () => {
  await mountBoth(allKindsTree());
  const classesOf = (selector: string) =>
    page.evaluate((rootSelector) => {
      const root = document.querySelector(rootSelector);
      const found = new Set<string>();
      for (const el of root?.querySelectorAll("*") ?? []) {
        for (const cls of el.classList) {
          if (cls.startsWith("lf_") || cls.startsWith("starter-")) {
            if (cls !== "lf_surface" && cls !== "starter-sr-only") found.add(cls);
          }
        }
      }
      return [...found].sort();
    }, selector);

  const reactClasses = await classesOf("#react-host");
  const domClasses = await classesOf("#dom-host");
  expect(domClasses).toEqual(reactClasses);
  // Sanity: every one of the 28 Task-8 kinds contributed its root slot class.
  for (const kind of TASK8_KINDS) {
    expect(
      domClasses.some((cls) => cls.startsWith(`lf_${kind}_`)),
      `missing slot class for ${kind}`,
    ).toBe(true);
  }
});

type ParityCase = {
  readonly kind: (typeof TASK8_KINDS)[number];
  readonly tree: UiNode;
  readonly act?: (host: Locator, page: Page) => Promise<void>;
  readonly expected: Intent[];
  readonly verifyDom?: (dom: Locator, react: Locator) => Promise<void>;
};

const parityCases: readonly ParityCase[] = [
  {
    kind: "box",
    tree: {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        {
          id: "root/source",
          kind: "box",
          props: { label: "Source" },
          drag: { type: "task", value: "t1" },
          children: [textNode("root/source/t", "Task 1")],
        },
        {
          id: "root/target",
          kind: "box",
          props: { label: "Target" },
          events: { onDrop: { type: "action", name: "app.file", args: {}, bind: "id" } },
          drop: { event: "onDrop", accepts: ["task"] },
          children: [textNode("root/target/t", "Done")],
        },
      ],
    },
    async act(host, page) {
      await host.locator('[id$=":root/source"]').focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
    },
    expected: [{ type: "action", name: "app.file", args: { id: "t1" } }],
  },
  {
    kind: "stack",
    tree: {
      id: "root",
      kind: "stack",
      props: { label: "Tasks" },
      events: { onReorder: { type: "action", name: "app.move", args: {}, bindAll: true } },
      children: ["a", "b", "c"].map((key) => ({
        id: `root/${key}`,
        kind: "box",
        props: { label: `Task ${key}` },
        children: [textNode(`root/${key}/t`, `Task ${key}`)],
      })),
    },
    async act(host, page) {
      await host.locator('[id$=":root/a"]').focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Space");
    },
    expected: [{ type: "action", name: "app.move", args: { moved: "a", before: "c" } }],
  },
  {
    kind: "inline",
    tree: {
      id: "root",
      kind: "inline",
      props: { semantics: "nav", label: "Links" },
      children: [textNode("root/t", "Item")],
    },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByRole("navigation", { name: "Links" }).count()).toBe(1);
    },
  },
  {
    kind: "grid",
    tree: {
      id: "root",
      kind: "grid",
      props: { semantics: "section", label: "Cells" },
      children: [textNode("root/t", "Cell")],
    },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByRole("region", { name: "Cells" }).count()).toBe(1);
    },
  },
  {
    kind: "scroll",
    tree: {
      id: "root",
      kind: "scroll",
      props: { label: "Rows", itemCount: 100, itemSize: "size.row", itemStart: 0, step: 5 },
      style: { height: "size.panel" },
      events: { onRange: { type: "setState", key: "range" } },
      children: Array.from({ length: 20 }, (_, i) => textNode(`root/r${i}`, `Row ${i}`)),
    },
    async act(host, page) {
      await host.getByRole("region", { name: "Rows" }).evaluate((el) => {
        el.scrollTop = 18 * 36;
      });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    },
    expected: [{ type: "setState", key: "range", value: { start: 18, end: 28 } }],
  },
  {
    kind: "separator",
    tree: { id: "root", kind: "separator", props: { orientation: "vertical" } },
    expected: [],
    async verifyDom(dom) {
      const sep = dom.getByRole("separator");
      expect(await sep.getAttribute("aria-orientation")).toBe("vertical");
    },
  },
  {
    kind: "text",
    tree: textNode("root", "Hello world"),
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByText("Hello world").isVisible()).toBe(true);
    },
  },
  {
    kind: "hint",
    tree: { id: "root", kind: "hint", props: { text: "Optional hint" } },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.locator("p.lf_hint_default_root").textContent()).toBe("Optional hint");
    },
  },
  {
    kind: "heading",
    tree: { id: "root", kind: "heading", props: { text: "Section", level: 3 } },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByRole("heading", { level: 3, name: "Section" }).count()).toBe(1);
    },
  },
  {
    kind: "icon",
    tree: { id: "root", kind: "icon", props: { name: "check", label: "Complete" } },
    expected: [],
    async verifyDom(dom) {
      const icon = dom.getByRole("img", { name: "Complete" });
      expect(await icon.getAttribute("data-icon")).toBe("check");
      expect(await icon.textContent()).toBe("✓");
    },
  },
  {
    kind: "image",
    tree: { id: "root", kind: "image", props: { src: "/logo.png", alt: "Brand" } },
    expected: [],
    async verifyDom(dom) {
      const img = dom.getByRole("img", { name: "Brand" });
      expect(await img.getAttribute("src")).toBe("/logo.png");
    },
  },
  {
    kind: "link",
    tree: { id: "root", kind: "link", props: { label: "Guide", href: "https://example.com/guide" } },
    expected: [],
    async verifyDom(dom) {
      const link = dom.getByRole("link", { name: "Guide" });
      expect(await link.getAttribute("href")).toBe("https://example.com/guide");
    },
  },
  {
    kind: "button",
    tree: {
      id: "root",
      kind: "button",
      variant: "primary",
      props: { label: "Save", tone: "critical", pressed: true, current: true, icon: "check" },
      events: { onPress: notify("saved") },
      keys: { "mod+s": { event: "onPress" } },
    },
    async act(host) {
      await host.getByRole("button", { name: "Save" }).click();
    },
    expected: [notify("saved")],
    async verifyDom(dom) {
      const btn = dom.getByRole("button", { name: "Save" });
      expect(await btn.getAttribute("aria-pressed")).toBe("true");
      expect(await btn.getAttribute("aria-current")).toBe("true");
      expect(await btn.getAttribute("aria-keyshortcuts")).toMatch(/^(Meta|Control)\+S$/);
    },
  },
  {
    kind: "textField",
    tree: {
      id: "root",
      kind: "textField",
      props: { label: "Draft", value: "initial", maxLength: 5 },
      events: { onChange: { type: "setState", key: "query" }, onCommit: notify("", "message") },
    },
    async act(host) {
      const box = host.getByRole("textbox", { name: "Draft" });
      await box.fill("");
      await box.pressSequentially("😀😀😀😀😀😀");
      await box.press("Enter");
    },
    expected: [{ type: "setState", key: "query", value: "😀😀😀😀😀" }, notify("😀😀😀😀😀")],
  },
  {
    kind: "checkbox",
    tree: {
      id: "root",
      kind: "checkbox",
      props: { label: "Accept", checked: false },
      events: setState("help"),
    },
    async act(host) {
      await host.getByText("Accept", { exact: true }).click();
    },
    expected: [{ type: "setState", key: "help", value: true }],
    async verifyDom(dom) {
      expect(await dom.locator(".lf_checkbox_default_root").getAttribute("data-selected")).toBe("");
    },
  },
  {
    kind: "switch",
    tree: {
      id: "root",
      kind: "switch",
      props: { label: "Live", checked: false },
      events: setState("help"),
    },
    async act(host) {
      await host.getByRole("switch", { name: "Live" }).press("Space");
    },
    expected: [{ type: "setState", key: "help", value: true }],
    async verifyDom(dom) {
      expect(await dom.locator(".lf_switch_default_root").getAttribute("data-selected")).toBe("");
    },
  },
  {
    kind: "radioGroup",
    tree: {
      id: "root",
      kind: "radioGroup",
      props: { label: "Priority", value: "low" },
      events: setState("priority"),
      children: [
        { id: "root/low", kind: "radio", props: { label: "Low", value: "low" } },
        { id: "root/high", kind: "radio", props: { label: "High", value: "high" } },
      ],
    },
    async act(host) {
      await host.getByText("High", { exact: true }).click();
    },
    expected: [{ type: "setState", key: "priority", value: "high" }],
    async verifyDom(dom) {
      expect(await dom.locator(".lf_radio_default_root").nth(1).getAttribute("data-selected")).toBe("");
    },
  },
  {
    kind: "radio",
    tree: {
      id: "root",
      kind: "radioGroup",
      props: { label: "Size", value: "s", orientation: "horizontal" },
      events: setState("priority"),
      children: [
        { id: "root/s", kind: "radio", props: { label: "Small", value: "s" } },
        { id: "root/l", kind: "radio", props: { label: "Large", value: "l" } },
      ],
    },
    async act(host, page) {
      await host.locator(".lf_radio_default_root input").first().focus();
      await page.keyboard.press("ArrowRight");
    },
    expected: [{ type: "setState", key: "priority", value: "l" }],
  },
  {
    kind: "slider",
    tree: {
      id: "root",
      kind: "slider",
      props: { label: "Level", value: 40 },
      events: setState("level"),
    },
    async act(host, page) {
      await host.getByRole("slider", { name: "Level" }).focus();
      await page.keyboard.press("ArrowRight");
    },
    expected: [{ type: "setState", key: "level", value: 41 }],
  },
  {
    kind: "progress",
    tree: { id: "root", kind: "progress", props: { label: "Sync", value: 30, valueText: "30%" } },
    expected: [],
    async verifyDom(dom) {
      const bar = dom.getByRole("progressbar", { name: "Sync" });
      expect(await bar.getAttribute("aria-valuenow")).toBe("30");
      expect(await bar.getAttribute("aria-valuetext")).toBe("30%");
    },
  },
  {
    kind: "dateField",
    tree: {
      id: "root",
      kind: "dateField",
      props: { label: "Due", value: "2026-11-19" },
      events: setState("due"),
    },
    async act(host, page) {
      const day = host.getByRole("spinbutton", { name: /day/i });
      await day.focus();
      await page.keyboard.press("ArrowUp");
      for (const name of [/day/i, /month/i, /year/i])
        for (let i = 0; i < 4; i++) await host.getByRole("spinbutton", { name }).press("Backspace");
    },
    expected: [
      { type: "setState", key: "due", value: "2026-11-20" },
      { type: "setState", key: "due", value: "2026-11-02" },
      { type: "setState", key: "due", value: "" },
    ],
  },
  {
    kind: "richText",
    tree: { id: "root", kind: "richText", props: { text: "# Heading\n\n**Bold** and [link](/docs)." } },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByRole("heading", { level: 3, name: "Heading" }).count()).toBe(1);
      expect(await dom.getByRole("link", { name: "link" }).getAttribute("href")).toBe("/docs");
    },
  },
  {
    kind: "chart",
    tree: {
      id: "root",
      kind: "chart",
      props: {
        label: "Tasks",
        type: "bar",
        labels: ["Mon", "Tue"],
        series: [{ name: "Closed", values: [3, 5] }],
        summary: "Rising.",
      },
    },
    expected: [],
    async verifyDom(dom) {
      const img = dom.getByRole("img", { name: "Tasks" });
      expect(await img.locator("title").textContent()).toBe("Tasks");
      expect(await img.locator("desc").textContent()).toBe("Rising. Closed: Mon 3, Tue 5");
      expect(await img.locator("rect").count()).toBe(2);
    },
  },
  {
    kind: "table",
    tree: {
      id: "root",
      kind: "table",
      props: { label: "Items", caption: "All items" },
      children: [
        {
          id: "root/r",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/r/c",
              kind: "tableCell",
              props: { header: "column" },
              children: [textNode("root/r/c/t", "Name")],
            },
          ],
        },
      ],
    },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.getByRole("table", { name: "Items" }).count()).toBe(1);
      expect(await dom.locator("caption").textContent()).toBe("All items");
    },
  },
  {
    kind: "tableRow",
    tree: {
      id: "root",
      kind: "table",
      props: { label: "Rows" },
      children: [
        {
          id: "root/r1",
          kind: "tableRow",
          props: {},
          children: [{ id: "root/r1/c", kind: "tableCell", props: {}, children: [textNode("root/r1/c/t", "A")] }],
        },
      ],
    },
    expected: [],
    async verifyDom(dom) {
      expect(await dom.locator("tbody tr.lf_tableRow_default_root").count()).toBe(1);
    },
  },
  {
    kind: "tableCell",
    tree: {
      id: "root",
      kind: "table",
      props: { label: "Cells" },
      children: [
        {
          id: "root/r1",
          kind: "tableRow",
          props: {},
          children: [
            {
              id: "root/r1/c",
              kind: "tableCell",
              props: { header: "row", span: 2 },
              children: [textNode("root/r1/c/t", "Wide")],
            },
          ],
        },
      ],
    },
    expected: [],
    async verifyDom(dom) {
      const th = dom.locator("th.lf_tableCell_default_root");
      expect(await th.getAttribute("scope")).toBe("row");
      expect(await th.getAttribute("colspan")).toBe("2");
    },
  },
  {
    kind: "meter",
    tree: {
      id: "root",
      kind: "meter",
      props: {
        label: "Storage",
        value: 90,
        minimum: 0,
        maximum: 200,
        high: 80,
        optimum: 10,
        valueText: "90 of 200 GB",
      },
    },
    expected: [],
    async verifyDom(dom) {
      const meter = dom.getByRole("meter", { name: "Storage" });
      expect(await meter.getAttribute("aria-valuenow")).toBe("90");
      expect(await meter.getAttribute("aria-valuemin")).toBe("0");
      expect(await meter.getAttribute("aria-valuemax")).toBe("200");
      expect(await meter.getAttribute("aria-valuetext")).toBe("90 of 200 GB");
      expect(await dom.locator(".lf_meter_default_fill").getAttribute("data-invalid")).toBe("");
    },
  },
  {
    kind: "upload",
    tree: uploadNode("root"),
    async act(host) {
      await host.locator("input[type=file]").setInputFiles({
        name: "report.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n"),
      });
      await host.getByText("Uploaded report.pdf.").waitFor();
    },
    expected: [{ type: "action", name: "app.attach", args: { file: { $handle: "uploaded-1", of: "app.files" } } }],
  },
];

test(`each_dom_kind_emits_the_same_events_and_values_as_react (${browserName})`, async () => {
  expect(parityCases.map((c) => c.kind).sort()).toEqual([...TASK8_KINDS].sort());
  const react = page.locator("#react-host");
  const dom = page.locator("#dom-host");
  for (const item of parityCases) {
    await mountBoth(item.tree);
    let reactIntents: Intent[] = [];
    let domIntents: Intent[] = [];
    if (item.act) {
      await item.act(react, page);
      reactIntents = (await intents()).react;
      await mountBoth(item.tree);
      await item.act(dom, page);
      domIntents = (await intents()).dom;
    } else {
      const both = await intents();
      reactIntents = both.react;
      domIntents = both.dom;
    }
    expect(reactIntents, `${item.kind}: react intents`).toEqual(item.expected);
    expect(domIntents, `${item.kind}: dom intents must match react`).toEqual(reactIntents);
    if (item.verifyDom) await item.verifyDom(dom, react);
  }
}, 30000);

test(`dom_controls_handle_edge_cases_like_react (${browserName})`, async () => {
  const dom = page.locator("#dom-host");
  // Slider inverted bounds clamp & disable; pointer drag emits once on release.
  await mountBoth({
    id: "root",
    kind: "slider",
    props: { label: "Clamped", minimum: 50, maximum: 10, value: 80 },
    events: setState("level"),
  });
  const clamped = dom.getByRole("slider", { name: "Clamped" });
  expect(await clamped.inputValue()).toBe("50");
  expect(await clamped.isDisabled()).toBe(true);

  await mountBoth({
    id: "root",
    kind: "slider",
    props: { label: "Volume", minimum: 0, maximum: 100, value: 10 },
    events: setState("level"),
  });
  const box = await dom.locator(".lf_slider_default_track").boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 3 });
    expect((await intents()).dom).toEqual([]);
    await page.mouse.up();
    const afterDrag = (await intents()).dom;
    expect(afterDrag).toHaveLength(1);
    expect(afterDrag[0]?.type).toBe("setState");
  }

  // DateField impossible date draws empty placeholders; out-of-range sets data-invalid.
  await mountBoth({ id: "root", kind: "dateField", props: { label: "Due", value: "2026-02-30" } });
  const segments = dom.locator(".lf_dateField_default_segment[role=spinbutton]");
  expect(await segments.count()).toBe(3);
  for (const seg of await segments.all()) expect(await seg.getAttribute("data-placeholder")).toBe("");

  await mountBoth({
    id: "root",
    kind: "dateField",
    props: { label: "Due", value: "2026-11-19", maximum: "2026-01-01" },
  });
  expect(await dom.locator(".lf_dateField_default_root").getAttribute("data-invalid")).toBe("");

  // Upload over maxBytes never calls uploader and emits nothing.
  await mountBoth(uploadNode("root"));
  await dom.locator("input[type=file]").setInputFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(1048577),
  });
  await dom.getByText("big.pdf is larger than 1 MB.").waitFor();
  expect((await intents()).dom).toEqual([]);
});

test(`dom_rich_text_sets_no_inner_html (${browserName})`, async () => {
  const payload =
    '<img src=x onerror="window.xss=1"> and <script>window.xss=2</script> **<b>bold</b>** [evil](javascript:alert(1))';
  await mountBoth({ id: "root", kind: "richText", props: { text: payload } });
  const dom = page.locator("#dom-host");
  expect(await dom.locator("img, script, b, a").count()).toBe(0);
  const text = await dom.locator(".lf_richText_default_root").textContent();
  expect(text).toContain('<img src=x onerror="window.xss=1">');
  expect(text).toContain("<b>bold</b>");
  expect(text).toContain("[evil](javascript:alert(1))");
  expect(await dom.locator("strong").textContent()).toBe("<b>bold</b>");
  expect(await page.evaluate(() => (window as { xss?: unknown }).xss)).toBeUndefined();
});

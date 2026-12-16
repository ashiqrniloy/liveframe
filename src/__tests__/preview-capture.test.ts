import { afterAll, expect, test } from "bun:test";
import {
  type CaptureAxes,
  CaptureError,
  type CellLayout,
  capture,
  captureRequestAllowed,
  playwrightBackend,
} from "@arnilo/liveframe/preview/capture";
import { fakeCapture } from "./fixtures/capture-backend.ts";

const axes: CaptureAxes = {
  scenarios: ["a b", "a-b"],
  widths: [360, 768],
  themes: ["light", "dark"],
  designSystems: ["plain", "other"],
  urlKey: "draft",
};
const url = "https://example.test/preview?keep=yes";
const servers: ReturnType<typeof Bun.serve>[] = [];
afterAll(() => {
  for (const server of servers) server.stop(true);
});
test("capture_with_fake_backend_covers_contract", async () => {
  const fake = fakeCapture(axes);
  const result = await capture(url, {
    backend: fake.backend,
    widths: [360],
    themes: ["dark"],
    designSystems: ["other"],
  });
  expect(result.index.cells).toHaveLength(2);
  expect(result.index.cells.map((cell) => cell.png)).toEqual(["a-b_360_dark_other.png", "a-b_360_dark_other-2.png"]);
  expect(result.files.size).toBe(5);
  expect(JSON.parse(new TextDecoder().decode(result.files.get("index.json")))).toEqual(result.index);
  expect(fake.opened.map((target) => new URL(target).searchParams.get("draft.scenario"))).toEqual([null, "a b", "a-b"]);
  expect(fake.opened.every((target) => new URL(target).searchParams.get("keep") === "yes")).toBe(true);
  expect(fake.waited).toEqual(["[data-lf-ready]", "[data-lf-ready]", "[data-lf-ready]"]);
  expect(fake.closed).toEqual(fake.opened);
  expect(fake.backendClosed).toBe(1);
});

test.each([{ scenarios: ["missing"] }, { widths: [1] }, { themes: ["missing"] }, { designSystems: ["missing"] }])(
  "capture_rejects_unknown_axis: %j",
  async (options) => {
    const fake = fakeCapture();
    await expect(capture(url, { backend: fake.backend, ...options })).rejects.toMatchObject({ kind: "unknown-name" });
    expect(fake.shots).toBe(0);
    expect(fake.closed).toEqual(fake.opened);
    expect(fake.backendClosed).toBe(1);
  },
);

test("capture_bounds_cells_before_screenshots", async () => {
  const fake = fakeCapture();
  await expect(capture(url, { backend: fake.backend, maxCells: 1 })).rejects.toMatchObject({ kind: "limit-exceeded" });
  expect(fake.shots).toBe(0);
});

test("capture_records_null_snapshot", async () => {
  const fake = fakeCapture(undefined, null);
  const { index, files } = await capture(url, { backend: fake.backend, scenarios: ["empty"], widths: [360] });
  expect(index.cells).toHaveLength(1);
  expect(index.cells[0]?.snapshot).toBeNull();
  expect([...files.keys()]).toEqual(["empty_360_light_plain.png", "index.json"]);
});

test("capture_controlled_page_keeps_shown_scenario", async () => {
  const fake = fakeCapture({ ...axes, controlled: true, shown: "a b" });
  const { index } = await capture(url, { backend: fake.backend });
  expect(index.cells.every((cell) => cell.scenario === "a b")).toBe(true);
  expect(fake.opened).toEqual([url]);
  await expect(capture(url, { backend: fake.backend, scenarios: ["a-b"] })).rejects.toMatchObject({
    kind: "not-found",
  });
});

test("capture_closes_sessions_and_backend_on_failure", async () => {
  const fake = fakeCapture();
  const open = fake.backend.open;
  fake.backend.open = async (target) => ({
    ...(await open(target)),
    async waitReady() {
      throw new CaptureError("not-found", "never ready");
    },
  });
  await expect(capture(url, { backend: fake.backend })).rejects.toThrow("never ready");
  expect(fake.closed).toEqual(fake.opened);
  expect(fake.backendClosed).toBe(1);
});

test("capture_subpath_imports_without_playwright", () => {
  const run = Bun.spawnSync(
    [
      "bun",
      "--conditions",
      "liveframe:source",
      "--preload",
      "./src/__tests__/fixtures/no-playwright.ts",
      "--eval",
      'const m = await import("@arnilo/liveframe/preview/capture"); if (typeof m.capture !== "function") throw Error("missing capture")',
    ],
    { stderr: "pipe" },
  );
  expect(run.stderr.toString()).toBe("");
  expect(run.exitCode).toBe(0);
});

test("capture_preserves_cell_errors", async () => {
  const fake = fakeCapture();
  const open = fake.backend.open;
  const errors = [{ kind: "invalid-prop" as const, pointer: "/root/props/text", message: "bad text", nodeId: "root" }];
  fake.backend.open = async (target) => {
    const session = await open(target);
    return {
      ...session,
      async cells() {
        return (await session.cells()).map((cell) => ({ ...cell, errors }));
      },
    };
  };
  const { index } = await capture(url, { backend: fake.backend });
  expect(index.cells.every((cell) => cell.errors === errors)).toBe(true);
});

test("capture_closes_backend_when_open_fails", async () => {
  const fake = fakeCapture();
  fake.backend.open = async () => {
    throw new Error("cannot open");
  };
  await expect(capture(url, { backend: fake.backend })).rejects.toThrow("cannot open");
  expect(fake.backendClosed).toBe(1);
});

const layoutOf = (width: number): CellLayout => ({
  width,
  height: 100,
  overflowX: false,
  overflowing: [],
  nodes: [{ id: "n1", x: 0, y: 0, width, height: 40 }],
});
const decode = (bytes: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(bytes));

test("layout_off_results_unchanged", async () => {
  const withMethod = await capture(url, { backend: fakeCapture(axes, '- text "Hello"', layoutOf).backend });
  const without = await capture(url, { backend: fakeCapture(axes).backend });
  expect(withMethod.index).toEqual(without.index);
  expect([...withMethod.files.keys()]).toEqual([...without.files.keys()]);
  expect(withMethod.index.cells.every((cell) => !("layout" in cell))).toBe(true);
});

test("layout_on_writes_a_file_per_cell", async () => {
  const result = await capture(url, {
    backend: fakeCapture(axes, '- text "Hello"', layoutOf).backend,
    scenarios: ["a b"],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
    layout: true,
  });
  expect(result.index.cells).toEqual([expect.objectContaining({ layout: "a-b_360_light_plain.layout.json" })]);
  expect(decode(result.files.get("a-b_360_light_plain.layout.json"))).toEqual(layoutOf(360));
  expect(decode(result.files.get("index.json"))).toEqual(result.index);
});

test("custom_backend_without_layout_gives_null", async () => {
  const result = await capture(url, { backend: fakeCapture(axes).backend, layout: true });
  expect(result.index.cells.every((cell) => cell.layout === null)).toBe(true);
  expect([...result.files.keys()].some((name) => name.endsWith(".layout.json"))).toBe(false);
});

test("layout_over_bound_is_limit_exceeded", async () => {
  const huge = (width: number): CellLayout => ({
    ...layoutOf(width),
    nodes: Array.from({ length: 6000 }, (_, i) => ({ id: `node-${i}`, x: 0, y: i, width, height: 1 })),
  });
  const error = await capture(url, {
    backend: fakeCapture(axes, null, huge).backend,
    scenarios: ["a b"],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
    layout: true,
  }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(CaptureError);
  expect(error).toMatchObject({ kind: "limit-exceeded", pointer: "/layout" });
  expect((error as Error).message).toContain("a b 360 light plain");
});

test.each([
  ["a non-finite number", { ...layoutOf(1), height: Number.NaN }],
  ["a missing field", { width: 1, height: 1, overflowX: false, nodes: [] }],
  ["an extra field", { ...layoutOf(1), text: "page content" }],
  ["a node with an extra field", { ...layoutOf(1), nodes: [{ id: "n", x: 0, y: 0, width: 1, height: 1, text: "t" }] }],
])("layout_rejects_malformed_backend_result: %s", async (_name, bad) => {
  const fake = fakeCapture(axes, null, () => bad as unknown as CellLayout);
  await expect(capture(url, { backend: fake.backend, layout: true })).rejects.toThrow(/layout/i);
});

test("media_axes_multiply_cells_and_respect_max_cells", async () => {
  const fake = fakeCapture(axes);
  const { index, files } = await capture(url, {
    backend: fake.backend,
    scenarios: ["a b"],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
    media: { textScale: [1, 2], forcedColors: ["none", "active"] },
  });
  expect(index.cells.map((cell) => cell.media)).toEqual([
    { textScale: 1, forcedColors: "none" },
    { textScale: 1, forcedColors: "active" },
    { textScale: 2, forcedColors: "none" },
    { textScale: 2, forcedColors: "active" },
  ]);
  expect(index.cells.map((cell) => cell.png)).toEqual([
    "a-b_360_light_plain_text1_forced-none.png",
    "a-b_360_light_plain_text1_forced-active.png",
    "a-b_360_light_plain_text2_forced-none.png",
    "a-b_360_light_plain_text2_forced-active.png",
  ]);
  expect([...files.keys()].filter((name) => name.endsWith(".png"))).toHaveLength(4);
  // One session per media point, plus the discovery session that stays on the page defaults.
  expect(fake.opened).toHaveLength(5);
  expect(fake.emulated).toEqual(index.cells.map((cell) => cell.media!));
  const bounded = fakeCapture(axes);
  await expect(
    capture(url, {
      backend: bounded.backend,
      scenarios: ["a b"],
      widths: [360],
      themes: ["light"],
      designSystems: ["plain"],
      media: { textScale: [1, 2], forcedColors: ["none", "active"] },
      maxCells: 3,
    }),
  ).rejects.toMatchObject({ kind: "limit-exceeded" });
  expect(bounded.shots).toBe(0);
  expect(bounded.emulated).toEqual([]);
});

test("media_absent_calls_are_unchanged", async () => {
  const fake = fakeCapture(axes);
  const { index } = await capture(url, { backend: fake.backend, scenarios: ["a b"], widths: [360] });
  expect(index.cells.every((cell) => !("media" in cell))).toBe(true);
  expect(fake.emulated).toEqual([]);
  expect(fake.opened).toHaveLength(2);
});

test("backend_without_emulate_refuses_media_with_typed_error", async () => {
  const fake = fakeCapture(axes);
  const open = fake.backend.open;
  fake.backend.open = async (target) => {
    const { emulate: _, ...session } = await open(target);
    return session;
  };
  await expect(
    capture(url, { backend: fake.backend, media: { textScale: [2], forcedColors: ["active"] } }),
  ).rejects.toMatchObject({
    kind: "not-found",
    pointer: "/media",
    message: expect.stringContaining("textScale, forcedColors"),
  });
  expect(fake.shots).toBe(0);
  expect(fake.closed).toEqual(fake.opened);
  expect(fake.backendClosed).toBe(1);
});

test("invalid_media_values_are_unknown_name", async () => {
  for (const media of [
    { textScale: [0] },
    { textScale: ["2"] },
    { forcedColors: ["auto"] },
    { reducedMotion: [] },
  ] as never[]) {
    const fake = fakeCapture(axes);
    await expect(capture(url, { backend: fake.backend, media })).rejects.toMatchObject({ kind: "unknown-name" });
    expect(fake.shots).toBe(0);
  }
});

test("text_scale_two_doubles_root_font", async () => {
  const page = previewPage();
  const backend = playwrightBackend(await import("playwright"));
  try {
    const session = await backend.open(page);
    await session.emulate?.({ textScale: 2 });
    await session.waitReady("[data-lf-ready]");
    const [cell] = await session.cells();
    const size = await cell!.handle.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    expect(size).toBe("32px");
    await session.close();
  } finally {
    await backend.close?.();
  }
}, 60000);

test("forced_colors_cell_differs_and_reports_media", async () => {
  const page = previewPage();
  const backend = playwrightBackend(await import("playwright"));
  try {
    const { index, files } = await capture(page, {
      backend,
      scenarios: ["one"],
      widths: [360],
      themes: ["light"],
      designSystems: ["plain"],
      media: { forcedColors: ["none", "active"] },
    });
    expect(index.cells.map((cell) => cell.media)).toEqual([{ forcedColors: "none" }, { forcedColors: "active" }]);
    const pngs = index.cells.map((cell) => Buffer.from(files.get(cell.png)!).toString("base64"));
    expect(new Set(pngs).size).toBe(2);
  } finally {
    await backend.close?.();
  }
}, 60000);

/** A page whose background flips under forced colours, so the two cells must differ. */
function previewPage(): string {
  const axes = { scenarios: ["one"], widths: [360], themes: ["light"], designSystems: ["plain"] };
  const cell = { scenario: "one", width: 360, theme: "light", designSystem: "plain" };
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      new Response(
        `<!doctype html><style>[data-lf-cell]{background:#fff;forced-color-adjust:none}@media (forced-colors: active){[data-lf-cell]{background:#000}}</style>
<main data-lf-ready data-lf-preview='${JSON.stringify(axes)}'><div data-lf-cell='${JSON.stringify(cell)}'>Hello</div></main>`,
        { headers: { "content-type": "text/html" } },
      ),
  });
  servers.push(server);
  return server.url.href;
}

test("capture_errors_hold_no_host_text", async () => {
  const hostText = "/home/operator/.cache/ms-playwright/chromium-1/chrome http://127.0.0.1:4321/secret";
  const page = {
    goto: () => Promise.reject(new Error(`net::ERR_CONNECTION_REFUSED at ${hostText}`)),
    close: async () => {},
  };
  const fake = (launch: () => Promise<unknown>) => playwrightBackend({ chromium: { launch } } as never);
  const missing = fake(() => Promise.reject(new Error(`Executable doesn't exist at ${hostText}`)));
  const context = { route: async () => {}, routeWebSocket: async () => {}, newPage: async () => page };
  const unreachable = fake(async () => ({ newContext: async () => context }));
  for (const backend of [missing, unreachable]) {
    const error = await backend.open(`http://127.0.0.1:4321/secret`).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CaptureError);
    expect(error).toMatchObject({ kind: "not-found" });
    expect((error as Error).message).not.toMatch(/\/home|127\.0\.0\.1|secret|net::/);
  }
});

test("capture_backend_receives_the_allowlist", async () => {
  const fake = fakeCapture(axes);
  await capture(url, { backend: fake.backend, scenarios: ["a b"], allowHosts: ["cdn.example.com", "*.img.test"] });
  expect(fake.openOptions.length).toBeGreaterThan(1);
  for (const options of fake.openOptions) expect(options).toEqual({ allowHosts: ["cdn.example.com", "*.img.test"] });
  const defaults = fakeCapture(axes);
  await capture(url, { backend: defaults.backend, scenarios: ["a b"] });
  for (const options of defaults.openOptions) expect(options).toEqual({ allowHosts: [] });
});

test("capture_refuses_a_malformed_allowlist_before_opening", async () => {
  for (const [allowHosts, pointer] of [
    ["cdn.example.com", "/allowHosts"],
    [["CDN.example.com"], "/allowHosts/0"],
    [["ok.test", "http://x.test"], "/allowHosts/1"],
    [Array.from({ length: 65 }, (_, i) => `h${i}.test`), "/allowHosts"],
  ] as const) {
    const fake = fakeCapture(axes);
    const error = await capture(url, { backend: fake.backend, allowHosts: allowHosts as never }).catch((e) => e);
    expect(error).toBeInstanceOf(CaptureError);
    expect(error).toMatchObject({ kind: "unknown-name", pointer });
    expect(fake.opened).toEqual([]);
  }
});

test("capture_request_matcher_allows_the_origin_and_listed_hosts_only", () => {
  const page = "http://127.0.0.1:4000/preview?scenario=a";
  const allowed = (request: string, hosts: readonly string[] = []) => captureRequestAllowed(page, request, hosts);
  expect(allowed("http://127.0.0.1:4000/app.js")).toBe(true);
  expect(allowed("ws://127.0.0.1:4000/hmr")).toBe(true);
  expect(allowed("data:image/png;base64,AAAA")).toBe(true);
  expect(allowed("blob:http://127.0.0.1:4000/1")).toBe(true);
  expect(allowed("http://127.0.0.1:4001/app.js")).toBe(false);
  expect(allowed("https://127.0.0.1:4000/app.js")).toBe(false);
  expect(allowed("https://cdn.example.com/a.png")).toBe(false);
  expect(allowed("https://cdn.example.com/a.png", ["cdn.example.com"])).toBe(true);
  expect(allowed("wss://a.img.test/s", ["*.img.test"])).toBe(true);
  expect(allowed("https://img.test/a.png", ["*.img.test"])).toBe(false);
  expect(allowed("https://user@cdn.example.com/a.png", ["cdn.example.com"])).toBe(false);
  expect(allowed("ftp://cdn.example.com/a", ["cdn.example.com"])).toBe(false);
  expect(allowed("not a url", ["cdn.example.com"])).toBe(false);
});

/** A raw TCP listener that counts connections: it sees any request, plain or TLS, and answers none. */
function counter() {
  let connections = 0;
  const listener = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      open(socket) {
        connections++;
        socket.end();
      },
      data() {},
    },
  });
  return {
    origin: `127.0.0.1:${listener.port}`,
    get connections() {
      return connections;
    },
    stop: () => listener.stop(true),
  };
}

/**
 * A preview page that reaches `elsewhere` by image, stylesheet, iframe, fetch and WebSocket, and its own origin by
 * stylesheet and image. It becomes ready only after each attempt settles, so a request that is let through has
 * reached its server by then.
 */
function reachingPage(elsewhere: string) {
  const axes = { scenarios: ["one"], widths: [360], themes: ["light"], designSystems: ["plain"] };
  const cell = { scenario: "one", width: 360, theme: "light", designSystem: "plain" };
  const own: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const path = new URL(request.url).pathname;
      own.push(path);
      if (path === "/own.css")
        return new Response("main{color:rgb(1, 2, 3)}", { headers: { "content-type": "text/css" } });
      if (path === "/own.svg")
        return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>', {
          headers: { "content-type": "image/svg+xml" },
        });
      return new Response(
        `<!doctype html><link rel="stylesheet" href="/own.css"><link rel="stylesheet" href="http://${elsewhere}/x.css">
<main data-lf-preview='${JSON.stringify(axes)}'><div data-lf-cell='${JSON.stringify(cell)}'>Hello<img id="own" src="/own.svg"><iframe src="http://${elsewhere}/frame"></iframe></div></main>
<script>
const settle = (src) => new Promise((done) => { const image = new Image(); image.onload = image.onerror = done; image.src = src; });
const socket = new Promise((done) => { try { const ws = new WebSocket("ws://${elsewhere}/ws"); ws.onopen = ws.onerror = ws.onclose = done; } catch { done(); } });
Promise.allSettled([fetch("http://${elsewhere}/data").catch(() => {}), settle("http://${elsewhere}/i.png"), settle("https://${elsewhere}/tls.png"), settle("/own.svg"), socket])
  .then(() => new Promise((done) => setTimeout(done, 200)))
  .then(() => document.querySelector("main").setAttribute("data-lf-ready", ""));
</script>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  });
  servers.push(server);
  return { url: server.url.href, own };
}

const oneCell = { scenarios: ["one"], widths: [360], themes: ["light"], designSystems: ["plain"] } as const;

test("capture_makes_no_request_to_an_off_list_host", async () => {
  const listening = counter();
  try {
    const page = reachingPage(listening.origin);
    const backend = playwrightBackend(await import("playwright"));
    try {
      await capture(page.url, { backend, ...oneCell });
    } finally {
      await backend.close?.();
    }
    expect(listening.connections).toBe(0);
    // The control: listing the host lets the same page reach it, so a zero above is the routing's doing.
    const allowing = playwrightBackend(await import("playwright"));
    try {
      await capture(page.url, { backend: allowing, ...oneCell, allowHosts: ["127.0.0.1"] });
    } finally {
      await allowing.close?.();
    }
    expect(listening.connections).toBeGreaterThan(0);
  } finally {
    listening.stop();
  }
}, 120000);

test("capture_allows_the_preview_page_origin_by_default", async () => {
  const listening = counter();
  const page = reachingPage(listening.origin);
  const backend = playwrightBackend(await import("playwright"));
  try {
    const session = await backend.open(page.url, { allowHosts: [] });
    await session.waitReady("[data-lf-ready]");
    const [cell] = await session.cells();
    const loaded = await cell!.handle.evaluate(() => ({
      color: getComputedStyle(document.querySelector("main") as Element).color,
      image: (document.getElementById("own") as HTMLImageElement).naturalWidth,
    }));
    expect(loaded).toEqual({ color: "rgb(1, 2, 3)", image: 4 });
    expect(page.own).toContain("/own.css");
    await session.close();
  } finally {
    await backend.close?.();
    listening.stop();
  }
  expect(listening.connections).toBe(0);
}, 60000);

test("capture_without_local_is_byte_identical_in_its_index", async () => {
  const plain = await capture(url, { backend: fakeCapture(axes).backend });
  const fake = fakeCapture(axes);
  const seeded = await capture(url, { backend: fake.backend, local: { open: true } });
  expect(seeded.files.get("index.json")).toEqual(plain.files.get("index.json"));
  for (const href of fake.opened.slice(1)) {
    const target = new URL(href);
    expect(target.searchParams.has("draft.local")).toBe(false);
    expect(new URLSearchParams(target.hash.slice(1)).get("draft.local")).toBe('{"open":true}');
  }
  const controlled = fakeCapture({ ...axes, controlled: true, shown: "a b" });
  await expect(capture(url, { backend: controlled.backend, local: {} })).rejects.toMatchObject({
    kind: "not-found",
    pointer: "/local",
  });
  expect(controlled.shots).toBe(0);
});

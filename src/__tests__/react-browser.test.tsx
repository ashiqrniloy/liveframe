import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { renderToReadableStream, renderToString } from "react-dom/server";
import { primitives } from "../../proof/css/sheets.ts";
import { baseCss, designSystemCss, themeCss } from "../css/index.ts";
import type { Catalog, DesignSystem, Result, Theme, TreePatch, UiNode } from "../index.ts";
import { browserName, launchBrowser, measureSwitching } from "./fixtures/browser.ts";
import { lateText, StreamDocument } from "./fixtures/react-streaming.tsx";
import type { Computed, Style } from "./fixtures/react-style-client.tsx";
import { hydrationTree, renderer, surfaceProps, tree as surfaceTree } from "./fixtures/react-surface.tsx";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const catalog: Catalog = await read("catalog");
function css(result: Result<string>) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const sheets = [css(baseCss(catalog))];
for (const name of ["certified", "rack"]) {
  const theme: Theme = await read(`${name}.theme`);
  const system: DesignSystem = await read(`${name}.design-system`);
  sheets.push(css(themeCss(theme, catalog)), css(designSystemCss(system, { catalog, registry: {} })));
}
// Rack with alpha modifiers, including alpha 0, on the parts that reach every colour channel.
const rack: DesignSystem = await read("rack.design-system");
const px = { value: 1, unit: "px" } as const;
const modifiers: DesignSystem = {
  ...rack,
  id: "modifiers",
  recipes: {
    ...rack.recipes,
    "button.default.root.rest": {
      backgroundColor: "surface.base",
      borderColor: { role: "border.hairline", alpha: 0 },
      textColor: { role: "text.primary", alpha: 0 },
      shadow: [{ color: { role: "surface.base", alpha: 0.25 }, offsetX: px, offsetY: px, blur: px, spread: px }],
    },
    "button.default.label.rest": { placeholderColor: { role: "text.muted", alpha: 0 } },
  },
};
sheets.push(css(designSystemCss(modifiers, { catalog, registry: {} })));

const { Surface } = renderer();

test("confirmation_is_single_flight_preserves_origin_and_drops_after_unmount", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.confirmationTest);
    await page.evaluate(() => window.confirmationTest.mount());
    await page.getByRole("button", { name: /^Confirm / }).click();
    await page.evaluate(() => window.confirmationTest.advance());
    await page.getByRole("button", { name: /^Confirm / }).click();
    expect(await page.evaluate(() => window.confirmationTest.requests())).toEqual([
      {
        intent: { type: "action", name: "tasks.escalate", args: { id: "t1", reason: "review" } },
        meta: { confirm: true, irreversible: true },
      },
    ]);
    expect(await page.evaluate(() => window.confirmationTest.emissions())).toEqual([]);
    await page.getByRole("button", { name: /^Direct / }).click();
    await page.getByRole("button", { name: /^State / }).click();
    await page.evaluate(() => window.confirmationTest.approve(true));
    await page.waitForFunction(() => window.confirmationTest.emissions().length === 3);
    expect(await page.evaluate(() => window.confirmationTest.emissions().map(({ origin }) => origin.revision))).toEqual(
      [2, 2, 1],
    );
    // Only the approved emit is marked confirmed; every emit carries a fresh intent id from `getRandomValues`.
    const origins = await page.evaluate(() => window.confirmationTest.emissions().map(({ origin }) => origin));
    expect(origins.map(({ confirmed }) => confirmed === true)).toEqual([false, false, true]);
    expect(new Set(origins.map(({ intentId }) => intentId)).size).toBe(3);
    for (const { intentId } of origins) expect(intentId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await page.getByRole("button", { name: /^Confirm / }).click();
    await page.evaluate(() => {
      window.confirmationTest.unmount();
      window.confirmationTest.approve(true);
    });
    expect(await page.evaluate(() => window.confirmationTest.emissions().length)).toBe(3);
  } finally {
    await page.close();
  }
});

test("unconfirmed_action_never_reaches_on_intent_and_confirm_throw_raises_nothing", async () => {
  for (const outcome of ["false", "reject", "throw", "disabled"]) {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    try {
      await page.goto(server.url.href);
      await page.waitForFunction(() => !!window.confirmationTest);
      await page.evaluate((outcome) => {
        window.confirmationTest.mount(outcome !== "disabled");
        if (outcome === "throw") window.confirmationTest.throwNext();
      }, outcome);
      await page.getByRole("button", { name: /^Confirm / }).click();
      await page.evaluate((outcome) => {
        if (outcome === "false") window.confirmationTest.approve(false);
        if (outcome === "reject") window.confirmationTest.reject();
      }, outcome);
      // Without `confirm`, a confirm-required action is refused, not sent unprompted (spec §11).
      expect(await page.evaluate(() => window.confirmationTest.emissions().length)).toBe(0);
      expect(errors).toEqual([]);
      if (outcome !== "disabled") {
        await page.getByRole("button", { name: /^Confirm / }).click();
        expect(await page.evaluate(() => window.confirmationTest.requests().length)).toBe(2);
      }
    } finally {
      await page.close();
    }
  }
}, 30000);
test("form_submit_carries_all_fields", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!window.surfaceTest);
    await page.evaluate(() => window.surfaceTest.mountForm());
    await page.getByRole("textbox", { name: "Reason" }).fill("edited local draft");
    await page.getByRole("checkbox", { name: "Confirm" }).check();
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([]);
    await page.getByRole("button", { name: "Submit fields" }).click();
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([
      { type: "action", name: "form.submit", args: { id: "row", reason: "edited local draft", confirm: true } },
    ]);
  } finally {
    await page.close();
  }
});
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let releaseLate = () => {};
beforeAll(async () => {
  const bundles = await Promise.all(
    ["react-client.tsx", "react-streaming-client.tsx", "react-style-client.tsx"].map(async (name) => {
      const build = await Bun.build({
        entrypoints: [new URL(`./fixtures/${name}`, import.meta.url).pathname],
        target: "browser",
        // The streaming client is also inlined as a classic script, where top-level names would be globals.
        format: name === "react-streaming-client.tsx" ? "iife" : "esm",
      });
      if (!build.success) throw new AggregateError(build.logs);
      const output = build.outputs[0];
      if (!output) throw new Error("Missing bundle");
      return output.text();
    }),
  );
  const [bundle, streamBundle, styleBundle] = bundles;
  if (bundle === undefined || streamBundle === undefined || styleBundle === undefined)
    throw new Error("Missing bundle");
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === "/stream-client.js")
        return new Response(streamBundle, { headers: { "Content-Type": "text/javascript" } });
      if (pathname === "/style-client.js")
        return new Response(styleBundle, { headers: { "Content-Type": "text/javascript" } });
      if (pathname === "/styles")
        return new Response(
          `<!doctype html><style>${sheets.join("\n")}</style><body><script type="module" src="/style-client.js"></script></body>`,
          { headers: { "Content-Type": "text/html" } },
        );
      // A progressive response: the shell and the surface's boundary now, the sibling boundary on `releaseLate()`.
      // The client is inlined, which runs as soon as it arrives; `?bootstrap=module` loads it as React's async
      // module script instead, which WebKit runs only once the response ends.
      if (pathname === "/stream") {
        const bootstrap =
          new URL(request.url).searchParams.get("bootstrap") === "module"
            ? { bootstrapModules: ["/stream-client.js"] }
            : { bootstrapScriptContent: streamBundle };
        const ready = new Promise<string>((resolve) => {
          releaseLate = () => resolve(lateText);
        });
        const stream = await renderToReadableStream(<StreamDocument ready={ready} />, bootstrap);
        return new Response(stream, { headers: { "Content-Type": "text/html" } });
      }
      const mode = new URL(request.url).searchParams.get("ssr");
      let markup = "";
      if (mode) {
        try {
          markup = renderToString(<Surface {...surfaceProps} tree={hydrationTree(mode)} />);
        } catch (error) {
          if (mode !== "throw") throw error;
          markup = renderToString(surfaceProps.fallback);
        }
      }
      return new URL(request.url).pathname === "/client.js"
        ? new Response(bundle, { headers: { "Content-Type": "text/javascript" } })
        : new Response(
            `<!doctype html><html lang="en"><head><title>Surface tests</title><style>${primitives}${sheets.join("\n")}</style><style>
              #app:has(section){display:flex;gap:16px}section{position:relative;width:760px;flex-shrink:0}
              [role=dialog]{position:absolute;top:40px;left:40px;z-index:2}
              .lf_dialog_default_backdrop{position:absolute;inset:0;z-index:1}
            </style></head><body><div id="app">${markup}</div><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          );
    },
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

test("stale_revision_is_ignored_and_new_surface_replaces", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.locator("button").click();
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(5)));
    expect(await page.locator("#app").textContent()).toContain("Revision 5");
    expect(await page.locator("button").textContent()).toContain("Counter 1");
    expect(await page.locator("button").evaluate((el) => el === document.activeElement)).toBe(true);
    await page.evaluate(() => {
      const next = window.surfaceTest.tree(5);
      window.surfaceTest.update({
        ...next,
        root: { ...next.root, children: [...(next.root.children ?? [])].reverse() },
      });
    });
    expect(await page.locator("button").textContent()).toContain("Counter 1");
    expect(await page.locator("button").evaluate((el) => el === document.activeElement)).toBe(true);
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(2)));
    expect(await page.locator("#app").textContent()).toContain("Revision 5");
    await page.evaluate(() => window.surfaceTest.update({ ...window.surfaceTest.tree(1), catalogId: "bad.ui@1" }));
    expect(await page.locator("#app").textContent()).toBe("Unavailable");
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(2)));
    expect(await page.locator("#app").textContent()).toBe("Unavailable");
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(6)));
    expect(await page.locator("#app").textContent()).toContain("Revision 6");
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(0, "other")));
    expect(await page.locator("#app").textContent()).toContain("Revision 0");
    expect(await page.locator("button").textContent()).toContain("Counter 0");
  } finally {
    await page.close();
  }
});

// A tree with a pressable button and a text field, so focus, input and intents can be checked across a rejection.
async function mountKeepLast(page: import("playwright").Page) {
  await page.goto(server.url.href);
  await page.waitForSelector("button");
  await page.evaluate(() => {
    window.surfaceTest.setInvalidMode("keep-last");
    const tree = window.surfaceTest.tree(2);
    window.surfaceTest.update({
      ...tree,
      root: {
        ...tree.root,
        children: [
          tree.root.children![0],
          {
            ...tree.root.children![1],
            events: { onPress: { type: "setState", key: "reason", value: "pressed" } },
          },
          { id: "root/field", kind: "textField", props: { label: "Draft" } },
        ],
      },
    });
  });
}

test("keep_last_keeps_nodes_focus_and_input_across_a_rejected_arrival", async () => {
  const page = await browser.newPage();
  try {
    await mountKeepLast(page);
    await page.getByRole("textbox", { name: "Draft" }).fill("local draft");
    const result = await page.evaluate(() => {
      const wrapper = document.querySelector<HTMLElement>(".lf_surface")!;
      const nodes = [...wrapper.querySelectorAll("*")];
      const focused = document.activeElement;
      const before = window.surfaceTest.events().length;
      window.surfaceTest.update({ ...window.surfaceTest.tree(3), catalogId: "bad.ui@1" });
      return {
        kept: nodes.every((node) => node.isConnected),
        focus: focused !== document.body && document.activeElement === focused,
        stale: wrapper.getAttribute("data-lf-stale"),
        busy: wrapper.getAttribute("aria-busy"),
        rejected: window.surfaceTest
          .events()
          .slice(before)
          .map((event) => event.type),
      };
    });
    expect(result).toEqual({ kept: true, focus: true, stale: "", busy: "true", rejected: ["arrival-rejected"] });
    expect(await page.locator("#app").textContent()).toContain("Revision 2");
    expect(await page.locator("#app").textContent()).not.toContain("Unavailable");
    expect(await page.getByRole("textbox", { name: "Draft" }).inputValue()).toBe("local draft");
    // The next accepted arrival clears the mark and keeps the same nodes.
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(4)));
    expect(await page.locator(".lf_surface").first().getAttribute("data-lf-stale")).toBeNull();
    expect(await page.locator(".lf_surface").first().getAttribute("aria-busy")).toBeNull();
    expect(await page.locator("#app").textContent()).toContain("Revision 4");
  } finally {
    await page.close();
  }
});

test("keep_last_raises_no_intent_while_stale", async () => {
  const page = await browser.newPage();
  try {
    await mountKeepLast(page);
    await page.getByRole("button", { name: "Counter 0" }).click();
    expect(await page.evaluate(() => window.surfaceTest.intents().length)).toBe(1);
    await page.evaluate(() => window.surfaceTest.update({ ...window.surfaceTest.tree(3), catalogId: "bad.ui@1" }));
    await page.getByRole("button", { name: "Counter 1" }).click();
    expect(await page.evaluate(() => window.surfaceTest.intents().length)).toBe(1);
  } finally {
    await page.close();
  }
});

test("keep_last_never_draws_a_node_of_the_rejected_tree", async () => {
  const page = await browser.newPage();
  try {
    await mountKeepLast(page);
    const renders = await page.evaluate(() => {
      const tree = window.surfaceTest.tree(3);
      // One valid new node beside one the catalog does not know: the whole arrival is rejected.
      window.surfaceTest.arrive({
        ...tree,
        root: {
          ...tree.root,
          children: [
            ...tree.root.children!,
            { id: "root/new", kind: "text", props: { text: "Intruder" } },
            { id: "root/bad", kind: "unknownKind", props: {} },
          ],
        },
      });
      return window.surfaceTest.reuse().renders;
    });
    expect(Object.values(renders).every((count) => count === 0)).toBe(true);
    const text = await page.locator("#app").textContent();
    expect(text).not.toContain("Intruder");
    expect(text).not.toContain("Revision 3");
    expect(text).toContain("Revision 2");
  } finally {
    await page.close();
  }
});

test("default_invalid_mode_shows_only_the_fallback_and_no_stale_mark", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => window.surfaceTest.update({ ...window.surfaceTest.tree(3), catalogId: "bad.ui@1" }));
    expect(await page.locator("#app").textContent()).toBe("Unavailable");
    expect(await page.locator("[data-lf-stale], [aria-busy]").count()).toBe(0);
  } finally {
    await page.close();
  }
});

test("validator_runs_once_per_tree", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(1);
    await page.evaluate(() => {
      window.surfaceTest.redraw();
      window.surfaceTest.redraw();
    });
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(1);
    await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(2)));
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(2);
    await page.evaluate(() => window.surfaceTest.replaceValidator());
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(3);
  } finally {
    await page.close();
  }
});

test("a_surface_rerendered_with_the_same_tree_reads_no_node", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => window.surfaceTest.watchStyle(2));
    expect(await page.locator("#app").textContent()).toContain("Revision 2");
    await page.evaluate(() => {
      window.surfaceTest.redraw();
      window.surfaceTest.redraw();
    });
    expect(await page.evaluate(() => window.surfaceTest.styleReads())).toBe(0);
  } finally {
    await page.close();
  }
});

/** A one-op patch on the page's surface (`tree()`: surface `test`) from `revision - 1` to `revision`. */
function setOp(revision: number, op: Omit<UiNode, "children">): TreePatch {
  return {
    format: "liveframe/tree-patch/1",
    catalogId: catalog.catalogId,
    surfaceId: "test",
    base: revision - 1,
    revision,
    ops: [{ op: "set", ...op }],
  };
}
const responsiveFirst = (revision: number, responsive: boolean) =>
  setOp(revision, {
    id: "root/first",
    kind: "text",
    props: { text: `Revision ${revision}` },
    ...(responsive ? { style: { position: { base: "static", "bp.md": "sticky" } } } : {}),
  });
const patchPage = (page: Page, value: TreePatch) =>
  page.evaluate((patch: unknown) => window.surfaceTest.patch(patch as TreePatch), value as unknown);
const secondLabel = (revision: number) =>
  setOp(revision, { id: "root/second", kind: "button", variant: "primary", props: { label: `Counter ${revision}` } });

test("a_patch_that_adds_the_first_responsive_value_adds_the_container_class", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const containers = () => page.locator("#app > .lf_container").count();
    expect(await containers()).toBe(0);
    await patchPage(page, responsiveFirst(2, true));
    expect(await containers()).toBe(1);
    // A patch to a sibling keeps the answer: the responsive row is still in the tree.
    await patchPage(page, secondLabel(3));
    expect(await containers()).toBe(1);
  } finally {
    await page.close();
  }
});

test("a_patch_that_removes_the_last_one_drops_it", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const containers = () => page.locator("#app > .lf_container").count();
    await patchPage(page, responsiveFirst(2, true));
    expect(await containers()).toBe(1);
    await patchPage(page, responsiveFirst(3, false));
    expect(await containers()).toBe(0);
    await patchPage(page, secondLabel(4));
    expect(await containers()).toBe(0);
  } finally {
    await page.close();
  }
});

test("interrupted_transition_keeps_core_and_screen_in_step", async () => {
  // B is a later revision of the same surface, then another surface; neither commits.
  for (const [revision, surfaceId] of [
    [2, "a"],
    [1, "b"],
  ] as const) {
    const page = await browser.newPage();
    try {
      await page.goto(server.url.href);
      await page.waitForSelector("button");
      await page.evaluate(() => window.surfaceTest.mountTransition());
      await page.locator("#app button").click();
      await page.evaluate(([r, s]) => window.surfaceTest.transitionTo(r, s), [revision, surfaceId] as const);
      await page.evaluate(() => window.surfaceTest.interrupt("urgent"));
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20))));
      expect(await page.locator("[data-host-label]").textContent()).toBe("urgent");
      expect(await page.locator("#app").textContent()).toContain("Revision 1");
      if (revision !== 1) expect(await page.locator("#app").textContent()).not.toContain(`Revision ${revision}`);
      await page.locator("#app button").click();
      expect(await page.locator("#app button").textContent()).toContain("Counter 2");
      expect(await page.evaluate(() => window.surfaceTest.origins().at(-1))).toEqual({
        surfaceId: "a",
        revision: 1,
        nodeId: "root/second",
        event: "onPress",
        intentId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      });
    } finally {
      await page.close();
    }
  }
});

test("strict_mode_double_render_accepts_once", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const before = await page.evaluate(() => window.surfaceTest.checks());
    await page.evaluate(() => window.surfaceTest.mountTransition(true));
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(before + 1);
    await page.evaluate(() => window.surfaceTest.interrupt("urgent"));
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(before + 1);
  } finally {
    await page.close();
  }
});

test("local_interactions_stay_local_and_intents_use_the_current_handler", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.locator("button").click();
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([]);
    await page.evaluate(() => {
      const next = window.surfaceTest.tree(2);
      window.surfaceTest.update({
        ...next,
        root: {
          ...next.root,
          children: [
            {
              id: "root/second",
              kind: "button",
              props: { label: "Commit" },
              events: { onPress: { type: "setState", key: "reason", value: "committed" } },
            },
          ],
        },
      });
      window.surfaceTest.emit();
    });
    const intent = { type: "setState", key: "reason", value: "committed" } as const;
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([intent]);
    const checks = await page.evaluate(() => window.surfaceTest.checks());
    await page.evaluate(() => {
      window.surfaceTest.replaceIntentHandler();
      window.surfaceTest.emit();
    });
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([intent]);
    expect(await page.evaluate(() => window.surfaceTest.checks())).toBe(checks);
    expect(await page.locator("button").textContent()).toContain("Commit 1");
  } finally {
    await page.close();
  }
});

test("empty_row_appears_when_every_filtered_sibling_is_hidden_and_disappears_when_one_shows", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => window.surfaceTest.mountFiltered());
    const texts = () => page.locator("#app div[id]:not(:has(*))").allTextContents();
    expect(await texts()).toEqual(["alpha", "beta"]);
    await page.getByRole("button", { name: /^none/ }).click();
    expect(await texts()).toEqual(["No matches"]);
    await page.getByRole("button", { name: /^alpha/ }).click();
    expect(await texts()).toEqual(["alpha"]);
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([]);
  } finally {
    await page.close();
  }
});

test("throwing_implementation_falls_back_at_that_node", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    for (const text of ["throw", "bad-slot"]) {
      await page.evaluate((text) => {
        const next = window.surfaceTest.tree(4);
        window.surfaceTest.update({
          ...next,
          root: {
            ...next.root,
            children: [{ id: "root/first", kind: "text", props: { text } }, ...(next.root.children?.slice(1) ?? [])],
          },
        });
      }, text);
      expect(await page.locator("#app p").textContent()).toBe("Unavailable");
      expect(await page.locator("button").count()).toBe(1);
      await page.evaluate(() => window.surfaceTest.update(window.surfaceTest.tree(4)));
      expect(await page.locator("#app").textContent()).toContain("Revision 4");
    }
  } finally {
    await page.close();
  }
});

test("implementation_failed_event_names_node", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => {
      const next = window.surfaceTest.tree(4);
      window.surfaceTest.update({
        ...next,
        root: {
          ...next.root,
          children: [
            { id: "root/first", kind: "text", props: { text: "throw" } },
            ...(next.root.children?.slice(1) ?? []),
          ],
        },
      });
      window.surfaceTest.update({ nope: true });
    });
    const events = await page.evaluate(() => window.surfaceTest.events());
    expect(events.map((event) => event.type)).toEqual(["implementation-failed", "arrival-rejected"]);
    expect(events[0]).toEqual({ type: "implementation-failed", nodeId: "root/first", kind: "text" });
    expect(events[1]).toMatchObject({ surfaceId: "test" });
  } finally {
    await page.close();
  }
});

test("browser_shows_fallbacks_for_invalid_tree_and_throwing_node_under_both_systems", async () => {
  for (const system of ["certified", "rack"]) {
    const page = await browser.newPage();
    try {
      await page.goto(server.url.href);
      await page.waitForSelector("button");
      await page.evaluate((system) => window.surfaceTest.setScope(system), system);
      await page.evaluate(() => window.surfaceTest.update({ ...window.surfaceTest.tree(2), catalogId: "bad.ui@1" }));
      expect(await page.locator("#app").textContent()).toBe("Unavailable");
      expect(await page.locator("#app button").count()).toBe(0);
      await page.evaluate(() => {
        const next = window.surfaceTest.tree(3);
        window.surfaceTest.update({
          ...next,
          root: {
            ...next.root,
            children: [
              { id: "root/first", kind: "text", props: { text: "throw" } },
              ...(next.root.children?.slice(1) ?? []),
            ],
          },
        });
      });
      expect(await page.locator("#app p").textContent()).toBe("Unavailable");
      expect(await page.locator("#app button").count()).toBe(1);
    } finally {
      await page.close();
    }
  }
});

async function mountSwitching() {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  await page.goto(server.url.href);
  await page.waitForSelector("button");
  await page.evaluate(() => window.surfaceTest.mountSwitching());
  await page.waitForSelector("#b [role=dialog]");
  return page;
}

test("portal_overlay_keeps_surface_scope", async () => {
  const page = await mountSwitching();
  try {
    const values = await page.locator("[role=dialog]").evaluateAll((dialogs) =>
      dialogs.map((el) => {
        const scope = el.closest("[data-lf-portal]");
        const style = getComputedStyle(el);
        return {
          sibling: scope?.previousElementSibling?.getAttribute("data-lf-ds") === scope?.getAttribute("data-lf-ds"),
          theme: scope?.getAttribute("data-lf-theme"),
          color: style.color,
          font: style.fontFamily,
          blur: el.previousElementSibling && getComputedStyle(el.previousElementSibling).backdropFilter,
        };
      }),
    );
    expect(values.map((value) => value.sibling)).toEqual([true, true]);
    expect(await page.locator("#a > .host-scope, #b > .host-scope").count()).toBe(4);
    expect(values.map((value) => value.theme)).toEqual(["certified@1.0.0", "rack@1.0.0"]);
    expect(values[0]?.font).not.toBe(values[1]?.font);
    expect(values[1]?.blur).toBe("blur(2px) saturate(1)");
    await page.evaluate(() => window.surfaceTest.switchStyles(0, "rack"));
    const switched = await page.locator("[role=dialog]").evaluateAll((dialogs) =>
      dialogs.map((el) => {
        const style = getComputedStyle(el);
        return [style.color, style.fontFamily, style.backgroundColor];
      }),
    );
    expect(switched[0]).toEqual(switched[1]);
  } finally {
    await page.close();
  }
});

test("portal_takes_no_grid_track_and_overlay_responsive_value_tracks_the_surface", async () => {
  const page = await mountSwitching();
  const frames = () =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    await page.addStyleTag({ content: "#a{display:grid;width:300px;gap:20px}#b{display:none}" });
    await frames();
    const layout = await page.locator("#a").evaluate((el) => {
      const portal = el.querySelector<HTMLElement>("[data-lf-portal]")!;
      const style = getComputedStyle(portal);
      return {
        rows: getComputedStyle(el).gridTemplateRows.split(" ").length,
        width: portal.getBoundingClientRect().width,
        position: style.position,
        pointerEvents: style.pointerEvents,
        opacity: style.opacity,
        filter: style.filter,
        container: style.containerType,
      };
    });
    // The portal still spans the viewport for positioning, but it is no longer a query container (plan 048 T11).
    expect(layout).toEqual({
      rows: 1,
      width: 1700,
      position: "fixed",
      pointerEvents: "none",
      opacity: "1",
      filter: "none",
      container: "normal",
    });
    // The overlay follows the 300px surface, not the 1,700px viewport, and a viewport change alone moves nothing.
    const responsive = page.locator("#a [role=dialog] > div");
    expect(await responsive.evaluate((el) => getComputedStyle(el).gap)).toBe("4px");
    await page.addStyleTag({ content: "#a{width:1000px}" });
    await frames();
    expect(await responsive.evaluate((el) => getComputedStyle(el).gap)).toBe("16px");
    await page.setViewportSize({ width: 500, height: 1000 });
    await frames();
    expect(await responsive.evaluate((el) => getComputedStyle(el).gap)).toBe("16px");
    await page.setViewportSize({ width: 1700, height: 1000 });
    await page.addStyleTag({ content: ".host-scope[data-lf-portal]{position:absolute}" });
    expect(await page.locator("#a [data-lf-portal]").evaluate((el) => getComputedStyle(el).position)).toBe("absolute");
  } finally {
    await page.close();
  }
});

test("overlay_content_receives_pointer_events", async () => {
  const page = await mountSwitching();
  page.setDefaultTimeout(1500);
  try {
    await page.addStyleTag({ content: "#b{display:none}" });
    const button = page.locator("#a [data-lf-portal]").getByRole("button", { name: "Overlay focus" });
    await button.evaluate((el) => el.addEventListener("click", () => el.setAttribute("data-clicked", "true")));
    await button.click();
    expect(await button.getAttribute("data-clicked")).toBe("true");
    await page.locator("#a [data-lf-portal]").evaluate((el) => el.replaceChildren());
    const host = page.locator("#a > :not([data-lf-portal])").getByRole("button").first();
    await host.evaluate((el) => {
      // Above the deferred queue rows, which are stacking contexts; the portal still spans the viewport.
      el.setAttribute("style", "position:fixed;top:10px;left:10px");
      el.addEventListener("click", () => el.setAttribute("data-clicked", "true"));
    });
    await host.click();
    expect(await host.getAttribute("data-clicked")).toBe("true");
  } finally {
    await page.close();
  }
});

test("switch_runs_the_switching_sequence_on_root_and_portal", async () => {
  const page = await mountSwitching();
  try {
    const result = await page.evaluate(async () => {
      const scopes = [...document.querySelectorAll("#a > [data-lf-ds]")];
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((batch) => records.push(...batch));
      for (const scope of scopes) observer.observe(scope, { attributes: true, attributeOldValue: true });
      window.surfaceTest.switchStyles(0, "rack");
      const marked = scopes.every((el) => el.hasAttribute("data-lf-switching"));
      const durations = [...document.querySelectorAll("#a button")].map(
        (el) => getComputedStyle(el).transitionDuration,
      );
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      observer.disconnect();
      return {
        marked,
        durations: [...new Set(durations)],
        removed: scopes.every((el) => !el.hasAttribute("data-lf-switching")),
        order: scopes.map((scope) =>
          records.filter((record) => record.target === scope).map((record) => record.attributeName),
        ),
      };
    });
    expect(result.marked).toBe(true);
    expect(result.removed).toBe(true);
    expect(result.durations).toEqual(["0s"]);
    expect(result.order).toEqual(
      Array(2).fill(["data-lf-switching", "data-lf-theme", "data-lf-ds", "data-lf-switching"]),
    );
  } finally {
    await page.close();
  }
});

test("reduced_transparency_prop_in_portal", async () => {
  const page = await mountSwitching();
  try {
    const attributes = (surface: string) =>
      page
        .locator(`${surface} > [data-lf-ds]`)
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-lf-transparency")));
    const backdrop = (surface: string) =>
      page.locator(`${surface} [data-lf-portal] .lf_dialog_default_backdrop`).evaluate((el) => {
        const style = getComputedStyle(el);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Missing canvas context");
        context.fillStyle = style.backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return { filter: style.backdropFilter, alpha: context.getImageData(0, 0, 1, 1).data[3] };
      });
    expect(await attributes("#b")).toEqual([null, null]);
    expect(await backdrop("#b")).toEqual({ filter: "blur(2px) saturate(1)", alpha: 189 });
    await page.evaluate(() => window.surfaceTest.setTransparency(1, "reduced"));
    // Root and portal carry the preference together, so blurred overlay content recovers too.
    expect(await attributes("#b")).toEqual(["reduced", "reduced"]);
    expect(await backdrop("#b")).toEqual({ filter: "none", alpha: 255 });
    // The sibling surface keeps its own preference.
    expect(await attributes("#a")).toEqual([null, null]);
    expect((await backdrop("#a")).alpha).toBe(199);
  } finally {
    await page.close();
  }
});

test("transparency_switch_suppresses_transitions", async () => {
  const page = await mountSwitching();
  try {
    const result = await page.evaluate(async () => {
      const scopes = [...document.querySelectorAll("#a > [data-lf-ds]")];
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((batch) => records.push(...batch));
      for (const scope of scopes) observer.observe(scope, { attributes: true, attributeOldValue: true });
      window.surfaceTest.setTransparency(0, "reduced");
      const marked = scopes.every((el) => el.hasAttribute("data-lf-switching"));
      const durations = [...document.querySelectorAll("#a button")].map(
        (el) => getComputedStyle(el).transitionDuration,
      );
      const attribute = scopes.map((el) => el.getAttribute("data-lf-transparency"));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      observer.disconnect();
      return {
        marked,
        attribute,
        durations: [...new Set(durations)],
        removed: scopes.every((el) => !el.hasAttribute("data-lf-switching")),
        order: scopes.map((scope) =>
          records.filter((record) => record.target === scope).map((record) => record.attributeName),
        ),
      };
    });
    expect(result.marked).toBe(true);
    expect(result.attribute).toEqual(["reduced", "reduced"]);
    expect(result.removed).toBe(true);
    expect(result.durations).toEqual(["0s"]);
    expect(result.order).toEqual(Array(2).fill(["data-lf-switching", "data-lf-transparency", "data-lf-switching"]));
  } finally {
    await page.close();
  }
});

test("reduced_transparency_recovers_alpha_modifiers", async () => {
  const page = await mountSwitching();
  try {
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(false);
    await page.evaluate(() => window.surfaceTest.switchStyles(0, "certified", "modifiers"));
    const read = () =>
      page.evaluate(() => {
        const scope = document.querySelector("#a > [data-lf-ds]") as HTMLElement;
        const root = scope.querySelector(".lf_button_default_root") as HTMLElement;
        const field = document.createElement("input");
        field.className = "lf_button_default_label";
        field.placeholder = "hint";
        scope.append(field);
        const probe = (property: string, value: string) => {
          const node = document.createElement("div");
          scope.append(node);
          node.style.setProperty(property, value);
          const computed = getComputedStyle(node).getPropertyValue(property);
          node.remove();
          return computed;
        };
        const style = getComputedStyle(root);
        const values = [
          style.color,
          style.borderTopColor,
          style.boxShadow,
          getComputedStyle(field, "::placeholder").color,
        ];
        field.remove();
        return {
          values,
          modified: [
            probe("color", "color-mix(in oklab, var(--lf-c-text_primary) 0%, transparent)"),
            probe("border-top-color", "color-mix(in oklab, var(--lf-c-border_hairline) 0%, transparent)"),
            probe("box-shadow", "1px 1px 1px 1px color-mix(in oklab, var(--lf-c-surface_base) 25%, transparent)"),
            probe("color", "color-mix(in oklab, var(--lf-c-text_muted) 0%, transparent)"),
          ],
          recovered: [
            probe("color", "var(--lf-c-text_primary)"),
            probe("border-top-color", "var(--lf-c-border_hairline)"),
            probe("box-shadow", "1px 1px 1px 1px var(--lf-c-surface_base)"),
            probe("color", "var(--lf-c-text_muted)"),
          ],
        };
      });
    const before = await read();
    expect(before.values).toEqual(before.modified);
    await page.evaluate(() => window.surfaceTest.setTransparency(0, "reduced"));
    const after = await read();
    expect(after.values).toEqual(after.recovered);
  } finally {
    await page.close();
  }
});

test("switch_rerenders_no_implementation_and_keeps_focus", async () => {
  const page = await mountSwitching();
  try {
    await page.locator("#a [role=dialog] button").focus();
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const result = await page.evaluate(async () => {
      const nodes = [...document.querySelectorAll("#a *")];
      const classes = nodes.map((el) => el.className);
      const focus = document.activeElement;
      const renders = window.surfaceTest.renders();
      let transitions = 0;
      document.addEventListener("transitionrun", () => transitions++);
      window.surfaceTest.switchStyles(0, "rack");
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const after = [...document.querySelectorAll("#a *")];
      return {
        renders: window.surfaceTest.renders() - renders,
        focus: focus === document.activeElement,
        nodes: nodes.every((node, i) => node === after[i]),
        classes: classes.every((value, i) => value === after[i]?.className),
        transitions,
      };
    });
    expect(result).toEqual({ renders: 0, focus: true, nodes: true, classes: true, transitions: 0 });
  } finally {
    await page.close();
  }
});

test("sibling_surfaces_switch_independently", async () => {
  const page = await mountSwitching();
  try {
    const snapshot = () =>
      page.locator("#b").evaluate((root) => ({
        html: root.innerHTML,
        styles: [...root.querySelectorAll("*")].map((el) => {
          const s = getComputedStyle(el);
          return [s.color, s.fontFamily, s.backgroundColor, s.backdropFilter];
        }),
      }));
    const before = await snapshot();
    for (const [theme, system, version] of [
      ["rack", "certified", "1.0.0"],
      ["rack", "rack", "1.0.0"],
      ["rack", "rack", "2.0.0"],
    ] as const) {
      await page.evaluate(([theme, system, version]) => window.surfaceTest.switchStyles(0, theme, system, version), [
        theme,
        system,
        version,
      ] as const);
      expect(await snapshot()).toEqual(before);
      expect(await page.locator("#a > [data-lf-theme]").first().getAttribute("data-lf-theme")).toBe(
        `${theme}@${version}`,
      );
      expect(await page.locator("#a > [data-lf-ds]").last().getAttribute("data-lf-ds")).toBe(`${system}@${version}`);
    }
    await page.evaluate(() => {
      window.surfaceTest.switchStyles(0, "certified");
      window.surfaceTest.unmount();
    });
    expect(await page.locator("#app").textContent()).toBe("");
  } finally {
    await page.close();
  }
});

test("switch_under_budget_with_blur_through_surface", async () => {
  const page = await mountSwitching();
  try {
    const result = await measureSwitching(page, "surface");
    console.log(`Surface two-surface switch with blur: ${JSON.stringify(result)}`);
    expect(result.nodes).toBeGreaterThan(500);
    expect(result.samples).toHaveLength(10);
  } finally {
    await page.close();
  }
}, 20000);

test("server_markup_hydrates_with_no_recoverable_error", async () => {
  const page = await browser.newPage();
  try {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${server.url}?ssr=valid`);
    await page.waitForSelector("[role=dialog]");
    await page.getByRole("button", { name: "Commit 0" }).press("Enter");
    expect(await page.getByRole("button").textContent()).toContain("Commit 1");
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([
      { type: "setState", key: "reason", value: "committed" },
    ]);
    const hydration = await page.evaluate(() => window.surfaceTest.hydration());
    expect(hydration.errors).toEqual([]);
    expect(hydration.retained).toBe(true);
    // The wrapper is the query container; the portal reads `data-lf-bp` instead (spec §6.4).
    expect(await page.locator("#app > .lf_container").count()).toBe(1);
    expect(await page.locator("#app > [data-lf-portal]:not(.lf_container)").count()).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
});

test("overlay_mounts_after_hydration_without_mismatch", async () => {
  const page = await browser.newPage();
  try {
    await page.route("**/client.js", (route) => route.abort());
    await page.goto(`${server.url}?ssr=valid`);
    expect(await page.getByRole("dialog").count()).toBe(0);
    expect(await page.locator("[data-lf-portal]").textContent()).toBe("");
    await page.unroute("**/client.js");
    await page.reload();
    await page.waitForSelector("[data-lf-portal] [role=dialog]");
    const hydration = await page.evaluate(() => window.surfaceTest.hydration());
    expect(hydration.firstPortals).toEqual({ dialog: false });
    expect(hydration.errors).toEqual([]);
    expect(hydration.retained).toBe(true);
  } finally {
    await page.close();
  }
});

test("invalid_server_fallback_hydrates_without_mismatch", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}?ssr=invalid`);
    await page.waitForFunction(() => window.surfaceTest?.checks() === 1);
    expect(await page.locator("#app").textContent()).toBe("Unavailable");
    expect(await page.evaluate(() => window.surfaceTest.hydration())).toEqual({
      errors: [],
      firstPortals: {},
      retained: true,
    });
  } finally {
    await page.close();
  }
});

test("host_fallback_recovers_on_client_after_ssr_throw", async () => {
  const page = await browser.newPage();
  try {
    await page.route("**/client.js", (route) => route.abort());
    await page.goto(`${server.url}?ssr=throw`);
    expect(await page.locator("#app").innerHTML()).toBe("<p>Unavailable</p>");
    await page.unroute("**/client.js");
    await page.reload();
    await page.waitForSelector("[role=dialog]");
    expect(await page.locator("#app p").textContent()).toBe("Unavailable");
    await page.getByRole("button").press("Enter");
    expect(await page.getByRole("button").textContent()).toContain("Commit 1");
    expect((await page.evaluate(() => window.surfaceTest.hydration())).retained).toBe(false);
  } finally {
    await page.close();
  }
});

test("client_mount_renders_each_implementation_once", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const mount = await page.evaluate(() => window.surfaceTest.clientMount());
    // stack, two texts (one inside the dialog), button, dialog.
    expect(mount.renders).toEqual({ stack: 1, text: 2, button: 1, dialog: 1 });
  } finally {
    await page.close();
  }
});

test("client_mount_passes_the_portal_on_the_first_draw", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    // No declared kind in the first tree; the mounted dialog sees the portal on its only draw.
    expect(await page.evaluate(() => window.surfaceTest.hydration().firstPortals)).toEqual({});
    const mount = await page.evaluate(() => window.surfaceTest.clientMount());
    expect(mount.withoutPortal).toEqual([]);
    expect(mount.renders.dialog).toBe(1);
  } finally {
    await page.close();
  }
});

test("hydration_still_matches_and_supplies_the_portal_after_mount", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}?ssr=valid`);
    await page.waitForSelector("[data-lf-portal] [role=dialog]");
    const hydration = await page.evaluate(() => window.surfaceTest.hydration());
    expect(hydration.errors).toEqual([]);
    expect(hydration.retained).toBe(true);
    // The first client render matches the server: the declared dialog does not see the portal yet.
    expect(hydration.firstPortals).toEqual({ dialog: false });
  } finally {
    await page.close();
  }
});

test("hydration_draws_each_implementation_once", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}?ssr=valid`);
    await page.waitForSelector("[data-lf-portal] [role=dialog]");
    // Only the declared dialog draws again, once the portal mounts; its text child first draws then, into the portal.
    expect((await page.evaluate(() => window.surfaceTest.reuse())).renders).toEqual({
      stack: 1,
      text: 2,
      button: 1,
      dialog: 2,
    });
  } finally {
    await page.close();
  }
});

test("portal_declaring_implementation_draws_again_with_the_portal", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}?ssr=valid`);
    await page.waitForSelector("[data-lf-portal] [role=dialog]");
    expect(await page.locator("[data-lf-portal] [role=dialog]").textContent()).toBe("Overlay content");
    expect(await page.locator("#app > :not([data-lf-portal]) [role=dialog]").count()).toBe(0);
    const hydration = await page.evaluate(() => window.surfaceTest.hydration());
    expect(hydration.firstPortals).toEqual({ dialog: false });
  } finally {
    await page.close();
  }
});

test("hydration_reports_no_recoverable_error", async () => {
  for (const query of ["ssr=valid", "ssr=invalid", "ssr=valid&invalid=keep-last", "ssr=invalid&invalid=keep-last"]) {
    const page = await browser.newPage();
    try {
      await page.goto(`${server.url}?${query}`);
      await page.waitForFunction(() => window.surfaceTest?.checks() === 1);
      if (query.startsWith("ssr=valid")) await page.waitForSelector("[data-lf-portal] [role=dialog]");
      const hydration = await page.evaluate(() => window.surfaceTest.hydration());
      expect(hydration.errors, query).toEqual([]);
      expect(hydration.retained, query).toBe(true);
    } finally {
      await page.close();
    }
  }
});

// While the streamed document is still loading, WebKit runs no animation frame, and Playwright's default
// waits and actionability checks run on animation frames. So these waits poll on a timer, and the clicks
// are dispatched without an actionability wait.
function poll<T>(page: Page, condition: () => T) {
  return page.waitForFunction(condition, undefined, { polling: 50 });
}

test("surface_hydrates_while_a_sibling_boundary_is_pending", async () => {
  const page = await browser.newPage();
  try {
    // The response is still open, so wait only for it to start.
    await page.goto(`${server.url}stream`, { waitUntil: "commit" });
    await poll(page, () => window.streamTest?.hydrated());
    expect(await page.locator("#late-pending").isVisible()).toBe(true);
    expect(await page.locator("#late").count()).toBe(0);
    // The surface's boundary hydrated first: it answers, its server nodes are kept, and the portal is mounted.
    await page.getByRole("button", { name: "Commit 0" }).dispatchEvent("click");
    expect(await page.evaluate(() => window.streamTest.emissions())).toMatchObject([
      { intent: { type: "setState", key: "reason", value: "committed" }, origin: { revision: 1 } },
    ]);
    await poll(page, () => document.querySelector("[data-lf-portal] [role=dialog]"));
    expect(await page.evaluate(() => window.streamTest.retained())).toBe(true);
    releaseLate();
    await page.waitForSelector("#late");
    expect(await page.locator("#late").textContent()).toBe("Late content");
    expect(await page.evaluate(() => window.streamTest.errors())).toEqual([]);
  } finally {
    releaseLate();
    await page.close();
  }
});

test("arrival_during_pending_hydration_is_accepted_once", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}stream`, { waitUntil: "commit" });
    await poll(page, () => window.streamTest?.hydrated());
    const next = hydrationTree("valid");
    const arrival: unknown = {
      ...next,
      revision: 2,
      root: {
        ...next.root,
        children: [
          { id: "root/first", kind: "text", props: { text: "Revision two" } },
          ...(next.root.children ?? []).slice(1),
        ],
      },
    };
    await page.evaluate((tree) => window.streamTest.arrive(tree), arrival);
    await poll(page, () => document.body.textContent?.includes("Revision two"));
    // The sibling is still pending; the new tree was validated once and is the one intents carry.
    expect(await page.locator("#late-pending").isVisible()).toBe(true);
    expect((await page.evaluate(() => window.streamTest.checked())).filter((revision) => revision === 2)).toEqual([2]);
    await page.getByRole("button", { name: "Commit 0" }).dispatchEvent("click");
    expect(await page.evaluate(() => window.streamTest.emissions().map(({ origin }) => origin.revision))).toEqual([2]);
    releaseLate();
    await page.waitForSelector("#late");
    expect(await page.locator("#app").textContent()).toContain("Revision two");
    expect(await page.evaluate(() => window.streamTest.errors())).toEqual([]);
  } finally {
    releaseLate();
    await page.close();
  }
});

test("an_async_module_bootstrap_hydrates_beside_a_pending_boundary_except_in_webkit", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${server.url}stream?bootstrap=module`, { waitUntil: "commit" });
    if (browserName === "webkit") {
      // WebKit fetches an external async script but runs it only once the document finishes loading.
      await poll(page, () => performance.getEntriesByName(new URL("/stream-client.js", location.href).href).length > 0);
      await Bun.sleep(500);
      expect(await page.evaluate(() => window.streamTest === undefined)).toBe(true);
      releaseLate();
    }
    await poll(page, () => window.streamTest?.hydrated());
    if (browserName !== "webkit") expect(await page.locator("#late-pending").isVisible()).toBe(true);
    releaseLate();
    await page.waitForSelector("#late");
    expect(await page.evaluate(() => window.streamTest.errors())).toEqual([]);
  } finally {
    releaseLate();
    await page.close();
  }
});

test("local_state_and_focus_survive_the_portal_mount", async () => {
  const page = await browser.newPage();
  try {
    // The button is pressed and focused in the hydration commit, before the portal's mount redraws the dialog.
    await page.goto(`${server.url}?ssr=valid&early`);
    await page.waitForSelector("[data-lf-portal] [role=dialog]");
    expect(await page.locator("#app button").textContent()).toBe("Commit 1");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Commit 1");
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([
      { type: "setState", key: "reason", value: "committed" },
    ]);
    expect((await page.evaluate(() => window.surfaceTest.hydration())).errors).toEqual([]);
  } finally {
    await page.close();
  }
});

test("nothing_paints_between_the_two_mount_commits", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const { frames } = await page.evaluate(() => window.surfaceTest.clientMount());
    expect(frames).not.toContain("wrapper");
    expect(frames.at(-1)).toBe("drawn");
  } finally {
    await page.close();
  }
});

test("client_mount_of_an_invalid_tree_draws_only_the_fallback", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const mount = await page.evaluate(() => window.surfaceTest.clientMount("invalid"));
    // The deferred mount validates before it draws: no implementation runs and no frame shows the tree.
    expect(Object.values(mount.renders).every((count) => count === 0)).toBe(true);
    expect(mount.frames).not.toContain("drawn");
    expect(mount.frames.at(-1)).toBe("fallback");
    expect(mount.text).toBe("Unavailable");
  } finally {
    await page.close();
  }
});

test("status_region_survives_text_change", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const show = (text: string, revision: number) =>
      page.evaluate(
        ([text, revision]) => {
          const base = window.surfaceTest.tree(revision as number);
          window.surfaceTest.update({
            ...base,
            root: {
              ...base.root,
              children: [
                {
                  id: "root/status",
                  kind: "stack",
                  props: { semantics: "status", label: "Save status" },
                  children: [{ id: "root/status/text", kind: "text", props: { text } }],
                },
              ],
            },
          });
        },
        [text, revision],
      );
    await show("Saving", 2);
    const region = page.getByRole("status", { name: "Save status" });
    await region.evaluate((el) => {
      (window as unknown as { region: Element }).region = el;
    });
    await show("Saved", 3);
    expect(await region.evaluate((el) => el === (window as unknown as { region: Element }).region)).toBe(true);
    const snapshot = await region.ariaSnapshot();
    expect(snapshot).toContain("Saved");
    expect(snapshot.match(/Saved/g)).toHaveLength(1);
    expect(snapshot).not.toContain("Saving");
  } finally {
    await page.close();
  }
});

test("origin_for_portal_nodes_uses_the_accepted_revision", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => {
      const tree = window.surfaceTest.tree(7);
      window.surfaceTest.update({
        ...tree,
        root: {
          id: "root",
          kind: "dialog",
          props: { label: "Overlay", open: true },
          children: [
            {
              id: "root/press",
              kind: "button",
              props: { label: "Portal action" },
              events: { onPress: { type: "setState", key: "reason", value: "fixed" } },
            },
          ],
        },
      });
      window.surfaceTest.update(window.surfaceTest.tree(3));
    });
    await page.locator("[data-lf-portal]").getByRole("button", { name: "Portal action" }).click();
    expect(await page.evaluate(() => window.surfaceTest.origins())).toEqual([
      {
        surfaceId: "test",
        revision: 7,
        nodeId: "root/press",
        event: "onPress",
        intentId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      },
    ]);
  } finally {
    await page.close();
  }
});

test("patched_render_skips_unchanged_nodes_and_preserves_local_state_focus_scroll", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => {
      const tree = window.surfaceTest.tree();
      window.surfaceTest.update({
        ...tree,
        root: {
          ...tree.root,
          children: [
            tree.root.children![0],
            {
              id: "root/second",
              kind: "button",
              props: { label: "Counter" },
              events: { onPress: { type: "setState", key: "reason", value: "saved" } },
            },
            { id: "root/field", kind: "textField", props: { label: "Draft" } },
            {
              id: "root/action",
              kind: "button",
              props: { label: "Claim" },
              events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
            },
          ],
        },
      });
    });
    await page.getByRole("button", { name: "Counter 0" }).click();
    await page.getByRole("textbox", { name: "Draft" }).fill("local draft");
    const result = await page.evaluate(() => {
      const wrapper = document.querySelector<HTMLElement>(".lf_surface")!;
      wrapper.style.cssText = "height:20px;overflow:auto";
      wrapper.scrollTop = 10;
      const scroll = wrapper.scrollTop;
      const focused = document.activeElement;
      window.surfaceTest.patch({
        format: "liveframe/tree-patch/1",
        catalogId: window.surfaceTest.tree().catalogId,
        surfaceId: "test",
        base: 1,
        revision: 2,
        ops: [{ op: "set", id: "root/first", kind: "text", props: { text: "Patched" } }],
      });
      return {
        ...window.surfaceTest.reuse(),
        focus: document.activeElement === focused,
        scroll,
        retainedScroll: wrapper.scrollTop,
      };
    });
    expect(result.renders).toMatchObject({ stack: 1, text: 1, button: 0, textField: 0 });
    expect(result.items).toBe(true);
    expect(result.elements).toBe(true);
    expect(result.focus).toBe(true);
    expect(result.scroll).toBeGreaterThan(0);
    expect(result.retainedScroll).toBe(result.scroll);
    expect(await page.getByRole("textbox", { name: "Draft" }).inputValue()).toBe("local draft");
    expect(await page.getByRole("button", { name: "Counter 1" }).count()).toBe(1);
    await page.evaluate(() => window.surfaceTest.replaceIntentHandler());
    await page.getByRole("button", { name: "Counter 1" }).click();
    await page.getByRole("button", { name: "Claim 0" }).click();
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([
      { type: "setState", key: "reason", value: "saved" },
      { type: "action", name: "tasks.claim", args: { id: "t1" } },
    ]);
    expect(
      await page.evaluate(() =>
        window.surfaceTest
          .origins()
          .slice(-2)
          .map((origin) => origin.revision),
      ),
    ).toEqual([2, 2]);
    const resetRenders = await page.evaluate(() => {
      const before = window.surfaceTest.reuse().renders;
      window.surfaceTest.replaceValidator();
      const after = window.surfaceTest.reuse().renders;
      return Object.fromEntries(Object.entries(after).map(([kind, count]) => [kind, count - (before[kind] ?? 0)]));
    });
    expect(resetRenders).toMatchObject({ stack: 1, text: 1, button: 2, textField: 1 });
    await page.evaluate(() => {
      window.surfaceTest.patch({
        format: "liveframe/tree-patch/1",
        catalogId: window.surfaceTest.tree().catalogId,
        surfaceId: "test",
        base: 2,
        revision: 3,
        ops: [],
      });
      window.surfaceTest.update(window.surfaceTest.tree(1));
    });
    await page.getByRole("button", { name: "Claim 1" }).click();
    expect(await page.evaluate(() => window.surfaceTest.origins().at(-1)?.revision)).toBe(3);
  } finally {
    await page.close();
  }
});

const eventTree = (revision: number, text: string) => ({
  format: "liveframe/1",
  catalogId: surfaceTree().catalogId,
  surfaceId: "test",
  revision,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      { id: "root/first", kind: "text", props: { text } },
      {
        id: "root/second",
        kind: "button",
        variant: "primary",
        props: { label: "Counter" },
        events: { onPress: { type: "setState", key: "reason", value: "saved" } },
      },
    ],
  },
});

test("whole_tree_arrival_reuses_unchanged_nodes", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), eventTree(1, "Revision 1"));
    const changed = await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.arrive(value);
        return window.surfaceTest.reuse();
      },
      eventTree(2, "Revision 2"),
    );
    expect(changed.renders).toMatchObject({ stack: 1, text: 1, button: 0 });
    const identical = await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.arrive(value);
        return window.surfaceTest.reuse();
      },
      eventTree(2, "Revision 2"),
    );
    expect(identical.renders).toMatchObject({ stack: 0, text: 0, button: 0 });
    expect(identical.elements).toBe(true);
    await page.getByRole("button", { name: "Counter 0" }).click();
    expect(await page.evaluate(() => window.surfaceTest.origins().at(-1))).toEqual({
      surfaceId: "test",
      revision: 2,
      nodeId: "root/second",
      event: "onPress",
      intentId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
    });
  } finally {
    await page.close();
  }
});

test("failed_node_retries_on_next_arrival", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const failed = await page.evaluate(() => {
      window.surfaceTest.failText(true);
      window.surfaceTest.arrive(window.surfaceTest.tree(2));
      return {
        renders: window.surfaceTest.reuse().renders,
        fallback: document.body.textContent?.includes("Unavailable"),
      };
    });
    expect(failed.renders.button).toBe(0);
    expect(failed.renders.stack).toBeGreaterThan(0);
    expect(failed.renders.text).toBeGreaterThan(0);
    expect(failed.fallback).toBe(true);
    const retried = await page.evaluate(() => {
      window.surfaceTest.failText(false);
      window.surfaceTest.arrive(structuredClone(window.surfaceTest.tree(2)));
      return {
        renders: window.surfaceTest.reuse().renders,
        fallback: document.body.textContent?.includes("Unavailable"),
        text: document.body.textContent?.includes("Revision 2"),
      };
    });
    expect(retried.renders.button).toBe(0);
    expect(retried.renders.stack).toBeGreaterThan(0);
    expect(retried.renders.text).toBeGreaterThan(0);
    expect(retried.fallback).toBe(false);
    expect(retried.text).toBe(true);
  } finally {
    await page.close();
  }
});

test("different_surface_or_validator_reuses_nothing", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const surface = await page.evaluate(() => {
      window.surfaceTest.arrive({ ...window.surfaceTest.tree(2), surfaceId: "other" });
      return window.surfaceTest.reuse().renders;
    });
    expect(surface).toMatchObject({ stack: 1, text: 1, button: 1 });
    const validator = await page.evaluate(() => {
      window.surfaceTest.replaceValidator();
      window.surfaceTest.arrive(window.surfaceTest.tree(3));
      return window.surfaceTest.reuse().renders;
    });
    expect(validator).toMatchObject({ stack: 1, text: 1, button: 1 });
  } finally {
    await page.close();
  }
});

test("reused_nodes_follow_confirmation_fallback_and_diagnostics_changes", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => {
      const tree = window.surfaceTest.tree();
      window.surfaceTest.update({
        ...tree,
        root: {
          ...tree.root,
          children: [{ id: "root/first", kind: "text", props: { text: "throw" } }, ...tree.root.children!.slice(1)],
        },
      });
      window.surfaceTest.presentation("New fallback", [
        { kind: "invalid-prop", pointer: "/root", message: "Review", nodeId: "root/second" },
      ]);
    });
    expect(await page.getByText("New fallback").count()).toBe(1);
    expect(await page.locator('[data-lf-node="root/second"][data-lf-error]').count()).toBe(1);
    await page.evaluate(() => window.surfaceTest.presentation("Latest fallback", []));
    expect(await page.getByText("Latest fallback").count()).toBe(1);
    expect(await page.locator("[data-lf-error]").count()).toBe(0);
    await page.evaluate(() => {
      window.confirmationTest.mount(false);
      window.confirmationTest.mount(true);
    });
    await page.getByRole("button", { name: "Confirm 0" }).click();
    expect(await page.evaluate(() => window.confirmationTest.requests().length)).toBe(1);
    expect(await page.evaluate(() => window.confirmationTest.emissions())).toEqual([]);
    await page.evaluate(() => window.confirmationTest.approve(true));
    await page.waitForFunction(() => window.confirmationTest.emissions().length === 1);
  } finally {
    await page.close();
  }
});

test("inline_fallback_keeps_node_reuse", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setInlineFallback(true);
        window.surfaceTest.arrive(value);
      },
      eventTree(1, "Revision 1"),
    );
    // The parent re-renders with a new inline fallback element and the same tree content.
    const same = await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.arrive(value);
        return window.surfaceTest.reuse();
      },
      eventTree(2, "Revision 1"),
    );
    expect(same.renders).toMatchObject({ stack: 0, text: 0, button: 0 });
    const changed = await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.arrive(value);
        return window.surfaceTest.reuse();
      },
      eventTree(3, "Revision 3"),
    );
    expect(changed.renders).toMatchObject({ stack: 1, text: 1, button: 0 });
  } finally {
    await page.close();
  }
});

test("replacing_fallback_updates_failed_nodes", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => {
      const tree = window.surfaceTest.tree();
      window.surfaceTest.update({
        ...tree,
        root: {
          ...tree.root,
          children: [{ id: "root/first", kind: "text", props: { text: "throw" } }, ...tree.root.children!.slice(1)],
        },
      });
      window.surfaceTest.presentation("Fallback A");
    });
    expect(await page.getByText("Fallback A").count()).toBe(1);
    const renders = await page.evaluate(() => {
      window.surfaceTest.presentation("Fallback B");
      return window.surfaceTest.reuse().renders;
    });
    expect(await page.getByText("Fallback B").count()).toBe(1);
    expect(await page.getByText("Fallback A").count()).toBe(0);
    // Only the failed node subscribed: no primitive re-rendered for the new fallback.
    expect(renders.button ?? 0).toBe(0);
  } finally {
    await page.close();
  }
});

test("same_diagnostics_content_new_array_keeps_reuse_and_changed_marks_only_the_named_nodes", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const error = (nodeId: string) => ({ kind: "invalid-prop" as const, pointer: "/root", message: "Review", nodeId });
    await page.evaluate((e) => window.surfaceTest.presentation("Fallback", [e]), error("root/second"));
    expect(await page.locator("[data-lf-error]").count()).toBe(1);
    const same = await page.evaluate((e) => {
      window.surfaceTest.presentation("Fallback", [e]);
      return window.surfaceTest.reuse().renders;
    }, error("root/second"));
    expect(same).toMatchObject({ stack: 0, text: 0, button: 0 });
    expect(await page.locator('[data-lf-node="root/second"][data-lf-error]').count()).toBe(1);
    const moved = await page.evaluate((e) => {
      window.surfaceTest.presentation("Fallback", [e]);
      return window.surfaceTest.reuse().renders;
    }, error("root/first"));
    // The wrappers update; the primitives inside them do not.
    expect(moved).toMatchObject({ stack: 0, text: 0, button: 0 });
    expect(await page.locator("[data-lf-error]").count()).toBe(1);
    expect(await page.locator('[data-lf-node="root/first"][data-lf-error]').count()).toBe(1);
  } finally {
    await page.close();
  }
});

const focusRows = (revision: number, labels: readonly string[]) => ({
  format: "liveframe/1",
  catalogId: surfaceTree().catalogId,
  surfaceId: "test",
  revision,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: labels.map((label) => ({
      id: `root/row-${label}`,
      kind: "button",
      variant: "primary",
      props: { label: `Row ${label}` },
    })),
  },
});

const focusTree = (revision: number, labels: readonly string[], open = false) => ({
  ...focusRows(revision, labels),
  root: {
    ...focusRows(revision, labels).root,
    children: [
      ...focusRows(revision, labels).root.children,
      ...(open
        ? [
            {
              id: "root/dialog",
              kind: "dialog",
              props: { label: "Overlay", open: true },
              children: [{ id: "root/dialog/one", kind: "button", props: { label: "Overlay one" } }],
            },
          ]
        : []),
    ],
  },
});

/** What carries focus now, as the test can see it from inside the page. */
function focused(page: { evaluate: <T>(fn: () => T) => Promise<T> }) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    return {
      text: element?.textContent ?? null,
      tag: element?.tagName ?? null,
      tabindex: element?.getAttribute("tabindex") ?? null,
      wrapper: element === document.querySelector("#app > .lf_surface"),
    };
  });
}

test("removed_focused_row_moves_focus_to_next_row", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setFocusContinuity(true);
        window.surfaceTest.arrive(value);
      },
      focusRows(1, ["a", "b", "c"]),
    );
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a", "c"]));
    expect((await focused(page)).text).toBe("Row c 0");
  } finally {
    await page.close();
  }
});

test("last_row_removed_moves_focus_to_previous", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setFocusContinuity(true);
        window.surfaceTest.arrive(value);
      },
      focusRows(1, ["a", "b", "c"]),
    );
    await page.getByRole("button", { name: /^Row c/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a", "b"]));
    expect((await focused(page)).text).toBe("Row b 0");
  } finally {
    await page.close();
  }
});

/** The three focus rows with a focus mark, on surface `surfaceId`. */
const marked = (revision: number, focus: string | undefined, surfaceId = "test") => ({
  ...focusRows(revision, ["a", "b", "c"]),
  surfaceId,
  ...(focus === undefined ? {} : { focus }),
});

/** The focused element's text and the surface section it sits in. */
function focusedIn(page: { evaluate: <T>(fn: () => T) => Promise<T> }) {
  return page.evaluate(() => ({
    text: document.activeElement?.textContent ?? null,
    section: document.activeElement?.closest("section")?.id ?? null,
  }));
}

test("changed_focus_mark_moves_focus_once", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const arrive = (value: unknown) => page.evaluate((tree: unknown) => window.surfaceTest.arrive(tree), value);
    await arrive(marked(2, undefined));
    await arrive(marked(3, "root/row-b"));
    expect((await focused(page)).text).toBe("Row b 0");
    // The user moves on; a later revision with the same mark leaves focus where the user put it.
    await page.getByRole("button", { name: /^Row a/ }).focus();
    await arrive(marked(4, "root/row-b"));
    expect((await focused(page)).text).toBe("Row a 0");
    // A changed mark moves it again; clearing the mark moves nothing.
    await arrive(marked(5, "root/row-c"));
    expect((await focused(page)).text).toBe("Row c 0");
    await page.getByRole("button", { name: /^Row a/ }).focus();
    // A rejected arrival is not a revision: the next accepted one compares against revision 5's mark.
    await page.evaluate(() => window.surfaceTest.setInvalidMode("keep-last"));
    await arrive({ ...marked(6, undefined), focus: "root/missing" });
    await arrive(marked(7, "root/row-c"));
    expect((await focused(page)).text).toBe("Row a 0");
    await arrive(marked(8, undefined));
    expect((await focused(page)).text).toBe("Row a 0");
    expect(
      await page.evaluate(() => window.surfaceTest.events().filter((event) => event.type === "focus-missed")),
    ).toEqual([]);
  } finally {
    await page.close();
  }
});

test("focus_mark_on_the_first_tree_follows_the_decided_rule", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const arrive = (value: unknown) => page.evaluate((tree: unknown) => window.surfaceTest.arrive(tree), value);
    // A new surfaceId is a first tree: its mark records the starting point and moves nothing.
    await arrive(marked(1, "root/row-b", "fresh"));
    expect((await focused(page)).text).not.toBe("Row b 0");
    await arrive(marked(2, "root/row-b", "fresh"));
    expect((await focused(page)).text).not.toBe("Row b 0");
    await arrive(marked(3, "root/row-c", "fresh"));
    expect((await focused(page)).text).toBe("Row c 0");
  } finally {
    await page.close();
  }
});

test("focus_mark_cannot_reach_another_surface", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(([a, b]) => window.surfaceTest.mountPair(a, b), [
      marked(1, undefined, "one"),
      marked(1, undefined, "two"),
    ] as const);
    // Both surfaces hold a node `root/row-a`; the mark on the second resolves only among its own ids.
    await page.evaluate((tree: unknown) => window.surfaceTest.arrivePair(1, tree), marked(2, "root/row-a", "two"));
    expect(await focusedIn(page)).toEqual({ text: "Row a 0", section: "b" });
    await page.evaluate((tree: unknown) => window.surfaceTest.arrivePair(0, tree), marked(2, "root/row-b", "one"));
    expect(await focusedIn(page)).toEqual({ text: "Row b 0", section: "a" });
  } finally {
    await page.close();
  }
});

test("focus_mark_without_a_focusable_element_is_reported", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    const arrive = (value: unknown) => page.evaluate((tree: unknown) => window.surfaceTest.arrive(tree), value);
    const open = (revision: number, focus: string) => {
      const value = focusTree(revision, ["a"], true);
      const note = { id: "root/note", kind: "text", props: { text: "Note" } };
      return { ...value, focus, root: { ...value.root, children: [...value.root.children, note] } };
    };
    await arrive(open(2, "root/row-a"));
    await page.getByRole("button", { name: /^Row a/ }).focus();
    // The dialog draws no element with its domId; the text draws one that cannot take focus. The root draws one
    // that cannot either, but focus is already inside it, so nothing is missed.
    await arrive(open(3, "root/dialog"));
    await arrive(open(4, "root/note"));
    await arrive(open(5, "root"));
    expect((await focused(page)).text).toBe("Row a 0");
    expect(
      await page.evaluate(() => window.surfaceTest.events().filter((event) => event.type === "focus-missed")),
    ).toEqual([
      { type: "focus-missed", nodeId: "root/dialog", reason: "no-element" },
      { type: "focus-missed", nodeId: "root/note", reason: "not-focusable" },
    ]);
  } finally {
    await page.close();
  }
});

test("empty_surface_focuses_wrapper", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setFocusContinuity(true);
        window.surfaceTest.arrive(value);
      },
      focusRows(1, ["a"]),
    );
    await page.getByRole("button", { name: /^Row a/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, []));
    expect(await focused(page)).toMatchObject({ tag: "DIV", tabindex: "-1", wrapper: true });
  } finally {
    await page.close();
  }
});

test("focus_outside_surface_is_left_alone", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setFocusContinuity(true);
        window.surfaceTest.arrive(value);
      },
      focusRows(1, ["a", "b"]),
    );
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate(() => {
      const outside = document.createElement("button");
      outside.id = "outside";
      outside.textContent = "Outside";
      document.body.append(outside);
      outside.focus();
    });
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a"]));
    expect(await focused(page)).toMatchObject({ text: "Outside", tag: "BUTTON" });
  } finally {
    await page.close();
  }
});

test("portal_focus_is_continued", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(
      (value: unknown) => {
        window.surfaceTest.setFocusContinuity(true);
        window.surfaceTest.arrive(value);
      },
      focusTree(1, ["a"], true),
    );
    await page.getByRole("button", { name: "Overlay one" }).focus();
    expect((await focused(page)).text).toBe("Overlay one 0");
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a"]));
    expect((await focused(page)).text).toBe("Row a 0");
  } finally {
    await page.close();
  }
});

test("focus_continuity_on_by_default", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(1, ["a", "b", "c"]));
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a", "c"]));
    expect((await focused(page)).text).toBe("Row c 0");
    expect(await page.evaluate(() => window.surfaceTest.intents())).toEqual([]);
    expect(await page.locator("#app > .lf_surface").first().getAttribute("tabindex")).toBe("-1");
  } finally {
    await page.close();
  }
});

test("focus_continuity_false_adds_nothing", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => window.surfaceTest.setFocusContinuity(false));
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(1, ["a", "b", "c"]));
    await page.getByRole("button", { name: /^Row b/ }).focus();
    const snapshots = await page.evaluate(
      (value: unknown) => {
        const onDocument = document.querySelectorAll;
        const onElement = Element.prototype.querySelectorAll;
        let queries = 0;
        document.querySelectorAll = function (...args: Parameters<typeof onDocument>) {
          queries++;
          return onDocument.apply(this, args);
        };
        Element.prototype.querySelectorAll = function (...args: Parameters<typeof onElement>) {
          queries++;
          return onElement.apply(this, args);
        };
        try {
          window.surfaceTest.arrive(value);
          return queries;
        } finally {
          document.querySelectorAll = onDocument;
          Element.prototype.querySelectorAll = onElement;
        }
      },
      focusRows(2, ["a", "c"]),
    );
    expect(snapshots).toBe(0);
    expect(await focused(page)).toMatchObject({ tag: "BODY" });
    expect(await page.evaluate(() => document.querySelector("#app > .lf_surface")?.hasAttribute("tabindex"))).toBe(
      false,
    );
  } finally {
    await page.close();
  }
});

/** Puts `count` host buttons before and after the surface, outside both the wrapper and the portal. */
function surroundWithHostButtons(page: { evaluate: <T, A>(fn: (arg: A) => T, arg: A) => Promise<T> }, count: number) {
  return page.evaluate((n: number) => {
    const app = document.querySelector("#app");
    if (!app) throw new Error("no #app");
    for (const [where, label] of [
      ["beforebegin", "Host before"],
      ["afterend", "Host after"],
    ] as const) {
      const host = document.createElement("div");
      host.className = "host-page";
      for (let index = 0; index < n; index++) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${label} ${index}`;
        host.append(button);
      }
      app.insertAdjacentElement(where, host);
    }
  }, count);
}

async function focusRowsPage(labels: readonly string[]) {
  const page = await browser.newPage();
  await page.goto(server.url.href);
  await page.waitForSelector("button");
  await page.evaluate(
    (value: unknown) => {
      window.surfaceTest.setFocusContinuity(true);
      window.surfaceTest.arrive(value);
    },
    focusRows(1, labels),
  );
  return page;
}

test("focus_snapshot_reads_no_style_while_focus_survives", async () => {
  const page = await focusRowsPage(["a", "b", "c"]);
  try {
    await surroundWithHostButtons(page, 1000);
    await page.getByRole("button", { name: /^Row b/ }).focus();
    const reads = await page.evaluate(
      (value: unknown) => {
        const style = window.getComputedStyle;
        const rects = Element.prototype.getClientRects;
        const query = document.querySelectorAll;
        const counts = { style: 0, rects: 0, documentQueries: 0 };
        window.getComputedStyle = (...args: Parameters<typeof style>) => {
          counts.style++;
          return style(...args);
        };
        Element.prototype.getClientRects = function () {
          counts.rects++;
          return rects.call(this);
        };
        document.querySelectorAll = function (...args: Parameters<typeof query>) {
          counts.documentQueries++;
          return query.apply(this, args);
        };
        try {
          window.surfaceTest.arrive(value);
          return counts;
        } finally {
          window.getComputedStyle = style;
          Element.prototype.getClientRects = rects;
          document.querySelectorAll = query;
        }
      },
      focusRows(2, ["a", "b"]),
    );
    expect(reads).toEqual({ style: 0, rects: 0, documentQueries: 0 });
    expect((await focused(page)).text).toBe("Row b 0");
  } finally {
    await page.close();
  }
});

test("removed_focused_row_moves_focus_to_the_next_row_in_the_surface", async () => {
  const page = await focusRowsPage(["a", "b", "c"]);
  try {
    await surroundWithHostButtons(page, 3);
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a", "c"]));
    expect((await focused(page)).text).toBe("Row c 0");
  } finally {
    await page.close();
  }
});

test("removed_last_tabbable_falls_back_to_previous_then_wrapper", async () => {
  const page = await focusRowsPage(["a", "b"]);
  try {
    // A tabbable host element follows the surface in document order; focus stays inside the surface.
    await surroundWithHostButtons(page, 1);
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(2, ["a"]));
    expect((await focused(page)).text).toBe("Row a 0");
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), focusRows(3, []));
    expect(await focused(page)).toMatchObject({ tag: "DIV", tabindex: "-1", wrapper: true });
  } finally {
    await page.close();
  }
});

test("candidate_hidden_by_the_same_update_is_skipped", async () => {
  const page = await focusRowsPage(["a", "b", "c"]);
  try {
    // Row c is visible before the update, and the same update makes it the hidden ghost variant. A class
    // change, not a structural selector: WebKit's computed style lags `:nth-child` after a React removal.
    await page.addStyleTag({ content: "#app .lf_surface .lf_button_ghost_root { display: none; }" });
    await page.getByRole("button", { name: /^Row b/ }).focus();
    const update = focusRows(2, ["a", "c"]);
    update.root.children[1] = { ...update.root.children[1]!, variant: "ghost" };
    await page.evaluate((value: unknown) => window.surfaceTest.arrive(value), update);
    expect(await page.locator("#app .lf_button_ghost_root").count()).toBe(1);
    expect((await focused(page)).text).toBe("Row a 0");
  } finally {
    await page.close();
  }
});

test("focus_placed_by_the_host_during_the_commit_is_kept", async () => {
  const page = await focusRowsPage(["a", "b", "c"]);
  try {
    await page.getByRole("button", { name: /^Row b/ }).focus();
    await page.evaluate(
      (value: unknown) => {
        // The removal of the focused row is the commit's mutation phase; focus placed there is the host's.
        const remove = Node.prototype.removeChild;
        Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
          const removed = remove.call(this, child) as T;
          if (child instanceof HTMLElement && child.textContent?.startsWith("Row b")) {
            Node.prototype.removeChild = remove;
            [...document.querySelectorAll<HTMLElement>("#app button")]
              .find((button) => button.textContent?.startsWith("Row a"))
              ?.focus();
          }
          return removed;
        };
        try {
          window.surfaceTest.arrive(value);
        } finally {
          Node.prototype.removeChild = remove;
        }
      },
      focusRows(2, ["a", "c"]),
    );
    expect((await focused(page)).text).toBe("Row a 0");
  } finally {
    await page.close();
  }
});

test("focus_placed_outside_the_surface_during_the_commit_is_kept", async () => {
  const page = await focusRowsPage(["a", "b", "c"]);
  try {
    await surroundWithHostButtons(page, 1);
    await page.getByRole("button", { name: /^Row b/ }).focus();
    const kept = await page.evaluate(
      (value: unknown) => {
        // Focus the host places on its own element during the commit's mutation phase is the host's.
        const host = [...document.querySelectorAll<HTMLElement>("button")].find((button) => !button.closest("#app"));
        const remove = Node.prototype.removeChild;
        Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
          const removed = remove.call(this, child) as T;
          if (child instanceof HTMLElement && child.textContent?.startsWith("Row b")) {
            Node.prototype.removeChild = remove;
            host?.focus();
          }
          return removed;
        };
        try {
          window.surfaceTest.arrive(value);
        } finally {
          Node.prototype.removeChild = remove;
        }
        return host !== undefined && document.activeElement === host;
      },
      focusRows(2, ["a", "c"]),
    );
    expect(kept).toBe(true);
  } finally {
    await page.close();
  }
});

test("surface_reads_updated_limits_without_resetting_the_core", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.locator("button").click();
    expect(await page.locator("button").textContent()).toContain("Counter 1");
    const base = surfaceTree(2);
    const large: unknown = {
      ...base,
      root: {
        ...base.root,
        children: [
          ...(base.root.children ?? []),
          ...Array.from({ length: 5997 }, (_, i) => ({
            id: `root/extra-${i}`,
            kind: "text",
            props: { text: `Extra ${i}` },
          })),
        ],
      },
    };
    await page.evaluate((value: unknown) => window.surfaceTest.updateWithLimits(value, { nodes: 10_000 }), large);
    expect(await page.locator("button").textContent()).toContain("Counter 1");
    expect(await page.locator("#app").textContent()).toContain("Extra 5996");
  } finally {
    await page.close();
  }
});

test("density_overlay_swaps_tokens_without_a_widget_render", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(server.url.href);
    await page.waitForSelector("button");
    await page.evaluate(() => window.surfaceTest.mountDensity());
    await page.waitForSelector("button");
    const before = await page.evaluate(() => {
      const wrapper = document.querySelector("#app .lf_surface") as HTMLElement;
      const portal = wrapper.nextElementSibling as HTMLElement;
      const button = wrapper.querySelector("button") as HTMLButtonElement;
      (window as unknown as { __denseBtn: Element }).__denseBtn = button;
      return {
        renders: window.surfaceTest.densityRenders(),
        space2: getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim(),
        wrapperAttr: wrapper.getAttribute("data-lf-density"),
        portalAttr: portal.getAttribute("data-lf-density"),
      };
    });
    expect(before.space2).toBe("8px");
    expect(before.wrapperAttr).toBeNull();
    expect(before.portalAttr).toBeNull();
    await page.evaluate(() => window.surfaceTest.setDensity("compact"));
    const compact = await page.evaluate(() => {
      const wrapper = document.querySelector("#app .lf_surface") as HTMLElement;
      const portal = wrapper.nextElementSibling as HTMLElement;
      const button = wrapper.querySelector("button") as HTMLButtonElement;
      return {
        renders: window.surfaceTest.densityRenders(),
        sameButton: button === (window as unknown as { __denseBtn: Element }).__denseBtn,
        space2: getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim(),
        wrapperAttr: wrapper.getAttribute("data-lf-density"),
        portalAttr: portal.getAttribute("data-lf-density"),
      };
    });
    expect(compact).toEqual({
      renders: before.renders,
      sameButton: true,
      space2: "2px",
      wrapperAttr: "compact",
      portalAttr: "compact",
    });
    await page.evaluate(() => window.surfaceTest.setDensity("comfortable"));
    const restored = await page.evaluate(() => {
      const wrapper = document.querySelector("#app .lf_surface") as HTMLElement;
      const portal = wrapper.nextElementSibling as HTMLElement;
      return {
        renders: window.surfaceTest.densityRenders(),
        space2: getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim(),
        wrapperAttr: wrapper.getAttribute("data-lf-density"),
        portalAttr: portal.getAttribute("data-lf-density"),
      };
    });
    expect(restored).toEqual({
      renders: before.renders,
      space2: "8px",
      wrapperAttr: null,
      portalAttr: null,
    });
  } finally {
    await page.close();
  }
});

/** Runs `use` with a function that draws styles through `createRenderer`; see `react-style-client.tsx`. */
async function withStyles(use: (draw: (steps: Style[][], css?: string) => Promise<Computed[]>) => Promise<void>) {
  const page = await browser.newPage();
  try {
    await page.goto(new URL("/styles", server.url).href);
    await page.waitForFunction(() => !!window.drawStyles);
    await use((steps, css) =>
      page.evaluate(({ steps, css }) => window.drawStyles(steps as Style[][], css), { steps, css } as never),
    );
  } finally {
    await page.close();
  }
}
const sideProps = (name: string) =>
  [
    ["", "X"],
    ["", "Y"],
    ["", "Top"],
    ["", "Right"],
    ["", "Bottom"],
    ["", "Left"],
    ["X", "Left"],
    ["X", "Right"],
    ["Y", "Top"],
    ["Y", "Bottom"],
  ].map((pair) => pair.map((side) => name + side) as [string, string]);
const overlapping: [string, string][] = [
  ...sideProps("padding"),
  ...sideProps("margin"),
  ["placeArea", "columnSpan"],
  ["placeArea", "rowSpan"],
];
/** Two values for a style prop; the two props of a pair never share one. */
const valuesOf = (prop: string): [unknown, unknown] => {
  if (prop === "placeArea") return ["main", "side"];
  if (prop.endsWith("Span")) return [2, 3];
  if (prop === "padding" || prop === "margin") return ["space.1", "space.2"];
  return prop.endsWith("X") || prop.endsWith("Y") ? ["space.3", "space.5"] : ["space.4", "space.6"];
};

test("an_update_draws_what_a_fresh_render_draws_for_style_props_that_overlap", async () => {
  const cases: { name: string; before: Style; after: Style }[] = [];
  for (const pair of overlapping)
    for (const [first, second] of [pair, [pair[1], pair[0]] as const]) {
      const [a, changedA] = valuesOf(first);
      const [b, changedB] = valuesOf(second);
      const both = { [first]: a, [second]: b };
      const responsive = (value: unknown) => ({ base: value, "bp.sm": value });
      const others: Record<string, Style> = {
        "the first changed": { [first]: changedA, [second]: b },
        "the second changed": { [first]: a, [second]: changedB },
        "the first alone": { [first]: a },
        "the second alone": { [second]: b },
        "the first responsive": { [first]: responsive(a), [second]: b },
        "the second responsive": { [first]: a, [second]: responsive(b) },
      };
      for (const [name, other] of Object.entries(others)) {
        cases.push({ name: `${first} + ${second}, to ${name}`, before: both, after: other });
        cases.push({ name: `${first} + ${second}, from ${name}`, before: other, after: both });
      }
    }
  await withStyles(async (draw) => {
    const after = cases.map((each) => each.after);
    const updated = await draw([cases.map((each) => each.before), after]);
    const fresh = await draw([after]);
    expect(fresh).toHaveLength(cases.length);
    expect(cases.filter((_, i) => !Bun.deepEquals(updated[i], fresh[i])).map(({ name }) => name)).toEqual([]);
  });
}, 60000);

test("a_plain_side_or_grid_line_draws_what_its_responsive_form_draws_in_horizontal_text", async () => {
  // The sheet's rules still set the properties a plain value was written as before it became longhands.
  const props = [...new Set(overlapping.flat())];
  const plain = props.map((prop) => ({ [prop]: valuesOf(prop)[0] }));
  const responsive = props.map((prop) => ({ [prop]: { base: valuesOf(prop)[0] } }));
  await withStyles(async (draw) => {
    const [unstyled] = await draw([[{}]]);
    for (const css of ["direction: ltr", "direction: rtl"]) {
      const drawn = await draw([plain], css);
      expect(drawn).toEqual(await draw([responsive], css));
      for (const each of drawn) expect(each).not.toEqual(unstyled as Computed);
    }
  });
}, 60000);

test("static_padding_keeps_four_sides_in_vertical_writing", async () => {
  await withStyles(async (draw) => {
    const [padding, margin] = await draw(
      [[{ padding: "space.4" }, { margin: "space.4" }]],
      "writing-mode: vertical-rl",
    );
    for (const [name, drawn] of Object.entries({ padding, margin })) {
      const found = ["top", "right", "bottom", "left"].map((side) => drawn?.[`${name}-${side}`]);
      expect(found[0]).not.toBe("0px");
      expect(found).toEqual(Array(4).fill(found[0]));
    }
  });
}, 60000);

import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { launchBrowser } from "./fixtures/browser.ts";

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [new URL("./fixtures/dom-client.ts", import.meta.url).pathname],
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
            `<!doctype html><html lang="en"><head><title>DOM</title></head><body><script type="module" src="/client.js"></script></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          ),
  });
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});

async function withPage(run: (page: Page) => Promise<void>): Promise<void> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url.href);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => window.domTest.mount());
    await run(page);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
  }
}

test("dom_keeps_elements_for_unchanged_nodes_across_revisions_and_reorders", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(() => {
      const t = window.domTest;
      t.update(1, [
        ["a", "A"],
        ["b", "B"],
        ["c", "C"],
        ["d", "D"],
      ]);
      const first = Object.fromEntries(
        ["root", "root/a", "root/b", "root/c", "root/d"].map((id) => [id, t.element(id)]),
      );
      // A focused row that keeps its place among the moved ones keeps its focus. The node's outer element is
      // `display: contents`, which takes no focus, so its box is focused.
      const focused = first["root/b"]?.firstElementChild as HTMLElement;
      focused.tabIndex = 0;
      focused.focus();
      const focusTaken = document.activeElement === focused;
      t.draws.length = 0;
      // `d` moves to the front, `b`'s text changes, `c` leaves and `e` arrives.
      const ok = t.update(2, [
        ["d", "D"],
        ["a", "A"],
        ["b", "B2"],
        ["e", "E"],
      ]);
      const drawsOnChange = [...t.draws].sort();
      const order = [...(t.element("root")?.firstElementChild?.children ?? [])].map((child) =>
        child.getAttribute("data-lf-node"),
      );
      const same = Object.fromEntries(
        ["root", "root/a", "root/b", "root/d"].map((id) => [id, t.element(id) === first[id]]),
      );
      const focusKept = document.activeElement === focused;
      const bProps = t.element("root/b")?.firstElementChild?.getAttribute("data-props");
      const cGone = t.element("root/c") === null && !(first["root/c"] as HTMLElement).isConnected;
      // An identical revision draws nothing.
      t.draws.length = 0;
      t.update(3, [
        ["d", "D"],
        ["a", "A"],
        ["b", "B2"],
        ["e", "E"],
      ]);
      return { ok, focusTaken, drawsOnChange, order, same, focusKept, bProps, cGone, drawsOnSame: [...t.draws] };
    });
    expect(outcome.ok).toBe(true);
    // Only the changed node, the new node and their parent are drawn again.
    expect(outcome.drawsOnChange).toEqual(["root", "root/b", "root/e"]);
    expect(outcome.order).toEqual(["root/d", "root/a", "root/b", "root/e"]);
    expect(outcome.same).toEqual({ root: true, "root/a": true, "root/b": true, "root/d": true });
    expect(outcome.focusTaken).toBe(true);
    expect(outcome.focusKept).toBe(true);
    expect(outcome.bProps).toBe(JSON.stringify({ text: "B2" }));
    expect(outcome.cGone).toBe(true);
    expect(outcome.drawsOnSame).toEqual([]);
  });
}, 30000);

test("dom_refuses_a_confirm_required_action_without_confirm_and_mints_intent_ids", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(async () => {
      const t = window.domTest;
      const button = (id: string, name: string, args: Record<string, string>) => ({
        id: `root/${id}`,
        kind: "button",
        props: { label: id },
        events: { onPress: { type: "action" as const, name, args } },
      });
      const tree = (revision: number) => ({
        format: "liveframe/1",
        catalogId: "proof.ui@1",
        surfaceId: "s",
        revision,
        root: {
          id: "root",
          kind: "stack",
          props: {},
          children: [
            button("escalate", "tasks.escalate", { id: "t1", reason: "r" }),
            button("claim", "tasks.claim", { id: "t1" }),
          ],
        },
      });
      t.mount({ validator: t.confirming });
      t.updateRaw(tree(1));
      t.emit("root/escalate", "onPress");
      t.emit("root/claim", "onPress");
      t.emit("root/claim", "onPress");
      const refused = {
        origins: t.origins.map(({ nodeId, confirmed }) => [nodeId, confirmed === true]),
        events: [...t.events],
      };
      const ids = t.origins.map(({ intentId }) => intentId);
      // With `confirm`, the approved emit is marked.
      t.mount({ validator: t.confirming, confirm: async () => true });
      t.updateRaw(tree(1));
      await t.emit("root/escalate", "onPress");
      return { refused, ids, approved: t.origins.map(({ nodeId, confirmed }) => [nodeId, confirmed === true]) };
    });
    expect(outcome.refused).toEqual({
      origins: [
        ["root/claim", false],
        ["root/claim", false],
      ],
      events: [{ type: "emit-rejected", nodeId: "root/escalate", event: "onPress", reason: "no-confirm" }],
    });
    expect(outcome.ids[0]).not.toBe(outcome.ids[1]);
    for (const id of outcome.ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(outcome.approved).toEqual([["root/escalate", true]]);
  });
}, 30000);

test("two_fast_emits_under_latency_both_take_effect", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(async () => {
      const t = window.domTest;
      // A host that answers each intent after a delay and, like `handleIntent`, refuses a stale revision (H2).
      const done = new Set<string>();
      let revision = 1;
      const refused: number[] = [];
      const box = (id: string) => ({
        id: `root/${id}`,
        kind: "checkbox",
        props: { label: id, checked: done.has(id) },
        events: { onChange: { type: "action" as const, name: "tasks.claim", args: { id } } },
      });
      const tree = (ids: readonly string[]) => ({
        format: "liveframe/1",
        catalogId: "proof.ui@1",
        surfaceId: "s",
        revision,
        root: { id: "root", kind: "stack", props: {}, children: ids.map(box) },
      });
      let rows = ["a", "b", "gone"];
      t.mount({
        onIntent: async (intent, origin) => {
          await new Promise((resolve) => setTimeout(resolve, 30));
          if (origin.revision !== revision || intent.type !== "action") {
            refused.push(origin.revision);
            return;
          }
          done.add(String(intent.args.id));
          revision++;
          if (done.has("a")) rows = rows.filter((id) => id !== "gone");
          // The answering frame is accepted before the promise resolves (the transport contract).
          t.updateRaw(tree(rows));
        },
      });
      t.updateRaw(tree(rows));
      const sent = [t.emit("root/a", "onChange", true), t.emit("root/b", "onChange", true)];
      const vanished = t.emit("root/gone", "onChange", true);
      await Promise.all([...sent, vanished]);
      const checked = ["a", "b"].map(
        (id) => JSON.parse(t.element(`root/${id}`)?.firstElementChild?.getAttribute("data-props") ?? "{}").checked,
      );
      return { checked, refused, events: [...t.events] };
    });
    expect(outcome.checked).toEqual([true, true]);
    expect(outcome.refused).toEqual([]);
    expect(outcome.events).toEqual([
      { type: "emit-dropped", nodeId: "root/gone", event: "onChange", reason: "not-offered" },
    ]);
  });
}, 30000);

test("patched_tree_with_an_invalid_row_draws_the_fallback", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(() => {
      const t = window.domTest;
      t.update(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      // One row of a known base turns invalid: the patch is rejected, and the applied tree is validated whole.
      const invalid = t.patch([{ op: "set", id: "root/b", kind: "text", props: { text: 42 as never } }]);
      const fallback = t.container.querySelector(".fallback") !== null && t.element("root/a") === null;
      // The same row made valid again is accepted from the patch alone, and draws.
      const valid = t.patch([{ op: "set", id: "root/b", kind: "text", props: { text: "B2" } }]);
      const props = t.element("root/b")?.querySelector("[data-props]")?.getAttribute("data-props");
      return { invalid, fallback, valid, props };
    });
    expect(outcome.invalid).toEqual({ patched: false, drawn: false });
    expect(outcome.fallback).toBe(true);
    expect(outcome.valid).toEqual({ patched: true, drawn: true });
    expect(outcome.props).toBe(JSON.stringify({ text: "B2" }));
  });
}, 30000);

test("dom_invalid_arrival_draws_only_the_fallback", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(() => {
      const t = window.domTest;
      t.update(1, [["a", "A"]]);
      const [wrapper, portal] = [...t.container.children] as HTMLElement[];
      // Valid JSON in shape, but a node of a kind outside the catalog: no part of it may draw.
      const invalid = t.updateRaw({
        format: "liveframe/1",
        catalogId: "proof.ui@1",
        surfaceId: "s",
        revision: 2,
        root: { id: "root", kind: "stack", props: {}, children: [{ id: "root/x", kind: "script", props: {} }] },
      });
      const drawn = {
        wrapper: [...(wrapper?.children ?? [])].map((child) => child.outerHTML),
        // The live regions are the library's, not the tree's.
        portal: portal?.querySelectorAll(":scope > :not([data-lf-live])").length,
        nodes: t.container.querySelectorAll("[data-lf-node]").length,
      };
      // A later valid revision draws again.
      const recovered = t.update(3, [["a", "A"]]) && t.element("root/a") !== null;
      return { invalid, drawn, recovered, fallbackGone: t.container.querySelector(".fallback") === null };
    });
    expect(outcome.invalid).toBe(false);
    expect(outcome.drawn).toEqual({ wrapper: ['<p class="fallback">Unavailable</p>'], portal: 0, nodes: 0 });
    expect(outcome.recovered).toBe(true);
    expect(outcome.fallbackGone).toBe(true);
  });
}, 30000);

test("a_dom_surface_set_without_a_new_tree_reads_no_node", async () => {
  await withPage(async (page) => {
    const reads = await page.evaluate(() => {
      const t = window.domTest;
      t.watchStyle(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      const valid = t.surface.snapshot().valid;
      t.surface.set({ transparency: "reduced" });
      t.surface.set({ transparency: "auto" });
      t.surface.set({ wrapperClass: "host" });
      return { valid, reads: t.styleReads() };
    });
    expect(reads).toEqual({ valid: true, reads: 0 });
  });
}, 30000);

test("a_patch_that_adds_the_first_responsive_value_adds_the_container_class", async () => {
  await withPage(async (page) => {
    const classes = await page.evaluate(() => {
      const t = window.domTest;
      const wrapper = () => (t.container.firstElementChild as HTMLElement).classList.contains("lf_container");
      const responsive = { position: { base: "static", "bp.md": "sticky" } };
      t.update(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      const before = wrapper();
      const added = t.patch([{ op: "set", id: "root/a", kind: "text", props: { text: "A" }, style: responsive }]);
      const after = wrapper();
      // A patch to a sibling keeps the answer: the responsive row is still in the tree.
      t.patch([{ op: "set", id: "root/b", kind: "text", props: { text: "B2" } }]);
      return { before, added, after, sibling: wrapper() };
    });
    expect(classes).toEqual({ before: false, added: { patched: true, drawn: true }, after: true, sibling: true });
  });
}, 30000);

test("a_patch_that_removes_the_last_one_drops_it", async () => {
  await withPage(async (page) => {
    const classes = await page.evaluate(() => {
      const t = window.domTest;
      const wrapper = () => (t.container.firstElementChild as HTMLElement).classList.contains("lf_container");
      const responsive = { position: { base: "static", "bp.md": "sticky" } };
      t.update(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      t.patch([{ op: "set", id: "root/a", kind: "text", props: { text: "A" }, style: responsive }]);
      const before = wrapper();
      const removed = t.patch([{ op: "set", id: "root/a", kind: "text", props: { text: "A" } }]);
      const after = wrapper();
      t.patch([{ op: "set", id: "root/b", kind: "text", props: { text: "B2" } }]);
      return { before, removed, after, sibling: wrapper() };
    });
    expect(classes).toEqual({ before: true, removed: { patched: true, drawn: true }, after: false, sibling: false });
  });
}, 30000);

test("dom_nodes_without_style_share_one_converted_style", async () => {
  await withPage(async (page) => {
    const shared = await page.evaluate(() => {
      const t = window.domTest;
      t.update(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      return t.sharedStyle("root/a", "root/b");
    });
    // `cssStyle` is keyed by the style object, so the core's one empty style is converted once.
    expect(shared).toEqual({ same: true, frozen: true });
  });
}, 30000);

test("dom_wrapper_and_portal_carry_scope_and_switch_together", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(async () => {
      const t = window.domTest;
      t.update(1, [["a", "A"]]);
      const [wrapper, portal] = [...t.container.children] as HTMLElement[];
      const attributes = (element: HTMLElement | undefined) =>
        Object.fromEntries(
          ["class", "data-lf-theme", "data-lf-ds", "data-lf-switching", "data-lf-portal"].map((name) => [
            name,
            element?.getAttribute(name) ?? null,
          ]),
        );
      const before = [attributes(wrapper), attributes(portal)];
      t.surface.set({ theme: { id: "rack", version: "1.0.0" } });
      const during = [attributes(wrapper), attributes(portal)];
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const after = [attributes(wrapper), attributes(portal)];
      t.surface.dispose();
      return { before, during, after, left: t.container.children.length };
    });
    const scope = { class: "lf_surface", "data-lf-ds": "certified@1.0.0", "data-lf-switching": null };
    expect(outcome.before).toEqual([
      { ...scope, "data-lf-theme": "certified@1.0.0", "data-lf-portal": null },
      { ...scope, "data-lf-theme": "certified@1.0.0", "data-lf-portal": "" },
    ]);
    expect(outcome.during).toEqual([
      { ...scope, "data-lf-theme": "rack@1.0.0", "data-lf-switching": "", "data-lf-portal": null },
      { ...scope, "data-lf-theme": "rack@1.0.0", "data-lf-switching": "", "data-lf-portal": "" },
    ]);
    expect(outcome.after).toEqual([
      { ...scope, "data-lf-theme": "rack@1.0.0", "data-lf-portal": null },
      { ...scope, "data-lf-theme": "rack@1.0.0", "data-lf-portal": "" },
    ]);
    expect(outcome.left).toBe(0);
  });
}, 30000);

test("dom_throwing_implementation_falls_back_at_that_node_and_retries", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(() => {
      const t = window.domTest;
      t.throwing.add("root/b");
      const ok = t.update(1, [
        ["a", "A"],
        ["b", "B"],
      ]);
      const stack = t.element("root")?.firstElementChild;
      const drawn = [...(stack?.children ?? [])].map((child) => child.getAttribute("data-lf-node") ?? child.className);
      const failed = t.events.filter((event) => event.type === "implementation-failed");
      // The next arrival retries the node, even with the same props, and draws it once it no longer throws.
      t.throwing.clear();
      t.draws.length = 0;
      t.update(2, [
        ["a", "A"],
        ["b", "B"],
      ]);
      return {
        ok,
        drawn,
        failed,
        retried: t.draws.includes("root/b"),
        recovered: t.element("root/b") !== null && t.container.querySelector(".fallback") === null,
      };
    });
    expect(outcome.ok).toBe(true);
    // Only the throwing node is replaced; its sibling and the surface draw as usual.
    expect(outcome.drawn).toEqual(["root/a", "fallback"]);
    expect(outcome.failed).toEqual([{ type: "implementation-failed", nodeId: "root/b", kind: "text" }]);
    expect(outcome.retried).toBe(true);
    expect(outcome.recovered).toBe(true);
  });
}, 30000);

test("dom_focus_continuity_matches_the_spec", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate((): Record<string, unknown> => {
      const t = window.domTest;
      const rows = (ids: string) => [...ids].map((id) => [id, id.toUpperCase()] as const);
      const focusRow = (id: string) => {
        const box = t.element(`root/${id}`)?.firstElementChild as HTMLElement;
        box.tabIndex = 0;
        box.focus();
        return box;
      };
      const tabbable = (ids: string) => {
        for (const id of ids) (t.element(`root/${id}`)?.firstElementChild as HTMLElement).tabIndex = 0;
      };
      const wrapper = t.container.firstElementChild as HTMLElement;
      t.update(1, rows("abc"));
      tabbable("abc");
      focusRow("b");
      // The focused row leaves: focus goes to the nearest tabbable successor.
      t.update(2, rows("ac"));
      const successor = document.activeElement === t.element("root/c")?.firstElementChild;
      // The last row leaves: no successor, so the closest predecessor.
      t.update(3, rows("a"));
      const predecessor = document.activeElement === t.element("root/a")?.firstElementChild;
      // Nothing tabbable is left: the wrapper, which carries `tabindex="-1"`.
      t.update(4, []);
      const toWrapper = document.activeElement === wrapper && wrapper.getAttribute("tabindex") === "-1";
      // Focus outside the surface is never taken.
      t.update(5, rows("x"));
      tabbable("x");
      const outside = document.createElement("button");
      document.body.append(outside);
      outside.focus();
      t.update(6, []);
      const untouched = document.activeElement === outside;
      outside.remove();
      // Opted out: no tabindex on the wrapper, and a removed element's focus is not restored.
      t.mount({ focusContinuity: false });
      const plain = t.container.firstElementChild as HTMLElement;
      t.update(1, rows("ab"));
      tabbable("ab");
      focusRow("a");
      t.update(2, rows("b"));
      return {
        successor,
        predecessor,
        toWrapper,
        untouched,
        optedOut: !plain.hasAttribute("tabindex") && document.activeElement === document.body,
      };
    });
    expect(outcome).toEqual({ successor: true, predecessor: true, toWrapper: true, untouched: true, optedOut: true });
  });
}, 30000);

/**
 * A wrapper and a portal container of hand-built elements, the snapshot taken with focus on each `places` element,
 * and each snapshot's `after` and `before` set beside those a position compare gives. `null` when the snapshot is.
 */
async function snapshotBesideCompare(page: Page, editable: boolean) {
  return page.evaluate((editable) => {
    const wrapper = document.createElement("div");
    const portal = document.createElement("div");
    const scope = [wrapper, portal];
    document.body.append(...scope);
    const add = (parent: HTMLElement, tag: string, name: string) => {
      const element = document.createElement(tag);
      element.dataset.name = name;
      if (tag === "div") element.tabIndex = 0;
      parent.append(element);
      return element;
    };
    add(wrapper, "button", "first");
    add(wrapper, "a", "plain"); // No `href`: not matched.
    const middle = add(wrapper, "input", "middle");
    const group = add(wrapper, "div", "group");
    const nested = add(group, "button", "nested");
    add(group, "textarea", "after-nested");
    // A surface nested in a slot: its elements are never candidates, and the filter keeps the order.
    const foreign = add(wrapper, "section", "foreign");
    foreign.setAttribute("data-lf-ds", "");
    add(foreign, "button", "foreign-button");
    const editor = add(wrapper, "p", "editor");
    editor.contentEditable = "true";
    const last = add(wrapper, "select", "last");
    const inPortal = add(portal, "button", "portal");
    const names = (elements: readonly HTMLElement[]) => elements.map((element) => element.dataset.name);
    const places = editable
      ? [editor]
      : [wrapper.firstElementChild as HTMLElement, middle, group, nested, last, inPortal];
    const result = places.map((focused) => {
      const snapshot = window.domTest.focusSnapshot(scope, focused);
      if (!snapshot) return null;
      const candidates = [wrapper, portal].flatMap((root) => [
        ...root.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]"),
      ]);
      const owned = candidates.filter((element) => !element.closest("[data-lf-ds]"));
      const compare = (bit: number) =>
        owned.filter((element) => element !== focused && focused.compareDocumentPosition(element) & bit);
      return {
        focused: snapshot.focused === focused,
        after: names(snapshot.after),
        before: names(snapshot.before),
        compareAfter: names(compare(4)),
        compareBefore: names(compare(2)),
      };
    });
    for (const root of scope) root.remove();
    return result;
  }, editable);
}

test("the_snapshot_equals_the_position_compare_for_every_focus_place", async () => {
  await withPage(async (page) => {
    const places = await snapshotBesideCompare(page, false);
    expect(places).toHaveLength(6);
    for (const place of places) {
      expect(place).not.toBeNull();
      expect(place?.focused).toBe(true);
      expect(place?.after).toEqual(place?.compareAfter as string[]);
      expect(place?.before).toEqual(place?.compareBefore as string[]);
    }
    // The nested button follows its group and precedes the portal; the group precedes its own descendants.
    expect(places[3]?.before).toEqual(["first", "middle", "group"]);
    expect(places[2]?.after).toEqual(["nested", "after-nested", "last", "portal"]);
  });
}, 30000);

test("a_focused_element_the_selector_does_not_match_is_placed_by_its_position", async () => {
  await withPage(async (page) => {
    const [place] = await snapshotBesideCompare(page, true);
    expect(place?.before).toEqual(["first", "middle", "group", "nested", "after-nested"]);
    expect(place?.after).toEqual(["last", "portal"]);
    expect(place?.after).toEqual(place?.compareAfter as string[]);
    expect(place?.before).toEqual(place?.compareBefore as string[]);
  });
}, 30000);

/**
 * A wrapper holding a list of 100 rows, each a `div` with one button, then a toolbar button; focus on row 50's
 * button. `remove` takes rows `[from, to)` out (or the whole list when `from` is -1) after the snapshot, then the
 * adapters' restore runs. Returns the snapshot's shape and where focus went.
 */
async function removeAround(page: Page, from: number, to: number) {
  return page.evaluate(
    ([from, to]) => {
      const wrapper = document.createElement("div");
      wrapper.tabIndex = -1;
      const portal = document.createElement("div");
      document.body.append(wrapper, portal);
      const list = document.createElement("div");
      const rows = Array.from({ length: 100 }, (_, i) => {
        const row = document.createElement("div");
        const button = document.createElement("button");
        button.textContent = `row ${i}`;
        row.append(button);
        list.append(row);
        return row;
      });
      const toolbar = document.createElement("button");
      toolbar.textContent = "toolbar";
      wrapper.append(list, toolbar);
      const focused = rows[50]?.firstElementChild as HTMLElement;
      focused.focus();
      const t = window.domTest;
      const snapshot = t.focusSnapshot([wrapper, portal], focused);
      const unbounded = t.focusSnapshot([wrapper, portal], focused, Infinity);
      if (from < 0) list.remove();
      else for (const row of rows.slice(from, to)) row.remove();
      t.restoreFocus(snapshot, wrapper);
      const text = (element: Element | null | undefined) => element?.textContent ?? null;
      const result = {
        after: snapshot?.after.map(text),
        before: snapshot?.before.map(text),
        ancestors: snapshot?.ancestors?.length,
        unboundedAfter: unbounded?.after.length,
        unboundedBefore: unbounded?.before.length,
        unboundedAncestors: unbounded?.ancestors,
        focused: document.activeElement === wrapper ? "wrapper" : text(document.activeElement),
      };
      wrapper.remove();
      portal.remove();
      return result;
    },
    [from, to] as const,
  );
}

test("an_update_snapshot_keeps_the_nearest_candidates_on_each_side", async () => {
  await withPage(async (page) => {
    const outcome = await removeAround(page, 50, 51);
    const rows = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `row ${from + i}`);
    expect(outcome.after).toEqual(rows(51, 83));
    expect(outcome.before).toEqual(rows(18, 50));
    // Both sides held more, so the list is kept as the ancestor to fall back to.
    expect(outcome.ancestors).toBe(2);
    // The overlay's unbounded snapshot keeps every candidate and needs no fallback.
    expect([outcome.unboundedAfter, outcome.unboundedBefore, outcome.unboundedAncestors]).toEqual([50, 50, undefined]);
    // A removal inside the kept candidates moves focus as before: to the next row.
    expect(outcome.focused).toBe("row 51");
  });
}, 30000);

test("a_removal_past_the_kept_candidates_moves_focus_into_the_nearest_surviving_ancestor", async () => {
  await withPage(async (page) => {
    // Rows 10 to 89 go: every kept candidate on both sides. The list survives, so focus moves to its first button.
    expect((await removeAround(page, 10, 90)).focused).toBe("row 0");
    // The whole list goes: the first tabbable element left in the surface.
    expect((await removeAround(page, -1, -1)).focused).toBe("toolbar");
  });
}, 30000);

test("density_overlay_swaps_tokens_without_a_widget_render", async () => {
  await withPage(async (page) => {
    const outcome = await page.evaluate(() => {
      const t = window.domTest;
      const badMount = t.isRendererError(() => t.mountDense({ density: "tiny" }));
      t.mountDense();
      t.update(1, [
        ["a", "Alpha"],
        ["b", "Beta"],
      ]);
      const wrapper = t.container.firstElementChild as HTMLElement;
      const portal = wrapper.nextElementSibling as HTMLElement;
      const node = t.element("root/a");
      const drawsBefore = t.draws.length;
      const defaultSpace = getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim();
      const defaultAttr = wrapper.getAttribute("data-lf-density");
      t.surface.set({ density: "compact" });
      const compactSpace = getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim();
      const compactAttrs = [wrapper.getAttribute("data-lf-density"), portal.getAttribute("data-lf-density")];
      const drawsAfterCompact = t.draws.length;
      const sameNode = t.element("root/a") === node;
      // Switching to the default density omits the attribute and restores default tokens without redrawing.
      t.surface.set({ density: "comfortable" });
      const restoredSpace = getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim();
      const restoredAttrs = [wrapper.getAttribute("data-lf-density"), portal.getAttribute("data-lf-density")];
      // Uncovered density sets the attribute and falls back to default tokens.
      t.surface.set({ density: "dense" });
      const uncoveredSpace = getComputedStyle(wrapper).getPropertyValue("--lf-v-space_2").trim();
      const badSet = t.isRendererError(() => t.surface.set({ density: "tiny" }));
      return {
        badMount,
        badSet,
        defaultAttr,
        defaultSpace,
        compactSpace,
        compactAttrs,
        restoredSpace,
        restoredAttrs,
        uncoveredSpace,
        sameNode,
        extraDraws: t.draws.length - drawsBefore,
        drawsAfterCompact: drawsAfterCompact - drawsBefore,
      };
    });
    expect(outcome).toEqual({
      badMount: true,
      badSet: true,
      defaultAttr: null,
      defaultSpace: "8px",
      compactSpace: "2px",
      compactAttrs: ["compact", "compact"],
      restoredSpace: "8px",
      restoredAttrs: [null, null],
      uncoveredSpace: "8px",
      sameNode: true,
      extraDraws: 0,
      drawsAfterCompact: 0,
    });
  });
}, 30000);

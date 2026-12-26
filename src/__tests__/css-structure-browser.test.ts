// The structure sheet in a real engine (spec §5, §6.4); LIVEFRAME_BROWSER selects which.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { baseCss, structureCss } from "@arnilo/liveframe/css";
import type { Browser, Page } from "playwright";
import type { Structure } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import { css, structureCatalog } from "./fixtures/structure.ts";

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await launchBrowser();
  page = await browser.newPage();
}, 30_000);
afterAll(async () => browser?.close());

/** A loaded host can take longer than bun's 5 s default for one page. */
const WAIT = 60_000;

type Options = { nested?: boolean; app?: string; before?: string; dir?: "ltr" | "rtl" };

/** A page with the base sheet, the table's sheet and then app CSS, and one surface 400 px wide holding `markup`. */
async function draw(
  structure: Structure,
  markup: string,
  run: (page: Page) => Promise<void>,
  { nested = false, app = "", before = "", dir = "ltr" }: Options = {},
) {
  const catalog = structureCatalog(structure);
  await page.setContent(`<!doctype html><html dir="${dir}"><head><style>
      body{margin:0;font:10px/20px monospace}${before}</style>
      <style>${css(baseCss(catalog, { nested }))}</style><style>${css(structureCss(catalog, { nested }))}</style>
      <style>${app}</style></head><body><div data-lf-ds="any@1" style="width:400px">${markup}</div></body></html>`);
  await run(page);
}

/** One part: `part("a", "text")` is `box`'s slot `a` with id `a`. */
const part = (slot: string, inside = "", attributes = "", kind = "box", id = slot) =>
  `<div id="${id}" class="lf_${kind}_default_${slot}" ${attributes}>${inside}</div>`;
const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
const style = (page: Page, selector: string, property: string) =>
  page.locator(selector).evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

test(
  "renderer_rules_hold",
  async () => {
    // Rule 1: a gap counts in a row, a column and a grid, and not in a flow.
    const gap = "#root{gap:10px}";
    const two = part("root", part("a", "x") + part("b", "x"));
    const second: Structure = { "box.*.a.rest": { height: "20px" }, "box.*.b.rest": { height: "20px" } };
    for (const [arrange, y] of [
      ["column", 30],
      ["grid", 30],
      ["flow", 20],
    ] as const)
      await draw(
        { ...second, "box.*.root.rest": { arrange } },
        two,
        async (page) => {
          expect({ arrange, y: (await box(page, "#b")).y }).toEqual({ arrange, y });
        },
        { app: gap },
      );

    // Rule 2: in a flow, parts that hug and text share a line; any other part takes its own.
    await draw(
      {
        "box.*.root.rest": { arrange: "flow" },
        "box.*.a.rest": { arrange: "flow", hug: true },
        "box.*.b.rest": { arrange: "text" },
        "box.*.c.rest": { arrange: "flow" },
      },
      part("root", `${part("a", "one")}${part("b", "two")}${part("c", "three")}`),
      async (page) => {
        const [a, b, c] = await Promise.all(["#a", "#b", "#c"].map((id) => box(page, id)));
        expect(b?.x).toBeCloseTo(a?.width ?? 0, 1);
        expect(c).toMatchObject({ x: 0, width: 400 });
        expect(c?.y).toBeGreaterThanOrEqual(20);
      },
    );

    // Rule 3: a part gives way, but not below its longest word; a part whose text is cut may shrink to nothing.
    const words = "short unbreakableword";
    const narrow = part("root", part("a", words) + part("b", ""));
    const fixed: Structure = { "box.*.b.rest": { width: "390px", shrink: 0 } };
    await draw({ ...fixed, "box.*.root.rest": { arrange: "row" } }, narrow, async (page) => {
      const word = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.textContent = "unbreakableword";
        document.body.append(probe);
        return probe.getBoundingClientRect().width;
      });
      expect((await box(page, "#a")).width).toBeCloseTo(word, 0);
    });
    await draw(
      { ...fixed, "box.*.root.rest": { arrange: "row" }, "box.*.a.rest": { lines: "cut" } },
      narrow,
      async (page) => {
        expect((await box(page, "#a")).width).toBeCloseTo(10, 1);
        expect((await box(page, "#a")).height).toBe(20);
      },
    );

    // Rule 4: a percentage of a parent that has no height of its own means nothing.
    await draw({ "box.*.a.rest": { height: "50%" } }, part("root", part("a", "x")), async (page) => {
      expect((await box(page, "#a")).height).toBe(20);
    });

    // Rule 8: a menu's trigger, a button, is a flow that hugs, stated or not.
    await draw(
      { "box.*.a.rest": { arrange: "flow", hug: true } },
      `<button id="stated" class="lf_box_default_a">Open</button><button id="plain">Open</button>`,
      async (page) => {
        const [stated, plain] = [await box(page, "#stated"), await box(page, "#plain")];
        expect([stated.width, stated.height, stated.y]).toEqual([plain.width, plain.height, plain.y]);
      },
    );
  },
  WAIT,
);

test(
  "a_grid_packs_rows_it_does_not_state",
  async () => {
    const grid = part("root", part("a", "x") + part("b", "x"));
    await draw({ "box.*.root.rest": { arrange: "grid", height: "100px" } }, grid, async (page) => {
      expect((await box(page, "#b")).y).toBe(20);
    });
    await draw(
      { "box.*.root.rest": { arrange: "grid", height: "100px", rows: ["fit", "fit"], columns: ["fit"] } },
      grid,
      async (page) => {
        expect(await box(page, "#b")).toEqual({ x: 0, y: 50, width: 400, height: 50 });
      },
    );
  },
  WAIT,
);

test(
  "placed_parts_sit_where_the_table_says",
  async () => {
    await draw(
      {
        "box.*.root.rest": { holds: true, height: "100px", overflow: "scroll" },
        "box.*.a.rest": { place: "over", right: "10px", bottom: "20px", width: "30px", height: "40px" },
        "box.*.b.rest": { height: "300px" },
        "box.*.c.rest": { cover: true },
      },
      `<div style="height:50px"></div>${part("root", part("a") + part("b"))}${part("c")}`,
      async (page) => {
        expect(await box(page, "#a")).toEqual({ x: 360, y: 90, width: 30, height: 40 });
        const window = page.viewportSize();
        expect(await box(page, "#c")).toEqual({ x: 0, y: 0, width: window?.width ?? 0, height: window?.height ?? 0 });
      },
      // The scrolling part would otherwise show a bar whose width differs by engine.
      { app: "#root{scrollbar-width:none}" },
    );
    await draw(
      {
        "box.*.root.rest": { height: "100px", overflow: "scroll", bar: false },
        "box.*.a.rest": { place: "pinned", top: "0px", height: "20px" },
        "box.*.b.rest": { height: "300px" },
      },
      part("root", part("a") + part("b")),
      async (page) => {
        await page.locator("#root").evaluate((element) => element.scrollTo(0, 150));
        expect((await box(page, "#a")).y).toBe(0);
        expect((await box(page, "#b")).y).toBe(-130);
        expect(await page.locator("#root").evaluate((element) => element.clientWidth)).toBe(400);
      },
    );
  },
  WAIT,
);

test(
  "recipe_app_css_and_style_prop_win_in_order",
  async () => {
    const table: Structure = {
      "box.*.root.rest": { arrange: "row", width: "100px" },
      "box.*.root.selected": { width: "120px" },
    };
    // `h2`-like page rules lose to structure; app CSS of one class wins, over a state too; a style prop wins over both.
    const before = "div{width:50px}";
    await draw(table, part("root"), async (page) => expect((await box(page, "#root")).width).toBe(100), { before });
    await draw(table, part("root", "", "data-selected"), async (page) => {
      expect((await box(page, "#root")).width).toBe(120);
    });
    const app = ".lf_box_default_root{width:200px}";
    await draw(
      table,
      part("root", "", "data-selected"),
      async (page) => {
        expect((await box(page, "#root")).width).toBe(200);
      },
      { app },
    );
    await draw(
      table,
      part("root", "", 'data-selected style="width:300px"'),
      async (page) => {
        expect((await box(page, "#root")).width).toBe(300);
      },
      { app },
    );
    // The nested form keeps app CSS above a rest rule.
    await draw(table, part("root"), async (page) => expect((await box(page, "#root")).width).toBe(200), {
      app,
      nested: true,
    });
  },
  WAIT,
);

test(
  "states_combine_by_order",
  async () => {
    const table: Structure = {
      "box.*.root.rest": { width: "20px" },
      "box.*.root.selected": { width: "30px", height: "5px" },
      "box.*.root.disabled": { width: "20px" },
      "box.*.root.hover": { width: "90px" },
      "box.*.a.selected": { width: "7px" },
    };
    for (const nested of [false, true]) {
      const size = (attributes: string, id = "#root") => {
        let result = {};
        return draw(
          table,
          part("root", part("a"), attributes),
          async (page) => {
            const { width, height } = await box(page, id);
            result = { width, height };
          },
          { nested, app: "#root{min-height:1px}" },
        ).then(() => result);
      };
      expect(await size("data-selected")).toEqual({ width: 30, height: 5 });
      expect(await size("data-selected data-disabled")).toEqual({ width: 20, height: 5 });
      expect(await size("data-hovered")).toMatchObject({ width: 90 });
      expect(await size("data-hovered data-disabled")).toMatchObject({ width: 20 });
      expect(await size('data-hovered aria-busy="true"')).toMatchObject({ width: 20 });
      // A part follows its root's state.
      expect(await size("data-selected", "#a")).toMatchObject({ width: 7 });
    }
    // A later state brings back what `rest` says when an earlier one set it back, though it equals `rest`.
    const both = part("root", "", "data-selected data-disabled");
    await draw(
      {
        "box.*.root.rest": { lines: "cut" },
        "box.*.root.selected": { lines: "one" },
        "box.*.root.disabled": { lines: "cut" },
      },
      both,
      async (page) => {
        expect(await style(page, "#root", "overflow-x")).toBe("hidden");
        expect(await style(page, "#root", "text-overflow")).toBe("ellipsis");
      },
    );
    await draw(
      {
        "box.*.root.rest": { arrange: "grid" },
        "box.*.root.selected": { arrange: "row" },
        "box.*.root.disabled": { arrange: "grid" },
      },
      both,
      async (page) => expect(await style(page, "#root", "align-content")).toBe("start"),
    );
    // Words that share a property are stated together: the later state starts from `rest`, not from the earlier one.
    await draw(
      {
        "box.*.root.rest": { arrange: "row" },
        "box.*.root.selected": { arrange: "column" },
        "box.*.root.disabled": { hug: true },
      },
      both,
      async (page) => {
        expect(await style(page, "#root", "display")).toBe("inline-flex");
        expect(await style(page, "#root", "flex-direction")).toBe("row");
      },
    );
  },
  WAIT,
);

test(
  "hidden_parts_stay_hidden",
  async () => {
    const table: Structure = {
      "box.*.root.rest": { arrange: "row" },
      "box.*.root.open": { arrange: "grid" },
      "box.*.a.rest": { arrange: "text" },
    };
    for (const nested of [false, true])
      await draw(
        table,
        part("root", "x", "hidden open") +
          part("root", "x", 'hidden="until-found"', "box", "found") +
          part("root", "x", 'hidden="UNTIL-FOUND"', "box", "upper") +
          `<span id="text" class="lf_box_default_a" hidden="until-found"><i id="inside">x</i></span>`,
        async (page) => {
          expect(await style(page, "#root", "display")).toBe("none");
          for (const id of ["#found", "#upper"]) {
            expect(await style(page, id, "display")).toBe("flex");
            expect(await style(page, id, "content-visibility")).toBe("hidden");
          }
          expect(await style(page, "#text", "display")).toBe("block");
          expect(await page.locator("#inside").evaluate((element) => element.checkVisibility())).toBe(false);
        },
        { nested, app: ".lf_box_default_root{display:flex}" },
      );
  },
  WAIT,
);

test(
  "value_is_the_elements_own_share",
  async () => {
    const table: Structure = { "meter.*.a.rest": { arrange: "flow", width: "value", height: "4px" } };
    const meter = (id: string, value: string, inside = "") =>
      `<div class="lf_meter_default_root" style="${value}">${part("a", "", "", "meter", id)}${inside}</div>`;
    await draw(
      table,
      meter("set", "--lf-value:25%", meter("inner", "")) + meter("unset", ""),
      async (page) => {
        expect((await box(page, "#set")).width).toBe(100);
        // Neither an outer element's share nor the page's own property reaches an element that set none.
        expect((await box(page, "#inner")).width).toBe(0);
        expect((await box(page, "#unset")).width).toBe(0);
      },
      { before: ":root{--lf-value:75%}" },
    );
  },
  WAIT,
);

test(
  "right_to_left_mirrors_edges",
  async () => {
    await draw(
      {
        "box.*.root.rest": { holds: true, height: "50px", arrange: "row", justify: "start" },
        "box.*.a.rest": { place: "over", left: "10px", top: "0px", width: "30px", height: "5px" },
        "box.*.b.rest": { width: "40px" },
      },
      part("root", part("a") + part("b")),
      async (page) => {
        const root = await box(page, "#root");
        expect((await box(page, "#a")).x).toBe(root.x + 400 - 10 - 30);
        expect((await box(page, "#b")).x).toBe(root.x + 400 - 40);
      },
      { dir: "rtl" },
    );
  },
  WAIT,
);

test(
  "lines_are_kept_or_cut",
  async () => {
    const long = "many words that do not fit on one line of this narrow part at all";
    await draw(
      {
        "box.*.root.rest": { width: "100px" },
        "box.*.a.rest": { lines: "one", balance: true },
        "box.*.b.rest": { lines: "cut" },
      },
      part("root", part("a", long) + part("b", long)),
      async (page) => {
        expect((await box(page, "#a")).height).toBe(20);
        expect((await box(page, "#b")).height).toBe(20);
        const spills = (id: string) =>
          page
            .locator(id)
            .evaluate((element) => [element.scrollWidth > element.clientWidth, getComputedStyle(element).overflowX]);
        expect(await spills("#a")).toEqual([true, "visible"]);
        expect(await spills("#b")).toEqual([true, "hidden"]);
      },
    );
  },
  WAIT,
);

test(
  "nested_structure_stops_at_the_inner_surface",
  async () => {
    const table: Structure = { "box.*.root.rest": { width: "20px" }, "box.*.a.selected": { width: "70px" } };
    const inner = `<div data-lf-ds="other@1">${part("a", "", "", "box", "inner")}</div>`;
    const markup = part("root", part("a") + inner, "data-selected");
    await draw(
      table,
      markup,
      async (page) => {
        expect((await box(page, "#a")).width).toBe(70);
        expect((await box(page, "#inner")).width).toBe(20);
      },
      { nested: true },
    );
    // Without the option the outer root's state reaches in, which is what `nested` is for.
    await draw(table, markup, async (page) => expect((await box(page, "#inner")).width).toBe(70));
  },
  WAIT,
);

// `parts_are_built_as_the_catalog_says` on small pages (spec §5, §13): what the library's own sheet draws must pass
// whatever holds on the page, and a page that differs must not. LIVEFRAME_BROWSER selects the engine.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { baseCss, structureCss } from "@arnilo/liveframe/css";
import type { Browser, Page } from "playwright";
import { partCases } from "../conformance/renderer/parts.ts";
import type { Structure, StructureEntry } from "../index.ts";
import { launchBrowser } from "./fixtures/browser.ts";
import { css, structureCatalog } from "./fixtures/structure.ts";

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await launchBrowser();
  page = await browser.newPage();
}, 30_000);
afterAll(async () => browser?.close());

const WAIT = 60_000;
const theme = { id: "any", version: "1" };
const root = "lf_box_default_root";
const slot = "lf_box_default_a";

type Options = {
  app?: string;
  /** What a state or overlay fixture does once its tree is drawn. */
  drive?: (page: Page) => Promise<unknown>;
  /** The kinds of the driven fixture's tree. */
  kinds?: readonly string[];
};

/** The differences the case reports for `markup`, drawn with the table's own sheet. */
async function differences(structure: Structure, markup: string, { app = "", drive, kinds }: Options = {}) {
  const catalog = structureCatalog(structure);
  const mount = (page: Page) =>
    page.setContent(`<!doctype html><style>body{margin:0;font:10px/20px monospace}</style>
      <style>${css(baseCss(catalog))}</style><style>${css(structureCss(catalog))}</style><style>${app}</style>
      <div data-lf-conformance><div data-lf-ds="any@1" style="width:300px">${markup}</div></div>`);
  const tree = { root: { id: "root", kind: "none" } };
  const [first = "none", ...inside] = kinds ?? [];
  const driven = { root: { id: "root", kind: first, children: inside.map((kind) => ({ id: `root/${kind}`, kind })) } };
  const cases = partCases(
    {
      catalog,
      themes: [theme],
      designSystems: [],
      examples: [tree],
      fixtures: {
        survival: { tree },
        ...(kinds && drive ? { overlays: [{ kind: first, tree: driven, open: drive }] } : {}),
      },
    } as never,
    {
      open: async () => {},
      settle: async () => {},
      mount: async (page) => {
        await mount(page);
        if (!kinds) await drive?.(page);
      },
    },
  );
  const failure = await cases
    .parts_are_built_as_the_catalog_says?.(page, { theme } as never, "rule")
    .then(() => undefined)
    .catch((error) => error);
  if (failure && !failure.details) throw failure;
  return failure?.details ?? [];
}
const minimum = (part: string, state: string): Structure => ({
  [`box.*.${part}.rest`]: { minHeight: "1rem" },
  [`box.*.${part}.${state}`]: { minHeight: "3rem" },
});
const tall = `box.default.root: "minHeight" is 3rem in the catalog, 5px on the page`;

test(
  "a_part_is_judged_in_the_states_its_sheet_sees",
  async () => {
    // A selected root does not select a root of its own kind inside it, and does select its slots.
    const nested = `<div class="${root}" data-selected><div class="${root}"></div></div>`;
    expect(await differences(minimum("root", "selected"), nested)).toEqual([]);
    expect(await differences(minimum("root", "selected"), nested, { app: `.${root}{min-height:5px}` })).toEqual([
      tall,
      `box.default.root: "minHeight" is 1rem in the catalog, 5px on the page`,
    ]);
    expect(
      await differences(minimum("a", "selected"), `<div class="${root}" data-selected><p class="${slot}"></p></div>`, {
        app: `.${slot}{min-height:5px}`,
      }),
    ).toEqual([tall.replace("root", "a")]);
    // An alternate row is the root's place among its siblings, not the slot's.
    const second = `<div class="${root}"><i></i><p class="${slot}"></p></div>`;
    expect(await differences(minimum("a", "alternate"), second)).toEqual([]);
    // A part under the pointer is left alone, whether or not the implementation marks it.
    const target = `<div class="${root}" id="target">x</div>`;
    const drive = (page: Page) => page.hover("#target");
    expect(await differences(minimum("root", "hover"), target, { drive })).toEqual([]);
  },
  WAIT,
);

test(
  "states_that_hold_at_once_agree_with_the_sheet",
  async () => {
    // Every pair of entries that share a CSS property, over every kind of `rest`.
    const entries: StructureEntry[] = [
      { arrange: "row" },
      { arrange: "grid" },
      { hug: true },
      { cover: true },
      { holds: true },
      { place: "over" },
      { lines: "cut", overflow: "scroll" },
    ];
    for (const rest of [{ arrange: "column" }, { arrange: "grid", holds: true }] as const)
      for (const selected of entries)
        for (const disabled of entries) {
          const table: Structure = {
            "box.*.root.rest": rest,
            "box.*.root.selected": selected,
            "box.*.root.disabled": disabled,
          };
          const found = await differences(table, `<div class="${root}" data-selected data-disabled></div>`);
          expect({ rest, selected, disabled, found }).toEqual({ rest, selected, disabled, found: [] });
        }
  },
  WAIT,
);

test(
  "a_size_is_compared_only_where_the_table_alone_decides_it",
  async () => {
    const fixed: Structure = { "box.*.root.rest": { width: "1rem", shrink: 0 } };
    const row = (style: string) => `<div style="display:flex"><div class="${root}" style="${style}"></div></div>`;
    expect(await differences(fixed, row(""))).toEqual([]);
    for (const style of ["flex-grow:1", "min-width:2rem", "flex-basis:90px"])
      expect(await differences(fixed, row(style))).toEqual([]);
    expect(await differences({ "box.*.root.rest": { width: "1rem", basis: "100px", shrink: 0 } }, row(""))).toEqual([]);
    // A recipe's padding is the floor of a border-box size.
    expect(await differences(fixed, row(""), { app: `.${root}{padding:0 12px}` })).toEqual([]);
    expect(await differences(fixed, row(""), { app: `.${root}{width:40px}` })).toEqual([
      `box.default.root: "width" is 1rem in the catalog, 40px on the page`,
    ]);
  },
  WAIT,
);

test(
  "a_part_placed_or_turned_differently_fails",
  async () => {
    const part = `<div class="${root}"></div>`;
    const words: [StructureEntry, string][] = [
      [{ cover: true }, '"cover" is true'],
      [{ place: "over" }, '"place" is over'],
      [{ place: "pinned" }, '"place" is pinned'],
      [{ holds: true }, '"holds" is true'],
    ];
    for (const [entry, word] of words) {
      const table: Structure = { "box.*.root.rest": entry };
      expect(await differences(table, part)).toEqual([]);
      expect(await differences(table, part, { app: `.${root}{position:static}` })).toEqual([
        `box.default.root: ${word} in the catalog, position static on the page`,
      ]);
    }
    expect(
      await differences({ "box.*.root.rest": { arrange: "row" } }, part, { app: `.${root}{flex-direction:column}` }),
    ).toEqual([`box.default.root: "arrange" is row in the catalog, flex-direction column on the page`]);
  },
  WAIT,
);

test(
  "browser_forms_of_a_kept_word_pass",
  async () => {
    // An open modal dialog that holds computes to `absolute`; `until-found` needs a box to be found in.
    const showModal = (page: Page) =>
      page.evaluate(() => (document.querySelector("dialog") as HTMLDialogElement).showModal());
    const dialog = `<dialog class="${root}">x</dialog>`;
    expect(await differences({ "box.*.root.rest": { holds: true } }, dialog, { drive: showModal })).toEqual([]);
    const found = `<div class="${root}" hidden="until-found">x</div>`;
    expect(await differences({ "box.*.root.rest": { arrange: "text" } }, found)).toEqual([]);
    // A hidden part that app CSS shows does not pass.
    expect(
      await differences({ "box.*.root.rest": { arrange: "row" } }, `<div class="${root}" hidden>x</div>`, {
        app: `.${root}[hidden][hidden]{display:flex}`,
      }),
    ).toEqual(["box.default.root: a hidden part is shown, with display flex"]);
  },
  WAIT,
);

test(
  "a_part_drawn_only_inside_an_opened_overlay_is_found",
  async () => {
    const table: Structure = { "meter.*.root.rest": { minHeight: "1rem" } };
    const draw = (page: Page) =>
      page.evaluate(() => {
        const part = Object.assign(document.createElement("div"), { className: "lf_meter_default_root" });
        document.querySelector("[data-lf-ds]")?.append(part);
      });
    expect(await differences(table, "", { kinds: ["box", "meter"], drive: draw })).toEqual([]);
    expect(await differences(table, "", { kinds: ["box", "meter"], drive: async () => {} })).toEqual([
      "meter.root: no element carries its slot class in any example or fixture",
    ]);
  },
  WAIT,
);

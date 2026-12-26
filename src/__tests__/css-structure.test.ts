import { expect, test } from "bun:test";
import { baseCss, structureCss } from "@arnilo/liveframe/css";
import { stateSelectorsFor } from "../css/design-system.ts";
import { recipeDeclarations } from "../css/recipe.ts";
import type { Structure, StructureEntry } from "../index.ts";
import { css, structureCatalog } from "./fixtures/structure.ts";

const project = (structure: Structure, nested = false) => css(structureCss(structureCatalog(structure), { nested }));
/** The body of `box`'s root at rest, for one entry. */
const rest = (entry: StructureEntry) =>
  project({ "box.default.root.rest": entry }).match(/\.lf_box_default_root\{((?!--lf-value)[^}]*)\}/)?.[1];

test("structure_sheet_is_deterministic_and_empty_without_a_table", () => {
  for (const nested of [false, true]) {
    expect(css(structureCss(structureCatalog(), { nested }))).toBe("");
    expect(project({}, nested)).toBe("");
  }
  const entries = {
    "box.*.root.rest": { arrange: "row", hug: true, width: "1rem" },
    "box.quiet.a.hover": { place: "over", top: "0px", lines: "cut" },
    "meter.*.a.open": { grow: 1, arrange: "grid", rows: ["fit"] },
  } as const satisfies Structure;
  const reversed = Object.fromEntries(
    Object.entries(entries)
      .reverse()
      .map(([key, entry]) => [key, Object.fromEntries(Object.entries(entry).reverse())]),
  ) as Structure;
  const catalog = structureCatalog(reversed);
  const shuffled = { ...catalog, definitions: [...catalog.definitions].reverse() };
  expect(css(structureCss(shuffled))).toBe(project(entries));
  // Every other sheet keeps its bytes.
  expect(css(baseCss(catalog))).toBe(css(baseCss(structureCatalog())));
  expect(structureCss(structureCatalog({ "box.*.root.rest": { left: "0px" } }))).toMatchObject({
    ok: false,
    errors: [{ pointer: "/structure/box.*.root.rest/left" }],
  });
});

test("each_word_projects_its_declarations", () => {
  const cases: [StructureEntry, string][] = [
    [{ arrange: "row" }, "display:flex;flex-direction:row"],
    [{ arrange: "column", hug: true }, "display:inline-flex;flex-direction:column"],
    [{ arrange: "grid" }, "display:grid;align-content:start"],
    [{ arrange: "grid", hug: true, rows: ["fit"] }, "display:inline-grid;grid-template-rows:auto"],
    [{ arrange: "flow" }, "display:block"],
    [{ arrange: "flow", hug: true }, "display:inline-block"],
    [{ arrange: "text" }, "display:inline"],
    [{ align: "baseline" }, "align-items:baseline"],
    [{ justify: "between" }, "justify-content:space-between"],
    [{ justify: "end" }, "justify-content:end"],
    [{ wrap: "wrap" }, "flex-wrap:wrap"],
    [{ textAlign: "start" }, "text-align:start"],
    [{ width: "fit", minWidth: "0px", maxWidth: "90vw" }, "width:fit-content;min-width:0px;max-width:90vw"],
    [{ height: "fill", minHeight: "2.25rem", maxHeight: "100%" }, "height:100%;min-height:2.25rem;max-height:100%"],
    [{ width: "value", height: "value" }, "width:var(--lf-value,0%);height:var(--lf-value,0%)"],
    [{ columns: ["1px", "1fr", "fit"] }, "grid-template-columns:1px 1fr auto"],
    [{ spanColumns: "all", spanRows: 2 }, "grid-column:1/-1;grid-row:span 2"],
    [{ grow: 1, shrink: 0, basis: "0px" }, "flex-grow:1;flex-shrink:0;flex-basis:0px"],
    [
      { place: "over", top: "0px", right: "1rem", bottom: "50%", left: "value" },
      "position:absolute;top:0px;inset-inline-end:1rem;bottom:50%;inset-inline-start:var(--lf-value,0%)",
    ],
    [{ place: "pinned", top: "0px" }, "position:sticky;top:0px"],
    [{ holds: true }, "position:relative"],
    [{ lines: "one" }, "white-space:nowrap"],
    [{ lines: "cut" }, "white-space:nowrap;overflow:hidden;text-overflow:ellipsis"],
    [{ overflow: "visible" }, "overflow:visible"],
    [{ overflow: "clip" }, "overflow:hidden"],
    [{ overflow: "scroll", bar: false }, "overflow:auto;scrollbar-width:none"],
    [{ overflow: "scrollX" }, "overflow:auto hidden"],
    [{ cover: true }, "position:fixed;top:0;inset-inline-end:0;bottom:0;inset-inline-start:0"],
    [{ balance: true }, "text-wrap-style:balance"],
    [
      { marginTop: "space.1", marginBottom: "space.1" },
      "margin-top:var(--lf-v-space_1);margin-bottom:var(--lf-v-space_1)",
    ],
  ];
  for (const [entry, expected] of cases) expect(rest(entry)).toBe(expected);
});

test("words_that_need_another_word_are_ignored", () => {
  expect(rest({ hug: true, width: "1px" })).toBe("width:1px");
  expect(rest({ arrange: "text", hug: true })).toBe("display:inline");
  // CSS ignores these beside this display, so the sheet writes them for a state that changes `arrange`.
  expect(rest({ arrange: "flow", justify: "center", columns: ["1fr"] })).toBe(
    "display:block;justify-content:center;grid-template-columns:1fr",
  );
  // One word wins over the other where both decide a property.
  expect(rest({ place: "over", holds: true })).toBe("position:absolute");
  expect(rest({ cover: true, place: "pinned", holds: true, top: "8px" })).toBe(
    "position:fixed;top:0;inset-inline-end:0;bottom:0;inset-inline-start:0",
  );
  expect(rest({ lines: "cut", overflow: "scroll" })).toBe("white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
});

test("a_state_writes_the_words_it_names", () => {
  const states = (structure: Structure) =>
    Object.fromEntries(
      [
        ...project(structure).matchAll(
          /^:where\(\[data-lf-ds\]\) \.lf_box_default_root:where\((.*?)\)(?::where|,|\{).*\{([^}]*)\}$/gm,
        ),
      ]
        .filter(([, condition]) => condition !== ":hover")
        .map(([, condition, body]) => [condition?.split(",")[0], body]),
    );
  // Equal to rest, and nothing else sets it: no rule.
  expect(states({ "box.*.root.rest": { width: "1px" }, "box.*.root.open": { width: "1px" } })).toEqual({});
  // Equal to rest, but another state sets it: the later state must be able to win.
  expect(
    states({
      "box.*.root.rest": { width: "2em", height: "1em" },
      "box.*.root.selected": { width: "3em" },
      "box.*.root.disabled": { width: "2em", height: "1em" },
    }),
  ).toEqual({ "[data-selected]": "width:3em", ":disabled": "width:2em" });
  // A state that leaves a shared property behind puts it back.
  expect(
    states({
      "box.*.root.rest": { arrange: "grid", lines: "cut" },
      "box.*.root.open": { arrange: "row" },
      "box.*.root.selected": { lines: "one" },
    }),
  ).toEqual({
    "[open]": "align-content:normal;display:flex;flex-direction:row",
    "[data-selected]": "overflow:visible;text-overflow:clip",
  });
  // A state that names an edge moves what `rest` placed.
  expect(states({ "box.*.root.rest": { place: "over", left: "0px" }, "box.*.root.mixed": { right: "0px" } })).toEqual({
    "[aria-checked=mixed]": "inset-inline-end:0px",
  });
});

test("states_use_the_recipe_selectors_and_order", () => {
  const catalog = structureCatalog();
  const conditions = stateSelectorsFor(catalog.vocabulary);
  const names = Object.keys(conditions).filter((state) => state !== "rest");
  const sheet = project(
    Object.fromEntries(names.map((state, i) => [`box.default.a.${state}`, { width: `${i + 1}px` }])) as Structure,
  );
  const at = names.map((_, i) => sheet.indexOf(`{width:${i + 1}px}`));
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(at[0]).toBeGreaterThan(0);
  expect(names).toContain("lifted");
  // Hover and press are cancelled by a disabled or pending control; other states are not.
  const line = (i: number) => sheet.split("\n").find((rule) => rule.includes(`{width:${i + 1}px}`)) ?? "";
  for (const [i, state] of names.entries())
    expect({ state, guarded: line(i).includes(":where(:not([aria-busy=true]") }).toEqual({
      state,
      guarded: state === "hover" || state === "active",
    });
  expect(sheet).toContain("@media (hover:hover){:where([data-lf-ds]) .lf_box_default_a:where(:hover)");
});

test("structure_and_recipes_share_no_property", () => {
  const structure = new Set<string>();
  const sheet = project({
    "box.*.root.rest": {
      arrange: "row",
      align: "center",
      justify: "end",
      wrap: "wrap",
      textAlign: "end",
      width: "1px",
      height: "1px",
      minWidth: "1px",
      maxWidth: "1px",
      minHeight: "1px",
      maxHeight: "1px",
      columns: ["1fr"],
      rows: ["1fr"],
      spanColumns: 1,
      spanRows: 1,
      grow: 1,
      shrink: 1,
      basis: "1px",
      place: "over",
      top: "1px",
      right: "1px",
      bottom: "1px",
      left: "1px",
      lines: "cut",
      bar: false,
      balance: true,
      marginTop: "space.1",
      marginBottom: "space.1",
    },
  });
  for (const [, body = ""] of sheet.matchAll(/_root\{([^}]*)\}/g))
    for (const declaration of body.split(";")) structure.add(declaration.slice(0, declaration.indexOf(":")));
  const px = { value: 1, unit: "px" } as const;
  const recipe = recipeDeclarations({
    backgroundColor: "ink",
    textColor: "ink",
    borderColor: "ink",
    outlineColor: "ink",
    borderWidth: px,
    borderTopWidth: px,
    borderRadius: px,
    borderStyle: "solid",
    padding: px,
    paddingX: px,
    paddingY: px,
    gap: px,
    typography: "body",
    opacity: 1,
    transitionDuration: { value: 1, unit: "ms" },
    translateY: px,
    outlineWidth: px,
    outlineOffset: px,
    outlineStyle: "solid",
    backdropBlur: px,
  });
  const look = recipe.split(";").map((declaration) => declaration.slice(0, declaration.indexOf(":")));
  expect(look.length).toBeGreaterThan(15);
  expect(structure.size).toBeGreaterThan(25);
  expect(look.filter((property) => structure.has(property))).toEqual([]);
});

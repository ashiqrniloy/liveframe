import { afterAll, beforeAll, expect, test } from "bun:test";
import { structureCss } from "@arnilo/liveframe/css";
import { compareSheets, type Found } from "../../../../proof/scripts/compare-sheets.ts";
import { type Browser, chromium } from "playwright";
import { catalog, catalogV2, valid } from "../catalog.ts";
import { primitiveCss, styles } from "../styles.ts";
import { starterSubjects } from "./structure-subjects.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);
afterAll(async () => browser?.close());

/** Computed values that differ from 0.5.0 and draw the same: a logical edge, and a direction left on two grids. */
const same = ["text-align: left -> start", "align-items: flex-start -> start", "flex-direction: column -> row"];
const unexpected = (found: readonly Found[]) =>
  found.filter(({ property, before, after }) => !same.includes(`${property}: ${before} -> ${after}`));

for (const adapter of ["react", "dom"] as const)
  test(`starter_structure_draws_the_same_boxes (${adapter})`, async () => {
    const subject = (await starterSubjects())[adapter];
    const structure = valid("structure sheet", structureCss(catalogV2));
    // A host loads `primitiveCss` and nothing else; without the generated part, the same comparison must fail.
    const { found } = await compareSheets(browser, {
      ...subject,
      after: [primitiveCss, primitiveCss.replace(structure, "")],
    });
    expect(unexpected(found[0] ?? [])).toEqual([]);
    expect((found[1] ?? []).filter(({ property }) => property === "box").length).toBeGreaterThan(100);
  }, 180_000);

test("starter_majors_share_one_structure", () => {
  // One sheet serves pages of both majors, so the tables may not differ.
  expect(catalog.structure).toBeDefined();
  expect(catalogV2.structure).toEqual(catalog.structure as NonNullable<typeof catalog.structure>);
});

test("starter_primitive_css_is_complete", async () => {
  expect(styles().primitives).toBe(primitiveCss);
  const declared = (css: string) =>
    new Set(
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors = "", body = ""]) =>
        selectors
          .replace(/:where\(\[data-lf-ds\]\) /g, "")
          .split(/,(?![^(]*\))/)
          .flatMap((selector) => body.split(";").map((declaration) => `${selector.trim()}{${declaration}}`)),
      ),
    );
  // Every class 0.5.0 styled is still styled.
  const old = await Bun.file(new URL("./primitives-0.5.0.css", import.meta.url)).text();
  const classes = (css: string) => new Set(css.match(/\.(?:lf_|starter-)[\w-]+/g));
  const now = classes(primitiveCss);
  expect([...classes(old)].filter((name) => !now.has(name))).toEqual([]);
  // The generated part and the rest say nothing twice.
  const structure = valid("structure sheet", structureCss(catalogV2));
  const rest = declared(primitiveCss.replace(structure, ""));
  expect([...declared(structure)].filter((rule) => rest.has(rule))).toEqual([]);
});

test("a_variant_a_host_adds_keeps_its_structure", async () => {
  const page = await browser.newPage();
  try {
    await page.setContent(`<style>${primitiveCss}</style><div data-lf-ds="own@1">
      <button id="added" class="lf_button_danger__neutral_root starter-button">Added</button>
      <button id="own" class="lf_button_default__neutral_root starter-button">Own</button>
      <div id="chart" class="lf_chart_spark_root starter-chart"></div></div>`);
    const read = (id: string) =>
      page.locator(id).evaluate((element) => {
        const { display, alignItems, justifyContent, minHeight, flexDirection, height } = getComputedStyle(element);
        return { display, alignItems, justifyContent, minHeight, flexDirection, height };
      });
    expect(await read("#added")).toEqual(await read("#own"));
    expect(await read("#added")).toMatchObject({ display: "inline-flex", minHeight: "36px" });
    expect(await read("#chart")).toMatchObject({ display: "flex", flexDirection: "column", height: "256px" });
  } finally {
    await page.close();
  }
});

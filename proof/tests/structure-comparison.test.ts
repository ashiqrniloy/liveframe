import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Structure } from "@arnilo/liveframe";
import { structureCss } from "@arnilo/liveframe/css";
import { type Browser, chromium } from "playwright";
import { structure } from "../catalog/structure.ts";
import { catalog } from "../css/fixtures.ts";
import { primitiveCss } from "../renderer/primitives/base.ts";
import { compareSheets, type Found } from "../scripts/compare-structure.ts";
import { proofSubject } from "./fixtures/structure-subject.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);
afterAll(async () => browser?.close());

const sheet = (table: Structure, app = primitiveCss) => {
  const result = structureCss({ ...catalog, structure: table });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return `${result.value}\n${app}`;
};
/** A ghost button's text starts where the line does; the old rule said `left`, which is the same in left-to-right text. */
const accepted = ({ property, before, after }: Found) =>
  property === "text-align" && before === "left" && after === "start";

/** Words whose loss changes nothing here: the browser or the parent does the same. A renderer without CSS needs them. */
const restated = {
  "a callout's grid stretches its rail to the 1px track": ["box.*.rail.rest arrange", "box.*.rail.rest width"],
  "the implementation sets the scrolled axis inline": ["scroll.*.viewport.rest overflow"],
  "a span is text": ["text.*.root.rest arrange"],
  "a button is a flow that hugs, its text centred": [
    "button.ghost.root.rest arrange",
    "select.*.trigger.rest arrange",
    "select.*.trigger.rest textAlign",
    "menu.*.trigger.rest arrange",
    "popover.*.trigger.rest arrange",
    "dialog.*.close.rest arrange",
  ],
  "a part of a row or a column is a block already": [
    "checkbox.*.indicator.rest arrange",
    "checkbox.*.indicator.rest hug",
    "switch.*.track.rest hug",
    "tab.*.root.rest hug",
  ],
};

test("the_table_has_one_source", () => {
  expect(catalog.structure as unknown).toEqual(structure);
});

test("proof_structure_draws_the_same_boxes", async () => {
  const subject = await proofSubject();
  const { elements, found } = await compareSheets(browser, { ...subject, after: [subject.after] });
  expect(elements).toBeGreaterThan(40_000);
  expect((found[0] ?? []).filter((difference) => !accepted(difference))).toEqual([]);
}, 240_000);

test("the_comparison_finds_every_planted_mistake", async () => {
  const without = (key: string, word: string): Structure =>
    Object.fromEntries(
      Object.entries(structure).flatMap(([name, entry = {}]) => {
        const words = Object.entries(entry).filter(([own]) => name !== key || own !== word);
        return words.length ? [[name, Object.fromEntries(words)]] : [];
      }),
    );
  const planted: [string, string][] = [
    [
      "a smaller button",
      sheet({
        ...structure,
        "button.default.root.rest": { ...structure["button.default.root.rest"], minHeight: "1.8rem" },
      }),
    ],
    ["an app rule dropped", sheet(structure, primitiveCss.replace(/^\[data-selected\].*$/m, ""))],
    ["an app column that cannot shrink", sheet(structure, primitiveCss.replace("minmax(0,1fr)", "1fr"))],
  ];
  // Altered, the entries that only restate a default are caught too.
  for (const [key, entry] of Object.entries({
    "box.*.rail.rest": { arrange: "flow", width: "3px" },
    "text.*.root.rest": { arrange: "column" },
    "select.*.trigger.rest": { arrange: "flow", textAlign: "end" },
    "menu.*.trigger.rest": { arrange: "row", hug: true },
    "popover.*.trigger.rest": { arrange: "flow" },
    "dialog.*.close.rest": { arrange: "column" },
  } as const))
    planted.push([`${key} altered`, sheet({ ...structure, [key]: entry })]);
  // Then every word of the table, dropped one at a time.
  for (const [key, entry] of Object.entries(structure))
    for (const word of Object.keys(entry ?? {})) planted.push([`${key} ${word}`, sheet(without(key, word))]);

  const subject = await proofSubject();
  // The scenarios repeat what the gallery and the state drawings hold; one design system and width is enough here.
  const drawings = subject.drawings.filter(({ name }) => !/^(agent-home|core-queue|git-status)\//.test(name));
  const { found } = await compareSheets(
    browser,
    { ...subject, drawings, styles: subject.styles.slice(0, 1), after: planted.map(([, css]) => css) },
    [360],
  );
  const real = planted.map(([name], i) => ({ name, found: (found[i] ?? []).filter((f) => !accepted(f)) }));
  const styleOnly = real.filter((r) => r.found.length > 0 && r.found.every(({ property }) => property !== "box"));
  // A comparison of boxes alone would miss these.
  expect(styleOnly.map((r) => r.name)).toContain("heading.*.root.rest balance");
  expect(
    real
      .filter((r) => r.found.length === 0)
      .map((r) => r.name)
      .sort(),
  ).toEqual(Object.values(restated).flat().sort());
}, 240_000);

// `resolveDesign(…).part` against the real sheets in a real engine (spec §6.4); LIVEFRAME_BROWSER selects which.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import type { Catalog, DesignSystem, Theme } from "../index.ts";
import { browserName, launchBrowser } from "./fixtures/browser.ts";
import { hostileDesign, random } from "./fixtures/hostile-design.ts";
import { type Case, partCases, partDifferences, type Setup } from "./fixtures/part-values.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import certified from "./fixtures/proof/certified.design-system.json" with { type: "json" };
import certifiedTheme from "./fixtures/proof/certified.theme.json" with { type: "json" };
import rack from "./fixtures/proof/rack.design-system.json" with { type: "json" };
import rackTheme from "./fixtures/proof/rack.theme.json" with { type: "json" };

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await launchBrowser();
  page = await browser.newPage();
}, 30_000);
afterAll(async () => browser?.close(), 30_000);

/** A loaded host can take longer than bun's 5 s default for thousands of parts. */
const WAIT = 120_000;
const proof = catalogJson as unknown as Catalog;
const theme = certifiedTheme as unknown as Theme;

/** Every case in Chromium; Firefox and WebKit, several times slower at such pages, take one in seven. */
const sampled = (cases: readonly Case[]) => cases.filter((_, i) => browserName === "chromium" || i % 7 === 0);

async function differences(setup: Setup, look: Theme, cases: readonly Case[]) {
  const found: Awaited<ReturnType<typeof partDifferences>> = [];
  for (let i = 0; i < cases.length; i += 300)
    found.push(...(await partDifferences(page, setup, look, cases.slice(i, i + 300))));
  return found;
}

test(
  "part_values_match_the_browser",
  async () => {
    for (const [system, look] of [
      [certified, certifiedTheme],
      [rack, rackTheme],
    ] as unknown as [DesignSystem, Theme][]) {
      const setup = { catalog: proof, system, registry: {} };
      const cases = partCases(setup, random(1), undefined, 4);
      expect(cases.length).toBeGreaterThan(6000);
      expect((await differences(setup, look, sampled(cases))).slice(0, 5)).toEqual([]);
    }
  },
  WAIT,
);

test(
  "part_values_match_the_browser_for_hostile_systems",
  async () => {
    for (const seed of [3, 8]) {
      const from = random(seed);
      const setup = hostileDesign(from);
      const cases = [undefined, "cosy", "compact", "airy"].flatMap((density) => partCases(setup, from, density, 20));
      expect((await differences(setup, theme, sampled(cases))).slice(0, 5)).toEqual([]);
    }
  },
  WAIT,
);

/** One kind with a root and a part, whose recipes and structure say only what a case needs. */
function planted(recipes: Record<string, unknown>, more: Partial<DesignSystem> = {}, structure?: unknown): Setup {
  const { structure: _own, ...rest } = proof;
  const definition = (kind: string) => ({
    kind,
    description: "x",
    variants: ["one", "two"],
    defaultVariant: "one",
    slots: ["root", "part"],
    children: "any",
    events: {},
    styleProps: [],
    a11y: { role: "group" },
    props: { type: "object", properties: {}, required: [], additionalProperties: false },
  });
  const catalog = {
    ...rest,
    vocabulary: { ...rest.vocabulary, densities: ["cosy", "compact"] },
    definitions: [definition("k"), definition("other")],
    ...(structure ? { structure } : {}),
  } as unknown as Catalog;
  const base = {
    "k.*.root.rest": {},
    "k.*.part.rest": { opacity: 1 },
    "other.*.root.rest": {},
    "other.*.part.rest": {},
  };
  return {
    catalog,
    system: { ...certified, recipes: { ...base, ...recipes }, ...more } as unknown as DesignSystem,
    registry: {},
  };
}
const on = (slot: string, own: string[], around: string[] = [], density?: string): Case => ({
  ...{ recipe: "k.one", slot, own, around, density },
});

test(
  "part_values_match_the_browser_where_random_cases_rarely_look",
  async () => {
    const hover = { "k.*.part.hover": { opacity: 0.5 }, "k.*.root.hover": { opacity: 0.4 } };
    const quiet = [
      on("part", ["hover", "pending"]),
      on("part", ["hover"], ["pending"]),
      on("root", ["hover"], ["pending"]),
    ];
    const structure = { "k.*.part.rest": { width: "10px" }, "k.*.part.hover": { width: "20px" } };
    const setups: [string, Setup, Case[]][] = [
      ["no recipe styles pending", planted(hover, {}, structure), quiet],
      [
        "an empty pending recipe of another kind",
        planted({ ...hover, "other.*.root.pending": {} }, {}, structure),
        quiet,
      ],
      [
        "pending only in a density that is not in use",
        planted(hover, { densities: { compact: { recipes: { "other.*.root.pending": {} } } } }),
        quiet,
      ],
      [
        "a root inside a disabled root of the same recipe",
        planted({ ...hover, "k.*.root.selected": { opacity: 0.7 } }),
        [on("root", ["hover"], ["disabled"]), on("root", [], ["selected"]), on("root", ["hover"], ["selected"])],
      ],
      [
        "a state equal to rest in the density but not at the default",
        planted(
          { "k.*.part.hover": { opacity: 0.2 }, "k.*.part.selected": { opacity: 0.5 } },
          { densities: { compact: { recipes: { "k.*.part.rest": { opacity: 0.5 } } } } },
        ),
        [on("part", ["hover", "selected"], [], "compact"), on("part", ["hover", "selected"])],
      ],
    ];
    for (const [name, setup, cases] of setups)
      expect({ name, found: await differences(setup, theme, cases) }).toEqual({ name, found: [] });
  },
  WAIT,
);

test(
  "sides_that_differ_in_border_style_have_no_value",
  async () => {
    // The one documented difference: `selected` draws its own side solid, and a recipe has one style for all sides.
    const px = (value: number) => ({ value, unit: "px" });
    const states = {
      "k.*.part.hover": { borderStyle: "dashed", borderWidth: px(1) },
      "k.*.part.selected": { borderBottomWidth: px(2) },
    };
    const both = [on("part", ["hover", "selected"])];
    const found = await differences(planted(states), theme, both);
    expect([...new Set(found.map(({ property }) => property.replace(/top|right|left/, "side")))]).toEqual([
      "border-side-style",
    ]);
    const stated = { ...states, "k.*.part.rest": { borderStyle: "solid" } };
    expect(await differences(planted(stated), theme, both)).toEqual([]);
  },
  WAIT,
);

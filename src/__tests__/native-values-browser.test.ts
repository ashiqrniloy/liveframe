// `resolveDesign(…).part` against the real sheets in a real engine (spec §6.4); LIVEFRAME_BROWSER selects which.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { baseCss, designSystemCss, structureCss, surfaceAttributes, themeCss } from "../css/index.ts";
import {
  type Catalog,
  compileValidator,
  type DesignSystem,
  resolveDesign,
  styleProps,
  type Theme,
  type UiNode,
} from "../index.ts";
import { createSurfaceCore, type NodeContext } from "../surface/index.ts";
import { browserName, launchBrowser } from "./fixtures/browser.ts";
import { hostileDesign, random } from "./fixtures/hostile-design.ts";
import { type Case, partCases, partDifferences, type Setup } from "./fixtures/part-values.ts";
import { reached, styleAt } from "./fixtures/plain-style.ts";
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };
import certified from "./fixtures/proof/certified.design-system.json" with { type: "json" };
import certifiedTheme from "./fixtures/proof/certified.theme.json" with { type: "json" };
import rack from "./fixtures/proof/rack.design-system.json" with { type: "json" };
import rackTheme from "./fixtures/proof/rack.theme.json" with { type: "json" };

/** A loaded host can take longer than bun's 5 s default for thousands of parts, and WebKit to tear down after them. */
const WAIT = 120_000;

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await launchBrowser();
  page = await browser.newPage();
}, 30_000);
afterAll(async () => browser?.close(), WAIT);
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

/** A plain container; a child's id is its place under its parent. */
const box = (id: string, style: object, children: UiNode[] = []): UiNode => {
  const under = (node: UiNode): UiNode => ({
    ...node,
    id: `${id}/${node.id}`,
    ...(node.children && { children: node.children.map(under) }),
  });
  return { id, kind: "stack", props: {}, style, children: children.map(under) } as UiNode;
};
const spread = { padding: { base: "space.1", "bp.sm": "space.2", "bp.md": "space.4" } };
const styled = box("root", { padding: "space.4" }, [
  box("a", spread),
  // Two props that set one side, in both orders, plain and responsive.
  box("b", { paddingTop: "space.6", padding: "space.1" }),
  box("c", { padding: "space.1", paddingTop: "space.6" }),
  box("d", { padding: "space.1", paddingTop: { base: "space.6", "bp.sm": "space.7" } }),
  box("e", { paddingTop: { base: "space.6" }, padding: { base: "space.1", "bp.sm": "space.2" } }),
  // Containers in containers; a node's own `container` does not affect the node.
  box("n", { container: "inline", width: "50%", ...spread }, [
    box("in", spread),
    box("deep", { container: "inline", width: "50%" }, [box("er", spread)]),
  ]),
  box("s", { container: { base: "none", "bp.md": "inline" }, width: "50%" }, [box("in", spread)]),
]);

test(
  "responsive_values_match_the_browser",
  async () => {
    const values = (sm: object, md: object) => ({
      ...certified,
      values: {
        ...certified.values,
        "bp.sm": { kind: "breakpoint", value: sm },
        "bp.md": { kind: "breakpoint", value: md },
      },
    });
    const px = (value: number) => ({ value, unit: "px" });
    const rem = (value: number) => ({ value, unit: "rem" });
    // The last one's order in the sheet is not its order by width at this root size.
    const setups = [
      { system: certified, root: 16 },
      { system: values(rem(24), rem(40)), root: 20 },
      { system: values(rem(30), px(400)), root: 10 },
    ] as unknown as { system: DesignSystem; root: number }[];
    const catalog = {
      ...proof,
      definitions: proof.definitions.map((definition) => ({ ...definition, styleProps: [...styleProps] })),
    };
    const empty = { type: "object", properties: {}, required: [], additionalProperties: false };
    const manifest = {
      ...{ format: "liveframe-manifest/1", id: "styled", version: "1.0.0", catalogId: catalog.catalogId },
      ...{ params: empty, state: empty, initialState: {}, context: empty, sources: {}, actions: [] },
    };
    const validator = compileValidator({ catalog, capabilities, manifest });
    const core = createSurfaceCore({ catalog, validator, onIntent: () => {} });
    const tree = {
      format: "liveframe/1",
      catalogId: catalog.catalogId,
      surfaceId: "styled",
      revision: 0,
      root: styled,
    };
    expect(core.accept(tree)).toMatchObject({ ok: true });
    const context = core.snapshot().root as NodeContext;
    const markup = (node: NodeContext): string => {
      const style = Object.entries(node.style ?? {}).map(([name, value]) => [
        name.startsWith("--") ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
        value,
      ]);
      return `<div data-id="${node.id}" class="${node.slot("root")}" style="${style
        .map((each) => each.join(":"))
        .join(";")
        .replaceAll('"', "&quot;")}">${node.items.map(markup).join("")}</div>`;
    };

    for (const { system, root } of setups) {
      const design = resolveDesign(system, { catalog, registry: {} });
      const css = [
        structureCss(catalog),
        baseCss(catalog),
        themeCss(theme, catalog),
        designSystemCss(system, { catalog, registry: {} }),
      ].map((sheet) => (sheet.ok ? sheet.value : ""));
      const attributes = surfaceAttributes({ theme, designSystem: system, tree: core.snapshot().tree as never });
      const wrapper = Object.entries(attributes).map(([name, value]) => `${name}="${value}"`);
      await page.setContent(
        `<style>html{font-size:${root}px}body{margin:0}</style><style>${css.join("\n")}</style><main><section ${wrapper.join(" ")}>${markup(context)}</section></main>`,
      );
      const seenAt = (width: number) =>
        page.evaluate((width) => {
          (document.querySelector("main") as HTMLElement).style.width = `${width}px`;
          return [...document.querySelectorAll<HTMLElement>("[data-id]")].map((element) => {
            const style = getComputedStyle(element);
            const sides = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
            const inner = element.getBoundingClientRect().width - Number.parseFloat(style.paddingLeft) * 2;
            return { id: element.dataset.id as string, inner, padding: sides.join(" ") };
          });
        }, width);
      const length = (name: string) => {
        const { value, unit } = design.values[name] as { value: number; unit: string };
        return `${unit === "rem" ? value * root : value}px`;
      };
      const drawn = new Set<string>();
      for (const width of [280, 390, 401, 479, 481, 640, 799, 801, 1200, 1700]) {
        const seen = new Map((await seenAt(width)).map((each) => [each.id, each]));
        const visit = (node: NodeContext, container: number): void => {
          const props = styleAt(node.node.style ?? {}, reached(catalog, design, container, root));
          const sides: Record<string, string> = {};
          for (const [prop, value] of props) {
            if (prop === "padding")
              for (const side of ["Top", "Right", "Bottom", "Left"]) sides[side] = length(value as string);
            if (prop === "paddingTop") sides.Top = length(value as string);
          }
          const found = seen.get(node.id);
          const wanted = ["Top", "Right", "Bottom", "Left"].map((side) => sides[side] ?? "0px").join(" ");
          expect({ width, id: node.id, padding: found?.padding }).toEqual({ width, id: node.id, padding: wanted });
          drawn.add(`${node.id} ${wanted}`);
          const holds = Object.fromEntries(props).container === "inline";
          for (const item of node.items) visit(item, holds ? (found?.inner as number) : container);
        };
        visit(context, width);
      }
      // Every breakpoint was reached somewhere, inside a nested container too.
      for (const id of ["root/a", "root/n/in"])
        expect([...drawn].filter((each) => each.startsWith(`${id} `)).length).toBeGreaterThan(1);
    }
  },
  WAIT,
);

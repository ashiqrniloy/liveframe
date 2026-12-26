import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Browser, Page } from "playwright";
import { baseCss, designSystemCss, slotClass, styleDeclarations, themeCss } from "../css/index.ts";
import { recipeDeclarations } from "../css/recipe.ts";
import {
  type Catalog,
  type DesignSystem,
  type Recipe,
  type RecipeKey,
  type Result,
  resolveRecipes,
  type Theme,
} from "../index.ts";
import { browserName, launchBrowser } from "./fixtures/browser.ts";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const proofCatalog: Catalog = await read("catalog");
const theme: Theme = await read("certified.theme");
const proofSystem: DesignSystem = await read("certified.design-system");
const proofSystems = [proofSystem, (await read("rack.design-system")) as DesignSystem];
const button = proofCatalog.definitions.find((d) => d.kind === "button");
if (!button) throw new Error("Missing button fixture");
// The table names every kind of the proof, so it goes with them.
const { structure: _structure, ...proofRest } = proofCatalog;
const catalog: Catalog = {
  ...proofRest,
  definitions: [{ ...button, variants: ["default"], slots: ["root", "label"] }],
};
const colours = [
  "surface.base",
  "surface.hover",
  "surface.active",
  "surface.selected",
  "surface.raised",
  "surface.scrim",
  "surface.well",
  "surface.case",
] as const;
const states = ["rest", "hover", "focus", "active", "open", "selected", "invalid", "disabled"] as const;
const recipes = Object.fromEntries(
  states.flatMap((state, index) =>
    ["root", "label"].map((slot) => [
      `button.default.${slot}.${state}`,
      { textColor: colours[index], ...(state === "active" ? { translateY: { value: 3, unit: "px" } } : {}) },
    ]),
  ),
) as DesignSystem["recipes"];
const system: DesignSystem = { ...proofSystem, recipes };
let browser: Browser;
beforeAll(async () => {
  browser = await launchBrowser();
}, 30000);
afterAll(async () => {
  await browser?.close();
});
function css(result: Result<string>): string {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
async function mount(page: Page, overrides: Record<string, Recipe> = {}) {
  const sheets = [
    baseCss(catalog),
    themeCss(theme, catalog),
    designSystemCss({ ...system, recipes: { ...recipes, ...overrides } }, { catalog, registry: {} }),
  ]
    .map(css)
    .join("\n");
  await page.setContent(
    `<style>${sheets}</style><section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}"><button id="root" class="lf_button_default_root" style="transform:translateX(7px)"><span id="label" class="lf_button_default_label">Button</span></button></section>`,
  );
  await page.mouse.move(700, 500);
}
const colour = (page: Page, id = "root") => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).color);
const expectedColour = (page: Page, index: number) =>
  page.locator("section").evaluate((el, role) => {
    el.style.color = `var(--lf-c-${role.replaceAll(".", "_")})`;
    return getComputedStyle(el).color;
  }, colours[index] ?? "surface.base");

test("state_precedence_follows_the_fixed_order", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    const attrs = [
      "data-hovered",
      "data-focus-visible",
      "data-pressed",
      "data-open",
      "data-selected",
      "data-invalid",
      "data-disabled",
    ];
    for (let index = 0; index < attrs.length; index++) {
      await page.locator("#root").evaluate((el, attr) => el.setAttribute(attr, ""), attrs[index] ?? "");
      expect(await colour(page)).toBe(await expectedColour(page, index + 1));
    }
  } finally {
    await page.close();
  }
});

test("native_and_aria_selectors_match_the_state_table", async () => {
  const page = await browser.newPage();
  try {
    for (const [index, attributes] of [
      [4, ["open", "data-open", "data-expanded", "aria-expanded"]],
      [5, ["data-selected", "aria-selected", "aria-checked"]],
      [6, ["data-invalid", "aria-invalid"]],
      [7, ["disabled", "data-disabled", "aria-disabled"]],
    ] as const) {
      for (const attr of attributes) {
        await mount(page);
        await page.locator("#root").evaluate((el, attr) => el.setAttribute(attr, "true"), attr);
        expect(await colour(page)).toBe(await expectedColour(page, index));
        expect(await colour(page, "label")).toBe(await expectedColour(page, index));
      }
    }
    await mount(page);
    await page.keyboard.press("Tab");
    expect(await colour(page)).toBe(await expectedColour(page, 2));
    await page.locator("#root").hover();
    await page.mouse.down();
    expect(await colour(page)).toBe(await expectedColour(page, 3));
    await page.mouse.up();
    await mount(page);
    await page.locator("#root").evaluate((el) => {
      el.setAttribute("popover", "manual");
      (el as HTMLElement).showPopover();
    });
    expect(await colour(page)).toBe(await expectedColour(page, 4));
    await mount(page);
    await page.locator("#root").evaluate((el) => el.append(document.createElement("input")));
    await page.locator("input").focus();
    expect(await colour(page, "label")).toBe(await expectedColour(page, 2));
  } finally {
    await page.close();
  }
});

test("platform_floor_features_compute", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    const supported = await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("@starting-style{.probe{opacity:0}}");
      return {
        startingStyle: [...sheet.cssRules].some((rule) => rule.cssText.startsWith("@starting-style")),
        containerQueries: CSS.supports("container-type", "inline-size"),
        userInvalid: CSS.supports("selector(:user-invalid)"),
        popoverOpen: CSS.supports("selector(:popover-open)"),
        backdropFilter: CSS.supports("backdrop-filter", "blur(1px)"),
        fontSizeAdjust: CSS.supports("font-size-adjust", "0.5"),
        colorMix: CSS.supports("color", "color-mix(in oklab, red 50%, transparent)"),
        textWrap: CSS.supports("text-wrap", "balance"),
      };
    });
    expect(supported).toEqual({
      startingStyle: true,
      containerQueries: true,
      userInvalid: true,
      popoverOpen: true,
      backdropFilter: true,
      fontSizeAdjust: true,
      colorMix: true,
      textWrap: true,
    });
    await page.locator("section").evaluate((el) => el.style.setProperty("font-size-adjust", "ex-height 0.5"));
    expect(await page.locator("section").evaluate((el) => getComputedStyle(el).fontSizeAdjust)).toContain("0.5");
    await page
      .locator("section")
      .evaluate((el) => el.insertAdjacentHTML("beforeend", '<input id="invalid" required value="x">'));
    const field = page.locator("#invalid");
    await field.fill("");
    await field.blur();
    expect(await field.evaluate((el) => el.matches(":user-invalid"))).toBe(true);
  } finally {
    await page.close();
  }
});

test("touch_has_no_sticky_hover", async () => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await mount(page);
    expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(false);
    const rest = await colour(page);
    await page.locator("#root").tap();
    // Remove the keyboard-focus cue independently of the hover state.
    await page.locator("#root").evaluate((el) => (el as HTMLElement).blur());
    expect(await colour(page)).toBe(rest);
    await page.locator("#root").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect(await colour(page)).not.toBe(rest);
  } finally {
    await context.close();
  }
});

test("root_state_reaches_slots_and_disabled_roots_block_hover_and_active", async () => {
  const page = await browser.newPage();
  try {
    await mount(page, { "button.default.label.disabled": { textColor: colours[0] } });
    const rest = await colour(page, "label");
    await page.locator("#root").hover();
    expect(await colour(page, "label")).not.toBe(rest);
    for (const attr of ["disabled", "data-disabled", "aria-disabled"]) {
      await page.locator("#root").evaluate((el, attr) => {
        el.setAttribute(attr, "true");
        el.setAttribute("data-pressed", "");
      }, attr);
      await page.locator("#label").evaluate((el) => {
        el.setAttribute("data-hovered", "");
        el.setAttribute("data-pressed", "");
      });
      expect(await colour(page, "label")).toBe(rest);
      expect(await page.locator("#label").evaluate((el) => getComputedStyle(el).translate)).toBe("none");
      await page.locator("#root").evaluate((el, attr) => el.removeAttribute(attr), attr);
    }
  } finally {
    await page.close();
  }
});

test("pressed_offset_composes_with_transform", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    await page.locator("#root").evaluate((el) => el.setAttribute("data-pressed", ""));
    expect(
      await page.locator("#root").evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.translate, style.transform];
      }),
    ).toEqual(["0px 3px", "matrix(1, 0, 0, 1, 7, 0)"]);
  } finally {
    await page.close();
  }
});

async function mountResponsive(page: Page, systems: DesignSystem[], input: Record<string, unknown>) {
  const { style, classes } = styleDeclarations(input, catalog);
  const sheets = [
    baseCss(catalog),
    themeCss(theme, catalog),
    ...systems.map((system) => designSystemCss(system, { catalog, registry: {} })),
  ]
    .map(css)
    .join("\n");
  await page.setContent(
    `<style>${sheets}</style><section class="lf_surface lf_container" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${systems[0]!.id}@${systems[0]!.version}" style="width:300px"><div id="grid" class="${classes.join(" ")}" style="display:grid"><div>A</div><div>B</div></div></section>`,
  );
  await page.locator("#grid").evaluate((el, declarations) => {
    for (const [name, value] of Object.entries(declarations)) {
      if (name.startsWith("--")) (el as HTMLElement).style.setProperty(name, value);
      else Object.assign((el as HTMLElement).style, { [name]: value });
    }
  }, style);
}
const columnCount = (page: Page) =>
  page.locator("#grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);

test("scroll_max_height_scrolls", async () => {
  const page = await browser.newPage();
  try {
    const { style } = styleDeclarations({ maxHeight: "12ch" }, catalog);
    await page.setContent('<div id="scroll" style="overflow:auto"><div style="height:2000px">Tall</div></div>');
    await page.locator("#scroll").evaluate((el, declarations) => {
      Object.assign((el as HTMLElement).style, declarations);
    }, style);
    const box = await page.locator("#scroll").evaluate((el) => ({
      client: el.clientHeight,
      scroll: el.scrollHeight,
    }));
    expect(box.client).toBeLessThan(box.scroll);
    expect(box.client).toBeGreaterThan(0);
    await page.locator("#scroll").evaluate((el) => {
      el.scrollTop = 40;
    });
    expect(await page.locator("#scroll").evaluate((el) => el.scrollTop)).toBe(40);
  } finally {
    await page.close();
  }
});

test("responsive_value_holds_at_wider_breakpoints", async () => {
  const page = await browser.newPage();
  try {
    const system = {
      ...proofSystem,
      recipes,
      values: {
        ...proofSystem.values,
        "bp.sm": { kind: "breakpoint", value: { value: 400, unit: "px" } },
        "bp.md": { kind: "breakpoint", value: { value: 600, unit: "px" } },
      },
    } as DesignSystem;
    await mountResponsive(page, [system], { columns: { base: ["1fr"], "bp.sm": ["1fr", "1fr"] } });
    expect(await columnCount(page)).toBe(1);
    for (const width of [500, 800]) {
      await page.locator("section").evaluate((el, width) => {
        el.style.width = `${width}px`;
      }, width);
      expect(await columnCount(page)).toBe(2);
    }
  } finally {
    await page.close();
  }
});

test("breakpoints_follow_the_design_system", async () => {
  const page = await browser.newPage();
  try {
    const rack: DesignSystem = await read("rack.design-system");
    // Distinct thresholds prove the rule uses each installed system, with the same markup.
    const systems = [proofSystem, rack].map(
      (system, index) =>
        ({
          ...system,
          recipes,
          values: {
            ...system.values,
            "bp.sm": { kind: "breakpoint", value: { value: index ? 700 : 400, unit: "px" } },
          },
        }) as DesignSystem,
    );
    await mountResponsive(page, systems, { columns: { base: ["1fr"], "bp.sm": ["1fr", "1fr"] } });
    await page.locator("section").evaluate((el) => {
      el.style.width = "500px";
    });
    expect(await columnCount(page)).toBe(2);
    await page.locator("section").evaluate((el, id) => el.setAttribute("data-lf-ds", id), `${rack.id}@${rack.version}`);
    expect(await columnCount(page)).toBe(1);
    await page.locator("section").evaluate((el) => {
      el.style.width = "800px";
    });
    expect(await columnCount(page)).toBe(2);
  } finally {
    await page.close();
  }
});

test("sides_mirror_in_rtl", async () => {
  const page = await browser.newPage();
  try {
    await mount(page, {
      "button.default.root.rest": { borderLeftWidth: { value: 3, unit: "px" }, borderStyle: "solid" },
    });
    const { style } = styleDeclarations({ paddingLeft: "space.2", paddingRight: "space.0" }, catalog);
    await page.locator("#root").evaluate((el, style) => Object.assign((el as HTMLElement).style, style), style);
    const sides = () =>
      page.locator("#root").evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth];
      });
    expect(await sides()).toEqual(["8px", "0px", "3px", "0px"]);
    await page.locator("section").evaluate((el) => el.setAttribute("dir", "rtl"));
    expect(await sides()).toEqual(["0px", "8px", "0px", "3px"]);
  } finally {
    await page.close();
  }
});

test("responsive_values_do_not_inherit_parent_overrides", async () => {
  const page = await browser.newPage();
  try {
    const parent = styleDeclarations({ gap: { base: "space.1", "bp.sm": "space.4" } }, catalog);
    const child = styleDeclarations({ gap: { base: "space.2" } }, catalog);
    await mountResponsive(page, [{ ...system }], { gap: { base: "space.1", "bp.sm": "space.4" } });
    await page.locator("section").evaluate((el) => {
      el.style.width = "900px";
    });
    await page.locator("#grid").evaluate(
      (el, { parent, child }) => {
        for (const [name, value] of Object.entries(parent.style)) (el as HTMLElement).style.setProperty(name, value);
        const inner = document.createElement("div");
        inner.id = "inner";
        inner.className = child.classes.join(" ");
        for (const [name, value] of Object.entries(child.style)) inner.style.setProperty(name, value);
        el.append(inner);
      },
      { parent, child },
    );
    expect(await page.locator("#grid").evaluate((el) => getComputedStyle(el).gap)).toBe("16px");
    expect(await page.locator("#inner").evaluate((el) => getComputedStyle(el).gap)).toBe("8px");
  } finally {
    await page.close();
  }
});

async function mountOverlay(page: Page, reduced = false) {
  const rack: DesignSystem = await read("rack.design-system");
  const rest: Recipe = { opacity: 0, translateY: { value: 4, unit: "px" } };
  const open: Recipe = {
    opacity: 1,
    translateY: { value: 0, unit: "px" },
    transitionDuration: { value: 140, unit: "ms" },
    transitionTiming: "expo-out",
  };
  const frost: Recipe = { ...rack.recipes["dialog.default.backdrop.rest"], backdropSaturate: 1.2 };
  const overlay: DesignSystem = {
    ...rack,
    recipes: {
      ...rack.recipes,
      "dialog.default.backdrop.rest": frost,
      "dialog.default.backdrop.open": frost,
      "popover.default.content.rest": frost,
      "popover.default.content.open": frost,
      "dialog.default.content.rest": rest,
      "dialog.default.content.open": open,
    },
  };
  const sheets = [
    baseCss(proofCatalog),
    themeCss(theme, proofCatalog),
    designSystemCss(overlay, { catalog: proofCatalog, registry: {} }),
  ]
    .map(css)
    .join("\n");
  await page.setContent(`<style>${sheets}
    body{margin:0;background:repeating-linear-gradient(90deg,#f00 0 4px,#00f 4px 8px)}
    #backdrop,#frost{position:absolute;top:20px;left:20px;width:160px;height:100px}
    #frost{left:200px}
    </style><section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${rack.id}@${rack.version}"${reduced ? ' data-lf-transparency="reduced"' : ""}>
    <div class="lf_dialog_default_root" data-open><div id="backdrop" class="lf_dialog_default_backdrop"></div></div>
    <div class="lf_popover_default_root" data-open><div id="frost" class="lf_popover_default_content"></div></div></section>`);
}

const backdropStyle = (page: Page, id = "backdrop") =>
  page.locator(`#${id}`).evaluate((el) => {
    const style = getComputedStyle(el);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Missing canvas context");
    context.fillStyle = style.backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return { filter: style.backdropFilter, alpha: context.getImageData(0, 0, 1, 1).data[3] };
  });

test("backdrop_blurs_the_page_behind_it", async () => {
  const page = await browser.newPage();
  try {
    await mountOverlay(page);
    for (const id of ["backdrop", "frost"]) {
      expect(await backdropStyle(page, id)).toEqual({ filter: "blur(2px) saturate(1.2)", alpha: 189 });
      // Headless WebKit and Firefox accept the property but do not paint it in screenshots.
      if (browserName !== "chromium") continue;
      const element = page.locator(`#${id}`);
      const blurred = await element.screenshot();
      await element.evaluate((el) => (el as HTMLElement).style.setProperty("backdrop-filter", "none"));
      expect((await element.screenshot()).equals(blurred)).toBe(false);
    }
  } finally {
    await page.close();
  }
});

test("opacity_ancestor_breaks_blur_is_documented_contract", async () => {
  const page = await browser.newPage();
  try {
    await mountOverlay(page);
    await page.locator("section").evaluate((el) => {
      el.style.opacity = "0.99";
    });
    const element = page.locator("#backdrop");
    const blocked = await element.screenshot();
    await element.evaluate((el) => (el as HTMLElement).style.setProperty("backdrop-filter", "none"));
    expect((await element.screenshot()).equals(blocked)).toBe(true);
  } finally {
    await page.close();
  }
});

test("overlay_enters_from_rest", async () => {
  const page = await browser.newPage();
  try {
    await mountOverlay(page);
    // Insert already open: the root's state must reach its newly mounted content slot.
    const entry = await page.locator(".lf_dialog_default_root").evaluate((root) => {
      const el = document.createElement("div");
      el.id = "entry";
      el.className = "lf_dialog_default_content";
      root.append(el);
      void el.offsetWidth;
      const style = getComputedStyle(el);
      const initial = {
        opacity: style.opacity,
        translate: style.translate,
        duration: style.transitionDuration,
        timing: style.transitionTimingFunction,
      };
      const animations = el.getAnimations();
      return { initial, count: animations.length };
    });
    expect(entry.initial).toEqual({
      opacity: "0",
      translate: "0px 4px",
      duration: "0.14s",
      timing: "cubic-bezier(0.16, 1, 0.3, 1)",
    });
    expect(entry.count).toBe(2);
    await page.locator("#entry").evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((animation) => animation.finished));
    });
    expect(await page.locator("#entry").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  } finally {
    await page.close();
  }
});

test("reduced_motion_removes_transitions", async () => {
  const page = await browser.newPage();
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mount(page, {
      "button.default.root.active": {
        translateY: { value: 3, unit: "px" },
        transitionDuration: { value: 140, unit: "ms" },
      },
    });
    await page.locator("#root").evaluate((el) => el.setAttribute("data-pressed", ""));
    expect(
      await page.locator("#root").evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.transitionDuration, s.translate, el.getAnimations().length];
      }),
    ).toEqual(["0s", "none", 0]);
    await mountOverlay(page);
    expect(
      await page.locator(".lf_dialog_default_root").evaluate((root) => {
        const el = document.createElement("div");
        el.className = "lf_dialog_default_content";
        root.append(el);
        const s = getComputedStyle(el);
        return [s.opacity, s.transitionDuration, s.translate, el.getAnimations().length];
      }),
    ).toEqual(["1", "0s", "none", 0]);
  } finally {
    await page.close();
  }
});

test("reduced_transparency_makes_backdrops_opaque", async () => {
  const page = await browser.newPage();
  try {
    // The host attribute and the OS media query emit the same forcing rules.
    await mountOverlay(page, true);
    for (const id of ["backdrop", "frost"])
      expect(await backdropStyle(page, id)).toEqual({ filter: "none", alpha: 255 });
  } finally {
    await page.close();
  }
});

test("alpha_reduced_transparency_and_forced_colours", async () => {
  const page = await browser.newPage();
  try {
    const px = { value: 1, unit: "px" } as const;
    await mount(page, {
      "button.default.root.rest": {
        backgroundColor: { role: "surface.base", alpha: 0.5 },
        backgroundOpacity: 0.5,
        textColor: { role: "surface.base", alpha: 0 },
        borderColor: { role: "surface.base", alpha: 1 },
        borderWidth: px,
        shadow: [{ color: { role: "surface.base", alpha: 0.25 }, offsetX: px, offsetY: px, blur: px, spread: px }],
      },
      "button.default.root.hover": { textColor: "surface.hover" },
      "button.default.label.rest": { backgroundColor: "none" },
    });
    await page.locator("section").evaluate((el) => el.style.setProperty("--lf-c-surface_base", "rgb(10 20 30 / 0.8)"));
    const alphas = () =>
      page.locator("#root").evaluate((el) => {
        const s = getComputedStyle(el);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable");
        return [s.backgroundColor, s.color, s.borderTopColor].map((color) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data[3];
        });
      });
    expect(await alphas()).toEqual([51, 0, 204]);
    expect(await page.locator("#root").evaluate((el) => getComputedStyle(el).boxShadow)).toContain("0.2");
    await page.locator("section").evaluate((el) => el.setAttribute("data-lf-transparency", "reduced"));
    expect(await alphas()).toEqual([204, 204, 204]);
    expect(await page.locator("#root").evaluate((el) => getComputedStyle(el).boxShadow)).toContain("0.8");
    expect(await page.locator("#label").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      "rgba(0, 0, 0, 0)",
    );
    await page.locator("#root").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect(await colour(page)).toBe(await expectedColour(page, 1));
    await page.locator("#root").evaluate((el) => el.removeAttribute("data-hovered"));
    await page.emulateMedia({ forcedColors: "active" });
    if (browserName === "webkit") {
      // Playwright WebKit reports the media query but does not apply UA forced colours on Linux.
      expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
      expect(await page.locator("#root").evaluate((el) => getComputedStyle(el).forcedColorAdjust)).toBeUndefined();
    } else {
      expect(
        await page
          .locator("#root")
          .evaluate((el) => [getComputedStyle(el).forcedColorAdjust, getComputedStyle(el).boxShadow]),
      ).toEqual(["auto", "none"]);
      expect((await alphas())[1]).toBe(255);
    }
  } finally {
    await page.close();
  }
});

test("placeholder_and_scrollbar_computed", async () => {
  const page = await browser.newPage();
  try {
    await mount(page, {
      "button.default.root.rest": {
        scrollbarThumbColor: { role: "surface.hover", alpha: 0.5 },
        scrollbarTrackColor: "none",
      },
      "button.default.label.rest": { placeholderColor: { role: "surface.base", alpha: 0.5 } },
      "button.default.label.hover": { placeholderColor: "surface.active" },
    });
    await page
      .locator("section")
      .evaluate((el) =>
        el.insertAdjacentHTML("beforeend", '<input id="field" class="lf_button_default_label" placeholder="hint">'),
      );
    // Resolve the same CSS through a probe, so the expectation follows the browser's own colour serialization.
    const probe = (property: "color" | "scrollbarColor", value: string) =>
      page.locator("section").evaluate(
        (el, [name, text]) => {
          const node = document.createElement("div");
          el.append(node);
          node.style[name as "color"] = text as string;
          const computed = getComputedStyle(node)[name as "color"];
          node.remove();
          return computed;
        },
        [property, value],
      );
    const placeholder = () =>
      page.locator("#field").evaluate((el) => {
        const style = getComputedStyle(el, "::placeholder");
        return { color: style.color, opacity: style.opacity };
      });
    const mixed = (role: string, percent: number) =>
      `color-mix(in oklab, var(--lf-c-${role}) ${percent}%, transparent)`;
    const root = () => page.locator("#root").evaluate((el) => getComputedStyle(el).scrollbarColor);
    const scrollbarSupported = await page.evaluate(() => CSS.supports("scrollbar-color", "auto"));
    const nativeScrollbar = async () => expect(["", "auto"]).toContain(await root());

    if (scrollbarSupported)
      expect(await root()).toBe(await probe("scrollbarColor", `${mixed("surface_hover", 50)} transparent`));
    else await nativeScrollbar();
    expect((await placeholder()).color).toBe(await probe("color", mixed("surface_base", 50)));
    expect((await placeholder()).opacity).toBe("1");

    await page.locator("#field").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect((await placeholder()).color).toBe(await probe("color", "var(--lf-c-surface_active)"));
    await page.locator("#field").evaluate((el) => el.removeAttribute("data-hovered"));

    // Forced colours leave the scrollbar to the OS and give the placeholder a system colour.
    await page.emulateMedia({ forcedColors: "active" });
    if (browserName === "webkit") {
      expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
    } else {
      if (scrollbarSupported) expect(await root()).toBe("auto");
      else await nativeScrollbar();
      expect(await probe("color", "GrayText")).toBe((await placeholder()).color);
      expect((await placeholder()).opacity).toBe("1");
    }

    // Reduced transparency restores the unmodified roles, even from alpha 0.
    await page.emulateMedia({ forcedColors: "none" });
    await page.locator("section").evaluate((el) => el.setAttribute("data-lf-transparency", "reduced"));
    if (scrollbarSupported)
      expect(await root()).toBe(await probe("scrollbarColor", "var(--lf-c-surface_hover) transparent"));
    else await nativeScrollbar();
    expect((await placeholder()).color).toBe(await probe("color", "var(--lf-c-surface_base)"));
  } finally {
    await page.close();
  }
});

test("switching_suppresses_transitions", async () => {
  const page = await browser.newPage();
  try {
    await mount(page, {
      "button.default.root.rest": { textColor: "text.primary", transitionDuration: { value: 1000, unit: "ms" } },
    });
    const alternateColour = theme.colours["accent.primary"];
    if (!alternateColour) throw new Error("Missing accent colour fixture");
    const alternate: Theme = {
      ...theme,
      id: "alternate",
      colours: { ...theme.colours, "text.primary": alternateColour },
    };
    await page.addStyleTag({ content: css(themeCss(alternate, catalog)) });
    await page.locator("section").evaluate((el) => {
      el.style.transition = "color 1s";
      const other = el.cloneNode(true) as HTMLElement;
      for (const child of other.querySelectorAll("[id]")) child.removeAttribute("id");
      other.id = "unchanged";
      el.after(other);
    });
    const before = await colour(page);
    const result = await page
      .locator("section")
      .first()
      .evaluate(async (el, themeId) => {
        el.setAttribute("data-lf-switching", "");
        el.setAttribute("data-lf-theme", themeId);
        const button = el.querySelector("button");
        if (!button) throw new Error("Missing button fixture");
        const result = {
          colour: getComputedStyle(button).color,
          transitions: [getComputedStyle(el).transitionDuration, getComputedStyle(button).transitionDuration],
          animations: el.getAnimations({ subtree: true }).length,
        };
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => {
            el.removeAttribute("data-lf-switching");
            resolve();
          }),
        );
        return result;
      }, `${alternate.id}@${alternate.version}`);
    expect(result.colour).not.toBe(before);
    expect(result.transitions).toEqual(["0s", "0s"]);
    expect(result.animations).toBe(0);
    expect(await page.locator("#unchanged button").evaluate((el) => getComputedStyle(el).color)).toBe(before);
    expect(
      await page
        .locator("section")
        .first()
        .evaluate((el) => el.getAnimations({ subtree: true }).length),
    ).toBe(0);
  } finally {
    await page.close();
  }
});

async function mountForcedColours(page: Page, system: DesignSystem) {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  const sheets = [
    baseCss(proofCatalog),
    themeCss(theme, proofCatalog),
    designSystemCss(system, { catalog: proofCatalog, registry: {} }),
  ]
    .map(css)
    .join("\n");
  await page.setContent(
    `<style>${sheets}</style><section class="lf_surface" data-lf-switching data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}"></section>`,
  );
  await page.mouse.move(1200, 700);
}

test.skipIf(browserName === "webkit")("every_state_differs_from_rest_in_forced_colours", async () => {
  const page = await browser.newPage();
  try {
    for (const system of proofSystems) {
      await mountForcedColours(page, system);
      const resolved = resolveRecipes(system, { catalog: proofCatalog, registry: {} });
      const cases = Object.entries(resolved).flatMap(([key, recipe]) => {
        const [kind, variant, slot, state] = key.split(".") as [string, string, string, string];
        const rest = resolved[`${kind}.${variant}.${slot}.rest` as RecipeKey];
        if (state === "rest" || recipeDeclarations(recipe ?? {}) === recipeDeclarations(rest ?? {})) return [];
        return [{ key, state, cls: slotClass(kind, variant, slot), root: slotClass(kind, variant, "root") }];
      });
      expect(cases.length).toBeGreaterThan(0);
      const collapsed = await page.locator("section").evaluate((surface, cases) => {
        const attrs: Record<string, string> = {
          hover: "data-hovered",
          focus: "data-focus-visible",
          active: "data-pressed",
          open: "data-open",
          selected: "data-selected",
          current: "data-current",
          mixed: "data-mixed",
          pending: "data-pending",
          readonly: "data-readonly",
          invalid: "data-invalid",
          disabled: "data-disabled",
        };
        const properties = [
          "background-color",
          "color",
          "outline-color",
          "outline-style",
          "outline-width",
          "outline-offset",
          "border-top-color",
          "border-top-style",
          "border-top-width",
          "border-right-color",
          "border-right-style",
          "border-right-width",
          "border-bottom-color",
          "border-bottom-style",
          "border-bottom-width",
          "border-left-color",
          "border-left-style",
          "border-left-width",
        ];
        const collapsed: string[] = [];
        for (const item of cases) {
          const root = document.createElement("div");
          root.className = item.root;
          const slot = item.cls === item.root ? root : root.appendChild(document.createElement("div"));
          slot.className = item.cls;
          slot.textContent = "State";
          surface.replaceChildren(root);
          const snapshot = () => properties.map((property) => getComputedStyle(slot).getPropertyValue(property));
          const rest = snapshot();
          // Test both a slot's own state and state propagated from its root.
          for (const target of new Set([root, slot])) {
            target.setAttribute(attrs[item.state]!, "");
            if (JSON.stringify(snapshot()) === JSON.stringify(rest))
              collapsed.push(`${item.key}:${target === root ? "root" : "slot"}`);
            target.removeAttribute(attrs[item.state]!);
          }
        }
        return collapsed;
      }, cases);
      expect({ system: system.id, collapsed }).toEqual({ system: system.id, collapsed: [] });
    }
  } finally {
    await page.close();
  }
});

test.skipIf(browserName === "webkit")("background_edges_survive_forced_colours", async () => {
  const page = await browser.newPage();
  try {
    for (const system of proofSystems) {
      await mountForcedColours(page, system);
      expect(
        await page.locator("section").evaluate((surface) => {
          return ["lf_box_plate_root", "lf_popover_default_content"].map((cls) => {
            const el = document.createElement("div");
            el.className = cls;
            el.textContent = "Edge";
            surface.append(el);
            const style = getComputedStyle(el);
            const outlined =
              style.outlineStyle === "solid" && style.outlineWidth === "1px" && style.outlineOffset === "-1px";
            const bordered = style.borderTopStyle === "solid" && parseFloat(style.borderTopWidth) > 0;
            return [outlined || bordered, style.forcedColorAdjust];
          });
        }),
      ).toEqual([
        [true, "auto"],
        [true, "auto"],
      ]);
    }
  } finally {
    await page.close();
  }
});

test.skipIf(browserName === "webkit")("forced_colours_rows_for_new_states", async () => {
  const page = await browser.newPage();
  try {
    await page.emulateMedia({ forcedColors: "active" });
    await mount(page, {
      "button.default.root.current": { borderColor: colours[3] },
      "button.default.root.mixed": { textColor: colours[3] },
      "button.default.root.pending": { borderColor: colours[3] },
      "button.default.root.readonly": { borderColor: colours[3] },
    });
    const set = (attr: string | undefined) =>
      page.locator("#root").evaluate((el, attr) => {
        for (const name of ["data-current", "data-mixed", "data-pending", "data-readonly"]) el.removeAttribute(name);
        if (attr) el.setAttribute(attr, "");
      }, attr);
    const cue = (properties: readonly string[]) =>
      page.locator("#root").evaluate((el, properties) => {
        const style = getComputedStyle(el);
        return properties.map((property) => style.getPropertyValue(property));
      }, properties);
    // System colours are compared against a reference declaration, as the other forced-colour tests do.
    const reference = (declarations: string, properties: readonly string[]) =>
      page.locator("section").evaluate(
        (surface, { declarations, properties }) => {
          const el = document.createElement("div");
          el.style.cssText = declarations;
          surface.append(el);
          const style = getComputedStyle(el);
          return properties.map((property) => style.getPropertyValue(property));
        },
        { declarations, properties },
      );
    await set("data-current");
    expect(await cue(["outline-width", "outline-style"])).toEqual(["2px", "solid"]);
    expect(await cue(["outline-color"])).toEqual(await reference("outline-color:Highlight", ["outline-color"]));
    await set("data-mixed");
    expect(await cue(["background-color", "color"])).toEqual(
      await reference("background-color:Highlight;color:HighlightText", ["background-color", "color"]),
    );
    await set("data-pending");
    expect(await cue(["outline-width", "outline-style"])).toEqual(["1px", "dashed"]);
    expect(await cue(["outline-color"])).toEqual(await reference("outline-color:CanvasText", ["outline-color"]));
    await set("data-readonly");
    expect(await cue(["border-top-color"])).toEqual(await reference("border-color:GrayText", ["border-top-color"]));
    // A state the system does not style gets no forced cue.
    await set(undefined);
    expect(await cue(["outline-style"])).toEqual(["none"]);
  } finally {
    await page.close();
  }
});

test.skipIf(browserName === "webkit")("fill_indicators_keep_their_shape", async () => {
  const page = await browser.newPage();
  try {
    await mountForcedColours(page, proofSystem);
    const { style, classes } = styleDeclarations(
      { fill: proofCatalog.vocabulary.fillableRoles[0], radius: "full", width: "space.2", height: "space.2" },
      proofCatalog,
    );
    expect(
      await page.locator("section").evaluate(
        (surface, { style, classes }) => {
          const el = document.createElement("div");
          el.className = classes.join(" ");
          Object.assign(el.style, style);
          surface.append(el);
          const s = getComputedStyle(el);
          const reference = document.createElement("div");
          reference.style.color = "CanvasText";
          surface.append(reference);
          return [
            s.width,
            s.height,
            s.borderRadius,
            s.outlineWidth,
            s.outlineStyle,
            s.outlineOffset,
            s.outlineColor === getComputedStyle(reference).color,
            s.forcedColorAdjust,
          ];
        },
        { style, classes },
      ),
    ).toEqual(["8px", "8px", "9999px", "1px", "solid", "-1px", true, "auto"]);
  } finally {
    await page.close();
  }
});

test.skipIf(browserName === "webkit")("forced_colour_states_keep_precedence_and_disabled_guards", async () => {
  const page = await browser.newPage();
  try {
    await page.emulateMedia({ forcedColors: "active" });
    await mount(page, { "button.default.label.disabled": { textColor: colours[0] } });
    const outline = () =>
      page.locator("#label").evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.outlineWidth, s.outlineStyle];
      });
    await page.locator("#root").hover();
    expect(await outline()).toEqual(["1px", "solid"]);
    await page.locator("#root").evaluate((el) => el.setAttribute("data-focus-visible", ""));
    expect(await outline()).toEqual(["2px", "solid"]);
    await page.locator("#root").evaluate((el) => el.setAttribute("data-pressed", ""));
    expect(await outline()).toEqual(["1px", "solid"]);
    await page.locator("#root").evaluate((el) => el.setAttribute("data-invalid", ""));
    expect(await outline()).toEqual(["2px", "dashed"]);
    await mount(page, { "button.default.label.disabled": { textColor: colours[0] } });
    await page.locator("#root").hover();
    await page.locator("#root").evaluate((el) => el.setAttribute("aria-disabled", "true"));
    await page.locator("#label").evaluate((el) => {
      el.setAttribute("data-hovered", "");
      el.setAttribute("data-pressed", "");
    });
    expect((await outline())[1]).toBe("none");
  } finally {
    await page.close();
  }
});

test.skipIf(browserName === "webkit")("forced_colours_none_background", async () => {
  const page = await browser.newPage();
  try {
    const overrides = {
      "button.default.root.rest": {
        backgroundColor: "none",
        borderColor: "none",
        outlineColor: "none",
        borderWidth: { value: 0, unit: "px" },
        backgroundOpacity: 0.5,
      },
    } as const;
    await mount(page, overrides);
    expect(await page.locator("#root").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.locator("#root").evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.outlineWidth, s.outlineStyle, s.outlineOffset, s.forcedColorAdjust];
      }),
    ).toEqual(["1px", "solid", "-1px", "auto"]);
    await mount(page);
    expect(await page.locator("#root").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  } finally {
    await page.close();
  }
});

test("extension_variables_compute_inherit_and_follow_states", async () => {
  const page = await browser.newPage();
  try {
    const extended: Catalog = {
      ...catalog,
      vocabulary: {
        ...catalog.vocabulary,
        extensions: { sheen: { type: "colour" }, glow: { type: "value", kind: "opacity" } },
      },
    };
    const extensions = { sheen: "surface.hover", glow: 0.25 };
    const sheets = [
      baseCss(extended),
      themeCss(theme, extended),
      designSystemCss(
        {
          ...system,
          recipes: {
            ...recipes,
            "button.default.root.rest": { ...recipes["button.default.root.rest"], extensions },
            "button.default.root.hover": {
              ...recipes["button.default.root.hover"],
              extensions: { sheen: "surface.active" },
            },
          },
        },
        { catalog: extended, registry: {} },
      ),
    ]
      .map(css)
      .join("\n");
    await page.setContent(
      `<style>${sheets}</style><section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}"><button id="root" class="lf_button_default_root"><span id="label" class="lf_button_default_label">Button</span></button></section>`,
    );
    const read = (id: string, name: string) =>
      page.locator(`#${id}`).evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
    // The colour is the theme's role, the value is the literal, and descendants inherit both.
    const hover = await read("root", "--lf-c-surface_hover");
    const active = await read("root", "--lf-c-surface_active");
    expect(hover).not.toBe(active);
    expect(await read("root", "--lf-p-sheen")).toBe(hover);
    expect(await read("root", "--lf-p-glow")).toBe("0.25");
    expect(await read("label", "--lf-p-sheen")).toBe(hover);
    // A state overrides one name and keeps the others.
    await page.locator("#root").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect(await read("root", "--lf-p-sheen")).toBe(active);
    expect(await read("root", "--lf-p-glow")).toBe("0.25");
    // Reduced transparency has nothing to recover: the variables are unchanged.
    await page.locator("section").evaluate((el) => el.setAttribute("data-lf-transparency", "reduced"));
    expect(await read("root", "--lf-p-sheen")).toBe(active);
    expect(await read("root", "--lf-p-glow")).toBe("0.25");
  } finally {
    await page.close();
  }
});

test("app_state_matches_its_data_attribute_and_disabled_still_wins", async () => {
  const page = await browser.newPage();
  try {
    const declared: Catalog = {
      ...catalog,
      vocabulary: {
        ...catalog.vocabulary,
        states: { dragging: { attribute: "data-dragging", description: "Being dragged." } },
      },
    };
    const sheets = [
      baseCss(declared),
      themeCss(theme, declared),
      designSystemCss(
        {
          ...system,
          recipes: {
            ...recipes,
            "button.default.root.dragging": { backgroundColor: "surface.hover" },
            "button.default.root.disabled": { backgroundColor: "surface.active" },
          },
        },
        { catalog: declared, registry: {} },
      ),
    ]
      .map(css)
      .join("\n");
    await page.setContent(
      `<style>${sheets}</style><section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}"><button id="root" class="lf_button_default_root"><span class="lf_button_default_label">Button</span></button></section>`,
    );
    const background = () => page.locator("#root").evaluate((el) => getComputedStyle(el).backgroundColor);
    const rest = await background();
    await page.locator("#root").evaluate((el) => el.setAttribute("data-dragging", ""));
    const dragging = await background();
    expect(dragging).not.toBe(rest);
    // An element is not dragging because it carries another state's attribute, and the app state needs its own.
    await page.locator("#root").evaluate((el) => el.removeAttribute("data-dragging"));
    await page.locator("#root").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect(await background()).not.toBe(dragging);
    await page.locator("#root").evaluate((el) => el.removeAttribute("data-hovered"));
    // `disabled` follows every app state in source order, so it wins when both apply.
    await page.locator("#root").evaluate((el) => {
      el.setAttribute("data-dragging", "");
      el.setAttribute("data-disabled", "");
    });
    const both = await background();
    expect(both).not.toBe(dragging);
    expect(both).not.toBe(rest);
  } finally {
    await page.close();
  }
});

test("tone_by_emphasis_four_pairs", async () => {
  const page = await browser.newPage();
  try {
    // Two aliases pick the tone's colours for both emphasis variants; no product variants, no compound rule.
    const families = ["hue", "tone.neutral", "tone.critical"];
    const roles = families.flatMap((family) => [`${family}.fill`, `${family}.on-fill`, `${family}.text`]);
    const source = [
      "surface.base",
      "surface.raised",
      "surface.case",
      "surface.well",
      "surface.hover",
      "surface.active",
    ];
    const toned: Catalog = {
      ...catalog,
      vocabulary: { ...catalog.vocabulary, colourRoles: [...catalog.vocabulary.colourRoles, ...roles] },
      definitions: [
        {
          ...button,
          variants: ["primary", "ghost"],
          defaultVariant: "primary",
          slots: ["root"],
          props: {
            ...button.props,
            properties: {
              ...button.props.properties,
              tone: { type: "string", maxLength: 12, enum: ["neutral", "critical"] },
            },
          },
          axes: { tone: { default: "neutral" } },
        },
      ],
    };
    const palette = {
      ...theme,
      colours: {
        ...theme.colours,
        ...Object.fromEntries(roles.map((role, index) => [role, theme.colours[source[index % source.length] ?? ""]])),
        // Distinct fills and text so that a wrong alias cannot pass by coincidence.
        "tone.neutral.fill": theme.colours["surface.base"],
        "tone.critical.fill": theme.colours["surface.active"],
        "tone.neutral.on-fill": theme.colours["surface.case"],
        "tone.critical.on-fill": theme.colours["surface.hover"],
        "tone.neutral.text": theme.colours["surface.well"],
        "tone.critical.text": theme.colours["surface.raised"],
      },
    } as Theme;
    const toneSystem: DesignSystem = {
      ...proofSystem,
      recipes: {
        "button.*.root.rest": {},
        "button.*.root.focus": { outlineColor: "surface.base" },
        "button.primary.root.rest": { backgroundColor: "hue.fill", textColor: "hue.on-fill" },
        "button.ghost.root.rest": { backgroundColor: "none", textColor: "hue.text" },
        "button.tone:neutral.root.rest": { roles: { hue: "tone.neutral" } },
        "button.tone:critical.root.rest": { roles: { hue: "tone.critical" } },
      } as DesignSystem["recipes"],
    };
    const sheets = [
      baseCss(toned),
      themeCss(palette, toned),
      designSystemCss(toneSystem, { catalog: toned, registry: {} }),
    ]
      .map(css)
      .join("\n");
    const cells = ["primary", "ghost"].flatMap((variant) =>
      ["neutral", "critical"].map((tone) => ({
        id: `${variant}-${tone}`,
        cls: slotClass("button", variant, "root", [tone]),
      })),
    );
    await page.setContent(
      `<style>${sheets}</style><section class="lf_surface" data-lf-theme="${palette.id}@${palette.version}" data-lf-ds="${toneSystem.id}@${toneSystem.version}">${cells
        .map((cell) => `<button id="${cell.id}" class="${cell.cls}">x</button>`)
        .join("")}</section>`,
    );
    const painted = (id: string) =>
      page.locator(`#${id}`).evaluate((el) => {
        const style = getComputedStyle(el);
        return { background: style.backgroundColor, color: style.color };
      });
    const expected = (role: string) =>
      page.locator("section").evaluate((el, name) => {
        const probe = document.createElement("i");
        probe.style.color = `var(--lf-c-${name.replaceAll(".", "_")})`;
        el.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      }, role);
    const results = new Map<string, { background: string; color: string }>();
    for (const cell of cells) results.set(cell.id, await painted(cell.id));
    const fill = (tone: string) => expected(`tone.${tone}.fill`);
    expect(results.get("primary-neutral")).toEqual({
      background: await fill("neutral"),
      color: await expected("tone.neutral.on-fill"),
    });
    expect(results.get("primary-critical")).toEqual({
      background: await fill("critical"),
      color: await expected("tone.critical.on-fill"),
    });
    // A ghost button has no fill; its text takes the tone's text colour.
    expect(results.get("ghost-neutral")?.background).toBe("rgba(0, 0, 0, 0)");
    expect(results.get("ghost-neutral")?.color).toBe(await expected("tone.neutral.text"));
    expect(results.get("ghost-critical")?.background).toBe("rgba(0, 0, 0, 0)");
    expect(results.get("ghost-critical")?.color).toBe(await expected("tone.critical.text"));
    // The four pairs are four different colour pairs.
    expect(new Set([...results.values()].map((pair) => `${pair.background}|${pair.color}`)).size).toBe(4);
  } finally {
    await page.close();
  }
});

const layered: Catalog = { ...catalog, vocabulary: { ...catalog.vocabulary, layers: ["layer.base", "layer.pinned"] } };
async function mountLayered(page: Page, body: string) {
  const sheets = [
    baseCss(layered),
    themeCss(theme, layered),
    designSystemCss(system, { catalog: layered, registry: {} }),
  ]
    .map(css)
    .join("\n");
  await page.setContent(
    `<style>${sheets}</style><section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}">${body}</section>`,
  );
}
const inline = (input: Record<string, unknown>) =>
  Object.entries(styleDeclarations(input, layered).style)
    .map(([property, value]) => `${property.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}:${value}`)
    .join(";");

test("sticky_inline_inset_holds_under_rtl", async () => {
  const page = await browser.newPage();
  try {
    const pinned = inline({ position: "sticky", insetLeft: "space.0", layer: "layer.pinned" });
    await mountLayered(
      page,
      `<div id="scroller" style="overflow:auto;width:200px"><div style="display:flex;width:800px"><div id="pin" style="${pinned};flex:none;width:50px;height:20px"></div><div style="flex:none;width:750px;height:20px"></div></div></div>`,
    );
    const edges = () =>
      page.evaluate(() => {
        const box = (id: string) => document.getElementById(id)?.getBoundingClientRect() ?? new DOMRect();
        const [scroller, pin] = [box("scroller"), box("pin")];
        return { left: pin.left - scroller.left, right: scroller.right - pin.right };
      });
    await page.locator("#scroller").evaluate((el) => el.scrollTo({ left: 300 }));
    expect((await edges()).left).toBe(0);
    await page.locator("section").evaluate((el) => el.setAttribute("dir", "rtl"));
    await page.locator("#scroller").evaluate((el) => el.scrollTo({ left: -300 }));
    const rtl = await edges();
    expect(rtl.right).toBe(0);
    expect(
      await page.locator("#pin").evaluate((el) => [getComputedStyle(el).right, getComputedStyle(el).left]),
    ).toEqual(["0px", "auto"]);
  } finally {
    await page.close();
  }
});

test("layer_orders_two_positioned_siblings", async () => {
  const page = await browser.newPage();
  try {
    const box = (layer: string) =>
      `${inline({ position: "relative", layer })};display:block;width:100px;height:100px;margin-top:-50px`;
    await mountLayered(
      page,
      `<div id="high" style="${box("layer.pinned")}"></div><div id="low" style="${box("layer.base")}"></div>`,
    );
    const top = () => page.evaluate(() => document.elementFromPoint(50, 25)?.id);
    // `low` follows `high` in the DOM, so only the ladder puts `high` on top.
    expect(await top()).toBe("high");
    expect(await page.locator("section").evaluate((el) => getComputedStyle(el).isolation)).toBe("isolate");
  } finally {
    await page.close();
  }
});

test("grid_child_spans_two_tracks", async () => {
  const page = await browser.newPage();
  try {
    const grid = `${inline({ columns: ["1fr", "1fr", "1fr"] })};display:grid;width:300px`;
    const spanTwo = `${inline({ columnSpan: 2 })};height:20px`;
    const spanOne = "height:20px";
    const namedGrid = `${inline({ columns: ["1fr", "1fr"], area: ["head head", "nav main"] })};display:grid;width:200px`;
    const placed = `${inline({ placeArea: "head" })};height:20px`;
    const flexRow = "display:flex;width:400px";
    const basisChild = `${inline({ basis: "size.rail", grow: 0, shrink: 0 })};height:20px`;
    await mountLayered(
      page,
      `<div style='${grid}'><div id="two" style='${spanTwo}'></div><div id="one" style='${spanOne}'></div></div>` +
        `<div style='${namedGrid}'><div id="head" style='${placed}'></div></div>` +
        `<div style='${flexRow}'><div id="rail" style='${basisChild}'></div></div>`,
    );
    const widths = await page.evaluate(() => ({
      two: document.getElementById("two")?.getBoundingClientRect().width ?? 0,
      one: document.getElementById("one")?.getBoundingClientRect().width ?? 0,
      head: document.getElementById("head")?.getBoundingClientRect().width ?? 0,
      rail: document.getElementById("rail")?.getBoundingClientRect().width ?? 0,
    }));
    expect(widths.one).toBe(100);
    expect(widths.two).toBe(200);
    expect(widths.head).toBe(200);
    expect(widths.rail).toBeGreaterThan(0);
  } finally {
    await page.close();
  }
});

test("responsive_value_follows_the_nearest_container", async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  try {
    const system = {
      ...proofSystem,
      recipes,
      values: {
        ...proofSystem.values,
        "bp.sm": { kind: "breakpoint", value: { value: 400, unit: "px" } },
        "bp.md": { kind: "breakpoint", value: { value: 600, unit: "px" } },
      },
    } as DesignSystem;
    const sheets = [baseCss(catalog), themeCss(theme, catalog), designSystemCss(system, { catalog, registry: {} })]
      .map(css)
      .join("\n");
    const gridDecl = styleDeclarations({ columns: { base: ["1fr"], "bp.sm": ["1fr", "1fr"] } }, catalog);
    const inlineContainer = styleDeclarations({ container: "inline" }, catalog);
    const noneContainer = styleDeclarations({ container: "none" }, catalog);
    await page.setContent(
      `<style>${sheets}</style>` +
        `<section class="lf_surface lf_container" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${system.id}@${system.version}" style="width:1200px">` +
        `<div id="wide" class="${gridDecl.classes.join(" ")}" style="display:grid"><div>A</div><div>B</div></div>` +
        `<div id="column" class="${inlineContainer.classes.join(" ")}" style="width:300px">` +
        `<div id="nested" class="${gridDecl.classes.join(" ")}" style="display:grid"><div>A</div><div>B</div></div>` +
        `</div>` +
        `<div id="plain" class="${noneContainer.classes.join(" ")}" style="width:300px">` +
        `<div id="uncontained" class="${gridDecl.classes.join(" ")}" style="display:grid"><div>A</div><div>B</div></div>` +
        `</div>` +
        `</section>`,
    );
    await page.evaluate(
      ({ gridStyle, inlineStyle, noneStyle }) => {
        const apply = (id: string, declarations: Record<string, string>) => {
          const el = document.getElementById(id) as HTMLElement;
          for (const [name, value] of Object.entries(declarations)) {
            if (name.startsWith("--")) el.style.setProperty(name, value);
            else Object.assign(el.style, { [name]: value });
          }
        };
        apply("wide", gridStyle);
        apply("nested", gridStyle);
        apply("uncontained", gridStyle);
        apply("column", inlineStyle);
        apply("plain", noneStyle);
      },
      { gridStyle: gridDecl.style, inlineStyle: inlineContainer.style, noneStyle: noneContainer.style },
    );
    const cols = (id: string) =>
      page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    // The 1,200 px surface gives 2 columns; the 300 px `container: "inline"` child gives 1 column to its descendant.
    expect(await cols("wide")).toBe(2);
    expect(await cols("nested")).toBe(1);
    // `container: "none"` does not intercept the surface query.
    expect(await cols("uncontained")).toBe(2);
    // Widening the nested container past `bp.sm` (400 px) flips its descendant to 2 columns.
    await page.locator("#column").evaluate((el) => {
      el.style.width = "500px";
    });
    expect(await cols("nested")).toBe(2);
  } finally {
    await page.close();
  }
});

test("density_recipe_overlay_survives_a_state_rule", async () => {
  const page = await browser.newPage();
  try {
    const denseCatalog: Catalog = {
      ...catalog,
      vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact", "dense"] },
    };
    const denseSystem: DesignSystem = {
      ...proofSystem,
      recipes: {
        ...recipes,
        "button.default.root.rest": {
          ...recipes["button.default.root.rest"],
          paddingY: { value: 12, unit: "px" },
          backgroundColor: colours[0]!,
        },
        "button.default.root.hover": {
          backgroundColor: colours[1]!,
        },
      },
      densities: {
        compact: {
          values: { "space.2": { kind: "spacing", value: { value: 2, unit: "px" } } },
          recipes: { "button.default.root.rest": { paddingY: { value: 4, unit: "px" } } },
        },
      },
    };
    const sheets = [
      baseCss(denseCatalog),
      themeCss(theme, denseCatalog),
      designSystemCss(denseSystem, { catalog: denseCatalog, registry: {} }),
    ]
      .map(css)
      .join("\n");
    const cls = slotClass("button", "default", "root");
    await page.setContent(
      `<style>${sheets}</style>` +
        `<section id="surface" class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${denseSystem.id}@${denseSystem.version}">` +
        `<button id="btn" type="button" class="${cls}">Action</button>` +
        `</section>`,
    );
    const read = () =>
      page.evaluate(() => {
        const surface = document.getElementById("surface")!;
        const btn = document.getElementById("btn")!;
        const style = getComputedStyle(btn);
        return {
          space2: getComputedStyle(surface).getPropertyValue("--lf-v-space_2").trim(),
          paddingTop: style.paddingTop,
          bg: style.backgroundColor,
        };
      });
    const restDefault = await read();
    expect(restDefault.paddingTop).toBe("12px");
    expect(restDefault.space2).toBe("8px");
    await page.locator("#surface").evaluate((el) => el.setAttribute("data-lf-density", "compact"));
    const restCompact = await read();
    expect(restCompact.paddingTop).toBe("4px");
    expect(restCompact.space2).toBe("2px");
    // Hovering via pointer (`:hover`) and via `[data-hovered]` must keep compact's 4px padding while drawing hover bg.
    await page.locator("#btn").hover();
    const pointerHoverCompact = await read();
    expect(pointerHoverCompact.paddingTop).toBe("4px");
    expect(pointerHoverCompact.bg).not.toBe(restCompact.bg);
    await page.mouse.move(0, 0);
    await page.locator("#btn").evaluate((el) => el.setAttribute("data-hovered", ""));
    const attrHoverCompact = await read();
    expect(attrHoverCompact.paddingTop).toBe("4px");
    expect(attrHoverCompact.bg).toBe(pointerHoverCompact.bg);
    // Uncovered density falls back to the default.
    await page.locator("#btn").evaluate((el) => el.removeAttribute("data-hovered"));
    await page.locator("#surface").evaluate((el) => el.setAttribute("data-lf-density", "dense"));
    const uncovered = await read();
    expect(uncovered.paddingTop).toBe("12px");
    expect(uncovered.space2).toBe("8px");
  } finally {
    await page.close();
  }
});

test("gradient_follows_a_theme_switch", async () => {
  const page = await browser.newPage();
  try {
    const themeA: Theme = {
      ...theme,
      id: "grad-a",
      colours: {
        ...theme.colours,
        [colours[1]!]: { colorSpace: "srgb", components: [1, 0, 0] },
        [colours[2]!]: { colorSpace: "srgb", components: [0, 0, 1] },
      },
    };
    const themeB: Theme = {
      ...theme,
      id: "grad-b",
      colours: {
        ...theme.colours,
        [colours[1]!]: { colorSpace: "srgb", components: [0, 0.5, 0] },
        [colours[2]!]: { colorSpace: "srgb", components: [1, 1, 0] },
      },
    };
    const gradSystem: DesignSystem = {
      ...proofSystem,
      recipes: {
        ...recipes,
        "button.default.root.rest": {
          ...recipes["button.default.root.rest"],
          backgroundColor: colours[1]!,
          backgroundGradient: {
            type: "linear",
            angle: 90,
            stops: [
              { color: colours[1]!, at: 0 },
              { color: { role: colours[2]!, alpha: 0.5 }, at: 100 },
            ],
          },
        },
      },
    };
    const sheets = [
      baseCss(catalog),
      themeCss(themeA, catalog),
      themeCss(themeB, catalog),
      designSystemCss(gradSystem, { catalog, registry: {} }),
    ]
      .map(css)
      .join("\n");
    const cls = slotClass("button", "default", "root");
    await page.setContent(
      `<style>${sheets}</style>` +
        `<section id="surface" class="lf_surface" data-lf-theme="${themeA.id}@${themeA.version}" data-lf-ds="${gradSystem.id}@${gradSystem.version}">` +
        `<div id="card" class="${cls}" style="width:120px;height:40px">Card</div>` +
        `</section>`,
    );
    const read = () =>
      page.locator("#card").evaluate((el) => {
        const s = getComputedStyle(el);
        return { image: s.backgroundImage, bg: s.backgroundColor };
      });
    const before = await read();
    expect(before.image).toContain("linear-gradient(");
    await page
      .locator("#surface")
      .evaluate((el, next) => el.setAttribute("data-lf-theme", next), `${themeB.id}@${themeB.version}`);
    const after = await read();
    expect(after.image).toContain("linear-gradient(");
    expect(after.image).not.toBe(before.image);
    expect(after.bg).not.toBe(before.bg);
    // Forced colours drops `background-image` to `none` while leaving `background-color` intact.
    await page.emulateMedia({ forcedColors: "active" });
    const forced = await read();
    expect(forced.image).toBe("none");
  } finally {
    await page.close();
  }
});

test("alternate_recipe_styles_even_children_and_yields_to_hover", async () => {
  const page = await browser.newPage();
  try {
    const zebraSystem: DesignSystem = {
      ...proofSystem,
      recipes: {
        ...recipes,
        "button.default.root.rest": {
          ...recipes["button.default.root.rest"],
          backgroundColor: colours[0]!,
        },
        "button.default.root.alternate": {
          backgroundColor: colours[1]!,
        },
        "button.default.root.hover": {
          backgroundColor: colours[2]!,
        },
        "button.default.label.rest": {
          ...recipes["button.default.label.rest"],
          textColor: colours[0]!,
        },
        "button.default.label.alternate": {
          textColor: colours[1]!,
        },
      },
    };
    const sheets = [baseCss(catalog), themeCss(theme, catalog), designSystemCss(zebraSystem, { catalog, registry: {} })]
      .map(css)
      .join("\n");
    const rootCls = slotClass("button", "default", "root");
    const labelCls = slotClass("button", "default", "label");
    // Row 1 holds two label children to verify a non-root slot never matches its own `:nth-child(even)`.
    await page.setContent(
      `<style>${sheets}</style>` +
        `<section class="lf_surface" data-lf-theme="${theme.id}@${theme.version}" data-lf-ds="${zebraSystem.id}@${zebraSystem.version}">` +
        `<div id="rows">` +
        `<div id="r1" class="${rootCls}"><span id="r1-a" class="${labelCls}">1a</span><span id="r1-b" class="${labelCls}">1b</span></div>` +
        `<div id="r2" class="${rootCls}"><span id="r2-a" class="${labelCls}">2a</span></div>` +
        `<div id="r3" class="${rootCls}"><span id="r3-a" class="${labelCls}">3a</span></div>` +
        `<div id="r4" class="${rootCls}"><span id="r4-a" class="${labelCls}">4a</span></div>` +
        `</div>` +
        `</section>`,
    );
    const bg = (id: string) => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).backgroundColor);
    const color = (id: string) => page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).color);
    const [b1, b2, b3, b4] = await Promise.all([bg("r1"), bg("r2"), bg("r3"), bg("r4")]);
    expect(b1).toBe(b3);
    expect(b2).toBe(b4);
    expect(b2).not.toBe(b1);
    // Non-root slot follows root parity only: `r1-b` (2nd child inside odd row 1) keeps rest colour, while `r2-a` takes alternate.
    const [c1a, c1b, c2a, c3a, c4a] = await Promise.all([
      color("r1-a"),
      color("r1-b"),
      color("r2-a"),
      color("r3-a"),
      color("r4-a"),
    ]);
    expect(c1a).toBe(c1b);
    expect(c1a).toBe(c3a);
    expect(c2a).toBe(c4a);
    expect(c2a).not.toBe(c1a);
    // Hover beats `alternate` (via both pointer `:hover` and `[data-hovered]`).
    await page.locator("#r2").hover();
    const hoveredBg = await bg("r2");
    expect(hoveredBg).not.toBe(b2);
    expect(hoveredBg).not.toBe(b1);
    await page.mouse.move(0, 0);
    await page.locator("#r2").evaluate((el) => el.setAttribute("data-hovered", ""));
    expect(await bg("r2")).toBe(hoveredBg);
  } finally {
    await page.close();
  }
});

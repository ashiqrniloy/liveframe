// Regenerate the static server-rendered fixture: timeout 30s bun proof/scripts/capture-css-scope.ts
import { afterAll, beforeAll, expect, test } from "bun:test";
import { baseCss, designSystemCss, structureCss, styleDeclarations, themeCss } from "@arnilo/liveframe/css";
import type { Browser, Page } from "playwright";
import { primitiveCss } from "../../proof/renderer/primitives/base.ts";
import type { Catalog, DesignSystem, Result, Theme } from "../index.ts";
import { axesCatalog, axesSystem } from "./fixtures/axes.ts";
import { launchBrowser, measureSwitching } from "./fixtures/browser.ts";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const catalog: Catalog = await read("catalog");
const themes: Theme[] = await Promise.all([read("certified.theme"), read("rack.theme")]);
const systems: DesignSystem[] = await Promise.all([read("certified.design-system"), read("rack.design-system")]);
function css(result: Result<string>) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
// Hosts ship trusted primitive CSS before the projected sheets; without it the page is not one a host renders.
const sheetsFor = (installed: Catalog, designSystems: DesignSystem[], nested = false) =>
  [
    css(structureCss(installed, { nested })),
    primitiveCss,
    css(baseCss(installed, { nested })),
    ...themes.map((theme) => css(themeCss(theme, installed))),
    ...designSystems.map((system) => css(designSystemCss(system, { catalog: installed, registry: {}, nested }))),
  ].join("\n");
const sheets = sheetsFor(catalog, systems);
const nestedSheets = sheetsFor(catalog, systems, true);
const scope = (name: string) => `data-lf-theme="${name}@1.0.0" data-lf-ds="${name}@1.0.0"`;
const responsive = styleDeclarations({ position: { base: "static", "bp.md": "sticky" } }, catalog);
let browser: Browser;
let markup: string;
beforeAll(async () => {
  markup = await Bun.file(new URL("./fixtures/css/agent-home.html", import.meta.url)).text();
  // This CSS-only harness supplies its own scopes around the captured Surface markup.
  markup = markup.replace(/ data-lf-(?:theme|ds)="[^"]*"/g, "");
  browser = await launchBrowser();
}, 30000);
afterAll(async () => browser?.close());

async function mount(page: Page, installed = { sheets, markup }) {
  page.setDefaultTimeout(5000);
  await page.setContent(`<style>${installed.sheets}</style><style>
    body{display:flex;align-items:start;gap:16px}
    section{position:relative;flex-shrink:0;width:760px}
    .backdrop{position:absolute;inset:0;z-index:1}
    .dialog{position:absolute;top:40px;left:40px;z-index:2}
  </style><button id="host">Host</button>${["certified", "rack"]
    .map(
      (
        name,
        index,
      ) => `<section id="${index ? "b" : "a"}" class="lf_surface lf_container" ${scope(name)} data-lf-switching>
      ${installed.markup}<button class="lf_button_primary_root probe">Probe</button>
      <div class="responsive ${responsive.classes.join(" ")}"></div>
      <div class="lf_dialog_default_root" data-open>
        <div class="backdrop lf_dialog_default_backdrop"></div>
        <div role="dialog" aria-label="Scope proof" class="dialog lf_dialog_default_content">Open dialog</div>
      </div>
      <div class="lf_popover_default_root" data-open>
        <div popover="manual" class="lf_popover_default_content">Open popover</div>
      </div></section>`,
    )
    .join("")}`);
  await page.evaluate((style) => {
    for (const el of document.querySelectorAll<HTMLElement>(".responsive")) {
      for (const [key, value] of Object.entries(style)) el.style.setProperty(key, value);
    }
    for (const el of document.querySelectorAll<HTMLElement>("[popover]")) el.showPopover();
    // Resolve initial styles with transitions suppressed, then permit ordinary transitions.
    document.body.offsetWidth;
    for (const root of document.querySelectorAll("section")) root.removeAttribute("data-lf-switching");
  }, responsive.style);
  await page.mouse.move(0, 0);
}

async function snapshot(page: Page, selector: string) {
  return page.locator(selector).evaluate((root) =>
    [root, ...root.querySelectorAll("*")].map((el) => {
      const s = getComputedStyle(el);
      return [s.fontFamily, s.fontSize, s.color, s.backgroundColor, s.borderRadius, s.display, s.backdropFilter];
    }),
  );
}

test("two_surfaces_keep_their_own_styles", async () => {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  try {
    await mount(page);
    const a = await snapshot(page, "#a");
    const b = await snapshot(page, "#b");
    expect(a[0]?.slice(0, 2)).not.toEqual(b[0]?.slice(0, 2));
    expect(await snapshot(page, "#a .probe")).not.toEqual(await snapshot(page, "#b .probe"));
    for (const id of ["a", "b"]) {
      const display = () => page.locator(`#${id} .responsive`).evaluate((el) => getComputedStyle(el).position);
      expect(await display()).toBe("sticky");
      await page.locator(`#${id}`).evaluate((el) => ((el as HTMLElement).style.width = "719px"));
      expect(await display()).toBe("static");
      await page.locator(`#${id}`).evaluate((el) => ((el as HTMLElement).style.width = "720px"));
      expect(await display()).toBe("sticky");
    }
    const host = await page.locator("#host").evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.getPropertyValue("--lf-c-accent_fill"), s.getPropertyValue("--lf-v-space_3"), s.boxSizing];
    });
    expect(host.slice(0, 2)).toEqual(["", ""]);
    // Removing the other scope cannot change either surface's computed projection.
    await page.locator("#b").evaluate((el) => el.remove());
    await page.locator("#a").evaluate((el) => ((el as HTMLElement).style.width = "760px"));
    expect(await snapshot(page, "#a")).toEqual(a);
    await mount(page);
    await page.locator("#a").evaluate((el) => el.remove());
    expect(await snapshot(page, "#b")).toEqual(b);
  } finally {
    await page.close();
  }
});

test("host_css_does_not_restyle_surfaces", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    const before = await Promise.all([snapshot(page, "#a"), snapshot(page, "#b")]);
    await page.addStyleTag({ content: "button { background: red }" });
    expect(await Promise.all([snapshot(page, "#a"), snapshot(page, "#b")])).toEqual(before);
    expect(await page.locator("#host").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 0, 0)");
  } finally {
    await page.close();
  }
});

test("switch_changes_one_surface_only", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    const before = await snapshot(page, "#a");
    const other = await snapshot(page, "#b");
    const result = await page.evaluate(async () => {
      const root = document.querySelector("#a");
      if (!root) throw new Error("Missing switching surface");
      const nodes = [document.body, ...document.body.querySelectorAll("*")];
      const html = root.innerHTML;
      const sibling = document.querySelector("#b")?.outerHTML;
      const classes = nodes.map((node) => node.getAttribute("class"));
      const mutations: MutationRecord[] = [];
      const observer = new MutationObserver((records) => mutations.push(...records));
      observer.observe(document.body, { attributes: true, childList: true, subtree: true, characterData: true });
      let transitions = 0;
      document.body.addEventListener("transitionrun", () => transitions++);
      root.setAttribute("data-lf-switching", "");
      root.setAttribute("data-lf-theme", "rack@1.0.0");
      root.setAttribute("data-lf-ds", "rack@1.0.0");
      const durations = [root, ...root.querySelectorAll("*")].map((el) => getComputedStyle(el).transitionDuration);
      const animations = root.getAnimations({ subtree: true }).length;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => {
          root.removeAttribute("data-lf-switching");
          requestAnimationFrame(() => resolve());
        }),
      );
      observer.disconnect();
      const after = [document.body, ...document.body.querySelectorAll("*")];
      return {
        sameNodes: nodes.length === after.length && nodes.every((node, i) => node === after[i]),
        sameClasses: JSON.stringify(classes) === JSON.stringify(after.map((node) => node.getAttribute("class"))),
        sameMarkup: root.innerHTML === html && document.querySelector("#b")?.outerHTML === sibling,
        onlyScopeAttributes: mutations.every(
          (m) =>
            m.target === root &&
            m.type === "attributes" &&
            ["data-lf-switching", "data-lf-theme", "data-lf-ds"].includes(m.attributeName ?? ""),
        ),
        durations: [...new Set(durations)],
        animations,
        transitions,
        remainingAnimations: root.getAnimations({ subtree: true }).length,
      };
    });
    expect(result).toEqual({
      sameNodes: true,
      sameClasses: true,
      sameMarkup: true,
      onlyScopeAttributes: true,
      durations: ["0s"],
      animations: 0,
      transitions: 0,
      remainingAnimations: 0,
    });
    expect(await snapshot(page, "#a")).not.toEqual(before);
    expect(await snapshot(page, "#b")).toEqual(other);
    expect(await snapshot(page, "#a")).toEqual(other);
  } finally {
    await page.close();
  }
});

test("overlays_keep_scope", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    expect(await page.locator("#b .backdrop").evaluate((el) => getComputedStyle(el).backdropFilter)).toBe(
      "blur(2px) saturate(1)",
    );
    for (const selector of [".dialog", "[popover]"]) {
      expect(await snapshot(page, `#a ${selector}`)).not.toEqual(await snapshot(page, `#b ${selector}`));
      expect(await page.locator(`#b ${selector}`).evaluate((el) => el.closest("[data-lf-ds]")?.id)).toBe("b");
    }
    expect(await page.locator("#b [popover]").evaluate((el) => el.matches(":popover-open"))).toBe(true);
    expect(
      await page.locator("#b .backdrop").evaluate((el) => {
        for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
          const s = getComputedStyle(ancestor);
          if (s.opacity !== "1" || s.filter !== "none" || s.backdropFilter !== "none") return false;
        }
        return el.parentElement === el.parentElement?.querySelector("[role=dialog]")?.parentElement;
      }),
    ).toBe(true);
  } finally {
    await page.close();
  }
});

// A surface nested in a slot of another, each with its portal, beside one standalone surface of each system.
const probe = (id: string) => `<div id="${id}">
  <button class="lf_button_primary_root">Probe</button>
  <div class="lf_dialog_default_root" data-open><div class="lf_dialog_default_backdrop"></div>
    <div role="dialog" aria-label="Nested proof" class="lf_dialog_default_content">Dialog</div></div>
</div>`;
const overlay = (id: string) =>
  `<div id="${id}" class="lf_popover_default_root" data-open><div popover="manual" class="lf_popover_default_content">Popover</div></div>`;
async function nest(page: Page, outer: string, inner: string, installed = nestedSheets, attributes = "") {
  page.setDefaultTimeout(5000);
  await page.setContent(`<style>${installed}</style>
    <section id="outer" class="lf_surface" ${scope(outer)} ${attributes}>${probe("outer-probe")}<div class="slot">
      <section id="inner" class="lf_surface" ${scope(inner)}>${probe("inner-probe")}</section>
      <div id="inner-portal" class="lf_surface" ${scope(inner)} data-lf-portal="">${overlay("inner-overlay")}</div>
    </div></section>
    <section id="alone-outer" class="lf_surface" ${scope(outer)} ${attributes}>${probe("alone-outer-probe")}</section>
    <section id="alone-inner" class="lf_surface" ${scope(inner)}>${probe("alone-inner-probe")}</section>
    <div id="alone-portal" class="lf_surface" ${scope(inner)} data-lf-portal="">${overlay("alone-overlay")}</div>`);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>("[popover]")) el.showPopover();
  });
}
const backdrop = (page: Page, id: string) =>
  page.locator(`#${id} .lf_dialog_default_backdrop`).evaluate((el) => getComputedStyle(el).backdropFilter);

test("nested_surface_takes_no_rule_from_the_outer_design_system", async () => {
  const page = await browser.newPage();
  try {
    for (const [outer, inner] of [
      ["rack", "certified"],
      ["certified", "rack"],
    ] as const) {
      await nest(page, outer, inner);
      // Certified leaves backdrop-filter unset: nested in Rack it reads `none`, as it does alone.
      expect(await backdrop(page, "inner-probe")).toBe(await backdrop(page, "alone-inner-probe"));
      expect(await snapshot(page, "#inner")).toEqual(await snapshot(page, "#alone-inner"));
      expect(await snapshot(page, "#outer-probe")).toEqual(await snapshot(page, "#alone-outer-probe"));
    }
    expect(await backdrop(page, "inner-probe")).toBe("blur(2px) saturate(1)");
    await nest(page, "rack", "certified");
    expect(await backdrop(page, "inner-probe")).toBe("none");
    // The same markup on the default projection still leaks: the opt-in is what isolates.
    await nest(page, "rack", "certified", sheets);
    expect(await backdrop(page, "inner-probe")).toBe("blur(2px) saturate(1)");
  } finally {
    await page.close();
  }
});

test("nested_surface_with_the_same_design_system_is_still_styled", async () => {
  const page = await browser.newPage();
  try {
    for (const name of ["rack", "certified"]) {
      await nest(page, name, name);
      expect(await snapshot(page, "#inner")).toEqual(await snapshot(page, "#alone-inner"));
      expect(await snapshot(page, "#inner-overlay")).toEqual(await snapshot(page, "#alone-overlay"));
    }
    expect(await backdrop(page, "inner-probe")).toBe("none");
    await nest(page, "rack", "rack");
    expect(await backdrop(page, "inner-probe")).toBe("blur(2px) saturate(1)");
  } finally {
    await page.close();
  }
});

test("nested_surface_does_not_inherit_an_unset_variable", async () => {
  const page = await browser.newPage();
  try {
    // A page or an outer system setting `--lf-*` on the outer root never reaches the nested surface.
    // Responsive per-node values (`--lf-r-*`) are left out: every `.lf_r_<prop>` element resets them itself.
    const names = [...new Set(nestedSheets.match(/--lf-[\w-]+/g) ?? [])].filter((name) => !name.startsWith("--lf-r-"));
    expect(names.length).toBeGreaterThan(50);
    const set = names.map((name) => `${name}:7px`).join(";");
    await nest(page, "rack", "certified", nestedSheets, `style="${set}"`);
    const read = (id: string) =>
      page.locator(`#${id}`).evaluate((el, names) => {
        const style = getComputedStyle(el);
        return names.map((name) => `${name}=${style.getPropertyValue(name)}`);
      }, names);
    const [nested, portal] = await Promise.all([read("inner"), read("inner-portal")]);
    expect(nested).toEqual(await read("alone-inner"));
    expect(portal).toEqual(await read("alone-portal"));
  } finally {
    await page.close();
  }
});

test("outer_reduced_transparency_does_not_reach_a_nested_surface", async () => {
  const page = await browser.newPage();
  try {
    await nest(page, "certified", "rack", nestedSheets, 'data-lf-transparency="reduced"');
    expect(await backdrop(page, "outer-probe")).toBe("none");
    expect(await backdrop(page, "inner-probe")).toBe("blur(2px) saturate(1)");
    expect(await snapshot(page, "#inner")).toEqual(await snapshot(page, "#alone-inner"));
    expect(await page.locator("#inner").evaluate((el) => getComputedStyle(el).getPropertyValue("--lf-alpha"))).toBe(
      await page.locator("#alone-inner").evaluate((el) => getComputedStyle(el).getPropertyValue("--lf-alpha")),
    );
  } finally {
    await page.close();
  }
});

test("nested_overlay_keeps_the_nested_scope", async () => {
  const page = await browser.newPage();
  try {
    for (const [outer, inner] of [
      ["rack", "certified"],
      ["certified", "rack"],
    ] as const) {
      await nest(page, outer, inner);
      expect(await page.locator("#inner-overlay [popover]").evaluate((el) => el.matches(":popover-open"))).toBe(true);
      expect(await snapshot(page, "#inner-overlay")).toEqual(await snapshot(page, "#alone-overlay"));
    }
    // The popover is in the top layer, so the outer surface's containment cannot clip it.
    const box = await page.locator("#inner-overlay [popover]").boundingBox();
    expect(box?.width).toBeGreaterThan(0);
  } finally {
    await page.close();
  }
});

test("switching_one_surface_leaves_the_other_unchanged", async () => {
  const page = await browser.newPage();
  try {
    await nest(page, "rack", "certified");
    const inner = await snapshot(page, "#inner");
    const outer = await snapshot(page, "#outer-probe");
    const swap = (id: string, name: string) =>
      page.locator(`#${id}`).evaluate((el, name) => {
        // As a renderer switches: no transition runs, so the snapshot reads the end state.
        el.setAttribute("data-lf-switching", "");
        el.setAttribute("data-lf-theme", `${name}@1.0.0`);
        el.setAttribute("data-lf-ds", `${name}@1.0.0`);
      }, name);
    await swap("outer", "certified");
    expect(await snapshot(page, "#inner")).toEqual(inner);
    expect(await snapshot(page, "#outer-probe")).not.toEqual(outer);
    await swap("outer", "rack");
    await swap("inner", "rack");
    expect(await snapshot(page, "#outer-probe")).toEqual(outer);
    expect(await snapshot(page, "#inner")).not.toEqual(inner);
  } finally {
    await page.close();
  }
});

test("sibling_surfaces_are_styled_the_same_with_isolation", async () => {
  const page = await browser.newPage();
  try {
    await mount(page);
    const before = await Promise.all([snapshot(page, "#a"), snapshot(page, "#b")]);
    await mount(page, { sheets: nestedSheets, markup });
    expect(await Promise.all([snapshot(page, "#a"), snapshot(page, "#b")])).toEqual(before);
  } finally {
    await page.close();
  }
});

test("nested_scoped_rule_beats_an_unscoped_host_rule_of_equal_specificity", async () => {
  const page = await browser.newPage();
  try {
    // The one cascade change of the opt-in (spec §6.4): scope proximity ranks before order of appearance.
    const host = "<style>.lf_button_primary_root{background-color:rgb(1, 2, 3)}</style>";
    const fill = () =>
      page.locator("#alone-outer-probe .lf_button_primary_root").evaluate((el) => getComputedStyle(el).backgroundColor);
    await nest(page, "rack", "certified", `${sheets}</style>${host}<style>`);
    expect(await fill()).toBe("rgb(1, 2, 3)");
    await nest(page, "rack", "certified", `${nestedSheets}</style>${host}<style>`);
    expect(await fill()).not.toBe("rgb(1, 2, 3)");
  } finally {
    await page.close();
  }
});

test("agent_home_rows_defer_offscreen", () => {
  const rows = markup.match(/<[a-z]+ class="lf_box_rule_root"[^>]*>/g) ?? [];
  const deferred = rows.filter((tag) => tag.includes("content-visibility:auto"));
  // The 50 queue rows defer; the two non-row rules keep ordinary rendering.
  expect(deferred).toHaveLength(50);
  expect(rows).toHaveLength(52);
});

test("defer_offscreen_content_stays_focusable", async () => {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  try {
    const deferred = styleDeclarations({ deferOffscreen: "size.rail" }, catalog).style;
    await page.setContent(`<style>${sheets}</style><section ${scope("rack")} class="lf_surface">
      <div style="height:3000px"></div><div id="row" class="lf_box_rule_root"><button id="inner">Inner</button></div>
    </section>`);
    const state = await page.evaluate(async (style) => {
      const row = document.querySelector<HTMLElement>("#row");
      const inner = document.querySelector<HTMLElement>("#inner");
      if (!row || !inner) throw new Error("Missing row");
      Object.assign(row.style, style);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const visibility = getComputedStyle(row).contentVisibility;
      inner.focus();
      return { visibility, focused: document.activeElement === inner, tabIndex: inner.tabIndex };
    }, deferred);
    expect(state).toEqual({ visibility: "auto", focused: true, tabIndex: 0 });
    await page.waitForFunction(() => window.scrollY > 0, undefined, { timeout: 5000 });
  } finally {
    await page.close();
  }
}, 15000);

test("switching_fixture_loads_primitive_css", async () => {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  try {
    await mount(page);
    const icons = await page
      .locator("#b .lf_icon_default_root")
      .evaluateAll((els) =>
        els.map((el) => Math.max(el.getBoundingClientRect().width, el.getBoundingClientRect().height)),
      );
    expect(icons.length).toBeGreaterThan(0);
    expect(Math.max(...icons)).toBeLessThanOrEqual(16);
  } finally {
    await page.close();
  }
});

test("switch_under_budget_with_blur", async () => {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  try {
    await mount(page);
    expect(await page.locator("#b .backdrop").evaluate((el) => getComputedStyle(el).backdropFilter)).toBe(
      "blur(2px) saturate(1)",
    );
    const result = await measureSwitching(page, "css");
    console.log(`Two-surface CSS switch with blur: ${JSON.stringify(result)}`);
    expect(result.nodes).toBeGreaterThan(500);
    expect(result.samples).toHaveLength(10);
  } finally {
    await page.close();
  }
}, 20000);

test("switch_under_budget_with_three_nested_surfaces", async () => {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  try {
    // Surface #b is a layout whose three slots hold nested surfaces: the captured markup and two probes, so
    // the switched subtree is the size of the sibling baseline's. The switch restyles #b alone.
    const nested = [markup, probe("second"), probe("third")]
      .map((content, i) => `<section class="lf_surface" ${scope(i === 1 ? "rack" : "certified")}>${content}</section>`)
      .join("");
    await mount(page, { sheets: nestedSheets, markup: `<div class="slot">${nested}</div>` });
    const inner = await snapshot(page, "#b > .slot > section:nth-child(2)");
    const result = await measureSwitching(page, "css");
    console.log(`Nested CSS switch with three surfaces: ${JSON.stringify(result)}`);
    expect(result.nodes).toBeGreaterThan(900);
    expect(await snapshot(page, "#b > .slot > section:nth-child(2)")).toEqual(inner);
  } finally {
    await page.close();
  }
}, 30000);

test("switch_under_budget_with_a_two_axis_kind_installed", async () => {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  try {
    // The button gains 4 variants × 3 tones × 2 emphases of classes and rules; the markup uses the defaults.
    const installed = {
      sheets: sheetsFor(axesCatalog(catalog), systems.map(axesSystem)),
      markup: markup.replace(/lf_button_([A-Za-z]+)_(root|label|icon)/g, "lf_button_$1__neutral__solid_$2"),
    };
    expect(installed.markup).toContain("lf_button_primary__neutral__solid_root");
    await mount(page, installed);
    const result = await measureSwitching(page, "css");
    console.log(`Two-surface CSS switch with a two-axis kind: ${JSON.stringify(result)}`);
    expect(result.nodes).toBeGreaterThan(500);
  } finally {
    await page.close();
  }
}, 20000);

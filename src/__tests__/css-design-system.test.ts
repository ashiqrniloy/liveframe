import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { stateSelectors } from "../css/design-system.ts";
import { baseCss, designSystemCss, registeredProperties, slotClass } from "../css/index.ts";
import { recipeDeclarations } from "../css/recipe.ts";
import type { RecipeKey } from "../formats/design-system.ts";
import { recipeProperties } from "../formats/fixed.ts";
import {
  type Catalog,
  type DesignSystem,
  type ResolvedRecipe,
  resolveRecipes,
  validateDesignSystem,
} from "../index.ts";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const catalog: Catalog = await read("catalog");
const systems: DesignSystem[] = await Promise.all([read("certified.design-system"), read("rack.design-system")]);

function sheet(system: DesignSystem, input = catalog, registry: Record<string, DesignSystem> = {}): string {
  const result = designSystemCss(system, { catalog: input, registry });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

test("alpha_projection_byte_stable", () => {
  const declarations = recipeDeclarations({
    backgroundColor: { role: "surface.base", alpha: 0.1234 },
    backgroundOpacity: 0.5,
    textColor: { role: "text.primary", alpha: 0 },
    borderColor: { role: "border.hairline", alpha: 1 },
  });
  expect(declarations).toBe(
    "background-color:color-mix(in srgb, color-mix(in oklab, var(--lf-c-surface_base) 12.34%, transparent) calc(var(--lf-alpha) * 100%), transparent);color:color-mix(in oklab, var(--lf-c-text_primary) 0%, transparent);border-color:color-mix(in oklab, var(--lf-c-border_hairline) 100%, transparent);--lf-alpha:0.5",
  );
  const base = systems[0];
  if (!base) throw new Error("Missing fixture");
  const css = sheet({
    ...base,
    recipes: {
      ...base.recipes,
      "button.default.root.rest": { backgroundColor: { role: "surface.base", alpha: 0 } },
      "button.default.root.open": { backgroundColor: { role: "surface.hover", alpha: 0.5 } },
    },
  });
  const reduced = css
    .split("@media (prefers-reduced-transparency:reduce){")[1]
    ?.split("@media (forced-colors:active){")[0];
  expect(reduced).toContain("@starting-style{");
  expect(reduced).not.toContain("color-mix(in oklab");
});

test("every_recipe_property_projects", () => {
  const px = { value: 2, unit: "px" } as const;
  const recipe: Required<Omit<ResolvedRecipe, "extensions">> = {
    backgroundColor: "surface.base",
    textColor: "text.primary",
    borderColor: "border.hairline",
    outlineColor: "accent.primary",
    borderWidth: px,
    borderTopWidth: px,
    borderRightWidth: px,
    borderBottomWidth: px,
    borderLeftWidth: px,
    borderRadius: px,
    borderStyle: "dashed",
    padding: px,
    paddingX: px,
    paddingY: px,
    gap: px,
    typography: "body",
    opacity: 0.8,
    backgroundOpacity: 0.5,
    shadow: [{ color: "surface.base", offsetX: px, offsetY: px, blur: px, spread: px, inset: true }],
    backdropBlur: px,
    backdropSaturate: 1.2,
    transitionDuration: { value: 0.2, unit: "s" },
    transitionTiming: [0.1, -0.2, 0.3, 1],
    translateY: { value: -1, unit: "rem" },
    outlineWidth: px,
    outlineOffset: px,
    outlineStyle: "solid",
    placeholderColor: "text.muted",
    scrollbarThumbColor: "surface.scrollbar",
    scrollbarTrackColor: "surface.well",
    motion: "fade-move",
    backgroundGradient: {
      type: "linear",
      angle: 135,
      stops: [
        { color: "surface.base", at: 0 },
        { color: { role: "accent.primary", alpha: 0.2 }, at: 50 },
        { color: "none", at: 100 },
      ],
    },
    animation: "working",
  };
  expect(Object.keys(recipe).sort()).toEqual([...recipeProperties].sort());
  const declarations = recipeDeclarations(recipe).split(";");
  expect(declarations).toEqual([
    "background-color:color-mix(in srgb, var(--lf-c-surface_base) calc(var(--lf-alpha) * 100%), transparent)",
    "color:var(--lf-c-text_primary)",
    "border-color:var(--lf-c-border_hairline)",
    "outline-color:var(--lf-c-accent_primary)",
    "border-width:2px",
    "border-top-width:2px",
    "border-inline-end-width:2px",
    "border-bottom-width:2px",
    "border-inline-start-width:2px",
    "border-radius:2px",
    "border-style:dashed",
    "padding:2px",
    "padding-inline:2px",
    "padding-block:2px",
    "gap:2px",
    "font-family:var(--lf-t-body__fontFamily)",
    "font-size:var(--lf-t-body__fontSize)",
    "font-weight:var(--lf-t-body__fontWeight)",
    "line-height:var(--lf-t-body__lineHeight)",
    "letter-spacing:var(--lf-t-body__letterSpacing)",
    "text-transform:var(--lf-t-body__textTransform)",
    "font-stretch:var(--lf-t-body__fontStretch)",
    "font-size-adjust:var(--lf-t-body__fontSizeAdjust)",
    "opacity:0.8",
    "--lf-alpha:0.5",
    "box-shadow:inset 2px 2px 2px 2px var(--lf-c-surface_base)",
    "backdrop-filter:blur(2px) saturate(1.2)",
    "transition-duration:0.2s",
    "transition-timing-function:cubic-bezier(0.1,-0.2,0.3,1)",
    "translate:0 -1rem",
    "outline-width:2px",
    "outline-offset:2px",
    "outline-style:solid",
    "scrollbar-color:var(--lf-c-surface_scrollbar) var(--lf-c-surface_well)",
    "--lf-m:fade-move",
    "background-image:linear-gradient(135deg,var(--lf-c-surface_base) 0%,color-mix(in oklab, var(--lf-c-accent_primary) 20%, transparent) 50%,transparent 100%)",
    "animation:working",
    "transition-property:background-color,color,border-color,outline-color,opacity,translate,box-shadow,backdrop-filter",
  ]);
});

test("side_widths_style_only_their_side", () => {
  expect(recipeDeclarations({ borderLeftWidth: { value: 1, unit: "px" } })).toBe(
    "border-inline-start-width:1px;border-inline-start-style:solid",
  );
  expect(recipeDeclarations({ borderWidth: { value: 1, unit: "px" } })).toBe("border-width:1px;border-style:solid");
  expect(recipeDeclarations({ shadow: [] })).toBe("box-shadow:none");
  expect(recipeDeclarations({ backdropSaturate: 0 })).toBe("backdrop-filter:blur(0px) saturate(0)");
  expect(recipeDeclarations({ backdropBlur: { value: 1, unit: "rem" } })).toBe(
    "backdrop-filter:blur(1rem) saturate(1)",
  );
});

test("declared_value_variables_preserve_units_and_inheritance", () => {
  const base = systems[0];
  if (!base) throw new Error("Missing fixture");
  const name = catalog.vocabulary.space[0];
  if (!name) throw new Error("Missing spacing name");
  const derived: DesignSystem = {
    ...base,
    id: "derived",
    extends: base.id,
    recipes: {},
    values: { [name]: { kind: "spacing", value: { value: 1.5, unit: "rem" } } },
  };
  const css = sheet(derived, catalog, { [base.id]: base });
  expect(css).toContain(`--lf-v-${name.replaceAll(".", "_")}:1.5rem`);
  for (const name of [...catalog.vocabulary.space, ...catalog.vocabulary.radius, ...catalog.vocabulary.size]) {
    expect(css).toContain(`--lf-v-${name.replaceAll(".", "_")}:`);
  }
  // Breakpoints are declared too, so an adapter can name the matched ones on the portal (spec §6.4).
  for (const name of catalog.vocabulary.breakpoints)
    expect(css).toMatch(new RegExp(`--lf-v-${name.replaceAll(".", "_")}:\\d+(px|rem)[;}]`));
});

test("states_equal_to_rest_emit_no_rule", () => {
  for (const system of systems) {
    const resolved = resolveRecipes(system, { catalog, registry: {} });
    const different = Object.entries(resolved).filter(([key, recipe]) => {
      const rest = resolved[`${key.split(".").slice(0, 3).join(".")}.rest` as RecipeKey];
      return key.endsWith(".rest") || recipeDeclarations(recipe ?? {}) !== recipeDeclarations(rest ?? {});
    });
    // Hover has a separate native-hover media rule and a data-attribute rule.
    const hover = different.filter(([key]) => key.endsWith(".hover")).length;
    const open = different.filter(([key]) => key.endsWith(".open")).length;
    const css = sheet(system).split(
      /@media \(prefers-reduced-transparency:reduce\)|@media \(forced-colors:active\)/,
    )[0]!;
    expect([...css.matchAll(/\{[^{}]*\}/g)].filter((rule) => !rule[0].includes("--lf-r-")).length).toBe(
      1 + different.length + hover + open,
    );
    for (const [key] of different)
      expect(css).toContain(`.${slotClass(...(key.split(".").slice(0, 3) as [string, string, string]))}`);
  }
});

test("new_states_validate_and_project_in_order", () => {
  const base = systems[0]!;
  // Give each new state, and its two neighbours, a rule that differs from rest.
  const backgrounds = {
    selected: "surface.module",
    current: "surface.hover",
    mixed: "surface.base",
    pending: "surface.module",
    readonly: "surface.hover",
    invalid: "surface.base",
  } as const;
  const system: DesignSystem = {
    ...base,
    recipes: {
      ...base.recipes,
      ...Object.fromEntries(
        Object.entries(backgrounds).map(([state, role]) => [`button.primary.root.${state}`, { borderColor: role }]),
      ),
    },
  };
  expect(validateDesignSystem(system, { catalog, registry: {} }).ok).toBe(true);
  const css = sheet(system);
  const at = (state: keyof typeof stateSelectors) => css.indexOf(`:where(${stateSelectors[state]})`);
  const ordered = (Object.keys(backgrounds) as (keyof typeof stateSelectors)[]).map(at);
  expect(ordered.every((index) => index > 0)).toBe(true);
  expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
  // Pending suppresses hover and press the same way disabled does.
  expect(css).toContain(`:where(:not(${stateSelectors.pending}))`);
  // The forced-colours table restores each new state that differs from rest.
  const forced = css.split("@media (forced-colors:active){")[1] ?? "";
  for (const cue of [
    "outline:2px solid Highlight",
    "background-color:Highlight;color:HighlightText",
    "outline:1px dashed CanvasText",
    "border-color:GrayText",
  ])
    expect(forced).toContain(cue);
});

// The 0.2.1 projection of the proof catalog with each proof design system, hashed before the
// vocabulary widened. Plan 022's other tasks touched no CSS projection. Plan 027 T3 added the `hint`
// kind to both proof design systems, which grew each sheet by that kind's rules alone. 0.3.0 projects
// the same bytes. Plan 048 T2 added four style props (`insetLeft`, `insetRight`, `layer`, `overflow`),
// T3 added three (`placeArea`, `columnSpan`, `rowSpan`) and T4 added `container`, growing each sheet
// by their responsive rules alone (design L.5, G.*, Q.*). T11 declared the breakpoint widths as variables
// and added the portal copy of the non-base responsive blocks (design P.2-P.3).
const baseline: Record<string, { bytes: number; sha256: string }> = {
  certified: { bytes: 172711, sha256: "1558e6d3340fc1b51e6c72bdf0ad665ea9440d72f308c8c333a5c1e228afa23b" },
  rack: { bytes: 184549, sha256: "64f58c6be4f8cbcac1b80a74b105b75a9fa0b680a1ee040f87457ba0d152a8a2" },
};

test("unused_new_states_leave_css_byte_identical", () => {
  for (const [i, name] of ["certified", "rack"].entries()) {
    const css = sheet(systems[i]!);
    expect({ bytes: css.length, sha256: createHash("sha256").update(css).digest("hex") }).toEqual(baseline[name]!);
    expect(css).not.toContain(stateSelectors.pending.split(",")[0]!);
  }
});

test("slot_class_is_design_system_independent", () => {
  const expected = catalog.definitions
    .flatMap((d) => d.variants.flatMap((variant) => d.slots.map((slot) => slotClass(d.kind, variant, slot))))
    .sort();
  for (const system of systems) {
    const classes = [...sheet(system).matchAll(/^:where\(\[data-lf-ds="[^"\n]+"\]\) \.(lf_[\w-]+)\{/gm)]
      .map((match) => match[1])
      .filter((name) => !name?.startsWith("lf_r_"))
      .sort();
    expect(classes).toEqual(expected);
  }
});

test("every_selector_has_one_class_specificity", () => {
  for (const system of systems) {
    const css = sheet(system);
    for (const [, raw] of css.matchAll(/(?:^|[{}\n])([^{}]+)\{/g)) {
      if (!raw || raw.trim().startsWith("@")) continue;
      let selector = "";
      for (let i = 0; i < raw.length; i++) {
        // `:where()` and `:not(:where())` add no specificity.
        const zero = [":where(", ":not(:where("].find((prefix) => raw.startsWith(prefix, i));
        if (zero) {
          i += zero.length - 1;
          let depth = zero.split("(").length - 1;
          while (depth && ++i < raw.length) {
            if (raw[i] === "(") depth++;
            if (raw[i] === ")") depth--;
          }
        } else selector += raw[i];
      }
      for (const part of selector.split(",")) {
        if (!part.trim()) continue; // The variable block has specificity zero.
        // A nested rule's `&` stands for its zero-specificity parent (the portal copy, spec §6.4).
        expect(part.trim().replace(/^&/, "")).toMatch(/^\.lf_[\w-]+$/);
      }
    }
  }
});

test("design_system_projection_is_deterministic_and_fails_closed", () => {
  for (const system of systems) {
    const before = JSON.stringify(system);
    const reverse = <T>(value: Record<string, T>) => Object.fromEntries(Object.entries(value).reverse());
    expect(sheet({ ...system, values: reverse(system.values), recipes: reverse(system.recipes) })).toBe(sheet(system));
    expect(JSON.stringify(system)).toBe(before);
    for (const recipe of [{ padding: "missing" }, { textColor: "missing" }, { backgroundColor: "red" }]) {
      const result = designSystemCss(
        { ...system, recipes: { ...system.recipes, "button.primary.root.rest": recipe } },
        { catalog, registry: {} },
      );
      expect(result.ok).toBe(false);
      expect(result).not.toHaveProperty("value");
    }
    expect(designSystemCss(system, { catalog: { ...catalog, catalogId: "!" }, registry: {} }).ok).toBe(false);
  }
});

test("entry_rules_only_where_open_differs", () => {
  for (const system of systems) {
    const resolved = resolveRecipes(system, { catalog, registry: {} });
    const entries = Object.entries(resolved).filter(
      ([key, recipe]) =>
        key.endsWith(".open") &&
        recipeDeclarations(recipe ?? {}) !==
          recipeDeclarations(resolved[key.replace(/\.open$/, ".rest") as RecipeKey] ?? {}),
    );
    const css = sheet(system).split("@media (prefers-reduced-transparency:reduce){")[0] ?? "";
    expect(css.match(/@starting-style\{/g)?.length ?? 0).toBe(entries.length);
    for (const [key] of entries) {
      const cls = slotClass(...(key.split(".").slice(0, 3) as [string, string, string]));
      const rest = recipeDeclarations(resolved[key.replace(/\.open$/, ".rest") as RecipeKey] ?? {});
      expect(
        css
          .split("\n")
          .some(
            (line) =>
              line.startsWith("@starting-style{") && line.includes(`.${cls}:where(`) && line.endsWith(`{${rest}}}`),
          ),
      ).toBe(true);
    }
  }
});

test("forced_colours_only_restore_differing_states_and_background_edges", () => {
  const base = systems[0]!;
  for (const border of [
    undefined,
    "borderWidth",
    "borderTopWidth",
    "borderRightWidth",
    "borderBottomWidth",
    "borderLeftWidth",
  ] as const) {
    for (const width of [0, 1]) {
      const rest = {
        backgroundColor: "surface.base",
        ...(border ? { [border]: { value: width, unit: "px" } } : {}),
      } as const;
      const recipes = Object.fromEntries(
        ["rest", "hover", "active", "focus", "disabled", "selected", "invalid", "open"].map((state) => [
          `button.primary.root.${state}`,
          rest,
        ]),
      );
      const projected = sheet({ ...base, recipes: { ...base.recipes, ...recipes } });
      const forced = projected.split("@media (forced-colors:active){")[1];
      expect(forced).toBeDefined();
      const rules = [...forced!.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((match) =>
        match[1]?.includes(".lf_button_primary_root"),
      );
      expect(rules.length).toBe(!border || width === 0 ? 1 : 0);
      if (rules.length) expect(rules[0]?.[2]).toBe("outline:1px solid CanvasText;outline-offset:-1px");
    }
  }
});

test("none_clears_rest_background_byte_stable", () => {
  const input = {
    ...systems[0]!,
    recipes: {
      ...systems[0]!.recipes,
      "button.*.root.rest": { backgroundColor: "surface.base" },
      "button.default.root.rest": {
        backgroundColor: "none",
        borderColor: "none",
        outlineColor: "none",
        backgroundOpacity: 0.5,
      },
    },
  } satisfies DesignSystem;
  const resolved = resolveRecipes(input, { catalog, registry: {} });
  expect(resolved["button.default.root.rest"]?.backgroundColor).toBe("none");
  expect(recipeDeclarations(resolved["button.default.root.rest"]!)).toBe(
    "background-color:transparent;border-color:transparent;outline-color:transparent;--lf-alpha:0.5",
  );
  const css = sheet(input);
  expect(css).toBe(sheet(input));
  const ordinary = css.split("@media (forced-colors:active){")[0]!;
  expect(ordinary).toContain("background-color:transparent;border-color:transparent;outline-color:transparent");
  expect(ordinary).not.toContain("--lf-c-none");
  expect(ordinary).not.toMatch(/#[0-9a-f]{3,8}\b|(?:oklch|oklab|rgb|hsl)\(/i);
  expect(ordinary.replaceAll("transparent", "")).not.toMatch(/(?:CanvasText|Highlight|currentColor|\bred\b)/);
});

const withRecipes = (recipes: Record<string, unknown>): DesignSystem => ({
  ...systems[0]!,
  recipes: { ...systems[0]!.recipes, ...recipes },
});
const between = (css: string, from: string, to: string) => css.split(from)[1]?.split(to)[0] ?? "";
/** The body of the braced block starting at `marker`, nested braces included. */
function blockBody(css: string, marker: string): string {
  const start = css.indexOf(marker);
  let depth = 0;
  for (let i = start + marker.length - 1; start !== -1 && i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start + marker.length, i);
  }
  return "";
}

test("scrollbar_projection_byte_stable", () => {
  expect(
    recipeDeclarations({
      scrollbarThumbColor: "surface.scrollbar",
      scrollbarTrackColor: "none",
    }),
  ).toBe("scrollbar-color:var(--lf-c-surface_scrollbar) transparent");
  expect(
    recipeDeclarations({
      scrollbarThumbColor: { role: "surface.scrollbar", alpha: 0.5 },
      scrollbarTrackColor: { role: "surface.well", alpha: 1 },
    }),
  ).toBe(
    "scrollbar-color:color-mix(in oklab, var(--lf-c-surface_scrollbar) 50%, transparent) color-mix(in oklab, var(--lf-c-surface_well) 100%, transparent)",
  );
  const input = withRecipes({
    "button.default.root.rest": { scrollbarThumbColor: "surface.scrollbar", scrollbarTrackColor: "none" },
    "button.default.root.hover": { placeholderColor: "text.muted" },
  });
  const css = sheet(input);
  expect(css).toBe(sheet(input));
  expect(css).toContain(
    ':where([data-lf-ds="certified@1.0.0"]) .lf_button_default_root{scrollbar-color:var(--lf-c-surface_scrollbar) transparent}',
  );
  // The pair is rest-only, so every state that inherits it repeats the same value.
  expect(new Set(css.match(/scrollbar-color:[^;}]*/g))).toEqual(
    new Set(["scrollbar-color:var(--lf-c-surface_scrollbar) transparent", "scrollbar-color:auto"]),
  );
  expect(css).toContain("::placeholder{color:var(--lf-c-text_muted);opacity:1}");
  expect(css).not.toContain("-webkit-scrollbar");
});

test("placeholder_projects_through_the_state_selector_builder", () => {
  const css = sheet(
    withRecipes({
      "button.default.root.rest": { placeholderColor: "text.muted" },
      "button.default.root.hover": { placeholderColor: { role: "text.primary", alpha: 0.5 } },
      "button.default.root.disabled": { placeholderColor: "none" },
    }),
  );
  const ordinary = css.split("@media (forced-colors:active){")[0]!;
  const root = ".lf_button_default_root";
  expect(ordinary).toContain(`${root}::placeholder{color:var(--lf-c-text_muted);opacity:1}`);
  expect(ordinary).toContain(
    `${root}:where([data-hovered]):where(:not(:disabled,[data-disabled],[aria-disabled=true])):where(:not(${root}:is(:disabled,[data-disabled],[aria-disabled=true]) *))::placeholder{color:color-mix(in oklab, var(--lf-c-text_primary) 50%, transparent);opacity:1}`,
  );
  expect(ordinary).toContain(
    `${root}:where(:disabled,[data-disabled],[aria-disabled=true])::placeholder{color:transparent;opacity:1}`,
  );
  expect(ordinary).toContain("@media (hover:hover)");
  // A state that only repeats the rest placeholder gets no rule.
  expect(ordinary.match(/\[data-selected\][^{]*::placeholder/g)).toBeNull();
});

test("native_parts_resolve_alpha_and_recover_reduced_transparency", () => {
  const css = sheet(
    withRecipes({
      "button.default.root.rest": {
        scrollbarThumbColor: { role: "surface.scrollbar", alpha: 0 },
        scrollbarTrackColor: { role: "surface.well", alpha: "opacity.disabled" },
        placeholderColor: { role: "text.muted", alpha: 0 },
      },
      "button.default.root.hover": { placeholderColor: { role: "text.primary", alpha: 0.5 } },
    }),
  );
  const reduced = between(css, "@media (prefers-reduced-transparency:reduce){", "@media (forced-colors:active){");
  expect(reduced).toContain("scrollbar-color:var(--lf-c-surface_scrollbar) var(--lf-c-surface_well)");
  expect(reduced).toContain("::placeholder{color:var(--lf-c-text_muted);opacity:1}");
  expect(reduced).toContain("::placeholder{color:var(--lf-c-text_primary);opacity:1}");
  expect(reduced).not.toContain("color-mix");
  expect(css).toContain("color-mix(in oklab, var(--lf-c-surface_scrollbar) 0%, transparent)");
});

test("attribute_recovers_alpha_modifiers_like_the_media_query", () => {
  const px = { value: 1, unit: "px" } as const;
  const css = sheet(
    withRecipes({
      "button.default.root.rest": {
        backgroundColor: { role: "surface.base", alpha: 0 },
        borderColor: { role: "border.hairline", alpha: 0 },
        textColor: { role: "text.primary", alpha: 0 },
        shadow: [{ color: { role: "surface.base", alpha: 0.25 }, offsetX: px, offsetY: px, blur: px, spread: px }],
      },
      "button.default.root.hover": { borderColor: { role: "border.hairline", alpha: 0.5 } },
      "button.default.label.rest": { placeholderColor: { role: "text.muted", alpha: 0 } },
    }),
  );
  const scope = ':where([data-lf-ds="certified@1.0.0"])';
  const attribute = ':where([data-lf-ds="certified@1.0.0"][data-lf-transparency=reduced])';
  const media = blockBody(css, "@media (prefers-reduced-transparency:reduce){");
  expect(media).toContain("border-color:var(--lf-c-border_hairline)");
  expect(media).toContain("color:var(--lf-c-text_primary)");
  expect(media).toContain("box-shadow:1px 1px 1px 1px var(--lf-c-surface_base)");
  expect(media).toContain("::placeholder{color:var(--lf-c-text_muted);opacity:1}");
  expect(media).not.toContain("color-mix(in oklab");
  // The attribute must recover exactly the media query's rules, not a second, partial set.
  expect(css).toContain(media.replaceAll(scope, attribute));
  // A system without alpha modifiers gains no attribute rules.
  const plain = Object.fromEntries(Object.keys(systems[0]!.recipes ?? {}).map((key) => [key, {}]));
  expect(sheet({ ...systems[0]!, recipes: plain })).not.toContain("data-lf-transparency");
});

test("native_parts_no_system_colour_outside_forced_block", () => {
  const css = sheet(
    withRecipes({
      "button.default.root.rest": {
        scrollbarThumbColor: "surface.scrollbar",
        scrollbarTrackColor: "none",
        placeholderColor: "text.muted",
      },
      "button.default.label.hover": { placeholderColor: "text.muted" },
    }),
  );
  const [ordinary, forced] = [
    css.split("@media (forced-colors:active){")[0]!,
    css.split("@media (forced-colors:active){")[1]!,
  ];
  expect(ordinary).not.toMatch(/GrayText|CanvasText|Highlight|\bauto\b/);
  expect(ordinary.replaceAll("transparent", "")).not.toMatch(/#[0-9a-f]{3,8}\b|(?:oklch|rgb|hsl)\(/i);
  expect(forced).toContain(".lf_button_default_root{scrollbar-color:auto}");
  expect(forced).toContain(".lf_button_default_root::placeholder{color:GrayText;opacity:1}");
  // The placeholder restore also covers a slot that sets it only in a state.
  expect(forced).toContain(".lf_button_default_label::placeholder{color:GrayText;opacity:1}");
  expect(forced).not.toContain("scrollbar-color:var");
});

test("system_without_motion_projects_identical_css", () => {
  // Neither proof system sets `motion`; a variant that sets `none` adds nothing either.
  for (const [i, name] of ["certified", "rack"].entries()) {
    const system = systems[i]!;
    for (const input of [
      system,
      {
        ...system,
        recipes: {
          ...system.recipes,
          "button.primary.root.rest": { ...system.recipes["button.primary.root.rest"], motion: "none" as const },
        },
      },
    ]) {
      const css = sheet(input);
      expect({ bytes: css.length, sha256: createHash("sha256").update(css).digest("hex") }).toEqual(baseline[name]!);
      for (const marker of ["--lf-m", "--lf-motion", "data-lf-motion", "data-lf-exiting", "@property"])
        expect(css).not.toContain(marker);
    }
  }
});

test("motion_projects_marker_enter_and_exit_rules", () => {
  const base = systems[0]!;
  const id = `${base.id}@${base.version}`;
  const scope = `:where([data-lf-ds="${id}"][data-lf-motion])`;
  const recipe = (key: RecipeKey) => base.recipes[key] ?? {};
  const css = sheet({
    ...base,
    recipes: {
      ...base.recipes,
      "text.default.root.rest": {
        ...recipe("text.default.root.rest"),
        transitionDuration: "motion.fast",
        motion: "fade-move",
      },
      "button.default.root.rest": {
        ...recipe("button.default.root.rest"),
        transitionDuration: "motion.fast",
        motion: "move",
      },
    },
  });
  const lines = css.split("\n");
  expect(lines[0]).toBe('@property --lf-m{syntax:"*";inherits:false}');
  // Shadow mode registers the same list with `CSS.registerProperty`, so the two cannot drift (spec §6.4).
  expect(registeredProperties).toEqual([{ name: "--lf-m", syntax: "*", inherits: false }]);
  expect(lines[1]).toEndWith(";--lf-motion:1}");
  const text = `.${slotClass("text", "default", "root")}`;
  const button = `.${slotClass("button", "default", "root")}`;
  expect(css).toContain(`@starting-style{${scope} ${text}:where(:not([data-lf-stay],[data-lf-stay] *)){opacity:0}}`);
  expect(css).toContain(`${scope} ${text}:where([data-lf-exiting]){opacity:0}`);
  // `move` alone needs no rule beyond its marker: `translate` is already a transitioned property.
  expect(css).not.toContain(`${scope} ${button}`);
  expect(css).toMatch(
    new RegExp(`${button.replace(".", "\\.")}\\{[^}]*--lf-m:move;transition-property:[^}]*translate`),
  );
  // The enter and exit rules follow every state rule, so they win at equal specificity.
  const lastState = css.lastIndexOf(`${text}:where(`);
  expect(css.indexOf(`@starting-style{${scope}`)).toBeGreaterThan(css.indexOf(`${text}{`));
  expect(css.indexOf(`${text}:where([data-lf-exiting])`)).toBeGreaterThanOrEqual(lastState);
});

const denseCatalog: Catalog = {
  ...catalog,
  vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact", "dense"] },
};

test("a_system_without_densities_projects_the_same_bytes", () => {
  for (const system of systems) {
    const plain = sheet(system, catalog);
    const withCatalogDensities = sheet(system, denseCatalog);
    expect(withCatalogDensities).toBe(plain);
    expect(withCatalogDensities).not.toContain("data-lf-density");
  }
});

test("uncovered_density_falls_back_to_the_default", () => {
  const base = systems[0]!;
  const system: DesignSystem = {
    ...base,
    densities: {
      compact: {
        values: { "space.2": { kind: "spacing", value: { value: 2, unit: "px" } } },
      },
    },
  };
  const css = sheet(system, denseCatalog);
  expect(css).toContain(':where([data-lf-ds="certified@1.0.0"][data-lf-density="compact"]){--lf-v-space_2:2px}');
  expect(css).not.toContain('data-lf-density="dense"');
  expect(css).not.toContain('data-lf-density="comfortable"');
  // Unchanged tokens are not re-emitted in the density variable block.
  const densityBlock = css
    .split("\n")
    .find((line) => line.startsWith(':where([data-lf-ds="certified@1.0.0"][data-lf-density="compact"]){'));
  expect(densityBlock).toBe(':where([data-lf-ds="certified@1.0.0"][data-lf-density="compact"]){--lf-v-space_2:2px}');
});

test("density_recipe_overlay_survives_a_state_rule", () => {
  const base = systems[0]!;
  const system: DesignSystem = {
    ...base,
    recipes: {
      ...base.recipes,
      "button.primary.root.rest": {
        ...base.recipes["button.primary.root.rest"],
        paddingY: { value: 10, unit: "px" },
        backgroundColor: "surface.base",
      },
      "button.primary.root.hover": {
        backgroundColor: "surface.hover",
      },
    },
    densities: {
      compact: {
        recipes: {
          "button.primary.root.rest": { paddingY: { value: 4, unit: "px" } },
        },
      },
    },
  };
  const css = sheet(system, denseCatalog);
  const cls = `.${slotClass("button", "primary", "root")}`;
  const defaultScope = ':where([data-lf-ds="certified@1.0.0"])';
  const compactScope = ':where([data-lf-ds="certified@1.0.0"][data-lf-density="compact"])';
  const restDefault = css.indexOf(`${defaultScope} ${cls}{`);
  const restCompact = css.indexOf(`${compactScope} ${cls}{`);
  const hoverDefault = css.indexOf(`${defaultScope} ${cls}:where([data-hovered])`);
  const hoverCompact = css.indexOf(`${compactScope} ${cls}:where([data-hovered])`);
  const nativeHoverDefault = css.indexOf(`@media (hover:hover){${defaultScope} ${cls}:where(:hover)`);
  const nativeHoverCompact = css.indexOf(`@media (hover:hover){${compactScope} ${cls}:where(:hover)`);
  expect(restDefault).toBeGreaterThan(-1);
  expect(restCompact).toBeGreaterThan(restDefault);
  expect(hoverDefault).toBeGreaterThan(restCompact);
  expect(hoverCompact).toBeGreaterThan(hoverDefault);
  expect(nativeHoverCompact).toBeGreaterThan(nativeHoverDefault);
  // Both hover rules under compact carry compact's 4px block padding, not the default 10px.
  const compactHoverLine = css
    .split("\n")
    .find((line) => line.startsWith(`${compactScope} ${cls}:where([data-hovered])`));
  expect(compactHoverLine).toContain("padding-block:4px");
  expect(compactHoverLine).toContain("background-color:var(--lf-c-surface_hover)");
  const compactNativeLine = css
    .split("\n")
    .find((line) => line.startsWith(`@media (hover:hover){${compactScope} ${cls}:where(:hover)`));
  expect(compactNativeLine).toContain("padding-block:4px");
  // Deterministic regardless of object key order.
  expect(sheet(system, denseCatalog)).toBe(css);
  // Density adds no class beyond the existing slot classes.
  expect(css).not.toContain("lf_button_primary__compact");
});

test("gradient_is_dropped_in_forced_colours", () => {
  const base = systems[0]!;
  const gradient = {
    type: "linear" as const,
    angle: 135,
    stops: [
      { color: "surface.base", at: 0 },
      { color: { role: "accent.primary", alpha: 0.2 }, at: 100 },
    ],
  };
  const system: DesignSystem = {
    ...base,
    recipes: {
      ...base.recipes,
      "button.primary.root.rest": {
        ...base.recipes["button.primary.root.rest"],
        backgroundColor: "surface.base",
        backgroundGradient: gradient,
      },
      "button.default.root.hover": {
        ...base.recipes["button.default.root.hover"],
        backgroundGradient: gradient,
      },
    },
  };
  const css = sheet(system);
  const scope = ':where([data-lf-ds="certified@1.0.0"])';
  const primary = `.${slotClass("button", "primary", "root")}`;
  const def = `.${slotClass("button", "default", "root")}`;
  expect(css).toContain(`${scope} ${primary}{background-color:var(--lf-c-surface_base);`);
  expect(css).toContain(
    "background-image:linear-gradient(135deg,var(--lf-c-surface_base) 0%,color-mix(in oklab, var(--lf-c-accent_primary) 20%, transparent) 100%)",
  );
  // Reduced transparency recovers gradient stop alpha modifiers to unmodified role references.
  const reduced = css
    .split("@media (prefers-reduced-transparency:reduce){")[1]
    ?.split("@media (forced-colors:active){")[0];
  expect(reduced).toContain(
    "background-image:linear-gradient(135deg,var(--lf-c-surface_base) 0%,var(--lf-c-accent_primary) 100%)",
  );
  // Under forced-colors: active, background-image is dropped for slots with a gradient (in rest or state) while keeping backgroundColor.
  const forced = css.split("@media (forced-colors:active){")[1] ?? "";
  expect(forced).toContain(`${scope} ${primary}{background-image:none}`);
  expect(forced).toContain(`${scope} ${def}{background-image:none}`);
  expect(forced).not.toContain(`${scope} ${primary}{background-color:`);
});

test("alternate_orders_after_rest_and_scopes_non_root_slots_through_root", () => {
  const base = systems[0]!;
  const system: DesignSystem = {
    ...base,
    recipes: {
      ...base.recipes,
      "button.primary.root.alternate": { backgroundColor: "surface.hover" },
      "button.primary.label.alternate": { textColor: "text.muted" },
      "button.primary.root.hover": { backgroundColor: "surface.module" },
    },
  };
  const css = sheet(system);
  const scope = ':where([data-lf-ds="certified@1.0.0"])';
  const root = `.${slotClass("button", "primary", "root")}`;
  const label = `.${slotClass("button", "primary", "label")}`;
  const restAt = css.indexOf(`${scope} ${root}{`);
  const altRootAt = css.indexOf(`${scope} ${root}:where(:nth-child(even)){`);
  const altLabelAt = css.indexOf(`${scope} :where(${root}:is(:nth-child(even))) ${label}{`);
  const hoverAt = css.indexOf(`${scope} ${root}:where([data-hovered])`);
  expect(restAt).toBeGreaterThan(-1);
  expect(altRootAt).toBeGreaterThan(restAt);
  expect(altLabelAt).toBeGreaterThan(restAt);
  expect(hoverAt).toBeGreaterThan(altRootAt);
  // A non-root slot never selects on its own `:nth-child(even)` position (design Z.2).
  expect(css).not.toContain(`${label}:where(:nth-child(even))`);
  // `alternate` adds no forced-colours Highlight outline.
  const forced = css.split("@media (forced-colors:active){")[1] ?? "";
  expect(forced).not.toContain(":nth-child(even)");
});

test("unused_motion_emits_no_keyframes", () => {
  const base = systems[0]!;
  const baseline = sheet(base);
  const pulse = {
    keyframes: [
      { at: 0, opacity: 0.4, translateX: { value: -4, unit: "px" as const } },
      { at: 50, opacity: 1, scale: 1.05, rotate: 90 },
      { at: 100, opacity: 0.4, translateY: { value: 4, unit: "px" as const }, rotate: 180 },
    ],
    duration: "motion.fast",
    easing: "expo-out",
    iterations: "infinite" as const,
  };
  const spin = {
    keyframes: [
      { at: 0, rotate: 0 },
      { at: 100, rotate: 360 },
    ],
    duration: { value: 600, unit: "ms" as const },
    easing: [0, 0, 1, 1] as const,
    iterations: 2,
  };
  // Declaring motions without referencing any in recipes keeps output byte-identical (rule 5, K.5–K.6).
  const unused: DesignSystem = {
    ...base,
    motions: { pulse, spin },
  };
  expect(sheet(unused)).toBe(baseline);
  expect(sheet(unused)).not.toContain("@keyframes");
  expect(sheet(unused)).not.toContain("animation:none !important");

  // Using one of two motions emits only that one `@keyframes` rule and the scoped reduced-motion guard.
  const oneUsed: DesignSystem = {
    ...unused,
    recipes: {
      ...base.recipes,
      "button.primary.root.pending": { animation: "pulse" },
    },
  };
  const cssOne = sheet(oneUsed);
  const kfMatches = [...cssOne.matchAll(/@keyframes (lf_k_[0-9a-f]{8}_\d+)\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)];
  expect(kfMatches).toHaveLength(1);
  const generatedName = kfMatches[0]?.[1] ?? "";
  expect(generatedName).toMatch(/^lf_k_[0-9a-f]{8}_0$/);
  expect(cssOne).not.toContain("pulse");
  expect(cssOne).not.toContain("spin");
  expect(cssOne).toContain(
    `@keyframes ${generatedName}{0%{opacity:0.4;translate:-4px 0}50%{opacity:1;scale:1.05;rotate:90deg}100%{opacity:0.4;translate:0 4px;rotate:180deg}}`,
  );
  expect(cssOne).toContain(`animation:${generatedName} 150ms cubic-bezier(0.16,1,0.3,1) infinite`);
  expect(cssOne).toContain(
    '@media (prefers-reduced-motion:reduce){:where([data-lf-ds="certified@1.0.0"]) *{animation:none !important}}',
  );
  // Base sheet stays unchanged (K.6).
  const baseSheet = baseCss(catalog);
  expect(baseSheet.ok).toBe(true);
  if (baseSheet.ok) expect(baseSheet.value).not.toContain("animation:none");

  // Two used motions get sorted indices 0 (`pulse`) and 1 (`spin`), and a different version gets a different digest.
  const twoUsed: DesignSystem = {
    ...oneUsed,
    recipes: {
      ...oneUsed.recipes,
      "button.primary.label.pending": { animation: "spin" },
    },
  };
  const cssTwo = sheet(twoUsed);
  expect(cssTwo.match(/@keyframes lf_k_/g)).toHaveLength(2);
  expect(cssTwo).toContain(`@keyframes ${generatedName}{`);
  const secondName = generatedName.replace(/_0$/, "_1");
  expect(cssTwo).toContain(`@keyframes ${secondName}{0%{rotate:0deg}100%{rotate:360deg}}`);
  expect(cssTwo).toContain(`animation:${secondName} 600ms cubic-bezier(0,0,1,1) 2`);

  const otherVersion = sheet({ ...oneUsed, version: "2.0.0" });
  const otherName = /@keyframes (lf_k_[0-9a-f]{8}_0)\{/.exec(otherVersion)?.[1];
  expect(otherName).toBeDefined();
  expect(otherName).not.toBe(generatedName);

  // `extends`: child's motion overrides parent's motion by name (K.3).
  const childResult = designSystemCss(
    {
      ...oneUsed,
      id: "certified-child",
      extends: oneUsed.id,
      motions: {
        pulse: {
          keyframes: [
            { at: 0, opacity: 0.2 },
            { at: 100, opacity: 0.9 },
          ],
          duration: { value: 250, unit: "ms" },
          easing: [0.4, 0, 0.2, 1],
          iterations: 3,
        },
      },
    },
    { catalog, registry: { [oneUsed.id]: oneUsed } },
  );
  expect(childResult.ok).toBe(true);
  if (childResult.ok) {
    expect(childResult.value).toContain("0%{opacity:0.2}100%{opacity:0.9}");
    expect(childResult.value).toContain("250ms cubic-bezier(0.4,0,0.2,1) 3");
  }

  // Density overlay overriding a referenced duration re-projects the `animation` declaration under `[data-lf-density]`.
  const densityCatalog: Catalog = {
    ...catalog,
    vocabulary: { ...catalog.vocabulary, densities: ["comfortable", "compact"] },
  };
  const withDensity = designSystemCss(
    {
      ...oneUsed,
      densities: {
        compact: {
          values: { "motion.fast": { kind: "motion-duration", value: { value: 80, unit: "ms" } } },
        },
      },
    },
    { catalog: densityCatalog, registry: {} },
  );
  expect(withDensity.ok).toBe(true);
  if (withDensity.ok) {
    expect(withDensity.value).toContain(`animation:${generatedName} 150ms cubic-bezier(0.16,1,0.3,1) infinite`);
    expect(withDensity.value).toContain(`:where([data-lf-ds="certified@1.0.0"][data-lf-density="compact"])`);
    expect(withDensity.value).toContain(`animation:${generatedName} 80ms cubic-bezier(0.16,1,0.3,1) infinite`);
  }
});

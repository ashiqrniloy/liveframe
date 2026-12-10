import { baseCss, designSystemCss, extensionVar, slotClass, themeCss } from "../css/index.ts";
import { nestedRules } from "../css/scope.ts";
import { variantKeys } from "../formats/axes.ts";
import { prepareDesignSystem } from "../formats/design-system.ts";
import {
  auditContrast,
  type ContrastFinding,
  type DesignSystem,
  type Result,
  resolveRecipes,
  validateCatalog,
  validateDesignSystem,
  validateTheme,
} from "../index.ts";
import { cascadeRecipes } from "../resolve.ts";
import { type ConformanceCase, check } from "./case.ts";

/** One audit finding as a test-runner message: the recipe, the pair, the ratio and the threshold. */
function finding({ key, stop, foreground, background, ratio, minimum }: ContrastFinding): string {
  const where = stop === undefined ? key : `${key} (stop ${stop})`;
  return minimum === undefined || ratio === undefined
    ? `${where}: ${foreground} has no resolvable background`
    : `${where}: ${foreground} on ${background ?? "unresolved"} is ${ratio}, expected ${minimum}`;
}

// CSS named and system colours; keywords such as currentColor and transparent introduce no colour.
const colourNames = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
    "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet " +
    "deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon " +
    "lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred " +
    "midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen " +
    "accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext field fieldtext graytext highlight highlighttext linktext mark marktext selecteditem selecteditemtext visitedtext " +
    "activeborder activecaption appworkspace background buttonhighlight buttonshadow captiontext inactiveborder inactivecaption inactivecaptiontext infobackground infotext menu menutext scrollbar threeddarkshadow threedface threedhighlight threedlightshadow threedshadow window windowframe windowtext"
  ).split(" "),
);

function sheetColours(sheet: string): string[] {
  const css = sheet
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\\([\da-f]{1,6}\s?|[^\r\n\f])/gi, (_, escaped: string) =>
      /^[\da-f]/i.test(escaped)
        ? String.fromCodePoint(Math.min(Number.parseInt(escaped, 16) || 0xfffd, 0x10ffff))
        : escaped,
    )
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)/gi, "");
  const failures: string[] = [];
  // shortcut: this scans supplied declarations, not @import targets; pass every app sheet's contents.
  for (const match of css.matchAll(/(?:^|[;{}])\s*([\w-]+)\s*:\s*([^;{}]*)/g)) {
    const property = (match[1] ?? "").toLowerCase();
    const value = (match[2] ?? "").replace(/--[\w-]+/g, "");
    const bearing =
      /(?:-color$|-filter$)|^(?:--|color$|background|border|outline|fill$|stroke|box-shadow$|text-shadow$|text-decoration|text-emphasis|caret|accent|scrollbar|column-rule|flood|lighting|stop|filter$|-webkit-text-(?:fill|stroke))/.test(
        property,
      );
    if (
      /(?:#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\s*\()/i.test(value) ||
      (bearing && (value.toLowerCase().match(/[a-z][\w-]*/g) ?? []).some((word) => colourNames.has(word)))
    )
      failures.push(`${property}: ${match[2]?.trim()}`);
  }
  return failures;
}

/** Check installed app styles and optional structural sheets without a test-runner dependency. */
export function designSystemSuite({
  catalog,
  themes,
  designSystems,
  sheets,
  contrast,
}: {
  readonly catalog: unknown;
  readonly themes: readonly unknown[];
  readonly designSystems: readonly unknown[];
  readonly sheets?: readonly string[];
  /** Opt in to the recipe-derived contrast audit; thresholds default to WCAG 2.2's 4.5, 3 and 3. */
  readonly contrast?:
    | true
    | { readonly minimums?: { readonly text?: number; readonly largeText?: number; readonly nonText?: number } };
}): ConformanceCase[] {
  function value<T>(result: Result<T>, rule: string, spec: string): T {
    check(result.ok, rule, spec, result.ok ? [] : result.errors);
    return result.value;
  }
  function context(rule: string) {
    const installed = value(validateCatalog(catalog), rule, "§5");
    const registry: Record<string, DesignSystem> = Object.create(null);
    for (const system of designSystems)
      if (typeof system === "object" && system !== null && "id" in system && typeof system.id === "string")
        registry[system.id] = system as DesignSystem;
    return { catalog: installed, registry };
  }
  const cases: ConformanceCase[] = [
    {
      name: "every_theme_installs",
      async run() {
        const rule = "every_theme_installs";
        const { catalog } = context(rule);
        for (const theme of themes) value(validateTheme(theme, catalog.vocabulary), rule, "§6.1");
      },
    },
    {
      name: "every_design_system_installs",
      async run() {
        const rule = "every_design_system_installs";
        const options = context(rule);
        for (const system of designSystems) value(validateDesignSystem(system, options), rule, "§6.2");
      },
    },
    {
      name: "every_theme_and_design_system_projects",
      async run() {
        const rule = "every_theme_and_design_system_projects";
        const options = context(rule);
        value(baseCss(options.catalog), rule, "§6.4");
        const installedThemes = themes.map((theme) =>
          value(validateTheme(theme, options.catalog.vocabulary), rule, "§6.1"),
        );
        const installedSystems = designSystems.map((system) =>
          value(validateDesignSystem(system, options), rule, "§6.2"),
        );
        for (const theme of installedThemes) {
          value(themeCss(theme, options.catalog), rule, "§6.4");
          for (const system of installedSystems) {
            const css = value(designSystemCss(system, options), rule, "§6.4");
            // An extension a design system sets reaches the sheet as `--lf-p-<name>` (§6.4).
            const set = new Set([
              ...Object.values(resolveRecipes(system, options)).flatMap((recipe) =>
                Object.keys(recipe?.extensions ?? {}),
              ),
              ...Object.values(system.densities ?? {}).flatMap((overlay) =>
                Object.values(overlay.recipes ?? {}).flatMap((recipe) => Object.keys(recipe?.extensions ?? {})),
              ),
            ]);
            check(
              [...set].every((name) => css.includes(`${extensionVar(name)}:`)),
              rule,
              "§6.4",
              [...set]
                .filter((name) => !css.includes(`${extensionVar(name)}:`))
                .map((name) => `${extensionVar(name)} is set but not projected`),
            );
            // Every axis combination gets its own slot classes, so no value can render unstyled (§6.4).
            const unprojected = options.catalog.definitions
              .filter((definition) => definition.axes)
              .flatMap((definition) =>
                variantKeys(definition).flatMap((variant) =>
                  definition.slots.map((slot) => slotClass(definition.kind, variant, slot)),
                ),
              )
              .filter((name) => !css.includes(`.${name}{`));
            check(
              !unprojected.length,
              rule,
              "§6.4",
              unprojected.map((name) => `.${name} is not projected`),
            );
            // Every used named motion reaches the sheet as `@keyframes lf_k_…` with a reduced-motion guard (§6.4).
            const prepared = value(prepareDesignSystem(system, options), rule, "§6.2");
            const tables = [
              cascadeRecipes(prepared, options.catalog),
              ...(options.catalog.vocabulary.densities ?? []).flatMap((name) =>
                Object.hasOwn(prepared.densities, name) && prepared.densities[name]
                  ? [cascadeRecipes(prepared.densities[name], options.catalog)]
                  : [],
              ),
            ];
            const usedMotions = new Set(
              tables.flatMap((table) =>
                Object.values(table).flatMap((recipe) => (recipe?.animation === undefined ? [] : [recipe.animation])),
              ),
            );
            const keyframeCount = (css.match(/@keyframes lf_k_/g) ?? []).length;
            check(
              keyframeCount === usedMotions.size && (!usedMotions.size || css.includes("animation:none !important")),
              rule,
              "§6.4",
              keyframeCount !== usedMotions.size
                ? [`Expected ${usedMotions.size} @keyframes rules, found ${keyframeCount}`]
                : ["Missing reduced-motion animation:none guard"],
            );
          }
        }
      },
    },
  ];
  if (contrast !== undefined)
    cases.push({
      name: "every_recipe_pair_meets_contrast",
      async run() {
        const rule = "every_recipe_pair_meets_contrast";
        const options = context(rule);
        const minimums = contrast === true ? undefined : contrast.minimums;
        for (const theme of themes) {
          const installed = value(validateTheme(theme, options.catalog.vocabulary), rule, "§6.1");
          for (const system of designSystems) {
            const audit = auditContrast({
              theme: installed,
              designSystem: system,
              catalog: options.catalog,
              registry: options.registry,
              ...(minimums === undefined ? {} : { minimums }),
            });
            check(audit.ok, rule, "§6.5", audit.ok ? [] : audit.errors);
            check(!audit.value.length, rule, "§6.5", audit.value.map(finding));
          }
        }
      },
    });
  const installed = validateCatalog(catalog);
  if (installed.ok && installed.value.definitions.some((definition) => definition.slot))
    cases.push({
      // A catalog with a slot kind nests surfaces, so its host projects the nested sheets (§6.4 rule 3).
      name: "nested_projection_isolates",
      async run() {
        const rule = "nested_projection_isolates";
        const options = context(rule);
        const projected = [
          value(baseCss(options.catalog, { nested: true }), rule, "§6.4"),
          ...designSystems.map((system) =>
            value(
              designSystemCss(value(validateDesignSystem(system, options), rule, "§6.2"), { ...options, nested: true }),
              rule,
              "§6.4",
            ),
          ),
        ];
        // No descendant rule is left for the scope builder: every one stops at a nested surface's root.
        check(
          projected.every((sheet) => nestedRules(sheet) === sheet),
          rule,
          "§6.4",
          projected.flatMap((sheet, index) =>
            nestedRules(sheet) === sheet ? [] : [`sheet ${index} has a descendant rule outside @scope`],
          ),
        );
      },
    });
  if (sheets !== undefined)
    cases.push({
      name: "app_sheets_set_no_colour",
      async run() {
        for (const [index, sheet] of sheets.entries()) {
          const failures = sheetColours(sheet);
          check(
            !failures.length,
            "app_sheets_set_no_colour",
            "§6.1",
            failures.map((declaration) => `sheets[${index}]: ${declaration}`),
          );
        }
      },
    });
  return cases;
}

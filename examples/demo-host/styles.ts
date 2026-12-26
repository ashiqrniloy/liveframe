import { baseCss, designSystemCss, structureCss, themeCss } from "@arnilo/liveframe/css";
import { catalog, designSystems, themes } from "./app.ts";
import { primitiveCss } from "./primitives/css.ts";

function valid<T>(result: { ok: true; value: T } | { ok: false; errors: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

/**
 * The sheets the pages load, in order. Each theme and design system scopes itself to the surface that names it. A layout
 * page nests surfaces in slots, so the base, structure and design-system sheets are the nested projection (spec §6.4): no
 * rule of one surface reaches a surface drawn in its slots. How each part is built comes from the catalog's `structure`
 * table; app CSS adds to it, so it loads after.
 */
export const sheets: Record<string, string> = {
  "/styles/base.css": valid(baseCss(catalog, { nested: true })),
  "/styles/structure.css": valid(structureCss(catalog, { nested: true })),
  "/styles/primitives.css": primitiveCss,
  "/styles/theme.css": themes.map((theme) => valid(themeCss(theme, catalog))).join("\n"),
  "/styles/design-system.css": designSystems
    .map((system) => valid(designSystemCss(system, { catalog, registry: {}, nested: true })))
    .join("\n"),
};

import type { Result } from "../errors.ts";
import { type Catalog, validateCatalog } from "../formats/catalog.ts";
import { extensionVar, typographyVar } from "./names.ts";
import { nestedRules } from "./scope.ts";

/**
 * Generic surface defaults; app primitives own all per-kind structure. `nested` scopes each descendant rule so it
 * stops at a surface nested in a slot (spec §6.4); without it the sheet is the one every earlier release emitted.
 */
export function baseCss(catalog: Catalog, options: { readonly nested?: boolean } = {}): Result<string> {
  const checked = validateCatalog(catalog);
  if (!checked.ok) return checked;
  const role = checked.value.vocabulary.surfaceTypography;
  const fields = {
    "font-family": "fontFamily",
    "font-size": "fontSize",
    "font-size-adjust": "fontSizeAdjust",
    "font-stretch": "fontStretch",
    "font-weight": "fontWeight",
    "letter-spacing": "letterSpacing",
    "line-height": "lineHeight",
    "text-transform": "textTransform",
  };
  const typography = Object.entries(fields)
    .map(([property, field]) => `${property}:var(${typographyVar(role, field)})`)
    .join(";");
  // The `--lf-` families the projection or a primitive reads where no sheet need set them start unset at the surface,
  // so a page's custom property never inherits in, through the light DOM or a shadow host (spec §6.4). A theme or
  // design-system sheet, coming after this one, sets its own on the same element.
  const unset = [
    "--lf-alpha",
    "--lf-motion",
    ...Object.keys(checked.value.vocabulary.extensions ?? {})
      .sort()
      .map(extensionVar),
  ]
    .map((name) => `${name}:initial`)
    .join(";");
  const sheet = [
    `:where([data-lf-ds]){${unset}}`,
    ":where([data-lf-ds]) *{box-sizing:border-box;margin:0;border:0 solid}",
    ":where([data-lf-ds]) :where(button,input,select,textarea){font:inherit}",
    `:where([data-lf-ds]).lf_surface{${typography}}`,
    // A declared layer ladder stacks only inside the surface, never over host chrome (spec §6.5).
    ...(checked.value.vocabulary.layers ? [":where([data-lf-ds]).lf_surface{isolation:isolate}"] : []),
    ":where([data-lf-ds]).lf_container{container-name:lf;container-type:inline-size}",
    ":where([data-lf-portal]){position:fixed;inset:0;pointer-events:none}",
    ":where([data-lf-portal])>*{pointer-events:auto}",
    // The surface's live regions are heard, never seen (spec §11).
    ":where([data-lf-live]){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}",
    "@media (forced-colors:active){:where([data-lf-ds]) .lf_fill{outline:1px solid CanvasText;outline-offset:-1px}}",
    "@media (prefers-reduced-motion:reduce){:where([data-lf-ds]) *{transition-duration:0s !important;translate:none !important}}",
    "@media (prefers-reduced-transparency:reduce){:where([data-lf-ds]) *{--lf-alpha:1 !important;backdrop-filter:none !important}}",
    ":where([data-lf-transparency=reduced]) *{--lf-alpha:1 !important;backdrop-filter:none !important}",
    ":where([data-lf-ds][data-lf-switching]),:where([data-lf-ds][data-lf-switching]) *{transition:none !important}",
  ].join("\n");
  return { ok: true, value: options.nested ? nestedRules(sheet) : sheet };
}

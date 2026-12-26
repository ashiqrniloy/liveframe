import { baseCss, designSystemCss, structureCss, themeCss } from "@arnilo/liveframe/css";
import { catalog, catalogV2, valid } from "./catalog.ts";
import { designSystem } from "./design-system.ts";
import { themes } from "./themes.ts";

/** How each part is built, from the catalog's `structure` table. Both majors have the same table, so one sheet serves both. */
const structure = valid("structure sheet", structureCss(catalogV2));

/**
 * A copy of this catalog may add a variant or a tone to a kind whose class below reaches every variant. The sheet
 * above cannot name it, so it is built here, as it always was.
 */
const added = (cls: string, slots: RegExp) => `.${cls}:where(:not(${[...new Set(structure.match(slots))].join()}))`;
const button = added("starter-button", /\.lf_(?:button_\w+_root|upload_\w+_trigger)\b/g);
const chart = added("starter-chart", /\.lf_chart_\w+_root\b/g);
const legend = added("starter-chart-legend", /\.lf_chart_\w+_legend\b/g);

/** What the table has no word for: pointers, transforms, layers, table layout, and parts that are not slots. */
const rest = `
${button}{display:inline-flex;align-items:center;justify-content:center;min-height:2.25rem}
${chart}{display:flex;flex-direction:column;height:16rem}
${legend}{display:flex;flex-wrap:wrap}
.starter-button{cursor:pointer;box-shadow:inset 0 1px 0 var(--lf-p-sheen,transparent)}
.starter-button[data-disabled]{cursor:default}
.lf_heading_default_root,.lf_dialog_default_title{margin:0}
.lf_checkbox_default_indicator{line-height:1}
.lf_switch_default_track{padding:2px;box-sizing:border-box}
.lf_switch_default_thumb{width:calc(1.2em - 6px);height:calc(1.2em - 6px)}
[data-selected] .lf_switch_default_thumb{transform:translateX(1em)}
.lf_menu_default_trigger,.lf_popover_default_trigger,.lf_dialog_default_close{cursor:pointer}
.lf_menuItem_default_root,.lf_select_default_option{cursor:default;outline:none}
.lf_tab_default_root{cursor:pointer}
.starter-link{text-decoration:underline;text-underline-offset:0.15em}
.lf_box_callout_root{grid-template-columns:3px minmax(0,1fr)}
.lf_box_default_rail,.lf_box_plate_rail,.lf_box_rule_rail{display:none}
.lf_disclosure_default_summary{cursor:pointer}
.lf_radioGroup_default_root[data-orientation=horizontal]{flex-direction:row;flex-wrap:wrap;align-items:center}
.lf_radio_default_root{cursor:pointer}
.lf_radio_default_indicator{box-sizing:border-box}
.lf_slider_default_track{margin-block:0.6rem}
.lf_slider_default_thumb{transform:translate(-50%,-50%);box-sizing:border-box;cursor:grab}
.lf_dateField_default_input{box-sizing:border-box}
.lf_dateField_default_segment{padding-inline:0.1em;font-variant-numeric:tabular-nums}
.lf_richText_default_paragraph,.lf_richText_default_heading,.lf_richText_default_list{margin:0}
.lf_richText_default_link{text-decoration:underline;text-underline-offset:0.15em}
.starter-chart-area{flex:1;min-height:0;display:grid;grid-template-columns:auto 1fr;grid-template-rows:1fr auto;column-gap:0.5rem}
.starter-chart-ticks{position:relative;min-width:2ch;text-align:end}
.starter-chart-ticks>span{position:absolute;inset-inline-end:0;transform:translateY(-50%);line-height:1}
.starter-chart-labels{grid-column:2;display:flex}
.starter-chart-labels>span{flex:1 1 0;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.starter-chart-legend{list-style:none;padding:0;margin:0}
.starter-chart-legend>li{display:inline-flex;align-items:center;gap:0.35em}
.starter-swatch{display:inline-block;width:0.75em;height:0.75em;background:currentColor}
.lf_table_default_root{border-collapse:collapse}
.lf_tableCell_default_root{vertical-align:top}
.lf_dataTable_default_viewport{overflow-anchor:none}
.lf_dataTable_default_viewport table{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed}
.lf_dataTable_default_column{z-index:2}
.lf_dataTable_default_cell{outline:none}
.lf_dataTable_default_row{outline:none;cursor:default}
[data-pinned] .lf_dataTable_default_column:first-child{inset-inline-start:0;z-index:3}
[data-pinned] .lf_dataTable_default_cell:first-child{position:sticky;inset-inline-start:0;z-index:1;background-color:inherit}
.starter-data-column{display:flex;align-items:center;gap:0.35em;min-width:0}
.starter-data-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.lf_dataTable_default_resizer{align-self:stretch;cursor:col-resize;touch-action:none}
.lf_dataTable_default_check{line-height:1}
.lf_dataTable_default_status:empty{display:none}
.lf_upload_default_root{margin:0;padding:0;border:0}
.lf_upload_default_status:empty{display:none}
.starter-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
`;

/**
 * Trusted app CSS: everything a page needs besides the library's own sheets. The design system's recipes own the look
 * (spec §6.2). It names no colour: the one paint it reads is the `sheen` extension, with a transparent fallback.
 */
export const primitiveCss = `${structure}\n${rest}`;

/**
 * The sheets a page loads, in order: base, primitive structure, then one theme sheet and one design-system sheet.
 * Each theme and design system scopes itself to the surface that names it, so all three themes load at once and a
 * switch is an attribute change.
 */
export function styles(): {
  readonly base: string;
  readonly primitives: string;
  readonly themes: string;
  readonly designSystem: string;
} {
  return {
    base: valid("base sheet", baseCss(catalog)),
    primitives: primitiveCss,
    themes: themes.map((theme) => valid(`${theme.id} sheet`, themeCss(theme, catalog))).join("\n"),
    designSystem: valid("design-system sheet", designSystemCss(designSystem, { catalog, registry: {} })),
  };
}

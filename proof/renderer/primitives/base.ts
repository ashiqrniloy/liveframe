import { valueVar } from "@arnilo/liveframe/css";

/**
 * What the catalog's `structure` table has no word for, loaded after its sheet: a pointer's shape, a transform, a track
 * that may be narrower than its longest word, and a margin on an open element's own summary only.
 */
export const primitiveCss = `
.lf_box_callout_root{grid-template-columns:1px minmax(0,1fr)}
[data-selected] .lf_switch_default_thumb{transform:translateX(100%)}
.lf_disclosure_default_summary{cursor:pointer}
[open] > .lf_disclosure_default_summary{margin-bottom:var(${valueVar("space.1")})}
`;

import type { Structure } from "@arnilo/liveframe";

/**
 * How each part of the proof's kinds is built (spec §5). Recipes own the look; `primitiveCss` keeps the few
 * declarations the table has no word for. Entries that restate what a browser does by itself (a trigger that hugs,
 * text that flows) change nothing here: they tell a renderer without CSS.
 */
export const structure: Structure = {
  "box.plate.root.rest": { arrange: "grid", minWidth: "0px" },
  "box.callout.root.rest": { arrange: "grid", rows: ["fit"] },
  "box.*.rail.rest": { arrange: "flow", width: "1px" },
  "stack.*.root.rest": { arrange: "column" },
  "inline.*.root.rest": { arrange: "row", align: "center" },
  "grid.*.root.rest": { arrange: "grid", rows: ["fit"] },
  "scroll.*.viewport.rest": { overflow: "scroll", maxHeight: "100%" },
  "text.*.root.rest": { arrange: "text" },
  "heading.*.root.rest": { balance: true },
  "icon.*.root.rest": { arrange: "row", hug: true, shrink: 0, width: "1rem", height: "1rem" },
  "button.default.root.rest": { arrange: "row", hug: true, align: "center", justify: "center", minHeight: "1.9rem" },
  "button.primary.root.rest": { arrange: "row", hug: true, align: "center", justify: "center", minHeight: "2.25rem" },
  "button.danger.root.rest": { arrange: "row", hug: true, align: "center", justify: "center", minHeight: "2.25rem" },
  "button.ghost.root.rest": { arrange: "flow", hug: true, textAlign: "start" },
  "textField.*.root.rest": { arrange: "column" },
  "select.*.root.rest": { arrange: "column" },
  "select.*.trigger.rest": { arrange: "flow", textAlign: "center" },
  "checkbox.*.root.rest": { arrange: "row", hug: true, align: "center" },
  "checkbox.*.indicator.rest": { arrange: "flow", hug: true, width: "1em", height: "1em" },
  "switch.*.root.rest": { arrange: "row", hug: true, align: "center" },
  "switch.*.track.rest": { arrange: "row", hug: true, width: "2em", height: "1em" },
  "switch.*.thumb.rest": { width: "1em", height: "1em" },
  "menu.*.trigger.rest": { arrange: "flow", hug: true },
  "popover.*.trigger.rest": { arrange: "flow", hug: true },
  "dialog.*.backdrop.rest": { cover: true, arrange: "row", align: "center", justify: "center" },
  "dialog.*.content.rest": { maxWidth: "90vw", maxHeight: "90vh", overflow: "scroll" },
  "dialog.*.title.rest": { balance: true },
  "dialog.*.close.rest": { arrange: "flow", hug: true },
  "tooltip.*.trigger.rest": { arrange: "row", hug: true },
  "tabs.*.list.rest": { arrange: "row", wrap: "wrap", align: "center" },
  "tab.*.root.rest": { arrange: "row", hug: true, align: "center", minHeight: "2.25rem" },
  "disclosure.*.summary.rest": { width: "fit", minHeight: "2rem" },
};

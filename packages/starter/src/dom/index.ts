import type { DomImplementation } from "@arnilo/liveframe/dom";
import { domContent, domContentV2Entries } from "./content.ts";
import { domControls, domControlsV2Entries } from "./controls.ts";
import { domCollections } from "./collections.ts";
import { domLayout } from "./layout.ts";
import { domOverlays, domOverlaysV2Entries } from "./overlays.ts";

export { catalog, catalogV2 } from "../catalog.ts";
export { designSystem } from "../design-system.ts";
export { primitiveCss, styles } from "../styles.ts";
export { themes } from "../themes.ts";

/** One framework-free DOM implementation for every primitive of `starter.ui@1`. */
export const domImplementations: DomImplementation[] = [
  ...domLayout,
  ...domContent,
  ...domControls,
  ...domOverlays,
  ...domCollections,
];

/** `starter.ui@1`'s DOM implementations whose definitions `starter.ui@2` narrows, each with its `@2` binding. */
const narrowed = new Map<DomImplementation, DomImplementation>([
  ...domContentV2Entries,
  ...domControlsV2Entries,
  ...domOverlaysV2Entries,
]);

/** The same DOM implementations bound to `starter.ui@2`: only the kinds whose definitions it narrows are rebound. */
export const domImplementationsV2: DomImplementation[] = domImplementations.map(
  (entry) => narrowed.get(entry) ?? entry,
);

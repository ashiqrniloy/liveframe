// The surface's live regions (spec §11), shared by `/react` and `/dom`. They are the portal's first children, not the
// wrapper's: a modal inerts the wrapper, and inert content is silent, so a region there would go quiet exactly
// while a dialog is open. `openOverlay` never inerts `[data-lf-live]`.
import type { AnnouncePriority, SurfaceCore } from "../surface/index.ts";

function region(document: Document, priority: AnnouncePriority): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute("data-lf-live", "");
  // React Aria's modal hides everything outside it from assistive technology except live announcers it recognises
  // by this attribute; behaviour libraries an app uses for its overlays must leave the regions audible (spec §11).
  element.setAttribute("data-live-announcer", "true");
  element.setAttribute("aria-live", priority);
  element.setAttribute("aria-atomic", "true");
  return element;
}

/**
 * Draws the polite and assertive regions into `portal` and starts `core` speaking a frame after they are drawn,
 * because a live region must exist before its text changes. Returns the function that stops and removes them.
 */
export function liveRegions(core: Pick<SurfaceCore, "speak">, portal: HTMLElement): () => void {
  const view = portal.ownerDocument.defaultView;
  const regions = {
    polite: region(portal.ownerDocument, "polite"),
    assertive: region(portal.ownerDocument, "assertive"),
  };
  portal.prepend(regions.polite, regions.assertive);
  let stop: (() => void) | undefined;
  // The second frame runs after the frame that drew the regions has been presented.
  let frame = view?.requestAnimationFrame(() => {
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      stop = core.speak((text, priority) => {
        // Text, never markup (law 2).
        regions[priority].textContent = text;
      });
    });
  });
  return () => {
    if (frame !== undefined) view?.cancelAnimationFrame(frame);
    stop?.();
    regions.polite.remove();
    regions.assertive.remove();
  };
}

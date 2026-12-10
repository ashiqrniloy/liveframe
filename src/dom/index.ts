// The plain DOM adapter (spec §11): draws a surface with no framework, over the surface core. Client-only.
export { RendererError } from "../surface/registry.ts";
export {
  childKey,
  type Describe,
  type DragNode,
  type DragSourceOptions,
  type DragStep,
  type DropTargetOptions,
  dragSource,
  dropTarget,
  type ReorderableOptions,
  type ReorderItem,
  reorderable,
} from "./drag.ts";
export {
  type DomFill,
  type DomImplementation,
  type DomItem,
  type DomNode,
  type Draw,
  type DrawHooks,
  implement,
} from "./implement.ts";
export { applePlatform, chordOf } from "./keys.ts";
export { disposeOverlays, type OverlayHandle, type OverlayOptions, openOverlay } from "./overlay.ts";
export { place } from "./place.ts";
export { createDomRenderer, type DomRenderer, type DomSurface, type MountOptions } from "./renderer.ts";

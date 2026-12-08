// The surface core (spec §11): the framework-independent half of a renderer. Host-API-free.
export type { AnnouncePriority, Speaker } from "./announce.ts";
export type { LocalState } from "./bindings.ts";
export {
  createSurfaceCore,
  type EventMeta,
  type DropTarget,
  type NodeContext,
  type SurfaceCore,
  type SurfaceCoreOptions,
  type SurfaceEvent,
  type SurfaceSnapshot,
} from "./core.ts";
export type { SurfaceFrame } from "./frame.ts";
export { ariaKeyShortcuts, type ShortcutEntry } from "./shortcuts.ts";
export type { ResourceFetcher, ResourcePage, ResourceReader, ResourceRequest } from "./page.ts";
export {
  createTransport,
  type Transport,
  type TransportOptions,
  type TransportPost,
  type TransportReport,
} from "./transport.ts";
export type { Uploader, UploadRequest } from "./upload.ts";
export type { View, ViewState } from "./view.ts";

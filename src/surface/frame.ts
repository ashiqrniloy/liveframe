import type { Manifest } from "../formats/manifest.ts";
import type { UiTree } from "../formats/tree.ts";
import type { TreePatch } from "../formats/tree-patch.ts";

/**
 * One delivery for one placement, from the host session to the client (spec §7.7, §11): the whole tree with the
 * manifest that draws it, or a patch from the revision the client accepted. `hash` is the package's. The library
 * defines no wire encoding; the app carries frames however it likes.
 */
export type SurfaceFrame = { readonly placementId: string; readonly revision: number; readonly hash: string } & (
  | { readonly tree: UiTree; readonly manifest: Manifest }
  | { readonly patch: TreePatch }
);

import { LiveframeFailure } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import type { DesignSystem } from "../formats/design-system.ts";
import type { Theme } from "../formats/theme.ts";
import type { UiNode, UiTree } from "../formats/tree.ts";
import { isVocabularyName } from "../formats/vocabulary.ts";

/** Whether each tree object seen holds a responsive style value: a tree is walked once, a copy is walked again. */
const responsiveTrees = new WeakMap<UiTree, boolean>();

/** Whether a node's own style carries a responsive value (a breakpoint record). Internal: the surface core's walk. */
export function hasResponsiveStyle(node: UiNode): boolean {
  const style = node.style;
  if (style) for (const name in style) if (isRecord(style[name])) return true;
  return false;
}

/**
 * Records the answer for a tree the surface core accepted, which it found from its per-node records, so the tree
 * is not walked here. Internal: imported by path, never exported from `/css`.
 */
export function noteResponsive(tree: UiTree, responsive: boolean): void {
  responsiveTrees.set(tree, responsive);
}

function isResponsive(tree: UiTree): boolean {
  const known = responsiveTrees.get(tree);
  if (known !== undefined) return known;
  const pending: UiNode[] = [tree.root];
  let responsive = false;
  while (pending.length) {
    const node = pending.pop() as UiNode;
    if (hasResponsiveStyle(node)) {
      responsive = true;
      break;
    }
    if (node.children) for (const child of node.children) pending.push(child);
  }
  responsiveTrees.set(tree, responsive);
  return responsive;
}

/** Scope attributes for an installed theme/system and a validated tree. */
export function surfaceAttributes({
  theme,
  designSystem,
  tree,
  transparency,
  density,
}: {
  theme: Pick<Theme, "id" | "version">;
  designSystem: Pick<DesignSystem, "id" | "version">;
  tree: UiTree;
  transparency?: "auto" | "reduced";
  density?: string;
}): {
  class: string;
  "data-lf-theme": string;
  "data-lf-ds": string;
  "data-lf-transparency"?: "reduced";
  "data-lf-density"?: string;
} {
  if (density !== undefined && !isVocabularyName(density))
    throw new LiveframeFailure([
      {
        kind: "invalid-prop",
        pointer: "/density",
        message: `Invalid density name: ${density}`,
        expected: "a vocabulary name matching ^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)*$ (at most 64 characters)",
      },
    ]);
  const responsive = isResponsive(tree);
  return {
    class: `lf_surface${responsive ? " lf_container" : ""}`,
    "data-lf-theme": `${theme.id}@${theme.version}`,
    "data-lf-ds": `${designSystem.id}@${designSystem.version}`,
    ...(transparency === "reduced" ? { "data-lf-transparency": "reduced" as const } : {}),
    ...(density !== undefined ? { "data-lf-density": density } : {}),
  };
}

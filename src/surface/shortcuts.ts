// Shortcut dispatch (spec §11): the list of shortcuts on screen and the pick of the node a chord raises. DOM-free: an
// adapter turns a `keydown` into a chord, applies its guards and calls `SurfaceCore.shortcut`.
import { ariaKeyShortcuts as ariaChord, chordText, parseChord } from "../formats/keys.ts";
import type { UiNode } from "../formats/tree.ts";

/** One shortcut of a rendered node (spec §11): the node's own value-less event its chord raises. */
export type ShortcutEntry = {
  readonly nodeId: string;
  readonly event: string;
  /** The chord, in its one spelling (spec §9). */
  readonly key: string;
  readonly scope: "surface" | "node";
  readonly label?: string;
};

/** A listed shortcut and the context that raises it. */
export type Bound<C> = { readonly entry: ShortcutEntry; readonly context: C };

export const NO_SHORTCUTS: readonly ShortcutEntry[] = Object.freeze([]);

/** A node's shortcuts as frozen entries, in the node's own order; `NO_SHORTCUTS` when it declares none. */
export function nodeShortcuts(node: UiNode): readonly ShortcutEntry[] {
  const { keys } = node;
  if (!keys) return NO_SHORTCUTS;
  return Object.freeze(
    Object.entries(keys).map(([key, { event, scope, label }]) =>
      Object.freeze({
        nodeId: node.id,
        event,
        key,
        scope: scope ?? "surface",
        ...(label === undefined ? {} : { label }),
      }),
    ),
  );
}

type Drawn<C> = { readonly keys: readonly ShortcutEntry[]; readonly items: readonly C[]; readonly fault?: unknown };

/** Every shortcut of the drawn contexts under `root`, in tree order. A faulted node draws its fallback and lists none. */
export function drawnShortcuts<C extends Drawn<C>>(root: C): Bound<C>[] {
  const found: Bound<C>[] = [];
  const visit = (context: C) => {
    if (context.fault) return;
    for (const entry of context.keys) found.push({ entry, context });
    for (const item of context.items) visit(item);
  };
  visit(root);
  return found;
}

/** The parent's key path: `root/list/a` → `root/list`. */
const parentOf = (id: string): string | undefined => {
  const slash = id.lastIndexOf("/");
  return slash > 0 ? id.slice(0, slash) : undefined;
};

/**
 * The shortcut `key` raises (spec §11): a `"node"` shortcut of the focused node or an ancestor, innermost first, else
 * the first `"surface"` shortcut in tree order. `matched` holds every node that matched at the winning step.
 */
export function pickShortcut<C>(
  bound: readonly Bound<C>[],
  key: string,
  focusedNodeId: string | undefined,
): { readonly picked: Bound<C>; readonly matched: readonly string[] } | undefined {
  const chord = parseChord(key);
  if (!chord) return undefined;
  const text = chordText(chord);
  const candidates = bound.filter(({ entry }) => entry.key === text);
  if (!candidates.length) return undefined;
  for (let id = focusedNodeId; id !== undefined; id = parentOf(id)) {
    const own = candidates.find(({ entry }) => entry.scope === "node" && entry.nodeId === id);
    if (own) return { picked: own, matched: [id] };
  }
  const surface = candidates.filter(({ entry }) => entry.scope === "surface");
  const [first] = surface;
  return first ? { picked: first, matched: surface.map(({ entry }) => entry.nodeId) } : undefined;
}

/**
 * A node's shortcuts as an `aria-keyshortcuts` value (`mod+s` is `Meta+S` on Apple platforms, `Control+S` elsewhere),
 * or undefined when it has none. Pure: the adapter says which platform it is on.
 */
export function ariaKeyShortcuts(
  keys: readonly ShortcutEntry[],
  options: { readonly apple: boolean },
): string | undefined {
  const values = keys.flatMap(({ key }) => {
    const chord = parseChord(key);
    return chord ? [ariaChord(chord, options)] : [];
  });
  return values.length ? values.join(" ") : undefined;
}

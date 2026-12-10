import type { Definition } from "../index.ts";
import type { Announce, Emit, Events, HandleProps, Props, ViewOf } from "../surface/implementation.ts";
import type { Handle } from "../schema.ts";
import type { ResourceReader } from "../surface/page.ts";
import type { Drag } from "../formats/drag.ts";
import type { DropTarget } from "../surface/core.ts";
import type { ShortcutEntry } from "../surface/shortcuts.ts";

/**
 * The app's filler for slot nodes (spec §11): the node to put in the slot `name`, usually an element the app keeps
 * per name and mounts its own nested surfaces into, or null for an empty slot.
 */
export type DomFill = (slot: { readonly name: string }) => Node | null;

/** What `draw` receives for one node: the core's context, with drawn children and the scoped portal. */
export type DomNode<D extends Definition = Definition, P = Props<D>> = {
  readonly id: string;
  readonly kind: string;
  readonly variant: string | undefined;
  /** Reference props (`refProps`) already hold the target's `domId`, not its key-path id. */
  readonly props: P;
  /**
   * A DOM id for this node's element: stable across revisions and unique per mounted surface. Put it on the
   * element `draw` returns, so another node's reference can name it.
   */
  readonly domId: string;
  readonly events: Events<D>;
  /** The one recipe class string for a declared slot; the root slot adds style-prop classes. */
  slot(name: D["slots"][number]): string;
  /** The root's inline style-prop declarations, keyed by CSS property name for `element.style.setProperty`. */
  readonly style: Readonly<Record<string, string>>;
  /** Stable for the node's id and always raising through its current context, so a listener added once stays right. */
  readonly emit: Emit<D>;
  /** Speaks a message through the surface's live region (spec §11); see `Announce`. */
  readonly announce: Announce;
  /**
   * The node's shortcuts (spec §11): for `aria-keyshortcuts` (`ariaKeyShortcuts(keys, { apple: applePlatform() })`)
   * or a hint. The surface dispatches them; put `domId` on the focusable element so a shortcut can find it.
   */
  readonly keys: readonly ShortcutEntry[];
  /** The payload the node offers as a drag source (spec §11); undefined when it declares none. */
  readonly drag: Drag | undefined;
  /** The node's drop target (spec §11): the drop event, the accepted types and what rendered sources offer now. */
  readonly drop: DropTarget | undefined;
  /**
   * The reader for a handle prop (spec §11): `read({ cursor, limit })` asks the app's fetcher for a page and resolves
   * only with rows that fit the resource's declared `row`; no read raises an intent. The same reader is returned while
   * the node's handle is unchanged. Any other prop throws `RendererError`.
   */
  readonly resource: (prop: HandleProps<D["props"]["properties"]>) => ResourceReader;
  /**
   * The node's view state (spec §11), when its kind declares `viewState`: `value` is what the app stored for this node
   * once it fits; `set(next)` validates a whole value, redraws only this node and hands the map to `onViewState`.
   */
  readonly view: ViewOf<D>;
  /**
   * Hands a file to the app's uploader for the kept file resource `resource` (spec §11) and resolves the handle it
   * answered, once that is a handle of the resource. Emit it through an event that carries `{ handle: "file" }`. A
   * failure rejects with `RendererError` and raises `upload-rejected`.
   */
  readonly upload: (file: Blob, options: { readonly resource: string }) => Promise<Handle<"file">>;
  /**
   * Given only to the catalog's slot kind (spec §11): calls the surface's current filler, or answers null when the app
   * passed none. Put what it returns inside the node's box. A new filler draws the slot node again with its element.
   */
  readonly fill?: DomFill | undefined;
  /** The children's drawn elements, in order; `place(element, node.children)` puts them in. */
  readonly children: readonly Element[];
  /** The children as nodes, for a collection that wraps or arranges each one itself. */
  readonly items: readonly DomItem[];
  /** The surface's portal container, a sibling of its wrapper carrying the same scope attributes. */
  readonly portal: HTMLElement;
};

/** A child node: its fields, and `render()` for the element the adapter drew for it. */
export type DomItem = DomNode & { render(): Element };

/**
 * Draws one node. With `element` undefined, it creates the node's element; otherwise it updates that element (the
 * one it returned last time for this node id) and returns it. Returning another element replaces the old one.
 */
export type Draw<D extends Definition = Definition, P = Props<D>> = (
  node: DomNode<D, P>,
  element: Element | undefined,
) => Element;

export type DrawHooks = {
  /** Called once with the element of a node that left the drawn tree, or that `draw` replaced. */
  readonly dispose?: (element: Element) => void;
};

// The symbol keeps bindings opaque to hosts while the adapter can read them.
export const domBinding = Symbol("liveframe.dom.implementation");
export type DomImplementation = {
  readonly [domBinding]: {
    readonly definition: Definition;
    readonly draw: Draw;
    readonly hooks: DrawHooks;
  };
};

/** Binds a primitive's definition to the function that draws it, typed from the definition. */
export function implement<D extends Definition, P = Props<D>>(
  definition: D,
  draw: Draw<NoInfer<D>, NoInfer<P>>,
  hooks: DrawHooks = {},
): DomImplementation {
  // Arrival validation establishes these types before `draw` is called.
  return { [domBinding]: { definition, draw: draw as unknown as Draw, hooks } };
}

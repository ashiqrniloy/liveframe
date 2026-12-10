import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { Definition } from "../index.ts";
import type { Announce, Emit, Events, HandleProps, Props, ViewOf } from "../surface/implementation.ts";
import type { Handle } from "../schema.ts";
import type { ResourceReader } from "../surface/page.ts";
import type { Drag } from "../formats/drag.ts";
import type { DropTarget } from "../surface/core.ts";
import type { ShortcutEntry } from "../surface/shortcuts.ts";

export type Item = ImplementationProps & {
  readonly id: string;
  readonly kind: string;
  readonly variant: string | undefined;
  render(): ReactNode;
};

/**
 * The app's filler for slot nodes (spec §11): what to draw in the slot `name`, usually the app's own nested
 * `<Surface>`s for the placements it maps to that name. The library draws no surface of its own inside a slot.
 */
export type Fill = (slot: { readonly name: string }) => ReactNode;

export type ImplementationProps<D extends Definition = Definition, P = Props<D>> = {
  /** Reference props (`refProps`) already hold the target's `domId`, not its key-path id. */
  readonly props: P;
  /**
   * A DOM id for this node's element: stable across re-renders and unique per `<Surface>` instance.
   * Put it on the element the implementation renders, so another node's reference can name it.
   */
  readonly domId: string;
  slot(name: D["slots"][number]): string;
  readonly style: CSSProperties;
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
  readonly events: Events<D>;
  /**
   * The surface's filler, given only to the catalog's slot kind (spec §11): draw `fill?.({ name: props.name })` inside
   * the node's box. Undefined for every other kind and when the app passes no `fill`.
   */
  readonly fill?: Fill | undefined;
  readonly children: ReactNode;
  readonly items: readonly Item[];
};

/**
 * The props of an implementation declared with `{ portal: true }`: the surface's scoped overlay container,
 * `undefined` on the server and while hydrating. Only declared implementations draw again once it mounts.
 */
export type PortalProps<D extends Definition = Definition, P = Props<D>> = ImplementationProps<D, P> & {
  readonly portal: HTMLElement | undefined;
};

// The symbol keeps bindings opaque to hosts while the renderer can read them.
export const binding = Symbol("liveframe.implementation");
export type Implementation = {
  readonly [binding]: {
    readonly definition: Definition;
    /** Only a declared implementation (`portal: true`) is given `portal`. */
    readonly Component: ComponentType<ImplementationProps & { readonly portal?: HTMLElement | undefined }>;
    readonly portal: boolean;
  };
};

export function implement<D extends Definition, P = Props<D>>(
  definition: D,
  Component: ComponentType<ImplementationProps<NoInfer<D>, NoInfer<P>>>,
): Implementation;
/** `{ portal: true }` declares that the implementation draws into the surface's portal container. */
export function implement<D extends Definition, P = Props<D>>(
  definition: D,
  Component: ComponentType<PortalProps<NoInfer<D>, NoInfer<P>>>,
  options: { readonly portal: true },
): Implementation;
export function implement<D extends Definition, P>(
  definition: D,
  Component: ComponentType<ImplementationProps<D, P>> | ComponentType<PortalProps<D, P>>,
  options?: { readonly portal: true },
): Implementation {
  // Arrival validation establishes these types before an implementation is called, and the renderer gives
  // `portal` to exactly the implementations declared with it.
  const bound = Component as unknown as ComponentType<
    ImplementationProps & { readonly portal?: HTMLElement | undefined }
  >;
  return { [binding]: { definition, Component: bound, portal: options?.portal === true } };
}

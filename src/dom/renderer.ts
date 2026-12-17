// The plain DOM adapter (spec §11): maps the surface core's node contexts to elements with no framework. Every rule
// before drawing is the core's; this module only creates, updates, places and disposes elements.
import { registeredProperties, surfaceAttributes } from "../css/index.ts";
import type { Result } from "../errors.ts";
import type { CompiledValidator, Intent, IntentOrigin, Json, UiTree, ValidateTreeOptions } from "../index.ts";
import { createSurfaceCore } from "../surface/core.ts";
import type {
  NodeContext,
  ResourceFetcher,
  SurfaceCore,
  SurfaceEvent,
  SurfaceSnapshot,
  Uploader,
  ViewState,
} from "../surface/index.ts";
import { type CatalogBinding, checkRegistries, refusal, refusedCore, resolveDensity } from "../surface/registry.ts";
import { slotKindOf } from "../validate/slots.ts";
import { observeBreakpoints } from "./breakpoints.ts";
import { createFocusMark, focusSnapshot, moveFocus, restoreFocus } from "./focus.ts";
import { type DomFill, type DomImplementation, type DomItem, domBinding } from "./implement.ts";
import { randomIntentId } from "./intent-id.ts";
import { listenShortcuts, usableShortcutTarget } from "./keys.ts";
import { liveRegions } from "./live.ts";
import { createMotion, type Motion } from "./motion.ts";
import { disposeOverlays } from "./overlay.ts";
import { place } from "./place.ts";
import { beginSwitch } from "./switching.ts";
import { platformTimers } from "./timers.ts";

type Identity = { readonly id: string; readonly version: string };

/** What `mount` takes; every field but `validator` may change later through `set`. */
export type MountOptions = {
  readonly initialLocal?: Readonly<Record<string, Json>> | undefined;
  readonly validator: CompiledValidator;
  readonly theme: Identity;
  readonly designSystem: Identity;
  readonly transparency?: "auto" | "reduced";
  /** A declared name from `vocabulary.densities` (spec §6.5, §11); the default omits the attribute. */
  readonly density?: string;
  readonly onIntent: (intent: Intent, origin: IntentOrigin) => unknown;
  readonly confirm?: (intent: Intent, meta: Readonly<{ confirm: boolean; irreversible: boolean }>) => Promise<boolean>;
  /** Performs a `navigate` event with the app's router (spec §8); it never reaches `onIntent`. */
  readonly onNavigate?: (to: string, origin: IntentOrigin) => unknown;
  /** Frozen observability events from the surface core (rejected arrivals and emits, failed nodes and bindings). */
  readonly onEvent?: (event: SurfaceEvent) => unknown;
  /** Validation bounds forwarded to `validator.validateTree` on each arrival (defaults: 5,000 nodes, 64 depth, 1 MiB). */
  readonly limits?: ValidateTreeOptions["limits"];
  /**
   * The app's page fetcher for handle props (spec §11). It runs as the viewer and authorises each page; every
   * answer is validated against the resource's `row` before `draw`'s reader sees it.
   */
  readonly resources?: ResourceFetcher;
  /** The most JSON bytes one page may hold: 1 KiB to 16 MiB, default 1 MiB. */
  readonly pageBytes?: number;
  /**
   * The app's uploader (spec §11): it sends the file as the viewer, checks the resource's `accept` and `maxBytes`, and
   * answers a handle of the requested file resource. Without it, an upload rejects with `upload-rejected`.
   */
  readonly uploads?: Uploader<Blob>;
  /**
   * The viewer's stored view state by node id (spec §11): at most 256 entries and 64 KiB. Read on mount and whenever a
   * new map is passed; each value is checked when its node is drawn, and one that does not fit is dropped with
   * `view-dropped`. Omitted, the surface keeps the map for its own life.
   */
  readonly viewState?: ViewState;
  /** Called with the whole next map after each accepted view-state write; the app decides when to save it. */
  readonly onViewState?: (next: ViewState, change: { readonly nodeId: string }) => unknown;
  /**
   * Fills the catalog's slot nodes (spec §11): called by the slot kind's `draw` with the node's `name`. The app returns
   * the node holding its own nested surfaces, each mounted with its own tree, validator and `onIntent`.
   */
  readonly fill?: DomFill;
  /**
   * A new element each call: drawn for the whole surface after an invalid arrival, and at a node whose bindings
   * failed or whose `draw` threw.
   */
  readonly fallback: () => Element;
  /**
   * What a rejected arrival draws: `"fallback"` (default) draws `fallback` for the whole surface; `"keep-last"`
   * keeps the last accepted tree drawn, raising nothing, with `data-lf-stale` and `aria-busy` on the wrapper.
   */
  readonly invalid?: "fallback" | "keep-last";
  /**
   * Keeps focus in the surface when an update removes the focused element (default `true`): the wrapper takes
   * `tabindex="-1"` as the last resort.
   */
  readonly focusContinuity?: boolean;
  /** Host-only classes added to the wrapper and the portal container. */
  readonly wrapperClass?: string;
  readonly portalClass?: string;
  /**
   * Where the surface is drawn (spec §6.4), fixed at mount: `"none"` (default) draws into `container`, styled by the
   * sheets the app put in the document; `"shadow"` draws into an open shadow root on `container`, styled only by
   * `sheets`, so page styles do not reach the surface and no surface sheet enters the document.
   */
  readonly isolation?: "none" | "shadow";
  /**
   * The sheets a shadow-mode surface adopts, in cascade order (base, primitives, themes, design systems). CSS text is
   * constructed once per renderer and document and shared by every surface. Ignored with `"none"`.
   */
  readonly sheets?: readonly (string | CSSStyleSheet)[];
};

export type DomSurface = {
  /** Validates an arrival through the core and draws the result before returning. */
  update(tree: unknown): Result<SurfaceSnapshot>;
  /** Changes options; a new theme, design system, transparency or density runs the switching sequence (spec §6.4). */
  set(partial: Partial<Omit<MountOptions, "validator" | "isolation" | "initialLocal">>): void;
  /** The surface's current snapshot, including the `shortcuts` currently on screen. */
  snapshot(): SurfaceSnapshot;
  /**
   * Raises the event a chord picks (spec §11), checking that the target node's element is present and usable.
   * Use this to forward a chord from outside the surface. Returns whether a node raised.
   */
  shortcut(key: string, focusedNodeId?: string): boolean;
  /** Detaches the core, disposes every drawn node and removes the wrapper and the portal container. */
  dispose(): void;
};

/** What `createDomRenderer` returns: mounts surfaces for the checked catalog registry. */
export type DomRenderer = {
  mount(container: Element, options: MountOptions): DomSurface;
};

/** One drawn node: the context it was drawn from, its element, and the implementation that drew it. */
type Drawn = {
  readonly context: NodeContext;
  readonly element: Element;
  /** Undefined for a node drawn as the fallback. */
  readonly implementation: DomImplementation | undefined;
};

const hyphenated = (name: string) =>
  name.startsWith("--") ? name : name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
const styles = new WeakMap<object, Readonly<Record<string, string>>>();

/** The context's style declarations keyed by CSS property name, built once per style object (shared when empty). */
function cssStyle(context: NodeContext): Readonly<Record<string, string>> {
  let style = styles.get(context.style);
  if (!style) {
    style = Object.freeze(
      Object.fromEntries(Object.entries(context.style).map(([name, value]) => [hyphenated(name), value])),
    );
    styles.set(context.style, style);
  }
  return style;
}

let mounted = 0;

/**
 * Resets inherited properties on the shadow host. An `!important` declaration in the shadow tree wins over the page's,
 * so a page rule on the host (`div{display:none!important}`) cannot reach it or, by inheritance, the surface.
 */
const ISOLATION = ":host{all:initial!important;display:block!important}";
/** Shadow roots this module attached, so a re-mount on the same container reuses its own and no one else's. */
const shadows = new WeakMap<Element, ShadowRoot>();
/** Documents whose registered properties are in place (spec §6.4): `@property` is ignored in a shadow tree. */
const registered = new WeakSet<Document>();

function registerProperties(document: Document): void {
  const css = document.defaultView?.CSS;
  if (registered.has(document) || !css?.registerProperty) return;
  registered.add(document);
  for (const property of registeredProperties)
    try {
      css.registerProperty(property);
    } catch (error) {
      // Already registered by another surface or the app, with the same descriptor.
      if ((error as { name?: unknown } | null)?.name !== "InvalidModificationError") throw error;
    }
}

/**
 * Binds DOM implementations to one catalog (`{ catalog, implementations }`) or to several (`{ catalogs }`), each
 * checked as `createRenderer` checks them. A mounted surface uses the catalog its `validator` was compiled with.
 */
export function createDomRenderer(
  options: CatalogBinding<DomImplementation> | { readonly catalogs: readonly CatalogBinding<DomImplementation>[] },
): DomRenderer {
  const registries = checkRegistries(options, (implementation) => implementation[domBinding].definition);
  /** Constructed sheets by document and CSS text: a sheet is adopted only in the document that built it. */
  const constructed = new WeakMap<Document, Map<string, CSSStyleSheet>>();
  function sheet(document: Document, text: string): CSSStyleSheet {
    let built = constructed.get(document);
    if (!built) {
      built = new Map();
      constructed.set(document, built);
    }
    let found = built.get(text);
    if (!found) {
      const view = document.defaultView;
      if (!view) throw new Error("Shadow isolation needs a document with a window");
      found = new view.CSSStyleSheet();
      found.replaceSync(text);
      built.set(text, found);
    }
    return found;
  }
  /** The open shadow root a shadow-mode surface draws in, attached once per container. */
  function shadowOf(container: Element): ShadowRoot {
    let root = shadows.get(container);
    if (!root) {
      root = container.attachShadow({ mode: "open" });
      shadows.set(container, root);
    }
    return root;
  }
  // Used only to scope the surface before any tree has been accepted.
  const emptyTree: UiTree = {
    format: "liveframe/1",
    catalogId: registries.catalogIds[0] as string,
    surfaceId: "fallback",
    revision: 0,
    root: { id: "root", kind: "fallback", props: {} },
  };

  function mount(container: Element, initial: MountOptions): DomSurface {
    let options = initial;
    const { validator } = options;
    const document = container.ownerDocument;
    const found = registries.forValidator(validator);
    let currentDensity = resolveDensity(found?.catalog, options.density);
    const domIdPrefix = `lf-dom${++mounted}`;
    const core: SurfaceCore = found
      ? createSurfaceCore({
          catalog: found.catalog,
          validator,
          initialLocal: initial.initialLocal,
          domIdPrefix,
          intentId: randomIntentId,
          timers: platformTimers,
          get limits() {
            return options.limits;
          },
          get onIntent() {
            return options.onIntent;
          },
          get confirm() {
            return options.confirm;
          },
          get onNavigate() {
            return options.onNavigate;
          },
          get onEvent() {
            return options.onEvent;
          },
          get resources() {
            return options.resources;
          },
          get pageBytes() {
            return options.pageBytes;
          },
          get uploads() {
            return options.uploads as Uploader | undefined;
          },
          get viewState() {
            return options.viewState;
          },
          get onViewState() {
            return options.onViewState;
          },
        })
      : refusedCore(refusal(validator), () => options.onEvent);
    const registry: ReadonlyMap<string, DomImplementation> = found?.registry ?? new Map();
    const slotKind = found ? slotKindOf(found.catalog) : undefined;
    /** Stable for the surface's life and always calling the current filler. */
    const fillSlot: DomFill = (slot) => options.fill?.(slot) ?? null;

    const shadow = options.isolation === "shadow" ? shadowOf(container) : undefined;
    /** Adopts the isolation sheet and the app's sheets, in that order. */
    function adopt(sheets: MountOptions["sheets"]): void {
      if (!shadow) return;
      shadow.adoptedStyleSheets = [
        sheet(document, ISOLATION),
        ...(sheets ?? []).map((entry) => (typeof entry === "string" ? sheet(document, entry) : entry)),
      ];
    }
    if (shadow) {
      registerProperties(document);
      adopt(options.sheets);
    }

    const wrapper = document.createElement("div");
    const portal = document.createElement("div");
    portal.setAttribute("data-lf-portal", "");
    (shadow ?? container).append(wrapper, portal);

    let drawnTree: UiTree | undefined;
    let applied = "";
    let unobserve: (() => void) | undefined;
    /** Writes the scope attributes to the wrapper and the portal container, only when they changed. */
    function scope(): void {
      const attributes = surfaceAttributes({
        theme: options.theme,
        designSystem: options.designSystem,
        transparency: options.transparency ?? "auto",
        ...(currentDensity !== undefined ? { density: currentDensity } : {}),
        tree: drawnTree ?? emptyTree,
      });
      const continuity = options.focusContinuity !== false;
      const key = JSON.stringify([attributes, options.wrapperClass, options.portalClass, continuity]);
      if (key === applied) return;
      applied = key;
      if (continuity) wrapper.tabIndex = -1;
      else wrapper.removeAttribute("tabindex");
      // The portal is never a query container: its content reads `data-lf-bp` instead (spec §6.4).
      for (const [element, scoped, host] of [
        [wrapper, attributes.class, options.wrapperClass],
        [portal, "lf_surface", options.portalClass],
      ] as const) {
        element.className = host ? `${scoped} ${host}` : scoped;
        element.setAttribute("data-lf-theme", attributes["data-lf-theme"]);
        element.setAttribute("data-lf-ds", attributes["data-lf-ds"]);
        if (attributes["data-lf-transparency"]) element.setAttribute("data-lf-transparency", "reduced");
        else element.removeAttribute("data-lf-transparency");
        if (attributes["data-lf-density"]) element.setAttribute("data-lf-density", attributes["data-lf-density"]);
        else element.removeAttribute("data-lf-density");
      }
      observe(attributes.class.includes("lf_container"));
    }

    /** Measured afresh for every scope: a new design system may install other breakpoint widths (spec §6.4). */
    function observe(responsive: boolean): void {
      unobserve?.();
      unobserve = responsive
        ? observeBreakpoints(wrapper, portal, found?.catalog.vocabulary.breakpoints ?? [])
        : undefined;
      if (!responsive) portal.removeAttribute("data-lf-bp");
    }

    /** Drawn nodes by id; an unchanged context keeps its element and its whole subtree. */
    const drawn = new Map<string, Drawn>();
    const emitters = new Map<string, (event: string, value?: Json) => Promise<void> | undefined>();
    /** The element showing for an invalid surface, kept while the surface stays invalid. */
    let fallbackShown: Element | undefined;
    let shown: SurfaceSnapshot | undefined;

    function emitter(id: string) {
      let emit = emitters.get(id);
      if (!emit) {
        emit = (event, value) => drawn.get(id)?.context.emit(event, value);
        emitters.set(id, emit);
      }
      return emit;
    }

    function release(entry: Drawn): void {
      entry.implementation?.[domBinding].hooks.dispose?.(entry.element);
    }

    /** Calls `draw` with the element the same implementation drew last for this id, if any. */
    function drawWith(implementation: DomImplementation, item: DomItem, previous: Drawn | undefined): Element {
      const current = previous?.implementation === implementation ? previous.element : undefined;
      return implementation[domBinding].draw(item, current);
    }

    /** A node whose bindings failed draws the fallback, kept while it stays failed. */
    function fault(context: NodeContext, previous: Drawn | undefined): Element {
      if (!context.fault) throw new Error(`Missing implementation: ${context.kind}`);
      return previous && !previous.implementation ? previous.element : options.fallback();
    }

    /** Each context's item, built once: `render()` returns the element drawn for that context. */
    const nodes = new WeakMap<NodeContext, DomItem>();
    /** The element drawn for each context; a new filler may draw a slot node again. */
    const elements = new WeakMap<NodeContext, Element>();

    /** Draws one node with its implementation; a throw draws the fallback at that node only (spec §11). */
    function drawNode(context: NodeContext, item: DomItem, previous: Drawn | undefined): Drawn {
      const implementation = context.fault ? undefined : registry.get(context.kind);
      if (!implementation) return { context, element: fault(context, previous), implementation };
      try {
        return { context, element: drawWith(implementation, item, previous), implementation };
      } catch {
        // The core rebuilds the node on the next arrival, so that arrival retries it.
        core.fail(context.node);
        const element = previous && !previous.implementation ? previous.element : options.fallback();
        return { context, element, implementation: undefined };
      }
    }

    /** Draws `context`, reusing what an identical context drew; `reused` and `built` record the pass for disposal. */
    function build(context: NodeContext, reused: Set<NodeContext>, built: Set<string>): DomItem {
      const previous = drawn.get(context.id);
      if (previous?.context === context) {
        reused.add(context);
        return nodes.get(context) as DomItem;
      }
      built.add(context.id);
      const items = context.items.map((child) => build(child, reused, built));
      const item: DomItem = {
        id: context.id,
        kind: context.kind,
        variant: context.variant,
        props: context.props,
        domId: context.domId,
        events: context.events,
        slot: context.slot,
        style: cssStyle(context),
        emit: emitter(context.id),
        announce: context.announce,
        keys: context.keys,
        drag: context.drag,
        drop: context.drop,
        resource: context.resource,
        view: context.view,
        upload: context.upload,
        ...(context.kind === slotKind ? { fill: fillSlot } : {}),
        children: items.map((child) => child.render()),
        items,
        portal,
        render: () => elements.get(context) as Element,
      };
      const entry = drawNode(context, item, previous);
      if (previous && previous.element !== entry.element) release(previous);
      drawn.set(context.id, entry);
      elements.set(context, entry.element);
      nodes.set(context, item);
      return item;
    }

    /** A new filler draws every drawn slot node again, in place (spec §11). */
    function refill(): void {
      for (const previous of [...drawn.values()]) {
        const item = previous.context.kind === slotKind ? nodes.get(previous.context) : undefined;
        if (!item || !previous.implementation) continue;
        const entry = drawNode(previous.context, item, previous);
        if (entry.element !== previous.element) {
          previous.element.replaceWith(entry.element);
          release(previous);
        }
        drawn.set(previous.context.id, entry);
        elements.set(previous.context, entry.element);
      }
    }

    /** Disposes what the previous root drew and the new pass neither reused nor drew again. */
    function sweep(context: NodeContext | undefined, reused: Set<NodeContext>, built: Set<string>): void {
      if (!context || reused.has(context)) return;
      if (!built.has(context.id)) {
        const entry = drawn.get(context.id);
        if (entry?.context === context) {
          drawn.delete(context.id);
          emitters.delete(context.id);
          release(entry);
        }
      }
      for (const item of context.items) sweep(item, reused, built);
    }

    function clear(): void {
      for (const entry of drawn.values()) release(entry);
      drawn.clear();
      emitters.clear();
    }

    const scopes = [wrapper, portal] as const;
    /** Plays design-system motion for one surface id; dropped while the fallback shows (spec §6.2, §11). */
    let motion: { readonly surfaceId: string; readonly motion: Motion } | undefined;
    const focusMark = createFocusMark();
    /** The root context last drawn, for disposal and motion. */
    let drawnRoot: NodeContext | undefined;
    const identity = () => `${options.designSystem.id}@${options.designSystem.version}`;

    function stopMotion(): void {
      motion?.motion.dispose(scopes);
      motion = undefined;
    }

    function draw(): void {
      const snapshot = core.snapshot();
      if (snapshot === shown) return;
      shown = snapshot;
      drawnTree = snapshot.tree;
      scope();
      // Keep-last draws the last accepted tree after a rejection; the core raises nothing while the surface is invalid.
      const stale = !snapshot.valid && options.invalid === "keep-last" && snapshot.tree !== undefined;
      if (stale) {
        wrapper.setAttribute("data-lf-stale", "");
        wrapper.setAttribute("aria-busy", "true");
      } else {
        wrapper.removeAttribute("data-lf-stale");
        wrapper.removeAttribute("aria-busy");
      }
      if (!snapshot.valid && !stale) {
        // An invalid surface draws only the fallback: no part of a tree that failed validation (law 2).
        stopMotion();
        clear();
        drawnRoot = undefined;
        fallbackShown ??= options.fallback();
        place(wrapper, [fallbackShown]);
        return;
      }
      fallbackShown = undefined;
      const surfaceId = snapshot.tree?.surfaceId ?? "";
      // A new surface starts its motion afresh, so its first tree never animates in.
      const fresh = motion?.surfaceId !== surfaceId;
      if (!motion || fresh) {
        stopMotion();
        motion = { surfaceId, motion: createMotion() };
      }
      const focus = options.focusContinuity === false ? null : focusSnapshot(scopes);
      const plan = fresh ? undefined : motion.motion.before(drawnRoot, snapshot.root, scopes, identity());
      const reused = new Set<NodeContext>();
      const built = new Set<string>();
      const root = snapshot.root ? build(snapshot.root, reused, built).render() : undefined;
      sweep(drawnRoot, reused, built);
      drawnRoot = snapshot.root;
      place(wrapper, root ? [root] : []);
      // Focus is restored before a removed element is put back to exit.
      restoreFocus(focus, wrapper);
      motion.motion.after(plan);
      motion.motion.gate(scopes, identity());
      focusMark(snapshot.valid ? snapshot.tree : undefined, snapshot.focus, (nodeId) =>
        moveFocus(nodeId, domIdPrefix, scopes, options.onEvent),
      );
    }

    let endSwitch: (() => void) | undefined;
    /** Spec §6.4: no motion plays across a switch, and transitions are suppressed while the new scope resolves. */
    function switchScope(): void {
      motion?.motion.halt();
      endSwitch?.();
      endSwitch = beginSwitch(scopes);
      scope();
    }

    const unsubscribe = core.subscribe(draw);
    const detach = core.attach();
    scope();
    const silence = liveRegions(core, portal);
    // Shortcut chords are heard on the wrapper and the portal only (spec §11).
    const unlisten = listenShortcuts(core, scopes, domIdPrefix);
    let disposed = false;

    return {
      update(tree) {
        if (disposed) throw new Error("The surface is disposed");
        const result = core.accept(tree);
        draw();
        return result;
      },
      set(partial) {
        if (disposed) throw new Error("The surface is disposed");
        const before = options;
        const next = { ...options, ...partial, validator };
        const nextDensity = resolveDensity(found?.catalog, next.density);
        const densityChanged = currentDensity !== nextDensity;
        options = next;
        currentDensity = nextDensity;
        const same = (a: Identity, b: Identity) => a.id === b.id && a.version === b.version;
        if (
          !same(before.theme, options.theme) ||
          !same(before.designSystem, options.designSystem) ||
          (before.transparency ?? "auto") !== (options.transparency ?? "auto") ||
          densityChanged
        )
          switchScope();
        else scope();
        if (options.sheets !== before.sheets) adopt(options.sheets);
        if (options.fill !== before.fill) refill();
        // A new view-state map redraws the nodes whose value changed.
        if (options.viewState !== before.viewState) core.readViewState();
        // A changed `invalid` mode changes what a rejected arrival draws: draw the current snapshot again.
        if ((before.invalid ?? "fallback") !== (options.invalid ?? "fallback")) {
          shown = undefined;
          draw();
        }
      },
      snapshot() {
        return core.snapshot();
      },
      shortcut(key, focusedNodeId) {
        if (disposed) return false;
        return core.shortcut(key, focusedNodeId, (nodeId) => usableShortcutTarget(nodeId, scopes, domIdPrefix));
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        endSwitch?.();
        stopMotion();
        unsubscribe();
        detach();
        clear();
        disposeOverlays(portal);
        silence();
        unlisten();
        unobserve?.();
        wrapper.remove();
        portal.remove();
      },
    };
  }

  return { mount };
}

import {
  Component,
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useId,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { surfaceAttributes } from "../css/index.ts";
import { observeBreakpoints } from "../dom/breakpoints.ts";
import {
  createFocusMark,
  type FocusScope,
  type FocusSnapshot,
  focusSnapshot,
  moveFocus,
  restoreFocus,
} from "../dom/focus.ts";
import { randomIntentId } from "../dom/intent-id.ts";
import { listenShortcuts } from "../dom/keys.ts";
import { liveRegions } from "../dom/live.ts";
import { createMotion, type MotionPlan } from "../dom/motion.ts";
import { disposeOverlays } from "../dom/overlay.ts";
import { beginSwitch } from "../dom/switching.ts";
import { platformTimers } from "../dom/timers.ts";
import type { LiveframeError } from "../errors.ts";
import type { CompiledValidator, Intent, IntentOrigin, Json, UiTree, ValidateTreeOptions } from "../index.ts";
import { createStagedCore } from "../surface/core.ts";
import type {
  NodeContext,
  ResourceFetcher,
  SurfaceCore,
  SurfaceEvent,
  SurfaceSnapshot,
  Uploader,
  ViewState,
} from "../surface/index.ts";
import {
  type CatalogBinding,
  checkRegistries,
  RendererError,
  refusal,
  refusedCore,
  resolveDensity,
} from "../surface/registry.ts";
import { slotKindOf } from "../validate/slots.ts";
import { jsx } from "react/jsx-runtime";
import { binding, type Fill, type Implementation, type Item } from "./implement.ts";

type HostProps = { readonly className?: string; readonly style?: CSSProperties };

function mergeHostProps({ class: className, ...scope }: ReturnType<typeof surfaceAttributes>, host?: HostProps) {
  return { ...scope, className: host?.className ? `${className} ${host.className}` : className, style: host?.style };
}

type SurfaceProps = {
  readonly tree: unknown;
  readonly initialLocal?: Readonly<Record<string, Json>> | undefined;
  readonly validator: CompiledValidator;
  readonly theme: { readonly id: string; readonly version: string };
  readonly designSystem: { readonly id: string; readonly version: string };
  // `unknown` keeps 0.2.1's tolerance for any return — an arrow that pushes and returns a number, a
  // `() => void`, or a promise the renderer can hand back through `emit`.
  readonly onIntent: (intent: Intent, origin: IntentOrigin) => unknown;
  readonly fallback: ReactNode;
  readonly diagnostics?: readonly LiveframeError[];
  readonly wrapperProps?: HostProps;
  readonly portalProps?: HostProps;
  readonly transparency?: "auto" | "reduced";
  /** A declared name from `vocabulary.densities` (spec §6.5, §11); the default omits the attribute. */
  readonly density?: string;
  readonly focusContinuity?: boolean;
  /**
   * What a rejected arrival draws: `"fallback"` (default) draws `fallback` for the whole surface; `"keep-last"`
   * keeps the last accepted tree mounted, raising nothing, with `data-lf-stale` and `aria-busy` on the wrapper.
   */
  readonly invalid?: "fallback" | "keep-last";
  readonly confirm?: (intent: Intent, meta: Readonly<{ confirm: boolean; irreversible: boolean }>) => Promise<boolean>;
  /** Performs a `navigate` event with the app's router (spec §8); it never reaches `onIntent`. */
  readonly onNavigate?: (to: string, origin: IntentOrigin) => unknown;
  /** Frozen observability events from the surface core (rejected arrivals and emits, failed nodes and bindings). */
  readonly onEvent?: (event: SurfaceEvent) => unknown;
  /** Validation bounds forwarded to `validator.validateTree` on each arrival (defaults: 5,000 nodes, 64 depth, 1 MiB). */
  readonly limits?: ValidateTreeOptions["limits"];
  /**
   * The app's page fetcher for handle props (spec §11). It runs as the viewer and authorises each page; every
   * answer is validated against the resource's `row` before an implementation sees it. Never called on the server.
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
   * Fills the catalog's slot nodes (spec §11): called by the slot kind's implementation with the node's `name`. The
   * app returns its own nested `<Surface>`s, each with its own tree, validator and `onIntent`; the library draws none.
   */
  readonly fill?: Fill;
};

/**
 * What the surface currently shows for a failed node, and which nodes the host flagged. Cached node
 * elements read them through these contexts instead of capturing the props, so a host that writes
 * `fallback={<p>…</p>}` inline, or rebuilds `diagnostics` per render, does not reset node reuse.
 * React updates a context consumer even beneath a memoised parent.
 */
const FallbackContext = createContext<ReactNode>(null);
const DiagnosedContext = createContext<ReadonlySet<string>>(new Set());
/**
 * The surface's portal container once it has mounted. Only implementations declared with `{ portal: true }`
 * read it, so its arrival after hydration redraws those nodes and nothing else (spec §11).
 */
const PortalContext = createContext<HTMLElement | undefined>(undefined);
/**
 * The surface's filler. Only slot nodes read it, so a new filler redraws those nodes and nothing else. Every surface
 * provides its own value, so a surface nested in a slot never sees the filler of the surface around it.
 */
const FillContext = createContext<Fill | undefined>(undefined);

/** Rendered only by a failed node, so only failed nodes subscribe to the fallback. */
function NodeFallback() {
  return <>{useContext(FallbackContext)}</>;
}

/** Marks a node the host flagged; the primitive inside is untouched when the flagged set changes. */
function Diagnosed({ id, children }: { id: string; children: ReactNode }) {
  const flagged = useContext(DiagnosedContext).has(id);
  return (
    <div style={{ display: "contents" }} data-lf-node={id} data-lf-error={flagged ? "" : undefined}>
      {children}
    </div>
  );
}

class Boundary extends Component<{
  context: NodeContext;
  children: ReactNode;
  core: SurfaceCore;
}> {
  state = { context: this.props.context, failed: false };

  // A rebuilt context (new tree node, or a bound value that changed) gets a fresh attempt.
  static getDerivedStateFromProps(props: { context: NodeContext }, state: { context: NodeContext }) {
    return props.context === state.context ? null : { context: props.context, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.core.fail(this.props.context.node);
  }

  render() {
    return this.state.failed ? <NodeFallback /> : this.props.children;
  }
}

function PortalNode({ item, implementation }: { item: Item; implementation: Implementation }) {
  const { Component } = implementation[binding];
  return <Component {...item} portal={useContext(PortalContext)} />;
}

/** A node of the catalog's slot kind: its implementation receives the surface's filler. */
function SlotNode({ item, implementation }: { item: Item; implementation: Implementation }) {
  const { Component, portal } = implementation[binding];
  const fill = useContext(FillContext);
  const container = useContext(PortalContext);
  return portal ? <Component {...item} fill={fill} portal={container} /> : <Component {...item} fill={fill} />;
}

/**
 * Keeps focus in the surface when a tree update removes the focused element. The snapshot is taken
 * in `getSnapshotBeforeUpdate`, the last moment the pre-update DOM is readable: one query over the
 * wrapper and the portal container, with no style or layout read, so its cost does not depend on
 * the host page. Focus is restored after the commit. Rendered only under `focusContinuity`, so an
 * opted-out surface does no work at all.
 */
class FocusContinuity extends Component<{
  readonly scope: () => FocusScope;
  readonly wrapper: () => HTMLElement | null;
  readonly children: ReactNode;
}> {
  getSnapshotBeforeUpdate(): FocusSnapshot | null {
    return focusSnapshot(this.props.scope());
  }

  componentDidUpdate(_prevProps: unknown, _prevState: unknown, snapshot: FocusSnapshot | null) {
    restoreFocus(snapshot, this.props.wrapper());
  }

  render() {
    return this.props.children;
  }
}

/**
 * Design-system motion (spec §6.2, §11). The pre-commit reads run in `getSnapshotBeforeUpdate`, the last
 * moment the old DOM is readable, and the rest after the commit. It sits outside `FocusContinuity`, whose
 * `componentDidUpdate` runs first, so focus is restored before a removed element is put back to exit.
 * Keyed with the tree's `surfaceId`: a new surface unmounts it (unmarking the surface) and mounts a fresh
 * one, so the first tree of the new surface never animates in. A commit that precedes a theme or design-system
 * switch plays no motion: the switching sequence suppresses transitions only once this commit is done.
 */
class Motion extends Component<{
  readonly root: NodeContext | undefined;
  readonly identity: string;
  readonly switching: boolean;
  readonly scope: () => readonly (Element | null)[];
  readonly children: ReactNode;
}> {
  motion = createMotion();

  componentDidMount() {
    this.motion.gate(this.props.scope(), this.props.identity);
  }

  getSnapshotBeforeUpdate(previous: Motion["props"]): MotionPlan | null {
    if (this.props.switching) return null;
    return this.motion.before(previous.root, this.props.root, this.props.scope(), previous.identity) ?? null;
  }

  componentDidUpdate(_previous: unknown, _state: unknown, plan: MotionPlan | null) {
    if (this.props.switching) this.motion.halt();
    this.motion.after(plan ?? undefined);
    // A portal container that mounted after the first tree (hydration) is marked once it is styled.
    this.motion.gate(this.props.scope(), this.props.identity);
  }

  componentWillUnmount() {
    this.motion.dispose(this.props.scope());
  }

  render() {
    return this.props.children;
  }
}

/**
 * The focus mark moves focus once, after the commit that draws a later accepted revision of the same surface with
 * a changed mark; the first tree a surface draws never moves it (spec §11). Child commit work, focus continuity
 * included, has run by the time this layout effect does. `drawn` is false until the surface draws its tree.
 */
function useFocusMark(
  drawn: boolean,
  snapshot: SurfaceSnapshot,
  domIdPrefix: string,
  scope: () => readonly (Element | null)[],
  onEvent: () => ((event: SurfaceEvent) => unknown) | undefined,
): void {
  const [mark] = useState(createFocusMark);
  const tree = drawn && snapshot.valid ? snapshot.tree : undefined;
  const focus = tree ? snapshot.focus : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `scope` and `onEvent` read refs current at commit.
  useLayoutEffect(() => {
    mark(tree, focus, (nodeId) => moveFocus(nodeId, domIdPrefix, scope(), onEvent()));
  }, [tree, focus, domIdPrefix]);
}

/** What an element needs beyond the core's contexts: the framework's own pieces. */
type Elements = {
  core: SurfaceCore;
  registry: ReadonlyMap<string, Implementation>;
  items: WeakMap<NodeContext, Item>;
  diagnosed: boolean;
  /** The catalog's slot kind, if it declares one. */
  slotKind: string | undefined;
};

/** The implementation's props and the cached element for one core context, built once per context. */
function item(state: Elements, context: NodeContext): Item {
  const cached = state.items.get(context);
  if (cached) return cached;
  const { core, registry, items: cache, diagnosed, slotKind } = state;
  const implementation = registry.get(context.kind);
  if (!implementation) throw new Error(`Missing implementation: ${context.kind}`);
  const items = context.items.map((child) => item(state, child));
  const result: Item = {
    id: context.id,
    kind: context.kind,
    variant: context.variant,
    props: context.props,
    domId: context.domId,
    events: context.events,
    slot: context.slot,
    style: context.style,
    emit: context.emit,
    announce: context.announce,
    keys: context.keys,
    drag: context.drag,
    drop: context.drop,
    resource: context.resource,
    view: context.view,
    upload: context.upload,
    children: items.map((child) => child.render()),
    items,
    render: () => element,
  };
  // An implementation that reads no context is drawn directly under its boundary, and its props are the item itself:
  // `jsx` keeps the config it is given when it holds no `key`, where a spread would copy every prop per node.
  const { Component, portal } = implementation[binding];
  const drawn =
    context.kind === slotKind ? (
      <SlotNode item={result} implementation={implementation} />
    ) : portal ? (
      <PortalNode item={result} implementation={implementation} />
    ) : (
      jsx(Component, result)
    );
  // A node whose bindings failed draws the node fallback, as an implementation that throws does.
  const body = context.fault ? <NodeFallback /> : diagnosed ? <Diagnosed id={context.id}>{drawn}</Diagnosed> : drawn;
  const element = (
    <Boundary key={context.id} context={context} core={core}>
      {body}
    </Boundary>
  );
  cache.set(context, result);
  return result;
}

export { RendererError };

const subscribeNever = () => () => {};
const notHydrating = () => false;
const isHydrating = () => true;

const NO_REGISTRY: ReadonlyMap<string, Implementation> = new Map();

/**
 * Binds implementations to one catalog (`{ catalog, implementations }`) or to several (`{ catalogs }`), each
 * checked on its own. A `Surface` uses the catalog its `validator` was compiled with; a tree that names another
 * catalog is refused with `catalog-mismatch` (spec §11).
 */
export function createRenderer(
  options: CatalogBinding<Implementation> | { readonly catalogs: readonly CatalogBinding<Implementation>[] },
) {
  const registries = checkRegistries(options, (implementation) => implementation[binding].definition);

  // Used only to scope the fallback before any tree has been accepted.
  const emptyTree: UiTree = {
    format: "liveframe/1",
    catalogId: registries.catalogIds[0] as string,
    surfaceId: "fallback",
    revision: 0,
    root: { id: "root", kind: "fallback", props: {} },
  };

  // biome-ignore lint/correctness/noComponentHookFactories: The startup factory creates Surface once; renders reuse it.
  function Surface({
    tree,
    initialLocal,
    validator,
    theme,
    designSystem,
    onIntent,
    fallback,
    diagnostics,
    confirm,
    onNavigate,
    onEvent,
    limits,
    resources,
    pageBytes,
    uploads,
    viewState,
    onViewState,
    fill,
    wrapperProps,
    portalProps,
    transparency,
    density,
    focusContinuity = true,
    invalid = "fallback",
  }: SurfaceProps) {
    const domIdPrefix = `lf-${encodeURIComponent(useId())}`;
    // The core reads the host's callbacks when it uses them, so a new `onIntent` needs no new core.
    const host = useRef({
      onIntent,
      confirm,
      onNavigate,
      onEvent,
      limits,
      resources,
      pageBytes,
      uploads,
      viewState,
      onViewState,
    });
    useLayoutEffect(() => {
      host.current = {
        onIntent,
        confirm,
        onNavigate,
        onEvent,
        limits,
        resources,
        pageBytes,
        uploads,
        viewState,
        onViewState,
      };
    }, [onIntent, confirm, onNavigate, onEvent, limits, resources, pageBytes, uploads, viewState, onViewState]);
    const make = (compiled: CompiledValidator) => {
      const found = registries.forValidator(compiled);
      const current = () => host.current.onEvent;
      const core = found
        ? createStagedCore({
            catalog: found.catalog,
            validator: compiled,
            initialLocal,
            domIdPrefix,
            intentId: randomIntentId,
            timers: platformTimers,
            get limits() {
              return host.current.limits;
            },
            get onIntent() {
              return host.current.onIntent;
            },
            get confirm() {
              return host.current.confirm;
            },
            get onNavigate() {
              return host.current.onNavigate;
            },
            get onEvent() {
              return host.current.onEvent;
            },
            get resources() {
              return host.current.resources;
            },
            get pageBytes() {
              return host.current.pageBytes;
            },
            get uploads() {
              return host.current.uploads as Uploader | undefined;
            },
            get viewState() {
              return host.current.viewState;
            },
            get onViewState() {
              return host.current.onViewState;
            },
          })
        : refusedCore(refusal(compiled), current);
      return {
        validator: compiled,
        catalog: found?.catalog,
        core,
        registry: found?.registry ?? NO_REGISTRY,
        slotKind: found ? slotKindOf(found.catalog) : undefined,
      };
    };
    // A new validator starts a new core: node reuse and local state never cross validators.
    const [held, setHeld] = useState(() => make(validator));
    let current = held;
    if (held.validator !== validator) {
      current = make(validator);
      setHeld(current);
    }
    const { catalog, core, registry, slotKind } = current;
    const resolvedDensity = resolveDensity(catalog, density);
    useLayoutEffect(() => core.attach(), [core]);
    // A new map from the app is read once committed; the core reads the first one when it is made.
    useLayoutEffect(() => {
      if (viewState !== undefined) core.readViewState();
    }, [core, viewState]);
    // `prepare` reads `limits` synchronously while rendering, before `useLayoutEffect` runs.
    host.current.limits = limits;
    // Rendering prepares the arrival and the commit applies it, so a render React discards (an interrupted
    // transition) never moves the core, and `emit` reports the tree on screen. The commit runs before any layout
    // effect, so an implementation's effects already see it.
    const prepared = core.prepare(tree);
    const snapshot = prepared.snapshot;
    // Hydration draws what the server drew, portal undefined, and the portal's mount then redraws only the nodes
    // declared with `{ portal: true }`. A client mount commits the wrapper and portal first, and the portal's ref
    // draws the tree in the same task, before paint.
    const hydrating = useSyncExternalStore(subscribeNever, notHydrating, isHydrating);
    // The server never commits, so it applies the arrival as it draws; hydration is the first draw, with nothing
    // committed for it to overtake.
    if (hydrating) core.commit(prepared);
    useInsertionEffect(() => void core.commit(prepared), [core, prepared]);
    // A local write changes the committed snapshot; subscribing in the layout phase misses none.
    const [, redraw] = useReducer((count: number) => count + 1, 0);
    useLayoutEffect(() => core.subscribe(redraw), [core]);
    const [portal, setPortal] = useState<HTMLDivElement | null>(null);
    // An overlay its implementation never closed leaves no scroll lock or inertness behind the surface.
    useLayoutEffect(
      () => () => {
        if (portal) disposeOverlays(portal);
      },
      [portal],
    );
    // The live regions are the portal's first children, drawn once it mounts; the server draws none (spec §11).
    useLayoutEffect(() => (portal ? liveRegions(core, portal) : undefined), [core, portal]);
    // A surface that hydrated keeps drawing its tree, even in a render that runs before the portal's ref is set.
    const [hydrated] = useState(hydrating);
    const drawTree = hydrated || hydrating || portal !== null;
    const wrapper = useRef<HTMLDivElement>(null);
    // Shortcut chords are heard on the wrapper and the portal only (spec §11).
    useLayoutEffect(
      () => (portal && wrapper.current ? listenShortcuts(core, [wrapper.current, portal], domIdPrefix) : undefined),
      [core, portal, domIdPrefix],
    );
    const requestedScope = useMemo(
      () => ({
        theme: { id: theme.id, version: theme.version },
        designSystem: { id: designSystem.id, version: designSystem.version },
        transparency: transparency === "reduced" ? ("reduced" as const) : ("auto" as const),
        ...(resolvedDensity !== undefined ? { density: resolvedDensity } : {}),
      }),
      [theme.id, theme.version, designSystem.id, designSystem.version, transparency, resolvedDensity],
    );
    const [appliedScope, setAppliedScope] = useState(requestedScope);
    const previousScope = useRef(requestedScope);
    useLayoutEffect(() => {
      if (previousScope.current === requestedScope) return;
      previousScope.current = requestedScope;
      // Suppress transitions before React commits the new scope attributes.
      const end = beginSwitch([wrapper.current, portal]);
      setAppliedScope(requestedScope);
      return end;
    }, [requestedScope, portal]);
    const diagnosed = diagnostics !== undefined;
    // The set is keyed on its content, so a new array naming the same nodes keeps the context value.
    const flaggedKey = JSON.stringify(diagnostics?.map((error) => error.nodeId).sort() ?? []);
    // biome-ignore lint/correctness/useExhaustiveDependencies: The key stands for the array's content.
    const flagged = useMemo(() => new Set(diagnostics?.flatMap((error) => error.nodeId ?? [])), [flaggedKey]);
    // The cached elements capture these generation inputs; a change of any of them draws afresh.
    // biome-ignore lint/correctness/useExhaustiveDependencies: The inputs are keys, not read.
    const items = useMemo(() => new WeakMap<NodeContext, Item>(), [core, diagnosed]);
    const root = useMemo(
      () =>
        drawTree && snapshot.root ? item({ core, registry, items, diagnosed, slotKind }, snapshot.root).render() : null,
      [drawTree, snapshot.root, core, registry, items, diagnosed, slotKind],
    );
    useFocusMark(
      drawTree,
      snapshot,
      domIdPrefix,
      () => [wrapper.current, portal],
      () => host.current.onEvent,
    );
    const scope = surfaceAttributes({ ...appliedScope, tree: snapshot.tree ?? emptyTree });
    const responsive = scope.class.includes("lf_container");
    // Measured afresh for every scope: a new design system may install other breakpoint widths (spec §6.4).
    // biome-ignore lint/correctness/useExhaustiveDependencies: A new applied scope is a key, not read.
    useLayoutEffect(() => {
      if (!portal || !wrapper.current) return;
      if (!responsive) return void portal.removeAttribute("data-lf-bp");
      return observeBreakpoints(wrapper.current, portal, catalog?.vocabulary.breakpoints ?? []);
    }, [portal, responsive, catalog, appliedScope]);
    // Keep-last draws the last accepted tree after a rejection; the core raises nothing while the surface is invalid.
    const stale = !snapshot.valid && invalid === "keep-last" && snapshot.tree !== undefined;
    return (
      <FallbackContext value={fallback}>
        <DiagnosedContext value={flagged}>
          <PortalContext value={portal ?? undefined}>
            <FillContext value={fill}>
              <div
                {...mergeHostProps(scope, wrapperProps)}
                ref={wrapper}
                tabIndex={focusContinuity ? -1 : undefined}
                data-lf-stale={stale ? "" : undefined}
                aria-busy={stale ? true : undefined}
              >
                {!drawTree ? null : snapshot.valid || stale ? (
                  <Motion
                    key={snapshot.tree?.surfaceId}
                    root={snapshot.root}
                    identity={`${appliedScope.designSystem.id}@${appliedScope.designSystem.version}`}
                    switching={requestedScope !== appliedScope}
                    scope={() => [wrapper.current, portal]}
                  >
                    {focusContinuity ? (
                      <FocusContinuity scope={() => [wrapper.current, portal]} wrapper={() => wrapper.current}>
                        {root}
                      </FocusContinuity>
                    ) : (
                      root
                    )}
                  </Motion>
                ) : (
                  fallback
                )}
              </div>
              {/* The portal is never a query container: its content reads `data-lf-bp` instead (spec §6.4). */}
              <div
                {...mergeHostProps({ ...scope, class: "lf_surface" }, portalProps)}
                data-lf-portal=""
                ref={setPortal}
              />
            </FillContext>
          </PortalContext>
        </DiagnosedContext>
      </FallbackContext>
    );
  }

  return { Surface };
}

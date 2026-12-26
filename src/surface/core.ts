// The surface core (spec §11): what a renderer does before it draws, independent of any framework or DOM.
// It validates arrivals, applies the revision rules, builds node contexts, completes and gates intents, keeps
// the surface's local state, and evaluates `when` and `bind` (spec §8). An adapter maps its contexts to
// elements; it adds focus, error boundaries and portals, which are the framework's.
import { slotClass, styleDeclarations } from "../css/index.ts";
import { hasResponsiveStyle, noteResponsive } from "../css/surface.ts";
import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { joinVariant, nodeAxisValues } from "../formats/axes.ts";
import type { Catalog, Definition } from "../formats/catalog.ts";
import { type Drag, type DragValue, reorders } from "../formats/drag.ts";
import { carriesValue } from "../formats/events.ts";
import { frozenJsonCopy, sameJson } from "../formats/json.ts";
import type { Intent, IntentOrigin, Json, LocalWrite, UiNode, UiTree } from "../formats/tree.ts";
import { at, isThenable } from "../internal.ts";
import { codePointsWithin, type Handle, isHandleValue } from "../schema.ts";
import { acceptedBy } from "../validate/accepted.ts";
import {
  type ActionFacts,
  type CompiledValidator,
  factsOf,
  type LocalFacts,
  type PageFacts,
  UNKNOWN_VALIDATOR as UNKNOWN_VALIDATOR_MESSAGE,
  type ValidatorFacts,
} from "../validate/compile.ts";
import { complete } from "../validate/complete.ts";
import { type DragEntry, dragEntry, offeredPayloads, offers, type Payloads } from "../validate/drag.ts";
import { carriesCheck } from "../validate/intent.ts";
import { inPlacePrefix } from "../validate/patch.ts";
import { compileSchema, type SchemaCheck } from "../validate/schema.ts";
import { acceptedWithin, type ValidateTreeOptions } from "../validate/tree.ts";
import { type Announcements, type AnnouncePriority, createAnnouncements, type Speaker } from "./announce.ts";
import { type Bindings, compileBindings, evaluateBindings, type LocalState } from "./bindings.ts";
import {
  boundedJson,
  checkPage,
  DEFAULT_PAGE_BYTES,
  MAX_CURSOR,
  MAX_PAGE_BYTES,
  MIN_PAGE_BYTES,
  type ResourceFetcher,
  type ResourcePage,
  type ResourceReader,
} from "./page.ts";
import { RendererError } from "./registry.ts";
import { shareNodes } from "./share.ts";
import {
  type Bound,
  drawnShortcuts,
  NO_SHORTCUTS,
  nodeShortcuts,
  pickShortcut,
  type ShortcutEntry,
} from "./shortcuts.ts";
import type { Uploader } from "./upload.ts";
import {
  emptyViews,
  entryBytes,
  MAX_VIEW_BYTES,
  MAX_VIEW_ENTRIES,
  readViews,
  type View,
  type ViewMap,
  type ViewState,
} from "./view.ts";

/** What an event's intent does, as an implementation may read it (`confirm` and `irreversible` come from the action). */
export type EventMeta = Readonly<{
  type: "action" | "navigate" | "setLocal" | "setState";
  confirm: boolean;
  irreversible: boolean;
}>;

/**
 * A drop target as an implementation reads it (spec §11): the drop event it raises, the payload types it accepts, and
 * the payloads the rendered sources of those types offer now. `emit` on the drop event refuses any other value.
 */
export type DropTarget = {
  readonly event: string;
  readonly accepts: readonly string[];
  readonly offers: readonly DragValue[];
};

/** One drawable node: the validated, bound and projected facts a renderer needs, and nothing of the framework. */
export type NodeContext = {
  /** The tree node this context was built from; an adapter reports a failed implementation against it. */
  readonly node: UiNode;
  readonly id: string;
  readonly kind: string;
  readonly variant: string | undefined;
  /** Effective props: `bind` applied and validated; `refProps` hold the target's `domId`. */
  readonly props: Readonly<Record<string, Json>>;
  /** A DOM id for this node's element: stable across re-renders, unique per core. */
  readonly domId: string;
  readonly events: Readonly<Record<string, EventMeta>>;
  /** The node's shortcuts (spec §11), for `aria-keyshortcuts` or a hint; empty when it declares none. */
  readonly keys: readonly ShortcutEntry[];
  /** The payload the node offers as a drag source (spec §11); undefined when it declares none. */
  readonly drag: Drag | undefined;
  /** The node's drop target (spec §11); undefined when it declares none. */
  readonly drop: DropTarget | undefined;
  /**
   * The node's entry in the recipe and structure tables, `<kind>.<variant>` with its axis values
   * (`button.primary__critical`), defaults filled in: what `resolveDesign(…).part` takes.
   */
  readonly recipe: string;
  /** The one recipe class string for a declared slot; the root slot adds style-prop classes. */
  slot(name: string): string;
  /** The root's inline style-prop declarations. */
  readonly style: Readonly<Record<string, string>>;
  /**
   * Raises an event; a promise settles when the host's does. A `setLocal` event applies here and a `navigate` goes to
   * `onNavigate`; both return undefined.
   */
  emit(event: string, value?: Json): Promise<void> | undefined;
  /**
   * Queues `message` (1 to 256 code points) for the surface's live region of `priority` (default `polite`). It is
   * spoken as text, never parsed as markup, and reaches no host (spec §11). A bad message throws `RendererError`.
   */
  announce(message: string, options?: { readonly priority?: AnnouncePriority }): void;
  /** Child contexts that render: a node whose `when` is false is absent. */
  readonly items: readonly NodeContext[];
  /**
   * The validated reader for a handle prop of the node's kind (spec §11): the handle is the node's own validated
   * prop, and every page is checked against the resource's declared `row` before the read resolves. The same reader
   * is returned while the node's id and handle value are unchanged. A prop that is not a handle prop throws
   * `RendererError`.
   */
  resource(prop: string): ResourceReader;
  /**
   * Hands `bytes` to the app's uploader for the kept file resource `resource` (spec §11) and resolves its answer once
   * it is a handle of that resource. The core passes the bytes through untouched and never reads them. A resource that
   * is not a kept file resource, a missing `uploads`, a throwing uploader or a malformed answer rejects with
   * `RendererError` and raises `upload-rejected`.
   */
  upload(bytes: unknown, options: { readonly resource: string }): Promise<Handle<"file">>;
  /**
   * The node's view state (spec §11), when its kind declares `viewState`; undefined otherwise. `value` is the stored
   * value once it fits the kind's schema. `set` validates a whole value, stores it, redraws only this node and calls
   * `onViewState`; a value that does not fit changes nothing, returns false and raises `view-rejected`.
   */
  readonly view: View | undefined;
  /**
   * Present when the node's bindings failed, or a page read for one of its handles was rejected: draw the node
   * fallback instead of the implementation.
   */
  readonly fault: readonly LiveframeError[] | undefined;
};

/**
 * What the core reports to a host's `onEvent` (spec §11). Events hold ids, kinds, event names, revisions and
 * `LiveframeError`s, never prop, state or local values, which may be user data. The set may grow in a minor
 * release, so a handler ignores a `type` it does not know.
 */
export type SurfaceEvent = Readonly<
  | { type: "invalid-local" }
  | {
      /** An arrival that failed validation. `surfaceId` is the surface on screen, not read from the rejected input. */
      type: "arrival-rejected";
      surfaceId?: string;
      errors: readonly LiveframeError[];
    }
  | { type: "stale-revision"; surfaceId: string; revision: number; current: number }
  | {
      /**
       * `invalid-value`: the value does not fit the event's `carries`; `invalid-local`: it does not fit the local
       * schema; `no-confirm`: the action is confirm-required and the surface has no `confirm` hook, so nothing was
       * sent and no local write applied; `no-navigate`: the event navigates and the surface has no `onNavigate`. The
       * set of reasons may grow in a minor release.
       */
      type: "emit-rejected";
      nodeId: string;
      event: string;
      reason: "invalid-value" | "invalid-local" | "no-confirm" | "no-navigate";
    }
  | { type: "implementation-failed"; nodeId: string; kind: string }
  | { type: "binding-failed"; nodeId: string; prop?: string; errors: readonly LiveframeError[] }
  | { type: "confirm-dropped"; nodeId: string }
  | {
      /**
       * An emit held while another was in flight was not sent (spec §11): `not-offered` when the tree accepted by
       * then no longer offers an equal intent at that node and event, `surface-replaced` when another surface is
       * on screen, `queue-full` when the hold was full, `unmounted` when the surface was unmounted.
       */
      type: "emit-dropped";
      nodeId: string;
      event: string;
      reason: "not-offered" | "surface-replaced" | "queue-full" | "unmounted";
    }
  | {
      /** The host's `onIntent` or the app's `onNavigate` threw or its promise rejected. Neither the intent nor the error is carried. */
      type: "intent-failed";
      nodeId: string;
      event: string;
    }
  | {
      /** The announcement queue was full: the oldest message, raised by `nodeId`, was dropped unspoken. */
      type: "announcement-dropped";
      nodeId: string;
      reason: "queue-full";
    }
  | {
      /**
       * A page for the handle at `prop` failed its check (spec §11): the read rejected, nothing reached the
       * implementation, and the node draws its fallback until its handle value at `prop` changes.
       */
      type: "resource-rejected";
      nodeId: string;
      prop: string;
      errors: readonly LiveframeError[];
    }
  | {
      /** The app's fetcher threw or rejected, or the surface has no `resources`. The fetcher's error is not carried. */
      type: "resource-failed";
      nodeId: string;
      prop: string;
    }
  | {
      /**
       * An upload failed (spec §11): the resource is not a kept file resource, the surface has no `uploads`, the
       * uploader threw or rejected, or its answer was not a handle of the requested resource. Neither the bytes nor
       * the uploader's error is carried.
       */
      type: "upload-rejected";
      nodeId: string;
    }
  | {
      /** An implementation's view-state write did not fit the kind's `viewState` or the map's bounds; nothing changed. */
      type: "view-rejected";
      nodeId: string;
    }
  | {
      /**
       * A stored view-state value was dropped (spec §11): it did not fit the `viewState` of the kind its node now has,
       * that kind declares none, or the map crossed 256 entries or 64 KiB. The value itself is not carried.
       */
      type: "view-dropped";
      nodeId: string;
      errors: readonly LiveframeError[];
    }
  | {
      /**
       * More than one rendered node matched `key` at the step that won (spec §11): the first in tree order raised its
       * event. Raised once per key per accepted tree; the validator rejects such a pair unless `when` gates them.
       */
      type: "shortcut-conflict";
      key: string;
      nodeIds: readonly string[];
    }
  | {
      /** The tree's focus mark could not move focus: `no-element` when the node drew no element with its `domId` in this surface, `not-focusable` when the element did not take focus. */
      type: "focus-missed";
      nodeId: string;
      reason: "no-element" | "not-focusable";
    }
>;

/** What the surface shows now. A new object whenever anything a renderer reads changes. */
export type SurfaceSnapshot = {
  /** False after an arrival that failed validation: draw the whole-surface fallback. */
  readonly valid: boolean;
  readonly errors: readonly LiveframeError[];
  /** The accepted tree, kept across an invalid arrival so later revisions compare against it. */
  readonly tree: UiTree | undefined;
  /** The root's context; undefined before any tree, or when the root's `when` is false. */
  readonly root: NodeContext | undefined;
  readonly local: LocalState;
  /** The accepted tree's focus mark while the surface is valid (spec §11). */
  readonly focus?: string;
  /** Every shortcut of a rendered node, in tree order, while the surface is valid (spec §11); frozen. */
  readonly shortcuts: readonly ShortcutEntry[];
};

export type SurfaceCoreOptions = {
  /** The validated catalog the validator was compiled with. */
  readonly catalog: Catalog;
  readonly initialLocal?: Readonly<Record<string, Json>> | undefined;
  readonly validator: CompiledValidator;
  /**
   * Validation bounds passed to `validator.validateTree` on each arrival (defaults: 5,000 nodes, 64 depth,
   * 1 MiB). Read when a tree arrives, so an accessor keeps it current without rebuilding the core.
   */
  readonly limits?: ValidateTreeOptions["limits"];
  /**
   * Both callbacks are read when they are used, so a host may pass accessors to keep them current without
   * rebuilding the core.
   */
  readonly onIntent: (intent: Intent, origin: IntentOrigin) => unknown;
  readonly confirm?:
    | ((intent: Intent, meta: Readonly<{ confirm: boolean; irreversible: boolean }>) => Promise<boolean>)
    | undefined;
  /**
   * Performs a `navigate` event with the app's router (spec §8): `to` passed the app's navigation rule when the tree
   * was validated. Read when used. Never held by the emit queue or delayed by an event's rate. Without it, a
   * navigation is dropped and reported as `emit-rejected` with reason `no-navigate`.
   */
  readonly onNavigate?: ((to: string, origin: IntentOrigin) => unknown) | undefined;
  /** Prefix of every node's `domId`; unique per surface instance on a page. Default `lf`. */
  readonly domIdPrefix?: string;
  /**
   * Mints the `intentId` of each emit's origin: 16 to 64 characters of `[A-Za-z0-9_-]`, fresh per call. Read when
   * used. `/react` and `/dom` pass one built on `crypto.getRandomValues`; the bare core's default uses
   * `Math.random`, which is not unpredictable, so an app that embeds the core directly should pass its own.
   */
  readonly intentId?: (() => string) | undefined;
  /**
   * How many host emits are held while one is in flight (spec §11): an integer from 0 to 16, default 16. An emit is
   * in flight from the call to `onIntent` until the promise it returned settles, so `onIntent` should resolve once
   * the answering frame has been accepted. 0 sends every emit at once, as before 0.5.0.
   */
  readonly emitQueue?: number;
  /**
   * The timers behind an event's `debounceMs` or `throttleMs` and the announcement gap (spec §11). Read when used.
   * `/react` and `/dom` pass the platform's; without them a rated event sends at once and announcements are
   * written at once, in order.
   */
  readonly timers?:
    | {
        setTimeout(run: () => void, ms: number): unknown;
        clearTimeout(handle: unknown): void;
      }
    | undefined;
  /**
   * Receives a frozen event for each decision the core makes that a host would want to see. Read when used,
   * like the callbacks; a throw or a rejected promise is contained. Nothing is built while it is absent.
   */
  readonly onEvent?: ((event: SurfaceEvent) => unknown) | undefined;
  /**
   * The app's page fetcher for handle props (spec §11). It runs with the viewer's own session and authorises every
   * page; the core validates each answer before an implementation sees it. Read when used. Without it, a read
   * rejects and raises `resource-failed`.
   */
  readonly resources?: ResourceFetcher | undefined;
  /** The most JSON bytes one page may hold: an integer from 1 KiB to 16 MiB, default 1 MiB. Read when used. */
  readonly pageBytes?: number | undefined;
  /**
   * The app's uploader (spec §11): it sends `bytes` as the viewer, enforces the resource's `accept` and `maxBytes`
   * where they arrive, and answers a handle of the requested file resource. Read when used. Without it, an upload
   * rejects and raises `upload-rejected`.
   */
  readonly uploads?: Uploader | undefined;
  /**
   * The viewer's stored view state by node id (spec §11), at most 256 entries and 64 KiB. Read when the core is made
   * and on `readViewState()`. Each value is checked when its node is drawn; entries for nodes not in the tree are
   * kept. Without it, the core keeps the map for its own life.
   */
  readonly viewState?: ViewState | undefined;
  /**
   * Called with the whole next map, and the node that changed, after each accepted view-state write. The app saves
   * it; the library has no storage, debounce or timer. Read when used; a throw or a rejected promise is contained.
   */
  readonly onViewState?: ((next: ViewState, change: { readonly nodeId: string }) => unknown) | undefined;
};

export type SurfaceCore = {
  /**
   * Validates an arrival and applies the revision rules (spec §11): a lower revision of the same surface is
   * ignored, a different `surfaceId` replaces the tree and resets local state. Accepting the same input twice
   * does nothing, and it never notifies subscribers. It changes the core at once, so a framework may call it while
   * rendering only when every render it starts is committed; a render that is discarded leaves the core ahead.
   */
  accept(input: unknown): Result<SurfaceSnapshot>;
  snapshot(): SurfaceSnapshot;
  /** Calls `listener` after local state changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Marks the surface mounted so a confirmed intent may still dispatch; the returned function unmounts it. */
  attach(): () => void;
  /** Reports that the implementation of `node` threw, so the next arrival retries it instead of reusing it. */
  fail(node: UiNode): void;
  /**
   * Speaks queued announcements through the adapter's live regions, in order, clearing each after a gap so a repeat
   * is spoken again. Call it once the regions can be heard; the returned function stops and keeps the rest queued.
   */
  speak(speaker: Speaker): () => void;
  /**
   * Reads `viewState` again when it is not the map last read or last given to `onViewState` (spec §11): an adapter
   * calls it when the app supplies a new map. Nodes whose value changed are drawn again; an omitted map is ignored.
   */
  readViewState(): void;
  /**
   * Raises the event a chord picks (spec §11): a `"node"` shortcut of the focused node or an ancestor, innermost first,
   * else the first `"surface"` shortcut in tree order. It raises through the node's own `emit`, as a click does.
   * `allow`, when given, is asked about the picked node: a refusal raises nothing. Returns whether a node raised.
   */
  shortcut(key: string, focusedNodeId?: string, allow?: (nodeId: string) => boolean): boolean;
};

/**
 * An arrival checked against the committed surface but not yet applied (internal: `/react` only). `snapshot` is
 * what the surface shows once `commit` applies it; preparing changes nothing a host or `emit` can observe.
 */
export type Prepared = {
  readonly input: unknown;
  /** The committed snapshot this was prepared against. */
  readonly base: SurfaceSnapshot;
  readonly snapshot: SurfaceSnapshot;
  readonly result: Result<SurfaceSnapshot>;
};

/**
 * The core with `accept` split in two, for a framework whose renders can be discarded (React's concurrent
 * rendering): `prepare` runs while rendering and `commit` when the frame that draws it commits, so the core never
 * runs ahead of the screen. `accept(input)` is `commit(prepare(input))`.
 */
export type StagedSurfaceCore = SurfaceCore & {
  prepare(input: unknown): Prepared;
  commit(prepared: Prepared): Result<SurfaceSnapshot>;
};

const NONE: readonly string[] = Object.freeze([]);
const NO_READERS: ReadonlySet<UiNode> = new Set();
const NO_ERRORS: readonly LiveframeError[] = Object.freeze([]);
const NO_LOCAL: LocalState = Object.freeze({});
/** What every node without `events` or without `style` shares (both frozen, so no implementation can change them). */
const NO_EVENTS: Readonly<Record<string, EventMeta>> = Object.freeze({});
const NO_STYLE: Readonly<Record<string, string>> = Object.freeze({});
/** The `emit` of every node without `events`: its own returned before doing anything, as this does. */
const NO_EMIT: NodeContext["emit"] = () => undefined;
/** Every event meta, by intent type, then by `confirm * 2 + irreversible`: they hold no node data, so nodes share them. */
const metasOf = (type: EventMeta["type"]): readonly EventMeta[] =>
  [false, true].flatMap((confirm) =>
    [false, true].map((irreversible) => Object.freeze({ type, confirm, irreversible })),
  );
const METAS: Readonly<Record<EventMeta["type"], readonly EventMeta[]>> = {
  action: metasOf("action"),
  navigate: metasOf("navigate"),
  setLocal: metasOf("setLocal"),
  setState: metasOf("setState"),
};
const UNKNOWN_VALIDATOR: readonly LiveframeError[] = Object.freeze([
  Object.freeze({
    kind: "catalog-mismatch",
    pointer: "/validator",
    message: UNKNOWN_VALIDATOR_MESSAGE,
  }),
]);

/** An event's declared rate (spec §5): its period, and whether it throttles rather than debounces. */
type EventRate = { readonly ms: number; readonly throttle: boolean };

type KindSpec = {
  readonly definition: Definition;
  readonly eventChecks: ReadonlyMap<string, SchemaCheck | undefined>;
  /** The kind's rated events only. */
  readonly rates: ReadonlyMap<string, EventRate>;
  /** The props whose schema is a handle form; empty for most kinds. */
  readonly handles: ReadonlySet<string>;
  /** The compiled `viewState` check; undefined when the kind declares none. */
  readonly view: SchemaCheck | undefined;
  /** The `resource` every node of a kind with no handle prop shares: it refuses every prop, as a node's own did. */
  readonly noResource: NodeContext["resource"];
  /** By variant key: the entry's name, and its classes by declared slot, filled as `slot()` asks for them. */
  readonly recipes: Map<string, { readonly recipe: string; readonly classes: Map<string, string> }>;
};

const kindSpecs = new WeakMap<Catalog, ReadonlyMap<string, KindSpec>>();

function specsFor(catalog: Catalog): ReadonlyMap<string, KindSpec> {
  let specs = kindSpecs.get(catalog);
  if (!specs) {
    specs = new Map(
      catalog.definitions.map((definition) => [
        definition.kind,
        {
          noResource: (prop: string): never => {
            throw readFailure("unknown-name", at("/props", prop), `Not a handle prop of ${definition.kind}: ${prop}`);
          },
          definition,
          eventChecks: new Map(
            Object.entries(definition.events).map(([event, { carries }]) => [event, carriesCheck(carries)]),
          ),
          rates: new Map(
            Object.entries(definition.events).flatMap(([event, { debounceMs, throttleMs }]) => {
              const ms = throttleMs ?? debounceMs;
              return ms === undefined ? [] : [[event, { ms, throttle: throttleMs !== undefined }] as const];
            }),
          ),
          handles: new Set(
            Object.entries(definition.props.properties).flatMap(([prop, schema]) =>
              "type" in schema && schema.type === "handle" ? [prop] : [],
            ),
          ),
          view: definition.viewState ? compileSchema(definition.viewState) : undefined,
          recipes: new Map(),
        },
      ]),
    );
    kindSpecs.set(catalog, specs);
  }
  return specs;
}

/** Rewrites reference props from key-path ids to the targets' DOM ids; other props are untouched. */
function referencedProps(
  props: UiNode["props"],
  refProps: readonly string[] | undefined,
  prefix: string,
): UiNode["props"] {
  if (!refProps?.length) return props;
  const out: Record<string, unknown> = { ...props };
  for (const name of refProps) if (typeof out[name] === "string") out[name] = `${prefix}:${out[name]}`;
  return out as UiNode["props"];
}

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** A 22-character intent id over the base64url alphabet, one character from the low six bits of each byte. */
export function intentIdFrom(bytes: ArrayLike<number>): string {
  let id = "";
  for (let i = 0; i < 22; i++) id += ID_ALPHABET[(bytes[i] ?? 0) & 63];
  return id;
}

/** The bare core's id source: unique enough for one page, not unpredictable (spec §8). */
function weakIntentId(): string {
  return intentIdFrom(Array.from({ length: 22 }, () => Math.floor(Math.random() * 64)));
}

/**
 * The host's promise, when it returns one, with rejection contained: a failed intent must not
 * surface as an unhandled rejection from a primitive's `emit`. `failed` is told of a rejection, `after` of either.
 */
function settled(result: unknown, failed?: () => void, after?: () => void): Promise<void> | undefined {
  if (!isThenable(result)) return undefined;
  return Promise.resolve(result).then(
    () => after?.(),
    () => {
      failed?.();
      after?.();
    },
  );
}

/** What a node's last build read, so a rebuild skips it until one of those local values changes. */
type Entry = {
  /** The values of the subtree's `reads` that build saw, in order. */
  readonly seen: readonly unknown[];
  readonly context: NodeContext | undefined;
  /** The bound props of that build; undefined when the node binds nothing. */
  readonly props: Readonly<Record<string, Json>> | undefined;
  /** The `shown` count that build read; undefined when the node does not read `shown`. */
  readonly shown: number | undefined;
  /** The local state this entry was last built or found current under. */
  local: LocalState;
  /** The view epoch it was built under: a view value changed outside the tree since then (spec §11). */
  epoch: number;
};

/** What a node and its subtree read, found once per tree node. */
type Subtree = {
  /** The local keys the node or anything beneath it reads. */
  readonly reads: readonly string[];
  /** Whether the node's own `when` or `bind` reads `shown`. */
  readonly readsShown: boolean;
  /** The node's children that read `shown`. */
  readonly readers: ReadonlySet<UiNode>;
  /** Whether the node or anything beneath it carries a responsive style value (spec §6.4). */
  readonly responsive: boolean;
  /**
   * Whether any child or anything beneath it reads local state or `shown`, or carries a responsive style value:
   * the children of a node this one replaces are skipped by identity only when none does.
   */
  readonly childrenNoted: boolean;
};

/** Everything the core keeps for one tree node, found with one lookup. */
type NodeRecord = {
  /** The compiled bindings: null when the node binds nothing, undefined until first asked. */
  bindings: Bindings | null | undefined;
  /** What the node and its subtree read, undefined until first asked. */
  subtree: Subtree | undefined;
  /** The last build, undefined until the node is built and again once that build is dropped. */
  entry: Entry | undefined;
};

/** A host emit held while another is in flight: sent from a later tree only if it offers the same intent. */
type Held = {
  readonly intent: Intent;
  readonly origin: IntentOrigin;
  readonly value: Json | undefined;
  /** Settles the promise the held `emit` returned. */
  readonly done: () => void;
};

/** The facts the core reads from its validator, looked up once on first use. */
/** A rated event's latest act, waiting for its timer: everything `raise` needs, with the id minted for that act. */
type Pending = {
  readonly intent: Intent;
  readonly origin: IntentOrigin;
  readonly value: Json | undefined;
  readonly meta: EventMeta | undefined;
  readonly apply: (() => Intent | undefined) | undefined;
};

/** One node's rated event: its timer, the act it will send, and the `emit` promises that send settles. */
type Rate = { handle: unknown; pending: Pending | undefined; waiters: (() => void)[] };

type CoreFacts = {
  /** The validator's facts entry, which is also the key its walk records accepted trees under (spec §10). */
  readonly key: object;
  readonly actions: ActionFacts;
  readonly local: LocalFacts;
  readonly keys: readonly string[];
  readonly pages: ReadonlyMap<string, PageFacts>;
  readonly resources: ValidatorFacts["resources"];
  readonly offered: ValidatorFacts["offered"]["events"];
};

/**
 * Everything one surface core holds. The fields after the tables are every mutable binding of the core; the
 * module functions below read only the state they are passed, and the closure in `createStagedCore` writes it.
 */
type CoreState = {
  readonly options: SurfaceCoreOptions;
  readonly specs: ReadonlyMap<string, KindSpec>;
  /** Prefix of every `domId`. */
  readonly prefix: string;
  /** Applies `setLocal` or compound `local` writes (validated first; `defer` returns the commit callback). */
  readonly writeLocal: (
    node: UiNode,
    event: string,
    writes: readonly LocalWrite[],
    eventValue: unknown,
    defer?: boolean,
  ) => (() => void) | undefined;
  /** Pre-write local values keyed by name for `until: "revision"` writes, restored on next accepted revision. */
  readonly pendingRevert: Map<string, Json | undefined>;
  /** Rated events with a timer running, keyed by event and node id; created on the first rated emit. */
  rates: Map<string, Rate> | undefined;
  /** The validator's facts: read when first needed, so a core over a validator that never accepts a tree does no lookup. */
  known: CoreFacts | undefined;
  /** The most host emits held while one is in flight; 0 turns the queue off. */
  readonly limit: number;
  /** Called when an in-flight emit settles: sends what is held. Absent when the queue is off. */
  readonly settle: (() => void) | undefined;
  /** True while the surface is mounted: a confirmed intent dispatches only then. */
  mounted: boolean;
  /** True once the surface was unmounted and not mounted again: a held emit is dropped. */
  detached: boolean;
  /** True from the call to `onIntent` until the promise it returned settles. */
  inFlight: boolean;
  /** Host emits waiting, in order; created on the first hold. */
  held: Held[] | undefined;
  /** True while a confirmation is pending: a second confirmed intent is dropped. */
  confirming: boolean;
  readonly announcements: Announcements;
  local: LocalState;
  tree: UiTree | undefined;
  valid: boolean;
  errors: readonly LiveframeError[];
  root: NodeContext | undefined;
  snap: SurfaceSnapshot;
  /** The input last committed. */
  committed: { readonly input: unknown } | undefined;
  /** The input last validated, with its outcome. */
  checked: { readonly input: unknown; readonly arrival: Result<UiTree> } | undefined;
  /** The arrival last prepared. */
  staged: Prepared | undefined;
  /** Nodes whose page was rejected, by id: each draws its fallback while its handle at `prop` is unchanged. */
  pageFaults: Map<string, PageFault> | undefined;
  /** Each node's readers by prop, kept while the handle value is unchanged; created on the first `resource` call. */
  readers: Map<string, Map<string, { readonly handle: Json | undefined; readonly reader: ResourceReader }>> | undefined;
  /** Records a rejected page and redraws the node as its fallback. */
  readonly faultPage: (nodeId: string, fault: PageFault) => void;
  /** View state by node id (spec §11): the app's map as last read, with this surface's writes. */
  views: ViewMap;
  /** The `viewState` map last read, or the one last given to `onViewState`: the same object is not read again. */
  viewSource: unknown;
  /**
   * Bumped when view state changes for nodes the tree does not hold, or is dropped or read anew: no recorded build
   * from before is reused unchecked, so a node object that returns draws its current value.
   */
  viewEpoch: number;
  /** Values found to fit the kind named, so a stored value is checked once per kind. */
  readonly viewFits: WeakMap<object, string>;
  /** Validates and stores a node's view state; redraws only that node. */
  readonly writeView: (node: UiNode, check: SchemaCheck, next: unknown) => boolean;
};

type PageFault = { readonly prop: string; readonly handle: Json; readonly errors: readonly LiveframeError[] };

/** The validator's facts, read once per core; `undefined` for a validator this copy did not compile. */
function knownFacts(core: CoreState): CoreFacts | undefined {
  if (!core.known) {
    const found = factsOf(core.options.validator);
    if (found)
      core.known = {
        key: found,
        actions: found.actions,
        local: found.local,
        keys: Object.keys(found.local.schema.properties),
        pages: found.pages,
        resources: found.resources,
        offered: found.offered.events,
      };
  }
  return core.known;
}

function facts(core: CoreState): CoreFacts {
  const known = knownFacts(core);
  if (!known) throw new LiveframeFailure(UNKNOWN_VALIDATOR);
  return known;
}

function spec(core: CoreState, kind: string): KindSpec {
  const found = core.specs.get(kind);
  if (!found) throw new Error(`Unknown kind: ${kind}`);
  return found;
}

function notify(options: SurfaceCoreOptions, event: SurfaceEvent): void {
  const frozen = Object.freeze(event);
  try {
    settled(options.onEvent?.(frozen));
  } catch {
    // A host's logger must never break rendering.
  }
}

/** The value the last of `writes` to `key` resolved to, if any. */
function latest(writes: readonly { readonly key: string; readonly value: Json }[], key: string): Json | undefined {
  for (let i = writes.length - 1; i >= 0; i--) if (writes[i]?.key === key) return writes[i]?.value;
  return undefined;
}

/**
 * The local array after one membership write (spec §8): `add` appends a missing member, `remove` drops a present
 * one, `toggle` does whichever applies. An unchanged array is returned as itself; a non-array is undefined.
 */
function membership(current: Json | undefined, op: "add" | "remove" | "toggle", member: Json): Json | undefined {
  if (!Array.isArray(current)) return undefined;
  // Members are scalars, so identity is equality.
  const index = current.indexOf(member);
  if (index < 0) return op === "remove" ? current : [...current, member];
  return op === "add" ? current : current.filter((_, i) => i !== index);
}

/** An implementation bug: report it, then throw as `emit` always has. */
function rejected(core: CoreState, node: UiNode, event: string, reason: "invalid-value" | "invalid-local"): never {
  if (core.options.onEvent) notify(core.options, { type: "emit-rejected", nodeId: node.id, event, reason });
  throw new Error(`Invalid event value: ${node.kind}.${event}`);
}

/**
 * Calls the host's `onIntent`, containing a throw or a rejection and reporting either as `intent-failed`:
 * the host's failure is not the primitive's, so `emit` never throws for it and its promise never rejects.
 */
function hand(core: CoreState, intent: Intent, origin: IntentOrigin): Promise<void> | undefined {
  const { options } = core;
  const failed = options.onEvent
    ? () => notify(options, { type: "intent-failed", nodeId: origin.nodeId, event: origin.event })
    : undefined;
  try {
    const sent = settled(options.onIntent(intent, origin), failed, core.settle);
    if (sent && core.settle) core.inFlight = true;
    return sent;
  } catch {
    failed?.();
    return undefined;
  }
}

/**
 * Hands a navigation to the app's router, outside the emit queue and event rates (spec §8). A missing `onNavigate`
 * is reported as `no-navigate`; a throw or a rejected promise as `intent-failed`. Neither is the primitive's failure.
 */
function navigate(core: CoreState, to: string, origin: IntentOrigin): undefined {
  const { options } = core;
  const { onNavigate } = options;
  const { nodeId, event } = origin;
  if (!onNavigate) {
    if (options.onEvent) notify(options, { type: "emit-rejected", nodeId, event, reason: "no-navigate" });
    return undefined;
  }
  const failed = options.onEvent ? () => notify(options, { type: "intent-failed", nodeId, event }) : undefined;
  try {
    settled(onNavigate(to, origin), failed);
  } catch {
    failed?.();
  }
  return undefined;
}

function dropped(
  core: CoreState,
  origin: IntentOrigin,
  reason: "not-offered" | "surface-replaced" | "queue-full" | "unmounted",
) {
  const { options } = core;
  if (options.onEvent) notify(options, { type: "emit-dropped", nodeId: origin.nodeId, event: origin.event, reason });
}

/**
 * Sends a host emit, or holds it while another is in flight (spec §11). A held emit's promise settles once it is
 * sent and settled, or dropped; it never rejects.
 */
function send(
  core: CoreState,
  intent: Intent,
  origin: IntentOrigin,
  value: Json | undefined,
): Promise<void> | undefined {
  if (!core.inFlight && !core.held?.length) return hand(core, intent, origin);
  core.held ??= [];
  if (core.held.length >= core.limit) {
    dropped(core, origin, "queue-full");
    return undefined;
  }
  const { held } = core;
  return new Promise((done) => void held.push({ intent, origin, value, done }));
}

/** The drawn context of node `id`, or undefined when no drawn node has it. */
function drawn(item: NodeContext | undefined, id: string): NodeContext | undefined {
  if (!item || item.id === id) return item;
  for (const child of item.items) {
    const found = drawn(child, id);
    if (found) return found;
  }
  return undefined;
}

/**
 * A held emit against the tree accepted by now: its node must still offer, for the same event, an intent equal to
 * the held one, which is then raised with this tree's revision and the held id and confirmation. Only the surface
 * core does this; a host or a transport never rewrites an origin (spec §7.7 H2).
 */
function reoffered(
  core: CoreState,
  held: Pick<Held, "intent" | "origin" | "value">,
): { intent: Intent; origin: IntentOrigin } | "not-offered" | "surface-replaced" | "unmounted" {
  const { tree } = core;
  const { origin } = held;
  if (core.detached) return "unmounted";
  if (!tree || tree.surfaceId !== origin.surfaceId) return "surface-replaced";
  const node = core.valid ? drawn(core.root, origin.nodeId) : undefined;
  const offered =
    node && !node.fault && node.node.events && Object.hasOwn(node.node.events, origin.event)
      ? node.node.events[origin.event]
      : undefined;
  if (!offered || offered.type === "setLocal" || offered.type === "navigate") return "not-offered";
  const intent = complete(offered, held.value, core.local);
  if (!sameJson(intent, held.intent)) return "not-offered";
  return { intent, origin: Object.freeze({ ...origin, revision: tree.revision }) };
}

/** Sends held emits in order until one is in flight. */
function release(core: CoreState): void {
  core.inFlight = false;
  const { held } = core;
  while (!core.inFlight && held?.length) {
    const next = held.shift() as Held;
    const found = reoffered(core, next);
    if (typeof found === "string") {
      dropped(core, next.origin, found);
      next.done();
      continue;
    }
    const sent = hand(core, found.intent, found.origin);
    if (sent) sent.then(next.done);
    else next.done();
  }
}

/**
 * Hands a completed intent to the host. Confirmation gates only this call: for an action asking for it, the
 * host's `confirm` decides first, one confirmation at a time, a surface unmounted meanwhile drops the intent, and
 * an approved intent's origin carries `confirmed: true`. `emit` has already refused a confirm-required action on a
 * surface without `confirm`. The returned promise never rejects.
 */
function raise(
  core: CoreState,
  intent: Intent,
  origin: IntentOrigin,
  meta: { confirm: boolean; irreversible: boolean } | undefined,
  value: Json | undefined,
  onApprove?: () => Intent | undefined,
): Promise<void> | undefined {
  const { options } = core;
  const { confirm } = options;
  if (!confirm || !meta?.confirm) return send(core, onApprove?.() ?? intent, origin, value);
  if (core.confirming) {
    if (options.onEvent) notify(options, { type: "confirm-dropped", nodeId: origin.nodeId });
    return undefined;
  }
  core.confirming = true;
  const confirmationMeta = Object.freeze({ confirm: meta.confirm, irreversible: meta.irreversible });
  return (async () => {
    let approved = false;
    try {
      approved = await confirm(intent, confirmationMeta);
    } catch {
      // A failed confirmation is a cancellation.
    } finally {
      core.confirming = false;
    }
    if (!approved) return;
    if (!core.mounted) {
      if (options.onEvent) notify(options, { type: "confirm-dropped", nodeId: origin.nodeId });
      return;
    }
    const final = (core.tree?.surfaceId === origin.surfaceId ? onApprove?.() : undefined) ?? intent;
    await send(core, final, Object.freeze({ ...origin, confirmed: true as const }), value);
  })();
}

/**
 * Delays a rated host emit (spec §11). Debounce keeps the latest act and restarts the timer on each one; throttle
 * sends the first act at once and the latest act at the end of each window in which one arrived. Confirmation and
 * the queue apply when the delayed act is sent, against the tree accepted by then.
 */
function delay(
  core: CoreState,
  timers: NonNullable<SurfaceCoreOptions["timers"]>,
  { ms, throttle }: EventRate,
  act: Pending,
): Promise<void> | undefined {
  const key = `${act.origin.event} ${act.origin.nodeId}`;
  core.rates ??= new Map();
  const rates = core.rates;
  const open = rates.get(key);
  const run = () => tick(core, key, ms, throttle);
  if (throttle && !open) {
    rates.set(key, { handle: timers.setTimeout(run, ms), pending: undefined, waiters: [] });
    return raise(core, act.intent, act.origin, act.meta, act.value, act.apply);
  }
  const rate = open ?? { handle: undefined, pending: undefined, waiters: [] };
  rate.pending = act;
  if (!throttle) {
    if (open) timers.clearTimeout(rate.handle);
    rate.handle = timers.setTimeout(run, ms);
  }
  rates.set(key, rate);
  return new Promise((done) => void rate.waiters.push(done));
}

/**
 * Sends a checked event's intent (spec §8, §11): a navigation to the app's router, anything else to `offer` once its
 * local writes are staged; a confirm-required event on a surface that cannot confirm sends and writes nothing.
 */
function deliver(
  core: CoreState,
  node: UiNode,
  tree: UiTree,
  rates: ReadonlyMap<string, EventRate>,
  meta: EventMeta | undefined,
  intent: Exclude<NonNullable<NonNullable<UiNode["events"]>[string]>, { readonly type: "setLocal" }>,
  event: string,
  value: Json | undefined,
): Promise<void> | undefined {
  const originOf = () =>
    Object.freeze({
      surfaceId: tree.surfaceId,
      revision: tree.revision,
      nodeId: node.id,
      event,
      intentId: (core.options.intentId ?? weakIntentId)(),
    });
  if (intent.type === "navigate") return navigate(core, intent.to, originOf());
  // Nobody can confirm: send nothing and write nothing (spec §11).
  if (meta?.confirm && !core.options.confirm) {
    if (core.options.onEvent)
      notify(core.options, { type: "emit-rejected", nodeId: node.id, event, reason: "no-confirm" });
    return undefined;
  }
  const written = intent.local?.length
    ? core.writeLocal(node, event, intent.local, value, Boolean(meta?.confirm))
    : undefined;
  // A confirmed event applies its writes after approval, so a `fromLocal` read is completed again then (spec §8).
  const apply = written
    ? () => {
        written();
        return intent.fromLocal === undefined ? undefined : complete(intent, value, core.local);
      }
    : undefined;
  return offer(core, rates, complete(intent, value, core.local), originOf(), meta, value, apply);
}

/** Raises an act's host intent, through its event's rate when the kind declares one and the core has timers. */
function offer(
  core: CoreState,
  rates: ReadonlyMap<string, EventRate>,
  intent: Intent,
  origin: IntentOrigin,
  meta: EventMeta | undefined,
  value: Json | undefined,
  apply: (() => Intent | undefined) | undefined,
): Promise<void> | undefined {
  const { timers } = core.options;
  const rate = timers && rates.size ? rates.get(origin.event) : undefined;
  if (!timers || !rate) return raise(core, intent, origin, meta, value, apply);
  return delay(core, timers, rate, { intent, origin, value, meta, apply });
}

/** A rated event's timer ran: send its pending act, and keep a throttle window open while acts arrive. */
function tick(core: CoreState, key: string, ms: number, throttle: boolean): void {
  const rate = core.rates?.get(key);
  const timers = core.options.timers;
  if (!rate) return;
  const { pending, waiters } = rate;
  if (throttle && pending && timers) {
    rate.pending = undefined;
    rate.waiters = [];
    rate.handle = timers.setTimeout(() => tick(core, key, ms, throttle), ms);
  } else core.rates?.delete(key);
  if (!pending) return;
  const done = () => {
    for (const waiter of waiters) waiter();
  };
  const found = reoffered(core, pending);
  if (typeof found === "string") {
    dropped(core, pending.origin, found);
    done();
    return;
  }
  const sent = raise(core, found.intent, found.origin, pending.meta, pending.value, pending.apply);
  if (sent) sent.then(done);
  else done();
}

/** The surface unmounted: stop every rated timer and drop what each would have sent. */
function dropRates(core: CoreState): void {
  const { rates } = core;
  if (!rates) return;
  core.rates = undefined;
  for (const rate of rates.values()) {
    core.options.timers?.clearTimeout(rate.handle);
    if (rate.pending) dropped(core, rate.pending.origin, "unmounted");
    for (const waiter of rate.waiters) waiter();
  }
}

/** Each accepted tree's nodes by id, built when a page read first needs one. */
const nodeIndexes = new WeakMap<UiTree, ReadonlyMap<string, UiNode>>();

function nodeIndex(tree: UiTree): ReadonlyMap<string, UiNode> {
  let index = nodeIndexes.get(tree);
  if (!index) {
    const found = new Map<string, UiNode>();
    const pending: UiNode[] = [tree.root];
    for (let node = pending.pop(); node; node = pending.pop()) {
      found.set(node.id, node);
      if (node.children) pending.push(...node.children);
    }
    index = found;
    nodeIndexes.set(tree, index);
  }
  return index;
}

function readFailure(kind: LiveframeError["kind"], pointer: string, message: string): RendererError {
  return new RendererError([{ kind, pointer, message }]);
}

/**
 * The validated read (spec §11): the handle is the node's validated prop, the fetcher is the app's, and the answer
 * is checked against the resource's `row` before the promise resolves. A read whose node has left the tree, whose
 * handle changed, or whose surface was replaced or unmounted rejects, and its answer is discarded unvalidated.
 */
async function readPage(
  core: CoreState,
  nodeId: string,
  prop: string,
  handle: Handle | undefined,
  request: { readonly cursor?: string; readonly limit: number },
): Promise<ResourcePage> {
  const pointer = at("/props", prop);
  if (!handle) throw readFailure("not-found", pointer, "The node holds no handle at this prop");
  const page = facts(core).pages.get(handle.of);
  if (!page) throw readFailure("unknown-name", pointer, `Not a kept collection resource: ${handle.of}`);
  const { limit, cursor } = request ?? {};
  if (!Number.isInteger(limit)) throw readFailure("invalid-prop", "/limit", "Expected an integer limit");
  if (cursor !== undefined && !(typeof cursor === "string" && codePointsWithin(cursor, MAX_CURSOR)))
    throw readFailure("invalid-prop", "/cursor", "Expected a cursor of at most 512 characters");
  const pageBytes = core.options.pageBytes ?? DEFAULT_PAGE_BYTES;
  if (!Number.isInteger(pageBytes) || pageBytes < MIN_PAGE_BYTES || pageBytes > MAX_PAGE_BYTES)
    throw readFailure("invalid-document", "/pageBytes", "Expected pageBytes from 1 KiB to 16 MiB");
  const clamped = Math.min(Math.max(limit, 1), page.maxPage);
  const surfaceId = core.tree?.surfaceId;
  const live = () => {
    const { tree } = core;
    const node = tree && !core.detached && tree.surfaceId === surfaceId ? nodeIndex(tree).get(nodeId) : undefined;
    return node !== undefined && sameJson(node.props[prop], handle);
  };
  const gone = () => readFailure("not-found", pointer, "The node left the surface before its page arrived");
  const failed = () => {
    if (core.options.onEvent) notify(core.options, { type: "resource-failed", nodeId, prop });
    return readFailure("render-failed", pointer, "The page could not be fetched");
  };
  if (!live()) throw gone();
  const fetcher = core.options.resources;
  if (!fetcher) throw failed();
  let answer: unknown;
  try {
    answer = await fetcher(
      Object.freeze({
        handle: Object.freeze({ $handle: handle.$handle, of: handle.of }),
        ...(cursor === undefined ? {} : { cursor }),
        limit: clamped,
      }),
    );
  } catch {
    throw live() ? failed() : gone();
  }
  if (!live()) throw gone();
  const checked = checkPage(answer, page.row, clamped, pageBytes);
  if (checked.ok) return checked.value;
  const errors = Object.freeze([...checked.errors]);
  core.faultPage(nodeId, { prop, handle, errors });
  if (core.options.onEvent) notify(core.options, { type: "resource-rejected", nodeId, prop, errors });
  throw new RendererError(errors);
}

/** The node's reader for a handle prop; the same object while its handle value is unchanged (spec §11). */
function readerOf(core: CoreState, node: UiNode, handles: ReadonlySet<string>, prop: string): ResourceReader {
  if (!handles.has(prop))
    throw readFailure("unknown-name", at("/props", prop), `Not a handle prop of ${node.kind}: ${prop}`);
  const value = node.props[prop];
  core.readers ??= new Map();
  let byProp = core.readers.get(node.id);
  const known = byProp?.get(prop);
  if (known && sameJson(known.handle, value)) return known.reader;
  const handle = isHandleValue(value) ? value : undefined;
  const reader: ResourceReader = Object.freeze({
    read: (request: { readonly cursor?: string; readonly limit: number }) =>
      readPage(core, node.id, prop, handle, request),
  });
  if (!byProp) {
    byProp = new Map();
    core.readers.set(node.id, byProp);
  }
  byProp.set(prop, { handle: value, reader });
  return reader;
}

/**
 * The upload (spec §11): the bytes go to the app's uploader untouched, and its answer reaches the implementation only
 * as a handle of the requested kept file resource. Every failure raises `upload-rejected` and carries no text.
 */
async function upload(
  core: CoreState,
  nodeId: string,
  bytes: unknown,
  options: { readonly resource: string },
): Promise<Handle<"file">> {
  const refuse = (kind: LiveframeError["kind"], pointer: string, message: string) => {
    if (core.options.onEvent) notify(core.options, { type: "upload-rejected", nodeId });
    return readFailure(kind, pointer, message);
  };
  const resource = options?.resource;
  if (typeof resource !== "string" || knownFacts(core)?.resources.get(resource)?.resource !== "file")
    throw refuse("unknown-name", "/resource", "Not a kept file resource");
  const uploader = core.options.uploads;
  if (!uploader) throw refuse("render-failed", "/resource", "The surface has no uploader");
  let answer: unknown;
  try {
    answer = await uploader(bytes, Object.freeze({ resource }));
  } catch {
    throw refuse("render-failed", "/resource", "The upload failed");
  }
  if (!isHandleValue(answer) || answer.of !== resource)
    throw refuse("invalid-prop", "/resource", "The uploader did not answer a handle of the requested resource");
  return Object.freeze({ $handle: answer.$handle, of: resource });
}

/** Drops a stored view-state value and reports why; the app learns of it through `view-dropped` only. */
function dropView(core: CoreState, nodeId: string, errors: readonly LiveframeError[]): void {
  const { views } = core;
  views.total -= views.bytes.get(nodeId) ?? 0;
  views.values.delete(nodeId);
  views.bytes.delete(nodeId);
  core.viewEpoch++;
  if (core.options.onEvent) notify(core.options, { type: "view-dropped", nodeId, errors: Object.freeze([...errors]) });
}

/**
 * The node's view (spec §11): its stored value once it fits the kind's `viewState`, checked once per value and kind.
 * A stored value for a kind that declares none, or one that does not fit, is dropped.
 */
function viewOf(core: CoreState, node: UiNode, check: SchemaCheck | undefined): View | undefined {
  const { values } = core.views;
  let value = values.size ? values.get(node.id) : undefined;
  if (value !== undefined && !(typeof value === "object" && value !== null && core.viewFits.get(value) === node.kind)) {
    const errors: LiveframeError[] = [];
    if (check) check(value, "", { errors, maxErrors: 20 });
    else errors.push({ kind: "unknown-name", pointer: "", message: `Kind ${node.kind} declares no viewState` });
    if (errors.length) {
      dropView(core, node.id, errors);
      value = undefined;
    } else core.viewFits.set(value as object, node.kind);
  }
  if (!check) return undefined;
  return Object.freeze({ value, set: (next: Json) => core.writeView(node, check, next) });
}

/**
 * Whether `value` fits what the event carries (spec §5). A handle carry takes a kept resource of its kind, which only
 * the validator's manifest knows, so it uses the validator's compiled check.
 */
function carried(
  core: CoreState,
  kind: string,
  definition: Definition,
  eventChecks: KindSpec["eventChecks"],
  event: string,
  value: unknown,
): boolean {
  const carries = definition.events[event]?.carries;
  const check =
    typeof carries === "object" && "handle" in carries
      ? facts(core).offered.get(kind)?.get(event)?.check
      : eventChecks.get(event);
  return check ? check(value, "", { errors: [], maxErrors: 1 }) : carriesValue(carries, value);
}

/** The payloads of the drawn sources, by the root context they were read from; built on first use per root. */
const payloadIndexes = new WeakMap<NodeContext, Payloads>();
const NO_PAYLOADS: Payloads = new Map();

/** What the rendered drag sources offer now: a node hidden by `when`, or faulted, offers nothing (spec §11). */
function drawnPayloads(core: CoreState): Payloads {
  const { root } = core;
  if (!root) return NO_PAYLOADS;
  let index = payloadIndexes.get(root);
  if (!index) {
    const sources: DragEntry[] = [];
    const visit = (context: NodeContext): void => {
      if (context.fault) return;
      const entry = context.drag && dragEntry(context.node as unknown as Record<string, unknown>, context.id);
      if (entry) sources.push(entry);
      for (const item of context.items) visit(item);
    };
    visit(root);
    index = sources.length ? offeredPayloads(sources) : NO_PAYLOADS;
    payloadIndexes.set(root, index);
  }
  return index;
}

/** A drop target whose `offers` reads the drawn sources when asked, so a source's `when` changing is seen. */
function dropTarget(core: CoreState, drop: NonNullable<UiNode["drop"]>): DropTarget {
  let read: { readonly index: Payloads; readonly values: readonly DragValue[] } | undefined;
  return Object.freeze({
    event: drop.event,
    accepts: drop.accepts,
    get offers() {
      const index = drawnPayloads(core);
      if (read?.index !== index)
        read = {
          index,
          values: Object.freeze([...new Set(drop.accepts.flatMap((type) => [...(index.get(type)?.keys() ?? [])]))]),
        };
      return read.values;
    },
  });
}

/**
 * A drop carries only a payload a rendered source offers to this target, and a reorder names two different rendered
 * children of this node (spec §11).
 */
function onScreen(
  core: CoreState,
  node: UiNode,
  definition: Definition,
  event: string,
  value: unknown,
  items: readonly NodeContext[],
): boolean {
  if (node.drop?.event === event && !offers(drawnPayloads(core), node.drop.accepts, value)) return false;
  return definition.events[event]?.role !== "reorder" || reorders(value, items);
}

/** `keys` with `reads` added; the set is allocated only once there is a key to add. */
function withKeys(keys: Set<string> | undefined, reads: readonly string[]): Set<string> | undefined {
  if (!reads.length) return keys;
  const out = keys ?? new Set<string>();
  for (const key of reads) out.add(key);
  return out;
}

/** The context of one node; `emit` reads the surface as it is when the event is raised, not when it was built. */
function context(
  core: CoreState,
  node: UiNode,
  props: UiNode["props"],
  items: readonly NodeContext[],
  fault?: readonly LiveframeError[],
): NodeContext {
  const { prefix } = core;
  const { catalog } = core.options;
  const { definition, eventChecks, rates, handles, view: viewCheck, recipes, noResource } = spec(core, node.kind);
  // Law 3's check runs for every node that carries style; a node without style has nothing to project.
  const projected = node.style ? styleDeclarations(node.style, catalog) : undefined;
  const styled = projected?.classes.length ? projected.classes.join(" ") : undefined;
  // Validated props are enum members, so the axis values are catalog names, never free strings.
  const variant = node.variant ?? definition.defaultVariant;
  const key = definition.axes ? joinVariant(variant, nodeAxisValues(definition, props)) : variant;
  let entry = recipes.get(key);
  if (!entry) {
    entry = { recipe: `${node.kind}.${key}`, classes: new Map() };
    recipes.set(key, entry);
  }
  const { recipe: recipeName, classes } = entry;
  let root: string | undefined;
  let events = NO_EVENTS;
  if (node.events) {
    const metas: Record<string, EventMeta> = {};
    for (const event in node.events) {
      const intent = node.events[event];
      if (!intent || !Object.hasOwn(node.events, event)) continue;
      const action = intent.type === "action" ? facts(core).actions.get(intent.name) : undefined;
      metas[event] = METAS[intent.type][(action?.confirm ? 2 : 0) + (action?.irreversible ? 1 : 0)] as EventMeta;
    }
    events = Object.freeze(metas);
  }
  const item: NodeContext = {
    node,
    id: node.id,
    kind: node.kind,
    variant: node.variant,
    props: referencedProps(props, definition.refProps, prefix),
    domId: `${prefix}:${node.id}`,
    events,
    keys: nodeShortcuts(node),
    drag: node.drag,
    drop: node.drop && dropTarget(core, node.drop),
    recipe: recipeName,
    slot(name) {
      if (name === "root" && root !== undefined) return root;
      let recipe = classes.get(name);
      if (recipe === undefined) {
        if (!definition.slots.includes(name as never)) throw new Error(`Undeclared slot: ${node.kind}.${name}`);
        // `key` already joins the axis values, so it is the variant `slotClass` would build from them.
        recipe = slotClass(node.kind, key, name);
        classes.set(name, recipe);
      }
      if (name !== "root") return recipe;
      root = styled ? `${recipe} ${styled}` : recipe;
      return root;
    },
    style: projected?.style ?? NO_STYLE,
    emit: node.events
      ? (event, value) => {
          const { tree } = core;
          if (!core.valid || !tree || !node.events || !Object.hasOwn(node.events, event)) return;
          const intent = node.events[event];
          if (!intent) return;
          if (
            !carried(core, node.kind, definition, eventChecks, event, value) ||
            !onScreen(core, node, definition, event, value, items)
          )
            rejected(core, node, event, "invalid-value");
          if (intent.type === "setLocal") {
            core.writeLocal(node, event, [intent], value);
            return;
          }
          return deliver(core, node, tree, rates, events[event], intent, event, value);
        }
      : NO_EMIT,
    announce(message, options) {
      core.announcements.announce(node.id, message, options);
    },
    resource: handles.size ? (prop) => readerOf(core, node, handles, prop) : noResource,
    upload: (bytes, options) => upload(core, node.id, bytes, options),
    view: viewOf(core, node, viewCheck),
    items,
    fault,
  };
  return item;
}

export function createSurfaceCore(options: SurfaceCoreOptions): SurfaceCore {
  return createStagedCore(options);
}

/** `createSurfaceCore` with `prepare` and `commit` exposed (internal: `/react` only). */
export function createStagedCore(options: SurfaceCoreOptions): StagedSurfaceCore {
  const { catalog, validator } = options;
  const failed = new WeakSet<UiNode>();
  /** Whether any node has failed: until one does, the reuse pass skips a subtree by identity alone. */
  let failures = false;
  /** One record per accepted tree node, keyed by its identity: a copy of a node has none. */
  const records = new WeakMap<UiNode, NodeRecord>();
  const listeners = new Set<() => void>();
  /** Accepted trees, by whether any node declares `keys`: a tree with none never walks its contexts for the list. */
  const keyed = new WeakMap<UiTree, boolean>();
  /** Each listed shortcut's context, by the snapshot's `shortcuts`; built with the list. */
  const raisers = new WeakMap<readonly ShortcutEntry[], readonly Bound<NodeContext>[]>();
  /** The keys whose conflict was reported, for the accepted tree they were reported under (spec §11). */
  let conflicts: { readonly tree: UiTree; readonly keys: Set<string> } | undefined;
  const limit = options.emitQueue ?? 16;
  if (!Number.isInteger(limit) || limit < 0 || limit > 16)
    throw new RangeError("emitQueue must be an integer from 0 to 16");
  const core: CoreState = {
    options,
    specs: specsFor(catalog),
    prefix: options.domIdPrefix ?? "lf",
    writeLocal,
    pendingRevert: new Map(),
    known: undefined,
    rates: undefined,
    limit,
    settle: limit ? () => release(core) : undefined,
    mounted: false,
    detached: false,
    inFlight: false,
    held: undefined,
    confirming: false,
    announcements: createAnnouncements(
      () => options.timers,
      (nodeId) => {
        if (options.onEvent) notify(options, { type: "announcement-dropped", nodeId, reason: "queue-full" });
      },
    ),
    local: NO_LOCAL,
    tree: undefined,
    valid: false,
    errors: NO_ERRORS,
    root: undefined,
    snap: Object.freeze({
      valid: false,
      errors: NO_ERRORS,
      tree: undefined,
      root: undefined,
      local: NO_LOCAL,
      shortcuts: NO_SHORTCUTS,
    }),
    committed: undefined,
    checked: undefined,
    staged: undefined,
    pageFaults: undefined,
    readers: undefined,
    faultPage,
    views: emptyViews(),
    viewSource: undefined,
    viewEpoch: 0,
    viewFits: new WeakMap(),
    writeView,
  };
  readViewState();

  function recordOf(node: UiNode): NodeRecord {
    let record = records.get(node);
    if (!record) {
      record = { bindings: undefined, subtree: undefined, entry: undefined };
      records.set(node, record);
    }
    return record;
  }

  function bindingsOf(node: UiNode, record: NodeRecord): Bindings | undefined {
    if (record.bindings === undefined) {
      const { local, keys } = facts(core);
      record.bindings = compileBindings(node, spec(core, node.kind).definition, local, keys) ?? null;
    }
    return record.bindings ?? undefined;
  }
  /**
   * The local keys read by a node or anything beneath it, its children that read `shown`, and whether it or
   * anything beneath it is responsive. When no child of `previous`, the node this one replaces, read anything or was
   * responsive, its children still in place neither read nor are, so only the others are looked at. A child is
   * matched with `previous`'s child of its id at its position, as in the build.
   */
  function subtreeOf(node: UiNode, record: NodeRecord, previous?: UiNode): Subtree {
    if (record.subtree) return record.subtree;
    const bindings = bindingsOf(node, record);
    let keys = withKeys(undefined, bindings?.reads ?? NONE);
    const readers: UiNode[] = [];
    const children = node.children ?? [];
    const old = previous?.children;
    const quiet = quietChildren(node, previous);
    let responsive = hasResponsiveStyle(node);
    let childrenNoted = false;
    // The quiet children an application kept in place are not visited at all.
    for (let i = quiet ? inPlacePrefix(children, quiet) : 0; i < children.length; i++) {
      const child = children[i] as UiNode;
      if (quiet?.[i] === child) continue;
      const prior = old?.[i];
      const below = subtreeOf(child, recordOf(child), prior?.id === child.id ? prior : undefined);
      responsive ||= below.responsive;
      childrenNoted ||= below.responsive || below.readsShown || below.reads.length > 0;
      keys = withKeys(keys, below.reads);
      if (below.readsShown) readers.push(child);
    }
    record.subtree = {
      reads: keys?.size ? Object.freeze([...keys]) : NONE,
      readsShown: bindings?.readsShown === true,
      readers: readers.length ? new Set(readers) : NO_READERS,
      responsive,
      childrenNoted,
    };
    return record.subtree;
  }

  /** The children of `previous`, the node `node` replaces, when none of them read anything or is responsive. */
  function quietChildren(node: UiNode, previous: UiNode | undefined): readonly UiNode[] | undefined {
    if (!previous || !node.children?.length) return undefined;
    const last = records.get(previous)?.subtree;
    return last && !last.childrenNoted ? previous.children : undefined;
  }

  type ResolvedWrite = { readonly key: string; readonly value: Json; readonly until?: "revision" };

  /**
   * Resolves each write to the key's next whole value and validates it against the local schema before
   * `core.local` changes (spec §8). `add`, `remove` and `toggle` act on the array an earlier write in the same
   * list left, else on `core.local`; `add` appends, and an add or remove that changes nothing keeps the array.
   */
  function resolveLocalWrites(
    node: UiNode,
    event: string,
    writes: readonly LocalWrite[],
    eventValue: unknown,
  ): ResolvedWrite[] {
    const checks = facts(core).local.checks;
    const resolved: ResolvedWrite[] = [];
    for (let i = 0; i < writes.length; i++) {
      const write = writes[i] as LocalWrite;
      const filled = Object.hasOwn(write, "value") ? write.value : eventValue;
      if (filled === undefined) rejected(core, node, event, "invalid-local");
      // An array the event carries is copied, so the primitive cannot change local state after the write.
      const value =
        write.op === undefined || write.op === "set"
          ? frozenJsonCopy(filled as Json)
          : membership(latest(resolved, write.key) ?? core.local[write.key], write.op, filled as Json);
      const check = checks.get(write.key);
      if (!check || value === undefined || !check(value, "", { errors: [], maxErrors: 1 }))
        rejected(core, node, event, "invalid-local");
      resolved.push({ key: write.key, value, ...(write.until ? { until: write.until } : {}) });
    }
    return resolved;
  }

  function commitLocalWrites(writes: readonly ResolvedWrite[]): void {
    const next: Record<string, Json> = { ...core.local };
    let changed = false;
    for (let i = 0; i < writes.length; i++) {
      const write = writes[i] as ResolvedWrite;
      if (write.until === "revision") {
        if (!core.pendingRevert.has(write.key)) core.pendingRevert.set(write.key, next[write.key]);
      } else if (core.pendingRevert.size) {
        core.pendingRevert.delete(write.key);
      }
      if (next[write.key] !== write.value) {
        next[write.key] = write.value;
        changed = true;
      }
    }
    if (!changed) return;
    core.local = Object.freeze(next);
    redraw();
  }

  /** Rebuilds the committed tree against the current local state and tells the subscribers. */
  function redraw(): void {
    core.root = core.tree ? build(core.tree.root, core.local) : undefined;
    const { valid, errors, tree, root, local } = core;
    core.snap = snapshotOf({ valid, errors, tree, root, local });
    for (const listener of [...listeners]) listener();
  }

  /**
   * Records a rejected page (spec §11) and redraws: the node and its ancestors lose their recorded builds, so the
   * node is built again as its fallback and every other node keeps its context.
   */
  function faultPage(nodeId: string, fault: PageFault): void {
    if (!core.tree) return;
    core.pageFaults ??= new Map();
    core.pageFaults.set(nodeId, fault);
    invalidate(new Set([nodeId]));
    redraw();
  }

  /**
   * Drops the recorded builds of the named nodes and their ancestors, so the next build draws them again and every
   * other node keeps its context. Returns whether any of them is in the tree.
   */
  function invalidate(ids: ReadonlySet<string>): boolean {
    const { tree } = core;
    if (!tree) return false;
    // Every child is visited, so each named node and every ancestor of one loses its entry.
    const visit = (node: UiNode): boolean => {
      let found = ids.has(node.id);
      for (const child of node.children ?? []) if (visit(child)) found = true;
      if (found) {
        const record = records.get(node);
        if (record) record.entry = undefined;
      }
      return found;
    };
    return visit(tree.root);
  }

  /** A view-state write (spec §11): validated and bounded, then stored, drawn and handed to `onViewState`. */
  function writeView(node: UiNode, check: SchemaCheck, next: unknown): boolean {
    const { views } = core;
    const copied = boundedJson(next, MAX_VIEW_BYTES);
    const before = views.values.get(node.id);
    const bytes = copied.ok ? entryBytes(node.id, copied.bytes) : 0;
    const total = views.total - (views.bytes.get(node.id) ?? 0) + bytes;
    if (
      !copied.ok ||
      !check(copied.value, "", { errors: [], maxErrors: 1 }) ||
      total > MAX_VIEW_BYTES ||
      (before === undefined && views.values.size >= MAX_VIEW_ENTRIES)
    ) {
      if (options.onEvent) notify(options, { type: "view-rejected", nodeId: node.id });
      return false;
    }
    if (before !== undefined && sameJson(before, copied.value)) return true;
    views.values.set(node.id, copied.value);
    views.bytes.set(node.id, bytes);
    views.total = total;
    if (typeof copied.value === "object" && copied.value !== null) core.viewFits.set(copied.value, node.kind);
    const record: ViewState = Object.freeze(Object.fromEntries(views.values));
    core.viewSource = record;
    if (invalidate(new Set([node.id]))) redraw();
    else core.viewEpoch++;
    try {
      settled(options.onViewState?.(record, Object.freeze({ nodeId: node.id })));
    } catch {
      // The app's store must never break rendering.
    }
    return true;
  }

  /** Reads a newly supplied `viewState` map and draws again the nodes whose value changed (spec §11). */
  function readViewState(): void {
    const supplied = options.viewState;
    if (supplied === undefined || supplied === core.viewSource) return;
    core.viewSource = supplied;
    const before = core.views.values;
    core.views = readViews(supplied, (nodeId, errors) => {
      if (options.onEvent) notify(options, { type: "view-dropped", nodeId, errors });
    });
    const after = core.views.values;
    if (after.size === before.size && [...after].every(([id, value]) => sameJson(before.get(id), value))) return;
    // Every recorded build is checked again; only nodes whose value changed get a new context.
    core.viewEpoch++;
    if (core.tree) redraw();
  }

  /** The errors of a rejected page while the node's handle at that prop is unchanged; a changed handle clears it. */
  function pageFault(node: UiNode): readonly LiveframeError[] | undefined {
    const recorded = core.pageFaults?.get(node.id);
    if (!recorded) return undefined;
    if (sameJson(node.props[recorded.prop], recorded.handle)) return recorded.errors;
    core.pageFaults?.delete(node.id);
    return undefined;
  }

  /** Forgets the faults and readers of nodes no longer in the tree, and all of them when the surface was replaced. */
  function forgetReads(replaced: boolean): void {
    const { tree } = core;
    for (const map of [core.pageFaults, core.readers]) {
      if (!map?.size) continue;
      if (replaced || !tree) map.clear();
      else {
        const index = nodeIndex(tree);
        for (const id of map.keys()) if (!index.has(id)) map.delete(id);
      }
    }
  }

  /** Local writes are applied by the renderer and never sent to the host (spec §8). */
  function writeLocal(
    node: UiNode,
    event: string,
    writes: readonly LocalWrite[],
    eventValue: unknown,
    defer = false,
  ): (() => void) | undefined {
    const resolved = resolveLocalWrites(node, event, writes, eventValue);
    if (defer) return () => commitLocalWrites(resolved);
    commitLocalWrites(resolved);
    return undefined;
  }

  /**
   * The drawn children, in order, when some read `shown` (spec §8): `shown` counts the drawn `when`-gated
   * children that do not read it, so its readers are built in a second pass and never change the count they read.
   */
  function countedItems(children: readonly UiNode[], readers: ReadonlySet<UiNode>, local: LocalState) {
    const others: (NodeContext | undefined)[] = [];
    let shown = 0;
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as UiNode;
      if (readers.has(child)) continue;
      const built = build(child, local);
      others[i] = built;
      if (built && !built.fault && child.when !== undefined) shown++;
    }
    const items: NodeContext[] = [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as UiNode;
      const built = readers.has(child) ? build(child, local, shown) : others[i];
      if (built) items.push(built);
    }
    return items;
  }

  /**
   * A node with children: its context is reused when its props and every child context are the same objects.
   * `previous` is the node this one replaces in the accepted tree. When that node was built under this same local
   * state and drew every child, a child that is still its own child object at the same position keeps the context
   * drawn for it then, by identity alone; the others are built, each against the previous node's child of its id
   * at its position.
   */
  function branch(
    node: UiNode,
    before: Entry | undefined,
    bound: Readonly<Record<string, Json>> | undefined,
    local: LocalState,
    readers: ReadonlySet<UiNode>,
    previous: UiNode | undefined,
  ): NodeContext {
    const children = node.children ?? [];
    const items = readers.size ? countedItems(children, readers, local) : drawnItems(node, local, previous);
    const prior = before?.context;
    const same =
      prior !== undefined &&
      !prior.fault &&
      prior.items.length === items.length &&
      prior.items.every((item, i) => item === items[i]) &&
      sameJson(before?.props, bound) &&
      prior.view?.value === storedView(node);
    return same ? prior : context(core, node, bound ?? node.props, items);
  }

  /** The view-state value stored for a node, fit or not yet checked. */
  function storedView(node: UiNode): Json | undefined {
    return core.views.values.size ? core.views.values.get(node.id) : undefined;
  }

  /** Each child's context, in order; a child still in place under `previous` keeps the one drawn for it. */
  function drawnItems(node: UiNode, local: LocalState, previous: UiNode | undefined): NodeContext[] {
    const children = node.children ?? [];
    const old = previous?.children ?? [];
    const reuse = drawnBefore(node, local, previous);
    // The children still in place from the first keep their contexts as one copy, as an append leaves them. Those an
    // application recorded as kept in place are not compared.
    let i = 0;
    if (reuse) {
      i = inPlacePrefix(children, old);
      while (i < children.length && children[i] === old[i]) i++;
    }
    const items: NodeContext[] = reuse ? reuse.slice(0, i) : [];
    for (; i < children.length; i++) {
      const child = children[i] as UiNode;
      const prior = old[i];
      const made =
        reuse && child === prior ? reuse[i] : build(child, local, 0, prior?.id === child.id ? prior : undefined);
      if (made) items.push(made);
    }
    return items;
  }

  /** The items `previous` drew under this same local state, when they line up with its children (it drew each one). */
  function drawnBefore(
    node: UiNode,
    local: LocalState,
    previous: UiNode | undefined,
  ): readonly NodeContext[] | undefined {
    if (!previous || previous === node || !node.children?.length) return undefined;
    const last = records.get(previous)?.entry;
    const context = last?.local === local && last.epoch === core.viewEpoch ? last.context : undefined;
    if (!context || context.fault) return undefined;
    return context.items.length === (previous.children?.length ?? 0) ? context.items : undefined;
  }

  /**
   * The validator decides first (spec §11: validate before reading any tree field). Only a tree it rejected at
   * `/catalogId`, or accepted although it names another catalog, is then reported by name as `catalog-mismatch`.
   */
  function named(input: unknown, arrival: Result<UiTree>): Result<UiTree> {
    let other = false;
    if (arrival.ok) other = arrival.value.catalogId !== catalog.catalogId;
    else if (arrival.errors.some((error) => error.pointer === "/catalogId")) {
      try {
        const claimed = (input as { catalogId?: unknown }).catalogId;
        other = typeof claimed === "string" && claimed !== catalog.catalogId;
      } catch {
        // A hostile getter is just an invalid tree.
      }
    }
    return other
      ? {
          ok: false,
          errors: [
            {
              kind: "catalog-mismatch",
              pointer: "/catalogId",
              message: "Tree names another catalog than this surface renders",
            },
          ],
        }
      : arrival;
  }

  function reportRejected(rejection: readonly LiveframeError[]): void {
    if (options.onEvent)
      notify(options, {
        type: "arrival-rejected",
        ...(core.tree ? { surfaceId: core.tree.surfaceId } : {}),
        errors: Object.freeze([...rejection]),
      });
  }

  function reportStale(arrived: UiTree, current: UiTree): void {
    if (options.onEvent)
      notify(options, {
        type: "stale-revision",
        surfaceId: arrived.surfaceId,
        revision: arrived.revision,
        current: current.revision,
      });
  }

  function reportBinding(node: UiNode, faults: readonly LiveframeError[]): void {
    const prop = /^\/(?:bind|props)\/([^/]+)/.exec(faults[0]?.pointer ?? "")?.[1];
    notify(options, {
      type: "binding-failed",
      nodeId: node.id,
      ...(prop === undefined ? {} : { prop }),
      errors: Object.freeze([...faults]),
    });
  }

  /**
   * The context of a node and its subtree, or undefined when a `when` hides it. A node is rebuilt only when
   * a local key it, or anything beneath it, reads has changed; an unchanged result keeps its identity so an
   * adapter's cache and a framework's reconciliation skip it. `previous` is the node this one replaces in the
   * accepted tree, if any (see `branch`).
   */
  function build(node: UiNode, local: LocalState, shown = 0, previous?: UiNode): NodeContext | undefined {
    const record = recordOf(node);
    const before = record.entry;
    const { reads, readers } = subtreeOf(node, record, previous);
    if (
      before &&
      before.epoch === core.viewEpoch &&
      (before.shown === undefined || before.shown === shown) &&
      (before.local === local || before.seen.every((value, i) => value === local[reads[i] as string]))
    ) {
      // Everything beneath reads only what was compared, so the recorded child contexts are current too.
      before.local = local;
      return before.context;
    }
    const bindings = bindingsOf(node, record);
    const evaluated = bindings ? evaluateBindings(node, bindings, local, validator, shown) : undefined;
    let result: NodeContext | undefined;
    let props: Readonly<Record<string, Json>> | undefined;
    const hidden = evaluated !== undefined && "hidden" in evaluated;
    const fault = hidden ? undefined : faultOf(node, evaluated);
    if (fault) result = faulted(node, before?.context, fault, evaluated !== undefined && "fault" in evaluated);
    else if (!hidden) {
      props = evaluated && "bound" in evaluated && evaluated.bound ? evaluated.props : undefined;
      result = branch(node, before, props, local, readers, previous);
    }
    const read = bindings?.readsShown ? shown : undefined;
    const seen = reads.length ? reads.map((key) => local[key]) : NONE;
    record.entry = { seen, context: result, props, shown: read, local, epoch: core.viewEpoch };
    return result;
  }

  /** A failed binding's errors, else a rejected page's while the node's handle is unchanged. */
  function faultOf(node: UiNode, evaluated: ReturnType<typeof evaluateBindings> | undefined) {
    if (evaluated && "fault" in evaluated) return evaluated.fault;
    return core.pageFaults?.size ? pageFault(node) : undefined;
  }

  /** The fallback context of a faulted node: the prior one when its errors are equal. A new binding fault is reported. */
  function faulted(
    node: UiNode,
    prior: NodeContext | undefined,
    fault: readonly LiveframeError[],
    binding: boolean,
  ): NodeContext {
    if (prior?.fault && sameJson(prior.fault, fault)) return prior;
    if (binding && options.onEvent) reportBinding(node, fault);
    return context(core, node, node.props, [], fault);
  }

  /** The snapshot of these fields: the committed one when nothing a renderer reads would change. */
  function snapshotOf(next: Omit<SurfaceSnapshot, "shortcuts" | "focus">): SurfaceSnapshot {
    const { snap } = core;
    const same =
      snap.valid === next.valid &&
      snap.tree === next.tree &&
      snap.root === next.root &&
      snap.local === next.local &&
      snap.errors === next.errors;
    if (same) return snap;
    const focus = next.valid ? next.tree?.focus : undefined;
    const shortcuts = shortcutsOf(next);
    return Object.freeze(focus === undefined ? { ...next, shortcuts } : { ...next, shortcuts, focus });
  }

  /** The list is walked again only when the rendered contexts changed, and never for a tree with no `keys`. */
  function shortcutsOf({ valid, tree, root }: Omit<SurfaceSnapshot, "shortcuts" | "focus">): readonly ShortcutEntry[] {
    if (!valid || !tree || !root || !keyed.get(tree)) return NO_SHORTCUTS;
    const { snap } = core;
    if (snap.valid && snap.root === root) return snap.shortcuts;
    const bound = drawnShortcuts(root);
    if (!bound.length) return NO_SHORTCUTS;
    const shortcuts = Object.freeze(bound.map(({ entry }) => entry));
    raisers.set(shortcuts, bound);
    return shortcuts;
  }

  /** Notes whether `shared`, accepted as `validated`, declares `keys`. */
  function noteKeys(shared: UiTree, validated: UiTree): void {
    keyed.set(shared, declaresKeys(validated));
  }

  /** Whether any node of an accepted tree declares `keys`: the walk's record says, else the tree is read once. */
  function declaresKeys(tree: UiTree): boolean {
    const record = acceptedBy(tree, knownFacts(core)?.key);
    if (record) return record.shortcuts.length > 0;
    const pending: UiNode[] = [tree.root];
    for (const node of pending) {
      if (node.keys) return true;
      if (node.children) pending.push(...node.children);
    }
    return false;
  }

  function shortcut(key: string, focusedNodeId?: string, allow?: (nodeId: string) => boolean): boolean {
    const { snap } = core;
    const bound = snap.shortcuts.length && snap.tree ? raisers.get(snap.shortcuts) : undefined;
    const found = bound && pickShortcut(bound, key, focusedNodeId);
    if (!found || !snap.tree) return false;
    const { picked, matched } = found;
    if (matched.length > 1) reportConflict(snap.tree, picked.entry.key, matched);
    if (allow && !allow(picked.entry.nodeId)) return false;
    void picked.context.emit(picked.entry.event);
    return true;
  }

  function reportConflict(tree: UiTree, key: string, nodeIds: readonly string[]): void {
    if (conflicts?.tree !== tree) conflicts = { tree, keys: new Set() };
    if (conflicts.keys.has(key)) return;
    conflicts.keys.add(key);
    if (options.onEvent) notify(options, { type: "shortcut-conflict", key, nodeIds: Object.freeze([...nodeIds]) });
  }

  /** Validates an input once, reporting a rejection when it is first seen, as `accept` always has. */
  function check(input: unknown): { readonly arrival: Result<UiTree>; readonly fresh: boolean } {
    const { checked } = core;
    if (checked && checked.input === input) return { arrival: checked.arrival, fresh: false };
    const { limits } = options;
    // A tree this validator already accepted, within these limits, is not walked again (spec §10).
    const arrival = named(
      input,
      acceptedWithin(input, knownFacts(core)?.key, limits)
        ? { ok: true, value: input as UiTree }
        : validator.validateTree(input, limits !== undefined ? { limits } : undefined),
    );
    core.checked = { input, arrival };
    if (!arrival.ok) reportRejected(arrival.errors);
    return { arrival, fresh: true };
  }

  type StagedPrepared = Prepared & { readonly accepted?: boolean };

  function revertedLocal(local: LocalState, pending: ReadonlyMap<string, Json | undefined>): LocalState {
    const next: Record<string, Json> = { ...local };
    for (const [key, previous] of pending) {
      if (previous === undefined) delete next[key];
      else next[key] = previous;
    }
    return Object.freeze(next);
  }

  function initialValues(local: LocalFacts, fresh: boolean): LocalState {
    if (options.initialLocal === undefined) return local.initial;
    const next = { ...local.initial };
    for (const [key, value] of Object.entries(options.initialLocal)) {
      if (local.checks.get(key)?.(value, "", { errors: [], maxErrors: 1 })) next[key] = frozenJsonCopy(value);
      else if (fresh) notify(options, { type: "invalid-local" });
    }
    return Object.freeze(next);
  }

  /** What `input` makes of the committed surface, without changing it. */
  function stage(input: unknown): StagedPrepared {
    const base = core.snap;
    const kept = (): StagedPrepared => ({
      input,
      base,
      snapshot: base,
      result: base.valid ? { ok: true, value: base } : { ok: false, errors: base.errors },
    });
    const rejected = (rejection: readonly LiveframeError[]): StagedPrepared => {
      const { tree, root, local } = core;
      const snapshot = snapshotOf({ valid: false, errors: rejection, tree, root, local });
      return { input, base, snapshot, result: { ok: false, errors: rejection } };
    };
    if (core.committed?.input === input) return kept();
    const { arrival, fresh } = check(input);
    if (!arrival.ok) return rejected(arrival.errors);
    const next = arrival.value;
    const { tree } = core;
    if (tree && tree.surfaceId === next.surfaceId && tree.revision > next.revision) {
      if (fresh) reportStale(next, tree);
      return kept();
    }
    let values = core.local;
    if (!tree || tree.surfaceId !== next.surfaceId) {
      try {
        values = initialValues(facts(core).local, fresh);
      } catch {
        if (fresh) reportRejected(UNKNOWN_VALIDATOR);
        return rejected(UNKNOWN_VALIDATOR);
      }
    } else if (core.pendingRevert.size > 0) {
      values = revertedLocal(core.local, core.pendingRevert);
    }
    const shared = shareNodes(tree, next, failures ? failed : undefined);
    noteKeys(shared, next);
    const root = build(shared.root, values, 0, tree?.root);
    // The build found the root's subtree, so `surfaceAttributes` reads the answer instead of walking the tree.
    noteResponsive(shared, (recordOf(shared.root).subtree as Subtree).responsive);
    const snapshot = snapshotOf({ valid: true, errors: NO_ERRORS, tree: shared, root, local: values });
    return { input, base, snapshot, result: { ok: true, value: snapshot }, accepted: true };
  }

  function prepare(input: unknown): Prepared {
    const { staged } = core;
    if (staged && staged.input === input && staged.base === core.snap) return staged;
    core.staged = stage(input);
    return core.staged;
  }

  function commit(prepared: Prepared): Result<SurfaceSnapshot> {
    // Local state changed after it was prepared: apply the same input to the surface as it is now.
    const applied = (prepared.base === core.snap ? prepared : stage(prepared.input)) as StagedPrepared;
    if (applied.accepted && core.pendingRevert.size > 0) core.pendingRevert.clear();
    core.committed = { input: applied.input };
    core.staged = undefined;
    ({
      valid: core.valid,
      errors: core.errors,
      tree: core.tree,
      root: core.root,
      local: core.local,
    } = applied.snapshot);
    const replaced = prepared.base.tree?.surfaceId !== core.tree?.surfaceId;
    core.snap = applied.snapshot;
    if (applied.accepted && (core.pageFaults?.size || core.readers?.size)) forgetReads(replaced);
    return applied.result;
  }

  return {
    accept: (input) => commit(prepare(input)),
    prepare,
    commit,
    snapshot: () => core.snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    attach() {
      core.mounted = true;
      core.detached = false;
      return () => {
        core.mounted = false;
        core.detached = true;
        dropRates(core);
      };
    },
    fail(node) {
      failed.add(node);
      failures = true;
      if (options.onEvent) notify(options, { type: "implementation-failed", nodeId: node.id, kind: node.kind });
    },
    speak: (speaker) => core.announcements.speak(speaker),
    readViewState,
    shortcut,
  };
}

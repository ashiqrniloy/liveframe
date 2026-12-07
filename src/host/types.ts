import type { LiveframeError } from "../errors.ts";
import type { Capabilities } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import type { Manifest } from "../formats/manifest.ts";
import type { ActionStatus, Json, UiTree } from "../formats/tree.ts";
import type { TreePatch } from "../formats/tree-patch.ts";
import type { Runner } from "../preview/runner.ts";
import type { RenderCache } from "./render-cache.ts";
import type { Store, verifiedPackages } from "../store/index.ts";
import type { TemplateLimits } from "../template/render.ts";
import type { CompiledValidator } from "../validate/compile.ts";

/**
 * The installed documents a host renders against, keyed by `catalogId` (spec §7.7). `urlHosts` narrows every
 * `url` rule for this deployment, as `compileValidator({ urlHosts })` does; the runner receives it too.
 */
export type Installs = Readonly<
  Record<
    string,
    { readonly catalog: Catalog; readonly capabilities: Capabilities; readonly urlHosts?: readonly string[] }
  >
>;

/**
 * One source read a manifest asks for, bound to this render's inputs. `resolve` answers it under `id`: the `alias` for
 * `renderPlacement`, and an opaque key unique within the page for `renderPlacements`.
 */
export type SourceCall = {
  readonly id: string;
  readonly placementId: string;
  readonly alias: string;
  readonly source: string;
  readonly params: Json;
};

/** What the host's resolver reports for one call. A failure becomes the widget's `sourceOutcome` envelope. */
export type SourceResult =
  | { readonly ok: true; readonly value: Json }
  | {
      readonly ok: false;
      readonly reason: "unauthorized" | "unavailable" | "stale" | "failed";
      readonly message?: string;
    }
  /** Not read yet: shown only to a source declared with `sourceOutcome(result, { pending: true })`. */
  | { readonly ok: false; readonly reason: "pending" };

/**
 * What a host injects once and spreads into every call. The library keeps none of it: no call reads
 * anything but its arguments and these effects.
 */
export type HostWiring<V> = {
  readonly store: Store;
  readonly runner: Runner;
  readonly installs: Installs;
  /**
   * Resolve as the viewer, answering each call under its `id`. A rejection, a missing `id`, or a `pending` answer
   * carrying a `value` counts as `failed`.
   */
  readonly resolve: (calls: readonly SourceCall[], viewer: V) => Promise<Readonly<Record<string, SourceResult>>>;
  readonly verified?: ReturnType<typeof verifiedPackages>;
  /**
   * The app's admission policy (spec §7.7): called with the verified identity of the package and of each library,
   * before any runner call, state write or dispatch. Anything but `true`, including a throw, refuses the load as
   * `not-admitted`. Signatures, allowlists and revocation are the app's; key any cache by `hash`.
   */
  readonly admit?: (
    pkg: { readonly id: string; readonly version: string; readonly hash: string },
    viewer: V,
  ) => boolean | Promise<boolean>;
  readonly runOptions?: { readonly timeoutMs?: number; readonly limits?: TemplateLimits; readonly debug?: boolean };
  /**
   * Share one render among viewers whose render inputs are equal (spec §7.7 R7a): the runner runs and R9 validates
   * once per install, `renderKey` and run options, and each viewer gets the tree in its own `surfaceId` and
   * `revision`. Sources are still read as each viewer first.
   */
  readonly renderCache?: RenderCache;
  /**
   * Send `prop`, `splice` and multi-node `insert` operations in R10's patch where they are smaller (spec §9.1).
   * A client older than 0.5.0 rejects them: leave this off until every client is 0.5.0 or later.
   */
  readonly finePatches?: boolean;
  /** Receives a frozen event per decision; ids, kinds, reasons and errors, never values. A throw is contained. */
  readonly onEvent?: (event: HostEvent) => unknown;
};

/**
 * The last tree the host accepted for one surface. The host stores it, hands it back as `previous`
 * and `served`, and may keep its data fields wherever it likes; `validator` and `manifest` are process-local.
 */
export type Served = {
  readonly placementId: string;
  readonly scope: string;
  readonly tree: UiTree;
  /** `renderKey` of the inputs the tree was rendered from. */
  readonly key: string;
  /** Equals `tree.revision`. */
  readonly revision: number;
  /** Compiled for exactly this package and catalog; `checkOffered` trusts it. */
  readonly validator: CompiledValidator;
  readonly package: { readonly id: string; readonly version: string; readonly hash: string };
  /** The state the tree was rendered from. */
  readonly state: Json;
  /** What `dependents` reads: the manifest's source bindings, resolved for this render. */
  readonly bound: Readonly<Record<string, { readonly source: string; readonly params: Json }>>;
  /** The verified package's frozen manifest, shared by reference: what the client needs to draw the tree. Process-local. */
  readonly manifest: Manifest;
};

/**
 * What one `renderPlacement` call produced. `patch`, `reset` and `migrated` belong to this call, never to `served`.
 * A skipped render (spec §7.7 R6) is `{ served: previous, skipped: true }`, with `served` the very object passed in:
 * nothing new to send.
 */
export type Rendered =
  | { readonly served: Served; readonly skipped: true }
  | {
      readonly served: Served;
      readonly skipped: false;
      /** `previous` → `served.tree`, when computable. The transport decides whether the client can take it. */
      readonly patch?: TreePatch;
      /** The stored state failed its schema and the initial state was used. */
      readonly reset?: readonly LiveframeError[];
      /** The stored state failed its schema and the manifest's `migrateState` produced the state used; these are the original failures. The host persists the migrated state if it wants. */
      readonly migrated?: readonly LiveframeError[];
    };

/** Statuses of the host's actions by result key (spec §8). */
export type Actions = Readonly<Record<string, ActionStatus>>;

/**
 * What `renderPlacement` and `handleIntent` report. Events hold ids, kinds, reasons and `LiveframeError`s, never
 * state, params, source data, intent arguments or action values by default. Setting `runOptions.debug`
 * lets render failures include untrusted author text that may contain those values. The set may grow
 * in a minor release, so a handler ignores a `type` it does not know.
 */
export type HostEvent = Readonly<
  | { type: "render-skipped"; placementId: string; revision: number }
  /** R7a found a render for equal inputs and served it in this placement's frame. */
  | { type: "render-shared"; placementId: string; revision: number }
  | { type: "state-reset"; placementId: string; errors: readonly LiveframeError[] }
  | { type: "state-migrated"; placementId: string; errors: readonly LiveframeError[] }
  | {
      type: "source-failed";
      placementId: string;
      alias: string;
      source: string;
      reason: "unauthorized" | "unavailable" | "stale" | "failed" | "invalid-result";
    }
  | { type: "source-pending"; placementId: string; alias: string; source: string }
  | { type: "tree-rejected"; placementId: string; errors: readonly LiveframeError[] }
  | { type: "load-failed"; placementId: string; errors: readonly LiveframeError[] }
  | { type: "render-failed"; placementId: string; errors: readonly LiveframeError[] }
  | {
      type: "intent-refused";
      placementId: string;
      reason:
        | "stale"
        | "not-offered"
        | "unconfirmed"
        | "duplicate"
        | "busy"
        | "unauthorized"
        | "handle"
        | "invalid-state"
        | "limit"
        | "conflict";
      errors?: readonly LiveframeError[];
    }
  | { type: "action-failed"; placementId: string; action: string; error?: string }
  | { type: "publish-failed"; placementId: string; error?: string }
  /** `createSession` read a record it could not revive, or one for another placement or scope, and rendered afresh. */
  | { type: "session-unrevivable"; placementId: string; errors: readonly LiveframeError[] }
>;

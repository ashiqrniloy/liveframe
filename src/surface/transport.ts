// The client transport (spec §11): the browser half of a host, over frames the app decodes. Host-API-free: it imports
// no DOM, `fetch` or framework, and defines no wire encoding.
import type { LiveframeError } from "../errors.ts";
import type { Manifest } from "../formats/manifest.ts";
import type { Intent, IntentOrigin, UiTree } from "../formats/tree.ts";
import type { CompiledValidator } from "../validate/compile.ts";
import { validatePatched } from "../validate/patched.ts";
import type { ValidateTreeOptions } from "../validate/tree.ts";

/** What `onIntent` posts through `send`: the intent, its origin and every revision the client has drawn. */
export type TransportPost = {
  readonly intent: Intent;
  readonly origin: IntentOrigin;
  readonly accepted: Readonly<Record<string, number>>;
};

/** Why the transport set a frame or a request aside. The last valid view stays drawn in every case. */
export type TransportReport =
  | {
      readonly type: "frame-ignored";
      readonly reason: "malformed" | "unknown-placement";
      readonly placementId?: string;
    }
  | { readonly type: "patch-failed"; readonly placementId: string; readonly errors: readonly LiveframeError[] }
  | { readonly type: "request-failed"; readonly placementId: string };

export type TransportOptions = {
  /** The placement ids this transport serves; a frame for any other is ignored. */
  readonly placements: readonly string[];
  /** Post an intent to the host. Its promise settles the emit (spec §11), so resolve once the answer is received. */
  readonly send: (placementId: string, post: TransportPost) => unknown;
  /** Ask the host for the whole tree of a placement, after a gap. Its frames come back through `receive`. */
  readonly request: (placementId: string) => unknown;
  /** Hand a tree to the adapter, whose surface validates it (law 2). `false` means it was rejected: the view holds. */
  readonly draw: (view: { placementId: string; tree: UiTree; manifest: Manifest }) => unknown;
  /**
   * The validator the adapter's surface checks this placement's trees with: the same object, so a patched tree the
   * transport accepted with it is not walked again by the surface (spec §10).
   */
  readonly validator: (view: { readonly placementId: string; readonly manifest: Manifest }) => CompiledValidator;
  /** The `limits` that surface validates with, when they are not the defaults. */
  readonly limits?: ValidateTreeOptions["limits"];
  readonly report?: (report: TransportReport) => void;
};

export type Transport = {
  /** Take one frame, untrusted: a whole tree replaces the view, a patch applies only to the tree it was made from. */
  readonly receive: (frame: unknown) => void;
  /** The function an adapter passes as `onIntent` for this placement. */
  readonly onIntent: (placementId: string) => (intent: Intent, origin: IntentOrigin) => Promise<unknown>;
  /** The revision drawn for each placement. */
  readonly accepted: () => Record<string, number>;
};

type Held = { readonly tree: UiTree; readonly manifest: Manifest; readonly hash: string };
type Shaped = { placementId: string; revision: number; hash: string; surfaceId: string } & (
  | { tree: UiTree; manifest: Manifest }
  | { patch: { base: number } }
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The shape and order fields of a frame, or `undefined`. Trees are checked by the core, patches by `validatePatched`. */
function shape(frame: unknown): Shaped | undefined {
  if (!isRecord(frame) || typeof frame.placementId !== "string" || typeof frame.hash !== "string") return undefined;
  const { revision } = frame;
  if (!Number.isSafeInteger(revision) || (revision as number) < 0) return undefined;
  const body = "tree" in frame ? frame.tree : frame.patch;
  if (!isRecord(body) || typeof body.surfaceId !== "string" || body.revision !== revision) return undefined;
  if ("tree" in frame)
    return isRecord(frame.manifest) ? ({ ...frame, surfaceId: body.surfaceId } as Shaped) : undefined;
  return typeof body.base === "number" ? ({ ...frame, surfaceId: body.surfaceId } as Shaped) : undefined;
}

/**
 * Connects surfaces to a host (spec §11): applies frames in revision order, asks once for a whole tree after a gap,
 * and keeps the last valid view drawn. A patch is accepted with `validatePatched` against the held tree and the
 * surface's own validator; the adapter's core validates every other arrival.
 */
export function createTransport(options: TransportOptions): Transport {
  const { send, request, draw, validator, limits, report = () => {} } = options;
  const placements = new Set(options.placements);
  const held = new Map<string, Held>();
  const awaiting = new Set<string>();

  function ask(placementId: string) {
    if (awaiting.has(placementId)) return;
    awaiting.add(placementId);
    (async () => request(placementId))()
      .catch(() => report({ type: "request-failed", placementId }))
      .finally(() => awaiting.delete(placementId));
  }

  /**
   * The view a patch gives, accepted by checking what it touched against the held tree (spec §9.1), or `undefined`
   * after asking for a whole tree when it is not for the held tree, does not apply or gives an invalid tree.
   */
  function patched(next: Extract<Shaped, { patch: unknown }>, view: Held | undefined): Held | undefined {
    const { placementId } = next;
    if (awaiting.has(placementId)) return undefined;
    if (view?.tree.surfaceId === next.surfaceId && next.patch.base === view.tree.revision && next.hash === view.hash) {
      const using = validator({ placementId, manifest: view.manifest });
      const accepted = validatePatched(view.tree, next.patch, using, limits === undefined ? undefined : { limits });
      if (accepted.ok) return { ...view, tree: accepted.value };
      report({ type: "patch-failed", placementId, errors: accepted.errors });
    }
    ask(placementId);
    return undefined;
  }

  function receive(frame: unknown) {
    const next = shape(frame);
    if (!next) {
      const placementId = isRecord(frame) && typeof frame.placementId === "string" ? frame.placementId : undefined;
      return report({ type: "frame-ignored", reason: "malformed", ...(placementId ? { placementId } : {}) });
    }
    const { placementId, revision, surfaceId } = next;
    if (!placements.has(placementId))
      return report({ type: "frame-ignored", reason: "unknown-placement", placementId });
    const view = held.get(placementId);
    if (view && view.tree.surfaceId === surfaceId && revision <= view.tree.revision) return;
    const shown = "tree" in next ? { tree: next.tree, manifest: next.manifest, hash: next.hash } : patched(next, view);
    if (!shown) return;
    if (draw({ placementId, tree: shown.tree, manifest: shown.manifest }) === false) return;
    held.set(placementId, shown);
    if ("tree" in next) awaiting.delete(placementId);
  }

  const accepted = () => Object.fromEntries([...held].map(([id, view]) => [id, view.tree.revision]));
  const onIntent = (placementId: string) => async (intent: Intent, origin: IntentOrigin) =>
    send(placementId, { intent, origin, accepted: accepted() });

  return { receive, onIntent, accepted };
}

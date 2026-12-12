import { type LiveframeError, LiveframeFailure, type Result } from "../errors.ts";
import { type SessionRecord, validateSessionEnvelope } from "../formats/served.ts";
import type { ActionStatus, Json } from "../formats/tree.ts";
import type { TreePatch } from "../formats/tree-patch.ts";
import { canonicalJson } from "../pack/hash.ts";
import type { SurfaceFrame } from "../surface/frame.ts";
import { notifier } from "./events.ts";
import { admit, type Handled, handleIntent, type IntentArgs } from "./intent.ts";
import { type RenderArgs, renderPlacement } from "./render.ts";
import { reviveServed, toServedRecord } from "./served.ts";
import { assertServedKey, type ServedStore } from "./served-store.ts";
import type { Actions, HostWiring, Rendered, Served } from "./types.ts";

/** Attempts at a contended `ServedStore.put` before `version-conflict` (spec §7.7). */
const ATTEMPTS = 4;

/** What the client says it holds: the revision it last accepted for this placement, if any. */
type Accepted = { readonly key: string; readonly accepted?: number };

export type SessionRenderArgs<V> = Omit<RenderArgs<V>, keyof HostWiring<V> | "actions" | "previous" | "revision"> &
  Accepted;
export type SessionIntentArgs<V> = Omit<IntentArgs<V>, keyof HostWiring<V> | "served" | "actions" | "publish"> &
  Accepted & {
    /** Each frame the call renders and stores, as it is made (`pending`, then the result). */
    readonly publish?: (frame: SurfaceFrame) => unknown;
  };

/** `frame` is what the client needs next, absent when it already holds `rendered.served`. */
export type Drawn = { readonly rendered: Rendered; readonly frame?: SurfaceFrame };
/** `frame` is the last frame of the call that was not already published. */
export type Answered = { readonly handled: Handled; readonly frame?: SurfaceFrame };

export type Session<V> = {
  render(args: SessionRenderArgs<V>): Promise<Result<Drawn>>;
  intent(args: SessionIntentArgs<V>): Promise<Result<Answered>>;
  /** Forget the record: call it when the placement is replaced, deleted or disabled (spec §7.7 Rule 5). */
  drop(key: string): Promise<void>;
};

/** What one `intent` call has stored and sent; every write expects the version it last saw. Built per call. */
type Call = {
  version: number | undefined;
  stored: { readonly served: Served; readonly actions: Actions };
  sent: { readonly revision: number | undefined; readonly hash: string };
};

/** The frame for `rendered` from what `call` last sent, which it then becomes. */
function send(call: Call, rendered: Rendered): SurfaceFrame {
  const frame = frameOf(rendered, call.sent.revision, call.sent.hash);
  call.sent = { revision: rendered.served.revision, hash: rendered.served.package.hash };
  return frame;
}

/** What a stored outcome holds: the frame, its statuses and the patch that reached it, if any. */
type Outcome = { readonly served: Served; readonly actions: Actions; readonly patch?: TreePatch };
type Changed = readonly (readonly [string, ActionStatus])[];
type Who<V> = { readonly viewer: V; readonly context: Json; readonly chain?: readonly string[] };
/** Who an intent ran as, and the chain it loaded with, for the renders a lost write repeats. */
function whoOf<V>({ viewer, context, chain }: Who<V>): Who<V> {
  return chain === undefined ? { viewer, context } : { viewer, context, chain };
}

/** A record as read: `served` only when it revived for this placement and scope. */
type Read = { readonly version: number | undefined; readonly served?: Served; readonly actions: Actions };

const refuse = (kind: LiveframeError["kind"], pointer: string, message: string): Result<never> => ({
  ok: false,
  errors: [{ kind, pointer, message }],
});
const conflict = () => refuse("version-conflict", "/key", "Session record changed concurrently");

function badKey(key: string): Result<never> | undefined {
  try {
    assertServedKey(key);
    return undefined;
  } catch (error) {
    if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
    throw error;
  }
}

const record = (version: number | undefined, served: Served, actions: Actions): SessionRecord => ({
  version: (version ?? 0) + 1,
  served: toServedRecord(served),
  actions,
});

/** Rule F.1: the patch only when the client holds its base under the same package; otherwise the whole tree. */
function frameOf(rendered: Rendered, accepted: number | undefined, baseHash: string | undefined): SurfaceFrame {
  const { placementId, revision, tree, manifest, package: pkg } = rendered.served;
  const head = { placementId, revision, hash: pkg.hash };
  const patch = rendered.skipped ? undefined : rendered.patch;
  return patch && accepted === patch.base && baseHash === pkg.hash ? { ...head, patch } : { ...head, tree, manifest };
}

const same = (a: unknown, b: unknown): boolean => {
  try {
    return canonicalJson(a as never) === canonicalJson(b as never);
  } catch {
    return false;
  }
};

/**
 * The served surface of a multi-replica host (spec §7.7): render, handle intents and answer each client a patch or a
 * whole tree, reading and writing only through `servedStore`. Holds nothing but its two arguments; writers are
 * serialised by the store's compare-and-set, never on this replica. `authorize`, `dispatch` and `resolve` stay the
 * host's, and `viewer` passes through unread.
 */
export function createSession<V>(wiring: HostWiring<V>, servedStore: ServedStore): Session<V> {
  const notify = notifier(wiring.onEvent);

  /** N.2 step 1. An unrevivable record, or one for another placement or scope, counts as absent. */
  async function read(key: string, expect?: { placementId: string; scope: string }): Promise<Read> {
    const raw = await servedStore.get(key);
    if (raw === undefined) return { version: undefined, actions: {} };
    const version = typeof raw?.version === "number" ? raw.version : undefined;
    const checked = validateSessionEnvelope(raw);
    const revived = checked.ok ? await reviveServed(checked.value.served, wiring) : undefined;
    let errors: readonly LiveframeError[] | undefined;
    if (!checked.ok) errors = checked.errors;
    else if (revived && !revived.ok)
      errors = revived.errors.map((error) => ({ ...error, pointer: `/served${error.pointer}` }));
    else if (
      expect &&
      revived?.ok &&
      (revived.value.placementId !== expect.placementId || revived.value.scope !== expect.scope)
    )
      errors = [{ kind: "invalid-document", pointer: "/served", message: "Record is for another placement or scope" }];
    if (errors || !checked.ok || !revived?.ok) {
      const claimed = (raw as { served?: { placementId?: unknown } } | null)?.served?.placementId;
      const placementId = expect?.placementId ?? (typeof claimed === "string" ? claimed : "");
      notify?.({ type: "session-unrevivable", placementId, errors: errors ?? [] });
      return { version, actions: {} };
    }
    return { version, served: revived.value, actions: checked.value.actions };
  }

  async function render(args: SessionRenderArgs<V>): Promise<Result<Drawn>> {
    const { key, accepted, ...rest } = args;
    const invalid = badKey(key);
    if (invalid) return invalid;
    const expect = { placementId: rest.placementId, scope: rest.scope ?? "" };
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const last = await read(key, expect);
      // Without a usable record the first tree must outrank what the client holds (§7.7 R7).
      const rendered = await renderPlacement({
        ...wiring,
        ...rest,
        actions: last.actions,
        ...(last.served ? { previous: last.served } : { revision: (accepted ?? 0) + 1 }),
      });
      if (!rendered.ok) return rendered;
      const drawn = rendered.value;
      // N.2 step 3: nothing to write; a client that is behind, or new, still needs the tree.
      if (drawn.skipped)
        return {
          ok: true,
          value:
            accepted === drawn.served.revision
              ? { rendered: drawn }
              : { rendered: drawn, frame: frameOf(drawn, accepted, undefined) },
        };
      if (await servedStore.put(key, last.version, record(last.version, drawn.served, last.actions)))
        return { ok: true, value: { rendered: drawn, frame: frameOf(drawn, accepted, last.served?.package.hash) } };
    }
    return conflict();
  }

  /** N.3 step 2: a frame is published only once stored; one whose write loses is dropped. */
  const publishing =
    (key: string, call: Call, publish: (frame: SurfaceFrame) => unknown) =>
    async (rendered: Extract<Rendered, { skipped: false }>, actions: Actions) => {
      if (!(await servedStore.put(key, call.version, record(call.version, rendered.served, actions)))) return;
      call.version = (call.version ?? 0) + 1;
      call.stored = { served: rendered.served, actions };
      await publish(send(call, rendered));
    };

  /**
   * After a lost compare: overlay the entries this call changed on the winner's `actions`, within the 64-entry bound,
   * and render against the winner's record. The call's state moves to the winner's version.
   */
  async function rebase(
    key: string,
    call: Call,
    served: Served,
    changed: Changed,
    who: Who<V>,
  ): Promise<Result<Outcome>> {
    const { placementId, scope } = served;
    const latest = await read(key, { placementId, scope });
    let actions: Actions | undefined = latest.actions;
    for (const [k, entry] of changed) actions = actions && admit(actions, k, entry);
    if (!actions) return refuse("limit-exceeded", "/actions", "Too many pending actions");
    const again = await renderPlacement({
      ...wiring,
      ...who,
      placementId,
      catalogId: served.tree.catalogId,
      scope,
      surfaceId: served.tree.surfaceId,
      actions,
      ...(latest.served ? { previous: latest.served } : { revision: (call.sent.revision ?? 0) + 1 }),
    });
    if (!again.ok) return again;
    call.version = latest.version;
    if (latest.served) call.stored = { served: latest.served, actions: latest.actions };
    const { served: next } = again.value;
    const patch = again.value.skipped ? undefined : again.value.patch;
    return { ok: true, value: patch ? { served: next, actions, patch } : { served: next, actions } };
  }

  /**
   * N.3 step 3. Store the outcome. The effect has happened, so on a lost compare only the render and the write are
   * retried (`rebase`), never `handleIntent`.
   */
  async function commit(key: string, call: Call, outcome: Outcome, changed: Changed, who: Who<V>) {
    let current = outcome;
    for (let attempt = 1; ; attempt++) {
      const { served, actions } = current;
      const unchanged = served === call.stored.served && same(actions, call.stored.actions);
      if (unchanged || (await servedStore.put(key, call.version, record(call.version, served, actions))))
        return { ok: true, value: current } as const;
      if (attempt === ATTEMPTS) return conflict();
      const next = await rebase(key, call, served, changed, who);
      if (!next.ok) return next;
      current = next.value;
    }
  }

  async function intent(args: SessionIntentArgs<V>): Promise<Result<Answered>> {
    const { key, accepted, publish, ...rest } = args;
    const invalid = badKey(key);
    if (invalid) return invalid;
    const first = await read(key);
    if (!first.served) return refuse("not-found", "/key", "No served surface for this key");
    const call: Call = {
      version: first.version,
      stored: { served: first.served, actions: first.actions },
      sent: { revision: accepted, hash: first.served.package.hash },
    };
    const result = await handleIntent({
      ...wiring,
      ...rest,
      served: first.served,
      actions: first.actions,
      ...(publish ? { publish: publishing(key, call, publish) } : {}),
    });
    if (!result.ok && !result.actions) return result;

    const actions = result.ok ? result.value.actions : (result.actions as Actions);
    const committed = await commit(
      key,
      call,
      {
        served: result.ok ? result.value.served : call.stored.served,
        actions,
        ...(result.ok && result.value.patch ? { patch: result.value.patch } : {}),
      },
      Object.entries(actions).filter(([k, entry]) => !same(first.actions[k], entry)),
      whoOf(rest),
    );
    if (!committed.ok) return committed;
    if (!result.ok) return { ok: false, errors: result.errors };
    const handled = committed.value;
    const { served, patch } = handled;
    if (served.revision === call.sent.revision) return { ok: true, value: { handled } };
    const rendered: Rendered = patch ? { served, skipped: false, patch } : { served, skipped: false };
    return { ok: true, value: { handled, frame: send(call, rendered) } };
  }

  return { render, intent, drop: (key) => servedStore.delete(key) };
}

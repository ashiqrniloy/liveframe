import type { LiveframeError, Result } from "../errors.ts";
import type { WidgetPackage } from "../formats/package.ts";
import type { ActionStatus, Intent, IntentOrigin, Json, UiTree } from "../formats/tree.ts";
import type { TreePatch } from "../formats/tree-patch.ts";
import { canonicalJson, digest } from "../pack/hash.ts";
import { checkValue, type Handle, isHandleValue } from "../schema.ts";
import { verifyPlacementInputs } from "../store/load.ts";
import { actionFacts } from "../validate/compile.ts";
import { checkOffered } from "../validate/offered.ts";
import { findNode } from "../validate/patch.ts";
import { notifier } from "./events.ts";
import { cut, loadAdmitted, renderLoaded, renderPlacement } from "./render.ts";
import type { Actions, HostEvent, HostWiring, Installs, Rendered, Served } from "./types.ts";

/** The most results one surface carries (spec §8); the oldest settled ones make room. */
const MAX_ACTIONS = 64;

/** What the host's operation reports. `value` is shown to the widget only when the action declares a `result` schema. */
export type DispatchResult =
  | { readonly ok: true; readonly value?: Json }
  | { readonly ok: false; readonly reason?: string };

/**
 * What `authorize` and `dispatch` are told about an intent, read from the host's `served` record and the origin the
 * offered check accepted, never from the posted intent. Information for the policy, not a grant (law 4).
 */
export type IntentContext = {
  readonly origin: IntentOrigin;
  readonly placementId: string;
  readonly scope: string;
  readonly package: { readonly id: string; readonly version: string; readonly hash: string };
  /** For an action: the result key the tree offered. */
  readonly resultKey?: string;
  /**
   * Present when the origin has an `intentId`: the lowercase hex SHA-256 of the canonical JSON of
   * `[placementId, scope, package.hash, origin.nodeId, origin.event, origin.intentId]`. It holds no viewer and no
   * arguments; bind it to your own subject when one scope is shared between viewers.
   */
  readonly idempotencyKey?: string;
};

/** The idempotency key of one emit (spec §7.7 H6). */
export function idempotencyKey(
  placementId: string,
  scope: string,
  hash: string,
  { nodeId, event, intentId }: Pick<IntentOrigin, "nodeId" | "event"> & { readonly intentId: string },
): string {
  return digest([placementId, scope, hash, nodeId, event, intentId]);
}

export type IntentArgs<V> = HostWiring<V> & {
  /** The last accepted surface for the placement and scope the intent came from, as the host stored it. */
  readonly served: Served;
  /** The override chain the surface was rendered with (`renderPlacement`'s `chain`); `served` does not keep it. */
  readonly chain?: readonly string[];
  readonly origin: IntentOrigin;
  readonly intent: Intent;
  /** Opaque to the library: handed to `authorize` and `dispatch` as given. */
  readonly viewer: V;
  readonly context: Json;
  /** The host's stored statuses; the call returns the next map. */
  readonly actions?: Actions;
  /** The host's policy for an action or a `setState` write: anything but `true` (including a throw) refuses it. */
  readonly authorize: (intent: Intent, viewer: V, context: IntentContext) => boolean | Promise<boolean>;
  /**
   * H4a. The app's check that it issued `handle` to `viewer` (spec §7.7): called once for each handle value in an
   * action's arguments, in order, before `authorize`, and only for actions whose capability `args` declare a handle
   * form. Anything but `true` (including a throw) refuses the intent with reason `handle`. Without it, such an
   * intent is refused: the boundary fails closed.
   */
  readonly verifyHandle?: (handle: Handle, viewer: V, context: IntentContext) => boolean | Promise<boolean>;
  /** The host's operation, run as the viewer after `checkOffered` and `authorize`. */
  readonly dispatch: (intent: Intent, viewer: V, context: IntentContext) => Promise<DispatchResult>;
  /**
   * A bound on `dispatch`, a positive integer of milliseconds up to 2,147,483,647. A dispatch still unsettled by then
   * is recorded `failed`; the operation is not cancelled and its late result is ignored. Without it no timer is set.
   */
  readonly dispatchTimeoutMs?: number;
  /**
   * Push delivery of each rendered frame (`pending`, then the result), always `skipped: false`: a render that changed
   * nothing is not published. Without it no `pending` frame is rendered. `actions` is the map the frame was rendered
   * with, which a host that stores each frame keeps beside it.
   */
  readonly publish?: (rendered: Extract<Rendered, { skipped: false }>, actions: Actions) => unknown;
};

/** `patch` is the last render's patch, when this call rendered and it was computable. */
export type Handled = { readonly served: Served; readonly actions: Actions; readonly patch?: TreePatch };

/**
 * Result of `handleIntent`. Failures after a recorded action outcome or refusal carry `actions` so the host can
 * persist them while keeping its `served` frame unchanged; earlier failures carry no `actions`.
 */
export type HandleResult =
  | { readonly ok: true; readonly value: Handled }
  | { readonly ok: false; readonly errors: readonly LiveframeError[]; readonly actions?: Actions };

const refuse = (kind: LiveframeError["kind"], pointer: string, message: string): LiveframeError[] => [
  { kind, pointer, message },
];

/** Replace `key`, moving it last. */
const put = (actions: Actions, key: string, entry: ActionStatus): Actions =>
  Object.fromEntries([...Object.entries(actions).filter(([k]) => k !== key), [key, entry]]);

/** `put` within the bound: evict the oldest settled entries first, or `undefined` when every entry is pending. */
export function admit(actions: Actions, key: string, entry: ActionStatus): Actions | undefined {
  const rest = Object.entries(actions).filter(([k]) => k !== key);
  while (rest.length >= MAX_ACTIONS) {
    const oldest = rest.findIndex(([, status]) => status.status !== "pending");
    if (oldest < 0) return undefined;
    rest.splice(oldest, 1);
  }
  return Object.fromEntries([...rest, [key, entry]]);
}

/** The action the origin node offers for this event, read from the host's own served tree. */
function offeredAction(tree: UiTree, origin: IntentOrigin): { name: string; key: string } | undefined {
  const node = findNode(tree, origin.nodeId);
  const offered = node?.events && Object.hasOwn(node.events, origin.event) ? node.events[origin.event] : undefined;
  return offered?.type === "action" ? { name: offered.name, key: offered.resultKey ?? offered.name } : undefined;
}

/** What the widget is told about a dispatch; the host's own error text never reaches it. */
function outcome(answer: unknown, name: string, install: Installs[string]): { status: ActionStatus; error?: true } {
  const failed = (reason: string) => ({
    status: { status: "failed", action: name, reason } as const,
    error: true as const,
  });
  if (answer === null || typeof answer !== "object") return failed("The action failed");
  const { ok, value, reason } = answer as Record<string, unknown>;
  if (ok === false) return failed(typeof reason === "string" ? cut(reason) : "The action failed");
  if (ok !== true) return failed("The action failed");
  const schema = install.capabilities.actions[name]?.result;
  if (!schema) return { status: { status: "ok", action: name } };
  return checkValue(schema, value).ok
    ? { status: { status: "ok", action: name, value: value as Json } }
    : failed("Invalid result");
}

type Reason = Extract<HostEvent, { type: "intent-refused" }>["reason"];
type Notify = ReturnType<typeof notifier>;

/** Whether two status maps say the same thing; the order of their entries does not matter. */
function sameActions(a: Actions, b: Actions): boolean {
  try {
    return canonicalJson(a) === canonicalJson(b);
  } catch {
    return false;
  }
}

/** What the steps of one call share; built per call, never kept. */
type Run<V> = {
  readonly args: IntentArgs<V>;
  readonly install: Installs[string];
  readonly notify: Notify;
  readonly refused: (reason: Reason, errors?: readonly LiveframeError[]) => void;
  /** Render `actions` against `previous` (default: the served frame). */
  readonly render: (actions: Actions, previous?: Served) => Promise<Result<Rendered>>;
  /** Deliver a frame to a push host, unless the render was skipped. A throw is contained: the effect has happened either way. */
  readonly send: (frame: Rendered, actions: Actions) => Promise<void>;
  /** H8–H9. Render the next map, deliver it and answer. */
  readonly finish: (actions: Actions, previous?: Served) => Promise<HandleResult>;
  /** H8–H9 for a refusal: no effect ran, so a map that says what it said before has nothing new to show. */
  readonly finishRefusal: (actions: Actions) => Promise<HandleResult>;
  /** The frozen context for `authorize` and `dispatch`, built on first use, after the checks. */
  readonly context: (resultKey?: string) => IntentContext;
};

function begin<V>(args: IntentArgs<V>, install: Installs[string], notify: Notify): Run<V> {
  const { served, publish } = args;
  const { placementId, scope } = served;
  const render = (actions: Actions, previous: Served = served) =>
    renderPlacement({
      ...args,
      placementId,
      catalogId: served.tree.catalogId,
      scope,
      surfaceId: served.tree.surfaceId,
      actions,
      previous,
    });
  const send = async (frame: Rendered, actions: Actions) => {
    if (!publish || frame.skipped) return;
    try {
      await publish(frame, actions);
    } catch (error) {
      notify?.({ type: "publish-failed", placementId, ...(error instanceof Error ? { error: error.name } : {}) });
    }
  };
  const finish = async (actions: Actions, previous?: Served): Promise<HandleResult> => {
    const next = await render(actions, previous);
    if (!next.ok) return { ok: false, errors: next.errors, actions };
    await send(next.value, actions);
    return { ok: true, value: handled(next.value, actions) };
  };
  let context: IntentContext | undefined;
  return {
    args,
    install,
    notify,
    context: (resultKey) => {
      if (context) return context;
      const { origin } = args;
      const { id, version, hash } = served.package;
      context = Object.freeze({
        origin: Object.freeze({ ...origin }),
        placementId,
        scope,
        package: Object.freeze({ id, version, hash }),
        ...(resultKey === undefined ? {} : { resultKey }),
        ...(origin.intentId === undefined
          ? {}
          : { idempotencyKey: idempotencyKey(placementId, scope, hash, { ...origin, intentId: origin.intentId }) }),
      });
      return context;
    },
    refused: (reason, errors) =>
      notify?.({ type: "intent-refused", placementId, reason, ...(errors ? { errors } : {}) }),
    render,
    send,
    finish,
    // A repeated refusal (a crafted or forbidden intent sent again) costs no store read, source read or render.
    finishRefusal: (actions) =>
      sameActions(args.actions ?? {}, actions)
        ? Promise.resolve({ ok: true, value: { served, actions } })
        : finish(actions),
  };
}

/** H9. The answer for a call that rendered: the frame to store, the map, and this render's patch when it has one. */
const handled = (rendered: Rendered, actions: Actions): Handled =>
  !rendered.skipped && rendered.patch
    ? { served: rendered.served, actions, patch: rendered.patch }
    : { served: rendered.served, actions };

const tooManyPending = () => refuse("limit-exceeded", "/actions", "Too many pending actions");

/** H2, failure. A stale origin is refused as it is; an offered action is told to the widget as refused. */
function refuseOffered<V>(run: Run<V>, errors: readonly LiveframeError[]): Promise<HandleResult> | HandleResult {
  const { served, origin } = run.args;
  if (errors.some((error) => error.kind === "version-conflict")) {
    run.refused("stale", errors);
    return { ok: false, errors };
  }
  // Under the key the tree offered, never the posted one.
  const action = offeredAction(served.tree, origin);
  if (!action) {
    run.refused("not-offered", errors);
    return { ok: false, errors };
  }
  return refuseAction(run, action, "not-offered", errors);
}

function refuseAction<V>(
  run: Run<V>,
  { name, key }: { name: string; key: string },
  reason: "not-offered" | "unconfirmed",
  errors?: readonly LiveframeError[],
): Promise<HandleResult> | HandleResult {
  const { served, actions = {} } = run.args;
  if (Object.hasOwn(actions, key)) {
    run.refused(reason, errors);
    return { ok: true, value: { served, actions } };
  }
  const recorded = admit(actions, key, refusal(name, reason === "unconfirmed" ? "Not confirmed" : "Not accepted"));
  run.refused(!recorded && reason === "not-offered" ? "limit" : reason, errors);
  return recorded ? run.finishRefusal(recorded) : { ok: false, errors: tooManyPending() };
}

/**
 * H2b. With `claimIntent`, an intent id is claimed once, before the H7 limit, the busy check and `authorize`: a
 * duplicate answers with the frame and `actions` as given, and nothing runs. `undefined` lets the intent go on.
 */
async function claimed<V>(run: Run<V>): Promise<HandleResult | undefined> {
  const { store, served, origin, actions = {} } = run.args;
  if (!store.claimIntent) return undefined;
  if (origin.intentId === undefined)
    return refuseOffered(run, refuse("invalid-prop", "/origin/intentId", "Intent id required"));
  if (await store.claimIntent(served.placementId, served.scope, origin.intentId, served.revision)) return undefined;
  run.refused("duplicate");
  return { ok: true, value: { served, actions } };
}

/** Attempts at a contended compare-and-set before `version-conflict` (spec §7.7). */
const STATE_ATTEMPTS = 4;

/** The stored state with the intent's key replaced, or `undefined` when it does not fit the manifest. */
function withKey(
  current: Json,
  intent: Extract<Intent, { type: "setState" }>,
  schema: WidgetPackage["manifest"]["state"],
): Json | undefined {
  if (current === null || typeof current !== "object" || Array.isArray(current)) return undefined;
  const next = Object.fromEntries([...Object.entries(current), [intent.key, intent.value as Json]]);
  return checkValue(schema, next).ok ? next : undefined;
}

/** The intent's `chain` as a load input, absent when it has none. */
function chainOf<V>({ chain }: IntentArgs<V>): { chain?: readonly string[] } {
  return chain === undefined ? {} : { chain };
}

/** H3. Authorise, write the next state, then render it. */
async function applyState<V>(run: Run<V>, intent: Extract<Intent, { type: "setState" }>): Promise<HandleResult> {
  const { args, install } = run;
  const { placementId, scope } = args.served;
  const duplicate = await claimed(run);
  if (duplicate) return duplicate;
  // H3, first (law 4): a state write is an effect like any other. A refusal leaves everything as the host stored it.
  if (!(await authorized(run, intent))) {
    run.refused("unauthorized");
    return { ok: true, value: { served: args.served, actions: args.actions ?? {} } };
  }
  // H3a. The stored state, not the served one, is the base: another tab's committed write is kept. With
  // `putStateIf`, the raw stored value is read once here so the compare-and-set can expect exactly it.
  const { store } = args;
  const cas = typeof store.putStateIf === "function";
  let expected = cas ? await store.getState(placementId, scope) : undefined;
  const loaded = await loadAdmitted(args, install, placementId, {
    scope,
    ...(cas ? { state: expected } : {}),
    ...chainOf(args),
  });
  if (!loaded.ok) return loaded;
  const { package: pkg, params, libraries } = loaded.value;
  let base: typeof loaded.value = loaded.value;
  let next: Json;
  for (let attempt = 1; ; attempt++) {
    // H3b. Spec §8: check the whole next state against the manifest, even though the event's value was checked.
    const candidate = withKey(base.state, intent, pkg.manifest.state);
    if (!candidate) {
      const errors = refuse("invalid-prop", "/value", "State value rejected");
      run.refused("invalid-state", errors);
      return { ok: false, errors };
    }
    next = candidate;
    // H3c. The only write, after H2 and H3b. Without `putStateIf` the host serialises writers (spec §7.4).
    if (!cas) {
      await store.putState(placementId, scope, next);
      break;
    }
    if (await store.putStateIf?.(placementId, scope, expected, next)) break;
    if (attempt === STATE_ATTEMPTS) {
      const errors = refuse("version-conflict", "/state", "State changed concurrently");
      run.refused("conflict", errors);
      return { ok: false, errors };
    }
    // Another writer won: re-read, re-verify (reset or migrate as a load would) and re-apply the one key.
    expected = await store.getState(placementId, scope);
    const again = verifyPlacementInputs(pkg, { params, state: expected });
    if (!again.ok) return again;
    base = { package: pkg, ...again.value, ...(libraries ? { libraries } : {}) };
  }
  const actions = args.actions ?? {};
  const { served, ...rest } = args;
  const rendered = await renderLoaded(
    {
      ...rest,
      placementId,
      catalogId: served.tree.catalogId,
      scope,
      surfaceId: served.tree.surfaceId,
      actions,
      previous: served,
    },
    install,
    { ...base, state: next },
  );
  if (!rendered.ok) return rendered;
  await run.send(rendered.value, actions);
  return { ok: true, value: handled(rendered.value, actions) };
}

/** H4. Only `true` passes; a policy that throws grants nothing. */
async function authorized<V>(run: Run<V>, intent: Intent, resultKey?: string): Promise<boolean> {
  try {
    return (await run.args.authorize(intent, run.args.viewer, run.context(resultKey))) === true;
  } catch {
    return false;
  }
}

/** The handle values in `value`, depth first in argument order (spec §7.7 H4a). */
function handlesIn(value: unknown, found: Handle[] = []): Handle[] {
  if (isHandleValue(value)) found.push(value);
  else if (Array.isArray(value)) for (const member of value) handlesIn(member, found);
  else if (typeof value === "object" && value !== null)
    for (const member of Object.values(value)) handlesIn(member, found);
  return found;
}

/** H4a. Each handle passes `verifyHandle`, one at a time; without the hook, none does (fail closed). */
async function handlesVerified<V>(
  run: Run<V>,
  intent: Extract<Intent, { type: "action" }>,
  resultKey: string,
): Promise<boolean> {
  const { verifyHandle, viewer } = run.args;
  if (!verifyHandle) return false;
  try {
    for (const handle of handlesIn(intent.args))
      if ((await verifyHandle(Object.freeze({ ...handle }), viewer, run.context(resultKey))) !== true) return false;
    return true;
  } catch {
    return false;
  }
}

/** The largest delay `setTimeout` honours. */
const MAX_TIMEOUT_MS = 2_147_483_647;
const TIMED_OUT = Symbol("timed out");

/**
 * H6. Dispatch as the viewer, bounded by `dispatchTimeoutMs` when given. The host's error text and stack never
 * reach the widget or the transport.
 */
async function dispatched<V>(
  run: Run<V>,
  intent: Extract<Intent, { type: "action" }>,
  key: string,
): Promise<ActionStatus> {
  const { placementId } = run.args.served;
  const ms = run.args.dispatchTimeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = run.args.dispatch(intent, run.args.viewer, run.context(key));
    const answer =
      ms === undefined
        ? await call
        : await Promise.race([
            call,
            new Promise<typeof TIMED_OUT>((done) => (timer = setTimeout(done, ms, TIMED_OUT))),
          ]);
    if (answer === TIMED_OUT) {
      run.notify?.({ type: "action-failed", placementId, action: intent.name, error: "TimeoutError" });
      return { status: "failed", action: intent.name, reason: "The action timed out" };
    }
    const result = outcome(answer, intent.name, run.install);
    if (result.error) run.notify?.({ type: "action-failed", placementId, action: intent.name });
    return result.status;
  } catch (error) {
    run.notify?.({
      type: "action-failed",
      placementId,
      action: intent.name,
      ...(error instanceof Error ? { error: error.name } : {}),
    });
    return outcome(undefined, intent.name, run.install).status;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** H4–H9 for an action. */
async function runAction<V>(run: Run<V>, intent: Extract<Intent, { type: "action" }>): Promise<HandleResult> {
  const key = intent.resultKey ?? intent.name;
  // H2a. The offered check already matched the name and result key to the served tree.
  const { served, origin } = run.args;
  if (origin.confirmed !== true && actionFacts(served.validator).get(intent.name)?.confirm)
    return refuseAction(run, { name: intent.name, key }, "unconfirmed");
  const duplicate = await claimed(run);
  if (duplicate) return duplicate;
  // H7, first: a surface with every slot pending runs nothing.
  const pending = admit(run.args.actions ?? {}, key, { status: "pending", action: intent.name });
  if (!pending) {
    const errors = tooManyPending();
    run.refused("limit", errors);
    return { ok: false, errors };
  }
  // H7a. A key still pending in the host's own map is not run again; its entry stays as it is.
  const { actions = {} } = run.args;
  if (Object.hasOwn(actions, key) && actions[key]?.status === "pending") {
    run.refused("busy");
    return { ok: true, value: { served, actions } };
  }
  // With `admit`, the stored package is loaded and admitted before anything is dispatched.
  if (run.args.admit) {
    const { placementId, scope } = run.args.served;
    const loaded = await loadAdmitted(run.args, run.install, placementId, { scope, ...chainOf(run.args) });
    if (!loaded.ok) return loaded;
  }
  // H4a. Every handle in the arguments was issued to this viewer, by the app's own check.
  if (actionFacts(served.validator).get(intent.name)?.handles && !(await handlesVerified(run, intent, key))) {
    run.refused("handle");
    return run.finishRefusal(put(pending, key, refusal(intent.name, "Not allowed")));
  }
  if (!(await authorized(run, intent, key))) {
    run.refused("unauthorized");
    return run.finishRefusal(put(pending, key, refusal(intent.name, "Not allowed")));
  }
  // H5. Pending, shown only to a host that can push it. A failed pending render is reported by the render itself.
  let latest = run.args.served;
  if (run.args.publish) {
    const frame = await run.render(pending);
    if (frame.ok) {
      latest = frame.value.served;
      await run.send(frame.value, pending);
    }
  }
  // H6–H9. Dispatch, record, re-render against the latest frame, deliver, answer.
  return run.finish(put(pending, key, await dispatched(run, intent, key)), latest);
}

/**
 * Check an intent against the served tree, then persist state or authorise and dispatch an action, record the
 * result and re-render (spec §7.7, steps H1–H9). Nothing runs before `checkOffered` and `authorize` (law 4).
 * Stateless: the host serialises calls per placement and scope and stores the returned `served` and `actions`.
 */
export async function handleIntent<V>(args: IntentArgs<V>): Promise<HandleResult> {
  const { served, origin, intent, installs } = args;
  const notify = notifier(args.onEvent);

  const ms = args.dispatchTimeoutMs;
  if (ms !== undefined && !(Number.isInteger(ms) && ms >= 1 && ms <= MAX_TIMEOUT_MS))
    return { ok: false, errors: refuse("invalid-prop", "/dispatchTimeoutMs", "Invalid dispatch timeout") };

  // H1. The install the served tree was validated against.
  const catalogId = served.tree.catalogId;
  if (!Object.hasOwn(installs, catalogId)) {
    const errors = refuse("catalog-mismatch", "/catalogId", "Unknown catalog");
    notify?.({ type: "load-failed", placementId: served.placementId, errors });
    return { ok: false, errors };
  }
  const run = begin(args, installs[catalogId] as Installs[string], notify);

  // H2. Offered check (law 4): the intent must be exactly what the served tree offered, at its revision.
  const offered = checkOffered(served.tree, origin, intent, served.validator);
  if (!offered.ok) return refuseOffered(run, offered.errors);
  return intent.type === "setState" ? applyState(run, intent) : runAction(run, intent);
}

const refusal = (action: string, reason: string): ActionStatus => ({ status: "refused", action, reason });

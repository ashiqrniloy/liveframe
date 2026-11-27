import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Intent,
  type IntentOrigin,
  type LiveframeError,
  obj,
  type Result,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { type DispatchResult, handleIntent, type IntentContext, renderPlacement } from "@arnilo/liveframe/host";
import { pack, type Scenario } from "@arnilo/liveframe/pack";
import { type Runner, templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore, type Store } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import type { HostEvent, Rendered, Served } from "../host/index.ts";
import { idempotencyKey } from "../host/intent.ts";
import idempotencyVectors from "../../conformance/hash/idempotency-keys.json" with { type: "json" };
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const errorsOf = (result: Result<unknown>): readonly LiveframeError[] => {
  if (result.ok) throw new Error("Expected a failure");
  return result.errors;
};

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: {
      "tasks.claim": {
        description: "Claim a task",
        args: obj({ id: str({ maxLength: 20, pattern: "^[a-z0-9]+$" }) }),
        result: obj({ owner: str({ maxLength: 20 }) }),
        irreversible: true,
      },
      "tasks.note": { description: "Note a task", args: obj({ id: str({ maxLength: 20 }) }), confirm: true },
    },
    sources: {},
  }),
);
const install = { catalog, capabilities };
const installs = { "proof.ui@1": install };

const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const manifest = {
  format: "liveframe-manifest/1",
  id: "tasks",
  version: "1.0.0",
  catalogId: "proof.ui@1",
  params: schema({}),
  state: schema({ label: { type: "string", maxLength: 10 } }),
  context: schema({}),
  initialState: { label: "first" },
  sources: {},
  actions: ["tasks.claim", "tasks.note"],
};
const press = (name: string, resultKey?: string) => ({
  key: name,
  kind: "button",
  props: { label: name },
  events: { onPress: { type: "action", name, args: { id: "t1" }, ...(resultKey === undefined ? {} : { resultKey }) } },
});
const template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { key: "title", kind: "text", props: { text: { $path: "state.label" } } },
      press("tasks.claim"),
      press("tasks.note", "note:t1"),
      {
        key: "field",
        kind: "textField",
        props: { label: "Label", value: { $path: "state.label" } },
        events: { onChange: { type: "setState", key: "label" } },
      },
    ],
  },
};

/** The first node of a kind, in tree order. */
function nodeOf(tree: UiTree, kind: string, label?: string): UiNode {
  const walk = (node: UiNode): UiNode | undefined => {
    if (node.kind === kind && (label === undefined || node.props?.label === label)) return node;
    for (const child of node.children ?? []) {
      const found = walk(child);
      if (found) return found;
    }
    return undefined;
  };
  const found = walk(tree.root);
  if (!found) throw new Error(`No ${kind}`);
  return found;
}
let minted = 0;
/** As a surface sends it: every call mints a fresh `intentId`. */
const originOf = (served: Served, node: UiNode, event: string): IntentOrigin => ({
  surfaceId: served.tree.surfaceId,
  revision: served.tree.revision,
  nodeId: node.id as string,
  event,
  intentId: `intent-${String(++minted).padStart(10, "0")}`,
});
const offered = (node: UiNode, event: string) => node.events?.[event] as Intent & { type: string };

type Fixture = Awaited<ReturnType<typeof fixture>>;
/** A store with one placement, a runner recording each render's `actions`, and a log of every effect in order. */
async function fixture(doc: { template: unknown; manifest: unknown } = { template, manifest }, store = memoryStore()) {
  const scenario: Scenario = { name: "default", params: {}, state: { label: "first" }, context: {}, data: {} };
  const pkg = value(pack({ ...doc, scenarios: [scenario] } as never, install));
  await store.putPackage(pkg);
  await store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
  const log: string[] = [];
  const written: unknown[] = [];
  const reads: string[] = [];
  const guarded = {
    ...store,
    getPlacement: async (...args: Parameters<typeof store.getPlacement>) => {
      reads.push(args[0]);
      return store.getPlacement(...args);
    },
    putState: async (...args: Parameters<typeof store.putState>) => {
      log.push("putState");
      written.push(args[2]);
      return store.putState(...args);
    },
    putStateIf: async (...args: Parameters<NonNullable<typeof store.putStateIf>>) => {
      log.push("putStateIf");
      written.push(args[3]);
      return (await store.putStateIf?.(...args)) === true;
    },
  };
  const real = templateRunner();
  const rendered: unknown[] = [];
  const runner: Runner = {
    async render(pkg, inputs, options) {
      rendered.push(inputs.actions);
      return real.render(pkg, inputs, options);
    },
  };
  const events: HostEvent[] = [];
  const host = {
    store: guarded as typeof store,
    runner,
    installs,
    resolve: async () => ({}),
    onEvent: (event: HostEvent) => events.push(event),
  };
  const first = value(
    await renderPlacement({ ...host, placementId: "p1", catalogId: "proof.ui@1", viewer: "alice", context: {} }),
  ).served;
  rendered.length = 0;
  reads.length = 0;
  return { host, first, log, written, reads, rendered, events, store };
}

const handle = (
  f: Fixture,
  node: UiNode,
  event: string,
  extra: Partial<Parameters<typeof handleIntent<string>>[0]> = {},
) =>
  handleIntent<string>({
    ...f.host,
    served: f.first,
    origin: originOf(f.first, node, event),
    intent: offered(node, event),
    viewer: "alice",
    context: {},
    authorize: async () => {
      f.log.push("authorize");
      return true;
    },
    dispatch: async () => {
      f.log.push("dispatch");
      return { ok: true, value: { owner: "alice" } };
    },
    ...extra,
  } as never);

test("unoffered_intent_refused_no_effect", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const text = nodeOf(f.first.tree, "text");
  // An event the node never offered, a node that offers nothing, and a node that does not exist.
  const cases: IntentOrigin[] = [
    originOf(f.first, claim, "onHover"),
    originOf(f.first, text, "onPress"),
    { ...originOf(f.first, claim, "onPress"), nodeId: "nope" },
  ];
  for (const origin of cases) {
    const result = await handle(f, claim, "onPress", { origin });
    expect(result.ok).toBe(false);
  }
  expect(f.log).toEqual([]);
  expect(f.rendered).toEqual([]);
  expect(f.events.map((event) => event.type)).toEqual(["intent-refused", "intent-refused", "intent-refused"]);
  expect(f.events.every((event) => event.type === "intent-refused" && event.reason === "not-offered")).toBe(true);
});

test("stale_revision_refused", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const origin = { ...originOf(f.first, claim, "onPress"), revision: f.first.revision - 1 };
  const result = await handle(f, claim, "onPress", { origin });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "version-conflict" })]);
  expect(f.log).toEqual([]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "stale" })]);
  // A newer revision is no more welcome than an older one: it is never rewritten to the latest.
  const ahead = { ...originOf(f.first, claim, "onPress"), revision: f.first.revision + 1 };
  expect(errorsOf(await handle(f, claim, "onPress", { origin: ahead }))[0]?.kind).toBe("version-conflict");
});

test("unconfirmed_confirm_required_action_is_refused_before_authorize", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const result = value(await handle(f, note, "onPress"));
  expect(f.log).toEqual([]);
  expect(result.actions).toEqual({ "note:t1": { status: "refused", action: "tasks.note", reason: "Not confirmed" } });
  expect(f.rendered).toEqual([result.actions]);
  expect(f.events).toEqual([{ type: "intent-refused", placementId: "p1", reason: "unconfirmed" }]);
});

test("confirmed_action_reaches_authorize", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const result = value(
    await handle(f, note, "onPress", {
      origin: { ...originOf(f.first, note, "onPress"), confirmed: true },
    }),
  );
  expect(f.log).toEqual(["authorize", "dispatch"]);
  expect(result.actions["note:t1"]?.status).toBe("ok");
});

test("action_that_needs_no_confirmation_ignores_the_flag", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = value(await handle(f, claim, "onPress"));
  expect(f.log).toEqual(["authorize", "dispatch"]);
  expect(result.actions["tasks.claim"]?.status).toBe("ok");
});

test("unconfirmed_refusal_is_recorded_under_the_offered_key", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const posted = { ...offered(note, "onPress"), resultKey: "evil" } as Intent;
  const result = value(await handle(f, note, "onPress", { intent: posted }));
  expect(result.actions).toEqual({ "note:t1": { status: "refused", action: "tasks.note", reason: "Not accepted" } });
  expect(f.log).toEqual([]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "not-offered" })]);
});

test("unconfirmed_refusal_preserves_an_existing_status_without_rendering", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const actions = { "note:t1": { status: "pending", action: "tasks.note" } } as const;
  const result = value(await handle(f, note, "onPress", { actions }));
  expect(result.served).toBe(f.first);
  expect(result.actions).toBe(actions);
  expect(f.log).toEqual([]);
  expect(f.rendered).toEqual([]);
  expect(f.events).toEqual([{ type: "intent-refused", placementId: "p1", reason: "unconfirmed" }]);
});

test("authorize_false_refused", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = value(
    await handle(f, claim, "onPress", {
      authorize: async () => {
        f.log.push("authorize");
        return false;
      },
    }),
  );
  expect(f.log).toEqual(["authorize"]);
  expect(result.actions["tasks.claim"]).toEqual({ status: "refused", action: "tasks.claim", reason: "Not allowed" });
  expect(result.served.revision).toBe(2);
  expect(f.rendered).toEqual([{ "tasks.claim": { status: "refused", action: "tasks.claim", reason: "Not allowed" } }]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "unauthorized" })]);
});

test("authorize_throw_fails_closed", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  for (const authorize of [
    async () => {
      throw new Error("password=hunter2 at policy.internal");
    },
    () => {
      throw new Error("sync secret");
    },
    async () => "yes" as never,
  ]) {
    const result = value(await handle(f, claim, "onPress", { authorize }));
    expect(result.actions["tasks.claim"]?.status).toBe("refused");
    expect(JSON.stringify([result.actions, f.events])).not.toContain("hunter2");
  }
  expect(f.log).toEqual([]);
});

test("invalid_offered_action_recorded_refused_under_offered_key", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const posted = { ...offered(claim, "onPress"), resultKey: "evil", args: { id: "other" } } as Intent;
  const result = value(await handle(f, claim, "onPress", { intent: posted }));
  expect(Object.keys(result.actions)).toEqual(["tasks.claim"]);
  expect(result.actions["tasks.claim"]).toEqual({ status: "refused", action: "tasks.claim", reason: "Not accepted" });
  expect(f.log).toEqual([]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "not-offered" })]);
  // The same bad intent again changes nothing, so the pipeline skips the render.
  const again = value(
    await handle(f, claim, "onPress", {
      intent: posted,
      actions: result.actions,
      served: result.served,
      origin: originOf(result.served, claim, "onPress"),
    }),
  );
  expect(again.served).toBe(result.served);
  // And it costs no store read, source read or widget run: the recorded statuses did not change.
  expect(f.reads).toEqual(["p1"]);
});

test("crafted_refusal_does_not_overwrite_a_recorded_action_status", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const intent = { ...offered(claim, "onPress"), args: { id: "other" } } as Intent;
  const actions = { "tasks.claim": { status: "pending", action: "tasks.claim" } } as const;
  const handled = value(await handle(f, claim, "onPress", { intent, actions }));
  expect(handled.actions).toBe(actions);
  expect(handled.served).toBe(f.first);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "not-offered" })]);
  expect(f.log).toEqual([]);
  expect(f.reads).toEqual([]);
  expect(f.rendered).toEqual([]);
});

test("repeated_refusals_cost_no_render", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const deny = async () => {
    f.log.push("authorize");
    return false;
  };
  const once = value(await handle(f, claim, "onPress", { authorize: deny }));
  expect(f.reads).toEqual(["p1"]);
  const reads = f.reads.length;
  const renders = f.rendered.length;
  // The same refusal again, from the state the host stored: nothing is loaded, read or rendered.
  const again = value(
    await handle(f, claim, "onPress", {
      authorize: deny,
      served: once.served,
      actions: once.actions,
      origin: originOf(once.served, claim, "onPress"),
    }),
  );
  expect(again.served).toBe(once.served);
  expect(again.actions).toEqual(once.actions);
  expect(f.reads.length).toBe(reads);
  expect(f.rendered.length).toBe(renders);
  expect(f.log).toEqual(["authorize", "authorize"]);
  expect(f.events.map((event) => event.type)).toEqual(["intent-refused", "intent-refused"]);
});

test("pending_then_ok_published_in_order", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const published: Rendered[] = [];
  const result = value(
    await handle(f, claim, "onPress", {
      publish: (frame: Rendered) => {
        f.log.push("publish");
        published.push(frame);
      },
    }),
  );
  expect(f.log).toEqual(["authorize", "publish", "dispatch", "publish"]);
  expect(f.rendered).toEqual([
    { "tasks.claim": { status: "pending", action: "tasks.claim" } },
    { "tasks.claim": { status: "ok", action: "tasks.claim", value: { owner: "alice" } } },
  ]);
  expect(published.map((frame) => [frame.skipped, frame.served.revision])).toEqual([
    [false, 2],
    [false, 3],
  ]);
  expect(published[1]?.served).toBe(result.served);
  // The result frame is a patch against the pending frame the client already holds.
  expect(result.patch?.base).toBe(2);
  expect(published[1]?.skipped === false && published[1].patch).toBe(result.patch);
});

test("no_pending_frame_without_publish", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = value(await handle(f, claim, "onPress"));
  expect(f.rendered).toHaveLength(1);
  expect(result.actions["tasks.claim"]?.status).toBe("ok");
  expect(result.served.revision).toBe(2);
});

test("dispatch_throw_becomes_failed_without_leak", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = value(
    await handle(f, claim, "onPress", {
      dispatch: async () => {
        throw new TypeError("password=hunter2 at db.internal");
      },
    }),
  );
  expect(result.actions["tasks.claim"]).toEqual({
    status: "failed",
    action: "tasks.claim",
    reason: "The action failed",
  });
  expect(JSON.stringify([result, f.events])).not.toContain("hunter2");
  expect(f.events).toEqual([{ type: "action-failed", placementId: "p1", action: "tasks.claim", error: "TypeError" }]);
  // A reported failure keeps the host's short reason, cut to 500 code points.
  const reported = value(
    await handle(f, claim, "onPress", { dispatch: async () => ({ ok: false, reason: "x".repeat(600) }) }),
  );
  expect((reported.actions["tasks.claim"]?.reason ?? "").length).toBe(500);
  const garbage = value(await handle(f, claim, "onPress", { dispatch: (async () => 42) as never }));
  expect(garbage.actions["tasks.claim"]?.reason).toBe("The action failed");
});

test("result_value_failing_schema_becomes_failed", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  for (const answer of [{ ok: true, value: { owner: "x".repeat(21) } }, { ok: true }, { ok: true, value: "alice" }]) {
    const result = value(await handle(f, claim, "onPress", { dispatch: async () => answer as DispatchResult }));
    expect(result.actions["tasks.claim"]).toEqual({
      status: "failed",
      action: "tasks.claim",
      reason: "Invalid result",
    });
  }
  expect(JSON.stringify(f.events)).not.toContain("xxxx");
});

test("value_dropped_without_result_schema", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const result = value(
    await handle(f, note, "onPress", {
      origin: { ...originOf(f.first, note, "onPress"), confirmed: true },
      dispatch: async () => ({ ok: true, value: { secret: "internal" } }),
    }),
  );
  expect(result.actions["note:t1"]).toEqual({ status: "ok", action: "tasks.note" });
  expect(JSON.stringify(f.rendered)).not.toContain("internal");
});

test("actions_over_64_evict_oldest_settled", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const settled = (status: "ok" | "pending") =>
    Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`k${i}`, { status, action: "tasks.note" }]));
  const result = value(await handle(f, claim, "onPress", { actions: settled("ok") }));
  const keys = Object.keys(result.actions);
  expect(keys).toHaveLength(64);
  expect(keys).not.toContain("k0");
  expect(keys).toContain("k1");
  expect(keys.at(-1)).toBe("tasks.claim");
  // Every slot pending: nothing runs, and nothing is dispatched.
  f.log.length = 0;
  const full = await handle(f, claim, "onPress", { actions: settled("pending") });
  expect(errorsOf(full)).toEqual([expect.objectContaining({ kind: "limit-exceeded", pointer: "/actions" })]);
  expect(f.log).toEqual([]);
  expect(f.events.at(-1)).toEqual(expect.objectContaining({ type: "intent-refused", reason: "limit" }));
});

test("set_state_persists_then_rerenders", async () => {
  const f = await fixture();
  const field = nodeOf(f.first.tree, "textField");
  const published: Rendered[] = [];
  const result = value(
    await handle(f, field, "onChange", {
      intent: { type: "setState", key: "label", value: "second" },
      publish: (frame: Rendered) => published.push(frame),
    }),
  );
  expect(f.written).toEqual([{ label: "second" }]);
  expect(await f.store.getState("p1", "")).toEqual({ label: "second" });
  expect(result.served.state).toEqual({ label: "second" });
  expect(result.served.revision).toBe(2);
  expect(result.patch?.base).toBe(1);
  expect(published).toHaveLength(1);
  expect(published[0]).toMatchObject({ served: result.served, skipped: false, patch: { base: 1 } });
  expect(f.log).toEqual(["authorize", "putStateIf"]);
});

test("set_state_unauthorized_writes_nothing", async () => {
  const f = await fixture();
  const field = nodeOf(f.first.tree, "textField");
  const intent: Intent = { type: "setState", key: "label", value: "secret-2nd" };
  const seen: unknown[] = [];
  for (const authorize of [
    async (i: Intent, viewer: string) => {
      seen.push([i, viewer]);
      return false;
    },
    async () => {
      throw new Error("password=hunter2 at policy.internal");
    },
    async () => "yes" as never,
  ]) {
    const result = value(await handle(f, field, "onChange", { intent, authorize }));
    // The served frame comes back as it was: nothing was loaded, written or rendered.
    expect(result.served).toBe(f.first);
    expect(result.actions).toEqual({});
  }
  expect(seen).toEqual([[intent, "alice"]]);
  expect(f.written).toEqual([]);
  expect(await f.store.getState("p1", "")).toBeUndefined();
  expect(f.reads).toEqual([]);
  expect(f.rendered).toEqual([]);
  expect(f.events.map((event) => event.type)).toEqual(["intent-refused", "intent-refused", "intent-refused"]);
  expect(f.events.every((event) => event.type === "intent-refused" && event.reason === "unauthorized")).toBe(true);
  expect(JSON.stringify(f.events)).not.toContain("hunter2");
  expect(JSON.stringify(f.events)).not.toContain("secret-2nd");
});

test("set_state_invalid_value_no_write", async () => {
  const f = await fixture();
  const field = nodeOf(f.first.tree, "textField");
  // The offered event already carries the manifest's state schema, so an over-long value stops at the offered check.
  const long = await handle(f, field, "onChange", {
    intent: { type: "setState", key: "label", value: "far too long for this" },
  });
  expect(errorsOf(long)).toEqual([expect.objectContaining({ kind: "invalid-prop", pointer: "/value" })]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "not-offered" })]);
  // Spec §8 asks for the second check against the manifest that is installed now: the placement moved to a
  // package that allows three characters after this tree was served.
  const narrow = { ...manifest, version: "1.1.0", state: schema({ label: { type: "string", maxLength: 3 } }) };
  const scenario: Scenario = { name: "default", params: {}, state: { label: "ab" }, context: {}, data: {} };
  await f.store.putPackage(
    value(
      pack(
        { template, manifest: { ...narrow, initialState: { label: "ab" } }, scenarios: [scenario] } as never,
        install,
      ),
    ),
  );
  await f.store.putPlacement({ id: "p1", slot: "main", widget: { id: "tasks", version: "1.1.0" }, params: {} });
  f.events.length = 0;
  const result = await handle(f, field, "onChange", { intent: { type: "setState", key: "label", value: "abcd" } });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "invalid-prop", pointer: "/value" })]);
  expect(f.written).toEqual([]);
  expect(await f.store.getState("p1", "")).toBeUndefined();
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "invalid-state" })]);
  expect(JSON.stringify(f.events)).not.toContain("abcd");
});

test("set_local_at_host_rejected", async () => {
  const f = await fixture();
  const field = nodeOf(f.first.tree, "textField");
  const result = await handle(f, field, "onChange", {
    intent: { type: "setLocal", key: "label", value: "x" } as never,
  });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "invalid-prop", pointer: "/type" })]);
  expect(f.log).toEqual([]);
});

test("no_effect_before_check_offered_and_authorize", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const field = nodeOf(f.first.tree, "textField");
  // Everything a bad intent can reach is refused before authorize, dispatch or any store write.
  await handle(f, claim, "onPress", { intent: { type: "action", name: "tasks.note", args: { id: "t1" } } });
  await handle(f, claim, "onPress", { intent: { type: "setState", key: "label", value: "x" } });
  await handle(f, field, "onChange", { intent: { type: "action", name: "tasks.claim", args: { id: "t1" } } });
  await handle(f, claim, "onPress", { origin: { ...originOf(f.first, claim, "onPress"), revision: 99 } });
  expect(f.log).toEqual([]);
  // A good one runs in exactly this order, for an action and for a state write alike.
  await handle(f, claim, "onPress");
  expect(f.log).toEqual(["authorize", "dispatch"]);
  await handle(f, field, "onChange", { intent: { type: "setState", key: "label", value: "ok" } });
  expect(f.log).toEqual(["authorize", "dispatch", "authorize", "putStateIf"]);
});

test("served_catalog_without_install_is_load_failed", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = await handle(f, claim, "onPress", { installs: {} });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "catalog-mismatch", pointer: "/catalogId" })]);
  expect(f.log).toEqual([]);
});

test("publish_failure_contained", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const result = value(
    await handle(f, claim, "onPress", {
      publish: async () => {
        throw new RangeError("socket closed");
      },
    }),
  );
  expect(result.actions["tasks.claim"]?.status).toBe("ok");
  expect(f.events.filter((event) => event.type === "publish-failed")).toEqual([
    { type: "publish-failed", placementId: "p1", error: "RangeError" },
    { type: "publish-failed", placementId: "p1", error: "RangeError" },
  ]);
  expect(JSON.stringify(f.events)).not.toContain("socket closed");
});

test("dispatched_action_outcome_survives_a_failed_render", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const renderErrors: LiveframeError[] = [{ kind: "render-failed", pointer: "/", message: "Runner crashed" }];
  const failingRunner: Runner = {
    async render() {
      return { ok: false, errors: renderErrors };
    },
  };
  const result = await handle(f, claim, "onPress", { runner: failingRunner });
  expect(f.log).toEqual(["authorize", "dispatch"]);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a failure");
  expect(result.errors).toEqual(renderErrors);
  expect(result.actions).toEqual({
    "tasks.claim": { status: "ok", action: "tasks.claim", value: { owner: "alice" } },
  });

  // Also when `resultKey` is offered, the outcome survives under `resultKey`.
  const keyedTemplate = {
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: [
        {
          key: "claim-row",
          kind: "button",
          props: { label: "Claim row" },
          events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" }, resultKey: "claim:t1" } },
        },
      ],
    },
  };
  const scenario: Scenario = { name: "default", params: {}, state: { label: "first" }, context: {}, data: {} };
  const keyedPkg = value(
    pack(
      { template: keyedTemplate, manifest: { ...manifest, version: "1.0.1" }, scenarios: [scenario] } as never,
      install,
    ),
  );
  await f.store.putPackage(keyedPkg);
  await f.store.putPlacement({ id: "p2", slot: "main", widget: { id: "tasks", version: "1.0.1" }, params: {} });
  const keyedServed = value(
    await renderPlacement({ ...f.host, placementId: "p2", catalogId: "proof.ui@1", viewer: "alice", context: {} }),
  ).served;
  const keyedButton = nodeOf(keyedServed.tree, "button", "Claim row");
  const keyedResult = await handle(f, keyedButton, "onPress", {
    served: keyedServed,
    origin: originOf(keyedServed, keyedButton, "onPress"),
    intent: offered(keyedButton, "onPress"),
    runner: failingRunner,
  });
  expect(keyedResult.ok).toBe(false);
  if (keyedResult.ok) throw new Error("Expected a failure");
  expect(keyedResult.errors).toEqual(renderErrors);
  expect(keyedResult.actions).toEqual({
    "claim:t1": { status: "ok", action: "tasks.claim", value: { owner: "alice" } },
  });
});

test("refused_action_status_survives_a_failed_render", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const renderErrors: LiveframeError[] = [{ kind: "render-failed", pointer: "/", message: "Runner crashed" }];
  const failingRunner: Runner = {
    async render() {
      return { ok: false, errors: renderErrors };
    },
  };
  const unauthorized = await handle(f, claim, "onPress", {
    authorize: async () => {
      f.log.push("authorize");
      return false;
    },
    runner: failingRunner,
  });
  expect(f.log).toEqual(["authorize"]);
  expect(unauthorized.ok).toBe(false);
  if (unauthorized.ok) throw new Error("Expected a failure");
  expect(unauthorized.errors).toEqual(renderErrors);
  expect(unauthorized.actions).toEqual({
    "tasks.claim": { status: "refused", action: "tasks.claim", reason: "Not allowed" },
  });

  // An offered action that fails the offered check (recorded under the tree's key) keeps its refusal too.
  const posted = { ...offered(claim, "onPress"), resultKey: "evil", args: { id: "other" } } as Intent;
  const notOffered = await handle(f, claim, "onPress", { intent: posted, runner: failingRunner });
  expect(notOffered.ok).toBe(false);
  if (notOffered.ok) throw new Error("Expected a failure");
  expect(notOffered.errors).toEqual(renderErrors);
  expect(notOffered.actions).toEqual({
    "tasks.claim": { status: "refused", action: "tasks.claim", reason: "Not accepted" },
  });
});

test("failure_before_any_status_carries_no_actions", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const field = nodeOf(f.first.tree, "textField");
  const existingActions = { "tasks.note": { status: "ok", action: "tasks.note" } as const };

  // Stale origin.
  const stale = await handle(f, claim, "onPress", {
    origin: { ...originOf(f.first, claim, "onPress"), revision: f.first.revision - 1 },
    actions: existingActions,
  });
  expect(stale.ok).toBe(false);
  if (stale.ok) throw new Error("Expected a failure");
  expect(stale.actions).toBeUndefined();
  expect(Object.hasOwn(stale, "actions")).toBe(false);

  // Full pending map.
  const allPending = Object.fromEntries(
    Array.from({ length: 64 }, (_, i) => [`k${i}`, { status: "pending", action: "tasks.note" } as const]),
  );
  const full = await handle(f, claim, "onPress", { actions: allPending });
  expect(full.ok).toBe(false);
  if (full.ok) throw new Error("Expected a failure");
  expect(full.actions).toBeUndefined();
  expect(Object.hasOwn(full, "actions")).toBe(false);

  // Failed load in the setState path (placement missing from store).
  await f.store.deletePlacement("p1");
  const missingPlacement = await handle(f, field, "onChange", {
    intent: { type: "setState", key: "label", value: "next" },
    actions: existingActions,
  });
  expect(missingPlacement.ok).toBe(false);
  if (missingPlacement.ok) throw new Error("Expected a failure");
  expect(missingPlacement.actions).toBeUndefined();
  expect(Object.hasOwn(missingPlacement, "actions")).toBe(false);
});

test("from_local_values_are_checked_against_the_capability_schema_and_refused_when_they_do_not_fit", async () => {
  const draft = {
    key: "draft",
    kind: "textField",
    props: { label: "Draft" },
    events: { onCommit: { type: "action", name: "tasks.claim", args: {}, fromLocal: { id: "draft" } } },
  };
  const f = await fixture({
    template: { format: "liveframe-template/1", root: { kind: "stack", children: [draft] } },
    manifest: {
      ...manifest,
      local: schema({ draft: { type: "string", maxLength: 100 } }),
      initialLocal: { draft: "" },
    },
  });
  const field = nodeOf(f.first.tree, "textField");
  // The tree offers no value: the browser fills it, so the host holds it to the capability's own bound (20).
  expect(offered(field, "onCommit")).toMatchObject({ fromLocal: { id: "draft" }, args: {} });
  const fits = value(
    await handle(f, field, "onCommit", { intent: { type: "action", name: "tasks.claim", args: { id: "t1" } } }),
  );
  expect(fits.actions["tasks.claim"]?.status).toBe("ok");
  expect(f.log).toEqual(["authorize", "dispatch"]);

  const g = await fixture({
    template: { format: "liveframe-template/1", root: { kind: "stack", children: [draft] } },
    manifest: {
      ...manifest,
      local: schema({ draft: { type: "string", maxLength: 100 } }),
      initialLocal: { draft: "" },
    },
  });
  const long = value(
    await handle(g, nodeOf(g.first.tree, "textField"), "onCommit", {
      intent: { type: "action", name: "tasks.claim", args: { id: "!".repeat(21) } },
    }),
  );
  expect(long.actions["tasks.claim"]).toEqual({ status: "refused", action: "tasks.claim", reason: "Not accepted" });
  expect(g.log).toEqual([]);
  expect(g.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "not-offered" })]);
});

/** Two fields writing two state keys, for the compare-and-set cases (plan 037 Task 6). */
const twoKeys = {
  template: {
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: ["label", "note"].map((key) => ({
        key,
        kind: "textField",
        props: { label: key, value: { $path: `state.${key}` } },
        events: { onChange: { type: "setState", key } },
      })),
    },
  },
  manifest: {
    ...manifest,
    // `note` is optional, so the scenario's `{ label }` still fits.
    state: {
      ...schema({ label: { type: "string", maxLength: 10 }, note: { type: "string", maxLength: 10 } }),
      required: ["label"],
    },
  },
};

/** Both calls read the stored state before either writes: the first `count` reads wait for each other. */
function interleaved(f: Fixture, count = 2) {
  const getState = f.host.store.getState;
  let waiting = 0;
  let release: () => void = () => {};
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.host.store.getState = async (...args) => {
    const stored = await getState(...args);
    if (waiting < count && ++waiting === count) release();
    if (waiting <= count) await barrier;
    return stored;
  };
}

const setBoth = (f: Fixture) =>
  Promise.all(
    (["label", "note"] as const).map((key) =>
      handle(f, nodeOf(f.first.tree, "textField", key), "onChange", {
        intent: { type: "setState", key, value: `${key}-2` },
      }),
    ),
  );

test("concurrent_set_state_on_two_keys_keeps_both", async () => {
  const f = await fixture(twoKeys);
  interleaved(f);
  const results = await setBoth(f);
  expect(results.every((result) => result.ok)).toBe(true);
  expect(await f.store.getState("p1", "")).toEqual({ label: "label-2", note: "note-2" });
  // One write won at once; the other lost the compare, re-read and re-applied its key.
  expect(f.log.filter((entry) => entry === "putStateIf")).toHaveLength(3);
  expect(f.log).not.toContain("putState");

  // The same interleaving through `putState` loses a write: the case above would fail without the method.
  const plain = await fixture(twoKeys);
  delete (plain.host.store as Partial<typeof plain.store>).putStateIf;
  interleaved(plain);
  await setBoth(plain);
  expect(await plain.store.getState("p1", "")).not.toEqual({ label: "label-2", note: "note-2" });
});

test("contended_write_gives_up_with_version_conflict", async () => {
  const f = await fixture();
  let attempts = 0;
  f.host.store.putStateIf = async () => {
    attempts++;
    return false;
  };
  const result = await handle(f, nodeOf(f.first.tree, "textField"), "onChange", {
    intent: { type: "setState", key: "label", value: "second" },
  });
  expect(errorsOf(result)).toEqual([expect.objectContaining({ kind: "version-conflict", pointer: "/state" })]);
  expect(attempts).toBe(4);
  expect(await f.store.getState("p1", "")).toBeUndefined();
  expect(f.rendered).toEqual([]);
  expect(f.events).toEqual([expect.objectContaining({ type: "intent-refused", reason: "conflict" })]);
  expect(JSON.stringify(f.events)).not.toContain("second");
});

test("store_without_the_method_behaves_as_before", async () => {
  const f = await fixture();
  delete (f.host.store as Partial<typeof f.store>).putStateIf;
  let stateReads = 0;
  const getState = f.host.store.getState;
  f.host.store.getState = async (...args) => {
    stateReads++;
    return getState(...args);
  };
  const result = value(
    await handle(f, nodeOf(f.first.tree, "textField"), "onChange", {
      intent: { type: "setState", key: "label", value: "second" },
    }),
  );
  expect(result.served.state).toEqual({ label: "second" });
  expect(await f.store.getState("p1", "")).toEqual({ label: "second" });
  expect(f.log).toEqual(["authorize", "putState"]);
  expect(stateReads).toBe(1);
});

test("set_state_with_compare_and_set_reads_and_writes_state_once", async () => {
  const f = await fixture();
  let stateReads = 0;
  const getState = f.host.store.getState;
  f.host.store.getState = async (...args) => {
    stateReads++;
    return getState(...args);
  };
  value(
    await handle(f, nodeOf(f.first.tree, "textField"), "onChange", {
      intent: { type: "setState", key: "label", value: "second" },
    }),
  );
  expect(stateReads).toBe(1);
  expect(f.log).toEqual(["authorize", "putStateIf"]);
});

test("admit_refuses_an_intent_before_dispatch", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const field = nodeOf(f.first.tree, "textField");
  const revoked = new Set([f.first.package.hash]);
  const admit = async ({ hash }: { hash: string }) => !revoked.has(hash);
  f.events.length = 0;
  const action = await handle(f, claim, "onPress", { admit } as never);
  expect(errorsOf(action)).toEqual([{ kind: "not-admitted", pointer: "/widget", message: "Package not admitted" }]);
  const setState = await handleIntent<string>({
    ...f.host,
    served: f.first,
    origin: originOf(f.first, field, "onChange"),
    intent: { ...offered(field, "onChange"), value: "next" } as Intent,
    viewer: "alice",
    context: {},
    authorize: async () => true,
    dispatch: async () => ({ ok: true }),
    admit,
  });
  expect(errorsOf(setState)[0]).toMatchObject({ kind: "not-admitted", pointer: "/widget" });
  // Nothing authorised, dispatched, written or rendered; each refusal is a load failure.
  expect(f.log).toEqual([]);
  expect(f.written).toEqual([]);
  expect(f.rendered).toEqual([]);
  expect(f.events.map((event) => event.type)).toEqual(["load-failed", "load-failed"]);
});

const dirs: string[] = [];
afterAll(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));
const referenceStores: [string, () => Promise<Store>][] = [
  ["memoryStore", async () => memoryStore()],
  [
    "fileStore",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "liveframe-claim-"));
      dirs.push(dir);
      return fileStore(dir);
    },
  ],
];

for (const [label, create] of referenceStores) {
  test(`same_intent_posted_twice_dispatches_once (${label})`, async () => {
    const f = await fixture(undefined, (await create()) as ReturnType<typeof memoryStore>);
    const claim = nodeOf(f.first.tree, "button", "tasks.claim");
    const origin = originOf(f.first, claim, "onPress");
    const once = value(await handle(f, claim, "onPress", { origin }));
    // The revision the origin names is still served, as when a render is skipped.
    await handle(f, claim, "onPress", { origin, actions: once.actions });
    expect(f.log).toEqual(["authorize", "dispatch"]);
    expect(f.events.filter((event) => event.type === "intent-refused")).toEqual([
      { type: "intent-refused", placementId: "p1", reason: "duplicate" },
    ]);
    const field = nodeOf(f.first.tree, "textField");
    const write = {
      origin: originOf(f.first, field, "onChange"),
      intent: { type: "setState", key: "label", value: "x" },
    };
    await handle(f, field, "onChange", write as never);
    await handle(f, field, "onChange", write as never);
    expect(f.log).toEqual(["authorize", "dispatch", "authorize", f.host.store.putStateIf ? "putStateIf" : "putState"]);
  });

  test(`concurrent_duplicates_dispatch_once (${label})`, async () => {
    const f = await fixture(undefined, (await create()) as ReturnType<typeof memoryStore>);
    const claim = nodeOf(f.first.tree, "button", "tasks.claim");
    const origin = originOf(f.first, claim, "onPress");
    const results = await Promise.all([1, 2, 3].map(() => handle(f, claim, "onPress", { origin })));
    expect(results.every((result) => result.ok)).toBe(true);
    expect(f.log.filter((entry) => entry === "dispatch")).toEqual(["dispatch"]);
    expect(f.log.filter((entry) => entry === "authorize")).toEqual(["authorize"]);
  });
}

test("duplicate_returns_the_given_frame_and_actions", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const origin = originOf(f.first, claim, "onPress");
  value(await handle(f, claim, "onPress", { origin }));
  f.rendered.length = 0;
  f.reads.length = 0;
  f.events.length = 0;
  const actions = { "tasks.claim": { status: "pending", action: "tasks.claim" } } as const;
  const again = value(await handle(f, claim, "onPress", { origin, actions }));
  expect(again.served).toBe(f.first);
  expect(again.actions).toBe(actions);
  expect(f.rendered).toEqual([]);
  expect(f.reads).toEqual([]);
  expect(f.events).toEqual([{ type: "intent-refused", placementId: "p1", reason: "duplicate" }]);
});

test("origin_without_intent_id_is_refused_when_the_store_claims", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const { intentId: _, ...bare } = originOf(f.first, claim, "onPress");
  const result = value(await handle(f, claim, "onPress", { origin: bare }));
  expect(result.actions).toEqual({
    "tasks.claim": { status: "refused", action: "tasks.claim", reason: "Not accepted" },
  });
  const field = nodeOf(f.first.tree, "textField");
  const { intentId: __, ...write } = originOf(f.first, field, "onChange");
  const refused = await handle(f, field, "onChange", {
    origin: write,
    intent: { type: "setState", key: "label", value: "x" },
  });
  expect(errorsOf(refused)).toEqual([expect.objectContaining({ kind: "invalid-prop", pointer: "/origin/intentId" })]);
  expect(f.log).toEqual([]);
  expect(f.events.map((event) => event.type === "intent-refused" && event.reason)).toEqual([
    "not-offered",
    "not-offered",
  ]);
});

test("store_without_claim_intent_behaves_as_before", async () => {
  const f = await fixture();
  delete (f.host.store as Partial<Store>).claimIntent;
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const { intentId: _, ...bare } = originOf(f.first, claim, "onPress");
  const origin = originOf(f.first, claim, "onPress");
  for (const posted of [bare, origin, origin]) value(await handle(f, claim, "onPress", { origin: posted }));
  expect(f.log).toEqual(["authorize", "dispatch", "authorize", "dispatch", "authorize", "dispatch"]);
  expect(f.events.filter((event) => event.type === "intent-refused")).toEqual([]);
});

test("action_with_a_pending_result_key_is_busy", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const actions = { "tasks.claim": { status: "pending", action: "tasks.claim" } } as const;
  const result = value(await handle(f, claim, "onPress", { actions }));
  expect(result.served).toBe(f.first);
  expect(result.actions).toBe(actions);
  expect(f.log).toEqual([]);
  expect(f.rendered).toEqual([]);
  expect(f.events).toEqual([{ type: "intent-refused", placementId: "p1", reason: "busy" }]);
  // A settled entry under the key does not block a new run.
  const settled = { "tasks.claim": { status: "ok", action: "tasks.claim" } } as const;
  value(await handle(f, claim, "onPress", { actions: settled }));
  expect(f.log).toEqual(["authorize", "dispatch"]);
});

/** Replace the global timers for one test: `fire()` runs every timer still set. */
function fakeTimers() {
  const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
  const timers = new Map<number, () => void>();
  const delays: number[] = [];
  let next = 0;
  globalThis.setTimeout = ((run: (...a: unknown[]) => void, ms: number, ...rest: unknown[]) => {
    delays.push(ms);
    timers.set(++next, () => run(...rest));
    return next;
  }) as never;
  globalThis.clearTimeout = ((id: number) => void timers.delete(id)) as never;
  return {
    delays,
    timers,
    fire: () => {
      for (const [id, run] of [...timers]) {
        timers.delete(id);
        run();
      }
    },
    restore: () => Object.assign(globalThis, real),
  };
}

/** A dispatch that settles only when the test says so. */
function held() {
  let settle: (result: DispatchResult) => void = () => {};
  const promise = new Promise<DispatchResult>((done) => (settle = done));
  return { dispatch: () => promise, settle: (result: DispatchResult) => settle(result) };
}

test("dispatch_past_the_timeout_is_recorded_failed", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const clock = fakeTimers();
  try {
    const op = held();
    const call = handle(f, claim, "onPress", { dispatch: op.dispatch, dispatchTimeoutMs: 30_000 });
    while (clock.timers.size === 0) await Promise.resolve();
    expect(clock.delays).toEqual([30_000]);
    clock.fire();
    const result = value(await call);
    expect(result.actions["tasks.claim"]).toEqual({
      status: "failed",
      action: "tasks.claim",
      reason: "The action timed out",
    });
    expect(result.served.revision).toBe(2);
    expect(f.events).toEqual([
      { type: "action-failed", placementId: "p1", action: "tasks.claim", error: "TimeoutError" },
    ]);
    // A dispatch that settles first clears its timer.
    value(await handle(f, claim, "onPress", { dispatchTimeoutMs: 30_000 }));
    expect(clock.delays).toHaveLength(2);
    expect(clock.timers.size).toBe(0);
  } finally {
    clock.restore();
  }
});

test("late_result_after_a_timeout_is_ignored", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const clock = fakeTimers();
  try {
    const op = held();
    const call = handle(f, claim, "onPress", { dispatch: op.dispatch, dispatchTimeoutMs: 5 });
    while (clock.timers.size === 0) await Promise.resolve();
    clock.fire();
    const result = value(await call);
    const recorded = structuredClone(result.actions);
    const renders = f.rendered.length;
    f.events.length = 0;
    op.settle({ ok: true, value: { owner: "alice" } });
    await Bun.sleep(0);
    expect(result.actions).toEqual(recorded);
    expect(result.actions["tasks.claim"]?.status).toBe("failed");
    expect(f.rendered).toHaveLength(renders);
    expect(f.events).toEqual([]);
  } finally {
    clock.restore();
  }
});

test("no_timeout_option_creates_no_timer", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const clock = fakeTimers();
  try {
    value(await handle(f, claim, "onPress"));
    expect(clock.delays).toEqual([]);
  } finally {
    clock.restore();
  }
});

test("invalid_dispatch_timeout_is_refused_before_anything_runs", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  for (const dispatchTimeoutMs of [0, -1, 1.5, Number.NaN, 2_147_483_648, "10" as never]) {
    const result = await handle(f, claim, "onPress", { dispatchTimeoutMs });
    expect(errorsOf(result)).toEqual([
      expect.objectContaining({ kind: "invalid-prop", pointer: "/dispatchTimeoutMs" }),
    ]);
  }
  expect(f.log).toEqual([]);
  expect(f.events).toEqual([]);
});

/** Run `handle` with callbacks that record the third argument each receives. */
async function contexts(f: Fixture, node: UiNode, event: string, extra: Parameters<typeof handle>[3] = {}) {
  const seen: { authorize: IntentContext[]; dispatch: IntentContext[] } = { authorize: [], dispatch: [] };
  const result = await handle(f, node, event, {
    authorize: async (_intent: Intent, _viewer: string, context: IntentContext) => {
      seen.authorize.push(context);
      return true;
    },
    dispatch: async (_intent: Intent, _viewer: string, context: IntentContext) => {
      seen.dispatch.push(context);
      return { ok: true, value: { owner: "alice" } };
    },
    ...extra,
  });
  return { result, ...seen };
}

test("authorize_and_dispatch_receive_the_context", async () => {
  const f = await fixture();
  const note = nodeOf(f.first.tree, "button", "tasks.note");
  const origin = { ...originOf(f.first, note, "onPress"), confirmed: true as const };
  const { authorize, dispatch } = await contexts(f, note, "onPress", { origin });
  expect(authorize).toHaveLength(1);
  // One context per call, shared by both callbacks.
  expect(dispatch).toEqual([authorize[0] as IntentContext]);
  const context = authorize[0] as IntentContext;
  expect(context).toBe(dispatch[0] as IntentContext);
  const { id, version, hash } = f.first.package;
  expect(context).toEqual({
    origin,
    placementId: "p1",
    scope: "",
    package: { id, version, hash },
    resultKey: "note:t1",
    idempotencyKey: idempotencyKey("p1", "", hash, { ...origin, intentId: origin.intentId as string }),
  });
  // Read from `served` and the checked origin, never from the posted intent: no intent field leaks in.
  expect(Object.keys(context).sort()).toEqual(
    ["idempotencyKey", "origin", "package", "placementId", "resultKey", "scope"].sort(),
  );
  expect(context.origin).not.toBe(origin);
  expect(Object.isFrozen(context) && Object.isFrozen(context.origin) && Object.isFrozen(context.package)).toBe(true);
  expect(context.package).not.toBe(f.first.package);

  // A `setState` is authorised with no result key; an origin without an id gets no idempotency key.
  delete (f.host.store as Partial<Store>).claimIntent;
  const field = nodeOf(f.first.tree, "textField");
  const { intentId: _, ...bare } = originOf(f.first, field, "onChange");
  const state = await contexts(f, field, "onChange", {
    origin: bare,
    intent: { type: "setState", key: "label", value: "second" },
  });
  expect(state.dispatch).toEqual([]);
  expect(state.authorize).toEqual([{ origin: bare, placementId: "p1", scope: "", package: { id, version, hash } }]);
});

test("two_argument_callbacks_still_work", async () => {
  const f = await fixture();
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const authorize = async (intent: Intent, viewer: string) => intent.type === "action" && viewer === "alice";
  const dispatch = async (_intent: Intent, _viewer: string): Promise<DispatchResult> => ({
    ok: true,
    value: { owner: "alice" },
  });
  // Type level: a two-argument function is assignable to each callback.
  const args: Pick<Parameters<typeof handleIntent<string>>[0], "authorize" | "dispatch"> = { authorize, dispatch };
  const result = value(await handle(f, claim, "onPress", args));
  expect(result.actions["tasks.claim"]?.status).toBe("ok");
});

test("idempotency_key_is_stable_for_one_intent_and_differs_per_emit", async () => {
  const f = await fixture();
  // Without a claiming store, so the retry of one id reaches `dispatch` again.
  delete (f.host.store as Partial<Store>).claimIntent;
  const claim = nodeOf(f.first.tree, "button", "tasks.claim");
  const origin = originOf(f.first, claim, "onPress");
  const first = await contexts(f, claim, "onPress", { origin });
  const retry = await contexts(f, claim, "onPress", { origin: { ...origin } });
  const next = await contexts(f, claim, "onPress");
  const key = first.dispatch[0]?.idempotencyKey;
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(retry.dispatch[0]?.idempotencyKey).toBe(key as string);
  expect(next.dispatch[0]?.idempotencyKey).not.toBe(key as string);
});

type Six = [string, string, string, string, string, string];
test("idempotency_key_matches_its_vector", () => {
  expect(idempotencyVectors.length).toBeGreaterThanOrEqual(3);
  for (const { value: input, sha256 } of idempotencyVectors) {
    const [placementId, scope, hash, nodeId, event, intentId] = input as Six;
    expect(idempotencyKey(placementId, scope, hash, { nodeId, event, intentId })).toBe(sha256);
  }
});

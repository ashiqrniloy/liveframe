import { expect, test } from "bun:test";
import {
  checkOffered,
  type Json,
  obj,
  type Result,
  str,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { type HostEvent, type Rendered, renderCache, renderPlacement } from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { type Runner, templateRunner } from "@arnilo/liveframe/preview";
import { validatorFor } from "@arnilo/liveframe/runner-kit";
import { memoryStore } from "@arnilo/liveframe/store";
import type { Template } from "@arnilo/liveframe/template";
import { heldRenders } from "../host/render-cache.ts";
import { acceptedBy } from "../validate/accepted.ts";
import { factsOf } from "../validate/compile.ts";
import { reframe } from "../validate/framed.ts";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: { "notes.save": { description: "Save a note", args: obj({}) } },
    sources: { "notes.read": { description: "A note", params: obj({}), result: str({ maxLength: 20 }) } },
  }),
);
const install = { catalog, capabilities };

const manifest = {
  format: "liveframe-manifest/1",
  id: "notes",
  version: "1.0.0",
  catalogId: "proof.ui@1",
  params: { type: "object", properties: { label: str({ maxLength: 40 }) }, required: [], additionalProperties: false },
  state: {
    type: "object",
    properties: { label: str({ maxLength: 40 }) },
    required: ["label"],
    additionalProperties: false,
  },
  context: {
    type: "object",
    properties: { locale: str({ maxLength: 10 }) },
    required: [],
    additionalProperties: false,
  },
  initialState: { label: "first" },
  sources: { note: { source: "notes.read", params: {} } },
  actions: ["notes.save"],
};
const template: Template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { kind: "text", key: "label", props: { text: { $path: "state.label" } } },
      { kind: "text", key: "note", props: { text: { $path: "data.note" } } },
    ],
  },
};
const pkg = value(
  pack(
    {
      template,
      manifest,
      scenarios: [{ name: "default", params: {}, state: { label: "first" }, context: {}, data: { note: "n" } }],
    },
    install,
  ),
);

/** A store with placements `p1` and `p2` of the widget, `p2` with other params. */
async function storeOf() {
  const store = memoryStore();
  await store.putPackage(pkg);
  const widget = { id: "notes", version: "1.0.0" };
  await store.putPlacement({ id: "p1", slot: "main", widget, params: {} });
  await store.putPlacement({ id: "p2", slot: "main", widget, params: { label: "other" } });
  return store;
}

/** The template runner, counting its calls; `fail` makes the next calls fail. */
function countingRunner() {
  const real = templateRunner();
  const runner = {
    calls: 0,
    fail: 0,
    async render(...args: Parameters<Runner["render"]>) {
      runner.calls++;
      // Let concurrent callers arrive while this render is in flight.
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (runner.fail > 0) {
        runner.fail--;
        return { ok: false, errors: [{ kind: "render-failed", pointer: "", message: "boom" }] };
      }
      return real.render(...args);
    },
  };
  return runner as Runner & { calls: number; fail: number };
}

/** A viewer's resolver: every viewer reads the note `notes[viewer] ?? "shared"`. */
const resolver =
  (notes: Record<string, string> = {}) =>
  async (calls: readonly { id: string }[], viewer: string) =>
    Object.fromEntries(calls.map(({ id }) => [id, { ok: true as const, value: notes[viewer] ?? "shared" }]));

function wiringOf(store: Awaited<ReturnType<typeof storeOf>>, runner: Runner, extra: Record<string, unknown> = {}) {
  return {
    store,
    runner,
    installs: { "proof.ui@1": install },
    resolve: resolver(),
    renderCache: renderCache(),
    catalogId: "proof.ui@1",
    context: {},
    ...extra,
  };
}

const served = (result: Result<Rendered>) => value(result).served;
const rootOf = (result: Result<Rendered>) => served(result).tree.root;

test("n_viewers_with_equal_inputs_invoke_the_runner_once", async () => {
  const store = await storeOf();
  // Sequential: three viewers, each with its own surface.
  const runner = countingRunner();
  const wiring = wiringOf(store, runner);
  const trees = [];
  for (const viewer of ["alice", "bob", "carol"])
    trees.push(served(await renderPlacement({ ...wiring, placementId: "p1", viewer, surfaceId: viewer })).tree);
  expect(runner.calls).toBe(1);
  expect(trees.map((tree) => tree.surfaceId)).toEqual(["alice", "bob", "carol"]);
  expect(new Set(trees.map((tree) => tree.root)).size).toBe(1);

  // Concurrent: the cache holds the in-flight render.
  const concurrent = countingRunner();
  const shared = wiringOf(store, concurrent);
  const all = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      renderPlacement({ ...shared, placementId: "p1", viewer: `v${i}`, surfaceId: `s${i}` }),
    ),
  );
  expect(concurrent.calls).toBe(1);
  expect(all.map((result) => served(result).tree.surfaceId)).toEqual(all.map((_, i) => `s${i}`));
});

test("viewers_with_different_data_never_share_a_tree", async () => {
  const store = await storeOf();
  const runner = countingRunner();
  const wiring = wiringOf(store, runner, { resolve: resolver({ bob: "bob's note" }) });
  const alice = await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice" });
  const bob = await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob" });
  expect(runner.calls).toBe(2);
  expect(rootOf(alice).children?.[1]?.props).toEqual({ text: "shared" });
  expect(rootOf(bob).children?.[1]?.props).toEqual({ text: "bob's note" });

  // Context, params, state and action statuses each keep trees apart.
  const differing: Record<string, unknown>[] = [
    { context: { locale: "fr" } },
    { placementId: "p2" },
    { state: { label: "second" } },
    { actions: { "notes.save": { status: "pending", action: "notes.save" } } },
  ];
  for (const extra of differing) {
    const counted = countingRunner();
    const each = wiringOf(store, counted);
    const first = await renderPlacement({ ...each, placementId: "p1", viewer: "alice" });
    const second = await renderPlacement({ ...each, placementId: "p1", viewer: "bob", ...extra });
    expect(counted.calls).toBe(2);
    expect(rootOf(second)).not.toBe(rootOf(first));
  }
});

test("a_shared_tree_carries_each_viewers_surface_and_revision", async () => {
  const store = await storeOf();
  const wiring = wiringOf(store, countingRunner());
  const alice = served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice", surfaceId: "s-a" }));
  const bob = served(
    await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob", surfaceId: "s-b", revision: 7 }),
  );
  expect([alice.tree.surfaceId, alice.tree.revision, alice.revision]).toEqual(["s-a", 1, 1]);
  expect([bob.tree.surfaceId, bob.tree.revision, bob.revision]).toEqual(["s-b", 7, 7]);
  expect(bob.tree.root).toBe(alice.tree.root);
  expect(Object.isFrozen(bob.tree)).toBe(true);
  // A later render of bob's surface diffs against bob's own previous.
  const next = value(
    await renderPlacement({
      ...wiring,
      placementId: "p1",
      viewer: "bob",
      surfaceId: "s-b",
      previous: bob,
      state: { label: "next" },
    }),
  );
  expect(next.skipped).toBe(false);
  expect(next.served.tree.revision).toBe(8);
  expect(next.skipped === false && next.patch?.surfaceId).toBe("s-b");
});

test("a_failed_render_is_not_cached", async () => {
  const store = await storeOf();
  const runner = countingRunner();
  const wiring = wiringOf(store, runner);
  runner.fail = 1;
  const events: HostEvent[] = [];
  const failing = await Promise.all(
    ["alice", "bob"].map((viewer) =>
      renderPlacement({ ...wiring, placementId: "p1", viewer, onEvent: (event: HostEvent) => events.push(event) }),
    ),
  );
  // One render in flight, its failure received by both callers.
  expect(runner.calls).toBe(1);
  expect(failing.map((result) => result.ok)).toEqual([false, false]);
  expect(events.map((event) => event.type)).toEqual(["render-failed", "render-failed"]);
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "carol" }));
  expect(runner.calls).toBe(2);
});

test("a_replaced_install_does_not_hit", async () => {
  const store = await storeOf();
  const runner = countingRunner();
  const wiring = wiringOf(store, runner);
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice" }));
  // Same catalog id, same documents, another install object: no entry of the old one is reached.
  const replaced = { ...wiring, installs: { "proof.ui@1": { ...install } } };
  served(await renderPlacement({ ...replaced, placementId: "p1", viewer: "bob" }));
  expect(runner.calls).toBe(2);
  served(await renderPlacement({ ...replaced, placementId: "p1", viewer: "carol" }));
  expect(runner.calls).toBe(2);
});

test("check_offered_accepts_an_intent_on_a_shared_tree", async () => {
  const store = await storeOf();
  const wiring = wiringOf(store, countingRunner());
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice" }));
  const validator = validatorFor({ ...install, manifest: pkg.manifest }, pkg.hash) as {
    validateTree: (...args: unknown[]) => unknown;
  };
  const real = validator.validateTree;
  let walks = 0;
  validator.validateTree = (...args) => {
    walks++;
    return real(...args);
  };
  try {
    const bob = served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob", surfaceId: "s-b" }));
    expect(bob.validator).toBe(validator as never);
    expect(acceptedBy(bob.tree, factsOf(bob.validator))).toBeDefined();
    const origin = { surfaceId: "s-b", revision: bob.revision, nodeId: "root", event: "onPress" };
    // Past the acceptance check, to the event the tree does not offer, without a walk.
    const checked = checkOffered(bob.tree, origin, { type: "setState", key: "label" } as never, bob.validator);
    expect(!checked.ok && checked.errors[0]?.kind).toBe("undeclared-event");
    expect(walks).toBe(0);
  } finally {
    validator.validateTree = real;
  }
});

test("render_cache_is_bounded", async () => {
  const store = await storeOf();
  const runner = countingRunner();
  const cache = renderCache({ maxEntries: 2 });
  const wiring = wiringOf(store, runner, { renderCache: cache });
  for (const label of ["a", "b", "c"])
    served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice", state: { label } }));
  expect(heldRenders(cache)).toBe(2);
  // "a" was evicted; "c" is still held.
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob", state: { label: "c" } }));
  expect(runner.calls).toBe(3);
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob", state: { label: "a" } }));
  expect(runner.calls).toBe(4);
  for (const maxEntries of [0, -1, 1.5, Number.NaN]) expect(() => renderCache({ maxEntries })).toThrow();
});

test("render_shared_event_holds_no_values", async () => {
  const store = await storeOf();
  const events: HostEvent[] = [];
  const wiring = wiringOf(store, countingRunner(), { onEvent: (event: HostEvent) => events.push(event) });
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice" }));
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob", revision: 3 }));
  expect(events).toEqual([{ type: "render-shared", placementId: "p1", revision: 3 }]);
  expect(Object.isFrozen(events[0])).toBe(true);
});

test("a_runner_cannot_change_a_shared_tree", async () => {
  const store = await storeOf();
  // A cross-boundary runner whose tree the host walked; it keeps the object it returned.
  let kept: { root: { children: { props: { text: string } }[] } } | undefined;
  const real = templateRunner();
  const runner: Runner = {
    async render(...args) {
      const result = JSON.parse(JSON.stringify(await real.render(...args)));
      kept = result.value;
      return result;
    },
  };
  const wiring = wiringOf(store, runner);
  served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "alice" }));
  expect(() => {
    (kept as NonNullable<typeof kept>).root.children[0]!.props.text = "<forged>";
  }).toThrow(TypeError);
  const bob = served(await renderPlacement({ ...wiring, placementId: "p1", viewer: "bob" }));
  expect(bob.tree.root.children?.[0]?.props).toEqual({ text: "first" });
});

test("a_reframed_tree_records_the_totals_the_walk_would", () => {
  const validator = validatorFor({ ...install, manifest: pkg.manifest }, pkg.hash);
  const body = value(
    validator.validateTree({
      format: "liveframe/1",
      catalogId: "proof.ui@1",
      surfaceId: "s",
      revision: 1,
      focus: "root/a",
      root: { id: "root", kind: "stack", props: {}, children: [{ id: "root/a", kind: "text", props: { text: "x" } }] },
    } as Json),
  );
  const key = factsOf(validator);
  for (const [surfaceId, revision] of [
    ["a-much-longer-surface-id-é", 1234567],
    ["t", 0],
  ] as const) {
    const framed = reframe(body, surfaceId, revision, validator);
    expect([framed.surfaceId, framed.revision, framed.root]).toEqual([surfaceId, revision, body.root]);
    const copy = JSON.parse(JSON.stringify(framed));
    value(validator.validateTree(copy));
    const { ids, gated, ...recorded } = acceptedBy(framed, key) ?? ({} as never);
    const { ids: walkedIds, gated: walkedGated, ...walked } = acceptedBy(copy, key) ?? ({} as never);
    expect(recorded).toEqual(walked);
    expect([...ids]).toEqual([...walkedIds]);
    expect([...gated]).toEqual([...walkedGated]);
  }
  // An invalid frame is not recorded, so the host's check walks and rejects it.
  expect(acceptedBy(reframe(body, "", 1, validator), key)).toBeUndefined();
  // Over the byte limit once framed: not recorded either.
  const bytes = acceptedBy(body, key)?.bytes ?? 0;
  expect(acceptedBy(reframe(body, "s".repeat(100), 1, validator, { bytes }), key)).toBeUndefined();
});

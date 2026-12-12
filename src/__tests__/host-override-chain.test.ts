import { expect, test } from "bun:test";
import {
  type Intent,
  obj,
  type Result,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  createSession,
  handleIntent,
  memoryServedStore,
  renderPlacement,
  renderPlacements,
  type Served,
} from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore, type Store } from "@arnilo/liveframe/store";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

// Plan 053 Task 9a (impact finding F1): the host pipeline loads a placement through the app's override chain.

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: { "tasks.claim": { description: "Claim a task", args: obj({ id: str({ maxLength: 20 }) }) } },
    sources: {},
  }),
);
const install = { catalog, capabilities };
const object = (properties: Record<string, unknown>) => ({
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
  params: object({ label: str({ maxLength: 20 }) }),
  state: object({}),
  context: object({}),
  initialState: {},
  sources: {},
  actions: ["tasks.claim"],
};
const template = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { key: "title", kind: "text", props: { text: { $path: "params.label" } } },
      {
        key: "claim",
        kind: "button",
        props: { label: "Claim" },
        events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
      },
    ],
  },
};
const scenario = { name: "default", params: { label: "base" }, state: {}, context: {}, data: {} };
const pkg = value(pack({ template, manifest, scenarios: [scenario] } as never, install));

async function installed(): Promise<Store> {
  const store = memoryStore();
  await store.putPackage(pkg);
  await store.putPlacement({
    id: "p1",
    slot: "main",
    widget: { id: "tasks", version: "1.0.0" },
    params: { label: "base" },
  });
  await store.putOverrideIf?.(
    { placementId: "p1", scope: "org:acme", revision: 1, set: { params: { label: "acme" } } },
    undefined,
  );
  return store;
}

const wiring = (store: Store) => ({
  store,
  runner: templateRunner(),
  installs: { "proof.ui@1": install },
  resolve: async () => ({}),
});
const args = (store: Store) => ({
  ...wiring(store),
  placementId: "p1",
  catalogId: "proof.ui@1",
  scope: "u-42",
  viewer: "alice",
  context: {},
});

const nodeOf = (tree: UiTree, kind: string): UiNode => {
  const found = (tree.root.children ?? []).find((node) => node.kind === kind);
  if (!found) throw new Error(`No ${kind}`);
  return found;
};
const label = (served: Served) => nodeOf(served.tree, "text").props?.text;

let minted = 0;
const press = (served: Served) => {
  const node = nodeOf(served.tree, "button");
  return {
    origin: {
      surfaceId: served.tree.surfaceId,
      revision: served.revision,
      nodeId: node.id as string,
      event: "onPress",
      intentId: `intent-${String(++minted).padStart(10, "0")}`,
    },
    intent: node.events?.onPress as Intent,
    authorize: async () => true,
    dispatch: async () => ({ ok: true as const, value: null }),
  };
};

test("render_placement_loads_through_the_override_chain", async () => {
  const store = await installed();
  expect(label(value(await renderPlacement(args(store))).served)).toBe("base");
  expect(label(value(await renderPlacement({ ...args(store), chain: ["org:acme"] })).served)).toBe("acme");
  // A bad chain is the load's error, as in `loadPlacement`.
  const bad = await renderPlacement({ ...args(store), chain: [""] });
  expect(bad.ok).toBe(false);
  if (!bad.ok) expect(bad.errors[0]).toMatchObject({ kind: "invalid-document", pointer: "/chain/0" });
});

test("render_placements_takes_a_chain_per_request", async () => {
  const store = await installed();
  const { placementId, catalogId, scope, context } = args(store);
  const page = await renderPlacements({ ...wiring(store), viewer: "alice" }, [
    { placementId, catalogId, scope, context },
    { placementId, catalogId, scope, context, chain: ["org:acme"], surfaceId: "p1-acme" },
  ]);
  expect(page.map((rendered) => label(value(rendered).served))).toEqual(["base", "acme"]);
});

test("handle_intent_renders_again_through_the_same_chain", async () => {
  const store = await installed();
  const chain = ["org:acme"];
  const first = value(await renderPlacement({ ...args(store), chain })).served;
  const handled = value(
    await handleIntent<string>({
      ...wiring(store),
      served: first,
      chain,
      viewer: "alice",
      context: {},
      ...press(first),
    }),
  );
  expect(label(handled.served)).toBe("acme");
  // Without the chain the next render loads the base placement.
  const plain = value(
    await handleIntent<string>({ ...wiring(store), served: first, viewer: "alice", context: {}, ...press(first) }),
  );
  expect(label(plain.served)).toBe("base");
});

test("session_render_and_intent_keep_the_chain", async () => {
  const store = await installed();
  const session = createSession(wiring(store), memoryServedStore());
  const { placementId, catalogId, scope, context } = args(store);
  const chain = ["org:acme"];
  const drawn = value(
    await session.render({ key: "k1", placementId, catalogId, scope, context, viewer: "alice", chain }),
  );
  expect(label(drawn.rendered.served)).toBe("acme");
  const answered = value(
    await session.intent({ key: "k1", chain, viewer: "alice", context: {}, ...press(drawn.rendered.served) }),
  );
  expect(label(answered.handled.served)).toBe("acme");
});

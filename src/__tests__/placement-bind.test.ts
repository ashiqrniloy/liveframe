import { expect, test } from "bun:test";
import { type Result, str, validateCapabilities, validateCatalog } from "@arnilo/liveframe";
import { linked, type Rendered, renderPlacement } from "@arnilo/liveframe/host";
import { pack } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { loadPlacement, memoryStore, type Placement, type Store, validatePlacement } from "@arnilo/liveframe/store";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

// Plan 053 Task 5 (LF-52): a placement binds a params key to another placement's state, resolved by the host.

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog(catalogDoc));
const capabilities = value(validateCapabilities({ format: "liveframe-capabilities/1", actions: {}, sources: {} }));
const install = { catalog, capabilities };
const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const manifest = {
  format: "liveframe-manifest/1",
  id: "inspector",
  version: "1.0.0",
  catalogId: "proof.ui@1",
  params: object({ taskId: str({ maxLength: 10 }), mode: str({ maxLength: 10 }) }),
  state: object({}),
  context: object({}),
  initialState: {},
  sources: {},
  actions: [],
};
const pkg = value(
  pack(
    {
      template: {
        format: "liveframe-template/1",
        root: { kind: "text", props: { text: { $coalesce: [{ $path: "params.taskId" }, "-"] } } },
      },
      manifest,
      scenarios: [{ name: "default", params: { taskId: "t0" }, state: {}, context: {}, data: {} }],
    } as never,
    install,
  ),
);
const widget = { id: "inspector", version: "1.0.0" };
const queue: Placement = { id: "queue", slot: "home.main", widget, params: {} };
const inspector: Placement = {
  id: "inspector",
  slot: "home.side",
  widget,
  params: { mode: "full" },
  bind: { taskId: { placement: "queue", state: "selection.id", default: "none" } },
};

async function installed(...placements: Placement[]): Promise<Store> {
  const store = memoryStore();
  await store.putPackage(pkg);
  for (const placement of [queue, ...placements]) await store.putPlacement(placement);
  return store;
}
const params = async (store: Store, scope = "") =>
  value(await loadPlacement(store, "inspector", install, { scope })).params;

test("bound_param_is_read_from_the_source_state_in_the_same_scope", async () => {
  const store = await installed(inspector);
  await store.putState("queue", "", { selection: { id: "t-root" } });
  await store.putState("queue", "team", { selection: { id: "t-team" } });
  expect(await params(store)).toEqual({ mode: "full", taskId: "t-root" });
  expect(await params(store, "team")).toEqual({ mode: "full", taskId: "t-team" });
});

test("bound_value_that_misses_the_params_schema_is_invalid_params", async () => {
  const store = await installed(inspector);
  await store.putState("queue", "", { selection: { id: "far-too-long-an-id" } });
  const loaded = await loadPlacement(store, "inspector", install);
  expect(loaded.ok).toBe(false);
  if (!loaded.ok) expect(loaded.errors).toContainEqual(expect.objectContaining({ kind: "invalid-prop" }));
  if (!loaded.ok) expect(loaded.errors[0]?.pointer.startsWith("/params/taskId")).toBe(true);
  await store.putState("queue", "", { selection: { id: 7 } });
  expect((await loadPlacement(store, "inspector", install)).ok).toBe(false);
});

test("missing_source_state_or_placement_uses_the_default", async () => {
  // No state stored.
  expect(await params(await installed(inspector))).toEqual({ mode: "full", taskId: "none" });
  // The path yields nothing, or walks into a non-object.
  const store = await installed(inspector);
  await store.putState("queue", "", { selection: "t1" });
  expect(await params(store)).toEqual({ mode: "full", taskId: "none" });
  // The source placement does not exist: it has no state, which is not an error.
  const orphan = { ...inspector, bind: { taskId: { placement: "gone", state: "selection.id", default: "none" } } };
  expect(await params(await installed(orphan))).toEqual({ mode: "full", taskId: "none" });
  // Without a default, the key is left out and the schema decides.
  const bare = { ...inspector, bind: { taskId: { placement: "gone", state: "selection.id" } } };
  expect(await params(await installed(bare))).toEqual({ mode: "full" });
});

test("key_in_params_and_bind_is_rejected", () => {
  const result = validatePlacement({ ...inspector, params: { taskId: "t1" } });
  expect(result.ok ? [] : result.errors).toEqual([expect.objectContaining({ pointer: "/bind/taskId" })]);
});

test("self_binding_is_rejected", () => {
  const self = { ...inspector, bind: { taskId: { placement: "inspector", state: "selection.id" } } };
  const result = validatePlacement(self);
  expect(result.ok ? [] : result.errors).toEqual([
    expect.objectContaining({ kind: "invalid-document", pointer: "/bind/taskId/placement" }),
  ]);
});

test("linked_lists_each_reader_once_in_input_order", () => {
  const reads = (placement: string) => ({ placement, state: "x" });
  const placements = [
    { id: "b", bind: { one: reads("queue"), two: reads("queue") } },
    { id: "plain" },
    { id: "a", bind: { one: reads("other"), two: reads("queue") } },
    { id: "c", bind: { one: reads("other") } },
    { id: "b", bind: { one: reads("queue") } },
  ];
  expect(linked(placements, { placementId: "queue" })).toEqual(["b", "a"]);
  expect(linked(placements, { placementId: "nobody" })).toEqual([]);
});

test("placement_without_bind_reads_no_other_state", async () => {
  const { bind: _, ...unbound } = inspector;
  const store = await installed({ ...unbound, params: { taskId: "t1" } });
  const reads: string[] = [];
  const { load: _load, ...plain } = store;
  const spy: Store = {
    ...plain,
    getState: (id, scope) => {
      reads.push(id);
      return store.getState(id, scope);
    },
  };
  value(await loadPlacement(spy, "inspector", install));
  expect(reads).toEqual(["inspector"]);
  // With two bound keys on one source, that source is read once.
  const twice = await installed({
    ...inspector,
    params: {},
    bind: { taskId: inspector.bind?.taskId as never, mode: { placement: "queue", state: "mode" } },
  });
  const counted: string[] = [];
  const spied: Store = {
    ...twice,
    getState: (id, scope) => {
      counted.push(id);
      return twice.getState(id, scope);
    },
  };
  value(await loadPlacement(spied, "inspector", install));
  expect(counted.filter((id) => id === "queue")).toEqual(["queue"]);
});

test("selection_in_one_surface_drives_another_through_the_host", async () => {
  const store = await installed(inspector);
  const placements = [queue, inspector];
  const args = {
    store,
    runner: templateRunner(),
    installs: { "proof.ui@1": install },
    resolve: async () => ({}),
    placementId: "inspector",
    catalogId: "proof.ui@1",
    viewer: "alice",
    context: {},
  };
  const text = (rendered: Rendered) => (rendered.served.tree.root.props as { text?: unknown }).text;
  const first = value(await renderPlacement(args));
  expect(text(first)).toBe("none");
  // Placement A's state changes; the host asks which placements read it and renders them again.
  await store.putState("queue", "", { selection: { id: "t42" } });
  expect(linked(placements, { placementId: "queue" })).toEqual(["inspector"]);
  const second = value(await renderPlacement({ ...args, previous: first.served }));
  expect(second.skipped).toBeFalsy();
  expect(text(second)).toBe("t42");
  // An unchanged source value gives the same render key, so the render is skipped.
  const third = value(await renderPlacement({ ...args, previous: second.served }));
  expect(third.skipped).toBe(true);
});

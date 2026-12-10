import { expect, test } from "bun:test";
import {
  applyPatch,
  type Intent,
  type IntentOrigin,
  type Json,
  obj,
  type Result,
  str,
  type TreePatch,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import {
  createSession,
  dependents,
  type HostEvent,
  handleIntent,
  memoryServedStore,
  type Rendered,
  renderCache,
  renderPlacement,
  renderPlacements,
  reviveServed,
  type Served,
  type SourceCall,
  type SourceResult,
  toServedRecord,
} from "@arnilo/liveframe/host";
import { canonicalJson, pack, type Scenario } from "@arnilo/liveframe/pack";
import { templateRunner } from "@arnilo/liveframe/preview";
import { memoryStore, verifiedPackages } from "@arnilo/liveframe/store";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const catalog = value(validateCatalog({ ...catalogDoc, catalogId: "acme.ui@1" }));
const capabilities = value(
  validateCapabilities({
    format: "liveframe-capabilities/1",
    actions: {
      "tasks.claim": {
        description: "Claim a task",
        confirm: true,
        args: obj({ id: str({ maxLength: 20 }) }),
        result: obj({ owner: str({ maxLength: 20 }) }),
      },
      "selection.select": {
        description: "Select a task",
        args: obj({ id: str({ maxLength: 20 }) }),
      },
    },
    sources: {
      "selection.current": {
        description: "Current selection",
        params: obj({}),
        result: str({ maxLength: 20 }),
      },
    },
  }),
);
const install = { catalog, capabilities };

const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const tasksManifest = {
  format: "liveframe-manifest/1",
  id: "tasks",
  version: "1.0.0",
  catalogId: "acme.ui@1",
  params: schema({}),
  state: schema({ label: { type: "string", maxLength: 40 } }),
  context: schema({ locale: { type: "string", maxLength: 10 } }),
  initialState: { label: "first" },
  sources: {},
  actions: ["tasks.claim"],
};
const tasksTemplate = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      { key: "title", kind: "text", props: { text: { $path: "state.label" } } },
      {
        key: "claim",
        kind: "button",
        props: { label: "Claim" },
        events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t1" } } },
      },
      {
        key: "field",
        kind: "textField",
        props: { label: "Label", value: { $path: "state.label" } },
        events: { onChange: { type: "setState", key: "label" } },
      },
    ],
  },
};

const listManifest = {
  format: "liveframe-manifest/1",
  id: "list",
  version: "1.0.0",
  catalogId: "acme.ui@1",
  params: schema({}),
  state: schema({}),
  context: schema({ locale: { type: "string", maxLength: 10 } }),
  initialState: {},
  sources: {},
  actions: ["selection.select"],
};
const listTemplate = {
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    children: [
      {
        key: "select",
        kind: "button",
        props: { label: "Select" },
        events: { onPress: { type: "action", name: "selection.select", args: { id: "t2" } } },
      },
    ],
  },
};

const detailManifest = {
  format: "liveframe-manifest/1",
  id: "detail",
  version: "1.0.0",
  catalogId: "acme.ui@1",
  params: schema({}),
  state: schema({}),
  context: schema({ locale: { type: "string", maxLength: 10 } }),
  initialState: {},
  sources: { selected: { source: "selection.current", params: {} } },
  actions: [],
};
const detailTemplate = {
  format: "liveframe-template/1",
  root: { key: "selected", kind: "text", props: { text: { $path: "data.selected" } } },
};

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  ...args: string[]
) => (...values: unknown[]) => Promise<unknown>;
const transpiler = new Bun.Transpiler({ loader: "ts" });

/** Extract fenced `ts` blocks from `docs/host.md` and compile one against injected bindings. */
function compileBlock(block: string, params: readonly string[], tail = "") {
  const withoutImports = block.replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];\s*$/gm, "");
  const js = transpiler.transformSync(`${withoutImports}\n${tail}`);
  return new AsyncFunction(...params, js);
}

function nodeByKind(tree: UiTree, kind: string): UiNode {
  const walk = (node: UiNode): UiNode | undefined => {
    if (node.kind === kind) return node;
    for (const child of node.children ?? []) {
      const found = walk(child);
      if (found) return found;
    }
    return undefined;
  };
  const found = walk(tree.root);
  if (!found) throw new Error(`Missing ${kind}`);
  return found;
}

const isPatch = (payload: UiTree | TreePatch): payload is TreePatch => "ops" in payload;

test("host_guide_examples_send_nothing_for_a_skipped_render", async () => {
  const guide = await Bun.file(new URL("../../docs/host.md", import.meta.url)).text();
  const spec = await Bun.file(new URL("../../docs/spec.md", import.meta.url)).text();
  expect(guide).toContain("`{ served: previous, skipped: true }`");
  expect(guide).toContain("there is no `patch`: send nothing");
  expect(guide).not.toContain("result.value !== previous");
  expect(spec).toContain(
    "R6 returns `{ served: previous, skipped: true }`, with `served` the object passed in and no `patch`, `reset` or `migrated` (a host sends nothing for a skipped render)",
  );

  const blocks = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
  expect(blocks).toHaveLength(13);
  // The twelfth block is "Link placements".
  const [renderBlock, resolveBlock, , , , , , , intentBlock, coordinateBlock, pageBlock, , shareBlock] = blocks as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];

  const store = memoryStore();
  await store.putPackage(
    value(
      pack(
        {
          template: tasksTemplate,
          manifest: tasksManifest,
          scenarios: [{ name: "default", params: {}, state: { label: "first" }, context: { locale: "en" }, data: {} }],
        } as never,
        install,
      ),
    ),
  );
  await store.putPlacement({ id: "tasks", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });

  let currentSelection = "t1";
  await store.putPackage(
    value(
      pack(
        {
          template: listTemplate,
          manifest: listManifest,
          scenarios: [
            {
              name: "default",
              params: {},
              state: {},
              context: { locale: "en" },
              data: {},
            } satisfies Scenario,
          ],
        } as never,
        install,
      ),
    ),
  );
  await store.putPlacement({ id: "list", slot: "list", widget: { id: "list", version: "1.0.0" }, params: {} });

  await store.putPackage(
    value(
      pack(
        {
          template: detailTemplate,
          manifest: detailManifest,
          scenarios: [
            {
              name: "default",
              params: {},
              state: {},
              context: { locale: "en" },
              data: { selected: "t1" },
            } satisfies Scenario,
          ],
        } as never,
        install,
      ),
    ),
  );
  await store.putPlacement({ id: "detail", slot: "detail", widget: { id: "detail", version: "1.0.0" }, params: {} });

  // 1. Run the guide's `resolve` block.
  const runResolve = compileBlock(resolveBlock, ["allowed", "read"], "return resolve;");
  const resolve = (await runResolve(
    () => true,
    async (source: string) => (source === "selection.current" ? currentSelection : ""),
  )) as (calls: readonly SourceCall[], viewer: string) => Promise<Record<string, SourceResult>>;

  // 2. Run the guide's `Wire it once` render example: initial -> patched -> skipped.
  const runner = templateRunner();
  const events: HostEvent[] = [];
  const servedByPlacement = new Map<string, Served>();
  const actionsByPlacement = new Map<string, Record<string, never>>();
  const sent: Array<{ target: unknown; payload: UiTree | TreePatch }> = [];
  const session = { userId: "alice", user: "alice" };

  const runRenderExample = compileBlock(renderBlock, [
    "renderPlacement",
    "store",
    "runner",
    "catalog",
    "capabilities",
    "resolve",
    "verifiedPackages",
    "log",
    "servedByPlacement",
    "session",
    "send",
    "client",
  ]);
  const callRenderExample = () =>
    runRenderExample(
      renderPlacement,
      store,
      runner,
      catalog,
      capabilities,
      resolve,
      verifiedPackages,
      (_type: string, event: HostEvent) => events.push(event),
      servedByPlacement,
      session,
      (target: unknown, payload: UiTree | TreePatch) => sent.push({ target, payload }),
      "client-1",
    );

  // First render sends the whole tree (revision 1).
  await callRenderExample();
  expect(sent).toHaveLength(1);
  expect(isPatch(sent[0]!.payload)).toBe(false);
  let clientTree = sent[0]!.payload as UiTree;
  expect(clientTree.revision).toBe(1);

  // Change state and render again: sends a patch (base 1 -> revision 2).
  await store.putState("tasks", session.userId, { label: "second" });
  await callRenderExample();
  expect(sent).toHaveLength(2);
  expect(isPatch(sent[1]!.payload)).toBe(true);
  const rev2Patch = sent[1]!.payload as TreePatch;
  expect(rev2Patch.base).toBe(1);
  expect(rev2Patch.revision).toBe(2);
  clientTree = value(applyPatch(clientTree, rev2Patch));
  expect(servedByPlacement.get("tasks")?.revision).toBe(2);
  expect(servedByPlacement.get("tasks")).not.toHaveProperty("patch");

  // Render again unchanged: the skipped render carries no patch, and NOTHING is sent.
  await callRenderExample();
  expect(sent).toHaveLength(2);
  expect(events.at(-1)).toEqual({ type: "render-skipped", placementId: "tasks", revision: 2 });

  // 3. Run the guide's `Handle an intent` example.
  const host = {
    store,
    runner,
    installs: { "acme.ui@1": install },
    resolve,
    verified: verifiedPackages(),
    onEvent: (event: HostEvent) => events.push(event),
  };
  const runIntentExample = compileBlock(intentBlock, [
    "handleIntent",
    "host",
    "served",
    "origin",
    "intent",
    "session",
    "actionsByPlacement",
    "policy",
    "consumeApprovalToken",
    "approvalToken",
    "claim",
    "servedByPlacement",
    "send",
    "client",
  ]);

  // 3a. A `setState` that writes the already-current value skips the render; `publish` sends nothing.
  const servedBefore = servedByPlacement.get("tasks")!;
  const field = nodeByKind(servedBefore.tree, "textField");
  await runIntentExample(
    handleIntent,
    host,
    servedBefore,
    {
      surfaceId: servedBefore.tree.surfaceId,
      revision: servedBefore.revision,
      nodeId: field.id as string,
      event: "onChange",
      intentId: "guide-state-0000001",
    } satisfies IntentOrigin,
    { type: "setState", key: "label", value: "second" } satisfies Intent,
    session,
    actionsByPlacement,
    { allows: () => true, requiresApproval: () => false },
    () => {
      throw new Error("State writes do not require an approval token in this example");
    },
    undefined,
    async () => ({ owner: session.user }),
    servedByPlacement,
    (target: unknown, payload: UiTree | TreePatch) => sent.push({ target, payload }),
    "client-1",
  );
  expect(sent).toHaveLength(2);

  // 3b. A real action sends `pending` (rev 3) and `ok` (rev 4), each patching cleanly.
  let approvedKey: string | undefined;
  const claimButton = nodeByKind(servedBefore.tree, "button");
  await runIntentExample(
    handleIntent,
    host,
    servedBefore,
    {
      surfaceId: servedBefore.tree.surfaceId,
      revision: servedBefore.revision,
      nodeId: claimButton.id as string,
      event: "onPress",
      confirmed: true,
      intentId: "guide-claim-0000001",
    } satisfies IntentOrigin,
    claimButton.events!.onPress as Intent,
    session,
    actionsByPlacement,
    { allows: () => true, requiresApproval: () => true },
    (token: unknown, binding: unknown) => {
      expect(token).toBe("one-time-approval");
      expect(binding).toMatchObject({
        viewer: session.user,
        placementId: servedBefore.placementId,
        scope: servedBefore.scope,
        origin: { revision: servedBefore.revision, nodeId: claimButton.id, event: "onPress" },
        intent: claimButton.events!.onPress,
        idempotencyKey: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
      approvedKey = (binding as { idempotencyKey: string }).idempotencyKey;
      return true;
    },
    "one-time-approval",
    async (_id: unknown, _viewer: unknown, key: unknown) => {
      // The example's `dispatch` hands the operation the same key `authorize` bound the approval to.
      expect(key).toBe(approvedKey);
      return { owner: session.user };
    },
    servedByPlacement,
    (target: unknown, payload: UiTree | TreePatch) => sent.push({ target, payload }),
    "client-1",
  );
  expect(sent).toHaveLength(4);
  for (const entry of sent.slice(2)) {
    expect(isPatch(entry.payload)).toBe(true);
    clientTree = value(applyPatch(clientTree, entry.payload as TreePatch));
  }
  expect(clientTree.revision).toBe(4);

  // 4. Run the guide's `Coordinate placements` example: changed dependent sends patch; skipped dependent sends nothing.
  for (const id of ["list", "detail"]) {
    servedByPlacement.set(
      id,
      value(
        await renderPlacement({
          ...host,
          placementId: id,
          catalogId: "acme.ui@1",
          viewer: "alice",
          context: { locale: "en" },
        }),
      ).served,
    );
  }
  const runCoordinateExample = compileBlock(coordinateBlock, [
    "dependents",
    "handleIntent",
    "renderPlacement",
    "host",
    "servedByPlacement",
    "catalogId",
    "viewer",
    "context",
    "send",
  ]);
  let coordinated = 0;
  const callCoordinate = (listServed: Served, nextSelection: string) => {
    const selectButton = nodeByKind(listServed.tree, "button");
    const intentHost = {
      ...host,
      origin: {
        surfaceId: listServed.tree.surfaceId,
        revision: listServed.revision,
        nodeId: selectButton.id as string,
        event: "onPress",
        intentId: `guide-order-${String(++coordinated).padStart(8, "0")}`,
      } satisfies IntentOrigin,
      intent: selectButton.events!.onPress as Intent,
      viewer: "alice",
      context: { locale: "en" },
      authorize: () => true,
      dispatch: async () => {
        currentSelection = nextSelection;
        return { ok: true };
      },
    };
    return runCoordinateExample(
      dependents,
      handleIntent,
      renderPlacement,
      intentHost,
      servedByPlacement,
      "acme.ui@1",
      "alice",
      { locale: "en" },
      (target: unknown, payload: UiTree | TreePatch) => sent.push({ target, payload }),
    );
  };

  // Selection changes from "t1" -> "t2": `detail` renders rev 2 and sends a patch (`base: 1`).
  const countBeforeCoord = sent.length;
  await callCoordinate(servedByPlacement.get("list")!, "t2");
  expect(sent.slice(countBeforeCoord).map((entry) => entry.target)).toEqual(["detail"]);
  expect(isPatch(sent.at(-1)!.payload)).toBe(true);
  expect((sent.at(-1)!.payload as TreePatch).base).toBe(1);
  expect(servedByPlacement.get("detail")?.revision).toBe(2);

  // Selection stays "t2": `detail` skips, with no patch to resend, and NOTHING is sent.
  const countAfterFirstCoord = sent.length;
  await callCoordinate(servedByPlacement.get("list")!, "t2");
  expect(sent).toHaveLength(countAfterFirstCoord);

  // 5. Run the guide's `Render a page` example: one `resolve` call for the three placements, each sent once.
  const resolved: (readonly SourceCall[])[] = [];
  const pageHost = {
    ...host,
    resolve: (calls: readonly SourceCall[], viewer: string) => {
      resolved.push(calls);
      return resolve(calls, viewer);
    },
  };
  const runPageExample = compileBlock(
    pageBlock,
    ["renderPlacements", "host", "session", "placements", "servedByPlacement", "send", "keep"],
    "keep(page);",
  );
  const countBeforePage = sent.length;
  let page: Result<Rendered>[] = [];
  await runPageExample(
    renderPlacements,
    pageHost,
    session,
    ["tasks", "list", "detail"],
    servedByPlacement,
    (target: unknown, payload: UiTree | TreePatch) => sent.push({ target, payload }),
    (answer: Result<Rendered>[]) => {
      page = answer;
    },
  );
  expect(page.map((entry) => entry.ok)).toEqual([true, true, true]);
  expect(resolved).toHaveLength(1);
  expect(resolved[0]!.map((call) => [call.placementId, call.alias])).toEqual([["detail", "selected"]]);
  const drawnIds = ["tasks", "list", "detail"].filter((_, i) => !(page[i] as { value: Rendered }).value.skipped);
  expect(sent.slice(countBeforePage).map((entry) => entry.target)).toEqual(drawnIds);

  // 6. Run the guide's `Share a render across viewers` example: two viewers with equal inputs, one widget run.
  let runs = 0;
  const counted = {
    render: (...args: Parameters<typeof runner.render>) => {
      runs++;
      return runner.render(...args);
    },
  };
  const runShareExample = compileBlock(shareBlock, [
    "renderCache",
    "renderPlacement",
    "store",
    "runner",
    "installs",
    "resolve",
    "placementId",
    "catalogId",
    "alice",
    "bob",
    "context",
  ]);
  await runShareExample(
    renderCache,
    renderPlacement,
    store,
    counted,
    { "acme.ui@1": install },
    resolve,
    "detail",
    "acme.ui@1",
    "alice",
    "bob",
    { locale: "en" },
  );
  expect(runs).toBe(1);
});

test("guide_pending_example_answers_pending_then_rerenders_the_readers", async () => {
  const guide = await Bun.file(new URL("../../docs/host.md", import.meta.url)).text();
  const block = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? "")[2] ?? "";
  expect(block).toContain('reason: "pending"');
  let land: (value: Json) => void = () => undefined;
  const slowRead = () => new Promise<Json>((resolve) => (land = resolve));
  const servedByPlacement = new Map([
    ["digest", { placementId: "digest", bound: { digest: { source: "tasks.digest", params: {} } } }],
    ["other", { placementId: "other", bound: {} }],
  ]);
  const rerendered: string[] = [];
  let settled: () => void = () => undefined;
  const done = new Promise<void>((resolve) => (settled = resolve));
  const rerender = async (id: string) => {
    rerendered.push(id);
    settled();
  };
  const make = compileBlock(
    block,
    ["canonicalJson", "slowRead", "dependents", "servedByPlacement", "rerender"],
    "return resolve;",
  );
  const resolve = (await make(canonicalJson, slowRead, dependents, servedByPlacement, rerender)) as (
    calls: readonly SourceCall[],
    viewer: unknown,
  ) => Promise<Record<string, SourceResult>>;
  const calls = [{ id: "digest", placementId: "digest", alias: "digest", source: "tasks.digest", params: {} }];
  expect(await resolve(calls, "ada")).toEqual({ digest: { ok: false, reason: "pending" } });
  // A second render before the read lands does not start a second read.
  expect(await resolve(calls, "ada")).toEqual({ digest: { ok: false, reason: "pending" } });
  land({ summary: "9 of 12" });
  await done;
  expect(rerendered).toEqual(["digest"]);
  expect(await resolve(calls, "ada")).toEqual({
    digest: { ok: true, value: { status: "ok", value: { summary: "9 of 12" } } },
  });
});

test("guide_revive_example_continues_the_patch_chain_in_a_new_process", async () => {
  const guide = await Bun.file(new URL("../../docs/host.md", import.meta.url)).text();
  const block = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? "")[6] ?? "";
  expect(block).toContain("reviveServed(JSON.parse(stored), host)");
  const store = memoryStore();
  const scenario = { name: "default", params: {}, state: { label: "first" }, context: { locale: "en" }, data: {} };
  await store.putPackage(
    value(pack({ template: tasksTemplate, manifest: tasksManifest, scenarios: [scenario] } as never, install)),
  );
  await store.putPlacement({ id: "tasks", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
  const host = {
    store,
    runner: templateRunner(),
    installs: { [catalog.catalogId]: install },
    resolve: async () => ({}),
  };
  const call = { ...host, placementId: "tasks", catalogId: catalog.catalogId, viewer: "v", context: { locale: "en" } };
  const rendered = await renderPlacement(call);
  const rows = new Map<string, string>();
  const db = { put: async (k: string, v: string) => void rows.set(k, v), get: async (k: string) => rows.get(k) };
  const run = compileBlock(
    block,
    ["toServedRecord", "reviveServed", "db", "key", "rendered", "host", "out"],
    "out.previous = previous;",
  );
  // One process writes; "another" (no shared object) revives and renders the next revision as a patch.
  const out: { previous?: Served } = {};
  await run(toServedRecord, reviveServed, db, "k", rendered, host, out);
  const { previous } = out;
  if (!rendered.ok || !previous) throw new Error("Expected a revived surface");
  expect(previous).not.toBe(rendered.value.served);
  const next = value(await renderPlacement({ ...call, state: { label: "second" }, previous }));
  if (next.skipped || !next.patch) throw new Error("Expected a patch");
  expect(value(applyPatch(rendered.value.served.tree, next.patch))).toEqual(next.served.tree);
  // A record the store cannot back revives to nothing, and the guide then renders without `previous`.
  rows.set("k", JSON.stringify({ ...JSON.parse(rows.get("k") ?? "{}"), revision: 99 }));
  const reload = compileBlock(
    block.replace(/^await db\.put.*$/m, ""),
    ["toServedRecord", "reviveServed", "db", "key", "rendered", "host", "out"],
    "out.previous = previous;",
  );
  const after: { previous?: Served } = {};
  await reload(toServedRecord, reviveServed, db, "k", rendered, host, after);
  expect(after.previous).toBeUndefined();
});

test("guide_session_example_answers_a_tree_then_a_patch", async () => {
  const guide = await Bun.file(new URL("../../docs/host.md", import.meta.url)).text();
  const block = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? "")[7] ?? "";
  expect(block).toContain("createSession(host, servedStore)");
  const store = memoryStore();
  const scenario = { name: "default", params: {}, state: { label: "first" }, context: { locale: "en" }, data: {} };
  await store.putPackage(
    value(pack({ template: tasksTemplate, manifest: tasksManifest, scenarios: [scenario] } as never, install)),
  );
  await store.putPlacement({ id: "tasks", slot: "main", widget: { id: "tasks", version: "1.0.0" }, params: {} });
  const host = {
    store,
    runner: templateRunner(),
    installs: { [catalog.catalogId]: install },
    resolve: async () => ({}),
  };
  const servedStore = memoryServedStore();
  const sent: unknown[] = [];
  const run = compileBlock(block, [
    "createSession",
    "host",
    "servedStore",
    "viewerSession",
    "placementId",
    "catalogId",
    "scope",
    "viewer",
    "context",
    "accepted",
    "origin",
    "intent",
    "authorize",
    "dispatch",
    "send",
  ]);
  const args = (accepted: number | undefined, origin: IntentOrigin, intent: Intent) => [
    createSession,
    host,
    servedStore,
    "s-1",
    "tasks",
    catalog.catalogId,
    "",
    "v",
    { locale: "en" },
    accepted,
    origin,
    intent,
    async () => true,
    async () => ({ ok: true }),
    (frame: unknown) => sent.push(frame),
  ];
  // A new client: the render answers the whole tree; the intent is then refused (its origin is stale) and sends nothing.
  const stale: IntentOrigin = {
    surfaceId: "tasks",
    revision: 0,
    nodeId: "x",
    event: "onChange",
    intentId: "intent-0000000001",
  };
  await run(...args(undefined, stale, { type: "setState", key: "label", value: "second" }));
  expect(sent).toHaveLength(1);
  const first = sent[0] as { revision: number; tree: UiTree; manifest: unknown };
  expect(first.manifest).toBeDefined();
  // A client that drew it gets a patch for its `setState`, from the stored record alone.
  const field = nodeByKind(first.tree, "textField");
  const origin: IntentOrigin = {
    surfaceId: "tasks",
    revision: first.revision,
    nodeId: field.id as string,
    event: "onChange",
    intentId: "intent-0000000002",
  };
  await run(...args(first.revision, origin, { type: "setState", key: "label", value: "second" }));
  const last = sent.at(-1) as { patch?: TreePatch };
  expect(last.patch?.base).toBe(first.revision);
  expect(value(applyPatch(first.tree, last.patch))).toMatchObject({ revision: first.revision + 1 });
});

test("host_guide_url_state_example_authorises_before_it_stores", async () => {
  const guide = await Bun.file(new URL("../../docs/host.md", import.meta.url)).text();
  const block = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1] ?? "")[4] ?? "";
  // The block sits in a list item: drop its indent so it reads as top-level code.
  const code = block.replace(/^ {2}/gm, "");
  expect(block).toContain("decodeUrlState(pkg.manifest, [...url.searchParams], stored");
  const { decodeUrlState, encodeUrlState } = await import("@arnilo/liveframe");
  const state = {
    type: "object",
    properties: { tab: { type: "string", maxLength: 8, enum: ["all", "open"] } },
    required: ["tab"],
    additionalProperties: false,
  };
  const pkg = { manifest: { state, initialState: { tab: "all" }, urlState: ["tab"] } };
  const run = async (query: string, allowed: boolean) => {
    const writes: unknown[] = [];
    const store = {
      getState: async () => ({ tab: "all" }),
      putState: async (_id: string, _scope: string, value: unknown) => void writes.push(value),
    };
    // The manifest's shape check needs a whole manifest; the guide's `pkg` stands in for a verified package.
    const manifest = {
      format: "liveframe-manifest/1",
      id: "w",
      version: "1",
      catalogId: "x@1",
      params: { ...state, properties: {}, required: [] },
      context: { ...state, properties: {}, required: [] },
      sources: {},
      actions: [],
      ...pkg.manifest,
    };
    const fn = compileBlock(
      `const example = async () => {
${code}
return rendered;
};`,
      [
        "decodeUrlState",
        "encodeUrlState",
        "store",
        "pkg",
        "url",
        "placementId",
        "scope",
        "viewer",
        "mayWriteState",
        "forbidden",
        "renderPlacement",
        "host",
        "catalogId",
        "context",
        "previous",
      ],
      "return example();",
    );
    const result = await fn(
      decodeUrlState,
      encodeUrlState,
      store,
      { manifest },
      new URL(`https://app.test/${query}`),
      "p",
      "",
      {},
      () => allowed,
      () => "forbidden",
      async () => "rendered",
      {},
      "x@1",
      {},
      undefined,
    );
    return { result, writes };
  };
  expect(await run("?p.tab=open", true)).toEqual({ result: "rendered", writes: [{ tab: "open" }] });
  // Refused by the app's policy, or by the schema: nothing is stored and nothing renders.
  expect(await run("?p.tab=open", false)).toEqual({ result: "forbidden", writes: [] });
  const bad = await run("?p.tab=nope", true);
  expect(bad.writes).toEqual([]);
  expect((bad.result as Response).status).toBe(400);
});

// Plan 030 T2-T4: pipeline overhead of renderPlacement and handleIntent beyond the injected calls (budget 0.2 ms), and dependents over 1,000 placements.
// Plan 045 T3: reviveServed on the 679-node agent-home tree (budget 12 ms).
// Plan 045 T7: a page of twelve placements through renderPlacements against twelve renderPlacement calls (CPU no
// higher, within 10% for noise), with one `Store.load` call and one `resolve` call per page.
// Plan 050 T2: R9 on a tree its validator already accepted is one record lookup (budget 0.05 ms), and the
// validator itself a cache hit, where 0.4 compiled one per call without `previous`.
// Plan 045 T5: a skipped createSession render on that tree over memoryServedStore (budget 27 ms, twice the first measurement): the skip plus one revive and one copy.

import { strict as assert } from "node:assert";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import capabilitiesDoc from "../examples/demo-host/capabilities.json" with { type: "json" };
import catalogDoc from "../examples/demo-host/catalog.json" with { type: "json" };
import { drafts, packageOptions } from "../src/__tests__/fixtures/widgets/drafts.ts";
import { frozenJsonCopy, sameJson } from "../src/formats/json.ts";
import {
  createSession,
  dependents,
  handleIntent,
  memoryServedStore,
  renderPlacement,
  renderPlacements,
  reviveServed,
  type Served,
  type SourceCall,
  toServedRecord,
} from "../src/host/index.ts";
import { idempotencyKey } from "../src/host/intent.ts";
import {
  bindSources,
  checkOffered,
  diffTrees,
  obj,
  type Result,
  str,
  type UiNode,
  validateCapabilities,
  validateCatalog,
} from "../src/index.ts";
import { renderKey } from "../src/pack/hash.ts";
import { checkPackages, classifyPackageChange, pack } from "../src/pack/index.ts";
import { inProcessRunner, templateRunner } from "../src/preview/index.ts";
import type { Runner } from "../src/preview/runner.ts";
import { validatorFor } from "../src/runner-kit/index.ts";
import { fileStore } from "../src/store/fs/index.ts";
import { loadPlacement, memoryStore, type Store, verifiedPackages, verifyPlacementInputs } from "../src/store/index.ts";
import { verifyStoredPackage } from "../src/store/verified.ts";
import { compileValidator, factsOf } from "../src/validate/compile.ts";
import { compileSchema } from "../src/validate/schema.ts";
import { acceptedWithin } from "../src/validate/tree.ts";
import { budget, metric } from "./metrics.ts";

/** Nodes in a tree, for per-node figures. */
const nodeCount = (node: UiNode): number => 1 + (node.children ?? []).reduce((n, child) => n + nodeCount(child), 0);

const runsFlag = Bun.argv.indexOf("--runs");
/** `--runs <n>` shortens a smoke run; the default is the measured figure. */
const smokeRuns = runsFlag >= 0 ? Number(Bun.argv[runsFlag + 1]) : undefined;

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const capabilities = value(
  validateCapabilities({
    ...capabilitiesDoc,
    sources: { "notes.read": { description: "A note", params: obj({}), result: str({ maxLength: 200 }) } },
  }),
);
const install = frozenJsonCopy({ catalog: value(validateCatalog(catalogDoc)), capabilities });
const installs = { [install.catalog.catalogId]: install };

// About 4 KB of inputs, as the demo host's: a 3.6 KB state string plus a short source value.
const label = "x".repeat(3600);
const properties = (max: number) => ({ label: { type: "string", maxLength: max } });
const manifest = {
  format: "liveframe-manifest/1",
  id: "bench",
  version: "1",
  catalogId: install.catalog.catalogId,
  params: obj({}),
  state: { type: "object", properties: properties(5000), required: ["label"], additionalProperties: false },
  context: obj({}),
  initialState: { label },
  sources: { note: { source: "notes.read", params: {} } },
  actions: [],
};
const template = { format: "liveframe-template/1", root: { kind: "text", props: { text: "Bench" } } };
const pkg = value(
  pack(
    {
      template,
      manifest,
      scenarios: [{ name: "default", params: {}, state: { label }, context: {}, data: { note: "n" } }],
    } as never,
    install,
  ),
);
const store = memoryStore();
await store.putPackage(pkg);
await store.putPlacement({ id: "p", slot: "main", widget: { id: "bench", version: "1" }, params: {} });

// A stub runner: the tree is rendered once, then served with the revision it is asked for.
const real = value(
  await templateRunner().render(
    pkg,
    { params: {}, state: { label }, context: {}, data: { note: "n" } },
    {
      ...install,
      surfaceId: "p",
      revision: 1,
    },
  ),
);
const runner: Runner = { render: async (_pkg, _inputs, { revision }) => ({ ok: true, value: { ...real, revision } }) };
const wiring = {
  store,
  runner,
  installs,
  resolve: async () => ({ note: { ok: true as const, value: "n" } }),
  verified: verifiedPackages(),
  placementId: "p",
  catalogId: install.catalog.catalogId,
  viewer: "viewer",
  context: {},
};

const N = smokeRuns ?? 3000;
const warmup = smokeRuns ? Math.min(5, smokeRuns) : 300;
const batches = smokeRuns ? 1 : 5;
const batchSize = Math.max(1, Math.floor(N / batches));
async function time(run: (i: number) => Promise<unknown> | unknown): Promise<number> {
  for (let i = 0; i < warmup; i++) await run(i);
  // CPU time, not wall time: a busy machine must not decide a per-call budget.
  const samples: number[] = [];
  for (let b = 0; b < batches; b++) {
    const start = process.cpuUsage();
    for (let i = 0; i < batchSize; i++) await run(b * batchSize + i);
    const used = process.cpuUsage(start);
    samples.push((used.user + used.system) / 1000 / batchSize);
  }
  samples.sort((a, b) => a - b);
  return samples[batches >> 1] as number;
}

const first = value(await renderPlacement(wiring)).served;
const full = await time(() => renderPlacement(wiring));
const skipped = await time(() => renderPlacement({ ...wiring, previous: first }));
// With `previous`, a changed revision is diffed: that is the common re-render.
let previous: Served = first;
const rerender = await time(async (i) => {
  previous = value(await renderPlacement({ ...wiring, state: { label: `${label}${i}` }, previous })).served;
});
// What the laws require beside the budgeted work: `validateTree` and `diffTrees`.
const next = { ...real, revision: 2 };
const validate = await time(() => first.validator.validateTree(next));
const diff = await time(() => diffTrees(first.tree, next));

// The split of the budgeted part, so a miss says where the time goes.
const load = await time(() => loadPlacement(store, "p", install, { verified: wiring.verified }));
// Plan 053 Task 5: a load whose two params keys are bound to two other placements' state (two more `getState`).
const boundPkg = value(
  pack(
    {
      template,
      manifest: {
        ...manifest,
        id: "bench.bound",
        params: obj({}, { a: str({ maxLength: 8 }), b: str({ maxLength: 8 }) }),
      },
      scenarios: [{ name: "default", params: {}, state: { label }, context: {}, data: { note: "n" } }],
    } as never,
    install,
  ),
);
await store.putPackage(boundPkg);
await store.putPlacement({
  id: "bound",
  slot: "main",
  widget: { id: "bench.bound", version: "1" },
  params: {},
  bind: { a: { placement: "src.a", state: "id" }, b: { placement: "src.b", state: "id" } },
});
await store.putState("src.a", "", { id: "a1" });
await store.putState("src.b", "", { id: "b1" });
const boundLoad = await time(() => loadPlacement(store, "bound", install, { verified: wiring.verified }));
// Plan 053 Task 7: a load through a three-scope chain, one override per scope (one `getOverrides`, one merge).
const chain = ["org:bench", "team:bench", "user:bench"];
for (const [i, scope] of chain.entries())
  await store.putOverrideIf?.({ placementId: "p", scope, revision: 1, set: { params: {}, order: i } }, undefined);
const chainLoad = await time(() => loadPlacement(store, "p", install, { chain, verified: wiring.verified }));
const bind = await time(() => bindSources(pkg.manifest, capabilities, { params: {}, state: { label }, context: {} }));
// Overhead is what the pipeline adds beyond `loadPlacement` (reported on its own: it re-hashes the package and
// re-canonicalises the catalog on every verified-cache hit), the runner, the resolver, `validateTree` and `diffTrees`.
const overhead = skipped - load;
const key = await time(() =>
  renderKey({
    hash: pkg.hash,
    catalogId: install.catalog.catalogId,
    params: {},
    state: { label },
    data: { note: "n" },
    context: {},
    actions: {},
  }),
);
// handleIntent: an action through checkOffered, authorize, dispatch, record and the final render. The baseline is a
// renderPlacement with the same inputs, so the runner, `loadPlacement` and the resolver cancel out.
const press = {
  key: "go",
  kind: "button",
  props: { label: "Go" },
  events: { onPress: { type: "action", name: "demo.notify", args: { message: "hi" } } },
};
const actionPkg = value(
  pack(
    {
      template: { format: "liveframe-template/1", root: { kind: "stack", children: [press] } },
      manifest: { ...manifest, id: "act", sources: {}, actions: ["demo.notify"] },
      scenarios: [{ name: "default", params: {}, state: { label }, context: {}, data: {} }],
    } as never,
    install,
  ),
);
await store.putPackage(actionPkg);
await store.putPlacement({ id: "q", slot: "main", widget: { id: "act", version: "1" }, params: {} });
const acting = { ...wiring, runner: templateRunner(), placementId: "q" };
const shown = value(await renderPlacement(acting)).served;
const button = shown.tree.root.children?.[0];
if (!button?.id) throw new Error("The bench tree has no button");
const settled = { "demo.notify": { status: "ok" as const, action: "demo.notify" } };
// Each post carries a fresh intent id, as a surface sends it; `memoryStore` claims it (H2b).
let minted = 0;
const post = (wired: typeof acting) => () =>
  handleIntent({
    ...wired,
    served: shown,
    origin: {
      surfaceId: "q",
      revision: shown.revision,
      nodeId: button.id as string,
      event: "onPress",
      intentId: `bench-${String(++minted).padStart(16, "0")}`,
    },
    intent: button.events?.onPress as never,
    authorize: () => true,
    dispatch: async () => ({ ok: true }),
  });
const handled = await time(post(acting));
// Plan 044 T5: the same post with a store that has no `claimIntent`, so the claim's cost is the difference.
const { claimIntent: _, ...unclaimed } = store;
const unclaimedMs = await time(post({ ...acting, store: unclaimed }));
const claimMs = handled - unclaimedMs;
// Plan 044 T7: the idempotency key, one digest of six short strings per authorised intent (inside `intentMs`).
const keyed = { nodeId: button.id as string, event: "onPress", intentId: "bench-0000000000000000" };
const idempotencyMs = await time(() => idempotencyKey("q", "", shown.package.hash, keyed));
const baseline = await time(() => renderPlacement({ ...acting, previous: shown, actions: settled }));
const intentOverhead = handled - baseline;

// dependents: one scan over 1,000 placements with two bound calls each; every tenth depends on the change.
const bound = (i: number) =>
  ({
    rows: { source: "tasks.read", params: { page: i } },
    sel: { source: i % 10 === 0 ? "selection.current" : "selection.other", params: { id: "1" } },
  }) as Served["bound"];
const placements = Array.from({ length: 1000 }, (_, i) => ({ placementId: `p${i}`, bound: bound(i) }));
const scanned = await time(() => dependents(placements, { source: "selection.current", params: { id: "1" } }));

// Plan 045 T7: a page of twelve. The stub runner's tree has surface "p", so every request asks for it.
const pageIds = Array.from({ length: 12 }, (_, i) => `page${i}`);
for (const id of pageIds)
  await store.putPlacement({ id, slot: "main", widget: { id: "bench", version: "1" }, params: {} });
const pageCounts = { loads: 0, resolves: 0 };
const pageStore: Store = {
  ...store,
  load(requests) {
    pageCounts.loads++;
    return (store.load as NonNullable<Store["load"]>).call(store, requests);
  },
};
const byId = async (calls: readonly SourceCall[]) => {
  pageCounts.resolves++;
  return Object.fromEntries(calls.map((call) => [call.id, { ok: true as const, value: "n" }]));
};
const pageWiring = { ...wiring, store: pageStore, resolve: byId };
const pageRequests = pageIds.map((placementId) => ({
  placementId,
  catalogId: install.catalog.catalogId,
  context: {},
  surfaceId: "p",
}));
assert.ok((await renderPlacements(pageWiring, pageRequests)).every((entry) => entry.ok));
assert.deepEqual(pageCounts, { loads: 1, resolves: 1 });
const pageMs = await time(() => renderPlacements(pageWiring, pageRequests));
const twelveMs = await time(() =>
  Promise.all(pageRequests.map((request) => renderPlacement({ ...pageWiring, ...request }))),
);

console.log(
  JSON.stringify({
    dependentsMs: scanned,
    pageOfTwelveMs: pageMs,
    twelveSeparateMs: twelveMs,
    intentMs: handled,
    intentBaselineMs: baseline,
    intentPipelineMs: intentOverhead,
    intentUnclaimedMs: unclaimedMs,
    intentClaimMs: claimMs,
    intentIdempotencyKeyMs: idempotencyMs,
    inputBytes: JSON.stringify({ label }).length,
    renderMs: full,
    skippedMs: skipped,
    rerenderMs: rerender,
    validateTreeMs: validate,
    diffTreesMs: diff,
    pipelineMs: overhead,
    split: { loadMs: load, bindMs: bind, renderKeyMs: key },
    boundLoadMs: boundLoad,
    chainLoadMs: chainLoad,
  }),
);
metric("host_render_ms", full);
metric("host_skipped_ms", skipped);
metric("host_pipeline_ms", overhead);
metric("host_load_ms", load);
metric("host_load_two_bindings_ms", boundLoad);
metric("host_load_three_scope_chain_ms", chainLoad);
metric("host_intent_ms", handled);
metric("host_dependents_1000_ms", scanned);
metric("host_page_of_twelve_ms", pageMs);
budget(
  pageMs <= twelveMs * 1.1,
  `renderPlacements page of twelve ${pageMs.toFixed(3)} ms exceeds twelve renderPlacement calls ${twelveMs.toFixed(3)} ms`,
  "ratio",
);
metric("host_intent_pipeline_ms", intentOverhead);
metric("host_intent_claim_ms", claimMs);
metric("host_intent_idempotency_key_ms", idempotencyMs);
budget(overhead <= 0.2, `renderPlacement pipeline overhead ${overhead.toFixed(3)} ms exceeds the 0.2 ms budget`, "cpu");
budget(
  intentOverhead <= 0.2,
  `handleIntent pipeline overhead ${intentOverhead.toFixed(3)} ms exceeds the 0.2 ms budget`,
  "cpu",
);

budget(scanned <= 20, `dependents over 1,000 placements ${scanned.toFixed(3)} ms exceeds the 20 ms budget`, "cpu");

// Plan 033 T9: warm HTTP `setState` round-trip CPU time over 30 local requests (budget <= 50 ms/req).
const stateBtns = [
  {
    key: "sa",
    kind: "button",
    props: { label: "A" },
    events: { onPress: { type: "setState", key: "label", value: "a" } },
  },
  {
    key: "sb",
    kind: "button",
    props: { label: "B" },
    events: { onPress: { type: "setState", key: "label", value: "b" } },
  },
];
const statePkg = value(
  pack(
    {
      template: { format: "liveframe-template/1", root: { kind: "stack", children: stateBtns } },
      manifest: { ...manifest, id: "http-state", sources: {} },
      scenarios: [{ name: "default", params: {}, state: { label }, context: {}, data: {} }],
    } as never,
    install,
  ),
);
await store.putPackage(statePkg);
await store.putPlacement({ id: "h", slot: "main", widget: { id: "http-state", version: "1" }, params: {} });
const httpWiring = { ...wiring, runner: templateRunner(), placementId: "h" };
let httpServed = value(await renderPlacement(httpWiring)).served;
const stateNodeIds = (httpServed.tree.root.children ?? []).map((n) => n.id);
assert(stateNodeIds.length === 2, "expected two setState buttons");
const httpServer = Bun.serve({
  port: 0,
  async fetch(req) {
    const body = (await req.json()) as { index: number };
    const idx = body.index % 2;
    const node = httpServed.tree.root.children?.[idx];
    assert(node?.events?.onPress, "missing setState event");
    const result = await handleIntent({
      ...httpWiring,
      served: httpServed,
      origin: {
        surfaceId: "h",
        revision: httpServed.revision,
        nodeId: node.id,
        event: "onPress",
        intentId: `http-${String(++minted).padStart(16, "0")}`,
      },
      intent: node.events.onPress,
      authorize: () => true,
      dispatch: async () => ({ ok: true }),
    });
    if (!result.ok) return new Response(JSON.stringify(result.errors), { status: 400 });
    httpServed = result.value.served;
    return Response.json({ revision: httpServed.revision });
  },
});
let httpAvgCpuMs = 0;
try {
  const postIntent = async (i: number) => {
    const res = await fetch(httpServer.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index: i }),
    });
    assert(res.ok, `HTTP setState failed: ${res.status}`);
    return (await res.json()) as { revision: number };
  };
  const httpRequests = smokeRuns ?? 30;
  for (let i = 0; i < Math.min(5, httpRequests); i++) await postIntent(i);
  const httpCpuStart = process.cpuUsage();
  for (let i = 0; i < httpRequests; i++) await postIntent(i);
  const httpCpuUsed = process.cpuUsage(httpCpuStart);
  httpAvgCpuMs = (httpCpuUsed.user + httpCpuUsed.system) / 1000 / httpRequests;
} finally {
  httpServer.stop(true);
}
console.log(JSON.stringify({ httpSetStateCpuMs: httpAvgCpuMs }));
metric("host_http_set_state_cpu_ms", httpAvgCpuMs);
budget(
  httpAvgCpuMs <= 50,
  `warm HTTP setState round-trip ${httpAvgCpuMs.toFixed(3)} ms exceeds the 50 ms budget`,
  "cpu",
);

// Plan 030 T6: `checkPackages` over 1,000 distinct template packages (verify + render every scenario), CPU time per package.
const packageCount = smokeRuns ?? 1000;
const stored = Array.from({ length: packageCount }, (_, i) =>
  value(
    pack(
      {
        template,
        manifest: { ...manifest, version: String(i) },
        scenarios: [{ name: "default", params: {}, state: { label }, context: {}, data: { note: "n" } }],
      } as never,
      install,
    ),
  ),
);
const checkStart = process.cpuUsage();
const checked = await checkPackages(stored, { ...install, runner: templateRunner() });
const checkUsed = process.cpuUsage(checkStart);
const checkMs = (checkUsed.user + checkUsed.system) / 1000 / stored.length;
assert(
  checked.every((entry) => entry.ok),
  "every bench package should check ok",
);
console.log(JSON.stringify({ checkPackagesMsPerPackage: checkMs, packages: stored.length }));
metric("check_packages_ms_per_package", checkMs);

// Plan 053 T8: `classifyPackageChange` between consecutive stored versions: a manifest comparison, no runner,
// no render and no hash, CPU time per pair.
const classifyStart = process.cpuUsage();
for (let i = 1; i < stored.length; i++)
  value(classifyPackageChange(stored[i - 1] as never, stored[i] as never, install.capabilities));
const classifyUsed = process.cpuUsage(classifyStart);
const classifyMs = (classifyUsed.user + classifyUsed.system) / 1000 / Math.max(1, stored.length - 1);
console.log(JSON.stringify({ classifyPackageChangeMsPerPair: classifyMs, pairs: stored.length - 1 }));
metric("classify_package_change_ms_per_pair", classifyMs);

// Plan 034 T1: the proof's agent-home code package (199 KB, 167 KB scenarios) in memoryStore() and fileStore()
// through inProcessRunner(), plus the CPU-time split of one renderPlacement.
const homeDraft = drafts[0];
assert(homeDraft, "missing agent-home draft");
const homeInstall = frozenJsonCopy(packageOptions);
const homeInstalls = { [homeInstall.catalog.catalogId]: homeInstall };
const homePkg = value(pack(homeDraft, homeInstall));
const homeScenario = homePkg.scenarios[0];
assert(homeScenario, "missing agent-home scenario");
const homeState = homeScenario.state ?? homePkg.manifest.initialState;
const homePlacement = {
  id: "home",
  slot: "main",
  widget: { id: homePkg.manifest.id, version: homePkg.manifest.version },
  params: homeScenario.params,
};
const homeMemory = memoryStore();
await homeMemory.putPackage(homePkg);
await homeMemory.putPlacement(homePlacement);
await homeMemory.putState("home", "", homeState);

const homeDir = await mkdtemp(join(tmpdir(), "lf-host-bench-"));
try {
  const homeFile = fileStore(homeDir);
  await homeFile.putPackage(homePkg);
  await homeFile.putPlacement(homePlacement);
  await homeFile.putState("home", "", homeState);

  const homeResolved = Object.fromEntries(
    Object.entries(homeScenario.data).map(([alias, val]) => [alias, { ok: true as const, value: val }]),
  );
  const homeResolve = async () => homeResolved;
  const homeRunner = inProcessRunner();
  const homeVerified = verifiedPackages();
  const homeWiring = {
    store: homeMemory,
    runner: homeRunner,
    installs: homeInstalls,
    resolve: homeResolve,
    verified: homeVerified,
    runOptions: { timeoutMs: 5000 },
    placementId: "home",
    catalogId: homeInstall.catalog.catalogId,
    viewer: "viewer",
    context: homeScenario.context,
  };

  const homeFirst = value(await renderPlacement(homeWiring)).served;
  const homeSecond = value(
    await renderPlacement({ ...homeWiring, previous: homeFirst, revision: homeFirst.revision + 1 }),
  ).served;
  const homeLoaded = value(await loadPlacement(homeMemory, "home", homeInstall, { verified: homeVerified }));
  const homeRawCopy = await homeMemory.getPackage(homePkg.manifest.id, homePkg.manifest.version);
  assert(homeRawCopy, "missing stored agent-home package");

  if (!smokeRuns) {
    for (let i = 0; i < 15; i++) {
      await renderPlacement({
        ...homeWiring,
        verified: undefined,
        previous: homeFirst,
        revision: homeFirst.revision + 1,
      });
      await renderPlacement({ ...homeWiring, previous: homeFirst, revision: homeFirst.revision + 1 });
    }
  }

  const codeBatches = smokeRuns ? 1 : 5;
  const codeBatchSize = smokeRuns ?? 6;
  const codeWarmup = smokeRuns ? Math.min(2, smokeRuns) : 3;
  const timeCode = async (run: (i: number) => Promise<unknown> | unknown): Promise<number> => {
    for (let i = 0; i < codeWarmup; i++) await run(i);
    const samples: number[] = [];
    for (let b = 0; b < codeBatches; b++) {
      const start = process.cpuUsage();
      for (let i = 0; i < codeBatchSize; i++) await run(b * codeBatchSize + i);
      const used = process.cpuUsage(start);
      samples.push((used.user + used.system) / 1000 / codeBatchSize);
    }
    samples.sort((a, b) => a - b);
    return samples[codeBatches >> 1] as number;
  };

  const homeRenderUncached = await timeCode(() =>
    renderPlacement({ ...homeWiring, verified: undefined, previous: homeFirst, revision: homeFirst.revision + 1 }),
  );
  const homeRenderVerified = await timeCode(() =>
    renderPlacement({ ...homeWiring, previous: homeFirst, revision: homeFirst.revision + 1 }),
  );
  const homeSkipped = await timeCode(() => renderPlacement({ ...homeWiring, previous: homeFirst }));
  const homeLoadUncached = await timeCode(() => loadPlacement(homeMemory, "home", homeInstall));
  const homeLoadVerified = await timeCode(() =>
    loadPlacement(homeMemory, "home", homeInstall, { verified: homeVerified }),
  );

  const homeFileRenderUncached = await timeCode(() =>
    renderPlacement({
      ...homeWiring,
      store: homeFile,
      verified: undefined,
      previous: homeFirst,
      revision: homeFirst.revision + 1,
    }),
  );
  const homeFileRenderVerified = await timeCode(() =>
    renderPlacement({ ...homeWiring, store: homeFile, previous: homeFirst, revision: homeFirst.revision + 1 }),
  );
  const homeFileSkipped = await timeCode(() =>
    renderPlacement({ ...homeWiring, store: homeFile, previous: homeFirst }),
  );
  const homeFileLoadUncached = await timeCode(() => loadPlacement(homeFile, "home", homeInstall));
  const homeFileLoadVerified = await timeCode(() =>
    loadPlacement(homeFile, "home", homeInstall, { verified: homeVerified }),
  );

  const homeStoreRead = await timeCode(async () => {
    await homeMemory.getPlacement("home");
    await homeMemory.getPackage(homePkg.manifest.id, homePkg.manifest.version);
    await homeMemory.getState("home", "");
  });
  const homeFileStoreRead = await timeCode(async () => {
    await homeFile.getPlacement("home");
    await homeFile.getPackage(homePkg.manifest.id, homePkg.manifest.version);
    await homeFile.getState("home", "");
  });
  const homeVerifyUncached = await timeCode(() => {
    assert(verifyStoredPackage(homeRawCopy, homeInstall).ok);
    assert(verifyPlacementInputs(homeLoaded.package, { params: homeScenario.params, state: homeState }).ok);
  });
  const homeVerifyVerified = await timeCode(() => {
    assert(verifyStoredPackage(homeRawCopy, homeInstall, homeVerified).ok);
    assert(verifyPlacementInputs(homeLoaded.package, { params: homeScenario.params, state: homeState }).ok);
  });
  const homeEquality = await timeCode(() => {
    assert(sameJson(homeLoaded.package, homeRawCopy));
  });
  const homeBindAndFit = await timeCode(async () => {
    const boundCalls = value(
      bindSources(homePkg.manifest, homeInstall.capabilities, {
        params: homeScenario.params,
        state: homeState,
        context: homeScenario.context,
      }),
    );
    const calls = Object.entries(boundCalls).map(([alias, { source, params }]) => ({ alias, source, params }));
    const resolved = (await homeResolve()) as Record<string, { ok: true; value: unknown }>;
    for (const { alias, source } of calls) {
      const schema = homeInstall.capabilities.sources[source]?.result;
      assert(schema && compileSchema(schema)(resolved[alias]?.value, `/data/${alias}`, { errors: [], maxErrors: 20 }));
    }
  });
  const homeKey = await timeCode(() =>
    renderKey({
      hash: homePkg.hash,
      catalogId: homeInstall.catalog.catalogId,
      params: homeScenario.params,
      state: homeState,
      data: homeScenario.data,
      context: homeScenario.context,
      actions: {},
    }),
  );
  const homeRunnerMs = await timeCode(async () => {
    assert(
      (
        await homeRunner.render(
          homeLoaded.package,
          {
            params: homeLoaded.params,
            state: homeLoaded.state,
            context: homeScenario.context,
            data: { ...homeScenario.data },
            actions: {},
          },
          { ...homeInstall, surfaceId: "home", revision: homeFirst.revision + 1, timeoutMs: 5000 },
        )
      ).ok,
    );
  });
  const homeValidate = await timeCode(() => {
    assert(homeFirst.validator.validateTree(homeSecond.tree).ok);
  });
  const homeDiff = await timeCode(() => {
    assert(diffTrees(homeFirst.tree, homeSecond.tree).ok);
  });
  // Plan 045 T3: revive a stored record in a process with no in-memory `Served` (verified cache warm).
  const homeRecord = JSON.parse(JSON.stringify(toServedRecord(homeFirst)));
  const homeRevive = await timeCode(async () => {
    assert((await reviveServed(homeRecord, homeWiring)).ok);
  });
  // Its split: compiling the validator from the verified manifest, which no in-process `previous` pays.
  const homeCompile = await timeCode(() => compileValidator({ ...homeInstall, manifest: homePkg.manifest }));
  // Plan 050 T2: what R9 costs when the runner's build recorded the tree, and the shared validator's lookup.
  assert(homeSecond.validator === homeFirst.validator);
  const homeR9 = await timeCode(() => {
    assert(acceptedWithin(homeSecond.tree, factsOf(homeSecond.validator)));
  });
  const homeValidatorFor = await timeCode(() =>
    validatorFor({ ...homeInstall, manifest: homePkg.manifest }, homePkg.hash),
  );
  // Plan 045 T5: the same request through a session, which keeps no `Served` in the process.
  const { store: _s, runner: _r, installs: _i, resolve: _x, verified: _v, runOptions: _o, ...homeRequest } = homeWiring;
  const homeServed = memoryServedStore();
  const homeSession = createSession(homeWiring, homeServed);
  const sessionKey = JSON.stringify(["bench", homeRequest.placementId, ""]);
  assert((await homeSession.render({ ...homeRequest, key: sessionKey })).ok);
  const homeSessionMs = await timeCode(async () => {
    const drawn = await homeSession.render({ ...homeRequest, key: sessionKey, accepted: homeFirst.revision });
    assert(drawn.ok && drawn.value.rendered.skipped);
  });

  // Plan 052 T4: checkOffered for a drop within 2× a scalar-carrying event on the agent-home tree (design §11), after
  // the first drop built the payload index. Every `text` becomes a drag source, and a drop target and a field that
  // binds the same action's string argument join the root: both checks cover the same tree and action.
  const dragCatalog = structuredClone(homeInstall.catalog) as unknown as {
    definitions: { kind: string; draggable?: boolean; events: Record<string, unknown> }[];
  };
  for (const definition of dragCatalog.definitions) {
    if (definition.kind === "text") definition.draggable = true;
    if (definition.kind === "box")
      definition.events = { onDrop: { carries: "string", role: "drop", description: "A row was dropped here." } };
  }
  const dragValidator = compileValidator({
    catalog: dragCatalog,
    capabilities: homeInstall.capabilities,
    manifest: homePkg.manifest,
  });
  const claim = { type: "action", name: "tasks.claim", args: {}, bind: "id" } as const;
  const withDrag = (node: UiNode): UiNode => ({
    ...node,
    ...(node.kind === "text" ? { drag: { type: "row", value: node.id } } : {}),
    ...(node.children ? { children: node.children.map(withDrag) } : {}),
  });
  const dropRoot = withDrag(homeFirst.tree.root);
  const dropTree = {
    ...homeFirst.tree,
    root: {
      ...dropRoot,
      children: [
        ...(dropRoot.children ?? []),
        {
          id: "root/lf-drop",
          kind: "box",
          props: {},
          events: { onDrop: claim },
          drop: { event: "onDrop", accepts: ["row"] },
        },
        { id: "root/lf-field", kind: "textField", props: { label: "Id" }, events: { onCommit: claim } },
      ],
    },
  } as typeof homeFirst.tree;
  assert(dragValidator.validateTree(dropTree).ok);
  const offeredRow = (function first(node: UiNode): string | undefined {
    return node.drag ? String(node.drag.value) : node.children?.map(first).find(Boolean);
  })(dropTree.root) as string;
  const claimed = { type: "action", name: "tasks.claim", args: { id: offeredRow } } as const;
  const originOf = (nodeId: string, event: string) => ({
    surfaceId: dropTree.surfaceId,
    revision: dropTree.revision,
    nodeId,
    event,
  });
  const scalarOrigin = originOf("root/lf-field", "onCommit");
  const dropOrigin = originOf("root/lf-drop", "onDrop");
  assert(checkOffered(dropTree, scalarOrigin, claimed, dragValidator).ok);
  assert(checkOffered(dropTree, dropOrigin, claimed, dragValidator).ok);
  // Alternated rounds, each call's fastest kept: one back-to-back pair measures JIT warm-up, not the check.
  const scalarRounds: number[] = [];
  const dropRounds: number[] = [];
  for (let round = 0; round < 3; round++) {
    scalarRounds.push(
      await timeCode(() => {
        assert(checkOffered(dropTree, scalarOrigin, claimed, dragValidator).ok);
      }),
    );
    dropRounds.push(
      await timeCode(() => {
        assert(checkOffered(dropTree, dropOrigin, claimed, dragValidator).ok);
      }),
    );
  }
  const homeOfferedScalar = Math.min(...scalarRounds);
  const homeOfferedDrop = Math.min(...dropRounds);

  console.log(
    JSON.stringify({
      subject: "agent-home",
      treeNodes: nodeCount(homeFirst.tree.root),
      packageBytes: JSON.stringify(homePkg).length,
      codeBytes: (homePkg.code ?? "").length,
      scenarioBytes: JSON.stringify(homePkg.scenarios).length,
      memoryStore: {
        renderUncachedMs: homeRenderUncached,
        renderVerifiedMs: homeRenderVerified,
        skippedMs: homeSkipped,
        loadUncachedMs: homeLoadUncached,
        loadVerifiedMs: homeLoadVerified,
      },
      fileStore: {
        renderUncachedMs: homeFileRenderUncached,
        renderVerifiedMs: homeFileRenderVerified,
        skippedMs: homeFileSkipped,
        loadUncachedMs: homeFileLoadUncached,
        loadVerifiedMs: homeFileLoadVerified,
      },
      split: {
        storeReadMs: homeStoreRead,
        fileStoreReadMs: homeFileStoreRead,
        verifyUncachedMs: homeVerifyUncached,
        verifyVerifiedMs: homeVerifyVerified,
        equalityMs: homeEquality,
        bindAndFitMs: homeBindAndFit,
        renderKeyMs: homeKey,
        runnerMs: homeRunnerMs,
        validateTreeMs: homeValidate,
        diffTreesMs: homeDiff,
      },
      revive: { reviveMs: homeRevive, compileValidatorMs: homeCompile },
      r9: { recordedMs: homeR9, validatorForMs: homeValidatorFor },
      session: { skippedRenderMs: homeSessionMs },
      offered: { scalarMs: homeOfferedScalar, dropMs: homeOfferedDrop },
    }),
  );
  // Plan 034 baseline §4: the 20 confirmed CPU budgets, each gated next to the metric it records.
  const pipelineRows: readonly (readonly [string, number, number])[] = [
    ["code_render_uncached_ms", homeRenderUncached, 60],
    ["code_render_verified_ms", homeRenderVerified, 20],
    ["code_skipped_ms", homeSkipped, 8],
    ["code_load_uncached_ms", homeLoadUncached, 30],
    ["code_load_verified_ms", homeLoadVerified, 5],
    ["code_file_render_uncached_ms", homeFileRenderUncached, 60],
    ["code_file_render_verified_ms", homeFileRenderVerified, 20],
    ["code_file_skipped_ms", homeFileSkipped, 8],
    ["code_file_load_uncached_ms", homeFileLoadUncached, 30],
    ["code_file_load_verified_ms", homeFileLoadVerified, 5],
    ["code_split_store_read_ms", homeStoreRead, 3.5],
    ["code_split_file_store_read_ms", homeFileStoreRead, 3],
    ["code_split_verify_uncached_ms", homeVerifyUncached, 25],
    ["code_split_verify_verified_ms", homeVerifyVerified, 2],
    ["code_split_equality_ms", homeEquality, 1.5],
    ["code_split_bind_and_fit_ms", homeBindAndFit, 1.5],
    ["code_split_render_key_ms", homeKey, 1],
    ["code_split_runner_ms", homeRunnerMs, 5],
    ["code_split_validate_tree_ms", homeValidate, 5],
    ["code_split_diff_trees_ms", homeDiff, 2.5],
  ];
  for (const [name, measured] of pipelineRows) metric(name, measured);
  metric("code_revive_ms", homeRevive);
  metric("code_revive_compile_validator_ms", homeCompile);
  metric("code_session_render_ms", homeSessionMs);
  metric("code_r9_recorded_ms", homeR9);
  metric("code_validator_for_ms", homeValidatorFor);
  metric("code_check_offered_scalar_ms", homeOfferedScalar);
  metric("code_check_offered_drop_ms", homeOfferedDrop);
  budget(
    homeOfferedDrop <= 2 * homeOfferedScalar,
    `agent-home checkOffered for a drop ${homeOfferedDrop.toFixed(4)} ms exceeds twice a scalar event's ${homeOfferedScalar.toFixed(4)} ms`,
    "cpu",
  );
  budget(homeR9 <= 0.05, `agent-home R9 on a recorded tree ${homeR9.toFixed(4)} ms exceeds the 0.05 ms budget`, "cpu");
  budget(load <= 0.8, `template verified loadPlacement ${load.toFixed(3)} ms exceeds the 0.8 ms budget`, "cpu");
  for (const [name, measured, limit] of pipelineRows) {
    budget(measured <= limit, `agent-home ${name} ${measured.toFixed(3)} ms exceeds the ${limit} ms budget`, "cpu");
  }
  // Set from the first measurement (5.9–7.0 ms at load ~11): store read, verified-cache hit, compile, one validation.
  budget(homeRevive <= 12, `agent-home reviveServed ${homeRevive.toFixed(3)} ms exceeds the 12 ms budget`, "cpu");
  budget(
    homeSessionMs <= 27,
    `agent-home skipped session render ${homeSessionMs.toFixed(3)} ms exceeds the 27 ms budget`,
    "cpu",
  );
} finally {
  await rm(homeDir, { recursive: true, force: true });
}

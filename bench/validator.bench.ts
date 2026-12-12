import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import { catalog as starterCatalog } from "../packages/starter/src/catalog.ts";
import { validatorCatalog, validatorFixtures } from "../src/__tests__/fixtures/validator.ts";
import proofVocabulary from "../src/__tests__/fixtures/vocabulary.json" with { type: "json" };
import {
  applyPatch,
  arr,
  checkValue,
  diffTrees,
  obj,
  str,
  type TreePatch,
  type UiNode,
  type UiTree,
  union,
  validateCapabilities,
  validateCatalog,
  validateManifest,
  validateVocabulary,
} from "../src/index.ts";
import { indexTree } from "../src/validate/patch.ts";
import { compileSchema, type SchemaSink } from "../src/validate/schema.ts";
import { budget, metric, timed } from "./metrics.ts";

const fixtures = await validatorFixtures();
const schemas = new Map(validatorCatalog.definitions.map((definition) => [definition.kind, definition.props]));
const sink: SchemaSink = { errors: [], maxErrors: 20 };
const interpreted = new Map(
  [...schemas].map(([kind, schema]) => [kind, (value: unknown) => checkValue(schema, value).ok]),
);
const compiled = new Map(
  [...schemas].map(([kind, schema]) => {
    const check = compileSchema(schema);
    return [kind, (value: unknown) => check(value, "", sink)];
  }),
);

// Deliberately props-only: the compiled validator does all of §10, this baseline only interprets schemas.
function props(node: UiNode, checks: ReadonlyMap<string, (value: unknown) => boolean>): boolean {
  const check = checks.get(node.kind);
  if (!check?.(node.props)) return false;
  for (const child of node.children ?? []) if (!props(child, checks)) return false;
  return true;
}

/**
 * Wall and CPU milliseconds per run, each the median of five batches of 200, so one disturbed batch cannot
 * decide a gate.
 */
function measureBoth(run: () => boolean): { wallMs: number; cpuMs: number } {
  for (let i = 0; i < 200; i++) assert(run(), "Validation failed during warm-up");
  const checked = () => assert(run(), "Validation failed during timing");
  const batches = Array.from({ length: 5 }, () => timed(checked, 200));
  const mid = (values: number[]) => values.sort((a, b) => a - b)[2] as number;
  return { wallMs: mid(batches.map((b) => b.wallMs)), cpuMs: mid(batches.map((b) => b.cpuMs)) };
}
const measure = (run: () => boolean): number => measureBoth(run).wallMs;

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; ${cpus().length} logical CPUs`);
console.log(
  `Load average (1/5/15 min): ${loadavg().join(", ")}; 200 warm-ups, then the median of 5 batches of 200 runs per implementation`,
);
console.log("Generic baseline: checkValue on props only (includes its schema validation); compile/load excluded.");
for (const { name, nodes, tree, validateTree } of fixtures) {
  for (const checks of [interpreted, compiled]) {
    assert(props(tree.root, checks), `${name}: props checker rejected valid fixture`);
    assert(!props({ ...tree.root, props: { ...tree.root.props, undeclaredBenchmarkProp: true } }, checks));
    assert(!props({ ...tree.root, kind: "unknown-benchmark-kind" }, checks));
    sink.errors.length = 0;
  }
  const { wallMs: compiledMs, cpuMs: compiledCpuMs } = measureBoth(() => validateTree(tree).ok);
  const genericMs = measure(() => props(tree.root, interpreted));
  const compiledPropsMs = measure(() => props(tree.root, compiled));
  const perNode = (compiledMs * 1_000) / nodes;
  const speedup = genericMs / compiledMs;
  const propsSpeedup = genericMs / compiledPropsMs;
  metric(`${name}.compiledMs`, compiledMs);
  metric(`${name}.compiledUsPerNode`, perNode);
  metric(`${name}.genericMs`, genericMs);
  metric(`${name}.genericUsPerNode`, (genericMs * 1_000) / nodes);
  metric(`${name}.compiledPropsMs`, compiledPropsMs);
  metric(`${name}.compiledCpuMs`, compiledCpuMs);
  console.log(
    `${name}: ${nodes} nodes; compiled ${compiledMs.toFixed(4)} ms, ${perNode.toFixed(3)} µs/node; generic ${genericMs.toFixed(4)} ms, ${((genericMs * 1_000) / nodes).toFixed(3)} µs/node; ${speedup.toFixed(2)}×`,
  );
  console.log(
    `  Equal-work props check: compiled ${compiledPropsMs.toFixed(4)} ms; ${propsSpeedup.toFixed(2)}× over checkValue`,
  );
  budget(perNode <= 1.5, `${name}: ${perNode.toFixed(3)} µs/node exceeds 1.5 µs/node`, "wall");
  if (name === "agent-home")
    budget(propsSpeedup >= 2, `agent-home equal-work props check ${propsSpeedup.toFixed(2)}× is below 2×`, "ratio");
}

console.log(`Load average at end: ${loadavg().join(", ")}`);
const feedSchema = arr(
  union("kind", {
    task: obj({ title: str({ maxLength: 200 }) }),
    alert: obj({ level: str({ maxLength: 8, enum: ["info", "error"] }) }),
  }),
  { maxItems: 500 },
);
const feed = Array.from({ length: 500 }, (_, i) =>
  i % 2 ? { kind: "task", title: "Task" } : { kind: "alert", level: "info" },
);
const checkFeed = compileSchema(feedSchema);
assert(!checkFeed([{ kind: "unknown" }], "", sink));
sink.errors.length = 0;
const feedMs = measure(() => checkFeed(feed, "", sink));
metric("mixed-feed.compiledMs", feedMs);
console.log(
  `mixed-feed: 500 elements; compiled ${feedMs.toFixed(4)} ms, ${((feedMs * 1000) / 500).toFixed(3)} µs/element`,
);

// A 2,048-character URL against a rule with `hosts`: one scheme scan plus one pass over the authority.
const hostsRule = str({
  maxLength: 2048,
  url: { schemes: ["https"], relative: true, hosts: ["assets.example.com", "*.cdn.example.com"] },
});
const checkHostsUrl = compileSchema(hostsRule);
const longUrl = `https://${"a.".repeat(500)}cdn.example.com/`.padEnd(2048, "p");
assert(longUrl.length === 2048 && checkHostsUrl(longUrl, "", sink));
const hostsUs = timed(() => checkHostsUrl(longUrl, "", sink), 20_000).wallMs * 1_000;
metric("url-hosts.longUrlUs", hostsUs);
console.log(`url-hosts: one 2,048-character URL with hosts; ${hostsUs.toFixed(3)} µs`);

// LF-17's 679-node, 50-row subject: time application and host diffing separately from validation.
const subject = fixtures.find((fixture) => fixture.name === "agent-home");
assert(subject && subject.nodes === 679);
const pending = [subject.tree.root];
const statuses: UiNode[] = [];
while (pending.length) {
  const node = pending.pop();
  assert(node);
  if (node.props.text === "overdue") statuses.push(node);
  pending.push(...(node.children ?? []));
}
assert.equal(statuses.length, 50, "LF-17 must have 50 row statuses");
const samples: number[] = [];
const diffSamples: number[] = [];
let served = subject.tree;
for (let i = 0; i < 1200; i++) {
  const node = statuses[i % statuses.length];
  assert(node);
  const { children: _children, ...own } = node;
  const patch: TreePatch = {
    format: "liveframe/tree-patch/1",
    catalogId: served.catalogId,
    surfaceId: served.surfaceId,
    base: served.revision,
    revision: served.revision + 1,
    ops: [
      { op: "set", ...own, props: { ...node.props, text: Math.floor(i / statuses.length) % 2 ? "overdue" : "done" } },
    ],
  };
  const start = performance.now();
  const result = applyPatch(served, patch);
  const elapsed = performance.now() - start;
  assert(result.ok);
  assert.equal(result.value.revision, patch.revision);
  assert(subject.validateTree(result.value).ok);
  // Host renders are fresh trees; do not benchmark against application's shared nodes.
  const rendered = JSON.parse(JSON.stringify(result.value));
  const diffStart = performance.now();
  const diff = diffTrees(served, rendered);
  const diffElapsed = performance.now() - diffStart;
  assert(diff.ok);
  assert.deepEqual(diff.value, patch);
  served = result.value;
  if (i >= 200) {
    samples.push(elapsed);
    diffSamples.push(diffElapsed);
  }
}
samples.sort((a, b) => a - b);
const median = samples[Math.floor(samples.length / 2)];
assert(median !== undefined);
metric("applyPatch.medianMs", median);
console.log(
  `applyPatch: 679 nodes, 50 rows, one row status per revision; 200 warm-ups, 1000 samples; median ${median.toFixed(4)} ms (<= 0.5 ms)`,
);
budget(median <= 0.5, "applyPatch exceeded 0.5 ms median", "wall");

diffSamples.sort((a, b) => a - b);
const diffMedian = diffSamples[Math.floor(diffSamples.length / 2)];
assert(diffMedian !== undefined);
metric("diffTrees.medianMs", diffMedian);
console.log(
  `diffTrees: 679 nodes, 50 rows, one row status per revision; 200 warm-ups, 1000 samples; median ${diffMedian.toFixed(4)} ms (<= 1.5 ms)`,
);
budget(diffMedian <= 1.5, "diffTrees exceeded 1.5 ms median", "wall");

// Plan 050 Task 8 (LF-38): a one-point update of the starter `chart` at its caps (4 series of 100 values), sent as a
// whole `set` and as the `splice` that `diffTrees(…, { fine: true })` emits. Bytes are counted; apply is CPU time.
{
  const chartProps = (last: number) => ({
    label: "Throughput",
    type: "line",
    labels: Array.from({ length: 100 }, (_, i) => `t${i}`),
    series: Array.from({ length: 4 }, (_, s) => ({
      name: `series ${s}`,
      values: Array.from({ length: 100 }, (_, i) => (s === 0 && i === 99 ? last : i * 1.5 + s)),
    })),
  });
  const chartTree = (revision: number, last: number) => ({
    format: "liveframe/1" as const,
    catalogId: starterCatalog.catalogId,
    surfaceId: "chart",
    revision,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: [{ id: "root/chart", kind: "chart", props: chartProps(last) }],
    },
  });
  const before = chartTree(1, 0);
  const after = chartTree(2, 42);
  const set = diffTrees(before, after);
  const fine = diffTrees(before, after, { fine: true });
  assert(set.ok && fine.ok);
  assert.deepEqual(
    fine.value.ops.map((op) => op.op),
    ["splice"],
  );
  const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  const setBytes = bytesOf(set.value);
  const fineBytes = bytesOf(fine.value);
  const applyCpu = (doc: TreePatch) => {
    for (let i = 0; i < 200; i++) assert(applyPatch(before, doc).ok);
    const batches = Array.from({ length: 5 }, () => timed(() => applyPatch(before, doc), 200).cpuMs);
    return batches.sort((a, b) => a - b)[2] as number;
  };
  const setCpu = applyCpu(set.value);
  const fineCpu = applyCpu(fine.value);
  metric("chartPoint.setPatchBytes", setBytes);
  metric("chartPoint.finePatchBytes", fineBytes);
  metric("chartPoint.setApplyCpuMs", setCpu);
  metric("chartPoint.fineApplyCpuMs", fineCpu);
  console.log(
    `chart one-point update at caps: set ${setBytes} B, apply ${setCpu.toFixed(4)} ms CPU; fine splice ${fineBytes} B, ` +
      `apply ${fineCpu.toFixed(4)} ms CPU (bytes at most a tenth of the set's)`,
  );
  budget(
    fineBytes * 10 <= setBytes,
    `chart fine patch ${fineBytes} B is over a tenth of the set's ${setBytes} B`,
    "count",
  );
}

// Plan 050 Task 9 (LF-38): applying patches to a long list, CPU time. "200 operations on 5,000 rows" applies a patch
// of 200 row `set`s to the last result, as a client does, so the index is carried (gated); the same patch applied
// again and again to one base also rebuilds that base's index each time, which the result took (recorded).
// "100 chained one-row applies" shows the tree is indexed once: the last result holds the first tree's index map.
{
  const rowsTree = (rows: number): UiTree => ({
    format: "liveframe/1",
    catalogId: "bench@1",
    surfaceId: "bench",
    revision: 1,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: Array.from({ length: rows }, (_, i) => ({
        id: `root/r${i}`,
        kind: "text",
        props: { text: `row ${i}` },
      })),
    },
  });
  const rowPatch = (base: UiTree, rows: readonly number[], tag: number): TreePatch => ({
    format: "liveframe/tree-patch/1",
    catalogId: base.catalogId,
    surfaceId: base.surfaceId,
    base: base.revision,
    revision: base.revision + 1,
    ops: rows.map((row) => ({ op: "set", id: `root/r${row}`, kind: "text", props: { text: `row ${row} v${tag}` } })),
  });
  const mid = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] as number;
  const wideRows = Array.from({ length: 200 }, (_, i) => (i * 7919) % 5000);

  let wide = rowsTree(5000);
  const step = (i: number) => {
    const applied = applyPatch(wide, rowPatch(wide, wideRows, i));
    assert(applied.ok);
    wide = applied.value;
  };
  for (let i = 0; i < 20; i++) step(i);
  const wideCpu = mid(Array.from({ length: 5 }, () => timed(step, 20).cpuMs));
  const again = rowPatch(wide, wideRows, -1);
  const sameBaseCpu = mid(Array.from({ length: 5 }, () => timed(() => applyPatch(wide, again), 20).cpuMs));
  metric("applyPatch.ops200rows5000.cpuMs", wideCpu);
  metric("applyPatch.ops200rows5000.sameBaseCpuMs", sameBaseCpu);
  console.log(
    `applyPatch, 200 operations on 5,000 rows: ${wideCpu.toFixed(4)} ms CPU chained (budget 2 ms); ` +
      `${sameBaseCpu.toFixed(4)} ms CPU to one base again and again (recorded)`,
  );
  budget(wideCpu <= 2, `applyPatch of 200 operations on 5,000 rows took ${wideCpu.toFixed(3)} ms CPU`, "cpu");

  const CHAIN = 100;
  let indexedOnce = true;
  const chain = () => {
    let current = rowsTree(4899);
    const first = indexTree(current);
    for (let i = 0; i < CHAIN; i++) {
      const applied = applyPatch(current, rowPatch(current, [(i * 7919) % 4899], i));
      assert(applied.ok);
      current = applied.value;
    }
    indexedOnce &&= indexTree(current) === first;
  };
  for (let i = 0; i < 5; i++) chain();
  const chainCpu = mid(Array.from({ length: 5 }, () => timed(chain, 1).cpuMs));
  metric("applyPatch.chain100at4900.cpuMs", chainCpu);
  console.log(
    `applyPatch, ${CHAIN} chained one-row applies at 4,900 nodes: ${chainCpu.toFixed(4)} ms CPU in all, ` +
      "the first index build included (one index for the whole chain)",
  );
  budget(indexedOnce, "a chain of applies built a second index of the tree", "count");
}

// Plan 022 Task 4: catalog-level work is reused across manifests; a first compile stays the cost.
const catalogDocument = (await Bun.file(
  new URL("../src/__tests__/fixtures/proof/catalog.json", import.meta.url),
).json()) as Record<string, unknown>;
const capabilitiesDocument = await Bun.file(
  new URL("../src/__tests__/fixtures/proof/capabilities.json", import.meta.url),
).json();
const manifestDocument = (await Bun.file(
  new URL("../src/__tests__/fixtures/proof/agent-home.manifest.json", import.meta.url),
).json()) as Record<string, unknown>;
const catalogWith = (version: number) => ({
  catalog: { ...catalogDocument, catalogId: `proof.ui@${version}` },
  capabilities: capabilitiesDocument,
  manifest: { ...manifestDocument, catalogId: `proof.ui@${version}` },
});
const { catalogCompileCount, compileValidator } = await import("../src/validate/compile.ts");
const secondManifest = { ...manifestDocument, version: "1.0.1" };
compileValidator({ catalog: catalogDocument, capabilities: capabilitiesDocument, manifest: manifestDocument });
const hits: number[] = [];
for (let i = 0; i < 1_200; i++) {
  const start = performance.now();
  compileValidator({ catalog: catalogDocument, capabilities: capabilitiesDocument, manifest: secondManifest });
  if (i >= 200) hits.push(performance.now() - start);
}
hits.sort((a, b) => a - b);
const hitMedian = hits[Math.floor(hits.length / 2)];
assert(hitMedian !== undefined);
for (let i = 0; i < 5; i++) compileValidator(catalogWith(50 + i)); // warm the compile path itself
const colds: number[] = [];
for (let i = 0; i < 20; i++) {
  const start = performance.now();
  compileValidator(catalogWith(100 + i));
  colds.push(performance.now() - start);
}
colds.sort((a, b) => a - b);
const coldMedian = colds[Math.floor(colds.length / 2)];
assert(coldMedian !== undefined);
metric("compileValidator.reusedMedianMs", hitMedian);
metric("compileValidator.firstCompileMedianMs", coldMedian);
console.log(
  `compileValidator: same catalog and capabilities, different manifest; 200 warm-ups, 1000 samples; median ${hitMedian.toFixed(4)} ms (<= 0.25 ms)`,
);
console.log(`compileValidator: first compile of an unseen catalog; 20 samples; median ${coldMedian.toFixed(4)} ms`);
budget(hitMedian <= 0.25, "compileValidator: reused-catalog call exceeded 0.25 ms median", "wall");

// Plan 041 Task 11 (LF-34): 64 pairs compiled in turn all stay cached; record a hit and a miss at a full cache.
{
  const pairs = Array.from({ length: 64 }, (_, i) => catalogWith(300 + i));
  for (const pair of pairs) compileValidator(pair);
  const compiles = catalogCompileCount();
  const pairHits: number[] = [];
  for (let round = 0; round < 20; round++) {
    for (const pair of pairs) {
      const start = performance.now();
      compileValidator(pair);
      if (round >= 4) pairHits.push(performance.now() - start);
    }
  }
  assert.equal(catalogCompileCount(), compiles, "every one of the 64 pairs hits");
  const pairMisses: number[] = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    compileValidator(catalogWith(400 + i));
    pairMisses.push(performance.now() - start);
  }
  const mid = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;
  const pairHitMedian = mid(pairHits);
  const pairMissMedian = mid(pairMisses);
  metric("compileValidator.sixtyFourPairsHitMedianMs", pairHitMedian);
  metric("compileValidator.sixtyFourPairsMissMedianMs", pairMissMedian);
  console.log(
    `compileValidator: 64 cached pairs in turn, all hits; hit median ${pairHitMedian.toFixed(4)} ms, miss at a full cache ${pairMissMedian.toFixed(4)} ms`,
  );
}

// Plan 029 Task 3: 50 distinct `when` expressions on the 679-node subject stay inside the validator's share.
{
  const localManifest = {
    ...manifestDocument,
    local: {
      type: "object",
      properties: { q: { type: "string", maxLength: 64 } },
      required: ["q"],
      additionalProperties: false,
    },
    initialLocal: { q: "" },
  };
  const bound = compileValidator({
    catalog: catalogDocument,
    capabilities: capabilitiesDocument,
    manifest: localManifest,
  });
  const gated = JSON.parse(JSON.stringify(subject.tree)) as typeof subject.tree;
  let rows = 0;
  const gate = (node: UiNode): UiNode => {
    const children = node.children?.map(gate);
    const row = node.props.text === "overdue";
    if (row) rows++;
    return {
      ...node,
      ...(row ? { when: { $contains: [`Synthetic ${node.id}`, { $path: "local.q" }] } } : {}),
      ...(children ? { children } : {}),
    };
  };
  const bindings = { ...gated, root: gate(gated.root) };
  assert.equal(rows, 50, "50 rows carry a when");
  assert(bound.validateTree(bindings).ok, "the gated tree validates");
  const withoutMs = measure(() => bound.validateTree(subject.tree).ok);
  const withMs = measure(() => bound.validateTree(bindings).ok);
  const perNode = (withMs * 1_000) / subject.nodes;
  metric("bindings.withoutUsPerNode", (withoutMs * 1_000) / subject.nodes);
  metric("bindings.withUsPerNode", perNode);
  console.log(
    `bindings: ${subject.nodes} nodes, 50 distinct when; without ${((withoutMs * 1_000) / subject.nodes).toFixed(3)} µs/node, with ${perNode.toFixed(3)} µs/node (<= 1.75)`,
  );
  // Design P3 asked for 1.5; the measured split (JSON walk of the expressions, then analysis) is in plan 029 Task 3.
  budget(perNode <= 1.75, "bindings: 50 when expressions exceeded 1.75 µs/node", "wall");
}
// Plan 052 Task 2 (LF-46): the per-node cost of present `keys`, recorded with no budget: two node-scoped shortcuts on each
// of the first 32 nodes that offer a value-less event (64, the tree's limit), against the same tree with none (the 2%
// gate on a tree with no `keys` is `bench/ab.ts`).
{
  const valueless = new Map(
    (catalogDocument.definitions as { kind: string; events: Record<string, { carries: unknown }> }[]).map((d) => [
      d.kind,
      Object.keys(d.events).filter((name) => d.events[name]?.carries === "none"),
    ]),
  );
  let keyed = 0;
  const addKeys = (node: UiNode): UiNode => {
    const children = node.children?.map(addKeys);
    const event = valueless.get(node.kind)?.find((name) => node.events && Object.hasOwn(node.events, name));
    const take = event !== undefined && keyed < 32;
    if (take) keyed++;
    return {
      ...node,
      ...(take ? { keys: { "mod+enter": { event, scope: "node" }, escape: { event, scope: "node" } } } : {}),
      ...(children ? { children } : {}),
    } as UiNode;
  };
  const tree = { ...subject.tree, root: addKeys(subject.tree.root) };
  assert(keyed > 0, "some node offers a value-less event");
  // `bench/ab.ts` runs this file against an older `src/` too, which rejects `keys`: the row is then left out.
  if (!subject.validateTree(tree).ok) console.log("keys: this checkout's validator rejects keys; row left out");
  else {
    const withoutMs = measure(() => subject.validateTree(subject.tree).ok);
    const withMs = measure(() => subject.validateTree(tree).ok);
    metric("keys.withoutUsPerNode", (withoutMs * 1_000) / subject.nodes);
    metric("keys.withUsPerNode", (withMs * 1_000) / subject.nodes);
    console.log(
      `keys: ${subject.nodes} nodes, ${keyed} with two shortcuts; without ${((withoutMs * 1_000) / subject.nodes).toFixed(3)} µs/node, with ${((withMs * 1_000) / subject.nodes).toFixed(3)} µs/node (recorded)`,
    );
  }
}
// Plan 052 Task 4 (LF-47): the per-node cost of present `drag` and `drop`, recorded with no budget: every `text` of the
// agent-home tree a drag source and one drop target at the root, under a catalog that makes `text` draggable and gives
// `box` a drop event, against the same tree with none (the 2% gate on a tree with neither is `bench/ab.ts`).
{
  const definitions = structuredClone(catalogDocument.definitions) as {
    kind: string;
    draggable?: boolean;
    events: Record<string, unknown>;
  }[];
  for (const definition of definitions) {
    if (definition.kind === "text") definition.draggable = true;
    if (definition.kind === "box")
      definition.events = { onDrop: { carries: "string", role: "drop", description: "A row was dropped here." } };
  }
  let sources = 0;
  const addDrag = (node: UiNode): UiNode => {
    const children = node.children?.map(addDrag);
    const take = node.kind === "text";
    if (take) sources++;
    return {
      ...node,
      ...(take ? { drag: { type: "row", value: node.id } } : {}),
      ...(children ? { children } : {}),
    } as UiNode;
  };
  const root = addDrag(subject.tree.root);
  const target = {
    id: "root/lf-drop",
    kind: "box",
    props: {},
    events: { onDrop: { type: "action", name: "tasks.claim", args: {}, bind: "id" } },
    drop: { event: "onDrop", accepts: ["row"] },
  };
  const tree = { ...subject.tree, root: { ...root, children: [...(root.children ?? []), target] } } as UiTree;
  const plain = { ...subject.tree, root: { ...subject.tree.root, children: [...(subject.tree.root.children ?? [])] } };
  // `bench/ab.ts` runs this file against an older `src/` too, which rejects the catalog: the row is then left out.
  const dragging = (() => {
    try {
      return compileValidator({
        catalog: { ...catalogDocument, definitions },
        capabilities: capabilitiesDocument,
        manifest: manifestDocument,
      });
    } catch {
      return undefined;
    }
  })();
  if (!dragging?.validateTree(tree).ok) console.log("drag: this checkout's validator rejects drag; row left out");
  else {
    assert(dragging.validateTree(plain).ok);
    const withoutMs = measure(() => dragging.validateTree(plain).ok);
    const withMs = measure(() => dragging.validateTree(tree).ok);
    metric("drag.withoutUsPerNode", (withoutMs * 1_000) / subject.nodes);
    metric("drag.withUsPerNode", (withMs * 1_000) / subject.nodes);
    console.log(
      `drag: ${subject.nodes} nodes, ${sources} sources and one target; without ${((withoutMs * 1_000) / subject.nodes).toFixed(3)} µs/node, with ${((withMs * 1_000) / subject.nodes).toFixed(3)} µs/node (recorded)`,
    );
  }
}
// Plan 053 Task 9a (design §14, Task 2): the agent-home tree with 32 slot nodes, the most a tree holds, under the proof
// catalog plus one slot kind, within 1.5 µs per node (the 2% gate on a catalog with no slot kind is `bench/ab.ts`).
{
  const region = {
    kind: "region",
    description: "A place the host fills with other surfaces.",
    variants: ["default"],
    defaultVariant: "default",
    slots: ["root"],
    styleProps: ["padding"],
    a11y: { role: "generic" },
    slot: true,
    children: "none",
    events: {},
    props: {
      type: "object",
      properties: { name: { type: "string", minLength: 1, maxLength: 64 } },
      required: ["name"],
      additionalProperties: false,
    },
  };
  const regions = Array.from({ length: 32 }, (_, i) => ({
    id: `root/slot-${i}`,
    kind: "region",
    props: { name: `s${i}` },
  }));
  const tree = {
    ...subject.tree,
    root: { ...subject.tree.root, children: [...(subject.tree.root.children ?? []), ...regions] },
  } as UiTree;
  // `bench/ab.ts` runs this file against an older `src/` too, which rejects the slot kind: the row is then left out.
  const slotted = (() => {
    try {
      return compileValidator({
        catalog: { ...catalogDocument, definitions: [...catalogDocument.definitions, region] },
        capabilities: capabilitiesDocument,
        manifest: manifestDocument,
      });
    } catch {
      return undefined;
    }
  })();
  if (!slotted?.validateTree(tree).ok)
    console.log("slots: this checkout's validator rejects the slot kind; row left out");
  else {
    const nodes = subject.nodes + regions.length;
    const slotUs = (measure(() => slotted.validateTree(tree).ok) * 1_000) / nodes;
    metric("slots.withUsPerNode", slotUs);
    console.log(`slots: ${nodes} nodes, 32 slot nodes; ${slotUs.toFixed(3)} µs/node (budget 1.5)`);
    budget(slotUs <= 1.5, `slots: a tree with 32 slot nodes took ${slotUs.toFixed(3)} µs/node, over 1.5`, "wall");
  }
}
// Plan 047 Task 8: a 500-row table whose rows and cells declare their parents (`starter.ui@2`) against the
// same tree under `starter.ui@1`, which declares none: one set lookup per parented node.
{
  const tableOn = async (path: string) => {
    const catalog = await Bun.file(new URL(path, import.meta.url)).json();
    return compileValidator({
      catalog,
      capabilities: capabilitiesDocument,
      manifest: { ...manifestDocument, catalogId: catalog.catalogId },
    });
  };
  const [plain, parented] = await Promise.all([
    tableOn("../packages/starter/src/catalog.json"),
    tableOn("../packages/starter/src/catalog.v2.json"),
  ]);
  const tableTree = (catalogId: string) => ({
    format: "liveframe/1" as const,
    catalogId,
    surfaceId: "bench",
    revision: 1,
    root: {
      id: "root",
      kind: "table",
      props: { label: "Rows" },
      children: Array.from({ length: 500 }, (_, r) => ({
        id: `root/r${r}`,
        kind: "tableRow",
        props: {},
        children: Array.from({ length: 4 }, (_, c) => ({
          id: `root/r${r}/c${c}`,
          kind: "tableCell",
          props: {},
          children: [{ id: `root/r${r}/c${c}/t`, kind: "text", props: { text: `Cell ${r}.${c}` } }],
        })),
      })),
    },
  });
  const v1Tree = tableTree("starter.ui@1");
  const v2Tree = tableTree("starter.ui@2");
  assert(plain.validateTree(v1Tree).ok && parented.validateTree(v2Tree).ok, "the table trees validate");
  const nodes = 1 + 500 * (1 + 4 * 2);
  const withoutUs = (measure(() => plain.validateTree(v1Tree).ok) * 1_000) / nodes;
  const withUs = (measure(() => parented.validateTree(v2Tree).ok) * 1_000) / nodes;
  metric("parents.withoutUsPerNode", withoutUs);
  metric("parents.withUsPerNode", withUs);
  console.log(
    `parents: ${nodes}-node table; starter.ui@1 ${withoutUs.toFixed(3)} µs/node, starter.ui@2 (rows and cells parented) ${withUs.toFixed(3)} µs/node`,
  );
}
// Plan 048 Task 9: 1,000 icons under `starter.ui@1` (a pattern per name) and `starter.ui@2` (one set lookup per
// name, `vocabulary.icons`); the declared set holds 1.5 µs/node.
{
  const on = async (path: string) => {
    const catalog = await Bun.file(new URL(path, import.meta.url)).json();
    return compileValidator({
      catalog,
      capabilities: capabilitiesDocument,
      manifest: { ...manifestDocument, catalogId: catalog.catalogId },
    });
  };
  const [patterned, declared] = await Promise.all([
    on("../packages/starter/src/catalog.json"),
    on("../packages/starter/src/catalog.v2.json"),
  ]);
  const names = ["check", "close", "plus", "minus", "alert", "info", "search", "refresh"];
  const iconTree = (catalogId: string) => ({
    format: "liveframe/1" as const,
    catalogId,
    surfaceId: "bench",
    revision: 1,
    root: {
      id: "root",
      kind: "stack",
      props: {},
      children: Array.from({ length: 1_000 }, (_, i) => ({
        id: `root/i${i}`,
        kind: "icon",
        props: { name: names[i % names.length] },
      })),
    },
  });
  const v1Tree = iconTree("starter.ui@1");
  const v2Tree = iconTree("starter.ui@2");
  assert(patterned.validateTree(v1Tree).ok && declared.validateTree(v2Tree).ok, "the icon trees validate");
  const nodes = 1_001;
  const patternUs = (measure(() => patterned.validateTree(v1Tree).ok) * 1_000) / nodes;
  const setUs = (measure(() => declared.validateTree(v2Tree).ok) * 1_000) / nodes;
  metric("icons.patternUsPerNode", patternUs);
  metric("icons.setUsPerNode", setUs);
  budget(setUs <= 1.5, "icons: a declared icon set exceeded 1.5 µs/node", "wall");
  console.log(
    `icons: ${nodes} nodes; starter.ui@1 (pattern) ${patternUs.toFixed(3)} µs/node, starter.ui@2 (declared set) ${setUs.toFixed(3)} µs/node`,
  );
}
// Plan 033 T9: CPU-time budgets moved from schema/catalog/vocabulary/manifest unit tests.
{
  const medianCpu = (fn: () => void, rounds = 9, batch = 10) => {
    for (let i = 0; i < 3; i++) fn();
    const samples: number[] = [];
    for (let r = 0; r < rounds; r++) {
      const start = process.cpuUsage();
      for (let b = 0; b < batch; b++) fn();
      const used = process.cpuUsage(start);
      samples.push((used.user + used.system) / 1000 / batch);
    }
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length / 2)] as number;
  };
  const validCatalog = validateCatalog(catalogDocument);
  const validCaps = validateCapabilities(capabilitiesDocument);
  assert(validCatalog.ok && validCaps.ok, "proof catalog/capabilities must validate");
  let nextCatalog = 200;
  const firstCompileCpuMs = medianCpu(
    () => {
      compileValidator(catalogWith(nextCatalog++));
    },
    9,
    1,
  );
  const catalogCpuMs = medianCpu(() => {
    assert(validateCatalog(catalogDocument).ok, "proof catalog");
  });
  const vocabularyCpuMs = medianCpu(() => {
    assert(validateVocabulary(proofVocabulary).ok, "proof vocabulary");
  });
  const manifestCpuMs = medianCpu(() => {
    assert(
      validateManifest(manifestDocument, { catalog: validCatalog.value, capabilities: validCaps.value }).ok,
      "agent-home manifest",
    );
  });
  metric("compileValidator.firstCompileCpuMs", firstCompileCpuMs);
  metric("validateCatalog.cpuMs", catalogCpuMs);
  metric("validateVocabulary.cpuMs", vocabularyCpuMs);
  metric("validateManifest.cpuMs", manifestCpuMs);
  console.log(
    `validator CPU budgets: compile first ${firstCompileCpuMs.toFixed(3)} ms (<= 20), catalog ${catalogCpuMs.toFixed(3)} ms (<= 5), vocabulary ${vocabularyCpuMs.toFixed(3)} ms (<= 1), manifest ${manifestCpuMs.toFixed(3)} ms (<= 2)`,
  );
  budget(
    firstCompileCpuMs <= 20,
    `compileValidator first compile CPU ${firstCompileCpuMs.toFixed(3)} ms exceeds 20 ms`,
    "cpu",
  );
  budget(catalogCpuMs <= 5, `validateCatalog CPU ${catalogCpuMs.toFixed(3)} ms exceeds 5 ms`, "cpu");
  budget(vocabularyCpuMs <= 1, `validateVocabulary CPU ${vocabularyCpuMs.toFixed(3)} ms exceeds 1 ms`, "cpu");
  budget(manifestCpuMs <= 2, `validateManifest CPU ${manifestCpuMs.toFixed(3)} ms exceeds 2 ms`, "cpu");
}

console.log(`Load average at end: ${loadavg().join(", ")}`);

import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import rawCatalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import {
  chunksOf,
  guideStreamLoop,
  streamLoopDocument,
  streamLoopValidator,
} from "../src/__tests__/fixtures/stream-loop.ts";
import { arr, type Catalog, compileValidator, obj, str, type UiTree, validatePatched } from "../src/index.ts";
import { type BoundInputs, ephemeralManifest, renderElements, streamElements } from "../src/sdk/index.ts";
import { createSurfaceCore } from "../src/surface/core.ts";
import { budget, metric } from "./metrics.ts";

// A streamed surface end to end (plan 046 Task 7, LF-36). The document is `streamLoopDocument(rows)`: a stack
// holding a title text and a stack of `rows` text rows, `rows + 3` nodes, the shape of the request's
// reproduction and of plan 042's baseline. Its JSON text arrives in 4-character chunks, as fast as the host
// reads them, and runs through the loop of `docs/sdk.md` "Draw agent JSON while it streams", taken from the
// guide's own text: `streamElements`, the stream's own patch, `JSON.stringify`, then on the client `JSON.parse`,
// `validatePatched` against the tree the client accepted (the first update is a whole tree), and
// `createSurfaceCore().accept`. Client and host run in this process, and the total is their sum.
//
// The guide's clock is replaced by one counted in the text, so the figures do not depend on the host's load:
// - everyChange: every push is a new frame, so each push that reports a change is taken and sent (the worst case).
// - perFrame: one frame per 1,024 characters, about one 16 ms frame of a 64 KB/s source.
// Gates at 4,003 nodes, on the per-frame row: the total under 500 ms and the bytes sent under 1.5 times the
// document's (plan 050 Task 8: the new children of a frame go in one multi-node insert). The every-change row is gated
// under 500 ms of CPU (plan 057 Task 10, confirmed by the owner): plan 057 Task 9a took the per-child identity passes
// over the growing list out of `validatePatched` and the surface core (they start after the in-place prefix the
// application records). Each of its 4,002 updates still copies the list's children and the contexts drawn for them,
// which an immutable tree needs, so its total still grows with the square of the document, and a heavily loaded host
// inflates its CPU time past the gate. The 1,003-node rows show the growth.
//
// boundPerFrame (plan 054 Task 7): the same tree from a data-bound document, whose rows come from `data`
// through one `$each` node, so the text is small and the rows are drawn when that node closes. It runs the
// per-frame clock through the same loop with `bound` passed to `streamElements`, ends on the same tree, and is
// gated at 4,003 nodes under the same 500 ms. Its bytes ratio is recorded only: the rows were never in the text.
//
// referencePerFrame and fragmentPerFrame (plan 054 Task 9): the same rows, on the per-frame clock, gated at
// 4,003 nodes under the same 500 ms and 1.5× bytes. In the reference document every row names a node in a
// `describedBy` reference: an even row names the anchored odd row after it, so it is held until that row closes,
// and an odd row names the title, drawn long before. In the fragment document the rows sit in keyed fragments of
// ten, each row drawn as it closes.
const CHUNK = 4;
const FRAME_CHARS = 1_024;
const BUDGET_MS = 500;
const BYTES_BUDGET = 1.5;
const GATED = 4_003;

const arg = (name: string) => {
  const at = Bun.argv.indexOf(name);
  return at >= 0 ? Number(Bun.argv[at + 1]) : undefined;
};
const RUNS = arg("--runs") ?? 5;
const sizes = arg("--rows") ? [arg("--rows") as number] : [1_000, 4_000];

const catalog = rawCatalog as unknown as Catalog;
const loop = await guideStreamLoop();

const boundValidator = compileValidator({
  catalog,
  capabilities: {
    format: "liveframe-capabilities/1",
    sources: {
      "session.rows": {
        description: "The session's rows.",
        params: obj({}),
        result: arr(obj({ key: str({ maxLength: 16 }), text: str({ maxLength: 32 }) }), { maxItems: 10_000 }),
      },
    },
    actions: {},
  },
  manifest: ephemeralManifest({
    catalogId: catalog.catalogId,
    actions: [],
    sources: { rows: { source: "session.rows", params: {} } },
  }),
});
/** `streamLoopDocument`'s tree, with its rows read from `data.rows`. */
const boundDocument = {
  kind: "stack",
  props: { label: "Session" },
  children: [
    { kind: "text", key: "title", props: { text: "Agent session" } },
    {
      kind: "stack",
      key: "rows",
      props: {},
      children: [
        {
          kind: "text",
          $each: { in: { $path: "data.rows" }, as: "row", key: { $path: "row.key" } },
          props: { text: { $path: "row.text" } },
        },
      ],
    },
  ],
};
const boundRows = (size: number): BoundInputs => ({
  data: { rows: Array.from({ length: size }, (_, i) => ({ key: `r${i}`, text: `Row ${i}` })) },
});

/** The catalog with a `describedBy` reference prop on `text`, for the reference document. */
const refCatalog = {
  ...catalog,
  definitions: catalog.definitions.map((d) =>
    d.kind === "text"
      ? {
          ...d,
          refProps: ["describedBy"],
          props: { ...d.props, properties: { ...d.props.properties, describedBy: str({ maxLength: 1024 }) } },
        }
      : d,
  ),
} as Catalog;
const refValidator = compileValidator({
  catalog: refCatalog,
  capabilities: { format: "liveframe-capabilities/1", sources: {}, actions: {} },
  manifest: ephemeralManifest({ catalogId: catalog.catalogId, actions: [] }),
});
/** `streamLoopDocument`'s shape with a reference on every row: forward to the next row, or back to the title. */
const referenceDocument = (size: number) => ({
  kind: "stack",
  props: { label: "Session" },
  children: [
    { kind: "text", key: "title", $anchor: "title", props: { text: "Agent session" } },
    {
      kind: "stack",
      key: "rows",
      props: {},
      children: Array.from({ length: size }, (_, i) => ({
        kind: "text",
        key: `r${i}`,
        ...(i % 2 ? { $anchor: `r${i}` } : {}),
        props: { text: `Row ${i}`, describedBy: { $ref: i % 2 === 0 && i + 1 < size ? `r${i + 1}` : "title" } },
      })),
    },
  ],
});
/** `streamLoopDocument`'s rows in keyed fragments of ten. */
const fragmentDocument = (size: number) => ({
  kind: "stack",
  props: { label: "Session" },
  children: [
    { kind: "text", key: "title", props: { text: "Agent session" } },
    {
      kind: "stack",
      key: "rows",
      props: {},
      children: Array.from({ length: Math.ceil(size / 10) }, (_, g) => ({
        kind: "fragment",
        key: `g${g}`,
        children: Array.from({ length: Math.min(10, size - g * 10) }, (_, k) => ({
          kind: "text",
          key: `r${g * 10 + k}`,
          props: { text: `Row ${g * 10 + k}` },
        })),
      })),
    },
  ],
});

type Run = { ms: number; cpuMs: number; clientMs: number; updates: number; bytes: number; final: UiTree };

/** One stream of `chunks` through the guide's loop; `frameOf(chars)` is the frame the text read so far ends in. */
async function run(
  chunks: readonly string[],
  frameOf: (chars: number) => number,
  bound?: BoundInputs,
  references = false,
): Promise<Run> {
  const validator = bound ? boundValidator : references ? refValidator : streamLoopValidator;
  const stream = bound
    ? (options: Parameters<typeof streamElements>[0]) => streamElements({ ...options, bound })
    : streamElements;
  const core = createSurfaceCore({ catalog: references ? refCatalog : catalog, validator, onIntent: () => undefined });
  let client: UiTree | undefined;
  let clientMs = 0;
  let updates = 0;
  let bytes = 0;
  let chars = 0;
  const send = (message: { tree?: unknown; patch?: unknown }) => {
    const text = JSON.stringify(message);
    const start = performance.now();
    const arrived = JSON.parse(text) as { tree?: UiTree; patch?: unknown };
    let next = arrived.tree;
    if (!next) {
      assert(client, "a patch arrived before a tree");
      const patched = validatePatched(client, arrived.patch, validator);
      assert(patched.ok, "the client must accept every patch");
      next = patched.value;
    }
    assert(core.accept(next).ok, "the core must accept every update");
    client = next;
    clientMs += performance.now() - start;
    updates++;
    bytes += text.length;
  };
  async function* llm() {
    for (const chunk of chunks) {
      chars += chunk.length;
      yield chunk;
    }
  }
  // A frame is 1,000 clock units, so any `FRAME_MS` up to that fires once per frame.
  const now = () => frameOf(chars) * 1_000;
  const cpu = process.cpuUsage();
  const start = performance.now();
  await loop(validator, llm(), send, now, stream);
  const ms = performance.now() - start;
  const used = process.cpuUsage(cpu);
  assert(client, "the loop must send the tree");
  return { ms, cpuMs: (used.user + used.system) / 1_000, clientMs, updates, bytes, final: client };
}

const mid = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] as number;
const rows = [
  ["everyChange", (chars: number) => chars / CHUNK],
  ["perFrame", (chars: number) => Math.floor(chars / FRAME_CHARS)],
] as const;

console.log(`Bun ${Bun.version}; ${platform()} ${release()}; ${cpus()[0]?.model}; load ${loadavg().join(", ")}`);
const warm = chunksOf(JSON.stringify(streamLoopDocument(50)), CHUNK);
for (const size of sizes) {
  const nodes = size + 3;
  const text = JSON.stringify(streamLoopDocument(size));
  const chunks = chunksOf(text, CHUNK);
  const whole = renderElements(JSON.parse(text), { validator: streamLoopValidator, surfaceId: "chat-42", revision: 0 });
  assert(whole.ok, "the document must render");
  for (const [name, frameOf] of rows) {
    await run(warm, frameOf);
    const runs: Run[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await run(chunks, frameOf));
    // The gated path is the validated one: the client ends on the tree `renderElements` gives the whole text.
    for (const { final } of runs) assert.deepEqual(final.root, whole.value.root, "the client must end on the document");
    const ms = mid(runs.map((r) => r.ms));
    const cpuMs = mid(runs.map((r) => r.cpuMs));
    const clientMs = mid(runs.map((r) => r.clientMs));
    const { updates, bytes } = runs[0] as Run;
    const ratio = bytes / text.length;
    const key = `streamE2e.${nodes}.${name}`;
    metric(`${key}.ms`, ms);
    metric(`${key}.cpuMs`, cpuMs);
    metric(`${key}.clientMs`, clientMs);
    metric(`${key}.updates`, updates);
    metric(`${key}.patchBytesRatio`, ratio);
    console.log(
      `streamE2e ${name}, ${nodes} nodes (${text.length} chars, ${chunks.length} chunks): median of ${RUNS} ` +
        `${ms.toFixed(1)} ms (CPU ${cpuMs.toFixed(1)}, client ${clientMs.toFixed(1)}); ${updates} updates; ` +
        `sent ${ratio.toFixed(2)}× the document`,
    );
    if (nodes !== GATED) continue;
    if (name === "everyChange") {
      budget(
        cpuMs < BUDGET_MS,
        `streamE2e everyChange at ${nodes} nodes: ${cpuMs.toFixed(1)} ms CPU exceeds ${BUDGET_MS} ms`,
        "cpu",
      );
      continue;
    }
    budget(ms < BUDGET_MS, `streamE2e perFrame at ${nodes} nodes: ${ms.toFixed(1)} ms exceeds ${BUDGET_MS} ms`, "wall");
    budget(ratio < BYTES_BUDGET, `streamE2e perFrame bytes ${ratio.toFixed(2)}× exceed ${BYTES_BUDGET}×`, "count");
  }
  const boundText = JSON.stringify(boundDocument);
  const boundChunks = chunksOf(boundText, CHUNK);
  const inputs = boundRows(size);
  const perFrame = (chars: number) => Math.floor(chars / FRAME_CHARS);
  await run(boundChunks, perFrame, boundRows(50));
  const runs: Run[] = [];
  for (let i = 0; i < RUNS; i++) runs.push(await run(boundChunks, perFrame, inputs));
  for (const { final } of runs)
    assert.deepEqual(final.root, whole.value.root, "the bound client must end on the same tree");
  const ms = mid(runs.map((r) => r.ms));
  const { updates } = runs[0] as Run;
  const key = `streamE2e.${nodes}.boundPerFrame`;
  metric(`${key}.ms`, ms);
  metric(`${key}.cpuMs`, mid(runs.map((r) => r.cpuMs)));
  metric(`${key}.clientMs`, mid(runs.map((r) => r.clientMs)));
  metric(`${key}.updates`, updates);
  console.log(
    `streamE2e boundPerFrame, ${nodes} nodes (${boundText.length} chars): median of ${RUNS} ${ms.toFixed(1)} ms; ${updates} updates`,
  );
  if (nodes === GATED)
    budget(
      ms < BUDGET_MS,
      `streamE2e boundPerFrame at ${nodes} nodes: ${ms.toFixed(1)} ms exceeds ${BUDGET_MS} ms`,
      "wall",
    );
  for (const [name, document, references] of [
    ["referencePerFrame", referenceDocument(size), true],
    ["fragmentPerFrame", fragmentDocument(size), false],
  ] as const) {
    const docText = JSON.stringify(document);
    const docChunks = chunksOf(docText, CHUNK);
    const validator = references ? refValidator : streamLoopValidator;
    const expected = renderElements(document, { validator, surfaceId: "chat-42", revision: 0 });
    assert(expected.ok, `the ${name} document must render`);
    const docRuns: Run[] = [];
    for (let i = 0; i < RUNS; i++) docRuns.push(await run(docChunks, perFrame, undefined, references));
    for (const { final } of docRuns)
      assert.deepEqual(final.root, expected.value.root, `${name} must end on the document`);
    const docMs = mid(docRuns.map((r) => r.ms));
    const { updates: docUpdates, bytes } = docRuns[0] as Run;
    const ratio = bytes / docText.length;
    const docKey = `streamE2e.${nodes}.${name}`;
    metric(`${docKey}.ms`, docMs);
    metric(`${docKey}.cpuMs`, mid(docRuns.map((r) => r.cpuMs)));
    metric(`${docKey}.updates`, docUpdates);
    metric(`${docKey}.patchBytesRatio`, ratio);
    console.log(
      `streamE2e ${name}, ${nodes} nodes (${docText.length} chars): median of ${RUNS} ${docMs.toFixed(1)} ms; ` +
        `${docUpdates} updates; sent ${ratio.toFixed(2)}× the document`,
    );
    if (nodes !== GATED) continue;
    budget(
      docMs < BUDGET_MS,
      `streamE2e ${name} at ${nodes} nodes: ${docMs.toFixed(1)} ms exceeds ${BUDGET_MS} ms`,
      "wall",
    );
    budget(ratio < BYTES_BUDGET, `streamE2e ${name} bytes ${ratio.toFixed(2)}× exceed ${BYTES_BUDGET}×`, "count");
  }
}

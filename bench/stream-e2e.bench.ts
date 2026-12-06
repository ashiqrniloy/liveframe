import { strict as assert } from "node:assert";
import { cpus, loadavg, platform, release } from "node:os";
import rawCatalog from "../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import {
  chunksOf,
  guideStreamLoop,
  streamLoopDocument,
  streamLoopValidator,
} from "../src/__tests__/fixtures/stream-loop.ts";
import { type Catalog, type UiTree, validatePatched } from "../src/index.ts";
import { renderElements, streamElements } from "../src/sdk/index.ts";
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
// document's (plan 050 Task 8: the new children of a frame go in one multi-node insert). The every-change row is recorded,
// not gated: each of its 4,002 updates still costs work that grows with the tree (the carried id index and id
// set are copied, and the growing list's children are compared by identity), so its total grows with the square
// of the document; plan 050 owns that cost. The 1,003-node rows show the growth.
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
const validator = streamLoopValidator;
const loop = await guideStreamLoop();

type Run = { ms: number; cpuMs: number; clientMs: number; updates: number; bytes: number; final: UiTree };

/** One stream of `chunks` through the guide's loop; `frameOf(chars)` is the frame the text read so far ends in. */
async function run(chunks: readonly string[], frameOf: (chars: number) => number): Promise<Run> {
  const core = createSurfaceCore({ catalog, validator, onIntent: () => undefined });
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
  await loop(validator, llm(), send, now, streamElements);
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
  const whole = renderElements(JSON.parse(text), { validator, surfaceId: "chat-42", revision: 0 });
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
    if (nodes !== GATED || name !== "perFrame") continue;
    budget(ms < BUDGET_MS, `streamE2e perFrame at ${nodes} nodes: ${ms.toFixed(1)} ms exceeds ${BUDGET_MS} ms`, "wall");
    budget(ratio < BYTES_BUDGET, `streamE2e perFrame bytes ${ratio.toFixed(2)}× exceed ${BYTES_BUDGET}×`, "count");
  }
}

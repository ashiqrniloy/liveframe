import { expect, test } from "bun:test";
import { applyPatch, type Catalog, type UiTree, validatePatched } from "@arnilo/liveframe";
import { render, renderElements, streamElements } from "@arnilo/liveframe/sdk";
import { createSurfaceCore } from "@arnilo/liveframe/surface";
import catalog from "./fixtures/proof/catalog.json" with { type: "json" };
import { Claim, inputs, result, validator } from "./fixtures/sdk-guide.tsx";
import { chunksOf, guideStreamLoop, streamLoopDocument, streamLoopValidator } from "./fixtures/stream-loop.ts";

test("sdk_guide_example_matches_documentation_and_renders", async () => {
  const source = await Bun.file(new URL("./fixtures/sdk-guide.tsx", import.meta.url)).text();
  const example = source
    .replaceAll("./proof/agent-home.manifest.json", "./manifest.json")
    .replaceAll("./proof/capabilities.json", "./capabilities.json")
    .replaceAll("./proof/catalog.json", "./catalog.json")
    .replaceAll("./widgets/ui.gen.ts", "./ui.gen.ts");
  const guide = await Bun.file(new URL("../../docs/sdk.md", import.meta.url)).text();
  expect(guide).toContain(`\`\`\`tsx\n${example}\`\`\``);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("guide example failed");
  expect(validator.validateTree(result.value).ok).toBe(true);
  expect(result.value.root.children?.map((node) => node.id)).toEqual(["root/text", "root/select", "root/claim"]);
  expect(result.value.root.children?.[1]?.events?.onPress).toEqual({ type: "setState", key: "selected", value: "t1" });
  expect(result.value.root.children?.[2]?.events?.onPress).toEqual({
    type: "action",
    name: "tasks.claim",
    args: { id: "t1" },
  });
  const repeated = render(Claim, inputs, { validator, surfaceId: "home", revision: 1 });
  expect(repeated).toEqual(result);
});

// Plan 042 Task 4 (LF-36): the streaming loop in "Draw agent JSON while it streams", run as written.
const FRAME_MS = 16;
const PUSHES_PER_FRAME = 50;
type Sent = { readonly at: number; readonly message: { tree?: UiTree; patch?: unknown } };

/** Runs the guide's loop over `chunks`; the clock moves one frame every `PUSHES_PER_FRAME` chunks. */
async function runLoop(chunks: readonly string[]) {
  const loop = await guideStreamLoop();
  let pulled = 0;
  const sent: Sent[] = [];
  async function* llm() {
    for (const chunk of chunks) {
      pulled++;
      yield chunk;
    }
  }
  const now = () => Math.floor(pulled / PUSHES_PER_FRAME) * FRAME_MS;
  const send = (message: Sent["message"]) => sent.push({ at: pulled, message });
  await loop(streamLoopValidator, llm(), send as (message: unknown) => void, now, streamElements);
  return { sent, frames: Math.floor(pulled / PUSHES_PER_FRAME) };
}

const loopText = JSON.stringify(streamLoopDocument(1_000));
const loopChunks = chunksOf(loopText, 4);

test("stream_guide_loop_sends_at_most_one_update_per_frame", async () => {
  const { sent, frames } = await runLoop(loopChunks);
  let trees = 0;
  const stream = streamElements({ validator: streamLoopValidator, surfaceId: "chat-42" });
  for (const chunk of loopChunks) {
    stream.push(chunk);
    if (stream.take()) trees++;
  }
  expect(trees).toBeGreaterThan(1_000);
  expect(sent.length).toBeGreaterThan(2);
  expect(sent.length).toBeLessThanOrEqual(frames + 2);
  expect(sent.length).toBeLessThan(trees / 3);
});

test("stream_guide_loop_reaches_the_tree_render_elements_gives", async () => {
  const { sent } = await runLoop(loopChunks);
  let client: UiTree | undefined;
  for (const { message } of sent) {
    if (message.tree) client = message.tree;
    else {
      if (!client) throw new Error("A patch arrived before a tree");
      const applied = applyPatch(client, message.patch);
      if (!applied.ok) throw new Error(JSON.stringify(applied.errors));
      client = applied.value;
    }
    expect(streamLoopValidator.validateTree(client).ok).toBe(true);
  }
  const patches = sent.filter(({ message }) => message.patch).length;
  expect(patches).toBeGreaterThan(0);
  const whole = renderElements(JSON.parse(loopText), {
    validator: streamLoopValidator,
    surfaceId: "chat-42",
    revision: 0,
  });
  if (!whole.ok || !client) throw new Error("The document must render");
  expect(client.root).toEqual(whole.value.root);
  // The final tree is taken after `end()` and sent as a patch, not whole.
  expect(sent.at(-1)?.message.patch).toBeDefined();
});

// Plan 046 Task 7: the loop `bench/stream-e2e.bench.ts` gates, with the client of that bench: `validatePatched`
// against the tree the client accepted, then the surface core.
test("sdk_guide_stream_loop_runs", async () => {
  const { sent } = await runLoop(loopChunks);
  const core = createSurfaceCore({
    catalog: catalog as unknown as Catalog,
    validator: streamLoopValidator,
    onIntent: () => {},
  });
  let client: UiTree | undefined;
  for (const { message } of sent) {
    const arrived = JSON.parse(JSON.stringify(message)) as Sent["message"];
    let next = arrived.tree;
    if (!next) {
      if (!client) throw new Error("A patch arrived before a tree");
      const patched = validatePatched(client, arrived.patch, streamLoopValidator);
      if (!patched.ok) throw new Error(JSON.stringify(patched.errors));
      next = patched.value;
    }
    expect(core.accept(next).ok).toBe(true);
    client = next;
  }
  const whole = renderElements(JSON.parse(loopText), {
    validator: streamLoopValidator,
    surfaceId: "chat-42",
    revision: 0,
  });
  if (!whole.ok || !client) throw new Error("The document must render");
  expect(client.root).toEqual(whole.value.root);
  expect(core.snapshot().tree).toBe(client);
});

test("stream_guide_loop_sends_nothing_after_a_failure", async () => {
  const cut = loopText.indexOf('"key":"r600"');
  const broken = chunksOf(`${loopText.slice(0, cut)}]]${loopText.slice(cut)}`, 4);
  const stream = streamElements({ validator: streamLoopValidator, surfaceId: "chat-42" });
  const failedAt = broken.findIndex((chunk) => !stream.push(chunk).ok) + 1;
  expect(failedAt).toBeGreaterThan(0);
  const { sent } = await runLoop(broken);
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.every(({ at }) => at < failedAt)).toBe(true);
});

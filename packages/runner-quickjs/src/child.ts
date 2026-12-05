// The child process entry: it holds the QuickJS wasm module and renders what its parent sends.
// Run only by `quickjsRunner()`; the parent owns the channel, the deadline and `SIGKILL`.
import { fileURLToPath } from "node:url";
import { type BatchRequest, type ChildMessage, MAX_CONFIGS, type RenderRequest } from "./protocol.ts";
import { createEngine } from "./runtime.ts";

const send = (message: ChildMessage): void => {
  process.send?.(message);
};

const wasm = await WebAssembly.compile(
  await Bun.file(fileURLToPath(import.meta.resolve("@jitl/quickjs-wasmfile-release-sync/wasm"))).arrayBuffer(),
);
const kit = await Bun.file(fileURLToPath(import.meta.resolve("@arnilo/liveframe/runner-kit.bundle.js"))).text();
const engine = createEngine(wasm, kit, { maxRuntimes: Number(Bun.argv[2]) || 16 });

process.on("disconnect", () => process.exit(0));
/** Configurations by the host's key, least recently used first. */
const configs = new Map<number, string>();

/** The render's configuration: the one it carries, kept under its key, or the one its key names. */
function configOf(request: RenderRequest): string | undefined {
  const { configKey: key, config } = request;
  if (key === undefined) return config;
  const text = config ?? configs.get(key);
  if (text === undefined) return undefined;
  configs.delete(key);
  configs.set(key, text);
  if (configs.size > MAX_CONFIGS) configs.delete(configs.keys().next().value as number);
  return text;
}

async function answer(request: RenderRequest): Promise<void> {
  const config = configOf(request);
  if (config === undefined) send({ type: "config-unknown", id: request.id });
  else send({ type: "result", id: request.id, ...(await engine.render({ ...request, config })) });
}

process.on("message", async (message) => {
  const request = message as RenderRequest | BatchRequest;
  if (request.type === "render") await answer(request);
  else if (request.type === "batch") for (const job of request.jobs) await answer(job);
});
send({ type: "ready" });

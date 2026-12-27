// A client of the surface bundle in QuickJS, as a program without a browser would embed it: no host API, JSON text in
// and out, and every value parsed inside the engine. The client's file is ordinary TypeScript that imports the public
// subpaths, so the same file also runs in Bun and the two can be compared.
import { fileURLToPath } from "node:url";
import releaseSyncModule from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant, type QuickJSContext, type QuickJSRuntime } from "quickjs-emscripten-core";

const releaseSync = releaseSyncModule as unknown as Extract<
  Parameters<typeof newQuickJSWASMModuleFromVariant>[0],
  { type: "sync" }
>;
const bundlePath = fileURLToPath(import.meta.resolve("@arnilo/liveframe/surface.bundle.js"));

/** What a client exports: calls that take one JSON value and return one. */
export type Client = Readonly<Record<string, (value: never) => unknown>>;
export type SurfaceEngine = {
  call(name: string, value?: unknown): unknown;
  /** Calls with text that need not be JSON. */
  callText(name: string, text: string): unknown;
  /** Runs what promises left to do; the engine never does it by itself. */
  runJobs(): void;
  /** What the engine still holds after a collection. */
  usedBytes(): number;
  readonly runtime: QuickJSRuntime;
  readonly context: QuickJSContext;
  close(): void;
};

/** Larger, and deeply nested text can overflow the host stack in unoptimized wasm frames before QuickJS stops it. */
const stackBytes = 64 << 10;

export async function openEngine(clientFile: string, prelude = ""): Promise<SurfaceEngine> {
  const quickjs = await newQuickJSWASMModuleFromVariant(releaseSync);
  const runtime = quickjs.newRuntime();
  runtime.setMaxStackSize(stackBytes);
  const sources: Record<string, string> = {
    "@arnilo/liveframe": await Bun.file(bundlePath).text(),
    // One module, two names: a second copy of the bundle would not know the first one's validators.
    "@arnilo/liveframe/surface": 'export * from "@arnilo/liveframe";',
    client: new Bun.Transpiler({ loader: "ts" }).transformSync(await Bun.file(clientFile).text()),
  };
  runtime.setModuleLoader((name) => sources[name] ?? { error: new Error(`No module: ${name}`) });
  const context = runtime.newContext();
  const evaluate = (code: string, type: "global" | "module") =>
    context.unwrapResult(context.evalCode(code, "host.js", { type })).dispose();
  evaluate(prelude, "global");
  evaluate(
    `import { client } from "client";
     globalThis.call = (name, text) => JSON.stringify(client[name](text === undefined ? undefined : JSON.parse(text)) ?? null);`,
    "module",
  );
  const callText = (name: string, text?: string) => {
    const call = context.getProp(context.global, "call");
    const handles = [name, ...(text === undefined ? [] : [text])].map((each) => context.newString(each));
    const result = context.callFunction(call, context.undefined, ...handles);
    for (const handle of [...handles, call]) handle.dispose();
    const answer = context.unwrapResult(result);
    const json = context.getString(answer);
    answer.dispose();
    return JSON.parse(json) as unknown;
  };
  return {
    call: (name, value) => callText(name, value === undefined ? undefined : JSON.stringify(value)),
    callText,
    runJobs: () => void runtime.executePendingJobs(),
    usedBytes() {
      // Enough garbage that the engine collects: it frees cycles only then.
      evaluate("for (let i = 0; i < 300_000; i++) { const cycle = {}; cycle.self = cycle; }", "global");
      const usage = runtime.computeMemoryUsage();
      const { memory_used_size } = context.dump(usage) as { memory_used_size: number };
      usage.dispose();
      return memory_used_size;
    },
    runtime,
    context,
    close() {
      context.dispose();
      runtime.dispose();
    },
  };
}

/** The same client in Bun, called the same way. */
export const inBun = (client: Client) => (name: string, value?: unknown) =>
  JSON.parse(
    JSON.stringify(
      client[name]?.((value === undefined ? undefined : JSON.parse(JSON.stringify(value))) as never) ?? null,
    ),
  ) as unknown;

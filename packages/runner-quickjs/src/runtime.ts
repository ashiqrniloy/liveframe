import releaseSyncModule from "@jitl/quickjs-wasmfile-release-sync";
import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
  type QuickJSContext,
  type QuickJSRuntime,
  shouldInterruptAfterDeadline,
} from "quickjs-emscripten-core";
import { type EngineFailure, type Limits, limitOf } from "./protocol.ts";

/** The package types describe its CommonJS build; Bun loads the ESM build, whose default export is the variant. */
const releaseSync = releaseSyncModule as unknown as Extract<
  Parameters<typeof newQuickJSWASMModuleFromVariant>[0],
  { type: "sync" }
>;

/** What one render needs inside the sandbox; the host linked `code` and the libraries already. */
export type Job = {
  readonly code: string;
  readonly libraries: Readonly<Record<string, string>>;
  readonly config: string;
  readonly request: string;
  readonly limits: Limits;
  /** Keep the runtime under this key for the next render (`reuse: "package"`). */
  readonly key?: string;
};

/** `exhausted`: the render answered, but its memory was full, so a failure it holds may be the memory limit's. */
export type Outcome = { readonly json: string; readonly exhausted?: true } | EngineFailure;

/**
 * The entry module: it holds the render function in the sandbox's own global. It is the only code that
 * touches the request, as JSON strings in and one out; nothing of the host is exposed to the realm.
 * `config` (`{ catalog, capabilities }`) is parsed only when its text changes, keeping those objects'
 * identities stable in a kept runtime so `runner-kit`'s validator cache hits.
 */
const entry = `import { renderModule } from "liveframe:kit";
import widget from "liveframe:pkg";
let lastConfig, parsed;
globalThis.__render = (config, text) => {
  if (config !== lastConfig) {
    parsed = JSON.parse(config);
    lastConfig = config;
  }
  const request = JSON.parse(text);
  // QuickJS reports native limits as InternalError text. The host classifies it before returning a result.
  return JSON.stringify(renderModule(widget, request.inputs, { ...parsed, ...request.options, debug: true }));
};`;

const PAGE_BYTES = 65536;
/** The least memory the wasm module starts with: 16 MiB. */
const MIN_PAGES = 256;
const OUT_OF_MEMORY: EngineFailure = { error: "out of memory" };

/**
 * One runtime's own memory, which cannot grow past `memoryBytes`. QuickJS's own limit does not count the size of
 * an allocation, so this maximum is the real bound. Never share one between instances: they would overwrite each other.
 */
function cappedMemory(memoryBytes: number): { memory: WebAssembly.Memory; exhausted(): boolean } {
  const maximum = Math.max(MIN_PAGES, Math.ceil(memoryBytes / PAGE_BYTES));
  const memory = new WebAssembly.Memory({ initial: MIN_PAGES, maximum });
  let refused = false;
  // The engine grows its memory through this object. It asks again for less, so only the last answer counts.
  memory.grow = (pages) => {
    refused = true;
    const before = WebAssembly.Memory.prototype.grow.call(memory, pages);
    refused = false;
    return before;
  };
  return { memory, exhausted: () => refused };
}

/** One QuickJS runtime in its own wasm instance, with the package loaded. */
type Sandbox = {
  readonly runtime: QuickJSRuntime;
  readonly context: QuickJSContext;
  /** The last growth of the memory was refused: there is no room left. */
  readonly exhausted: () => boolean;
};

export type Engine = {
  render(job: Job): Promise<Outcome>;
  /** Runtimes kept for `reuse: "package"`. */
  kept(): number;
  /** Instances dropped because the engine threw to the host; a leaked handle shows up here. */
  tainted(): number;
  close(): void;
};

/**
 * The QuickJS side of the runner. `wasm` is compiled once and shared; every sandbox gets its own
 * instance of it, so no heap is shared between renders. `kit` is the runner-kit bundle's text.
 *
 * Rules: `executePendingJobs()` is never called, so a hostile microtask
 * loop never runs and a package whose top-level `await` does not settle is a failed render; a
 * sandbox whose engine throws to the host, `dispose()` included, is dropped and never reused; nor is one
 * whose memory is full.
 */
export function createEngine(wasm: WebAssembly.Module, kit: string, options: { maxRuntimes?: number } = {}): Engine {
  const maxRuntimes = options.maxRuntimes ?? 16;
  /** Kept sandboxes, least recently used first. */
  const kept = new Map<string, Sandbox>();
  let taintedCount = 0;

  function drop(sandbox: Sandbox): void {
    try {
      sandbox.context.dispose();
      sandbox.runtime.dispose();
    } catch {
      taintedCount++;
    }
  }

  async function open(job: Job): Promise<Sandbox | EngineFailure> {
    const { memory, exhausted } = cappedMemory(job.limits.memoryBytes);
    const quickjs = await newQuickJSWASMModuleFromVariant(
      newVariant(releaseSync, { wasmModule: wasm, wasmMemory: memory }),
    );
    const runtime = quickjs.newRuntime();
    runtime.setMemoryLimit(job.limits.memoryBytes);
    runtime.setMaxStackSize(job.limits.stackBytes);
    const sources: Record<string, string> = { ...job.libraries, "liveframe:kit": kit, "liveframe:pkg": job.code };
    runtime.setModuleLoader((name) => sources[name] ?? { error: new Error("module not found") });
    const context = runtime.newContext();
    const sandbox = { runtime, context, exhausted };
    try {
      runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + job.limits.timeoutMs));
      const loaded = context.evalCode(entry, "entry.js", { type: "module" });
      if (loaded.error) {
        const failure = stopped(sandbox, describe(context, loaded.error));
        drop(sandbox);
        return failure;
      }
      loaded.value.dispose();
      if (exhausted()) {
        drop(sandbox);
        return OUT_OF_MEMORY;
      }
      const render = context.getProp(context.global, "__render");
      const ready = context.typeof(render) === "function";
      render.dispose();
      if (!ready) {
        drop(sandbox);
        return { error: "The package did not finish loading: top-level await is not supported" };
      }
      return sandbox;
    } catch (error) {
      taintedCount++;
      return stopped(sandbox, { error: `QuickJS failed: ${describeHost(error)}` });
    }
  }

  function call(sandbox: Sandbox, job: Job): Outcome {
    const { runtime, context } = sandbox;
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + job.limits.timeoutMs));
    const render = context.getProp(context.global, "__render");
    const config = context.newString(job.config);
    const text = context.newString(job.request);
    // `newString` does not check its allocation and writes over the engine when it failed: never run this instance.
    if (sandbox.exhausted()) throw new Error("out of memory");
    const result = context.callFunction(render, context.undefined, config, text);
    text.dispose();
    config.dispose();
    render.dispose();
    if (result.error) return stopped(sandbox, describe(context, result.error));
    const value = result.value;
    const json = context.typeof(value) === "string" ? context.getString(value) : undefined;
    value.dispose();
    if (json === undefined) return stopped(sandbox, { error: "The render function did not return a string" });
    return sandbox.exhausted() ? { json, exhausted: true } : { json };
  }

  return {
    async render(job) {
      let sandbox = job.key === undefined ? undefined : kept.get(job.key);
      if (sandbox && job.key !== undefined) {
        kept.delete(job.key);
        kept.set(job.key, sandbox);
      }
      if (!sandbox) {
        const opened = await open(job);
        if ("error" in opened) return opened;
        sandbox = opened;
        if (job.key !== undefined) {
          kept.set(job.key, sandbox);
          const oldest = kept.entries().next();
          if (kept.size > maxRuntimes && !oldest.done) {
            kept.delete(oldest.value[0]);
            drop(oldest.value[1]);
          }
        }
      }
      let outcome: Outcome;
      try {
        outcome = call(sandbox, job);
      } catch (error) {
        taintedCount++;
        outcome = stopped(sandbox, { error: `QuickJS failed: ${describeHost(error)}` });
        if (job.key !== undefined) kept.delete(job.key);
        // The instance threw to the host: it is not disposed again and never reused.
        return outcome;
      }
      // A kept runtime is only reused after a clean render: a stopped or failed one may hold half-built state, and
      // one whose memory is full has no room for the next render.
      if ("error" in outcome || outcome.exhausted || job.key === undefined) {
        if (job.key !== undefined) kept.delete(job.key);
        drop(sandbox);
      }
      return outcome;
    },
    kept: () => kept.size,
    tainted: () => taintedCount,
    close() {
      for (const sandbox of kept.values()) drop(sandbox);
      kept.clear();
    },
  };
}

/** A failure that names no limit, while the memory is full, is the memory limit's: a full engine throws `null` or traps. */
function stopped(sandbox: Sandbox, failure: EngineFailure): EngineFailure {
  return sandbox.exhausted() && limitOf(failure.error) === undefined ? OUT_OF_MEMORY : failure;
}

/** Classify sandbox text separately from host diagnostics and dispose the engine handle. */
function describe(context: QuickJSContext, handle: Parameters<QuickJSContext["dump"]>[0]): EngineFailure {
  const error = context.dump(handle) as
    | { name?: unknown; message?: unknown }
    | string
    | number
    | boolean
    | null
    | undefined;
  handle.dispose();
  const name = typeof error === "object" && error !== null ? error.name : undefined;
  const message = typeof error === "object" && error !== null ? error.message : String(error);
  return {
    error: typeof message === "string" ? message.slice(0, 1000) : "Render failed",
    thrownName: typeof name === "string" ? name.slice(0, 32) : "a non-Error value",
  };
}

function describeHost(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}

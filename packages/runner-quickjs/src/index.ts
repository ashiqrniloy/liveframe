import { fileURLToPath } from "node:url";
import type { Result, UiTree } from "@arnilo/liveframe";
import type { WidgetPackage } from "@arnilo/liveframe/pack";
import type { RenderJob, Runner, RunnerOptions } from "@arnilo/liveframe/preview";
import { renderTemplatePackage } from "@arnilo/liveframe/runner-kit";
import { collect, hashMatches, prepare } from "./load.ts";
import type { BatchRequest, ChildMessage, EngineFailure, Limits, RenderRequest } from "./protocol.ts";
import { accept, engineFailure, failed } from "./result.ts";

export type QuickJsRunnerOptions = {
  /**
   * The most memory one runtime may use (default 64 MiB, at most 2 GiB): the engine, the Liveframe kit, the widget's
   * inputs and what the widget holds. The engine and kit take about 8 MiB, and the inputs' JSON about three times
   * its size. The engine cannot start with less than 16 MiB, so a smaller value caps its memory there and still
   * limits what QuickJS counts.
   */
  readonly memoryBytes?: number;
  /**
   * QuickJS's stack limit (default 256 KiB). QuickJS recurses on the host stack: at 1 MiB some call
   * shapes overflow it first, and the engine then aborts.
   */
  readonly stackBytes?: number;
  /** The default per-render limit in ms (default 250); a render's `options.timeoutMs` overrides it. */
  readonly timeoutMs?: number;
  /**
   * `"none"` (default): every render gets a new runtime in a new wasm instance. `"package"`: a runtime
   * per package hash is kept between renders, so module state survives. Faster; for code you trust
   * to behave but have not tested, not for hostile code.
   */
  readonly reuse?: "none" | "package";
  /** Runtimes kept with `reuse: "package"` in each child, least recently used evicted first (default 16). */
  readonly maxRuntimes?: number;
  /**
   * Child processes rendering at once (default 1, at most 32). Each has its own queue and limits, and is killed
   * and replaced on its own, so a held render stalls only the renders queued on its child.
   */
  readonly concurrency?: number;
};

/** `renderMany` sends a batch to the child in one message (spec §7.5). */
export type QuickJsRunner = Required<Runner> & { close(): void };

/** The hard kill comes this long after the soft deadline: QuickJS cannot interrupt one native call. */
const KILL_GRACE_MS = 100;
const MAX_CONCURRENCY = 32;
/** The most a 32-bit wasm module can import, and the most QuickJS is built to address. */
const MAX_MEMORY_BYTES = 2 ** 31;
const childEntry = fileURLToPath(new URL(`./child${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`, import.meta.url));

/**
 * `configs`: the configuration keys this child was sent and has not reported unknown. `runtimes`: the package
 * hashes it was sent with `reuse: "package"`, most recent last, as many as it keeps.
 */
type Child = {
  readonly proc: Bun.Subprocess;
  readonly ready: Promise<void>;
  readonly configs: Set<number>;
  readonly runtimes: Set<string>;
};
/** One child slot of the pool. `queued`: the jobs given to it and not yet answered. */
type Unit = {
  queued: number;
  readonly ready: Promise<void>;
  holds(key: string): boolean;
  render(items: readonly Ready[]): Promise<Result<UiTree>[]>;
  kill(): void;
  close(): void;
};
/** `lost`: the child died or was killed while an earlier job ran, so this one is sent again. */
type Answer =
  | { readonly json: string; readonly exhausted?: true }
  | EngineFailure
  | { readonly killed: true }
  | { readonly configUnknown: true }
  | { readonly lost: true };
type Waiting = { readonly id: number; readonly timeoutMs: number; readonly settle: (answer: Answer) => void };
/** One render's message body, its configuration and its limits. */
type Send = {
  readonly job: Omit<RenderRequest, "type" | "id" | "limits" | "config" | "configKey">;
  readonly config: Config;
  readonly limits: Limits;
};
/** A code render ready to send, and how its answer becomes a result. */
type Ready = {
  readonly send: Send;
  finish(answer: Answer | { readonly refused: string }): Result<UiTree>;
};
/** A render's configuration: its text, and the key it is kept under when the host keeps the text. */
type Config = { readonly key?: number; readonly text: string };

/** A deeply frozen object: its JSON cannot change, so its text may be kept. */
function frozenDocument(value: unknown): value is object {
  return typeof value === "object" && value !== null && deepFrozen(value);
}

function deepFrozen(value: unknown): boolean {
  if (value === null || typeof value !== "object") return true;
  if (!Object.isFrozen(value)) return false;
  for (const entry of Object.values(Object.getOwnPropertyDescriptors(value))) {
    if (!("value" in entry) || !deepFrozen(entry.value)) return false;
  }
  return true;
}

/** Marks `key` most recently used in `kept`, forgetting the oldest past `limit`. */
function keep(kept: Set<string>, key: string, limit: number): void {
  kept.delete(key);
  kept.add(key);
  if (kept.size > limit) kept.delete(kept.values().next().value as string);
}

function positive(name: string, value: number): number {
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer`);
  return value;
}

/**
 * An isolated runner: widget code runs in QuickJS (WebAssembly) inside a Bun child process this
 * runner owns. The realm holds no host API, has a memory and stack limit and a soft deadline; a render
 * that outlives the soft deadline plus 100 ms (one native call QuickJS cannot interrupt) is ended by
 * killing the child, which the next render replaces. With `concurrency` above 1 the runner owns that many
 * children and sends each render to an idle one. The host verifies the package hash and the
 * library pins before anything is loaded, and validates every tree the child returns (law 2).
 * Template packages run no author code and render on the host. `close()` kills every child.
 *
 * The child runs with the host's privileges and an empty environment; only QuickJS stands between
 * widget code and the file system and network. Wrap it in an OS sandbox for defence in depth.
 */
export async function quickjsRunner(options: QuickJsRunnerOptions = {}): Promise<QuickJsRunner> {
  const memoryBytes = positive("memoryBytes", options.memoryBytes ?? 64 << 20);
  if (memoryBytes > MAX_MEMORY_BYTES) throw new RangeError(`memoryBytes must be at most ${MAX_MEMORY_BYTES}`);
  const stackBytes = positive("stackBytes", options.stackBytes ?? 256 << 10);
  const defaultTimeoutMs = positive("timeoutMs", options.timeoutMs ?? 250);
  const maxRuntimes = positive("maxRuntimes", options.maxRuntimes ?? 16);
  const reuse = options.reuse ?? "none";

  const concurrency = positive("concurrency", options.concurrency ?? 1);
  if (concurrency > MAX_CONCURRENCY) throw new RangeError(`concurrency must be at most ${MAX_CONCURRENCY}`);
  let nextId = 1;
  let closed = false;
  /** Kept configurations by catalog, then capabilities object: deeply frozen pairs only, so the text cannot go stale. */
  const configs = new WeakMap<object, WeakMap<object, Required<Config>>>();
  let nextConfigKey = 1;

  /** Throws when the pair is not JSON. A frozen pair is serialised once per runner; any other pair per render. */
  function configOf(catalog: RunnerOptions["catalog"], capabilities: RunnerOptions["capabilities"]): Config {
    const kept = configs.get(catalog)?.get(capabilities);
    if (kept) return kept;
    const text = JSON.stringify({ catalog, capabilities });
    if (!frozenDocument(catalog) || !frozenDocument(capabilities)) return { text };
    const config = { key: nextConfigKey++, text };
    const byCapabilities = configs.get(catalog) ?? new WeakMap<object, Required<Config>>();
    configs.set(catalog, byCapabilities);
    byCapabilities.set(capabilities, config);
    return config;
  }

  /** One child slot: its child, the answers that child owes, its deadline and its own order of renders. */
  function unit(): Unit {
    let current: Child | undefined;
    /** The answers the current child owes, in the order it gives them; the first runs under the hard deadline. */
    let pending: Waiting[] = [];
    let hard: ReturnType<typeof setTimeout> | undefined;
    let chain: Promise<unknown> = Promise.resolve();

    /** Starts the hard deadline of the first owed answer: past it, the child is killed. */
    function arm(child: Child): void {
      clearTimeout(hard);
      const head = pending[0];
      if (!head) return;
      hard = setTimeout(() => {
        retire(child);
        fail({ killed: true });
      }, head.timeoutMs + KILL_GRACE_MS);
    }

    /** The child gave the first owed answer: the next job's deadline starts now. */
    function answered(child: Child, answer: Answer): void {
      pending.shift()?.settle(answer);
      arm(child);
    }

    /** The child is gone or not trusted: the first owed answer is `answer`, and every job behind it is sent again. */
    function fail(answer: Answer): void {
      clearTimeout(hard);
      const [head, ...rest] = pending;
      pending = [];
      head?.settle(answer);
      for (const waiting of rest) waiting.settle({ lost: true });
    }

    /** Kills the child and forgets it; the next render starts a new one. */
    function retire(child: Child): void {
      if (current === child) current = undefined;
      child.proc.kill("SIGKILL");
    }

    function start(): Child {
      let ready!: () => void;
      let refuse!: (error: Error) => void;
      const started = new Promise<void>((resolve, reject) => {
        ready = resolve;
        refuse = reject;
      });
      const proc: Bun.Subprocess = Bun.spawn([process.execPath, childEntry, String(maxRuntimes)], {
        env: {},
        stdio: ["ignore", "ignore", "ignore"],
        serialization: "json",
        ipc(message) {
          const reply = message as ChildMessage;
          if (current?.proc !== proc) return;
          if (reply.type === "ready") ready();
          else if ((reply.type === "result" || reply.type === "config-unknown") && pending[0]?.id === reply.id)
            answered(child, reply.type === "result" ? reply : { configUnknown: true });
          else {
            // An answer for a render nobody asked for, or out of order: the child is not trusted any more.
            retire(child);
            fail({ error: "The sandbox answered a render it was not asked for" });
          }
        },
        onExit(_, code) {
          if (current?.proc !== proc) return;
          current = undefined;
          refuse(new Error(`The QuickJS child process exited before it was ready (code ${code})`));
          fail({ error: `The QuickJS child process exited (code ${code})` });
        },
      });
      // The child never keeps the host alive; its death with the host is `disconnect` in the child
      // and, when the child is stuck in a native call, this hook.
      proc.unref();
      const child: Child = { proc, ready: started, configs: new Set(), runtimes: new Set() };
      current = child;
      return child;
    }

    /**
     * Renders on the current child in one message: a `render` for one job, a `batch` for more. A kept configuration
     * is sent only with the first job of its key that the child is not known to hold; a child that answers
     * `config-unknown` loses the key here, so asking again sends it.
     */
    async function exchange(sends: readonly Send[]): Promise<(Answer | { readonly refused: string })[]> {
      let child = current ?? start();
      try {
        await child.ready;
      } catch (error) {
        const refused = error instanceof Error ? error.message : "The QuickJS child process did not start";
        return sends.map(() => ({ refused }));
      }
      // `closed` may have been set while the child started.
      if (closed) return sends.map(() => ({ refused: "Runner closed" }));
      child = current ?? child;
      const messages = sends.map(({ job, config: { key, text }, limits }): RenderRequest => {
        const held = key !== undefined && child.configs.has(key);
        if (key !== undefined) child.configs.add(key);
        if (job.key !== undefined) keep(child.runtimes, job.key, maxRuntimes);
        return {
          type: "render",
          id: nextId++,
          ...job,
          ...(key === undefined ? {} : { configKey: key }),
          ...(held ? {} : { config: text }),
          limits,
        };
      });
      const answers = Promise.all(
        messages.map(
          ({ id, limits }) =>
            new Promise<Answer>((settle) => pending.push({ id, timeoutMs: limits.timeoutMs, settle })),
        ),
      );
      arm(child);
      child.proc.send(messages.length === 1 ? messages[0] : ({ type: "batch", jobs: messages } satisfies BatchRequest));
      const settled = await answers;
      for (const [i, answer] of settled.entries()) {
        const key = sends[i]?.config.key;
        if ("configUnknown" in answer && key !== undefined) child.configs.delete(key);
      }
      return settled;
    }

    /**
     * Sends the renders until each is answered. A job behind a killed or lost one is sent again on the replacement
     * child, and a job whose configuration the child did not hold is sent once more with it.
     */
    async function renderCode(items: readonly Ready[]): Promise<Result<UiTree>[]> {
      const results: Result<UiTree>[] = [];
      const resent = new Set<number>();
      let todo = items.map((_, i) => i);
      while (todo.length > 0) {
        if (closed) {
          for (const i of todo) results[i] = failed("render-failed", "Runner closed");
          break;
        }
        const answers = await exchange(todo.map((i) => (items[i] as Ready).send));
        const again: number[] = [];
        for (const [n, answer] of answers.entries()) {
          const i = todo[n] as number;
          if ("lost" in answer) again.push(i);
          else if ("configUnknown" in answer && !resent.has(i)) {
            resent.add(i);
            again.push(i);
          } else results[i] = (items[i] as Ready).finish(answer);
        }
        todo = again;
      }
      return results;
    }

    const self: Unit = {
      queued: 0,
      ready: start().ready,
      holds: (key) => current?.runtimes.has(key) === true,
      render(items) {
        self.queued += items.length;
        const rendered = chain.then(() => renderCode(items));
        chain = rendered.catch(() => undefined);
        return rendered.finally(() => {
          self.queued -= items.length;
        });
      },
      kill: () => current?.proc.kill("SIGKILL"),
      close() {
        if (current) retire(current);
        fail({ error: "Runner closed" });
      },
    };
    return self;
  }

  const units = Array.from({ length: concurrency }, unit);
  const killAtExit = () => {
    for (const each of units) each.kill();
  };
  process.once("exit", killAtExit);
  try {
    await Promise.all(units.map((each) => each.ready));
  } catch (error) {
    process.off("exit", killAtExit);
    for (const each of units) each.close();
    throw error;
  }

  /** A code render ready to send, or its result when it is answered without the sandbox. */
  function begin({ pkg, inputs, options: runnerOptions }: RenderJob): Result<UiTree> | Ready {
    if (closed) return failed("render-failed", "Runner closed");
    if (!hashMatches(pkg)) return failed("hash-mismatch", "Package content does not match its hash", "/hash");
    if (pkg.template !== undefined) return renderTemplate(pkg, pkg.template, inputs, runnerOptions, defaultTimeoutMs);
    const linked = prepare(pkg, runnerOptions.libraries);
    if (!linked.ok) return linked;
    const timeoutMs = runnerOptions.timeoutMs ?? defaultTimeoutMs;
    const { catalog, capabilities, urlHosts, surfaceId, revision, limits, debug } = runnerOptions;
    let config: Config;
    let request: string;
    try {
      config = configOf(catalog, capabilities);
      request = JSON.stringify({
        inputs,
        options: {
          manifest: pkg.manifest,
          surfaceId,
          revision,
          ...(urlHosts ? { urlHosts } : {}),
          ...(limits ? { limits } : {}),
        },
      });
    } catch {
      return failed("render-failed", "The render inputs must be JSON");
    }
    const job = {
      code: linked.value.code,
      libraries: linked.value.libraries,
      request,
      ...(reuse === "package" ? { key: pkg.hash } : {}),
    };
    return {
      send: { job, config, limits: { memoryBytes, stackBytes, timeoutMs } },
      finish(answer) {
        if ("configUnknown" in answer) return failed("render-failed", "The sandbox did not keep its configuration");
        if ("refused" in answer) return failed("render-failed", answer.refused);
        if ("killed" in answer)
          return failed("limit-exceeded", `Render stopped: timeout (killed after ${timeoutMs + KILL_GRACE_MS} ms)`);
        if ("error" in answer) return engineFailure(answer, debug === true);
        if ("lost" in answer) return failed("render-failed", "The sandbox lost the render");
        const result = accept(
          answer.json,
          { catalog, capabilities, manifest: pkg.manifest, ...(urlHosts ? { urlHosts } : {}) },
          pkg.hash,
          limits ? { limits } : undefined,
          debug === true,
        );
        // With its memory full the engine may be unable to name the error, so the kit reports a plain failure.
        if (answer.exhausted && !result.ok && result.errors[0]?.kind === "render-failed")
          return failed("limit-exceeded", "Render stopped: memory");
        return result;
      },
    };
  }

  /**
   * The unit a code render goes to: idle first, then the shortest queue; among equals, with `reuse: "package"`,
   * one whose child holds the package's runtime. `planned` counts the jobs of this call already given to a unit.
   */
  function pick(key: string | undefined, planned: Map<Unit, number[]>): Unit {
    const load = (each: Unit) =>
      (each.queued + (planned.get(each)?.length ?? 0)) * 2 + (key && each.holds(key) ? 0 : 1);
    return units.reduce((best, each) => (load(each) < load(best) ? each : best));
  }

  /** One result per job, in order: each unit's share of the code renders goes to its child as one message. */
  function run(jobs: readonly RenderJob[]): Promise<Result<UiTree>[]> {
    const results = jobs.map(begin);
    const planned = new Map<Unit, number[]>();
    for (const [i, item] of results.entries()) {
      if ("ok" in item) continue;
      const chosen = pick(item.send.job.key, planned);
      planned.set(chosen, [...(planned.get(chosen) ?? []), i]);
    }
    const rendered = [...planned].map(([each, indexes]) =>
      each.render(indexes.map((i) => results[i] as Ready)).then((answers) => {
        for (const [n, i] of indexes.entries()) results[i] = answers[n] as Result<UiTree>;
      }),
    );
    return Promise.all(rendered).then(() => results as Result<UiTree>[]);
  }

  return {
    async render(pkg, inputs, options) {
      return (await run([{ pkg, inputs, options }]))[0] as Result<UiTree>;
    },
    renderMany: run,
    close() {
      closed = true;
      process.off("exit", killAtExit);
      for (const unit of units) unit.close();
    },
  };
}

/**
 * A template is data the library evaluates in bounded steps: no author code runs, so no sandbox is needed.
 * Its template libraries go through the same pin walk as a code package's (`collect`).
 */
function renderTemplate(
  pkg: WidgetPackage,
  template: NonNullable<WidgetPackage["template"]>,
  inputs: Parameters<Runner["render"]>[1],
  options: RunnerOptions,
  defaultTimeoutMs: number,
): Result<UiTree> {
  const libraries = collect(pkg, options.libraries);
  if (!libraries.ok) return libraries;
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
  const start = Date.now();
  const result = renderTemplatePackage(template, inputs, {
    ...options,
    manifest: pkg.manifest,
    libraries: libraries.value,
  });
  return Date.now() - start > timeoutMs ? failed("limit-exceeded", `Render exceeded ${timeoutMs} ms`) : result;
}

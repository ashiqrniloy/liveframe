# @arnilo/liveframe-runner-quickjs

An isolated [Liveframe](https://github.com/ashiqrniloy/liveframe) runner. Widget code runs in [QuickJS](https://bellard.org/quickjs/) (WebAssembly, via `quickjs-emscripten`) inside a Bun child process that the runner owns and can kill. A host gets a real isolation boundary for hostile widget code without building a sandbox.

Requires Bun ≥ 1.4.2 and `@arnilo/liveframe` `~0.6.0-0`. No Node runtime is supported.

```ts
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";

const runner = await quickjsRunner({ memoryBytes: 64 << 20, stackBytes: 256 << 10, timeoutMs: 250 });
const result = await runner.render(pkg, inputs, { catalog, capabilities, surfaceId: "home", revision: 1 });
runner.close(); // kills the child
```

It is a `Runner` (spec §7.5): use it wherever the app passes one, for example `renderPlacement({ runner, … })` from `/host`, or `runner:` in the `liveframe mcp` config. Call `close()` when done.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `memoryBytes` | 64 MiB | The most memory one runtime may use, at most 2 GiB: the engine and kit (about 8 MiB), the inputs (about three times their JSON) and what the widget holds. A smaller value than 16 MiB leaves the memory capped at 16 MiB, which the engine needs to start |
| `stackBytes` | 256 KiB | QuickJS stack limit. Not 1 MiB: QuickJS recurses on the host stack, and at 1 MiB some call shapes overflow it first, which aborts the engine |
| `timeoutMs` | 250 | Soft deadline: QuickJS's interrupt handler stops the render. A render's `options.timeoutMs` overrides it |
| `reuse` | `"none"` | `"none"`: every render gets a new runtime in a new wasm instance. `"package"`: one runtime per package hash is kept, so module state and the last parsed `(catalog, capabilities)` configuration (keeping the compiled validator cache warm) survive between renders. Faster; for code you trust to behave but have not tested, never for hostile code |
| `maxRuntimes` | 16 | Runtimes kept with `reuse: "package"`, least recently used evicted first |

## What it does

- **No host API in the realm.** Widget code sees only ECMAScript built-ins. `fetch`, `process`, `Bun`, `Deno`, `require`, `WebAssembly`, timers and `console` are `undefined`; `globalThis.constructor.constructor("return this")()`, `eval` and `new Function` reach only the sandbox; `import()` goes to a loader that serves only the Liveframe kit, the package and its pinned libraries.
- **A channel widget code cannot write to.** The parent–child channel is not reachable from the realm, so a widget cannot answer for another render.
- **Law 2 on the host.** The host verifies the package hash and the library pins before anything is loaded and validates every tree the child returns. A malformed or forged answer is `render-failed`.
- **Limits.** Memory, stack and time are `limit-exceeded`. A render stuck in one native call (QuickJS cannot interrupt those) is ended by killing the child 100 ms after the soft deadline; the next render starts a new child.
- **Templates run on the host.** A template package runs no author code, so it needs no sandbox and renders in the parent.
- **Pending jobs never run.** The runner never calls `executePendingJobs()`; a package whose top-level `await` does not settle is `render-failed`. A wasm instance whose engine throws to the host, or whose memory is full, is dropped, never reused.

## What it does not protect against

- **The child runs with the host's privileges** (with an empty environment). Only QuickJS stands between widget code and the file system and network. A defect in QuickJS or in the wasm runtime is not covered. Run the child inside an OS sandbox (bubblewrap, a container) for defence in depth.
- **CPU side channels and timing.**
- **Memory pressure** on the host. `memoryBytes` bounds one runtime; a child holds more than one. With `reuse: "none"`, finished runtimes stay resident until the child collects garbage; with `reuse: "package"`, up to `maxRuntimes` are kept, plus one while it is replaced. The child's baseline comes on top, and `concurrency` multiplies all of it. Measured at the defaults (Linux; `plans/evidence/031-soak.ts` and `060-memory.ts` in the repository): about 50 MiB resident at start, 72 MiB steady with `reuse: "none"` and about 90 MiB with `reuse: "package"` over five packages, with no growth across 500 and 1000 renders; a peak of 252 MiB over 40 widgets in a row that allocate until stopped; 837 MiB with 17 packages that each hold 40 MiB. The host parses at most what `memoryBytes` allows, and a tree beyond the validator's limits is `invalid-prop` (a 14 MiB text node was).
- **One child renders one widget at a time.** By default the runner owns one child, so a render waits for the one before it, and a hostile widget that holds its render costs every render queued behind it up to `timeoutMs` + 100 ms plus about 250 ms to replace the child (measured: hold, kill, recover and next render 246 ms). `quickjsRunner({ concurrency: 4 })` owns four children, each with its own queue, killed and replaced on its own; a render goes to an idle child. One hostile widget then holds one child for up to `timeoutMs` + 100 ms, and the others keep answering (measured: a second render while one is held, 473 ms at `concurrency: 1`, 53 ms at 2). As many hostile widgets as there are children can still stall the rest, so keep `timeoutMs` low for untrusted authors. Each child costs its own memory (below).
- **Linux, macOS and Windows pass; only Linux is measured.** CI runs this package's tests, including every isolation case of `runnerSuite()` (a stuck child is killed and the next render gets a fresh one), and its installed-archive gate on `ubuntu-latest`, `macos-latest` (macOS 26.7) and `windows-latest` (Windows Server 2025) with Bun 1.4.2, first green in [run 47104284949](https://github.com/ashiqrniloy/liveframe/actions/runs/47104284949). The memory and timing figures on this page are Linux measurements.

## Cost

Deeply freeze `catalog` and `capabilities`: the runner then sends that configuration to its child once, not with every render (on agent-home, 33 KB of the 104 KB each render sent). An unfrozen pair is sent every time. The host validates every tree with its own install either way.

`renderMany(jobs)` sends a batch's code jobs to the child in one message, and `renderPlacements` uses it for a page. The child renders the jobs in order and answers each as it finishes; each job's kill deadline starts when the job before it answers. A killed job is `limit-exceeded`, and the jobs behind it are sent again to the replacement child. On a twelve-widget page of agent-home it measured 4–5% faster than twelve `render` calls (one run at load 40; `bench/runner.bench.ts`).

With `concurrency: 4`, four children rendered 2.3 to 4.9 times as many renders per second as one (1.9 to 2.2 times for a one-node widget, whose render is mostly the host's own work), on a 16-CPU machine under load (`bench/runner.bench.ts`; the table is in the repository's `docs/packages.md`, "Choosing a runner"). The kit inside the child costs about 3–6 ms CPU of a warm agent-home render (`bench/runner-kit.bench.ts`); the rest is the engine, the process boundary and the host's validation.

Measured on one Linux machine (Bun 1.4.4), agent-home (679 nodes): a fresh render is about 70 ms, of which about 30 ms is the fixed cost of a runtime and the kit; the child starts in about 21 ms; killing a stuck child and rendering the next request takes about 140–190 ms. See `plans/evidence/031-runner-options.md` in the repository. Templates and trusted code are cheaper with `templateRunner()` and `workerRunner()`.

Prove a runner with `runnerSuite()` from `@arnilo/liveframe/conformance`; this package passes the contract and isolation cases.

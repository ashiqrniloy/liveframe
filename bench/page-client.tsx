// The browser side of `bench/page.bench.ts` (plan 049 Task 5): twelve surfaces on one page, the cap tree's arrival,
// patch bursts and re-sort, and hydration counts. Built for production by the bench; no Profiler, so every span is
// wall time around `flushSync`.
import { version as reactVersion } from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { validator as agentHomeValidator, renderer, surfaceProps } from "../src/__tests__/fixtures/react-surface.tsx";
import { type CompiledValidator, type UiTree, validatePatched } from "../src/index.ts";
import { queueValidator } from "./fixtures/scale.ts";

const production = process.env.NODE_ENV === "production";
const queue = queueValidator();
const validators: Record<"queue" | "agentHome", CompiledValidator> = { queue, agentHome: agentHomeValidator };

/** One timed update: wall time around parse, `validatePatched` and `flushSync`, and the apply step alone. */
export type PatchSample = { readonly wallMs: number; readonly applyMs: number };
export type PageOutcome = {
  readonly mountMs: readonly number[];
  readonly patches: readonly PatchSample[];
  /** Implementation renders per surface, summed over the patches; only the target's may be non-zero. */
  readonly renders: readonly number[];
  readonly refused: number;
  readonly refusals: readonly string[];
};
export type CapOutcome = {
  readonly arrivalMs: readonly number[];
  readonly arrivalValidationMs: readonly number[];
  readonly burst: Readonly<Record<string, readonly PatchSample[]>>;
  readonly resort: readonly PatchSample[];
};
export type HydrateSample = {
  readonly renders: number;
  readonly redraws: number;
  readonly declaredRedraws: number;
  readonly wallMs: number;
};

// Arrival validation is timed by wrapping the queue validator's whole walk, as `bench/streaming-client.tsx` does.
let validationMs = 0;
const validateTree = queue.validateTree;
(queue as { validateTree: typeof queue.validateTree }).validateTree = (tree, options) => {
  const started = performance.now();
  try {
    return validateTree(tree, options);
  } finally {
    validationMs += performance.now() - started;
  }
};

const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

function fresh(): { container: HTMLDivElement; root: Root; dispose: () => void } {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    dispose: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

/** Applies one patch to `base` and commits it; throws on a refusal. */
function applyAndDraw(base: UiTree, json: string, draw: (tree: UiTree) => void): { tree: UiTree } & PatchSample {
  const started = performance.now();
  const applied = validatePatched(base, JSON.parse(json), queue);
  const applyMs = performance.now() - started;
  if (!applied.ok) throw new Error(JSON.stringify(applied.errors));
  draw(applied.value);
  return { tree: applied.value, applyMs, wallMs: performance.now() - started };
}

// Twelve surfaces, one renderer each, so implementation renders are counted per surface.
const SURFACES = 12;
let counting = false;
const renders: number[] = Array(SURFACES).fill(0);
const pageSurfaces = Array.from(
  { length: SURFACES },
  (_, i) =>
    renderer(() => {
      if (counting) renders[i] = (renders[i] ?? 0) + 1;
    }).Surface,
);

/**
 * Mounts twelve surfaces in one React root `runs` times, then sends `patches` (one row each) to surface `target`
 * while the other eleven keep their trees. Each patch is also offered to the other eleven, which must refuse it.
 */
async function measurePage(
  treesJson: readonly string[],
  patchesJson: readonly string[],
  target: number,
  runs: number,
  warmup: number,
): Promise<PageOutcome> {
  let trees = treesJson.map((json) => JSON.parse(json) as UiTree);
  const page = fresh();
  const draw = (next: readonly UiTree[]) =>
    flushSync(() =>
      page.root.render(
        next.map((tree, i) => {
          const Surface = pageSurfaces[i] as (typeof pageSurfaces)[number];
          return <Surface key={tree.surfaceId} {...surfaceProps} validator={queue} tree={tree} />;
        }),
      ),
    );
  const mountMs: number[] = [];
  try {
    for (let i = 0; i < warmup + runs; i++) {
      trees = treesJson.map((json) => JSON.parse(json) as UiTree);
      const started = performance.now();
      draw(trees);
      const ms = performance.now() - started;
      if (i >= warmup) mountMs.push(ms);
      flushSync(() => page.root.render(null));
      await raf();
    }
    draw(trees);
    await raf();
    const patches: PatchSample[] = [];
    let refused = 0;
    const refusals = new Set<string>();
    renders.fill(0);
    for (const json of patchesJson) {
      for (const [i, tree] of trees.entries()) {
        if (i === target) continue;
        const result = validatePatched(tree, JSON.parse(json), queue);
        if (!result.ok) {
          refused++;
          for (const error of result.errors) refusals.add(error.kind);
        }
      }
      counting = true;
      const base = trees[target] as UiTree;
      const sample = applyAndDraw(base, json, (tree) => {
        trees = trees.map((each, i) => (i === target ? tree : each));
        draw(trees);
      });
      counting = false;
      patches.push({ wallMs: sample.wallMs, applyMs: sample.applyMs });
      await raf();
    }
    return { mountMs, patches, renders: [...renders], refused, refusals: [...refusals] };
  } finally {
    counting = false;
    page.dispose();
  }
}

const { Surface } = renderer();

/**
 * The cap tree: its arrival (parse, arrival validation and first commit) `runs` times; the burst of one-row patches
 * at each pacing interval (0 is as fast as the page commits), from a fresh mount each; and the re-sort chain.
 */
async function measureCap(
  capJson: string,
  burstJson: readonly string[],
  intervals: readonly number[],
  resortJson: readonly string[],
  runs: number,
  warmup: number,
): Promise<CapOutcome> {
  const arrivalMs: number[] = [];
  const arrivalValidationMs: number[] = [];
  const mount = () => {
    const surface = fresh();
    const draw = (tree: UiTree) =>
      flushSync(() => surface.root.render(<Surface {...surfaceProps} validator={queue} tree={tree} />));
    validationMs = 0;
    const started = performance.now();
    const tree = JSON.parse(capJson) as UiTree;
    draw(tree);
    return { ...surface, draw, tree, ms: performance.now() - started, validation: validationMs };
  };
  for (let i = 0; i < warmup + runs; i++) {
    const mounted = mount();
    if (i >= warmup) {
      arrivalMs.push(mounted.ms);
      arrivalValidationMs.push(mounted.validation);
    }
    mounted.dispose();
    await raf();
  }
  const chain = async (patches: readonly string[], intervalMs: number) => {
    const mounted = mount();
    await raf();
    const samples: PatchSample[] = [];
    try {
      let tree = mounted.tree;
      let next = performance.now();
      for (const json of patches) {
        next += intervalMs;
        const sample = applyAndDraw(tree, json, mounted.draw);
        tree = sample.tree;
        samples.push({ wallMs: sample.wallMs, applyMs: sample.applyMs });
        const remaining = next - performance.now();
        await (remaining > 0 ? sleep(remaining) : raf());
      }
    } finally {
      mounted.dispose();
    }
    return samples;
  };
  // One untimed unpaced burst warms the patch path before the recorded ones.
  await chain(burstJson.slice(0, 20), 0);
  const burst: Record<string, PatchSample[]> = {};
  for (const interval of intervals) burst[String(interval)] = await chain(burstJson, interval);
  const resort = (await chain(resortJson, 0)).slice(warmup);
  return { arrivalMs, arrivalValidationMs, burst, resort };
}

// Hydration: a node's first draw is pass 1, any later draw a redraw (as `bench/streaming-client.tsx` counts them).
let tracking = false;
const drawn = new Set<string>();
let firstDraws = 0;
let redraws = 0;
let declaredRedraws = 0;
const { Surface: HydrateSurface } = renderer((_kind, input) => {
  if (!tracking) return;
  if (!drawn.has(input.domId)) {
    drawn.add(input.domId);
    firstDraws++;
  } else {
    redraws++;
    if (input.portal !== undefined) declaredRedraws++;
  }
});

/** `hydrateRoot` of server markup for `treeJson`, `runs` times; throws on any recoverable (mismatch) error. */
async function measureHydrate(
  treeJson: string,
  html: string,
  validatorName: keyof typeof validators,
  runs: number,
  warmup: number,
): Promise<readonly HydrateSample[]> {
  const tree = JSON.parse(treeJson) as UiTree;
  const samples: HydrateSample[] = [];
  for (let i = 0; i < warmup + runs; i++) {
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    drawn.clear();
    firstDraws = 0;
    redraws = 0;
    declaredRedraws = 0;
    let mismatches = 0;
    let root: Root | undefined;
    tracking = true;
    const started = performance.now();
    flushSync(() => {
      root = hydrateRoot(
        container,
        <HydrateSurface {...surfaceProps} validator={validators[validatorName]} tree={tree} />,
        { onRecoverableError: () => mismatches++ },
      );
    });
    const wallMs = performance.now() - started;
    tracking = false;
    if (mismatches > 0) throw new Error(`hydration produced ${mismatches} recoverable errors`);
    flushSync(() => root?.unmount());
    container.remove();
    if (i >= warmup) samples.push({ renders: firstDraws + redraws, redraws, declaredRedraws, wallMs });
    await raf();
  }
  return samples;
}

declare global {
  interface Window {
    pageTest: {
      measurePage: typeof measurePage;
      measureCap: typeof measureCap;
      measureHydrate: typeof measureHydrate;
      median: typeof median;
      reactVersion: string;
      production: boolean;
    };
  }
}
window.pageTest = { measurePage, measureCap, measureHydrate, median, reactVersion, production };

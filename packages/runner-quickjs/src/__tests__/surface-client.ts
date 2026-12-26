// The client the surface bundle is tested with: one surface, driven by JSON. It runs in Bun and inside QuickJS, so it
// uses the language and the library only.
import {
  applyPatch,
  type CompiledValidator,
  type CompileValidatorOptions,
  compileValidator,
  type DesignSystem,
  diffTrees,
  type Json,
  LiveframeFailure,
  resolveDesign,
  type UiTree,
  validatePatched,
} from "@arnilo/liveframe";
import { createSurfaceCore, type NodeContext, type SurfaceCore } from "@arnilo/liveframe/surface";

type Settings = { timers?: boolean; confirm?: boolean; promise?: boolean; detached?: boolean };

let options: CompileValidatorOptions;
let validator: CompiledValidator;
let core: SurfaceCore;
let log: unknown[] = [];
let settles: (() => void)[] = [];
let timers: { run: () => void; ms: number }[] = [];

const verdict = (result: { ok: true } | { ok: false; errors: unknown }) =>
  result.ok ? { ok: true } : { ok: false, errors: result.errors };
const find = (context: NodeContext | undefined, id: string): NodeContext | undefined =>
  context?.id === id
    ? context
    : context?.items.reduce<NodeContext | undefined>((found, item) => found ?? find(item, id), undefined);
/** A context holds functions and the whole subtree, so a client copies the fields it needs. */
const copy = ({ id, kind, recipe, props, domId, events, keys, node, items, fault }: NodeContext): unknown => ({
  ...{ id, kind, recipe, props, domId, events, keys, fault },
  style: node.style,
  items: items.map(copy),
});

export const client = {
  compile(input: CompileValidatorOptions) {
    options = input;
    validator = compileValidator(input);
  },
  open({ timers: timed, confirm, promise, detached }: Settings) {
    log = [];
    settles = [];
    timers = [];
    let ids = 0;
    core = createSurfaceCore({
      catalog: options.catalog as never,
      validator,
      intentId: () => `intent-id-${String(++ids).padStart(8, "0")}`,
      onEvent: (event) => log.push({ event }),
      onIntent: (intent, origin) => {
        log.push({ intent, origin });
        return promise ? new Promise<void>((resolve) => settles.push(resolve)) : undefined;
      },
      ...(confirm === undefined ? {} : { confirm: async () => confirm }),
      ...(timed
        ? {
            timers: {
              setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
              clearTimeout: (id: unknown) => {
                timers[(id as number) - 1] = { run: () => {}, ms: -1 };
              },
            },
          }
        : {}),
    });
    if (!detached) core.attach();
  },
  accept: (tree: unknown) => verdict(core.accept(tree)),
  patch(patch: unknown) {
    const { tree } = core.snapshot();
    const next = validatePatched(tree as UiTree, patch, validator);
    return verdict(next.ok ? core.accept(next.value) : next);
  },
  draw() {
    const { valid, errors, root, local, focus, shortcuts } = core.snapshot();
    return { valid, errors, local, focus, shortcuts, root: root && copy(root) };
  },
  emit({ id, event, value }: { id: string; event: string; value?: Json }) {
    const context = find(core.snapshot().root, id);
    if (!context) return "no context";
    void context.emit(event, value);
    return "raised";
  },
  announce: ({ id, message }: { id: string; message: string }) => find(core.snapshot().root, id)?.announce(message),
  speak: () => void core.speak((text, priority) => log.push({ text, priority })),
  settle: () => settles.shift()?.(),
  /** Fires every timer that is set now; returns their delays. */
  fire() {
    const due = timers.filter(({ ms }) => ms >= 0);
    timers = [];
    for (const { run } of due) run();
    return due.map(({ ms }) => ms);
  },
  log() {
    const written = log;
    log = [];
    return written;
  },
  design({ system, parts }: { system: DesignSystem; parts: [string, string, string[], string[]][] }) {
    const { values, motions, part } = resolveDesign(system, { catalog: options.catalog as never, registry: {} });
    return { values, motions, parts: parts.map((each) => part(...each)) };
  },
  /** One corpus case: the verdict of a tree, or of a patch applied to its base. */
  corpus({
    format,
    doc,
    support,
    limits,
  }: {
    format: string;
    doc: unknown;
    support: Record<string, unknown>;
    limits?: object;
  }) {
    try {
      const patched = format === "tree-patch" ? applyPatch(support.base as UiTree, doc) : undefined;
      if (patched && !patched.ok) return patched;
      const own = compileValidator(support as unknown as CompileValidatorOptions);
      return own.validateTree(patched ? patched.value : doc, limits);
    } catch (error) {
      if (error instanceof LiveframeFailure) return { ok: false, errors: error.errors };
      throw error;
    }
  },
  vector: ({ prev, next, patch }: { prev: UiTree; next?: UiTree; patch: unknown }) => ({
    applied: applyPatch(prev, patch),
    diff: next && diffTrees(prev, next),
  }),
};

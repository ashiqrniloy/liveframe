// The browser half of `bench/surface-cost.bench.ts` (plan 057 Task 1): the queue of `bench/fixtures/scale.ts` drawn
// three ways in React's production build: through `<Surface>` with the fixture renderer of
// `src/__tests__/fixtures/react-surface.tsx`, through `/dom`'s `mount` with implementations that draw the same
// elements, and through hand-written memoised React components that produce the same elements, classes and inline
// styles from the same row data. The hand-written components live here only; `src/` never imports them.
import { memo, version as reactVersion, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { catalog, renderer, surfaceProps } from "../src/__tests__/fixtures/react-surface.tsx";
import { createDomRenderer, type DomSurface, implement, place } from "../src/dom/index.ts";
import { compileValidator, type UiTree, validatePatched } from "../src/index.ts";
import { type QueueRow, queueValidator } from "./fixtures/scale.ts";

const production = process.env.NODE_ENV === "production";
const queue = queueValidator();

export type Variant = "hand" | "surface" | "dom";
export const VARIANTS: readonly Variant[] = ["hand", "surface", "dom"];

// --- Hand-written React: the same elements, classes and inline styles as the fixture renderer draws for the queue.
type Press = (row: QueueRow, label: string) => void;
const PREFIX = "hand";
const rowStyle = { gap: "var(--lf-v-space_2)" };
const rootStyle = { gap: "var(--lf-v-space_3)" };

function HandButton({ id, label, row, onPress }: { id: string; label: string; row: QueueRow; onPress: Press }) {
  const [count, setCount] = useState(0);
  return (
    <button
      id={id}
      type="button"
      className="lf_button_default_root"
      onClick={() => {
        setCount(count + 1);
        onPress(row, label);
      }}
    >
      <span className="lf_button_default_label">
        {label} {count}
      </span>
    </button>
  );
}
const HandRow = memo(function HandRow({ row, onPress }: { row: QueueRow; onPress: Press }) {
  const at = `${PREFIX}:root/rows/${row.id}`;
  return (
    <div id={at} className="lf_inline_default_root" style={rowStyle}>
      <div id={`${at}/title`} className="lf_text_default_root">
        {row.title}
      </div>
      <div id={`${at}/detail`} className="lf_text_default_root">
        {row.detail}
      </div>
      <div id={`${at}/owner`} className="lf_text_default_root">
        {row.owner}
      </div>
      <HandButton id={`${at}/select`} label="Select" row={row} onPress={onPress} />
      <HandButton id={`${at}/claim`} label="Claim" row={row} onPress={onPress} />
      <HandButton id={`${at}/escalate`} label="Escalate" row={row} onPress={onPress} />
    </div>
  );
});
const press: Press = () => {};
function HandQueue({ rows }: { rows: readonly QueueRow[] }) {
  return (
    <div id={`${PREFIX}:root`} className="lf_stack_default_root" style={rootStyle}>
      <div id={`${PREFIX}:root/heading`} className="lf_heading_default_root">
        Waiting on you
      </div>
      <div id={`${PREFIX}:root/rows`} className="lf_stack_default_root">
        {rows.map((row) => (
          <HandRow key={row.id} row={row} onPress={press} />
        ))}
      </div>
    </div>
  );
}

// --- `/dom`: implementations that draw what the React fixture renderer draws for these kinds.
const texts = new WeakMap<Element, Text>();
const dom = createDomRenderer({
  catalog,
  implementations: catalog.definitions.map((definition) =>
    implement(definition, (node, element) => {
      if (definition.kind === "button") {
        const button = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
        if (!element) {
          button.type = "button";
          button.append(document.createElement("span"));
          button.addEventListener("click", () => node.emit("onPress"));
        }
        button.id = node.domId;
        button.className = node.slot("root");
        const span = button.firstElementChild as HTMLElement;
        span.className = node.slot("label");
        span.textContent = `${String(node.props.label)} 0`;
        return button;
      }
      const div = (element as HTMLElement | undefined) ?? document.createElement("div");
      div.id = node.domId;
      div.className = node.slot("root");
      div.removeAttribute("style");
      for (const [name, value] of Object.entries(node.style)) div.style.setProperty(name, value);
      const text = (node.props as { text?: unknown }).text;
      if (typeof text === "string") {
        let child = texts.get(div);
        if (!child) {
          child = document.createTextNode(text);
          texts.set(div, child);
        } else child.data = text;
        place(div, [child, ...node.children]);
      } else place(div, node.children);
      return div;
    }),
  ),
});

const { Surface } = renderer();

// --- One mounted variant.
type Mounted = {
  /** The elements the variant drew, apart from the surface's own wrapper, portal and live regions. */
  readonly elements: () => number;
  readonly focusable: () => HTMLElement | null;
  /** Draws revision `k` of the chain: a patch for a surface, new row data for the hand-written tree. */
  readonly next: (k: number) => void;
  readonly dispose: () => void;
};
type Input = { readonly tree: string; readonly rows: string; readonly patches: readonly string[] };

const retitle = (rows: readonly QueueRow[], k: number, at: number): QueueRow[] =>
  rows.map((row, i) => (i === at ? { ...row, title: `Retitled at revision ${k}` } : row));

function mount(variant: Variant, input: Input, rowAt: (k: number) => number): Mounted {
  const host = document.createElement("div");
  document.body.append(host);
  const wrapped = () => host.querySelector<HTMLElement>("[data-lf-ds]:not([data-lf-portal])");
  if (variant === "hand") {
    const root: Root = createRoot(host);
    let rows = JSON.parse(input.rows) as QueueRow[];
    flushSync(() => root.render(<HandQueue rows={rows} />));
    return {
      elements: () => host.querySelectorAll("*").length,
      focusable: () => host.querySelector("button"),
      next: (k) => {
        rows = retitle(rows, k, rowAt(k));
        flushSync(() => root.render(<HandQueue rows={rows} />));
      },
      dispose: () => {
        flushSync(() => root.unmount());
        host.remove();
      },
    };
  }
  let tree = JSON.parse(input.tree) as UiTree;
  const patch = (k: number) => {
    const applied = validatePatched(tree, JSON.parse(input.patches[k - 1] as string), queue);
    if (!applied.ok) throw new Error(JSON.stringify(applied.errors));
    tree = applied.value;
    return tree;
  };
  const common = {
    elements: () => wrapped()?.querySelectorAll("*").length ?? -1,
    focusable: () => wrapped()?.querySelector("button") ?? null,
  };
  if (variant === "surface") {
    const root: Root = createRoot(host);
    const draw = () => flushSync(() => root.render(<Surface {...surfaceProps} validator={queue} tree={tree} />));
    draw();
    return {
      ...common,
      next: (k) => {
        patch(k);
        draw();
      },
      dispose: () => {
        flushSync(() => root.unmount());
        host.remove();
      },
    };
  }
  const surface: DomSurface = dom.mount(host, {
    validator: queue,
    theme: surfaceProps.theme,
    designSystem: surfaceProps.designSystem,
    onIntent: () => {},
    fallback: () => document.createElement("p"),
  });
  const accepted = surface.update(tree);
  if (!accepted.ok) throw new Error(JSON.stringify(accepted.errors));
  return {
    ...common,
    next: (k) => {
      surface.update(patch(k));
    },
    dispose: () => {
      surface.dispose();
      host.remove();
    },
  };
}

const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
/** Forces the style and layout the drawn tree owes, so each variant is charged for them. */
const settle = () => void document.body.offsetHeight;

export type Samples = Record<Variant, number[]>;
export type CostOutcome = {
  /** Parse and commit, then the forced style and layout read. */
  readonly mountMs: Samples;
  /** Parse and commit alone. */
  readonly commitMs: Samples;
  readonly updateMs: Samples;
  readonly focusedUpdateMs: Samples;
  readonly elements: Record<Variant, number>;
  readonly focusKept: Record<Variant, boolean>;
};

const samples = (): Samples => ({ hand: [], surface: [], dom: [] });
/** Revision k retitles this row; row 0 holds the focused button, so the updated rows are the others. */
const rowsAt = (rows: number) => (k: number) => 1 + ((k * 7) % (rows - 1));

/**
 * `runs` rounds after `warmup`, the variants interleaved in a rotating order. Each round mounts each variant (timed),
 * then draws `updates` one-row revisions (each timed, settled the same way), then the same with focus on a button.
 */
async function measure(input: Input, rows: number, runs: number, warmup: number, updates: number) {
  const out: CostOutcome = {
    mountMs: samples(),
    commitMs: samples(),
    updateMs: samples(),
    focusedUpdateMs: samples(),
    elements: { hand: 0, surface: 0, dom: 0 },
    focusKept: { hand: true, surface: true, dom: true },
  };
  const rowAt = rowsAt(rows);
  for (let round = 0; round < warmup + runs; round++) {
    const keep = round >= warmup;
    for (let v = 0; v < VARIANTS.length; v++) {
      const variant = VARIANTS[(round + v) % VARIANTS.length] as Variant;
      await raf();
      const started = performance.now();
      const mounted = mount(variant, input, rowAt);
      const committed = performance.now();
      settle();
      const settledAt = performance.now();
      if (keep) {
        out.mountMs[variant].push(settledAt - started);
        out.commitMs[variant].push(committed - started);
        out.elements[variant] = mounted.elements();
      }
      await raf();
      let k = 1;
      for (const into of [out.updateMs, out.focusedUpdateMs]) {
        const focused = into === out.focusedUpdateMs ? mounted.focusable() : null;
        focused?.focus();
        for (let i = 0; i < updates; i++, k++) {
          const begin = performance.now();
          mounted.next(k);
          settle();
          if (keep) into[variant].push(performance.now() - begin);
          await raf();
        }
        if (focused && keep && document.activeElement !== focused) out.focusKept[variant] = false;
        focused?.blur();
      }
      mounted.dispose();
    }
  }
  return out;
}

/** Mounts `variant` once in this page and leaves it mounted; the heap is read around it through CDP. */
let held: Mounted | undefined;
function hold(variant: Variant, input: Input, rows: number): number {
  held = mount(variant, input, rowsAt(rows));
  settle();
  return held.elements();
}
/** Draws revisions `from` to `from + count - 1` on the held mount, settled and a frame apart. */
async function advance(from: number, count: number, focus: boolean): Promise<void> {
  const focused = focus ? held?.focusable() : undefined;
  focused?.focus();
  for (let k = from; k < from + count; k++) {
    held?.next(k);
    settle();
    await raf();
  }
  focused?.blur();
}
function release(): void {
  held?.dispose();
  held = undefined;
}

/**
 * `validator.validateTree` of one parsed tree, as `bench/validator.bench.ts` times it in Bun: 200 warm-ups, then the
 * median of five batches of 200, in µs per node. `options` holds the `capabilities` and `manifest` to compile with;
 * null is the queue's validator.
 */
function validate(json: string, options: string | null, nodes: number): number {
  const validator = options ? compileValidator({ ...JSON.parse(options), catalog }) : queue;
  const tree = JSON.parse(json) as unknown;
  const run = () => {
    if (!validator.validateTree(tree).ok) throw new Error("the tree must validate");
  };
  for (let i = 0; i < 200; i++) run();
  const batches = Array.from({ length: 5 }, () => {
    const started = performance.now();
    for (let i = 0; i < 200; i++) run();
    return (performance.now() - started) / 200;
  });
  return ((batches.sort((a, b) => a - b)[2] as number) * 1000) / nodes;
}

declare global {
  interface Window {
    surfaceCost: {
      measure: typeof measure;
      hold: typeof hold;
      advance: typeof advance;
      release: typeof release;
      validate: typeof validate;
      reactVersion: string;
      production: boolean;
    };
  }
}
window.surfaceCost = { measure, hold, advance, release, validate, reactVersion, production };

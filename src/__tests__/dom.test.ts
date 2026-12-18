import { expect, spyOn, test } from "bun:test";
import { randomIntentId } from "../dom/intent-id.ts";
import { createMotion, type MotionNode } from "../dom/motion.ts";
import { createDomRenderer, implement as implementDom, RendererError as DomRendererError } from "../dom/index.ts";
import type { LiveframeError } from "../errors.ts";
import { type Catalog, type Definition, defineComponent, obj, str } from "../index.ts";
import { createRenderer, implement as implementReact } from "../react/index.ts";
import { RendererError } from "../react/renderer.tsx";
import { intentIdFrom } from "../surface/core.ts";
import vocabulary from "./fixtures/vocabulary.json" with { type: "json" };

const button = defineComponent({
  kind: "button",
  description: "Runs an intent.",
  props: obj({ label: str({ maxLength: 80 }) }),
  children: "none",
  variants: ["default", "primary"],
  defaultVariant: "default",
  slots: ["root", "label"],
  events: { onPress: { carries: "none", description: "Pressed." } },
  styleProps: [],
  a11y: { role: "button", name: "label" },
});
const text = defineComponent({ ...button, kind: "text" });
const catalog = {
  format: "liveframe-catalog/1",
  catalogId: "acme.ui@1",
  description: "Primitives.",
  vocabulary,
  definitions: [button, text],
} as const satisfies Catalog;

function thrown(run: () => unknown): readonly LiveframeError[] {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RendererError);
    if (error instanceof RendererError) return error.errors;
    throw error;
  }
  return [];
}

test("dom_registry_check_matches_reacts", () => {
  // The same registrations, as definitions; each adapter binds them its own way.
  const cases: readonly (readonly Definition[])[] = [
    [button],
    [button, button, text],
    [{ ...button, description: "Different." }, text],
    [button, text, { ...button, kind: "extra" }],
    [button, { ...button, description: "Different." }, { ...button, kind: "extra" }],
    [button, text],
  ];
  for (const definitions of cases) {
    const react = thrown(() =>
      createRenderer({ catalog, implementations: definitions.map((d) => implementReact(d, () => null)) }),
    );
    const plain = thrown(() =>
      createDomRenderer({
        catalog,
        implementations: definitions.map((d) => implementDom(d, (_node, element) => element ?? ({} as Element))),
      }),
    );
    expect(plain).toEqual(react);
  }
  // Several catalogs, and a catalog that fails validation, report the same pointers too.
  const several = (implementations: readonly unknown[]) => ({
    catalogs: [
      { catalog, implementations },
      { catalog, implementations },
    ],
  });
  expect(
    thrown(() =>
      createDomRenderer(several([button, text].map((d) => implementDom(d, () => ({}) as Element))) as never),
    ),
  ).toEqual(thrown(() => createRenderer(several([button, text].map((d) => implementReact(d, () => null))) as never)));
  expect(thrown(() => createDomRenderer({ catalog: null, implementations: [] }))).toEqual(
    thrown(() => createRenderer({ catalog: null, implementations: [] })),
  );
  // One error class: a DOM host catches what a React host catches.
  expect(DomRendererError).toBe(RendererError);
});

test("dom_adapter_sets_no_inner_html_and_evaluates_nothing", async () => {
  const root = new URL("../dom/", import.meta.url).pathname;
  const forbidden =
    /\b(?:innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|setHTMLUnsafe|parseHTMLUnsafe|srcdoc|eval|Function|document\.write|DOMParser)\b|createElement\(\s*["'`]script|\bimport\s*\(|setTimeout\(\s*["'`]/;
  const transpiler = new Bun.Transpiler({ loader: "ts" });
  const files = [...new Bun.Glob("**/*.ts").scanSync(root)];
  expect(files.sort()).toEqual([
    "breakpoints.ts",
    "drag.ts",
    "element.ts",
    "focus.ts",
    "implement.ts",
    "index.ts",
    "intent-id.ts",
    "keys.ts",
    "live.ts",
    "motion.ts",
    "overlay.ts",
    "place.ts",
    "renderer.ts",
    "switching.ts",
    "timers.ts",
  ]);
  for (const path of files) {
    const source = await Bun.file(`${root}${path}`).text();
    // Comments may name what the code never does; the transpiled code may not.
    expect(transpiler.transformSync(source), path).not.toMatch(forbidden);
    // Framework-free: only the library's own modules.
    for (const { path: dependency } of transpiler.scanImports(source)) expect(dependency, path).toMatch(/^\.\.?\//);
  }
  // The scan catches what it looks for.
  for (const sample of ['el.innerHTML = "x";', 'eval("1")', 'document.createElement("script")', "new Function()"])
    expect(sample).toMatch(forbidden);
});

test("browser_adapters_mint_intent_ids_from_get_random_values", () => {
  const drawn: number[] = [];
  const real = crypto.getRandomValues.bind(crypto);
  const spy = spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint8Array) => {
    drawn.push(array.length);
    return real(array);
  }) as typeof crypto.getRandomValues);
  try {
    const ids = Array.from({ length: 64 }, randomIntentId);
    expect(drawn).toEqual(Array.from({ length: 64 }, () => 22));
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(new Set(ids).size).toBe(64);
  } finally {
    spy.mockRestore();
  }
  // One character per byte's low six bits: the whole alphabet, and nothing outside it.
  expect(intentIdFrom(Array.from({ length: 22 }, (_, i) => i * 3 + 256))).toBe("ADGJMPSVYbehknqtwz258_");
});

/** A drawn context whose `items` getter counts its reads. */
function countedNode(id: string, items: readonly MotionNode[], reads: { count: number }): MotionNode {
  return {
    id,
    domId: `lf-${id}`,
    get items() {
      reads.count++;
      return items;
    },
  };
}

/** A one-row update over `rows` rows: every row shared but the first, which is a new context with the same id. */
function oneRowUpdate(rows: number, reads: { count: number }): readonly [MotionNode, MotionNode] {
  const children = Array.from({ length: rows }, (_, i) => countedNode(`r${i}`, [], reads));
  const changed = [countedNode("r0", [], reads), ...children.slice(1)];
  return [countedNode("root", children, reads), countedNode("root", changed, reads)];
}

/** Stubs `getComputedStyle` with a wrapper that answers `--lf-motion` and counts the reads. */
function stubMotionStyle(motion: string): { readonly reads: { count: number }; restore(): void } {
  const reads = { count: 0 };
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (() => {
    reads.count++;
    return { getPropertyValue: (name: string) => (name === "--lf-motion" ? motion : "") };
  }) as unknown as typeof getComputedStyle;
  return {
    reads,
    restore: () => {
      globalThis.getComputedStyle = original;
    },
  };
}

test("a_design_system_without_motion_diffs_nothing_on_an_update", () => {
  // Without motion the trees are not walked; with motion the same update is, so the question only comes first.
  for (const [answer, walked] of [
    ["", false],
    ["1", true],
  ] as const) {
    const style = stubMotionStyle(answer);
    try {
      const reads = { count: 0 };
      expect(createMotion().before(...oneRowUpdate(500, reads), [{} as Element], "ds@1")).toBeUndefined();
      expect(reads.count > 0).toBe(walked);
    } finally {
      style.restore();
    }
  }
});

test("the_motion_question_is_read_once_per_identity", () => {
  for (const answer of ["", "1"]) {
    const style = stubMotionStyle(answer);
    try {
      const motion = createMotion();
      const scope = [{} as Element];
      const reads = { count: 0 };
      for (let i = 0; i < 3; i++) motion.before(...oneRowUpdate(4, reads), scope, "a@1");
      expect(style.reads.count).toBe(1);
      motion.before(...oneRowUpdate(4, reads), scope, "b@1");
      expect(style.reads.count).toBe(2);
    } finally {
      style.restore();
    }
  }
});

/** A window whose animation frames run only when the test calls `frame()`. */
function frameClock() {
  let next = 1;
  const callbacks = new Map<number, () => void>();
  const view = {
    requestAnimationFrame: (callback: () => void) => {
      callbacks.set(next, callback);
      return next++;
    },
    cancelAnimationFrame: (id: number) => callbacks.delete(id),
  };
  return {
    view: view as unknown as Window,
    pending: () => callbacks.size,
    /** One frame: its callbacks run, then (in a browser) it styles, lays out and paints. */
    frame() {
      const due = [...callbacks.values()];
      callbacks.clear();
      for (const callback of due) callback();
    },
  };
}

/** A scope root with only what `gate` and `dispose` touch. */
function scopeRoot(view: Window | null): Element {
  const attributes = new Set<string>();
  return {
    ownerDocument: { defaultView: view },
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string) => attributes.add(name),
    removeAttribute: (name: string) => attributes.delete(name),
  } as unknown as Element;
}

const marked = (scope: readonly (Element | null)[]) => scope.map((root) => root?.hasAttribute("data-lf-motion"));

test("the_first_commit_reads_no_computed_style", () => {
  const style = stubMotionStyle("1");
  try {
    const clock = frameClock();
    const scope = [scopeRoot(clock.view), scopeRoot(clock.view)];
    createMotion().gate(scope);
    clock.frame();
    clock.frame();
    expect(marked(scope)).toEqual([true, true]);
    expect(style.reads.count).toBe(0);
  } finally {
    style.restore();
  }
});

test("a_row_inserted_before_the_mark_does_not_enter_and_one_after_it_does", () => {
  const clock = frameClock();
  const scope = [scopeRoot(clock.view), null];
  const motion = createMotion();
  motion.gate(scope);
  // The first frame styles the first tree: the mark is not set before it, nor in its callbacks.
  expect(marked(scope)).toEqual([false, undefined]);
  clock.frame();
  expect(marked(scope)).toEqual([false, undefined]);
  // A revision drawn before the mark is styled unmarked in the next frame, so the mark waits one more.
  motion.gate(scope);
  clock.frame();
  expect(marked(scope)).toEqual([false, undefined]);
  clock.frame();
  expect(marked(scope)).toEqual([true, undefined]);
  expect(clock.pending()).toBe(0);
  // Once marked, a commit requests nothing.
  motion.gate(scope);
  expect(clock.pending()).toBe(0);
});

test("a_portal_mounted_before_the_mark_is_marked_with_the_wrapper", () => {
  const clock = frameClock();
  const wrapper = scopeRoot(clock.view);
  const portal = scopeRoot(clock.view);
  const motion = createMotion();
  motion.gate([wrapper, null]);
  clock.frame();
  motion.gate([wrapper, portal]);
  clock.frame();
  clock.frame();
  expect(marked([wrapper, portal])).toEqual([true, true]);
});

test("a_new_surface_id_waits_for_its_own_mark", () => {
  // Both adapters dispose the old surface's motion and create a new one for a new `surfaceId`.
  const clock = frameClock();
  const scope = [scopeRoot(clock.view)];
  const first = createMotion();
  first.gate(scope);
  clock.frame();
  clock.frame();
  expect(marked(scope)).toEqual([true]);
  first.dispose(scope);
  expect(marked(scope)).toEqual([false]);
  createMotion().gate(scope);
  clock.frame();
  expect(marked(scope)).toEqual([false]);
  clock.frame();
  expect(marked(scope)).toEqual([true]);
});

test("an_unmount_before_the_mark_sets_nothing", () => {
  const clock = frameClock();
  const scope = [scopeRoot(clock.view)];
  const motion = createMotion();
  motion.gate(scope);
  clock.frame();
  motion.dispose(scope);
  expect(clock.pending()).toBe(0);
  clock.frame();
  expect(marked(scope)).toEqual([false]);
});

test("server_and_detached_documents_are_marked_at_once", () => {
  const scope = [scopeRoot(null), scopeRoot(null)];
  createMotion().gate(scope);
  expect(marked(scope)).toEqual([true, true]);
});

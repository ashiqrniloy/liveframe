// `surface.bundle.js` in QuickJS with no host API (spec §13), beside the same client in Bun.
import { afterEach, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import capabilities from "../../../../conformance/corpus/common/capabilities.json" with { type: "json" };
import localManifest from "../../../../conformance/corpus/common/local-manifest.json" with { type: "json" };
import localTree from "../../../../conformance/corpus/ui-tree/docs/set-local-valid.json" with { type: "json" };
import { loadCases } from "../../../../src/__tests__/corpus-cases.ts";
import homeManifest from "../../../../src/__tests__/fixtures/proof/agent-home.manifest.json" with { type: "json" };
import home from "../../../../src/__tests__/fixtures/proof/agent-home.tree.json" with { type: "json" };
import proofCapabilities from "../../../../src/__tests__/fixtures/proof/capabilities.json" with { type: "json" };
import catalog from "../../../../src/__tests__/fixtures/proof/catalog.json" with { type: "json" };
import certified from "../../../../src/__tests__/fixtures/proof/certified.design-system.json" with { type: "json" };
import { client } from "./surface-client.ts";
import { inBun, openEngine, type SurfaceEngine } from "./surface-engine.ts";

const clientFile = fileURLToPath(new URL("./surface-client.ts", import.meta.url));
const WAIT = 120_000;
const open: SurfaceEngine[] = [];
const engine = async (prelude?: string) => {
  const opened = await openEngine(clientFile, prelude);
  open.push(opened);
  return opened;
};
afterEach(() => {
  for (const each of open.splice(0)) each.close();
});
const bun = inBun(client as never);

/** Globals a host may have and the engine has not; a read of one is recorded. */
const hostApis = [
  ...["setTimeout", "clearTimeout", "setInterval", "setImmediate", "queueMicrotask", "requestAnimationFrame"],
  ...["crypto", "structuredClone", "console", "URL", "URLSearchParams", "TextEncoder", "TextDecoder", "Intl"],
  ...["performance", "fetch", "AbortController", "atob", "btoa", "process", "Buffer", "Bun", "require", "window"],
  ...["document", "self", "navigator", "WebAssembly", "Event", "EventTarget", "MessageChannel"],
];
const traps = `globalThis.touched = [];
for (const name of ${JSON.stringify(hostApis)}) {
  if (typeof globalThis[name] !== "undefined") throw new Error("The engine has " + name);
  Object.defineProperty(globalThis, name, { get() { touched.push(name); return undefined; } });
}`;

test(
  "surface_bundle_runs_a_surface_in_a_bare_engine",
  async () => {
    const quick = await engine(traps);
    const both = (name: string, value?: unknown) => {
      const answer = quick.call(name, value);
      expect({ name, answer }).toEqual({ name, answer: bun(name, value) });
      return answer;
    };
    const texts: string[] = [];
    const visit = (node: { id: string; kind: string; children?: unknown[] }) => {
      if (node.kind === "text") texts.push(node.id);
      for (const child of node.children ?? []) visit(child as typeof node);
    };
    visit(home.root as never);

    both("compile", { catalog, capabilities: proofCapabilities, manifest: homeManifest });
    both("open", {});
    expect(both("accept", home)).toEqual({ ok: true });
    both("draw");
    const patch = (base: number) => ({
      ...{ format: "liveframe/tree-patch/1", catalogId: home.catalogId, surfaceId: home.surfaceId },
      ...{ base, revision: base + 1, ops: [{ op: "prop", id: texts[0], path: "/text", value: "Patched" }] },
    });
    expect(both("patch", patch(home.revision))).toEqual({ ok: true });
    expect(both("patch", patch(home.revision))).toMatchObject({ ok: false });
    expect(JSON.stringify(both("draw"))).toContain("Patched");
    both("emit", { id: "root/stack/ready/tabs", event: "onChange", value: "tasks" });
    expect(both("log")).toMatchObject([
      { intent: {}, origin: { revision: home.revision + 1, intentId: "intent-id-00000001" } },
    ]);
    expect(both("accept", { ...home, revision: 9, root: { ...home.root, kind: "nope" } })).toMatchObject({ ok: false });
    expect(both("draw")).toMatchObject({ valid: false });
    expect(both("accept", { ...home, revision: 10 })).toEqual({ ok: true });

    // Both look tables, with states on a part and on its root.
    const parts = catalog.definitions.flatMap(({ kind, variants, slots }) =>
      slots.map((slot) => [`${kind}.${variants[0]}`, slot, ["hover", "selected"], ["disabled"]]),
    );
    both("design", { system: certified, parts });

    // Local state stays inside.
    const localCatalog = { ...catalog, catalogId: localTree.catalogId };
    both("compile", { catalog: localCatalog, capabilities, manifest: localManifest });
    both("open", {});
    expect(both("accept", localTree)).toEqual({ ok: true });
    both("emit", { id: "root/field", event: "onChange", value: "hello" });
    expect(both("log")).toEqual([]);
    expect(JSON.stringify((both("draw") as { local: unknown }).local)).toContain("hello");

    const touched = quick.context.unwrapResult(quick.context.evalCode("JSON.stringify(touched)"));
    expect(quick.context.getString(touched)).toBe("[]");
    touched.dispose();
  },
  WAIT,
);

/** A small surface: a button that acts, one that needs a confirmation, and a field with a rate. */
const rated = {
  ...catalog,
  definitions: catalog.definitions.map((definition) =>
    definition.kind === "textField"
      ? {
          ...definition,
          events: { ...definition.events, onChange: { ...definition.events.onChange, debounceMs: 300 } },
        }
      : definition,
  ),
};
const confirming = {
  ...proofCapabilities,
  actions: {
    ...proofCapabilities.actions,
    "queue.retry": { ...proofCapabilities.actions["queue.retry"], confirm: true },
  },
};
const small = (revision = 1, label = "Claim") => ({
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "small",
  revision,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: [
      {
        id: "root/claim",
        kind: "button",
        props: { label },
        events: { onPress: { type: "action", name: "tasks.claim", args: { id: "t" } } },
      },
      {
        id: "root/retry",
        kind: "button",
        props: { label: "Retry" },
        events: { onPress: { type: "action", name: "queue.retry", args: {} } },
      },
      {
        id: "root/field",
        kind: "textField",
        props: { label: "Reason" },
        events: { onChange: { type: "setState", key: "reason" } },
      },
    ],
  },
});
const prepare = (quick: SurfaceEngine, settings: object = {}) => {
  quick.call("compile", { catalog: rated, capabilities: confirming, manifest: localManifest });
  quick.call("open", settings);
  expect(quick.call("accept", small())).toEqual({ ok: true });
};
const press = (id: string) => ({ id, event: "onPress" });
const intents = (log: unknown) =>
  (log as { intent?: { name?: string; value?: unknown } }[]).filter(({ intent }) => intent);

test("surface_bundle_waits_for_pending_jobs", async () => {
  const quick = await engine();
  prepare(quick, { promise: true });
  quick.call("emit", press("root/claim"));
  quick.call("emit", press("root/claim"));
  expect(intents(quick.call("log"))).toHaveLength(1);
  quick.call("settle");
  expect(intents(quick.call("log"))).toHaveLength(0);
  quick.runJobs();
  expect(intents(quick.call("log"))).toHaveLength(1);

  // A confirmation is a promise too, and an approved intent needs a surface that is attached.
  for (const [settings, sent] of [
    [{ confirm: true }, 1],
    [{ confirm: false }, 0],
    [{ confirm: true, detached: true }, 0],
    [{}, 0],
  ] as const) {
    quick.call("open", settings);
    quick.call("accept", small());
    quick.call("emit", press("root/retry"));
    expect(intents(quick.call("log"))).toHaveLength(0);
    quick.runJobs();
    expect({ settings, sent: intents(quick.call("log")).length }).toEqual({ settings, sent });
  }
});

test("surface_bundle_uses_the_timers_it_is_given", async () => {
  const quick = await engine();
  const type = () => {
    for (const value of ["a", "ab", "abc"]) quick.call("emit", { id: "root/field", event: "onChange", value });
  };
  prepare(quick);
  type();
  expect(intents(quick.call("log"))).toHaveLength(3);
  for (const message of ["one", "two"]) quick.call("announce", { id: "root/claim", message });
  quick.call("speak");
  expect(quick.call("log")).toMatchObject([{ text: "one" }, { text: "two" }]);

  quick.call("open", { timers: true });
  quick.call("accept", small());
  type();
  expect(intents(quick.call("log"))).toHaveLength(0);
  expect(quick.call("fire")).toEqual([300]);
  expect(intents(quick.call("log"))).toMatchObject([{ intent: { value: "abc" } }]);
  for (const message of ["one", "two"]) quick.call("announce", { id: "root/claim", message });
  quick.call("speak");
  expect(quick.call("log")).toMatchObject([{ text: "one" }]);
  const said: unknown[] = [];
  for (let i = 0; i < 4; i++) {
    quick.call("fire");
    said.push(...(quick.call("log") as unknown[]));
  }
  // Each message is cleared before the next, so a repeat is heard.
  expect(said).toMatchObject([{ text: "" }, { text: "two" }, { text: "" }]);
});

test("surface_bundle_refuses_another_realm", async () => {
  const quick = await engine();
  prepare(quick);
  const { runtime, context } = quick;
  const text = JSON.stringify(JSON.stringify(small(2)));
  const other = runtime.newContext();
  const verdictOf = (from: typeof context) => {
    const foreign = from.unwrapResult(from.evalCode(`JSON.parse(${text})`));
    context.setProp(context.global, "given", foreign);
    foreign.dispose();
    context
      .unwrapResult(
        context.evalCode(
          'import { client } from "client"; globalThis.verdict = JSON.stringify(client.accept(given));',
          "t.js",
          {
            type: "module",
          },
        ),
      )
      .dispose();
    const verdict = context.getProp(context.global, "verdict");
    const answer = context.getString(verdict);
    verdict.dispose();
    context.unwrapResult(context.evalCode("given = undefined")).dispose();
    return JSON.parse(answer);
  };
  expect(verdictOf(other)).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", message: expect.stringContaining("another realm") }],
  });
  expect(verdictOf(context)).toEqual({ ok: true });
  other.dispose();
});

test("surface_bundle_survives_hostile_text", async () => {
  const quick = await engine();
  prepare(quick);
  const deep = "[".repeat(100_000) + "]".repeat(100_000);
  // QuickJS's own stack error (`SyntaxError`), not a host `RangeError` unwinding through wasm.
  expect(() => quick.callText("accept", deep)).toThrow(
    expect.objectContaining({ name: "SyntaxError", message: expect.stringMatching(/stack/i) }),
  );
  expect(() => quick.callText("accept", "{")).toThrow();
  expect(quick.call("accept", small(2))).toEqual({ ok: true });
});

test(
  "surface_bundle_frees_a_replaced_core",
  async () => {
    const quick = await engine();
    prepare(quick);
    const before = quick.usedBytes();
    const patches = 1000;
    for (let base = 1; base <= patches; base++) {
      const op = { op: "prop", id: "root/claim", path: "/label", value: `Claim ${base}` };
      const patch = { catalogId: catalog.catalogId, surfaceId: "small", base, revision: base + 1, ops: [op] };
      expect(quick.call("patch", { format: "liveframe/tree-patch/1", ...patch })).toEqual({ ok: true });
    }
    const after = quick.usedBytes();
    // The same validator, a new core: the way out for a long-lived surface in this engine (docs/renderer.md).
    quick.call("open", {});
    quick.call("accept", small());
    const replaced = quick.usedBytes();
    console.log(`QuickJS bytes: ${before} at first, ${after} after ${patches} patches, ${replaced} with a new core`);
    expect(replaced).toBeLessThan(before * 1.25);
  },
  WAIT,
);

test(
  "surface_bundle_agrees_with_the_corpus",
  async () => {
    const quick = await engine();
    const cases = (await loadCases()).filter(({ format }) => format === "ui-tree" || format === "tree-patch");
    expect(cases.length).toBeGreaterThan(120);
    for (const { label, format, doc, support, options, expect: wanted } of cases) {
      const input = { format, doc, support, limits: format === "ui-tree" ? options : undefined };
      const answer = quick.call("corpus", input) as { ok: boolean; errors?: { kind: string; pointer: string }[] };
      expect({ label, answer }).toEqual({ label, answer: bun("corpus", input) as never });
      expect({ label, ok: answer.ok }).toEqual({ label, ok: wanted.ok });
      if (!wanted.ok)
        expect({ label, errors: answer.errors?.map(({ kind, pointer }) => ({ kind, pointer })) }).toEqual({
          label,
          errors: wanted.errors.map(({ kind, pointer }) => ({ kind, pointer })),
        });
    }
    for (const name of ["bindings", "diff", "fine", "focus"]) {
      const file = new URL(import.meta.resolve(`@arnilo/liveframe/conformance/patch/${name}.json`));
      for (const vector of (await Bun.file(file).json()) as { name: string }[])
        expect({ name: vector.name, answer: quick.call("vector", vector) }).toEqual({
          name: vector.name,
          answer: bun("vector", vector),
        });
    }
  },
  WAIT,
);

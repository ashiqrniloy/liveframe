import { afterAll, expect, spyOn, test } from "bun:test";
import { num, obj, type Result, str, type UiTree, validateCapabilities, validateCatalog } from "@arnilo/liveframe";
import { canonicalJson, pack, type WidgetPackage } from "@arnilo/liveframe/pack";
import { inProcessRunner, templateRunner } from "@arnilo/liveframe/preview";
import runnerFixtures from "../../../../conformance/runner/fixtures.json" with { type: "json" };
import { quickjsRunner } from "../index.ts";
import type { BatchRequest, RenderRequest } from "../protocol.ts";
import {
  capabilities,
  catalog,
  codePackages,
  inputs,
  packages,
  renderOptions,
  templatePackage,
  textOf,
  value,
  widget,
} from "./fixtures.ts";

/** The hostile probes get a short limit per render; every render that must succeed gets a long one. */
const short = { ...renderOptions, timeoutMs: 100 };
const long = { ...renderOptions, timeoutMs: 5000 };
const runners: { close(): void }[] = [];
async function open(options: Parameters<typeof quickjsRunner>[0] = {}) {
  const runner = await quickjsRunner(options);
  runners.push(runner);
  return runner;
}
afterAll(() => {
  for (const runner of runners) runner.close();
});

test("quickjs_matches_render_for_every_proof_scenario", async () => {
  const runner = await open({ timeoutMs: 5000 });
  const reference = inProcessRunner();
  let scenarios = 0;
  for (const pkg of codePackages) {
    for (const scenario of pkg.scenarios) {
      const input = {
        params: scenario.params,
        state: scenario.state ?? pkg.manifest.initialState,
        context: scenario.context,
        data: scenario.data,
        actions: scenario.actions ?? {},
      };
      const [actual, expected] = await Promise.all([
        runner.render(pkg, input, long),
        reference.render(pkg, input, long),
      ]);
      expect(expected.ok).toBe(true);
      expect(actual.ok, `${pkg.manifest.id} / ${scenario.name}`).toBe(true);
      if (actual.ok && expected.ok) expect(canonicalJson(actual.value)).toBe(canonicalJson(expected.value));
      scenarios++;
    }
  }
  expect(scenarios).toBeGreaterThanOrEqual(25);
}, 20000);

test("quickjs_thrown_text_is_not_returned", async () => {
  const runner = await open({ timeoutMs: 5000 });
  for (const [source, name] of [
    ['export default (inputs) => { throw new Error(JSON.stringify(inputs) + "private-detail"); };', "Error"],
    ['throw new TypeError("private-detail"); export default () => show("unused");', "TypeError"],
    ['throw "private-detail"; export default () => show("unused");', "a non-Error value"],
    ['export default () => { throw new Error("private-detail: stack overflow"); };', "Error"],
  ]) {
    if (!source) throw new Error("Missing widget source");
    const pkg = widget("t.throws", source);
    const result = await runner.render(pkg, inputs, long);
    expect(result).toMatchObject({ ok: false, errors: [{ kind: "render-failed", message: `Widget threw ${name}` }] });
    expect(JSON.stringify(result)).not.toContain("private-detail");
    const debug = await runner.render(pkg, inputs, { ...long, debug: true });
    expect(!debug.ok && debug.errors[0]?.debug).toContain("private-detail");
  }
});

test("quickjs_infinite_loop_limit_exceeded", async () => {
  const runner = await open();
  const result = await runner.render(widget("t.loop", "export default () => { for (;;) {} };"), inputs, short);
  expect(result.ok).toBe(false);
  expect(!result.ok && result.errors[0]).toMatchObject({ kind: "limit-exceeded" });
  expect(textOf(result)).toContain("timeout");
}, 5000);

test("quickjs_memory_bomb_limit_exceeded", async () => {
  const runner = await open({ timeoutMs: 5000, memoryBytes: 8 << 20 });
  const result = await runner.render(
    widget(
      "t.memory",
      "export default () => { const held: unknown[] = []; for (;;) held.push(new Array(1 << 20).fill(1)); };",
    ),
    inputs,
    renderOptions,
  );
  expect(!result.ok && result.errors[0]).toMatchObject({ kind: "limit-exceeded" });
  expect(textOf(result)).toContain("memory");
});

const MEMORY = { kind: "limit-exceeded" as const, pointer: "", message: "Render stopped: memory" };

test("quickjs_large_allocations_count_toward_the_memory_limit", async () => {
  const runner = await open({ timeoutMs: 20_000 });
  // 128 MiB each, under the 64 MiB default; no single allocation is near the limit.
  for (const [name, source] of [
    [
      "buffers",
      "export default () => { const held: unknown[] = []; for (let i = 0; i < 128; i++) held.push(new Uint8Array(1 << 20)); return show(held.length); };",
    ],
    [
      "strings",
      "export default () => { const held: string[] = []; for (let i = 0; i < 128; i++) held.push(String(i % 10).repeat(1 << 20)); return show(held.length); };",
    ],
    [
      "arrays",
      "export default () => { const held: unknown[] = []; for (let i = 0; i < 128; i++) held.push(new Array(1 << 16).fill(i)); return show(held.length); };",
    ],
  ] as const) {
    const result = await runner.render(widget(`t.${name}`, source), inputs, renderOptions);
    expect(!result.ok && result.errors, name).toEqual([MEMORY]);
  }
  expect(
    textOf(await runner.render(widget("t.after", 'export default () => show("ok");'), inputs, renderOptions)),
  ).toBe("ok");
}, 90_000);

test("quickjs_memory_exhausted_by_small_values_is_limit_exceeded", async () => {
  const runner = await open({ timeoutMs: 20_000 });
  // Nested arrays fill the memory so far that QuickJS cannot build its error and throws `null`.
  const fill = "let head: unknown = null; for (;;) head = [head];";
  for (const source of [`export default () => { ${fill} };`, `${fill}\nexport default () => show("unused");`]) {
    const result = await runner.render(widget("t.small", source), inputs, renderOptions);
    expect(!result.ok && result.errors).toEqual([MEMORY]);
  }
  // A refusal the widget caught does not turn a later time stop into a memory stop.
  const loops = widget(
    "t.caught-loop",
    "export default () => { const held: unknown[] = []; try { for (;;) held.push(new Uint8Array(1 << 20)); } catch {} for (;;) {} };",
  );
  expect(textOf(await runner.render(loops, inputs, { ...renderOptions, timeoutMs: 1500 }))).toContain("timeout");
}, 90_000);

test("quickjs_stack_overflow_limit_exceeded", async () => {
  const runner = await open({ timeoutMs: 5000 });
  const result = await runner.render(
    widget("t.stack", "const f = (n: number): number => f(n + 1) + 1;\nexport default () => show(f(0));"),
    inputs,
    renderOptions,
  );
  expect(!result.ok && result.errors[0]).toMatchObject({ kind: "limit-exceeded" });
  expect(textOf(result)).toContain("stack");
  expect(textOf(await runner.render(widget("t.ok", 'export default () => show("ok");'), inputs, long))).toBe("ok");
});

test("quickjs_native_hold_is_killed_and_recovers", async () => {
  const runner = await open();
  const hold = widget("t.hold", 'export default () => show("a".repeat(1e7).indexOf("a".repeat(5e6) + "b"));');
  const held = await runner.render(hold, inputs, short);
  expect(!held.ok && held.errors[0]).toMatchObject({ kind: "limit-exceeded" });
  const recovered = await runner.render(widget("t.ok", 'export default () => show("ok");'), inputs, long);
  expect(textOf(recovered)).toBe("ok");
  // Twice: the replacement child is as killable as the first.
  expect((await runner.render(hold, inputs, short)).ok).toBe(false);
  expect(textOf(await runner.render(widget("t.ok", 'export default () => show("ok");'), inputs, long))).toBe("ok");
}, 5000);

test("quickjs_no_host_globals", async () => {
  const runner = await open({ timeoutMs: 5000 });
  const names = [
    "fetch",
    "process",
    "Bun",
    "Deno",
    "require",
    "module",
    "setTimeout",
    "console",
    "WebAssembly",
    "TextEncoder",
    "structuredClone",
    "performance",
    "Worker",
  ];
  const probe = widget(
    "t.globals",
    `const g: any = globalThis; const seen = ${JSON.stringify(names)}.filter((name) => typeof g[name] !== "undefined");
let escaped = "none"; try { escaped = typeof (g.constructor.constructor("return this")() as any).process; } catch {}
export default () => show(seen.join(",") + "|" + escaped);`,
  );
  expect(textOf(await runner.render(probe, inputs, renderOptions))).toBe("|undefined");
});

test("quickjs_no_state_between_renders", async () => {
  const counter =
    'let calls = 0; export default () => show(++calls + "/" + ((globalThis as any).__n = ((globalThis as any).__n ?? 0) + 1));';
  const fresh = await open({ timeoutMs: 5000 });
  const a = widget("t.counter", counter);
  for (let i = 0; i < 3; i++) expect(textOf(await fresh.render(a, inputs, renderOptions))).toBe("1/1");
});

test("quickjs_reuse_package_keeps_state_per_package", async () => {
  const counter = (id: string) => widget(id, "let calls = 0; export default () => show(++calls);");
  const kept = await open({ timeoutMs: 5000, reuse: "package", maxRuntimes: 2 });
  const [a, b, c] = [counter("t.a"), counter("t.b"), counter("t.c")] as const;
  const next = async (pkg: typeof a) => textOf(await kept.render(pkg, inputs, renderOptions));
  expect([await next(a), await next(a), await next(b), await next(a)]).toEqual(["1", "2", "1", "3"]);
  // Two runtimes are kept: rendering c evicts the least recently used (b).
  expect(await next(c)).toBe("1");
  expect(await next(b)).toBe("1");
});

test("quickjs_reuse_package_drops_a_runtime_after_a_failure", async () => {
  const kept = await open({ reuse: "package" });
  const loop = widget(
    "t.flaky",
    "let calls = 0; export default () => { if (++calls === 2) for (;;) {} return show(calls); };",
  );
  expect(textOf(await kept.render(loop, inputs, long))).toBe("1");
  expect((await kept.render(loop, inputs, short)).ok).toBe(false);
  // The interrupted runtime is gone: the count starts again.
  expect(textOf(await kept.render(loop, inputs, long))).toBe("1");
});

test("quickjs_reuse_package_drops_a_runtime_that_ran_out_of_memory", async () => {
  const kept = await open({ reuse: "package", timeoutMs: 20_000 });
  const greedy = widget(
    "t.greedy",
    "let calls = 0; const held: unknown[] = [];\nexport default () => { calls++; if (calls === 2) { try { for (;;) held.push(new Uint8Array(1 << 20)); } catch {} } return show(calls); };",
  );
  const next = async () => textOf(await kept.render(greedy, inputs, renderOptions));
  // The second render catches the refusal and still answers; its full runtime is not kept.
  expect([await next(), await next(), await next()]).toEqual(["1", "2", "1"]);
}, 90_000);

test("quickjs_host_revalidates_a_forged_tree", async () => {
  const runner = await open({ timeoutMs: 5000 });
  const forging = widget(
    "t.forge",
    'JSON.stringify = () => \'{"ok":true,"value":{"forged":"FORGED"}}\';\nexport default () => show("ok");',
  );
  const result = await runner.render(forging, inputs, renderOptions);
  expect(result.ok).toBe(false);
  expect(JSON.stringify(result)).not.toContain('FORGED"}');
  const bad = await runner.render(
    widget(
      "t.forge-errors",
      'JSON.stringify = () => \'{"ok":false,"errors":[{"kind":"made-up","pointer":"","message":"x"}]}\';\nexport default () => show("ok");',
    ),
    inputs,
    renderOptions,
  );
  expect(!bad.ok && bad.errors[0]).toMatchObject({
    kind: "render-failed",
    message: "The sandbox returned a malformed result",
  });
});

test("quickjs_renders_templates_on_the_host", async () => {
  const runner = await open();
  const scenario = templatePackage.scenarios[0];
  if (!scenario) throw new Error("scenario");
  const input = {
    params: scenario.params,
    state: templatePackage.manifest.initialState,
    context: scenario.context,
    data: scenario.data,
    actions: {},
  };
  const [actual, expected] = await Promise.all([
    runner.render(templatePackage, input, renderOptions),
    templateRunner().render(templatePackage, input, renderOptions),
  ]);
  expect(actual.ok).toBe(true);
  if (actual.ok && expected.ok) expect(canonicalJson(actual.value)).toBe(canonicalJson(expected.value));
});

test("quickjs_refuses_a_tampered_package_before_loading", async () => {
  const runner = await open();
  const ok = widget("t.tamper", 'export default () => show("ok");');
  const result = await runner.render({ ...ok, code: `for (;;) {}\n${ok.code}` } as typeof ok, inputs, renderOptions);
  expect(!result.ok && result.errors[0]).toMatchObject({ kind: "hash-mismatch" });
});

test("quickjs_close_settles_and_refuses", async () => {
  const runner = await quickjsRunner({ timeoutMs: 5000 });
  const loop = runner.render(widget("t.close", "export default () => { for (;;) {} };"), inputs, renderOptions);
  await Bun.sleep(100);
  runner.close();
  const closed = await loop;
  expect(!closed.ok && closed.errors[0]).toMatchObject({ kind: "render-failed", message: "Runner closed" });
  const after = await runner.render(packages[0] as never, inputs, renderOptions);
  expect(!after.ok && after.errors[0]).toMatchObject({ message: "Runner closed" });
});

test("quickjs_rejects_invalid_options", async () => {
  await expect(quickjsRunner({ timeoutMs: 0 })).rejects.toThrow(RangeError);
  await expect(quickjsRunner({ memoryBytes: 1.5 })).rejects.toThrow(RangeError);
  await expect(quickjsRunner({ memoryBytes: 2 ** 31 + 1 })).rejects.toThrow(RangeError);
  await expect(quickjsRunner({ concurrency: 0 })).rejects.toThrow(RangeError);
  await expect(quickjsRunner({ concurrency: 33 })).rejects.toThrow(RangeError);
});

test("changed_capabilities_recompile_in_a_kept_runtime", async () => {
  const numCaps = value(
    validateCapabilities({
      ...capabilities,
      actions: {
        ...capabilities.actions,
        "test.act": { description: "Numeric test action", args: obj({ n: num() }) },
      },
    }),
  );
  const strCaps = value(
    validateCapabilities({
      ...capabilities,
      actions: {
        ...capabilities.actions,
        "test.act": { description: "String test action", args: obj({ n: str({ maxLength: 32 }) }) },
      },
    }),
  );
  const pkg = value(
    pack(
      {
        files: {
          "entry.ts":
            'import { action, jsx, primitive } from "@arnilo/liveframe/sdk";\nexport default () => jsx(primitive("button"), { label: "Go", onPress: action("test.act", { n: 1 }) });',
        },
        entry: "entry.ts",
        manifest: {
          format: "liveframe-manifest/1",
          id: "t.caps",
          version: "1",
          catalogId: catalog.catalogId,
          params: obj({}),
          state: obj({}),
          context: obj({}),
          initialState: {},
          sources: {},
          actions: ["test.act"],
        },
        scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
      },
      { catalog, capabilities: numCaps },
    ),
  );
  const kept = await open({ timeoutMs: 5000, reuse: "package" });
  const first = await kept.render(pkg, inputs, { catalog, capabilities: numCaps, surfaceId: "s", revision: 1 });
  expect(first.ok).toBe(true);
  const changed = await kept.render(pkg, inputs, { catalog, capabilities: strCaps, surfaceId: "s", revision: 2 });
  expect(changed.ok).toBe(false);
  expect(!changed.ok && changed.errors[0]).toMatchObject({ kind: "invalid-prop" });
  const restored = await kept.render(pkg, inputs, { catalog, capabilities: numCaps, surfaceId: "s", revision: 3 });
  expect(restored.ok).toBe(true);
});

test("reuse_none_is_unchanged", async () => {
  const fresh = await open({ timeoutMs: 5000, reuse: "none" });
  const reference = inProcessRunner();
  const fCatalog = runnerFixtures.catalog as typeof catalog;
  const fCapabilities = runnerFixtures.capabilities as typeof capabilities;
  const fPackages = runnerFixtures.packages as Record<string, WidgetPackage>;
  const fLibs = runnerFixtures.libraries as Record<string, WidgetPackage>;
  for (const probe of runnerFixtures.probes) {
    if (!probe.expect.ok || probe.tier !== "contract") continue;
    const pkg = fPackages[probe.package];
    if (!pkg) throw new Error(`Missing fixture package ${probe.package}`);
    const libraries = probe.libraries?.map((id) => {
      const lib = fLibs[id];
      if (!lib) throw new Error(`Missing fixture library ${id}`);
      return lib;
    });
    const opts = {
      catalog: fCatalog,
      capabilities: fCapabilities,
      surfaceId: "runner",
      revision: 1,
      timeoutMs: 5000,
      ...(libraries ? { libraries } : {}),
    };
    const [actual, expected] = await Promise.all([
      fresh.render(pkg, runnerFixtures.inputs, opts),
      reference.render(pkg, runnerFixtures.inputs, opts),
    ]);
    expect(expected.ok).toBe(true);
    expect(actual.ok, probe.package).toBe(true);
    if (actual.ok && expected.ok) expect(JSON.stringify(actual.value)).toBe(JSON.stringify(expected.value));
  }
});

// Plan 050 Task 4: the configuration is sent once per child and key.

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}
const frozenCatalog = deepFreeze(value(validateCatalog(JSON.parse(JSON.stringify(catalog)))));
const frozenCapabilities = (args: ReturnType<typeof obj>) =>
  deepFreeze(
    value(
      validateCapabilities({
        ...JSON.parse(JSON.stringify(capabilities)),
        actions: { ...capabilities.actions, "test.act": { description: "Test action", args } },
      }),
    ),
  );
const numberCaps = frozenCapabilities(obj({ n: num() }));
const stringCaps = frozenCapabilities(obj({ n: str({ maxLength: 32 }) }));
/** Presses `test.act` with `{ n: 1 }`: valid under `numberCaps`, an `invalid-prop` under `stringCaps`. */
const pressing = value(
  pack(
    {
      files: {
        "entry.ts":
          'import { action, jsx, primitive } from "@arnilo/liveframe/sdk";\nexport default () => jsx(primitive("button"), { label: "Go", onPress: action("test.act", { n: 1 }) });',
      },
      entry: "entry.ts",
      manifest: {
        format: "liveframe-manifest/1",
        id: "t.press",
        version: "1",
        catalogId: catalog.catalogId,
        params: obj({}),
        state: obj({}),
        context: obj({}),
        initialState: {},
        sources: {},
        actions: ["test.act"],
      },
      scenarios: [{ name: "default", params: {}, context: {}, data: {} }],
    },
    { catalog, capabilities: numberCaps },
  ),
);
const installed = (capabilities: typeof numberCaps, revision = 1) => ({
  catalog: frozenCatalog,
  capabilities,
  surfaceId: "s",
  revision,
  timeoutMs: 5000,
});

const spawn = Bun.spawn;
/** Records every render message a runner opened inside `body` sends; `rewrite` may change one on its way. */
async function spying(
  body: (sent: RenderRequest[]) => Promise<void>,
  rewrite: (message: RenderRequest, index: number) => RenderRequest = (message) => message,
) {
  const sent: RenderRequest[] = [];
  const spy = spyOn(Bun, "spawn").mockImplementation(((...args: Parameters<typeof spawn>) => {
    const proc = spawn(...args);
    const send = proc.send.bind(proc);
    proc.send = (message: RenderRequest) => {
      sent.push(message);
      return send(rewrite(message, sent.length - 1));
    };
    return proc;
  }) as typeof spawn);
  try {
    await body(sent);
  } finally {
    spy.mockRestore();
  }
}
const carrying = (sent: RenderRequest[]) => sent.filter((message) => message.config !== undefined).length;

test("configuration_is_sent_once_per_child", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000 });
    for (let i = 0; i < 20; i++)
      expect((await runner.render(pressing, inputs, installed(numberCaps, i))).ok).toBe(true);
    expect(sent).toHaveLength(20);
    expect(carrying(sent)).toBe(1);
    expect(new Set(sent.map((message) => message.configKey)).size).toBe(1);
  });
}, 30000);

test("an_unfrozen_configuration_is_sent_with_every_render", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000 });
    for (let i = 0; i < 3; i++)
      expect(textOf(await runner.render(widget("t.ok", 'export default () => show("ok");'), inputs, long))).toBe("ok");
    expect(carrying(sent)).toBe(3);
    expect(sent.every((message) => message.configKey === undefined)).toBe(true);
  });
});

test("a_replaced_child_is_configured_again", async () => {
  await spying(
    async (sent) => {
      const runner = await open();
      const hold = widget("t.hold", 'export default () => show("a".repeat(1e7).indexOf("a".repeat(5e6) + "b"));');
      expect((await runner.render(pressing, inputs, installed(numberCaps))).ok).toBe(true);
      const held = await runner.render(hold, inputs, { ...installed(numberCaps), timeoutMs: 100 });
      expect(!held.ok && held.errors[0]).toMatchObject({ kind: "limit-exceeded" });
      expect((await runner.render(pressing, inputs, installed(numberCaps, 2))).ok).toBe(true);
      // The first child got it once; the replacement got it with its first render.
      expect(sent.map((message) => message.config !== undefined)).toEqual([true, false, true]);
    },
    // The child is told a 60 s limit for the hold, so only the host's kill ends it and a child is always replaced.
    (message) =>
      message.code.includes("indexOf(") ? { ...message, limits: { ...message.limits, timeoutMs: 60000 } } : message,
  );
}, 5000);

test("two_installs_share_one_child", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000, reuse: "package" });
    for (let i = 0; i < 3; i++) {
      expect((await runner.render(pressing, inputs, installed(numberCaps, i))).ok).toBe(true);
      const other = await runner.render(pressing, inputs, installed(stringCaps, i));
      expect(!other.ok && other.errors[0]).toMatchObject({ kind: "invalid-prop" });
    }
    expect(carrying(sent)).toBe(2);
    const keys = sent.map((message) => message.configKey);
    expect(new Set(keys).size).toBe(2);
    expect(keys.filter((_, i) => i % 2 === 0).every((key) => key === keys[0])).toBe(true);
    // Each message's configuration is the one its key was first sent with.
    const texts = new Map(sent.filter((m) => m.config).map((m) => [m.configKey, JSON.parse(m.config as string)]));
    expect(texts.get(keys[0])?.capabilities).toEqual(numberCaps);
    expect(texts.get(keys[1])?.capabilities).toEqual(stringCaps);
  });
});

test("a_child_that_lost_the_configuration_is_sent_it_again", async () => {
  await spying(
    async (sent) => {
      const runner = await open({ timeoutMs: 5000 });
      const first = await runner.render(pressing, inputs, installed(numberCaps));
      expect(first.ok ? [] : first.errors).toEqual([]);
      // The first message lost its text, so the child answered "configuration unknown" and the host asked again.
      expect(sent.map((message) => message.config !== undefined)).toEqual([true, true]);
      expect((await runner.render(pressing, inputs, installed(numberCaps, 2))).ok).toBe(true);
      expect(carrying(sent)).toBe(2);
    },
    (message, index) => {
      if (index !== 0) return message;
      const { config: _dropped, ...rest } = message;
      return rest;
    },
  );
});

test("a_wrong_configuration_yields_a_rejected_tree", async () => {
  // The host installs `stringCaps`; the child is told `numberCaps`, builds the button and returns it.
  const wrong = JSON.stringify({ catalog: frozenCatalog, capabilities: numberCaps });
  await spying(
    async () => {
      const runner = await open({ timeoutMs: 5000 });
      const result = await runner.render(pressing, inputs, installed(stringCaps));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.errors[0]).toMatchObject({ kind: "invalid-prop" });
    },
    (message) => (message.config === undefined ? message : { ...message, config: wrong }),
  );
});

// Plan 050 T5: `renderMany` sends a batch to the child in one message (LF-32).
type Sent = RenderRequest | BatchRequest;
const jobsOf = (message: Sent | undefined): readonly RenderRequest[] =>
  message === undefined ? [] : message.type === "batch" ? message.jobs : [message];
const pressingAt = (revision: number) => ({ pkg: pressing, inputs, options: installed(numberCaps, revision) });
const revisionOf = (result: Result<UiTree> | undefined) => (result?.ok ? result.value.revision : result);

test("render_many_answers_in_job_order_in_one_message", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000 });
    const results = await runner.renderMany([1, 2, 3, 4, 5, 6].map(pressingAt));
    expect(results.map(revisionOf)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(sent).toHaveLength(1);
    expect((sent[0] as Sent).type).toBe("batch");
    // The configuration rides on the first job of its key only.
    expect(jobsOf(sent[0]).map((job) => job.config !== undefined)).toEqual([true, false, false, false, false, false]);
    expect(await runner.renderMany([])).toEqual([]);
    expect(sent).toHaveLength(1);
  });
});

test("a_killed_job_is_stopped_and_the_rest_answer_on_the_replacement_child", async () => {
  const loop = widget("t.batch-loop", "export default () => { for (;;) {} };");
  // The child is told a long limit for the loop, so only the host's hard deadline can end it: a kill.
  const unbounded = (message: Sent) =>
    ({
      ...message,
      ...(message.type === "batch"
        ? {
            jobs: message.jobs.map((job) =>
              job.code.includes("for (;;)") ? { ...job, limits: { ...job.limits, timeoutMs: 60000 } } : job,
            ),
          }
        : {}),
    }) as RenderRequest;
  await spying(
    async (sent) => {
      const runner = await open({ timeoutMs: 5000 });
      const results = await runner.renderMany([
        pressingAt(1),
        { pkg: loop, inputs, options: { ...installed(numberCaps), timeoutMs: 100 } },
        pressingAt(3),
        pressingAt(4),
      ]);
      expect([0, 2, 3].map((i) => revisionOf(results[i]))).toEqual([1, 3, 4]);
      expect(!results[1]?.ok && results[1]?.errors[0]).toMatchObject({
        kind: "limit-exceeded",
        message: "Render stopped: timeout (killed after 200 ms)",
      });
      // The two jobs behind the kill went to a new child, which was sent the configuration again.
      expect(sent.map((message) => jobsOf(message).length)).toEqual([4, 2]);
      expect(jobsOf(sent[1]).map((job) => job.config !== undefined)).toEqual([true, false]);
    },
    (message) => unbounded(message as Sent),
  );
}, 10000);

test("a_batch_answers_templates_and_refusals_without_the_child", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000 });
    const scenario = templatePackage.scenarios[0] as WidgetPackage["scenarios"][number];
    const templateInputs = {
      params: scenario.params,
      state: templatePackage.manifest.initialState,
      context: scenario.context,
      data: scenario.data,
      actions: {},
    };
    const tampered = { ...pressing, hash: "0".repeat(64) };
    const [template, refused, rendered] = await runner.renderMany([
      { pkg: templatePackage, inputs: templateInputs, options: long },
      { pkg: tampered, inputs, options: installed(numberCaps) },
      pressingAt(7),
    ]);
    expect(template?.ok).toBe(true);
    expect(!refused?.ok && refused?.errors[0]?.kind).toBe("hash-mismatch");
    expect(revisionOf(rendered)).toBe(7);
    // Only the one code job reached the child, as a plain render.
    expect(sent.map((message) => (message as Sent).type)).toEqual(["render"]);
  });
});

// Plan 050 T6: a pool of children (LF-32).
const holdCode = 'export default () => show("a".repeat(1e7).indexOf("a".repeat(5e6) + "b"));';
const holdWidget = widget("t.pool-held", holdCode);
/** About a second of work in the child: a render that is still running while another starts. */
/** The slow render must outlive a kill, not be fast: on a loaded machine it takes over 10 s. */
const slowest = { ...renderOptions, timeoutMs: 40_000 };
const slowCode =
  "export default () => { let x = 0; for (let i = 0; i < 5e7; i++) x += i; return show(String(x > 0)); };";

test("a_held_render_does_not_delay_another_at_concurrency_two", async () => {
  const runner = await open({ concurrency: 2 });
  let heldSettled = false;
  const held = runner.render(widget("t.pool-hold", holdCode), inputs, long);
  held.then(() => {
    heldSettled = true;
  });
  expect(textOf(await runner.render(widget("t.pool-ok", 'export default () => show("ok");'), inputs, long))).toBe("ok");
  // The hold runs under a 5 s limit: a runner that serialises answers only after it.
  expect(heldSettled).toBe(false);
  runner.close();
  expect(!(await held).ok).toBe(true);
}, 10000);

/**
 * Records the child processes the runners opened inside `body` start. The child is told a 60 s limit for the
 * hold, so only the host's hard deadline ends it: a kill, never QuickJS's own interrupt.
 */
async function spawned(body: (procs: Bun.Subprocess[]) => Promise<void>) {
  const procs: Bun.Subprocess[] = [];
  const spy = spyOn(Bun, "spawn").mockImplementation(((...args: Parameters<typeof spawn>) => {
    const proc = spawn(...args);
    const send = proc.send.bind(proc);
    proc.send = (message: Sent) =>
      send(
        message.type === "render" && message.code.includes("indexOf(")
          ? { ...message, limits: { ...message.limits, timeoutMs: 60000 } }
          : message,
      );
    procs.push(proc);
    return proc;
  }) as typeof spawn);
  try {
    await body(procs);
  } finally {
    spy.mockRestore();
  }
}

test("each_child_is_replaced_on_its_own", async () => {
  await spawned(async (procs) => {
    const runner = await open({ concurrency: 2 });
    expect(procs).toHaveLength(2);
    const slow = runner.render(widget("t.pool-slow", slowCode), inputs, slowest);
    const held = await runner.render(holdWidget, inputs, short);
    expect(!held.ok && held.errors[0]).toMatchObject({ kind: "limit-exceeded" });
    // The held child was killed; the slow render on the other child was not touched.
    expect(textOf(await slow)).toBe("true");
    expect(procs.map((proc) => proc.killed)).toEqual([false, true]);
    // A batch of two reaches both slots: the killed one starts its replacement.
    const ok = widget("t.pool-ok", 'export default () => show("ok");');
    const both = await runner.renderMany([1, 2].map(() => ({ pkg: ok, inputs, options: long })));
    expect(both.map(textOf)).toEqual(["ok", "ok"]);
    expect(procs).toHaveLength(3);
    expect(procs[2]?.killed).toBe(false);
  });
}, 60_000);

test("package_reuse_prefers_the_child_that_holds_the_runtime", async () => {
  const runner = await open({ concurrency: 2, reuse: "package" });
  const counter = widget("t.pool-counter", "let calls = 0; export default () => show(++calls);");
  const slow = runner.render(widget("t.pool-slow", slowCode), inputs, slowest);
  // The first child is busy, so the counter starts on the second.
  expect(textOf(await runner.render(counter, inputs, long))).toBe("1");
  await slow;
  // Both are idle now: the counter goes back to the child that holds its runtime.
  expect(textOf(await runner.render(counter, inputs, long))).toBe("2");
  expect(textOf(await runner.render(counter, inputs, long))).toBe("3");
}, 60_000);

test("render_many_spreads_a_batch_across_children", async () => {
  await spying(async (sent) => {
    const runner = await open({ timeoutMs: 5000, concurrency: 2 });
    const results = await runner.renderMany([1, 2, 3, 4].map(pressingAt));
    expect(results.map(revisionOf)).toEqual([1, 2, 3, 4]);
    // Each child got half the batch in one message, with the configuration on its first job.
    expect(sent.map((message) => jobsOf(message).map((job) => job.config !== undefined))).toEqual([
      [true, false],
      [true, false],
    ]);
  });
});

test("close_stops_every_child", async () => {
  await spawned(async (procs) => {
    const runner = await quickjsRunner({ concurrency: 3 });
    const held = runner.render(widget("t.pool-close", holdCode), inputs, long);
    expect(procs).toHaveLength(3);
    runner.close();
    expect(await held).toMatchObject({ ok: false, errors: [{ message: "Runner closed" }] });
    await Promise.all(procs.map((proc) => proc.exited));
    expect(procs.every((proc) => proc.killed)).toBe(true);
  });
}, 10000);

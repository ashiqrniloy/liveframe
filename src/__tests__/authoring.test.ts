import { expect, spyOn, test } from "bun:test";
import {
  arr,
  LiveframeFailure,
  num,
  obj,
  sourceOutcome,
  str,
  type UiNode,
  type UiTree,
  validateCapabilities,
} from "@arnilo/liveframe";
import { createAuthoring } from "@arnilo/liveframe/authoring";
import { pack } from "@arnilo/liveframe/pack";
import type { PreviewBinding } from "@arnilo/liveframe/preview";
import { inProcessRunner } from "@arnilo/liveframe/preview";
import { ephemeralManifest } from "@arnilo/liveframe/sdk";
import {
  generate,
  generateDefinitions,
  generateDigest,
  generateElementsSchema,
  generateTemplateSchema,
} from "@arnilo/liveframe/sdk/gen";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import * as sucrase from "sucrase";
import * as manifests from "../formats/manifest.ts";
import { validateManifestShape } from "../formats/manifest.ts";
import { fakeCapture } from "./fixtures/capture-backend.ts";
import { agentHomeTemplate } from "./fixtures/templates/agent-home.ts";
import { drafts, packageOptions, value } from "./fixtures/widgets/drafts.ts";

const draft = { ...drafts[0]!, manifest: value(validateManifestShape(drafts[0]!.manifest)) };
const options = () => ({ ...packageOptions, runner: inProcessRunner() });

test("oversized_inline_draft_is_refused_before_transpile", async () => {
  const a = createAuthoring(options());
  const transform = spyOn(sucrase, "transform");
  const shape = spyOn(manifests, "validateManifestShape");
  const source = "export default () => null;";
  try {
    value(await a.packDraft({ ...draft, files: { [draft.entry]: source } }));
    expect(transform).toHaveBeenCalled();
    expect(shape).toHaveBeenCalled();
    transform.mockClear();
    transform.mockImplementation(() => {
      throw new Error("An oversized draft reached the transpiler");
    });
    shape.mockClear();
    const files = { [draft.entry]: source.padEnd(9 * 1024 * 1024) };
    expect(await a.packDraft({ ...draft, files })).toMatchObject({
      ok: false,
      errors: [{ kind: "limit-exceeded", pointer: "/files" }],
    });
    expect(transform).not.toHaveBeenCalled();
    expect(shape).not.toHaveBeenCalled();
    expect((await a.renderScenarios()).ok).toBe(true);
  } finally {
    transform.mockRestore();
    shape.mockRestore();
    await a.close();
  }
});

test("too_many_draft_files_is_limit_exceeded", async () => {
  const a = createAuthoring(options());
  const files = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`${i}.ts`, " "]));
  try {
    expect(await a.packDraft({ ...draft, files, entry: "0.ts" })).toMatchObject({
      ok: false,
      errors: [{ kind: "limit-exceeded", pointer: "/files" }],
    });
  } finally {
    await a.close();
  }
});

test("draft_at_the_bound_packs", async () => {
  const a = createAuthoring(options());
  const files = Object.fromEntries(Array.from({ length: 63 }, (_, i) => [`${i}.ts`, "// é"]));
  const entrySource = "export default () => null;";
  files[draft.entry] = entrySource;
  files["0.ts"] = "// é".padEnd(1048576 - 62 * 5 - entrySource.length - 1);
  try {
    value(await a.packDraft({ ...draft, files }));
    files["1.ts"] = "// é ";
    expect(await a.packDraft({ ...draft, files })).toMatchObject({
      ok: false,
      errors: [{ kind: "limit-exceeded", pointer: "/files" }],
    });
  } finally {
    await a.close();
  }
});

test("oversized_manifest_scenarios_or_template_is_refused", async () => {
  const a = createAuthoring(options());
  const text = "\n".repeat(300000);
  const manifest = { ...draft.manifest, description: text };
  const scenarios = [{ ...draft.scenarios[0]!, context: { text } }];
  try {
    for (const [pointer, input] of [
      ["/manifest", { ...draft, manifest: { ...manifest, description: text + text } }],
      ["/scenarios", { ...draft, manifest, scenarios }],
      ["/template", { manifest, scenarios: draft.scenarios, template: { text } }],
    ] as const) {
      expect(await a.packDraft(input)).toMatchObject({ ok: false, errors: [{ kind: "limit-exceeded", pointer }] });
    }
  } finally {
    await a.close();
  }
});

test("inline_draft_document_preflight_bounds_nesting", async () => {
  const a = createAuthoring(options());
  let nested: unknown = null;
  for (let i = 0; i < 513; i++) nested = [nested];
  try {
    expect(await a.packDraft({ manifest: draft.manifest, scenarios: draft.scenarios, template: nested })).toMatchObject(
      {
        ok: false,
        errors: [{ kind: "limit-exceeded", pointer: "/template" }],
      },
    );
  } finally {
    await a.close();
  }
});

/** A tree the validator accepts that is still over the authoring tool's 256 KiB result bound. */
const oversizedTree = (surfaceId: string, revision: number): UiTree => ({
  format: "liveframe/1",
  catalogId: packageOptions.catalog.catalogId,
  surfaceId,
  revision,
  root: {
    id: "root",
    kind: "stack",
    props: {},
    children: Array.from({ length: 8 }, (_, index) => ({
      id: `root/big-${index}`,
      kind: "text",
      props: { text: "😀".repeat(10000) },
    })),
  },
});

test("set_state_applies_offered_event_and_refuses_invalid_origins_and_actions", async () => {
  let binding!: PreviewBinding;
  let renders = 0;
  const delegate = inProcessRunner();
  const a = createAuthoring({
    ...options(),
    runner: {
      render(...args) {
        renders++;
        return delegate.render(...args);
      },
    },
    capture: fakeCapture().backend,
    preview: async (b) => {
      binding = b;
      return { url: "https://example.test", async close() {} };
    },
  });
  const input = drafts[4]!;
  const beforeRender = () =>
    expect(a.setState({ origin: { nodeId: "root", event: "onPress" } })).resolves.toMatchObject({
      ok: false,
      errors: [{ kind: "not-found", message: "Call render_scenarios with a scenario first" }],
    });
  try {
    await beforeRender();
    value(await a.packDraft(input));
    await a.renderScenarios();
    await beforeRender();
    const tree = value(await a.renderScenarios({ scenario: input.scenarios[0]!.name })) as UiTree;
    const nodes = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(nodes)];
    const all = nodes(tree.root);
    const query = all.find((n) => n.props.label === "Query")!;
    const literal = all.find((n) => n.props.label === "Select task:0")!;
    const action = all.find((n) => n.props.label === "Bound reason")!;
    await a.capturePreview();
    const log = binding.session.intents();
    for (const [input, kind, pointer] of [
      [{}, "invalid-document", "/origin"],
      [{ key: "query", value: "forged" }, "invalid-document", "/origin"],
      [{ origin: { nodeId: query.id } }, "invalid-document", "/origin/event"],
      [{ origin: { nodeId: "missing", event: "onChange" } }, "not-found", "/origin/nodeId"],
      [{ origin: { nodeId: query.id, event: "toString" } }, "undeclared-event", "/origin/event"],
      [{ origin: { nodeId: action.id, event: "onCommit" }, value: "reason" }, "invalid-prop", "/origin/event"],
      [{ origin: { nodeId: query.id, event: "onChange" }, value: 42 }, "invalid-prop", "/value"],
    ] as const) {
      expect(await a.setState(input as never)).toMatchObject({ ok: false, errors: [{ kind, pointer }] });
      expect(binding.session.intents()).toEqual(log);
    }
    // These calls share the draft queue, including checks that must not change selection.
    const count = renders;
    const next = value(await a.setState({ origin: { nodeId: query.id, event: "onChange" }, value: "kept" }));
    expect(renders).toBe(count + 1);
    const changed = a.setState({ origin: { nodeId: query.id, event: "onChange" }, value: "queued" });
    const checked = a.renderScenarios({ outcomes: true });
    value(await changed);
    expect(nodes(next.root).find((n) => n.props.label === "Query")?.props.value).toBe("kept");
    await checked;
    expect((await a.packDraft({ ...input, files: {} } as never)).ok).toBe(false);
    const selected = value(await a.setState({ origin: { nodeId: literal.id, event: "onPress" }, value: "ignored" }));
    expect(nodes(selected.root).some((n) => n.props.text === "Selected: task:0")).toBe(true);
    const snapshot = value(await binding.session.render({ scenario: input.scenarios[0]!.name, preserveState: true }));
    expect(nodes(snapshot.root).find((n) => n.props.label === "Query")?.props.value).toBe("queued");
    value(await a.setState({ origin: { nodeId: query.id, event: "onChange" }, value: "after snapshot" }));
    const reset = value(
      await a.renderScenarios({ scenario: input.scenarios[0]!.name, preserveState: true } as never),
    ) as UiTree;
    expect(nodes(reset.root).find((n) => n.props.label === "Query")?.props.value).toBe("");
    value(await a.packDraft(input));
    await beforeRender();
  } finally {
    await a.close();
  }
});

test("set_state_applies_a_from_local_event_with_value_as_the_local_read", async () => {
  const harness = drafts[4]!;
  const apply = `<Button key="apply" label="Apply" onPress={state.set("query", undefined, { fromLocal: "draft" })} />`;
  const files: Record<string, string> = harness.files;
  const widget = files["harness/widget.tsx"]!;
  const anchor = `<TextField label="Query" value={s.query} onChange={state.set("query")} />`;
  expect(widget).toContain(anchor);
  const input = {
    ...harness,
    files: { ...files, "harness/widget.tsx": widget.replace(anchor, `${anchor}\n      ${apply}`) },
    manifest: {
      ...(harness.manifest as Record<string, unknown>),
      local: {
        type: "object",
        properties: { draft: { type: "string", maxLength: 100 } },
        required: ["draft"],
        additionalProperties: false,
      },
      initialLocal: { draft: "" },
    },
  };
  const a = createAuthoring({ ...options(), capture: fakeCapture().backend });
  try {
    value(await a.packDraft(input as never));
    const tree = value(await a.renderScenarios({ scenario: input.scenarios[0]!.name })) as UiTree;
    const nodes = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(nodes)];
    const button = nodes(tree.root).find((n) => n.props.label === "Apply")!;
    expect(button.events?.onPress).toEqual({ type: "setState", key: "query", fromLocal: "draft" });
    const next = value(await a.setState({ origin: { nodeId: button.id, event: "onPress" }, value: "from local" }));
    expect(nodes(next.root).find((n) => n.props.label === "Query")?.props.value).toBe("from local");
    expect(await a.setState({ origin: { nodeId: button.id, event: "onPress" }, value: 42 })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop", pointer: "/value" }],
    });
  } finally {
    await a.close();
  }
});

test("set_state_bounds_the_rerendered_tree", async () => {
  const delegate = inProcessRunner();
  let large = false;
  const a = createAuthoring({
    ...options(),
    runner: {
      async render(...args) {
        const result = await delegate.render(...args);
        if (!large || !result.ok) return result;
        return { ok: true, value: oversizedTree(result.value.surfaceId, result.value.revision) };
      },
    },
  });
  try {
    const input = drafts[4]!;
    value(await a.packDraft(input));
    const tree = value(await a.renderScenarios({ scenario: input.scenarios[0]!.name })) as UiTree;
    const find = (node: UiNode): UiNode | undefined =>
      node.props.label === "Query" ? node : node.children?.map(find).find(Boolean);
    large = true;
    expect(
      await a.setState({ origin: { nodeId: find(tree.root)!.id, event: "onChange" }, value: "large" }),
    ).toMatchObject({
      ok: false,
      errors: [{ kind: "limit-exceeded", pointer: "/scenario" }],
    });
    expect(await a.setState({ origin: { nodeId: "root", event: "onChange" } })).toMatchObject({
      ok: false,
      errors: [{ kind: "not-found" }],
    });
  } finally {
    await a.close();
  }
});

test("generated_types_default_unchanged", async () => {
  const a = createAuthoring(options());
  try {
    const expected = {
      note: 'Save this as ui.gen.ts beside the widget and import from "./ui.gen".',
      types: generate(packageOptions.catalog),
    };
    expect(value(await a.generatedTypes())).toEqual(expected);
    expect(value(await a.generatedTypes({ module: "types" }))).toEqual(expected);
    expect(value(await a.generatedTypes({ module: "implementations" })).types).toBe(
      generateDefinitions(packageOptions.catalog),
    );
    expect(value(await a.generatedTypes({ module: "elementsSchema" })).types).toBe(
      generateElementsSchema(packageOptions.catalog),
    );
    for (const module of ["unknown", null, 42, {}, []])
      expect(await a.generatedTypes({ module } as never)).toMatchObject({
        ok: false,
        errors: [
          {
            kind: "invalid-document",
            pointer: "/module",
            expected: '"types", "implementations", "elementsSchema", "templateSchema", "digest"',
          },
        ],
      });
  } finally {
    await a.close();
  }
});

test("generated_types_returns_the_bound_form", async () => {
  const sales = arr(obj({ region: str({ maxLength: 32 }), total: num() }), { maxItems: 100 });
  const capabilities = {
    ...packageOptions.capabilities,
    sources: { "sales.byRegion": { description: "Sales by region.", params: obj({}), result: sales } },
  };
  const manifest = ephemeralManifest({
    catalogId: packageOptions.catalog.catalogId,
    actions: [],
    sources: { rows: { source: "sales.byRegion", params: {} } },
  });
  const a = createAuthoring({ ...options(), capabilities });
  try {
    const schema = value(await a.generatedTypes({ module: "templateSchema", manifest, bound: true }));
    expect(schema.types).toBe(generateTemplateSchema(packageOptions.catalog, { capabilities, manifest, bound: true }));
    expect(schema.note).toContain("bound.schema.json");
    const digest = value(await a.generatedTypes({ module: "digest", manifest, bound: true }));
    expect(digest.types).toBe(generateDigest(packageOptions.catalog, { capabilities, manifest, bound: true }));
    expect(await a.generatedTypes({ module: "digest", bound: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/manifest" }],
    });
    expect(await a.generatedTypes({ module: "types", manifest, bound: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/bound" }],
    });
  } finally {
    await a.close();
  }
});

test("generated_types_digest_supports_index_and_kinds", async () => {
  const a = createAuthoring(options());
  try {
    const index = value(await a.generatedTypes({ module: "digest", index: true }));
    expect(index.note).toContain("catalog.index.md");
    expect(index.types).toBe(
      generateDigest(packageOptions.catalog, { capabilities: packageOptions.capabilities, index: true }),
    );
    const slice = value(await a.generatedTypes({ module: "digest", kinds: ["button", "textField"] }));
    expect(slice.types).toBe(
      generateDigest(packageOptions.catalog, {
        capabilities: packageOptions.capabilities,
        kinds: ["button", "textField"],
      }),
    );
    expect(await a.generatedTypes({ module: "digest", index: true, kinds: ["button"] })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/index" }],
    });
    expect(await a.generatedTypes({ module: "digest", kinds: [] })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/kinds" }],
    });
    expect(await a.generatedTypes({ module: "digest", kinds: ["button", "nope"] })).toMatchObject({
      ok: false,
      errors: [{ kind: "unknown-component", pointer: "/kinds/1" }],
    });
    expect(await a.generatedTypes({ module: "types", index: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/index" }],
    });
    expect(await a.generatedTypes({ module: "elementsSchema", kinds: ["button"] })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/kinds" }],
    });
  } finally {
    await a.close();
  }
});

test("elements_schema_offers_navigate_under_the_servers_rule", async () => {
  // The digest names `navigate` under the server's rule, so the elements schema an agent validates against must too.
  const navigation = { schemes: [], relative: true } as const;
  const a = createAuthoring({ ...options(), capabilities: { ...packageOptions.capabilities, navigation } });
  try {
    const { types } = value(await a.generatedTypes({ module: "elementsSchema" }));
    expect(types).toBe(generateElementsSchema(packageOptions.catalog, { navigation }));
    expect(JSON.stringify(JSON.parse(types).$defs.intent)).toContain('"navigate"');
  } finally {
    await a.close();
  }
});

test("authoring_operations_match_mcp_tools", async () => {
  const a = createAuthoring(options());
  expect(value(await a.listPrimitives())).toEqual(packageOptions.catalog.definitions);
  expect(await a.listPrimitives({ kinds: ["missing"] })).toMatchObject({
    ok: false,
    errors: [{ kind: "unknown-component", pointer: "/kinds/0" }],
  });
  expect(value(await a.listVocabulary())).toEqual({
    catalogId: packageOptions.catalog.catalogId,
    vocabulary: packageOptions.catalog.vocabulary,
  });
  expect(value(await a.generatedTypes()).types).toBe(generate(packageOptions.catalog));
  expect(value(await a.listCapabilities()).sources).toEqual(packageOptions.capabilities.sources);
  expect(await a.renderScenarios()).toMatchObject({ ok: false, errors: [{ kind: "not-found" }] });
  const packed = value(await a.packDraft(draft));
  expect(packed).toMatchObject({ id: draft.manifest.id, scenarios: draft.scenarios.map((s) => s.name) });
  expect(value(await a.renderScenarios())).toEqual(
    draft.scenarios.map((s) => expect.objectContaining({ scenario: s.name, ok: true })),
  );
  expect(await a.renderScenarios({ scenario: draft.scenarios[0]!.name })).toMatchObject({
    ok: true,
    value: { root: { kind: expect.any(String) } },
  });
  expect(await a.packDraft({ ...draft, manifest: {} } as never)).toMatchObject({
    ok: false,
    errors: expect.arrayContaining([expect.objectContaining({ pointer: "/manifest/format" })]),
  });
  expect((await a.renderScenarios()).ok).toBe(true);
  expect(await a.renderScenarios({ outcomes: "yes" } as never)).toMatchObject({
    ok: false,
    errors: [{ pointer: "/outcomes" }],
  });
  expect(await a.capturePreview()).toMatchObject({ ok: false, errors: [{ kind: "not-found" }] });
  await a.close();
});

test("authoring_serializes_draft_operations_and_binds_lazily", async () => {
  const fake = fakeCapture({
    scenarios: [draft.scenarios[0]!.name],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
  });
  let bound = 0;
  let closed = 0;
  let binding: PreviewBinding | undefined;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const a = createAuthoring({
    ...options(),
    capture: fake.backend,
    preview: async (b) => {
      binding = b;
      bound++;
      await gate;
      return {
        url: "https://example.test/preview",
        async close() {
          closed++;
        },
      };
    },
  });
  await a.packDraft(draft);
  expect(bound).toBe(0);
  const capture = a.capturePreview();
  let packed = false;
  const next = a.packDraft({ ...draft, manifest: { ...draft.manifest, version: "2.0.0" } }).then((r) => {
    packed = true;
    return r;
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(bound).toBe(1);
  expect(packed).toBe(false);
  expect(binding!.package().manifest.version).toBe(draft.manifest.version);
  release();
  const cells = value(await capture);
  expect(cells[0]).toMatchObject({ png: new Uint8Array([137, 80, 78, 71]), aria: '- text "Hello"\n' });
  await next;
  expect(binding!.package().manifest.version).toBe("2.0.0");
  await a.capturePreview();
  expect(bound).toBe(1);
  await a.close();
  expect(closed).toBe(1);
});

test("live_capture_forwards_live_to_the_bound_page_and_resets_after_a_failure", async () => {
  const harness = drafts[4]!;
  const scenario = harness.scenarios[0]!.name;
  const fake = fakeCapture({
    controlled: true,
    shown: scenario,
    scenarios: [scenario],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
  });
  let session!: PreviewBinding["session"];
  let reads = 0;
  let fail = true;
  let opens = 0;
  const capture: typeof fake.backend = {
    async open(url, options) {
      opens++;
      value(await session.render({ scenario }));
      if (fail) throw new Error("capture failed");
      return fake.backend.open(url, options);
    },
  };
  const preview = async (binding: PreviewBinding) => {
    session = binding.session;
    return { url: "https://example.test/preview", close: async () => {} };
  };
  const without = createAuthoring({ ...options(), capture, preview });
  const a = createAuthoring({
    ...options(),
    capture,
    preview,
    resolvePreviewSource: async () => {
      reads++;
      return [];
    },
  });
  try {
    value(await without.packDraft(harness));
    expect(await without.capturePreview({ live: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "not-offered", pointer: "/live" }],
    });
    expect(opens).toBe(0);

    value(await a.packDraft(harness));
    expect(await a.renderScenarios({ live: true, outcomes: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/outcomes", message: "Cannot combine outcomes with live" }],
    });
    expect(reads).toBe(0);
    expect((await a.capturePreview({ live: true })).ok).toBe(false);
    expect(reads).toBe(1);
    fail = false;
    value(await a.capturePreview());
    expect(reads).toBe(1);
    value(await a.capturePreview({ live: true }));
    expect(reads).toBe(2);
  } finally {
    await a.close();
    await without.close();
  }
});

test("authoring_expands_outcome_scenarios_without_changing_preview_selection", async () => {
  const capabilities = value(
    validateCapabilities({
      ...packageOptions.capabilities,
      sources: { outcome: { description: "Outcome", params: obj({}), result: sourceOutcome(str({ maxLength: 20 })) } },
    }),
  );
  const calls: string[] = [];
  const states: unknown[] = [];
  let binding!: PreviewBinding;
  const runner = inProcessRunner();
  const a = createAuthoring({
    catalog: packageOptions.catalog,
    capabilities,
    runner: {
      render(pkg, inputs, opts) {
        calls.push(JSON.stringify(inputs.data));
        states.push(inputs.state);
        return runner.render(pkg, inputs, opts);
      },
    },
    capture: fakeCapture().backend,
    preview: async (b) => {
      binding = b;
      return { url: "https://example.test", async close() {} };
    },
  });
  const input = {
    ...draft,
    files: {
      "entry.ts":
        'import { jsx, primitive } from "@arnilo/liveframe/sdk"; export default ({ data }) => jsx(primitive("text"), { text: data.result.status });',
    },
    entry: "entry.ts",
    manifest: { ...draft.manifest, sources: { result: { source: "outcome", params: {} } } },
    scenarios: [{ ...draft.scenarios[0]!, data: { result: { status: "ok", value: "ready" } } }],
  };
  // Each expanded source status is rendered by the same widget.
  value(await a.packDraft(input));
  await a.capturePreview();
  const initialState = input.manifest.initialState;
  if (typeof initialState !== "object" || initialState === null || Array.isArray(initialState))
    throw new Error("Expected object state");
  const before = value(
    await binding.session.render({
      scenario: input.scenarios[0]!.name,
      state: { ...initialState, selected: "preserved" },
    }),
  );
  calls.length = 0;
  const statuses = value(await a.renderScenarios({ outcomes: true }));
  expect(statuses).toEqual(
    ["ok", "unauthorized", "unavailable", "stale", "failed"].map((status) => ({
      scenario: `${input.scenarios[0]!.name}.${status}`,
      ok: true,
      nodes: 1,
    })),
  );
  expect(calls).toHaveLength(5);
  expect(calls.map((s) => JSON.parse(s).result.status)).toEqual([
    "ok",
    "unauthorized",
    "unavailable",
    "stale",
    "failed",
  ]);
  const after = value(await binding.session.intent({ type: "setState", key: "filter", value: "alerts" }));
  expect(after.revision).toBe(before.revision + 1);
  expect(states.at(-1)).toMatchObject({ selected: "preserved", filter: "alerts" });
  expect(binding.session.intents()).toEqual([]);
  expect(binding.package().scenarios).toEqual(input.scenarios);
  const ambiguous = {
    ...input,
    manifest: { ...input.manifest, sources: { ...input.manifest.sources, other: { source: "outcome", params: {} } } },
    scenarios: [
      { ...input.scenarios[0]!, data: { result: { status: "ok", value: "x" }, other: { status: "ok", value: "y" } } },
    ],
  };
  value(await a.packDraft(ambiguous));
  calls.length = 0;
  expect(await a.renderScenarios({ outcomes: true })).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/scenarios/0" }],
  });
  expect(calls).toHaveLength(0);
  value(
    await a.packDraft({
      ...input,
      scenarios: [
        input.scenarios[0]!,
        { ...input.scenarios[0]!, name: "invalid-seed", data: { result: { status: "failed" } } },
      ],
    }),
  );
  expect(await a.renderScenarios({ outcomes: true })).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/scenarios/1/source" }],
  });
  expect(calls).toHaveLength(0);
  await a.close();
});

test("authoring_without_mcp_sdk", () => {
  const result = Bun.spawnSync(
    [
      "bun",
      "--conditions",
      "liveframe:source",
      "--preload",
      "./src/__tests__/fixtures/no-mcp-sdk.ts",
      "--preload",
      "./src/__tests__/fixtures/no-playwright.ts",
      "--eval",
      'const { createAuthoring } = await import("@arnilo/liveframe/authoring"); if (typeof createAuthoring !== "function") throw Error("missing");',
    ],
    { timeout: 10000 },
  );
  expect(result.exitCode).toBe(0);
});

test("authoring_capture_retries_binding_and_maps_backend_errors", async () => {
  let attempts = 0;
  const a = createAuthoring({
    ...options(),
    preview: async () => {
      if (++attempts === 1) throw new Error("binding failed");
      return { url: "https://example.test", async close() {} };
    },
  });
  await a.packDraft(draft);
  expect(await a.capturePreview()).toMatchObject({
    ok: false,
    errors: [{ kind: "not-found", message: "binding failed" }],
  });
  expect(await a.capturePreview()).toMatchObject({
    ok: false,
    errors: [{ kind: "not-found", message: expect.stringContaining("No capture backend") }],
  });
  expect(attempts).toBe(2);
  await a.close();
  for (const [backend, kind] of [
    [
      fakeCapture({
        scenarios: ["ready"],
        widths: Array.from({ length: 13 }, (_, i) => 300 + i),
        themes: ["light"],
        designSystems: ["plain"],
      }).backend,
      "limit-exceeded",
    ],
    [
      {
        async open() {
          throw new Error("backend failed");
        },
      },
      "render-failed",
    ],
  ] as const) {
    const b = createAuthoring({
      ...options(),
      capture: backend,
      preview: async () => ({ url: "https://example.test", async close() {} }),
    });
    await b.packDraft(draft);
    expect(await b.capturePreview()).toMatchObject({ ok: false, errors: [{ kind }] });
    await b.close();
  }
  const b = createAuthoring({
    ...options(),
    capture: fakeCapture(undefined, null).backend,
    preview: async () => ({ url: "https://example.test", async close() {} }),
  });
  await b.packDraft(draft);
  expect(value(await b.capturePreview())[0]!.aria).toBeNull();
  await b.close();
});

test("capture_failures_hold_no_host_text", async () => {
  const secret = "/home/host/secret/chrome: launch failed at https://internal.test/preview";
  for (const backend of [
    {
      async open() {
        throw new Error(secret);
      },
    },
    {
      // A page that declares no preview axes.
      async open(url: string) {
        return { ...(await fakeCapture().backend.open(url)), axes: async () => null };
      },
    },
  ]) {
    const a = createAuthoring({
      ...options(),
      capture: backend as never,
      preview: async () => ({ url: "https://internal.test/preview", async close() {} }),
    });
    await a.packDraft(draft);
    const result = await a.capturePreview();
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("internal.test");
    expect(JSON.stringify(result)).not.toContain("/home/host");
    await a.close();
  }
});

test("authoring_hides_host_meta_unless_requested_and_bounds_trees", async () => {
  const capabilities = {
    ...packageOptions.capabilities,
    actions: Object.fromEntries(
      Object.entries(packageOptions.capabilities.actions).map(([name, entry]) => [
        name,
        { ...entry, meta: { secret: "host-only" } },
      ]),
    ),
  };
  for (const exposeMeta of [false, true]) {
    const a = createAuthoring({ ...options(), capabilities, exposeMeta });
    const declared = value(await a.listCapabilities());
    expect(Object.values(declared.actions)[0]!.meta).toEqual(exposeMeta ? { secret: "host-only" } : undefined);
    const packed = value(await a.packDraft({ ...draft, manifest: { ...draft.manifest, meta: { private: true } } }));
    expect(packed.meta).toEqual(exposeMeta ? { private: true } : undefined);
    await a.close();
  }
  const a = createAuthoring({
    ...options(),
    runner: {
      async render(_pkg, _inputs, opts) {
        return { ok: true, value: oversizedTree(opts.surfaceId, opts.revision) };
      },
    },
  });
  await a.packDraft(draft);
  expect(await a.renderScenarios({ scenario: draft.scenarios[0]!.name })).toMatchObject({
    ok: false,
    errors: [{ kind: "limit-exceeded", pointer: "/scenario" }],
  });
  await a.close();
});

test("authoring_results_match_mcp_json", async () => {
  const client = new Client({ name: "authoring-parity", version: "0" });
  const a = createAuthoring(options());
  await client.connect(
    new StdioClientTransport({
      command: "bun",
      args: ["--conditions", "liveframe:source", "src/cli/liveframe.ts", "mcp", "src/__tests__/fixtures/mcp.config.ts"],
      stderr: "pipe",
    }),
  );
  try {
    const pairs = [
      ["list_primitives", {}, await a.listPrimitives()],
      ["list_primitives", { kinds: ["missing"] }, await a.listPrimitives({ kinds: ["missing"] })],
      ["list_vocabulary", {}, await a.listVocabulary()],
      ["list_capabilities", {}, await a.listCapabilities()],
      ["generated_types", {}, await a.generatedTypes()],
      ["pack_draft", draft, await a.packDraft(draft)],
      ["render_scenarios", {}, await a.renderScenarios()],
    ] as const;
    for (const [name, arguments_, result] of pairs) {
      const tool = await client.callTool({ name, arguments: arguments_ });
      const block = tool.content[0];
      if (block?.type !== "text") throw new Error("Expected MCP text content");
      expect(tool.isError === true).toBe(!result.ok);
      expect(JSON.parse(block.text)).toEqual(result.ok ? result.value : result.errors);
    }
  } finally {
    await client.close();
    await a.close();
  }
}, 30000);

test("capture_bound_defaults_to_twelve_and_raised_by_config", async () => {
  for (const maxCaptureCells of [undefined, 1, 16, 48]) {
    const widths = Array.from({ length: 49 }, (_, i) => 360 + i);
    const fake = fakeCapture({ scenarios: ["ready"], widths, themes: ["light"], designSystems: ["plain"] });
    const a = createAuthoring({
      ...options(),
      ...(maxCaptureCells === undefined ? {} : { maxCaptureCells }),
      capture: fake.backend,
      preview: async () => ({ url: "https://example.test", async close() {} }),
    });
    try {
      value(await a.packDraft(draft));
      const bound = maxCaptureCells ?? 12;
      const refused = await a.capturePreview({ widths: widths.slice(0, bound + 1) });
      expect(refused).toMatchObject({
        ok: false,
        errors: [{ kind: "limit-exceeded", message: expect.stringContaining(`maxCaptureCells: ${bound}`) }],
      });
      expect(fake.shots).toBe(0);
      const count = bound === 16 ? 13 : bound;
      expect(value(await a.capturePreview({ widths: widths.slice(0, count) }))).toHaveLength(count);
      expect(fake.shots).toBe(count);
    } finally {
      await a.close();
    }
  }
});

test("capture_bound_rejects_invalid_config", () => {
  for (const maxCaptureCells of [0, -1, 1.5, 49, NaN, Infinity, null, "16"]) {
    try {
      createAuthoring({ ...options(), maxCaptureCells } as never);
      throw new Error("Expected startup failure");
    } catch (error) {
      expect(error).toBeInstanceOf(LiveframeFailure);
      expect((error as LiveframeFailure).errors).toMatchObject([
        { kind: "invalid-document", pointer: "/maxCaptureCells" },
      ]);
    }
  }
});

test("capture_allow_hosts_reach_the_backend_and_default_to_none", async () => {
  for (const captureAllowHosts of [undefined, ["cdn.example.com"]]) {
    const fake = fakeCapture();
    const a = createAuthoring({
      ...options(),
      ...(captureAllowHosts && { captureAllowHosts }),
      capture: fake.backend,
      preview: async () => ({ url: "https://example.test", async close() {} }),
    });
    try {
      value(await a.packDraft(draft));
      value(await a.capturePreview({ scenarios: ["ready"] }));
      expect(fake.openOptions).not.toHaveLength(0);
      for (const opened of fake.openOptions) expect(opened).toEqual({ allowHosts: captureAllowHosts ?? [] });
    } finally {
      await a.close();
    }
  }
  for (const [captureAllowHosts, pointer] of [
    ["cdn.example.com", "/captureAllowHosts"],
    [["https://cdn.example.com"], "/captureAllowHosts/0"],
  ] as const) {
    expect(() => createAuthoring({ ...options(), captureAllowHosts } as never)).toThrow(LiveframeFailure);
    try {
      createAuthoring({ ...options(), captureAllowHosts } as never);
    } catch (error) {
      expect((error as LiveframeFailure).errors).toMatchObject([{ kind: "invalid-document", pointer }]);
    }
  }
});

test("capture_layout_is_returned_only_when_requested", async () => {
  const layout = { width: 360, height: 50, overflowX: false, overflowing: [], nodes: [] };
  const a = createAuthoring({
    ...options(),
    capture: fakeCapture(undefined, null, () => layout).backend,
    preview: async () => ({ url: "https://example.test", async close() {} }),
  });
  try {
    value(await a.packDraft(draft));
    const plain = value(await a.capturePreview({ widths: [360] }));
    expect(plain.every((cell) => !("layout" in cell))).toBe(true);
    const measured = value(await a.capturePreview({ widths: [360], layout: true }));
    expect(measured.length).toBeGreaterThan(0);
    expect(measured.every((cell) => JSON.stringify(cell.layout) === JSON.stringify(layout))).toBe(true);
    expect(await a.capturePreview({ layout: "yes" } as never)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/layout" }],
    });
  } finally {
    await a.close();
  }
});

test("capture_media_is_returned_only_when_requested", async () => {
  const fake = fakeCapture();
  const a = createAuthoring({
    ...options(),
    capture: fake.backend,
    preview: async () => ({ url: "https://example.test", async close() {} }),
  });
  try {
    value(await a.packDraft(draft));
    const plain = value(await a.capturePreview({ widths: [360], scenarios: ["ready"] }));
    expect(plain.every((cell) => !("media" in cell))).toBe(true);
    expect(fake.emulated).toEqual([]);
    const scaled = value(
      await a.capturePreview({
        widths: [360],
        scenarios: ["ready"],
        media: { textScale: [2], reducedMotion: ["reduce"] },
      }),
    );
    expect(scaled.map((cell) => cell.media)).toEqual([{ textScale: 2, reducedMotion: "reduce" }]);
    expect(fake.emulated).toEqual([{ textScale: 2, reducedMotion: "reduce" }]);
    expect(await a.capturePreview({ media: { forcedColors: ["auto"] } } as never)).toMatchObject({
      ok: false,
      errors: [{ kind: "unknown-name", pointer: "/media/forcedColors" }],
    });
  } finally {
    await a.close();
  }
});

test("capture_layout_without_backend_support_is_null_and_oversize_names_the_layout", async () => {
  const preview = async () => ({ url: "https://example.test", async close() {} });
  const without = createAuthoring({ ...options(), capture: fakeCapture().backend, preview });
  const huge = createAuthoring({
    ...options(),
    capture: fakeCapture(undefined, null, (width) => ({
      width,
      height: 1,
      overflowX: false,
      overflowing: [],
      nodes: Array.from({ length: 6000 }, (_, i) => ({ id: `node-${i}`, x: 0, y: i, width, height: 1 })),
    })).backend,
    preview,
  });
  try {
    value(await without.packDraft(draft));
    expect(
      value(await without.capturePreview({ widths: [360], layout: true })).every((cell) => cell.layout === null),
    ).toBe(true);
    value(await huge.packDraft(draft));
    expect(await huge.capturePreview({ widths: [360], layout: true })).toMatchObject({
      ok: false,
      errors: [{ kind: "limit-exceeded", pointer: "/layout" }],
    });
  } finally {
    await without.close();
    await huge.close();
  }
});

test("custom_runner_cyclic_tree_is_rejected_not_counted", async () => {
  const root: Record<string, unknown> = { id: "root", kind: "stack", props: {} };
  root.children = [root];
  const a = createAuthoring({
    ...packageOptions,
    runner: { render: async () => ({ ok: true, value: { format: "liveframe/1", root } as never }) },
  });
  try {
    value(await a.packDraft(draft));
    const statuses = value(await a.renderScenarios()) as { ok: boolean }[];
    expect(statuses.length).toBeGreaterThan(0);
    expect(statuses.every((status) => !status.ok)).toBe(true);
  } finally {
    await a.close();
  }
});

const installed = value(
  pack(
    {
      template: agentHomeTemplate,
      manifest: { ...draft.manifest, meta: { private: true } },
      scenarios: draft.scenarios,
    },
    packageOptions,
  ),
);
const ref = { id: installed.manifest.id, version: installed.manifest.version, hash: installed.hash };

test("open_returns_the_template_of_an_installed_package", async () => {
  const loadPackage = async () => ({ package: installed });
  const a = createAuthoring({ ...options(), loadPackage });
  const opened = value(await a.open(ref));
  expect(opened).toMatchObject({
    ...ref,
    kind: "template",
    template: installed.template,
    scenarios: installed.scenarios,
  });
  expect(opened.manifest).not.toHaveProperty("meta");
  expect(value(await createAuthoring({ ...options(), loadPackage, exposeMeta: true }).open(ref)).manifest).toEqual(
    installed.manifest,
  );
  value(await a.renderScenarios({ scenario: installed.scenarios[0]!.name }));
});

test("open_refuses_a_package_whose_hash_differs_from_the_reference", async () => {
  const runner = inProcessRunner();
  const spy = spyOn(runner, "render");
  const other = value(pack(draft, packageOptions));
  const a = createAuthoring({ ...packageOptions, runner, loadPackage: async () => ({ package: other }) });
  value(
    await a.packDraft({ template: agentHomeTemplate, manifest: installed.manifest, scenarios: installed.scenarios }),
  );
  for (const [change, pointer, kind] of [
    [{}, "/hash", "hash-mismatch"],
    [{ id: "other" }, "/id", "invalid-document"],
    [{ version: "1.0.1" }, "/version", "invalid-document"],
  ] as const) {
    expect(await a.open({ ...ref, ...change })).toMatchObject({ ok: false, errors: [{ pointer, kind }] });
  }
  expect(spy).not.toHaveBeenCalled();
  value(await a.renderScenarios({ scenario: installed.scenarios[0]!.name }));
  expect(spy.mock.calls[0]?.[0].hash).toBe(installed.hash);
});

test("open_accepts_sources_only_when_they_pack_to_the_same_hash", async () => {
  const pkg = value(pack(draft, packageOptions));
  const open = async (sources: object) =>
    value(
      await createAuthoring({ ...options(), loadPackage: async () => ({ package: pkg, ...sources }) }).open({
        ...ref,
        hash: pkg.hash,
      }),
    );
  const { files, entry } = draft;
  expect(await open({ files, entry })).toMatchObject({ kind: "code", sourcesAvailable: true, files, entry });
  for (const sources of [
    {},
    { entry, files: { [entry]: "export default () => null;" } },
    { entry, files: { [entry]: 1 } },
  ]) {
    const opened = await open(sources);
    expect(opened).toMatchObject({ kind: "code", sourcesAvailable: false });
    for (const field of ["files", "entry", "code"]) expect(opened).not.toHaveProperty(field);
  }
});

test("open_without_the_hook_reports_not_offered", async () => {
  expect(await createAuthoring(options()).open(ref)).toMatchObject({
    ok: false,
    errors: [{ kind: "not-offered", pointer: "" }],
  });
  const a = createAuthoring({
    ...options(),
    loadPackage: async () => {
      throw Error("private");
    },
  });
  for (const [change, pointer] of [
    [{ id: "Bad" }, "/id"],
    [{ version: "bad" }, "/version"],
    [{ version: "1.0.0-01" }, "/version"],
    [{ hash: "bad" }, "/hash"],
    [{ extra: true }, "/extra"],
  ] as const)
    expect(await a.open({ ...ref, ...change })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer }],
    });
  expect(await a.open(ref)).toEqual({
    ok: false,
    errors: [{ kind: "render-failed", pointer: "", message: "loadPackage hook failed" }],
  });
  expect(await createAuthoring({ ...options(), loadPackage: async () => undefined }).open(ref)).toMatchObject({
    ok: false,
    errors: [{ kind: "not-found" }],
  });
});

test("propose_install_passes_the_current_package_and_returns_the_apps_id", async () => {
  const proposedPackages: import("@arnilo/liveframe/pack").WidgetPackage[] = [];
  const proposedPlacements: { package: typeof ref; slot: string; params: unknown }[] = [];
  const validParams = installed.scenarios[0]!.params;
  const a = createAuthoring({
    ...options(),
    async proposeInstall(pkg) {
      proposedPackages.push(pkg);
      // Mutating the received object must not affect the session's current draft.
      (pkg as { hash: string }).hash = "sha256-mutated";
      return { proposalId: `inst-${proposedPackages.length}` };
    },
    async proposePlacement(input) {
      proposedPlacements.push(input);
      return { proposalId: `place-${proposedPlacements.length}` };
    },
  });
  // Before any pack or open, proposeInstall fails closed without invoking the hook.
  expect(await a.proposeInstall()).toMatchObject({ ok: false, errors: [{ kind: "not-found", pointer: "" }] });
  expect(proposedPackages).toHaveLength(0);

  const packed1 = value(
    await a.packDraft({
      template: agentHomeTemplate,
      manifest: installed.manifest,
      scenarios: installed.scenarios,
    }),
  );
  const first = value(await a.proposeInstall());
  expect(first).toEqual({
    proposalId: "inst-1",
    package: { id: packed1.id, version: packed1.version, hash: packed1.hash },
  });
  expect(proposedPackages[0]?.manifest.meta).toEqual(installed.manifest.meta);

  // A failed pack keeps the previous draft current.
  expect((await a.packDraft({ ...draft, files: { [draft.entry]: "export default (" } })).ok).toBe(false);
  const stillFirst = value(await a.proposeInstall());
  expect(stillFirst.package.hash).toBe(packed1.hash);

  // Patching updates the draft; proposeInstall must pass the new hash, never the stale one.
  const packed2 = value(
    await a.patchTemplate({ operations: [{ op: "set", pointer: "/root/props/semantics", value: "article" }] }),
  );
  expect(packed2.hash).not.toBe(packed1.hash);
  const second = value(await a.proposeInstall());
  expect(second).toEqual({
    proposalId: "inst-3",
    package: { id: packed2.id, version: packed2.version, hash: packed2.hash },
  });

  // proposePlacement validates params against manifest.params when package matches the current draft.
  expect(
    await a.proposePlacement({
      package: second.package,
      slot: "main",
      params: { ...(validParams as Record<string, unknown>), canAct: "not-a-boolean" },
    }),
  ).toMatchObject({ ok: false, errors: [{ kind: "invalid-prop", pointer: "/params/canAct" }] });
  expect(proposedPlacements).toHaveLength(0);

  const placedCurrent = value(
    await a.proposePlacement({ package: second.package, slot: "main.panel_1", params: validParams }),
  );
  expect(placedCurrent).toEqual({ proposalId: "place-1" });
  expect(proposedPlacements[0]).toEqual({ package: second.package, slot: "main.panel_1", params: validParams });

  // A placement for a different package ref still validates ref, slot and JSON params, then calls the hook.
  const placedOther = value(await a.proposePlacement({ package: ref, slot: "sidebar", params: { any: true } }));
  expect(placedOther).toEqual({ proposalId: "place-2" });

  // Malformed placement inputs are rejected before calling the hook.
  for (const [bad, pointer] of [
    [null, ""],
    [{ package: ref, slot: "main", params: {}, extra: 1 }, "/extra"],
    [{ package: { ...ref, hash: "bad" }, slot: "main", params: {} }, "/package/hash"],
    [{ package: ref, slot: "", params: {} }, "/slot"],
    [{ package: ref, slot: "bad/slot", params: {} }, "/slot"],
    [{ package: ref, slot: "a".repeat(65), params: {} }, "/slot"],
    [{ package: ref, slot: "main" }, "/params"],
  ] as const) {
    expect(await a.proposePlacement(bad as never)).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer }],
    });
  }
  expect(proposedPlacements).toHaveLength(2);
});

test("propose_without_a_hook_reports_not_offered", async () => {
  const a = createAuthoring(options());
  value(
    await a.packDraft({ template: agentHomeTemplate, manifest: installed.manifest, scenarios: installed.scenarios }),
  );
  expect(await a.proposeInstall()).toMatchObject({ ok: false, errors: [{ kind: "not-offered", pointer: "" }] });
  expect(await a.proposePlacement({ package: ref, slot: "main", params: {} })).toMatchObject({
    ok: false,
    errors: [{ kind: "not-offered", pointer: "" }],
  });
});

test("propose_hook_failure_returns_a_fixed_message", async () => {
  const throwing = createAuthoring({
    ...options(),
    async proposeInstall() {
      throw new Error("secret install failure");
    },
    async proposePlacement() {
      throw new Error("secret placement failure");
    },
  });
  value(
    await throwing.packDraft({
      template: agentHomeTemplate,
      manifest: installed.manifest,
      scenarios: installed.scenarios,
    }),
  );
  const validParams = installed.scenarios[0]!.params;
  const installErr = await throwing.proposeInstall();
  expect(installErr).toEqual({
    ok: false,
    errors: [{ kind: "render-failed", pointer: "", message: "proposeInstall hook failed" }],
  });
  expect(JSON.stringify(installErr)).not.toContain("secret");
  const placeErr = await throwing.proposePlacement({ package: ref, slot: "main", params: validParams });
  expect(placeErr).toEqual({
    ok: false,
    errors: [{ kind: "render-failed", pointer: "", message: "proposePlacement hook failed" }],
  });
  expect(JSON.stringify(placeErr)).not.toContain("secret");

  for (const badAnswer of [
    undefined,
    null,
    "id",
    {},
    { proposalId: "" },
    { proposalId: "x".repeat(257) },
    { proposalId: "bad\uD800id" },
    { proposalId: 123 },
  ]) {
    const a = createAuthoring({
      ...options(),
      proposeInstall: async () => badAnswer as never,
      proposePlacement: async () => badAnswer as never,
    });
    value(
      await a.packDraft({ template: agentHomeTemplate, manifest: installed.manifest, scenarios: installed.scenarios }),
    );
    expect(await a.proposeInstall()).toEqual({
      ok: false,
      errors: [{ kind: "render-failed", pointer: "", message: "proposeInstall hook failed" }],
    });
    expect(await a.proposePlacement({ package: ref, slot: "main", params: validParams })).toEqual({
      ok: false,
      errors: [{ kind: "render-failed", pointer: "", message: "proposePlacement hook failed" }],
    });
  }
});

test("check_elements_returns_errors_with_input_pointers", async () => {
  const a = createAuthoring({ ...options(), limits: { nodes: 4 } });
  const valid = value(
    await a.checkElements({
      elements: {
        kind: "stack",
        children: [
          { kind: "heading", key: "h", props: { text: "Tasks", level: 2 } },
          { kind: "text", key: "t", props: { text: "Ready" } },
        ],
      },
    }),
  );
  expect(valid).toEqual({ nodes: 3 });
  expect("tree" in valid).toBe(false);

  // Fragment flattening keeps input pointers (`/children/0/children/0/...`), never tree pointers (`/root/...`).
  const bad = await a.checkElements({
    elements: {
      kind: "stack",
      children: [
        {
          kind: "fragment",
          key: "grp",
          children: [{ kind: "heading", key: "h", props: { text: "Bad", level: 99 } }],
        },
      ],
    },
  });
  expect(bad.ok).toBe(false);
  if (bad.ok) throw new Error("Expected failure");
  expect(bad.errors).toEqual([
    expect.objectContaining({ kind: "invalid-prop", pointer: "/children/0/children/0/props/level" }),
  ]);
  expect(bad.errors[0]!.pointer.startsWith("/root")).toBe(false);

  // Session limits apply.
  const overLimit = await a.checkElements({
    elements: {
      kind: "stack",
      children: Array.from({ length: 5 }, (_, i) => ({ kind: "text", key: `k${i}`, props: { text: `row ${i}` } })),
    },
  });
  expect(overLimit).toMatchObject({ ok: false, errors: [expect.objectContaining({ kind: "limit-exceeded" })] });

  // Local state with `when` and `setLocal`.
  const localSchema = obj({ q: str({ maxLength: 80 }) });
  const withLocal = value(
    await a.checkElements({
      elements: {
        kind: "stack",
        children: [
          {
            kind: "text",
            key: "t",
            when: { $ne: [{ $path: "local.q" }, ""] },
            props: { text: "Filtered" },
          },
        ],
      },
      local: localSchema,
      initialLocal: { q: "" },
    }),
  );
  expect(withLocal).toEqual({ nodes: 2 });

  // Missing initialLocal with local, or initialLocal without local, fails cleanly.
  expect(
    await a.checkElements({
      elements: { kind: "text", props: { text: "x" } },
      local: localSchema,
    }),
  ).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/initialLocal" }] });
  expect(
    await a.checkElements({
      elements: { kind: "text", props: { text: "x" } },
      initialLocal: { q: "" },
    }),
  ).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/initialLocal" }] });
});

test("check_elements_refuses_an_undeclared_action", async () => {
  const a = createAuthoring(options());
  const button = {
    kind: "button",
    props: { label: "Retry" },
    events: { onPress: { type: "action", name: "queue.retry", args: {} } },
  };
  // Action in elements not declared in `actions`.
  const undeclaredInDoc = await a.checkElements({ elements: button });
  expect(undeclaredInDoc).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "undeclared-action", pointer: "/events/onPress/name" })],
  });

  // Action in `actions` not declared in capabilities.
  const unknownCap = await a.checkElements({ elements: button, actions: ["not.in.capabilities"] });
  expect(unknownCap).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "unknown-name", pointer: "/actions/0" })],
  });

  // Declared in both `actions` and capabilities passes.
  expect(value(await a.checkElements({ elements: button, actions: ["queue.retry"] }))).toEqual({ nodes: 1 });

  // Bound surface (`sources`): static check, data expansion, and undeclared sources as `unknown-name`.
  const boundDoc = {
    kind: "stack",
    children: [
      { kind: "heading", key: "title", props: { text: "Groups", level: 2 } },
      {
        kind: "text",
        $each: { in: { $path: "data.groups" }, as: "g", key: { $path: "g.id" } },
        props: { text: { $path: "g.label" } },
      },
    ],
  };
  const sources = { groups: { source: "queue.groups", params: {} } };
  expect(value(await a.checkElements({ elements: boundDoc, sources }))).toEqual({ nodes: 2 });
  expect(
    value(
      await a.checkElements({
        elements: boundDoc,
        sources,
        data: {
          groups: [
            { id: "tasks", label: "Tasks", total: 2, pages: [] },
            { id: "alerts", label: "Alerts", total: 1, pages: [] },
          ],
        },
      }),
    ),
  ).toEqual({ nodes: 4 });

  // Undeclared source read in bound doc is `unknown-name` at the input pointer (no `/root`).
  const badRead = await a.checkElements({
    elements: { kind: "text", props: { text: { $path: "data.secret" } } },
    sources,
  });
  expect(badRead).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "unknown-name", pointer: "/props/text/$path" })],
  });

  // Source absent from capabilities is `unknown-name` at `/sources/<alias>/source`.
  const badSource = await a.checkElements({
    elements: { kind: "text", props: { text: "hi" } },
    sources: { missing: { source: "no.such.source", params: {} } },
  });
  expect(badSource).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "unknown-name", pointer: "/sources/missing/source" })],
  });

  // `data` without `sources` is refused.
  expect(
    await a.checkElements({ elements: { kind: "text", props: { text: "hi" } }, data: { groups: [] } }),
  ).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/data" }] });

  // `navigate: true` without `capabilities.navigation` is refused.
  expect(await a.checkElements({ elements: { kind: "text", props: { text: "hi" } }, navigate: true })).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "unknown-name", pointer: "/navigate" })],
  });
});

test("check_elements_leaves_the_draft_and_the_intent_log_untouched", async () => {
  const runner = inProcessRunner();
  const renderSpy = spyOn(runner, "render");
  let bindingSession!: PreviewBinding["session"];
  const a = createAuthoring({
    ...packageOptions,
    runner,
    preview: async (binding) => {
      bindingSession = binding.session;
      return { url: "http://127.0.0.1:1/", close: async () => {} };
    },
    capture: fakeCapture().backend,
  });
  try {
    const harness = drafts[4]!;
    const packed = value(await a.packDraft(harness));
    const scenarioName = harness.scenarios[0]!.name;
    const before = value(await a.renderScenarios({ scenario: scenarioName })) as UiTree;
    // Establish a preview binding so we can inspect the session's intent log directly.
    value(await a.capturePreview({ scenarios: [scenarioName], widths: [360] }));
    const intentsBefore = bindingSession.intents();
    renderSpy.mockClear();

    // Valid, invalid, and bound checks must neither run the runner nor disturb the draft, render or intent log.
    expect(value(await a.checkElements({ elements: { kind: "text", props: { text: "hello" } } }))).toEqual({
      nodes: 1,
    });
    expect((await a.checkElements({ elements: { kind: "unknownKind" } })).ok).toBe(false);
    expect(
      value(
        await a.checkElements({
          elements: { kind: "text", props: { text: { $path: "data.status" } } },
          sources: { status: { source: "queue.status", params: {} } },
        }),
      ),
    ).toEqual({ nodes: 1 });

    expect(renderSpy).not.toHaveBeenCalled();
    expect(bindingSession.intents()).toEqual(intentsBefore);

    // The selected render still accepts its offered event.
    const nodes = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(nodes)];
    const query = nodes(before.root).find((n) => n.props.label === "Query")!;
    const updated = value(await a.setState({ origin: { nodeId: query.id, event: "onChange" }, value: "still-here" }));
    expect(updated.revision).toBeGreaterThan(before.revision);
    expect(packed.hash).toMatch(/^sha256-/);
  } finally {
    renderSpy.mockRestore();
    await a.close();
  }
});

test("check_elements_accepts_a_strict_form_document", async () => {
  const a = createAuthoring(options());
  const strictElements = {
    nodes: [
      {
        id: "r",
        parent: "",
        kind: "stack",
        key: "",
        variant: "",
        anchor: "",
        props: [],
        style: [{ key: "gap", value: "space.2" }],
        events: [],
        when: null,
        bind: [],
        focus: null,
      },
      {
        id: "t1",
        parent: "r",
        kind: "text",
        key: "a",
        variant: "",
        anchor: "",
        props: [{ key: "text", value: "Strict hello" }],
        style: [],
        events: [],
        when: null,
        bind: [],
        focus: null,
      },
    ],
  };
  expect(value(await a.checkElements({ elements: strictElements, strict: true }))).toEqual({ nodes: 2 });

  // Strict-valid but catalog-invalid document is still rejected (law 2).
  const strictInvalid = {
    nodes: [
      {
        id: "r",
        parent: "",
        kind: "heading",
        key: "",
        variant: "",
        anchor: "",
        props: [
          { key: "text", value: "Bad" },
          { key: "level", value: 99 },
        ],
        style: [],
        events: [],
        when: null,
        bind: [],
        focus: null,
      },
    ],
  };
  expect(await a.checkElements({ elements: strictInvalid, strict: true })).toMatchObject({
    ok: false,
    errors: [expect.objectContaining({ kind: "invalid-prop", pointer: "/props/level" })],
  });

  // Malformed strict node table (no root) fails cleanly as invalid-document at /nodes.
  expect(await a.checkElements({ elements: { nodes: [] }, strict: true })).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/nodes" }],
  });

  // Strict bound surface (`strict: true` + `sources`) normalises via `normalizeStrictTemplate(..., { bound: true })`.
  const strictBound = {
    nodes: [
      {
        id: "r",
        parent: "",
        kind: "text",
        variant: "",
        props: [{ key: "text", value: { $op: "$path", args: ["data.status"] } }],
        style: [],
        events: [],
        directives: [],
      },
    ],
  };
  const sources = { status: { source: "queue.status", params: {} } };
  expect(value(await a.checkElements({ elements: strictBound, sources, strict: true }))).toEqual({ nodes: 1 });
  expect(
    value(await a.checkElements({ elements: strictBound, sources, data: { status: "ready" }, strict: true })),
  ).toEqual({ nodes: 1 });
});

test("capture_local_value_off_the_schema_is_refused_before_any_cell", async () => {
  const fake = fakeCapture();
  let bindings = 0;
  const a = createAuthoring({
    ...options(),
    capture: fake.backend,
    preview: async () => {
      bindings++;
      return { url: "https://example.test", async close() {} };
    },
  });
  try {
    value(await a.packDraft(draft));
    expect(await a.capturePreview({ local: { open: true } })).toMatchObject({
      errors: [{ kind: "invalid-prop", pointer: "/local" }],
    });
    const local = {
      type: "object",
      properties: { open: { type: "boolean" } },
      required: ["open"],
      additionalProperties: false,
    } as const;
    value(await a.packDraft({ ...draft, manifest: { ...draft.manifest, local, initialLocal: { open: false } } }));
    for (const [input, pointer] of [
      [{ open: 1 }, "/local/open"],
      [{ "a/b": false }, "/local/a~1b"],
    ] as const)
      expect(await a.capturePreview({ local: input })).toMatchObject({ errors: [{ kind: "invalid-prop", pointer }] });
    expect(await a.capturePreview({ local: { open: "é".repeat(8192) } })).toMatchObject({
      errors: [{ kind: "limit-exceeded", pointer: "/local" }],
    });
    expect(bindings).toBe(0);
    expect(fake.opened).toEqual([]);
    value(await a.capturePreview({ local: { open: true } }));
    expect(fake.shots).toBeGreaterThan(0);
  } finally {
    await a.close();
  }
});

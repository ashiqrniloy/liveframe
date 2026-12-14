import { expect, spyOn, test } from "bun:test";
import { obj, str, type UiTree } from "@arnilo/liveframe";
import { createAuthoring, type PackageRef } from "@arnilo/liveframe/authoring";
import { classifyPackageChange, pack } from "@arnilo/liveframe/pack";
import { inProcessRunner, type PreviewBinding } from "@arnilo/liveframe/preview";
import type { Template } from "@arnilo/liveframe/template";
import { fakeCapture } from "./fixtures/capture-backend.ts";
import { packageOptions, value } from "./fixtures/widgets/drafts.ts";

const baseManifest = {
  format: "liveframe-manifest/1" as const,
  id: "acme.diff-card",
  version: "1.0.0",
  catalogId: packageOptions.catalog.catalogId,
  params: obj({}),
  state: obj({}, { query: str({ maxLength: 64 }) }),
  initialState: {},
  context: obj({}),
  sources: {},
  actions: ["queue.retry"],
};

const cardTemplate = (heading: string): Template => ({
  format: "liveframe-template/1",
  root: {
    kind: "stack",
    props: {},
    children: [{ kind: "text", key: "heading", props: { text: heading } }],
  },
});

const scenario = (name: string) => ({ name, params: {}, context: {}, data: {} });

const packTemplate = (
  heading: string,
  overrides: {
    manifest?: Partial<typeof baseManifest>;
    scenarios?: ReturnType<typeof scenario>[];
    template?: Template;
  } = {},
) =>
  value(
    pack(
      {
        template: overrides.template ?? cardTemplate(heading),
        manifest: { ...baseManifest, ...overrides.manifest },
        scenarios: overrides.scenarios ?? [scenario("ready")],
      },
      packageOptions,
    ),
  );

const refOf = (pkg: ReturnType<typeof packTemplate>): PackageRef => ({
  id: pkg.manifest.id,
  version: pkg.manifest.version,
  hash: pkg.hash,
});

const storeHook = (packages: readonly ReturnType<typeof packTemplate>[]) => {
  const byKey = new Map(packages.map((pkg) => [`${pkg.manifest.id}@${pkg.manifest.version}#${pkg.hash}`, pkg]));
  return async (ref: PackageRef) => {
    const found = byKey.get(`${ref.id}@${ref.version}#${ref.hash}`);
    return found ? { package: found } : undefined;
  };
};

test("diff_reports_the_manifest_delta_the_classifier_returns", async () => {
  const v1 = packTemplate("Before");
  const v2Manifest = {
    ...baseManifest,
    version: "1.1.0",
    actions: ["queue.retry", "agent.send"],
  };
  const v2 = packTemplate("After", { manifest: v2Manifest });
  const a = createAuthoring({
    ...packageOptions,
    runner: inProcessRunner(),
    loadPackage: storeHook([v1]),
  });
  try {
    value(await a.packDraft({ template: v2.template!, manifest: v2Manifest, scenarios: v2.scenarios }));
    const delta = value(await a.diff({ a: refOf(v1), b: "draft" }));
    expect(delta.a).toEqual(refOf(v1));
    expect(delta.b).toEqual(refOf(v2));
    expect(delta.manifest).toEqual(value(classifyPackageChange(v1, v2, packageOptions.capabilities)));
    expect(delta.manifest.privilege.actionsAdded).toEqual([expect.objectContaining({ name: "agent.send" })]);
    expect(delta.manifest.content.code).toBe(true);
    expect(delta.captures).toBeUndefined();

    // Two different widget ids fail classification without running widget code.
    const other = packTemplate("Other", { manifest: { id: "acme.other" } });
    const runner = inProcessRunner();
    const renderSpy = spyOn(runner, "render");
    const b = createAuthoring({
      ...packageOptions,
      runner,
      loadPackage: storeHook([v1, other]),
    });
    try {
      expect(await b.diff({ a: refOf(v1), b: refOf(other) })).toMatchObject({
        ok: false,
        errors: [{ kind: "invalid-document", pointer: "/manifest/id" }],
      });
      expect(renderSpy).not.toHaveBeenCalled();
    } finally {
      await b.close();
    }
  } finally {
    await a.close();
  }
});

test("diff_reports_one_patch_per_shared_scenario_and_lists_the_rest", async () => {
  const failingCode = `
    import { primitive } from "@arnilo/liveframe/sdk";
    const Stack = primitive("stack");
    const Text = primitive("text");
    export default function Widget({ params }: { params: { text: string; fail?: boolean } }) {
      if (params.fail) throw new Error("boom");
      return <Stack><Text key="heading" text={params.text} /></Stack>;
    }
  `;
  const manifest = {
    ...baseManifest,
    params: obj({ text: str({ maxLength: 64 }) }, { fail: { type: "boolean" as const } }),
  };
  const v1 = value(
    pack(
      {
        files: { "entry.tsx": failingCode },
        entry: "entry.tsx",
        manifest,
        scenarios: [
          { name: "ready", params: { text: "Version 1" }, context: {}, data: {} },
          { name: "removed", params: { text: "Only A" }, context: {}, data: {} },
          { name: "broken", params: { text: "Still ok in A" }, context: {}, data: {} },
        ],
      },
      packageOptions,
    ),
  );
  const v2 = value(
    pack(
      {
        files: { "entry.tsx": failingCode },
        entry: "entry.tsx",
        manifest: { ...manifest, version: "1.1.0" },
        scenarios: [
          { name: "ready", params: { text: "Version 2" }, context: {}, data: {} },
          { name: "broken", params: { text: "Boom", fail: true }, context: {}, data: {} },
          { name: "added", params: { text: "Only B" }, context: {}, data: {} },
        ],
      },
      packageOptions,
    ),
  );
  const a = createAuthoring({
    ...packageOptions,
    runner: inProcessRunner(),
    loadPackage: storeHook([v1, v2]),
  });
  try {
    const delta = value(await a.diff({ a: refOf(v1), b: refOf(v2) }));
    expect(delta.scenarios.map((entry) => entry.scenario)).toEqual(["ready", "removed", "broken", "added"]);
    const [ready, removed, broken, added] = delta.scenarios;
    expect(ready).toMatchObject({
      scenario: "ready",
      patch: { format: "liveframe/tree-patch/1", catalogId: packageOptions.catalog.catalogId },
    });
    if (!ready || !("patch" in ready)) throw new Error("Expected patch for ready");
    expect(ready.patch.revision).toBeGreaterThan(ready.patch.base);
    expect(ready.patch.ops).toEqual([
      expect.objectContaining({ op: "set", kind: "text", props: { text: "Version 2" } }),
    ]);
    expect(removed).toEqual({ scenario: "removed", only: "a" });
    expect(added).toEqual({ scenario: "added", only: "b" });
    expect(broken).toMatchObject({
      scenario: "broken",
      errors: { b: [expect.objectContaining({ kind: "render-failed" })] },
    });
    if (broken && "errors" in broken) expect(broken.errors.a).toBeUndefined();
  } finally {
    await a.close();
  }
});

test("diff_bounds_oversize_scenario_patch_without_failing_other_scenarios", async () => {
  const v1 = packTemplate("Small", { scenarios: [scenario("small"), scenario("huge")] });
  const v2 = packTemplate("Small 2", {
    manifest: { version: "1.1.0" },
    scenarios: [scenario("small"), scenario("huge")],
  });
  const delegate = inProcessRunner();
  const hugeTree = (surfaceId: string, revision: number): UiTree => ({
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
  const a = createAuthoring({
    ...packageOptions,
    loadPackage: storeHook([v1, v2]),
    runner: {
      async render(pkg, inputs, opts) {
        if (pkg.hash === v2.hash && opts.revision === 4)
          return { ok: true, value: hugeTree(opts.surfaceId, opts.revision) };
        return delegate.render(pkg, inputs, opts);
      },
    },
  });
  try {
    const delta = value(await a.diff({ a: refOf(v1), b: refOf(v2) }));
    expect(delta.scenarios[0]).toMatchObject({ scenario: "small", patch: { format: "liveframe/tree-patch/1" } });
    expect(delta.scenarios[1]).toMatchObject({
      scenario: "huge",
      errors: { b: [{ kind: "limit-exceeded", pointer: "/scenario" }] },
    });
  } finally {
    await a.close();
  }
});

test("diff_keeps_the_current_draft", async () => {
  const v1 = packTemplate("Installed V1");
  const v2 = packTemplate("Installed V2", { manifest: { version: "1.1.0" } });
  const interactiveDraft = packTemplate("Current Draft", {
    manifest: { version: "2.0.0" },
    template: {
      format: "liveframe-template/1",
      root: {
        kind: "stack",
        props: {},
        children: [
          {
            kind: "text",
            key: "heading",
            props: { text: { $coalesce: [{ $path: "state.query" }, "Current Draft"] } },
          },
          {
            kind: "button",
            key: "go",
            props: { label: "Update" },
            events: { onPress: { type: "setState", key: "query", value: "Updated State" } },
          },
        ],
      },
    },
  });
  const seenPackages: string[] = [];
  let binding!: PreviewBinding;
  const fake = fakeCapture({
    scenarios: ["ready"],
    widths: [360],
    themes: ["light"],
    designSystems: ["plain"],
  });
  const a = createAuthoring({
    ...packageOptions,
    runner: inProcessRunner(),
    loadPackage: storeHook([v1, v2]),
    capture: {
      async open(url, opts) {
        seenPackages.push(binding.package().hash);
        await binding.session.render({ scenario: "ready" });
        return fake.backend.open(url, opts);
      },
    },
    preview: async (nextBinding) => {
      binding = nextBinding;
      return { url: "https://example.test", async close() {} };
    },
  });
  try {
    const packed = value(
      await a.packDraft({
        template: interactiveDraft.template!,
        manifest: interactiveDraft.manifest,
        scenarios: interactiveDraft.scenarios,
      }),
    );
    const rendered = value(await a.renderScenarios({ scenario: "ready" })) as UiTree;
    const button = rendered.root.children!.find((node) => node.kind === "button")!;

    const delta = value(await a.diff({ a: refOf(v1), b: refOf(v2), capture: { scenarios: ["ready"], widths: [360] } }));
    expect(delta.captures?.a).toHaveLength(1);
    expect(delta.captures?.b).toHaveLength(1);
    // Capture delegated to v1 then v2, then restored the current draft.
    expect([...new Set(seenPackages)]).toEqual([v1.hash, v2.hash]);
    expect(seenPackages.slice(0, seenPackages.length / 2).every((hash) => hash === v1.hash)).toBe(true);
    expect(seenPackages.slice(seenPackages.length / 2).every((hash) => hash === v2.hash)).toBe(true);
    expect(binding.package().hash).toBe(packed.hash);
    expect(binding.session.intents()).toEqual([]);

    // The prior single-scenario render is still current, so setState works against it.
    const nextTree = value(await a.setState({ origin: { nodeId: button.id, event: "onPress" } }));
    expect(nextTree.root.children![0]!.props.text).toBe("Updated State");
  } finally {
    await a.close();
  }
});

test("diff_capture_pair_counts_both_sides_against_the_cell_bound", async () => {
  const v1 = packTemplate("One", { scenarios: [scenario("ready"), scenario("empty")] });
  const v2 = packTemplate("Two", {
    manifest: { version: "1.1.0" },
    scenarios: [scenario("ready"), scenario("empty")],
  });
  const fake = fakeCapture({
    scenarios: ["ready", "empty"],
    widths: [360, 768],
    themes: ["light"],
    designSystems: ["plain"],
  });
  const a = createAuthoring({
    ...packageOptions,
    runner: inProcessRunner(),
    loadPackage: storeHook([v1, v2]),
    maxCaptureCells: 6,
    capture: fake.backend,
    preview: async () => ({ url: "https://example.test", async close() {} }),
  });
  try {
    // 2 scenarios × 2 widths = 4 per side = 8 total > 6: refused before any screenshot.
    const over = await a.diff({ a: refOf(v1), b: refOf(v2), capture: {} });
    expect(over).toMatchObject({ ok: false, errors: [{ kind: "limit-exceeded", pointer: "/capture" }] });
    if (over.ok) throw new Error("Expected limit-exceeded");
    expect(over.errors[0]!.message).toContain("maxCaptureCells: 6");
    expect(over.errors[0]!.message).toContain("8");
    expect(fake.shots).toBe(0);

    // Narrowing to 1 scenario × 2 widths = 2 per side = 4 total <= 6 succeeds.
    const ok = value(await a.diff({ a: refOf(v1), b: refOf(v2), capture: { scenarios: ["ready"] } }));
    expect(ok.captures?.a).toHaveLength(2);
    expect(ok.captures?.b).toHaveLength(2);
    expect(fake.shots).toBe(4);

    // Asking for an unshared or unknown scenario is refused before capture.
    const badScenario = await a.diff({ a: refOf(v1), b: refOf(v2), capture: { scenarios: ["missing"] } });
    expect(badScenario).toMatchObject({ ok: false, errors: [{ kind: "unknown-name", pointer: "/capture/scenarios" }] });
    expect(fake.shots).toBe(4);
  } finally {
    await a.close();
  }
});

test("diff_refuses_missing_hook_unverified_package_and_missing_draft", async () => {
  const v1 = packTemplate("V1");
  const v2 = packTemplate("V2", { manifest: { version: "1.1.0" } });
  const withoutHook = createAuthoring({ ...packageOptions, runner: inProcessRunner() });
  try {
    expect(await withoutHook.diff({ a: "draft", b: "draft" })).toMatchObject({
      ok: false,
      errors: [{ kind: "not-found", pointer: "/a" }],
    });
    value(await withoutHook.packDraft({ template: v1.template!, manifest: v1.manifest, scenarios: v1.scenarios }));
    expect(await withoutHook.diff({ a: refOf(v1), b: "draft" })).toMatchObject({
      ok: false,
      errors: [{ kind: "not-offered", pointer: "/a" }],
    });
    expect(await withoutHook.diff({ a: "draft", b: refOf(v1) })).toMatchObject({
      ok: false,
      errors: [{ kind: "not-offered", pointer: "/b" }],
    });
  } finally {
    await withoutHook.close();
  }

  // Hash mismatch refuses without running widget code.
  const runner = inProcessRunner();
  const renderSpy = spyOn(runner, "render");
  const badHook = createAuthoring({
    ...packageOptions,
    runner,
    loadPackage: async () => ({ package: v2 }),
  });
  try {
    value(await badHook.packDraft({ template: v1.template!, manifest: v1.manifest, scenarios: v1.scenarios }));
    expect(await badHook.diff({ a: refOf(v1), b: "draft" })).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-document", pointer: "/a/version" }],
    });
    expect(await badHook.diff({ a: { ...refOf(v2), hash: v1.hash }, b: "draft" })).toMatchObject({
      ok: false,
      errors: [{ kind: "hash-mismatch", pointer: "/a/hash" }],
    });
    expect(renderSpy).not.toHaveBeenCalled();
  } finally {
    await badHook.close();
  }

  // Throwing hook returns a fixed message, never leaking thrown text.
  const throwing = createAuthoring({
    ...packageOptions,
    runner: inProcessRunner(),
    loadPackage: async () => {
      throw new Error("secret db error");
    },
  });
  try {
    value(await throwing.packDraft({ template: v1.template!, manifest: v1.manifest, scenarios: v1.scenarios }));
    const res = await throwing.diff({ a: refOf(v1), b: "draft" });
    expect(res).toMatchObject({
      ok: false,
      errors: [{ kind: "render-failed", pointer: "/a", message: "loadPackage hook failed" }],
    });
  } finally {
    await throwing.close();
  }
});

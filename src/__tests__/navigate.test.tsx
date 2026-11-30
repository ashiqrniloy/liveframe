/** @jsxImportSource @arnilo/liveframe/sdk */
// Plan 047 Task 6: a navigation intent the app's router performs (spec §8; design N.1–N.5).
import { describe, expect, test } from "bun:test";
import {
  type Capabilities,
  type Catalog,
  capabilitiesFor,
  checkOffered,
  compileValidator,
  type Intent,
  type IntentOrigin,
  type LiveframeError,
  type Manifest,
  obj,
  str,
  type UiTree,
  validateCapabilities,
  validateManifest,
} from "@arnilo/liveframe";
import { ephemeralManifest, navigate, primitive, render, renderElements } from "@arnilo/liveframe/sdk";
import { createSurfaceCore, createTransport, type SurfaceEvent } from "@arnilo/liveframe/surface";
import { generateDigest, generateElementsSchema, generateTemplateSchema } from "../sdk/gen.ts";
import { renderTemplate, validateTemplate } from "../template/index.ts";
import catalogJson from "./fixtures/proof/catalog.json" with { type: "json" };

const catalog = catalogJson as unknown as Catalog;
/** Relative references, and `https` on two hosts. */
const rule = { schemes: ["https"], relative: true, hosts: ["example.com", "*.example.org"] };
const capabilities: Capabilities = {
  format: "liveframe-capabilities/1",
  actions: { "tasks.claim": { description: "Claim.", args: obj({ id: str({ maxLength: 80 }) }) } },
  sources: {},
  navigation: rule,
};
const manifest: Manifest = {
  format: "liveframe-manifest/1",
  id: "w",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({ task: str({ maxLength: 16 }) }),
  context: obj({}),
  initialState: { task: "42" },
  sources: {},
  actions: ["tasks.claim"],
  navigate: true,
};
const validator = compileValidator({ catalog, capabilities, manifest });

const tree = (onPress: unknown, surfaceId = "s"): UiTree =>
  ({
    format: "liveframe/1",
    catalogId: catalog.catalogId,
    surfaceId,
    revision: 1,
    root: { id: "root", kind: "button", props: { label: "Open" }, events: { onPress } },
  }) as UiTree;
const problems = (onPress: unknown, using = validator): string[] => {
  const result = using.validateTree(tree(onPress));
  return result.ok ? [] : result.errors.map((error) => `${error.kind} ${error.pointer}`);
};
const at = "/root/events/onPress";

/** A core over a button that navigates, with what reaches `onIntent`, `onNavigate` and `onEvent`. */
function mount(onNavigate?: (to: string, origin: IntentOrigin) => unknown) {
  const intents: Intent[] = [];
  const reported: SurfaceEvent[] = [];
  const core = createSurfaceCore({
    catalog,
    validator,
    onIntent: (intent) => void intents.push(intent),
    ...(onNavigate ? { onNavigate } : {}),
    onEvent: (event) => void reported.push(event),
  });
  expect(core.accept(tree({ type: "navigate", to: "/tasks/42" })).ok).toBe(true);
  return { intents, reported, press: () => core.snapshot().root?.emit("onPress") };
}

describe("validation (N.1, N.2)", () => {
  test("navigation_off_the_rule_is_invalid_prop", () => {
    for (const to of ["/tasks/42", "tasks/42?tab=a#b", "https://example.com/x", "https://a.example.org/y"])
      expect(problems({ type: "navigate", to })).toEqual([]);
    for (const to of [
      "javascript:alert(1)",
      "http://example.com/x",
      "//evil.test/x",
      "/\\evil.test",
      "/a b",
      "",
      "x".repeat(2049),
    ])
      expect(problems({ type: "navigate", to })).toEqual([`invalid-prop ${at}/to`]);
    expect(problems({ type: "navigate", to: "x".repeat(2048) })).toEqual([]);
    expect(problems({ type: "navigate" })).toEqual([`invalid-prop ${at}/to`]);
    expect(problems({ type: "navigate", to: 7 })).toEqual([`invalid-prop ${at}/to`]);
  });

  test("navigation_to_an_off_list_host_is_invalid_prop", () => {
    // LF-20's path: viewer data in a URL to another host.
    expect(problems({ type: "navigate", to: "https://evil.test/?q=secret" })).toEqual([`invalid-prop ${at}/to`]);
    expect(problems({ type: "navigate", to: "https://example.com.evil.test/" })).toEqual([`invalid-prop ${at}/to`]);
    // A deployment's `urlHosts` narrows the rule further; a relative reference is still the rule's.
    const narrowed = compileValidator({ catalog, capabilities, manifest, urlHosts: ["a.example.org"] });
    expect(problems({ type: "navigate", to: "https://a.example.org/y" }, narrowed)).toEqual([]);
    expect(problems({ type: "navigate", to: "https://example.com/x" }, narrowed)).toEqual([`invalid-prop ${at}/to`]);
    expect(problems({ type: "navigate", to: "/tasks/42" }, narrowed)).toEqual([]);
  });

  test("navigate_without_a_rule_or_manifest_opt_in_is_refused", () => {
    const { navigate: _optIn, ...silent } = manifest;
    const notOptedIn = compileValidator({ catalog, capabilities, manifest: silent });
    expect(problems({ type: "navigate", to: "/tasks/42" }, notOptedIn)).toEqual([`invalid-prop ${at}/type`]);
    // Opting in under capabilities with no rule fails on install, as an undeclared action does.
    const { navigation: _rule, ...ruleless } = capabilities;
    const installed = validateManifest(manifest, { catalog, capabilities: ruleless });
    expect(installed.ok ? [] : installed.errors.map((e) => `${e.kind} ${e.pointer}`)).toEqual([
      "unknown-name /navigate",
    ]);
    expect(() => compileValidator({ catalog, capabilities: ruleless, manifest })).toThrow();
    expect(capabilitiesFor(ruleless, manifest)).toMatchObject({ ok: false, errors: [{ pointer: "/navigate" }] });
    // The rule is carried to the widget only when it opts in.
    expect(capabilitiesFor(capabilities, manifest)).toMatchObject({ ok: true, value: { navigation: rule } });
    const pruned = capabilitiesFor(capabilities, silent);
    expect(pruned.ok && "navigation" in pruned.value).toBe(false);
  });

  test("navigation_rule_and_opt_in_are_checked_as_documents", () => {
    expect(validateCapabilities(capabilities).ok).toBe(true);
    const pointers = (navigation: unknown) => {
      const result = validateCapabilities({ ...capabilities, navigation });
      return result.ok ? [] : result.errors.map((e) => e.pointer);
    };
    expect(pointers({ schemes: [], relative: true })).toEqual([]);
    expect(pointers({ schemes: [] })).toEqual(["/navigation/schemes"]);
    expect(pointers({ schemes: ["https"], hosts: ["Bad Host"] })[0]).toStartWith("/navigation/hosts");
    expect(pointers({ schemes: ["https"], extra: 1 })[0]).toStartWith("/navigation");
    const optIn = validateManifest({ ...manifest, navigate: false }, { catalog, capabilities });
    expect(optIn.ok).toBe(false);
  });

  test("navigate_takes_no_local_bind_or_from_local", () => {
    for (const field of ["local", "bind", "fromLocal", "value", "args"])
      expect(problems({ type: "navigate", to: "/x", [field]: field === "local" ? [{ key: "q" }] : "q" })).toEqual([
        `invalid-prop ${at}/${field}`,
      ]);
  });
});

describe("delivery (N.3)", () => {
  test("navigate_reaches_on_navigate_and_never_on_intent", () => {
    const navigated: { to: string; origin: IntentOrigin }[] = [];
    const { intents, reported, press } = mount((to, origin) => void navigated.push({ to, origin }));
    expect(press()).toBeUndefined();
    expect(intents).toEqual([]);
    expect(reported).toEqual([]);
    expect(navigated).toMatchObject([{ to: "/tasks/42", origin: { surfaceId: "s", revision: 1, nodeId: "root" } }]);
    expect(navigated[0]?.origin.event).toBe("onPress");
  });

  test("navigate_without_on_navigate_is_dropped_with_an_event", () => {
    const { intents, reported, press } = mount();
    expect(() => press()).not.toThrow();
    expect(intents).toEqual([]);
    expect(reported).toEqual([{ type: "emit-rejected", nodeId: "root", event: "onPress", reason: "no-navigate" }]);
  });

  test("a_failing_on_navigate_is_reported_as_intent_failed", async () => {
    const thrown = mount(() => {
      throw new Error("router");
    });
    expect(() => thrown.press()).not.toThrow();
    expect(thrown.reported).toEqual([{ type: "intent-failed", nodeId: "root", event: "onPress" }]);
    const rejected = mount(() => Promise.reject(new Error("router")));
    rejected.press();
    await Promise.resolve();
    await Promise.resolve();
    expect(rejected.reported).toEqual([{ type: "intent-failed", nodeId: "root", event: "onPress" }]);
  });

  test("navigate_is_not_held_by_the_emit_queue", () => {
    // A host emit in flight holds the next host emit; a navigation still goes at once.
    const navigated: string[] = [];
    const core = createSurfaceCore({
      catalog,
      validator,
      onIntent: () => new Promise(() => {}),
      onNavigate: (to) => void navigated.push(to),
    });
    const root = {
      id: "root",
      kind: "stack",
      props: {},
      children: [
        {
          id: "root/claim",
          kind: "button",
          props: { label: "Claim" },
          events: { onPress: { type: "action", name: "tasks.claim", args: { id: "1" } } },
        },
        { id: "root/open", kind: "button", props: { label: "Open" }, events: { onPress: navigate("/tasks/1") } },
      ],
    };
    expect(core.accept({ ...tree(null), root } as UiTree).ok).toBe(true);
    const [claim, open] = core.snapshot().root?.items ?? [];
    claim?.emit("onPress");
    open?.emit("onPress");
    open?.emit("onPress");
    expect(navigated).toEqual(["/tasks/1", "/tasks/1"]);
    expect(open?.events.onPress?.type).toBe("navigate");
  });

  test("a_navigate_is_never_sent_by_the_transport", () => {
    const posts: unknown[] = [];
    const transport = createTransport({
      placements: ["p"],
      send: (placementId, post) => posts.push({ placementId, post }),
      request: () => undefined,
      draw: () => undefined,
      validator: () => validator,
    });
    const navigated: string[] = [];
    const core = createSurfaceCore({
      catalog,
      validator,
      onIntent: transport.onIntent("p"),
      onNavigate: (to) => void navigated.push(to),
    });
    core.accept(tree({ type: "navigate", to: "/tasks/42" }));
    core.snapshot().root?.emit("onPress");
    expect(navigated).toEqual(["/tasks/42"]);
    expect(posts).toEqual([]);
  });
});

describe("the host (N.4)", () => {
  test("posted_navigate_is_refused_by_check_offered", () => {
    const offered = tree({ type: "navigate", to: "/tasks/42" });
    const origin = { surfaceId: "s", revision: 1, nodeId: "root", event: "onPress" };
    const posted = { type: "navigate", to: "/tasks/42" } as unknown as Intent;
    const errors = (intent: Intent, served = offered): readonly LiveframeError[] => {
      const result = checkOffered(served, origin, intent, validator);
      return result.ok ? [] : result.errors;
    };
    expect(errors(posted)).toMatchObject([{ kind: "invalid-prop", pointer: "/type" }]);
    // Nor a host intent posted against an event offered as `navigate`.
    expect(errors({ type: "action", name: "tasks.claim", args: { id: "1" } })).toMatchObject([
      { kind: "invalid-prop", pointer: "/type" },
    ]);
    // Nor a `navigate` posted against an event that offers a host intent.
    const action = tree({ type: "action", name: "tasks.claim", args: { id: "1" } });
    expect(errors(posted, action)).toMatchObject([{ kind: "invalid-prop", pointer: "/type" }]);
  });
});

describe("authoring", () => {
  test("sdk_template_and_element_json_emit_the_same_navigate", () => {
    const Button = primitive<{ readonly label: string; readonly onPress?: unknown }>("button");
    const inputs = { params: {}, state: { task: "42" }, context: {}, data: {}, actions: {} };
    const options = { validator, surfaceId: "s", revision: 1 };
    const fromSdk = render(
      ({ state }: { readonly state: { readonly task: string } }) => (
        <Button label="Open" onPress={navigate(`/tasks/${state.task}`)} />
      ),
      inputs,
      options,
    );
    const template = {
      format: "liveframe-template/1",
      root: {
        kind: "button",
        props: { label: "Open" },
        events: { onPress: { type: "navigate", to: { $concat: ["/tasks/", { $path: "state.task" }] } } },
      },
    } as const;
    expect(validateTemplate(template, { catalog, capabilities, manifest } as never)).toMatchObject({ ok: true });
    const fromTemplate = renderTemplate(template as never, inputs, options);
    const elementsValidator = compileValidator({
      catalog,
      capabilities,
      manifest: ephemeralManifest({ catalogId: catalog.catalogId, actions: [], navigate: true }),
    });
    const fromElements = renderElements(
      { kind: "button", props: { label: "Open" }, events: { onPress: { type: "navigate", to: "/tasks/42" } } },
      { ...options, validator: elementsValidator },
    );
    const expected = { onPress: { type: "navigate", to: "/tasks/42" } } as const;
    for (const result of [fromSdk, fromTemplate, fromElements]) {
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
      expect(result.value.root.events).toEqual(expected);
    }
    // The same rule holds on each path: an off-rule target fails at `/to`.
    const offRule = renderElements(
      { kind: "button", props: { label: "Open" }, events: { onPress: { type: "navigate", to: "https://evil.test" } } },
      { ...options, validator: elementsValidator },
    );
    // Element JSON reports inside the node it names; `render` from the tree root.
    const atNode = [{ kind: "invalid-prop", nodeId: "root", pointer: "/events/onPress/to" }];
    expect(offRule).toMatchObject({ ok: false, errors: atNode });
    const offRuleSdk = render(() => <Button label="Open" onPress={navigate("https://evil.test")} />, inputs, options);
    expect(offRuleSdk).toMatchObject({
      ok: false,
      errors: [{ kind: "invalid-prop", nodeId: "root", pointer: `${at}/to` }],
    });
  });

  test("sdk_navigate_checks_its_target", () => {
    expect(navigate("/a")).toEqual({ type: "navigate", to: "/a" });
    expect(Object.isFrozen(navigate("/a"))).toBe(true);
    expect(() => navigate("")).toThrow(TypeError);
    expect(() => navigate("x".repeat(2049))).toThrow(TypeError);
    expect(() => navigate(7 as never)).toThrow(TypeError);
  });

  test("a_template_navigates_only_when_the_manifest_opts_in", () => {
    const { navigate: _optIn, ...silent } = manifest;
    const result = validateTemplate(
      {
        format: "liveframe-template/1",
        root: { kind: "button", props: { label: "O" }, events: { onPress: navigate("/x") } },
      },
      { catalog, capabilities, manifest: silent } as never,
    );
    expect(result.ok ? [] : result.errors.map((e) => `${e.kind} ${e.pointer}`)).toEqual([`invalid-prop ${at}/type`]);
  });

  test("generated_schemas_and_digest_name_navigate_only_under_a_rule", () => {
    const elements = JSON.parse(generateElementsSchema(catalog, { navigation: rule }));
    expect(JSON.stringify(elements.$defs.intent)).toContain('"navigate"');
    expect(JSON.stringify(JSON.parse(generateElementsSchema(catalog)).$defs.intent)).not.toContain('"navigate"');
    const withRule = JSON.parse(generateTemplateSchema(catalog, { manifest, capabilities }));
    expect(JSON.stringify(withRule.$defs.intent)).toContain('"navigate"');
    const { navigate: _optIn, ...silent } = manifest;
    const without = JSON.parse(generateTemplateSchema(catalog, { manifest: silent, capabilities }));
    expect(JSON.stringify(without.$defs.intent)).not.toContain('"navigate"');
    expect(generateDigest(catalog, { capabilities })).toContain('{"type": "navigate", "to": <target>}');
    const { navigation: _rule, ...ruleless } = capabilities;
    expect(generateDigest(catalog, { capabilities: ruleless })).not.toContain('"type": "navigate"');
  });
});

/** @jsxImportSource @arnilo/liveframe/sdk */
import { describe, expect, test } from "bun:test";
import {
  action,
  type Element,
  Fragment,
  jsx,
  primitive,
  render,
  state,
  type WidgetInputs,
  type WidgetProps,
} from "@arnilo/liveframe/sdk";
import { compileValidator, type LiveframeError, type UiNode } from "../index.ts";
import { encodeSegment } from "../validate/structure.ts";
import manifest from "./fixtures/proof/agent-home.manifest.json" with { type: "json" };
import capabilities from "./fixtures/proof/capabilities.json" with { type: "json" };
import catalogDocument from "./fixtures/proof/catalog.json" with { type: "json" };

const validator = compileValidator({ catalog: catalogDocument, capabilities, manifest });

const Stack = primitive<{ readonly children?: unknown; readonly padding?: string; readonly gap?: string }>("stack");
const Text = primitive<{ readonly text: string }>("text");
const Button = primitive<{
  readonly label: string;
  readonly variant?: string;
  readonly onPress?: unknown;
  readonly children?: unknown;
}>("button");
const Nope = primitive("nope");
const KeyedText = ({ nodeKey }: { readonly nodeKey: string }) => jsx(Text, { text: "child" }, nodeKey);

const inputs: WidgetInputs = {
  params: { canAct: true, canEscalate: false, canViewAlerts: true },
  state: {
    filter: "all",
    selected: "decision-8812",
    cursors: { decisions: "start", tasks: "start", alerts: "start" },
    escalating: "",
    reason: "",
  },
  data: {},
  context: { size: "small" },
};
const options = { validator, surfaceId: "home", revision: 1 };
type Options = typeof options & { readonly limits?: { readonly nodes?: number; readonly bytes?: number } };

function rendered(element: unknown): UiNode {
  const result = render(() => element, inputs, options);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const validation = validator.validateTree(result.value);
  if (!validation.ok) throw new Error(JSON.stringify(validation.errors));
  return result.value.root;
}

function failures(
  widget: (props: WidgetProps) => unknown,
  renderOptions: Options = options,
): readonly LiveframeError[] {
  const result = render(widget, inputs, renderOptions);
  return result.ok ? [] : result.errors;
}

function ids(node: UiNode): string[] {
  return [node.id, ...(node.children ?? []).flatMap(ids)];
}

describe("sdk render", () => {
  test("render_error_kinds", () => {
    const cases: readonly {
      readonly kind: LiveframeError["kind"];
      readonly widget: (props: WidgetProps) => unknown;
      readonly options?: Options;
    }[] = [
      {
        kind: "host-element",
        // @ts-expect-error: host elements are not in the JSX namespace (spec §7.1)
        widget: () => <div />,
      },
      { kind: "unknown-component", widget: () => <Nope /> },
      {
        kind: "invalid-prop",
        // @ts-expect-error: text is required, so the validator reports it
        widget: () => <Text />,
      },
      {
        kind: "invalid-children",
        widget: () => (
          // @ts-expect-error: text takes no children; the structure rule reports it
          <Text text="a">
            <Text text="b" />
          </Text>
        ),
      },
      {
        kind: "missing-key",
        widget: () => {
          // biome-ignore lint/correctness/useJsxKeyInIterable: the missing keys are the case under test
          const rows = [<Text text="a" />, <Text text="b" />];
          return <Stack>{rows}</Stack>;
        },
      },
      {
        kind: "duplicate-key",
        widget: () => (
          <Stack>
            <Text key="a" text="a" />
            <Text key="a" text="b" />
          </Stack>
        ),
      },
      {
        kind: "undeclared-event",
        widget: () => <Button label="a" {...{ onHover: action("tasks.claim", { id: "t" }) }} />,
      },
      { kind: "undeclared-action", widget: () => <Button label="a" onPress={action("nope", {})} /> },
      {
        kind: "function-prop",
        // @ts-expect-error: a function is not JSON, and the renderer reports it
        widget: () => <Text {...{ text: () => "a" }} />,
      },
      { kind: "async-render", widget: async () => <Text text="a" /> },
      {
        kind: "render-failed",
        widget: () => {
          throw new Error("boom");
        },
      },
      {
        kind: "limit-exceeded",
        widget: () => (
          <Stack>
            <Text text="a" />
          </Stack>
        ),
        options: { ...options, limits: { nodes: 1 } },
      },
    ];

    for (const entry of cases) {
      const errors = failures(entry.widget, entry.options ?? options);
      const error = errors.find((candidate) => candidate.kind === entry.kind);
      expect({ kind: entry.kind, found: error?.kind }).toEqual({ kind: entry.kind, found: entry.kind });
      expect(error?.nodeId).toBeString();
      expect(error?.pointer).toBeString();
    }
    expect(failures(cases[10]?.widget ?? (() => null))[0]?.message).toBe("Widget threw Error");
  });

  test("ids_are_key_paths", () => {
    const row = (id: string) => <Button key={id} label={`Claim ${id}`} />;

    const root = rendered(<Stack>{[row("row:4812"), row("row:4813")]}</Stack>);
    expect(ids(root)).toEqual(["root", "root/row:4812", "root/row:4813"]);

    const reordered = rendered(<Stack>{[row("row:4813"), row("row:4812")]}</Stack>);
    expect(ids(reordered).sort()).toEqual(ids(root).sort());

    const fragment = rendered(
      <Stack>
        {/* biome-ignore lint/complexity/noUselessFragments: the fragment adds no id segment, which is the case under test */}
        <>
          <Button key="claim" label="Claim" />
        </>
      </Stack>,
    );
    expect(ids(fragment)).toEqual(["root", "root/claim"]);
  });

  test("lone_surrogate_keys_return_typed_errors", () => {
    for (const key of ["\ud800", "\udfff", "a\ud800b", "😀\udfff"]) {
      for (const child of [
        jsx(Text, { text: "child" }, key),
        jsx(Fragment, { children: <Text text="child" /> }, key),
        jsx(KeyedText, { nodeKey: key }),
      ]) {
        const errors = failures(() => <Stack>{child}</Stack>);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ kind: "invalid-prop", pointer: "/root", nodeId: "root" });
      }
    }
  });

  test("unicode_key_paths_preserve_surrogate_pairs_and_escaping", () => {
    const key = "row:😀/世";
    const segment = "row:%F0%9F%98%80%2F%E4%B8%96";
    const root = rendered(<Stack>{jsx(Text, { text: "child" }, key)}</Stack>);
    expect(ids(root)).toEqual(["root", `root/${segment}`]);
    const fragment = rendered(<Stack>{jsx(Fragment, { children: <Text key="child" text="child" /> }, key)}</Stack>);
    expect(ids(fragment)).toEqual(["root", `root/${segment}/child`]);
  });

  test("props_split_into_variant_style_events_and_props", () => {
    const root = rendered(
      <Stack padding="space.3">
        <Button key="claim" variant="ghost" label="Claim" onPress={state.set("selected", "t1")} />
      </Stack>,
    );

    expect(root.style).toEqual({ padding: "space.3" });
    const button = root.children?.[0];
    expect(button?.variant).toBe("ghost");
    expect(button?.props).toEqual({ label: "Claim" });
    expect(button?.events).toEqual({ onPress: { type: "setState", key: "selected", value: "t1" } });
  });

  test("widget_runs_once_and_two_root_nodes_fail", () => {
    let calls = 0;
    const single = render(
      () => {
        calls++;
        return <Text text="one" />;
      },
      inputs,
      options,
    );
    expect(single.ok).toBe(true);
    expect(calls).toBe(1);

    const roots = failures(() => (
      <>
        <Text key="a" text="a" />
        <Text key="b" text="b" />
      </>
    ));
    expect(roots.map((error) => error.kind)).toEqual(["invalid-children"]);
  });

  test("class_name_and_style_strings_rejected", () => {
    for (const props of [{ className: "bad" }, { style: "color: red" }, { colour: "red" }]) {
      const errors = failures(() => <Text text="a" {...props} />);
      expect(errors.map((error) => error.kind)).toEqual(["invalid-prop"]);
      expect(errors[0]?.pointer).toStartWith("/root/props/");
    }
  });

  test("errors_are_bounded", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `item-${i}`);
    const errors = failures(() => (
      <Stack>
        {rows.map((row) => (
          // @ts-expect-error: text is required, so every node fails
          <Text key={row} />
        ))}
      </Stack>
    ));
    expect(errors).toHaveLength(21);
    expect(errors.at(-1)?.kind).toBe("limit-exceeded");
    expect(errors.at(-1)?.message).toBe("Error collection limit reached");
  });

  test("rendered_trees_pass_validate_tree", () => {
    const widgets = [
      () => <Text text="plain" />,
      () => <Button label={'escaped "quotes" · 世界'} variant="ghost" onPress={action("tasks.claim", { id: "t1" })} />,
      () => (
        <Stack gap="space.2">
          <Text key="a" text="a" />
          <Button key="b" label="b" onPress={action("tasks.claim", { id: "t1" })} />
        </Stack>
      ),
      () => (
        <Stack padding="space.3">
          <Text key="héllo 世界" text="unicode ✓" />
        </Stack>
      ),
    ];
    for (const widget of widgets) {
      const result = render(widget, inputs, options);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(validator.validateTree(result.value).ok).toBe(true);

      const bytes = Buffer.byteLength(JSON.stringify(result.value));
      expect(render(widget, inputs, { ...options, limits: { bytes } }).ok).toBe(true);
      expect(render(widget, inputs, { ...options, limits: { bytes: bytes - 1 } }).ok).toBe(false);
      expect(validator.validateTree(result.value, { limits: { bytes } }).ok).toBe(true);
      expect(validator.validateTree(result.value, { limits: { bytes: bytes - 1 } }).ok).toBe(false);
    }
  });
});

function Group() {
  return (
    <>
      <Text key="label" text="group" />
      <Button key="open" label="Open" />
    </>
  );
}

test("keyed_fragments_preserve_component_paths", () => {
  const root = rendered(
    <Stack>
      {["a", "b"].map((key) => (
        <Group key={key} />
      ))}
    </Stack>,
  );
  expect(ids(root)).toEqual(["root", "root/a/label", "root/a/open", "root/b/label", "root/b/open"]);
  expect(
    failures(() => (
      <Stack>
        {["a", "a"].map((key) => (
          <Group key={key} />
        ))}
      </Stack>
    ))[0]?.kind,
  ).toBe("duplicate-key");
  expect(
    failures(() => (
      <Stack>
        {[1, 2].map(() => (
          // biome-ignore lint/correctness/useJsxKeyInIterable: missing keys are the regression case
          <Group />
        ))}
      </Stack>
    ))[0]?.kind,
  ).toBe("missing-key");
});

// A component that discards what it is given: its props are checked before it runs.
const Label = (_props: { readonly children?: unknown; readonly [prop: string]: unknown }) => <Text text="a" />;
const Throws = () => {
  throw new Error("x".repeat(600));
};
// Both cast away their real return type: the renderer, not TypeScript, is the case under test.
const Async = (async () => <Text text="a" />) as unknown as () => Element;
const NotAnElement = (() => ({ type: "text" })) as unknown as () => Element;
const Recursive = (): Element => <Recursive />;
const nestedChildren = (levels: number) => {
  let inner: unknown = <Text key="leaf" text="a" />;
  for (let i = 0; i < levels; i++) inner = [inner];
  return inner;
};

describe("composed components and fragments", () => {
  test("nested_callback_in_composed_props_is_function_prop", () => {
    const payload = { callback: () => 0 };
    const errors = failures(() => <Label {...{ payload }} />);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      kind: "function-prop",
      pointer: "/payload/callback",
      nodeId: "root",
      expected: "JSON data, not a function",
    });

    const promise = { payload: { ready: Promise.resolve(1) } };
    expect(failures(() => <Label {...promise} />)[0]).toMatchObject({
      kind: "async-render",
      pointer: "/payload/ready",
      nodeId: "root",
    });

    // The input walker's depth bound applies here too, and an escaped name keeps the pointer exact.
    let deep: unknown = () => 0;
    for (let i = 0; i <= 128; i++) deep = { nested: deep };
    expect(failures(() => <Label {...{ "pay/load": deep }} />)[0]).toMatchObject({
      kind: "invalid-prop",
      pointer: `/pay~1load${"/nested".repeat(128)}`,
    });
    expect(failures(() => <Label {...{ "pay/load": { callback: () => 0 } }} />)[0]?.pointer).toBe(
      "/pay~1load/callback",
    );
  });

  test("composed_component_error_paths", () => {
    const cases: readonly {
      readonly kind: LiveframeError["kind"];
      readonly pointer: string;
      readonly nodeId: string;
      readonly widget: () => unknown;
    }[] = [
      // The expansion depth limit.
      { kind: "limit-exceeded", pointer: "", nodeId: "root", widget: () => <Recursive /> },
      // A top-level function prop.
      {
        kind: "function-prop",
        pointer: "/onPress",
        nodeId: "root",
        widget: () => <Label {...{ onPress() {} }} />,
      },
      // A component that throws, with a fixed message and its own node location.
      { kind: "render-failed", pointer: "", nodeId: "root", widget: () => <Throws /> },
      // A promise return.
      { kind: "async-render", pointer: "", nodeId: "root", widget: () => <Async /> },
      // A non-element return.
      { kind: "unknown-component", pointer: "", nodeId: "root", widget: () => <NotAnElement /> },
      // Invalid keys: empty, more than 128 characters and NaN.
      { kind: "invalid-prop", pointer: "", nodeId: "root", widget: () => <Label key="" /> },
      { kind: "invalid-prop", pointer: "", nodeId: "root", widget: () => <Label key={"k".repeat(129)} /> },
      { kind: "invalid-prop", pointer: "", nodeId: "root", widget: () => <Label key={Number.NaN} /> },
      // A fragment with props.
      {
        kind: "invalid-prop",
        pointer: "/style",
        nodeId: "root",
        widget: () => jsx(Fragment, { children: jsx(Text, { key: "a", text: "a" }), style: "raw css" }),
      },
      // The nested child-array depth limit.
      {
        kind: "limit-exceeded",
        pointer: "/root",
        nodeId: "root",
        widget: () => <Stack>{nestedChildren(66) as never}</Stack>,
      },
    ];

    for (const entry of cases) {
      // A failure before the root exists also adds the "exactly one root element" error; the
      // branch's own error is the first one.
      expect(failures(entry.widget)[0]).toMatchObject({
        kind: entry.kind,
        pointer: entry.pointer,
        nodeId: entry.nodeId,
      });
    }
    const error = failures(() => <Throws />)[0];
    expect(error).toMatchObject({ message: "Widget threw Error" });
    expect(error).not.toHaveProperty("debug");
    expect(render(() => <Throws />, inputs, { ...options, debug: true })).toMatchObject({
      ok: false,
      errors: expect.arrayContaining([
        expect.objectContaining({ message: "Widget threw Error", debug: "x".repeat(600) }),
      ]),
    });
  });
});

describe("plan 050 Task 9a: fixed per-node costs", () => {
  const encodedBefore = (segment: string) => encodeURIComponent(segment).replaceAll("%3A", ":");

  test("encode_segment_matches_encode_uri_component_for_every_kept_character_and_a_seeded_set", () => {
    for (let code = 0; code < 128; code++) {
      const char = String.fromCharCode(code);
      expect(encodeSegment(char)).toBe(encodedBefore(char));
      expect(encodeSegment(`row${char}4812`)).toBe(encodedBefore(`row${char}4812`));
    }
    expect(encodeSegment("")).toBe("");
    expect(encodeSegment("row:4812")).toBe("row:4812");
    // mulberry32: a fixed seed keeps every run on the same strings.
    let seed = 9;
    const next = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pool = ["a", "Z", "0", ":", "-", "_", "~", " ", "/", "%", "%3A", "?", "#", "é", "行", "😀", "'", "(", "*"];
    for (let i = 0; i < 2_000; i++) {
      const length = Math.floor(next() * 8);
      const segment = Array.from({ length }, () => pool[Math.floor(next() * pool.length)]).join("");
      expect(encodeSegment(segment)).toBe(encodedBefore(segment));
    }
    for (const lone of ["\uD800", "a\uDC00", "\uDBFFz"]) {
      expect(() => encodedBefore(lone)).toThrow(URIError);
      expect(() => encodeSegment(lone)).toThrow(URIError);
    }
  });

  test("elements_intents_and_inputs_are_still_frozen", () => {
    let seen: { element: Element; intent: unknown; inputs: Record<string, unknown> } | undefined;
    const widget = (params: unknown, widgetState: unknown, data: unknown, context: unknown) => {
      const intent = action("tasks.claim", { id: "row:1" });
      const element = <Button label="Claim" onPress={intent} />;
      seen = { element, intent, inputs: { params, state: widgetState, data, context } };
      return <Stack>{element}</Stack>;
    };
    const result = render(widget as never, inputs, options);
    expect(result.ok).toBe(true);
    if (!seen || !result.ok) throw new Error("the widget did not run");
    const { element, intent, inputs: given } = seen;
    const writes: (() => void)[] = [
      () => ((element as unknown as { key: string }).key = "x"),
      () => ((element.props as Record<string, unknown>).label = "x"),
      () => ((intent as { name: string }).name = "x"),
      () => ((intent as { args: { id: string } }).args.id = "x"),
      () => ((given.state as { selected: string }).selected = "x"),
      () => ((given.state as { cursors: { tasks: string } }).cursors.tasks = "x"),
      () => ((given.data as Record<string, unknown>).x = 1),
      () => ((given.params as Record<string, unknown>).x = 1),
      () => ((given.context as Record<string, unknown>).x = 1),
      () => ((result.value.root as { kind: string }).kind = "x"),
    ];
    for (const write of writes) expect(write).toThrow(TypeError);
  });
});

/** @jsxImportSource @arnilo/liveframe/sdk */
// A node's `keys` field (spec §9, §10): the closed chord grammar, the per-node and tree-level rejections, and the
// field carried unchanged through `render()`, element JSON, streams, templates, patches and the patched walk.
import { expect, test } from "bun:test";
import {
  primitive,
  render,
  renderElements,
  type Shortcuts,
  streamElements,
  type WidgetInputs,
} from "@arnilo/liveframe/sdk";
import { ariaKeyShortcuts, CHORD_KEYS, CHORD_PATTERN, chordText, parseChord } from "../formats/keys.ts";
import {
  applyPatch,
  compileValidator,
  diffTrees,
  type LiveframeError,
  type UiNode,
  type UiTree,
  validateCapabilities,
  validateCatalog,
  validateManifest,
  validatePatched,
} from "../index.ts";
import { renderTemplate, type Template, validateTemplate } from "../template/index.ts";
import { acceptedBy } from "../validate/accepted.ts";
import { factsOf } from "../validate/compile.ts";
import capabilitiesDocument from "../../conformance/corpus/common/capabilities.json" with { type: "json" };
import manifestDocument from "../../conformance/corpus/common/local-manifest.json" with { type: "json" };
import catalogDocument from "./fixtures/proof/catalog.json" with { type: "json" };
import { Button as GeneratedButton, TextField as GeneratedTextField } from "./fixtures/widgets/ui.gen.ts";

const catalog = validateCatalog(catalogDocument);
const capabilities = validateCapabilities(capabilitiesDocument);
if (!catalog.ok || !capabilities.ok) throw new Error("Invalid fixtures");
const manifest = validateManifest(manifestDocument, { catalog: catalog.value, capabilities: capabilities.value });
if (!manifest.ok) throw new Error(JSON.stringify(manifest.errors));
const validator = compileValidator({
  catalog: catalogDocument,
  capabilities: capabilitiesDocument,
  manifest: manifestDocument,
});
const options = { validator, surfaceId: "keys", revision: 1 };
const inputs: WidgetInputs = {
  params: { canAct: true, canEscalate: false, canViewAlerts: true },
  state: manifestDocument.initialState,
  data: {},
  context: { size: "small" },
};
const gate = { $path: "local.expanded" };
const press = { type: "setLocal", key: "expanded", value: true } as const;

type Marks = { readonly when?: unknown; readonly keys?: Shortcuts<"onPress"> };
const Stack = primitive<Marks & { readonly children?: unknown }>("stack");
const Button = primitive<Marks & { readonly label: string; readonly onPress?: unknown }>("button");

const button = (name: string, extra: Partial<UiNode> = {}): UiNode => ({
  id: `root/${name}`,
  kind: "button",
  props: { label: name },
  events: { onPress: press },
  ...extra,
});
const tree = (children: readonly UiNode[], revision = 1): UiTree => ({
  format: "liveframe/1",
  catalogId: "proof.ui@1",
  surfaceId: "keys",
  revision,
  root: { id: "root", kind: "stack", props: {}, children },
});
const value = <T,>(result: { ok: true; value: T } | { ok: false; errors: readonly LiveframeError[] }): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
};
const failure = (result: { ok: boolean; errors?: readonly LiveframeError[] }) => {
  expect(result.ok).toBe(false);
  return (result.errors ?? []).map(({ kind, pointer }) => ({ kind, pointer }));
};
const withKeys = (keys: Record<string, unknown>) =>
  tree([button("save", { keys: keys as NonNullable<UiNode["keys"]> })]);

test("keys_chord_outside_the_grammar_is_invalid_prop", () => {
  for (const chord of ["", "s+mod", "mod+", "mod++", "+", "tab", "mod+tab", "meta+s", "S", "mod+S", "f13", "f0"])
    expect(parseChord(chord)).toBeUndefined();
  for (const chord of ["cmd+s", "mod+s ", " s", "ctrl+mod+s", "mod+ctrl+s", "alt+alt+s", "shift+shift+s", "é"])
    expect(parseChord(chord)).toBeUndefined();
  expect(parseChord("x".repeat(10_000))).toBeUndefined();
  // Every key in the table parses alone and under every modifier set the grammar allows.
  for (const key of CHORD_KEYS) {
    expect(parseChord(key)?.key).toBe(key);
    expect(parseChord(`mod+alt+${key}`)?.key).toBe(key);
  }
  // The published pattern accepts exactly what the parser accepts.
  const pattern = new RegExp(CHORD_PATTERN, "u");
  for (const head of ["", "mod+", "ctrl+", "mod+alt+", "alt+shift+", "shift+", "ctrl+alt+shift+", "shift+mod+"])
    for (const key of [...CHORD_KEYS, "tab", "+", "S"])
      expect(pattern.test(`${head}${key}`)).toBe(parseChord(`${head}${key}`) !== undefined);
  for (const chord of ["tab", "mod+tab", "f13", "cmd+s"])
    expect(failure(validator.validateTree(withKeys({ [chord]: { event: "onPress" } })))).toEqual([
      { kind: "invalid-prop", pointer: `/root/children/0/keys/${chord}` },
    ]);
});

test("keys_chord_has_one_spelling", () => {
  expect(parseChord("ctrl+alt+shift+k")).toEqual({ mod: false, ctrl: true, alt: true, shift: true, key: "k" });
  for (const chord of ["shift+mod+s", "alt+mod+s", "shift+alt+s", "mod+ctrl+s"])
    expect(parseChord(chord)).toBeUndefined();
  // A punctuation key takes no shift: the character it gives depends on the layout.
  expect(parseChord("mod+/")).toBeDefined();
  expect(parseChord("shift+/")).toBeUndefined();
  expect(parseChord("mod+shift+[")).toBeUndefined();
  for (const chord of ["mod+s", "ctrl+alt+shift+f12", "/", "alt+\\"])
    expect(chordText(parseChord(chord) as never)).toBe(chord);
  expect(failure(validator.validateTree(withKeys({ "shift+mod+s": { event: "onPress" } })))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/keys/shift+mod+s" },
  ]);
});

test("keys_entry_and_record_are_closed_and_bounded", () => {
  const nine = Object.fromEntries("abcdefghi".split("").map((key) => [key, { event: "onPress" }]));
  expect(failure(validator.validateTree(withKeys(nine)))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/keys" },
  ]);
  expect(failure(validator.validateTree(withKeys({})))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/keys" },
  ]);
  expect(failure(validator.validateTree(withKeys({ s: { event: "onPress", extra: 1 } })))[0]?.pointer).toBe(
    "/root/children/0/keys/s/extra",
  );
  expect(failure(validator.validateTree(withKeys({ s: { event: "onPress", scope: "page" } })))[0]?.pointer).toBe(
    "/root/children/0/keys/s/scope",
  );
  expect(
    failure(validator.validateTree(withKeys({ s: { event: "onPress", label: "x".repeat(81) } })))[0]?.pointer,
  ).toBe("/root/children/0/keys/s/label");
  expect(failure(validator.validateTree(withKeys({ s: { event: "onPress", label: "" } })))[0]?.pointer).toBe(
    "/root/children/0/keys/s/label",
  );
  expect(value(validator.validateTree(withKeys({ s: { event: "onPress", label: "x".repeat(80), scope: "node" } }))));
});

test("keys_event_must_be_offered_by_the_same_node", () => {
  // An event the catalog declares for the kind but the node does not offer.
  const bare = tree([{ id: "root/save", kind: "button", props: { label: "Save" }, keys: { s: { event: "onPress" } } }]);
  expect(failure(validator.validateTree(bare))).toEqual([
    { kind: "undeclared-event", pointer: "/root/children/0/keys/s/event" },
  ]);
  // Another node's event, or an event no kind declares.
  const other = tree([
    button("a"),
    { id: "root/b", kind: "button", props: { label: "B" }, keys: { b: { event: "onPress" } } },
  ]);
  expect(failure(validator.validateTree(other))).toEqual([
    { kind: "undeclared-event", pointer: "/root/children/1/keys/b/event" },
  ]);
  expect(failure(validator.validateTree(withKeys({ s: { event: "onSubmit" } })))).toEqual([
    { kind: "undeclared-event", pointer: "/root/children/0/keys/s/event" },
  ]);
});

test("keys_event_must_carry_nothing", () => {
  const field = tree([
    {
      id: "root/name",
      kind: "textField",
      props: { label: "Name" },
      events: { onChange: { type: "setLocal", key: "q" } },
      keys: { enter: { event: "onChange" } },
    },
  ]);
  expect(failure(validator.validateTree(field))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/0/keys/enter/event" },
  ]);
});

test("keys_same_surface_chord_on_two_ungated_nodes_is_rejected", () => {
  const twice = tree([
    button("a", { keys: { "mod+s": { event: "onPress" } } }),
    button("b", { keys: { "mod+s": { event: "onPress" } } }),
  ]);
  expect(failure(validator.validateTree(twice))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/1/keys/mod+s" },
  ]);
  // `mod` and `ctrl` are one chord off Apple platforms, so they conflict too.
  const spelled = tree([
    button("a", { keys: { "ctrl+s": { event: "onPress" } } }),
    button("b", { keys: { "mod+s": { event: "onPress" } } }),
  ]);
  expect(failure(validator.validateTree(spelled))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/1/keys/mod+s" },
  ]);
  // One node may hold both, and a node-scoped chord competes with nothing.
  expect(
    value(
      validator.validateTree(
        tree([button("a", { keys: { "mod+s": { event: "onPress" }, "ctrl+s": { event: "onPress" } } })]),
      ),
    ),
  );
  const scoped = tree([
    button("a", { keys: { "mod+s": { event: "onPress" } } }),
    button("b", { keys: { "mod+s": { event: "onPress", scope: "node" } } }),
  ]);
  expect(value(validator.validateTree(scoped)));
});

test("keys_same_chord_under_different_when_gates_is_accepted", () => {
  const gated = tree([
    button("a", { keys: { "mod+s": { event: "onPress" } } }),
    {
      id: "root/panel",
      kind: "stack",
      props: {},
      when: gate,
      children: [{ ...button("b", { keys: { "mod+s": { event: "onPress" } } }), id: "root/panel/b" }],
    },
  ]);
  expect(value(validator.validateTree(gated)));
  expect(
    value(
      validator.validateTree(
        tree([
          button("a", { when: gate, keys: { "mod+s": { event: "onPress" } } }),
          button("b", { keys: { "mod+s": { event: "onPress" } } }),
        ]),
      ),
    ),
  );
});

test("keys_over_the_tree_limit_is_limit_exceeded", () => {
  const letters = "abcdefghijklmnopqrstuvwxyz".split("");
  const chords = ["", "alt+", "mod+"].flatMap((head) => letters.map((key) => `${head}${key}`));
  const nodes = (count: number) =>
    Array.from({ length: Math.ceil(count / 8) }, (_, n) =>
      button(`b${n}`, {
        keys: Object.fromEntries(
          chords.slice(n * 8, Math.min(count, n * 8 + 8)).map((chord) => [chord, { event: "onPress", scope: "node" }]),
        ) as NonNullable<UiNode["keys"]>,
      }),
    );
  expect(value(validator.validateTree(tree(nodes(64)))));
  expect(failure(validator.validateTree(tree(nodes(65))))).toEqual([
    { kind: "limit-exceeded", pointer: `/root/children/8/keys/${chords[64]}` },
  ]);
});

test("keys_count_toward_the_byte_budget_as_render_counts_them", () => {
  const widget = () => (
    <Stack>
      <Button label="Save" onPress={press} keys={{ "mod+s": { event: "onPress", label: "Save" } }} />
    </Stack>
  );
  const drawn = value(render(widget, inputs, options));
  const size = new TextEncoder().encode(JSON.stringify(drawn)).length;
  expect(validator.validateTree(structuredClone(drawn), { limits: { bytes: size } }).ok).toBe(true);
  expect(failure(validator.validateTree(structuredClone(drawn), { limits: { bytes: size - 1 } }))[0]?.kind).toBe(
    "limit-exceeded",
  );
  expect(render(widget, inputs, { ...options, limits: { bytes: size } }).ok).toBe(true);
  expect(failure(render(widget, inputs, { ...options, limits: { bytes: size - 1 } }))[0]?.kind).toBe("limit-exceeded");
});

test("render_carries_keys_and_records_them_as_the_walk_does", () => {
  const keys = { "mod+s": { event: "onPress", label: "Save" }, escape: { event: "onPress", scope: "node" } } as const;
  const drawn = value(
    render(
      () => (
        <Stack>
          <Button label="Save" onPress={press} keys={keys} />
        </Stack>
      ),
      inputs,
      options,
    ),
  );
  expect(drawn.root.children?.[0]?.keys).toEqual(keys);
  expect(JSON.stringify(drawn.root.children?.[0]?.props)).not.toContain("keys");
  // `render()`'s record equals a whole walk's.
  const walked = structuredClone(drawn);
  value(validator.validateTree(walked));
  const key = factsOf(validator) as object;
  expect(acceptedBy(drawn, key)?.shortcuts).toEqual(acceptedBy(walked, key)?.shortcuts as never);
  expect(acceptedBy(drawn, key)?.shortcuts.length).toBe(2);
  // The tree-level rules hold in `render()` too, at the element's pointer.
  const twice = render(
    () => (
      <Stack>
        <Button label="A" onPress={press} keys={{ "mod+s": { event: "onPress" } }} />
        <Button label="B" key="b" onPress={press} keys={{ "ctrl+s": { event: "onPress" } }} />
      </Stack>
    ),
    inputs,
    options,
  );
  expect(failure(twice)).toEqual([{ kind: "invalid-prop", pointer: "/root/b/keys/ctrl+s" }]);
  const unoffered = render(() => <Button label="A" keys={{ s: { event: "onPress" } }} />, inputs, options);
  expect(failure(unoffered)).toEqual([{ kind: "undeclared-event", pointer: "/root/keys/s/event" }]);
  const fn = render(() => <Button label="A" keys={(() => 1) as never} />, inputs, options);
  expect(failure(fn)[0]?.pointer).toBe("/root/keys");
});

test("generated_jsx_types_limit_keys_to_value_less_events", () => {
  // Type-level only: the generated components type `keys` from the catalog.
  const typed = () => [
    <GeneratedButton key="a" label="A" keys={{ "mod+s": { event: "onPress" } }} />,
    // @ts-expect-error A chord outside the grammar does not compile.
    <GeneratedButton key="b" label="B" keys={{ "shift+mod+s": { event: "onPress" } }} />,
    // @ts-expect-error A value-carrying event cannot be raised by a key.
    <GeneratedTextField key="c" label="C" keys={{ "mod+s": { event: "onChange" } }} />,
    // @ts-expect-error Another kind's event is not this kind's.
    <GeneratedButton key="d" label="D" keys={{ "mod+s": { event: "onChange" } }} />,
  ];
  expect(typeof typed).toBe("function");
});

test("element_json_and_streams_carry_keys", () => {
  const elements = {
    kind: "stack",
    children: [
      {
        kind: "button",
        key: "a",
        props: { label: "A" },
        events: { onPress: press },
        keys: { "mod+s": { event: "onPress" } },
      },
    ],
  };
  const drawn = value(renderElements(elements, options));
  expect(drawn.root.children?.[0]?.keys).toEqual({ "mod+s": { event: "onPress" } });
  const fragment = { kind: "stack", children: [{ kind: "fragment", keys: { s: { event: "onPress" } }, children: [] }] };
  expect(failure(renderElements(fragment, options))).toEqual([{ kind: "invalid-prop", pointer: "/children/0/keys" }]);
  const props = { kind: "button", props: { label: "A", keys: {} } };
  expect(failure(renderElements(props, options))[0]?.pointer).toBe("/props/keys");
  const stream = streamElements(options);
  stream.push(JSON.stringify(elements));
  expect(value(stream.end()).root.children?.[0]?.keys).toEqual({ "mod+s": { event: "onPress" } });
});

test("templates_carry_keys_as_literal_data", () => {
  const document: Template = {
    format: "liveframe-template/1",
    root: {
      kind: "stack",
      children: [
        {
          kind: "button",
          props: { label: "A" },
          events: { onPress: { type: "setState", key: "filter", value: "all" } },
          keys: { "mod+s": { event: "onPress", label: "Save" } },
        },
      ],
    },
  };
  const templateOptions = { catalog: catalog.value, capabilities: capabilities.value, manifest: manifest.value };
  expect(validateTemplate(document, templateOptions).ok).toBe(true);
  expect(value(renderTemplate(document, inputs, options)).root.children?.[0]?.keys).toEqual({
    "mod+s": { event: "onPress", label: "Save" },
  });
  // `validateTemplate` checks each node's keys as the validator does; the tree-level rules wait for `render()`.
  const bad: Template = {
    format: "liveframe-template/1",
    root: { kind: "button", props: { label: "A" }, keys: { "shift+mod+s": { event: "onPress" } } },
  };
  expect(failure(validateTemplate(bad, templateOptions))).toEqual([
    { kind: "invalid-prop", pointer: "/root/keys/shift+mod+s" },
  ]);
  const unoffered: Template = {
    format: "liveframe-template/1",
    root: { kind: "button", props: { label: "A" }, keys: { s: { event: "onPress" } } },
  };
  expect(failure(validateTemplate(unoffered, templateOptions))).toEqual([
    { kind: "undeclared-event", pointer: "/root/keys/s/event" },
  ]);
});

test("patches_carry_keys_and_the_patched_walk_checks_conflicts", () => {
  const base = value(
    validator.validateTree(tree([button("a", { keys: { "mod+s": { event: "onPress" } } }), button("b")])),
  );
  const changed = tree(
    [button("a", { keys: { "mod+s": { event: "onPress" } } }), button("b", { keys: { k: { event: "onPress" } } })],
    2,
  );
  const patch = value(diffTrees(base, changed));
  expect(value(applyPatch(base, patch))).toEqual(changed);
  const patched = value(validatePatched(base, patch, validator));
  const key = factsOf(validator) as object;
  expect(
    acceptedBy(patched, key)
      ?.shortcuts.map((entry) => entry.chord)
      .sort(),
  ).toEqual(["k", "mod+s"]);
  // A patch that gives a second ungated node the same surface chord is rejected, as a whole walk rejects it.
  const conflicting = tree(
    [
      button("a", { keys: { "mod+s": { event: "onPress" } } }),
      button("b", { keys: { "ctrl+s": { event: "onPress" } } }),
    ],
    3,
  );
  const clash = value(diffTrees(patched, conflicting));
  expect(failure(validatePatched(patched, clash, validator))).toEqual([
    { kind: "invalid-prop", pointer: "/root/children/1/keys/ctrl+s" },
  ]);
  // Removing the holder frees the chord for another node.
  const freed = tree([button("b", { keys: { "ctrl+s": { event: "onPress" } } })], 3);
  const moved = value(validatePatched(patched, value(diffTrees(patched, freed)), validator));
  expect(acceptedBy(moved, key)?.shortcuts.map((entry) => entry.nodeId)).toEqual(["root/b"]);
});

test("aria_key_shortcuts_names_the_keys_to_press", () => {
  const aria = (chord: string, apple: boolean) => ariaKeyShortcuts(parseChord(chord) as never, { apple });
  expect(aria("mod+s", true)).toBe("Meta+S");
  expect(aria("mod+s", false)).toBe("Control+S");
  expect(aria("ctrl+alt+shift+up", true)).toBe("Control+Alt+Shift+ArrowUp");
  expect(aria("space", false)).toBe("Space");
  expect(aria("f12", false)).toBe("F12");
  expect(aria("mod+/", false)).toBe("Control+/");
  expect(aria("pagedown", false)).toBe("PageDown");
});

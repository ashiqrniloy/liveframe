import { expect, test } from "bun:test";
import { Component } from "react";
import { arr, bool, type Definition, defineComponent, type Json, obj, str } from "../index.ts";
import { type Implementation, type ImplementationProps, implement, type PortalProps } from "../react/index.ts";
import { Carries } from "./fixtures/widgets/carries.definitions.gen.ts";
import { Button } from "./fixtures/widgets/ui.definitions.gen.ts";

const field = defineComponent({
  kind: "field",
  description: "A field.",
  props: obj({ label: str({ maxLength: 80 }) }, { hint: str({ maxLength: 80 }) }),
  children: "none",
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root", "label"],
  events: {
    onPress: { carries: "none", description: "Pressed." },
    onChange: { carries: "string", description: "Changed." },
    onToggle: { carries: "boolean", description: "Toggled." },
    onNumber: { carries: "number", description: "Number." },
    onInteger: { carries: "integer", description: "Integer." },
    onSubmit: {
      carries: { object: obj({ reason: str({ maxLength: 500 }), confirm: bool() }) },
      description: "Submit.",
    },
  },
  styleProps: [],
  a11y: { role: "textbox", name: "label" },
});

class Field extends Component<ImplementationProps<typeof field>> {
  render() {
    return <span>{this.props.props.label}</span>;
  }
}

test("events_type_keyed_by_definition", () => {
  expect(
    implement(field, ({ events }) => {
      const event:
        | {
            readonly type: "action" | "navigate" | "setLocal" | "setState";
            readonly confirm: boolean;
            readonly irreversible: boolean;
          }
        | undefined = events.onPress;
      // @ts-expect-error undeclared event
      events.onMissing;
      // @ts-expect-error event map is readonly
      events.onPress = undefined;
      if (event) {
        // @ts-expect-error metadata is readonly
        event.confirm = false;
        // @ts-expect-error action names are private
        event.name;
        // @ts-expect-error argument values are private
        event.args;
        // @ts-expect-error host annotations are private
        event.meta;
      }
      return null;
    }),
  ).toBeDefined();
});

test("emit_result_is_optional_and_void_compatible", () => {
  expect(
    implement(field, ({ emit }) => {
      // 0.2.1 code that ignores the result, or hands `emit` to a void-returning type, still compiles.
      const ignored: (...args: Parameters<typeof emit>) => void = emit;
      ignored("onPress");
      const pending: Promise<void> | undefined = emit("onPress");
      pending?.finally(() => undefined);
      emit("onChange", "text");
      // @ts-expect-error the event name is still checked
      emit("onMissing");
      return null;
    }),
  ).toBeDefined();
});

test("implement_types_follow_const_definitions", () => {
  const binding: Implementation = implement(field, ({ props, slot, emit, style, children, items }) => {
    const label: string = props.label;
    const hint: string | undefined = props.hint;
    slot("root");
    slot("label");
    emit("onPress");
    emit("onChange", "value");
    emit("onToggle", true);
    emit("onNumber", 1.5);
    emit("onInteger", 2);
    emit("onSubmit", { reason: "draft", confirm: true });
    // @ts-expect-error object event requires all required properties
    emit("onSubmit", { reason: "draft" });
    // @ts-expect-error object event checks property types
    emit("onSubmit", { reason: true, confirm: true });
    // @ts-expect-error object event requires a payload
    emit("onSubmit");
    // @ts-expect-error object event rejects undeclared properties
    emit("onSubmit", { reason: "draft", confirm: true, extra: 1 });
    // @ts-expect-error numeric event requires a number
    emit("onNumber", "2");
    // @ts-expect-error numeric event requires its value
    emit("onNumber");
    // @ts-expect-error integer event requires a number
    emit("onInteger", true);
    // @ts-expect-error integer event requires its value
    emit("onInteger");
    // @ts-expect-error label is a string
    const wrong: boolean = props.label;
    // @ts-expect-error no undeclared props
    props.missing;
    // @ts-expect-error no undeclared slots
    slot("missing");
    // @ts-expect-error no undeclared events
    emit("onMissing");
    // @ts-expect-error string event rejects boolean
    emit("onChange", true);
    // @ts-expect-error string event requires its value
    emit("onChange");
    // @ts-expect-error boolean event rejects string
    emit("onToggle", "true");
    // @ts-expect-error carries none accepts no value
    emit("onPress", "value");
    void [hint, wrong, items];
    return (
      <div className={slot("root")} style={style}>
        {label}
        {children}
      </div>
    );
  });
  expect(binding).toBeDefined();
  // @ts-expect-error a component cannot override the schema's prop type through inference
  implement(field, ({ props }: { props: { label: number } }) => <div>{props.label}</div>);
  // @ts-expect-error bindings cannot be constructed by hosts
  const forged: Implementation = {};
  void forged;
});

test("undeclared_implementation_cannot_read_portal", () => {
  // @ts-expect-error only an implementation declared with `{ portal: true }` is given `portal`
  implement(field, ({ portal }) => <div>{String(portal)}</div>);
  // @ts-expect-error a component typed for `portal` needs the declaration
  implement(field, (input: PortalProps<typeof field>) => <div>{String(input.portal)}</div>);
  const declared: Implementation = implement(
    field,
    ({ portal, slot }) => {
      const container: HTMLElement | undefined = portal;
      return <div className={slot("root")}>{String(container)}</div>;
    },
    { portal: true },
  );
  // @ts-expect-error the declaration is `portal: true`, nothing else
  implement(field, ({ portal }) => <div>{String(portal)}</div>, { portal: false });
  // @ts-expect-error collection items carry no portal either
  implement(field, ({ items }) => <div>{String(items[0]?.portal)}</div>);
  expect(declared).toBeDefined();
});

test("json_definitions_use_json_props_and_allow_explicit_narrowing", () => {
  const loaded: Definition = field;
  const binding = implement(loaded, ({ props, slot, emit }) => {
    const json: Record<string, Json> = props;
    slot("anySlot");
    emit("onAnyEvent", "value");
    emit("onAnyEvent", true);
    emit("onAnyEvent", 2);
    emit("onAnyEvent");
    // @ts-expect-error loaded props do not guarantee a string
    const label: string = props.label;
    void [json, label];
    return null;
  });
  expect(implement(field, Field)).toBeDefined();
  expect(implement<Definition, { label: string }>(loaded, ({ props }) => <span>{props.label}</span>)).toBeDefined();
  expect(binding).toBeDefined();
});

test("generated_definitions_reject_wrong_prop_slot_event", () => {
  const binding: Implementation = implement(Button, ({ props, slot, emit, style }) => {
    const label: string = props.label;
    const icon: string | undefined = props.icon;
    const pressed: boolean | undefined = props.pressed;
    slot("root");
    slot("label");
    slot("icon");
    emit("onPress");
    // @ts-expect-error generated definitions narrow props
    props.missing;
    // @ts-expect-error generated props are readonly
    props.label = "";
    // @ts-expect-error label is a string
    const wrong: boolean = props.label;
    // @ts-expect-error generated definitions narrow slots
    slot("missing");
    // @ts-expect-error generated definitions narrow events
    emit("onMissing");
    // @ts-expect-error carries none accepts no value
    emit("onPress", "value");
    void [icon, pressed, wrong];
    return (
      <div className={slot("root")} style={style}>
        {label}
      </div>
    );
  });
  expect(binding).toBeDefined();
});

test("generated_definitions_infer_numeric_and_object_carries", () => {
  const binding: Implementation = implement(Carries, ({ props, emit }) => {
    const label: string = props.label;
    emit("onNumber", 1.5);
    emit("onInteger", 2);
    emit("onSubmit", { reason: "draft", confirm: true });
    // @ts-expect-error a numeric carry rejects a string
    emit("onNumber", "2");
    // @ts-expect-error a numeric carry requires its value
    emit("onNumber");
    // @ts-expect-error an integer carry rejects a boolean
    emit("onInteger", true);
    // @ts-expect-error an object carry requires every required property
    emit("onSubmit", { reason: "draft" });
    // @ts-expect-error an object carry checks property types
    emit("onSubmit", { reason: true, confirm: true });
    // @ts-expect-error an object carry rejects undeclared properties
    emit("onSubmit", { reason: "draft", confirm: true, extra: 1 });
    // @ts-expect-error an object carry requires a payload
    emit("onSubmit");
    void label;
    return null;
  });
  expect(binding).toBeDefined();
});

test("object_carry_array_member_emit_type", () => {
  const form = defineComponent({
    ...field,
    events: {
      onSubmit: {
        carries: {
          object: obj({ title: str({ maxLength: 120 }), tags: arr(str({ maxLength: 32 }), { maxItems: 16 }) }),
        },
        description: "Submit.",
      },
    },
  });
  const inline: Implementation = implement(form, ({ emit }) => {
    const tags: readonly string[] = ["a"];
    emit("onSubmit", { title: "t", tags });
    // @ts-expect-error an array member checks its item type
    emit("onSubmit", { title: "t", tags: [1] });
    // @ts-expect-error an array member takes an array, not one item
    emit("onSubmit", { title: "t", tags: "a" });
    return null;
  });
  const generated: Implementation = implement(Carries, ({ emit }) => {
    emit("onSubmit", { reason: "draft", confirm: true, tags: ["a"] });
    // @ts-expect-error a generated array member checks its item type
    emit("onSubmit", { reason: "draft", confirm: true, tags: [1] });
    // @ts-expect-error a generated array member takes an array
    emit("onSubmit", { reason: "draft", confirm: true, tags: "a" });
    return null;
  });
  expect([inline, generated]).toHaveLength(2);
});

test("selection_carry_emit_type", () => {
  const table = defineComponent({
    ...field,
    events: {
      onSelectionChange: {
        carries: { selection: { items: str({ maxLength: 64 }), maxItems: 256 } },
        description: "Selected rows.",
      },
    },
  });
  const inline: Implementation = implement(table, ({ emit }) => {
    emit("onSelectionChange", { mode: "exclude", keys: [] });
    emit("onSelectionChange", { mode: "include", keys: ["a"] });
    // @ts-expect-error a selection is { mode, keys }, not a bare array
    emit("onSelectionChange", ["a"]);
    // @ts-expect-error mode is include or exclude
    emit("onSelectionChange", { mode: "all", keys: [] });
    // @ts-expect-error keys take the declared item type
    emit("onSelectionChange", { mode: "include", keys: [1] });
    return null;
  });
  const generated: Implementation = implement(Carries, ({ emit }) => {
    emit("onSelectionChange", { mode: "include", keys: [3, 7] });
    // @ts-expect-error a generated selection checks its key type
    emit("onSelectionChange", { mode: "include", keys: ["3"] });
    // @ts-expect-error a generated selection requires its value
    emit("onSelectionChange");
    return null;
  });
  expect([inline, generated]).toHaveLength(2);
});

test("generated_definitions_infer_array_carries", () => {
  const binding: Implementation = implement(Carries, ({ emit }) => {
    emit("onSelect", ["a", "b"]);
    emit("onSelect", []);
    // @ts-expect-error an array carry checks its item type
    emit("onSelect", [1]);
    // @ts-expect-error an array carry takes an array, not one item
    emit("onSelect", "a");
    // @ts-expect-error an array carry requires its value
    emit("onSelect");
    return null;
  });
  expect(binding).toBeDefined();
});

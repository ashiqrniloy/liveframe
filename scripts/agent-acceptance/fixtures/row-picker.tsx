import { arr, type Definition, obj, str } from "@arnilo/liveframe";
import { implement } from "@arnilo/liveframe/react";
import { useState } from "react";

const key = str({ maxLength: 32 });

/**
 * The acceptance host's own bulk-selection primitive: a checkbox per row and a "Select all" box. Its change event
 * raises a selection, `{ mode: "include" | "exclude", keys }`, so "every row" stays one small value.
 */
export const rowPicker = {
  kind: "rowPicker",
  description: "Pick rows for a bulk action. The change event carries a selection: these keys, or all except these.",
  props: obj({
    label: str({ maxLength: 80 }),
    rows: arr(obj({ value: key, label: str({ maxLength: 80 }) }), { maxItems: 16 }),
  }),
  children: "none",
  events: {
    onSelectionChange: { carries: { selection: { items: key, maxItems: 16 } }, description: "The picked rows." },
  },
  slots: ["root"],
  a11y: { role: "group", name: "label" },
  variants: ["default"],
  defaultVariant: "default",
  styleProps: [],
} as const satisfies Definition;

type Selection = { mode: "include" | "exclude"; keys: string[] };

export const rowPickerImplementation = implement(rowPicker, ({ domId, props, emit }) => {
  const [selection, setSelection] = useState<Selection>({ mode: "include", keys: [] });
  const change = (next: Selection) => {
    setSelection(next);
    emit("onSelectionChange", next);
  };
  const picked = (value: string) => (selection.mode === "include") === selection.keys.includes(value);
  const toggle = (value: string) => {
    const keys = selection.keys.includes(value)
      ? selection.keys.filter((entry) => entry !== value)
      : [...selection.keys, value];
    change({ mode: selection.mode, keys });
  };
  const all = selection.mode === "exclude" && selection.keys.length === 0;
  return (
    <fieldset id={domId}>
      <legend>{props.label}</legend>
      <label>
        <input type="checkbox" checked={all} onChange={() => change({ mode: all ? "include" : "exclude", keys: [] })} />
        Select all
      </label>
      {props.rows.map(({ value, label }) => (
        <label key={value}>
          <input type="checkbox" value={value} checked={picked(value)} onChange={() => toggle(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
});

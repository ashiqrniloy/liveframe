import { applePlatform, type DomImplementation, type DomNode, implement, place } from "@arnilo/liveframe/dom";
import { ariaKeyShortcuts } from "@arnilo/liveframe/surface";
import {
  byteSize,
  daysInMonth,
  fillEnd,
  formatIsoDate,
  glyph,
  hostValue,
  outsideOptimum,
  parseIsoDate,
  range,
  uploadHint,
} from "../shared.ts";
import {
  Button,
  Checkbox,
  DateField,
  Meter,
  Progress,
  Radio,
  RadioGroup,
  Slider,
  Switch,
  TextField,
  Upload,
} from "../ui.definitions.gen.ts";
import { Button as ButtonV2, Radio as RadioV2 } from "../ui.v2.definitions.gen.ts";
import { applyStyle, setAttr, setFlag, syncIconGlyph } from "./layout.ts";

type ButtonParts = {
  icon: HTMLSpanElement | undefined;
  readonly label: HTMLSpanElement;
};
const buttonParts = new WeakMap<Element, ButtonParts>();

function drawButton(node: DomNode<typeof Button>, element: Element | undefined): Element {
  const doc = node.portal.ownerDocument;
  const el = (element as HTMLButtonElement | undefined) ?? doc.createElement("button");
  let parts = buttonParts.get(el);
  if (!parts) {
    el.type = "button";
    const label = doc.createElement("span");
    el.append(label);
    el.addEventListener("click", () => void node.emit("onPress"));
    parts = { icon: undefined, label };
    buttonParts.set(el, parts);
  }
  el.id = node.domId;
  el.className = `${node.slot("root")} starter-button`;
  applyStyle(el, node.style);
  const disabled = node.props.disabled ?? false;
  el.disabled = disabled;
  setFlag(el, "data-disabled", disabled);
  setAttr(el, "aria-current", node.props.current ? "true" : undefined);
  setAttr(el, "aria-pressed", node.props.pressed === undefined ? undefined : String(node.props.pressed));
  setAttr(el, "aria-keyshortcuts", ariaKeyShortcuts(node.keys, { apple: applePlatform() }));

  const icon = syncIconGlyph(doc, parts.icon, node.props.icon, node.slot("icon"));
  parts.icon = icon;
  parts.label.className = node.slot("label");
  parts.label.textContent = node.props.label;
  place(el, icon ? [icon, parts.label] : [parts.label]);
  return el;
}

type RadioParts = {
  readonly input: HTMLInputElement;
  readonly indicator: HTMLSpanElement;
  readonly label: HTMLSpanElement;
  disabled: boolean;
  value: string;
};
const radioParts = new WeakMap<Element, RadioParts>();

function drawRadio(node: DomNode<typeof Radio>, element: Element | undefined): Element {
  const doc = node.portal.ownerDocument;
  const root = (element as HTMLLabelElement | undefined) ?? doc.createElement("label");
  let parts = radioParts.get(root);
  if (!parts) {
    const input = doc.createElement("input");
    input.type = "radio";
    input.className = "starter-sr-only";
    const indicator = doc.createElement("span");
    indicator.setAttribute("aria-hidden", "true");
    const label = doc.createElement("span");
    root.append(input, indicator, label);
    parts = { input, indicator, label, disabled: false, value: node.props.value };
    radioParts.set(root, parts);
  }
  root.className = node.slot("root");
  applyStyle(root, node.style);
  parts.disabled = node.props.disabled ?? false;
  parts.value = node.props.value;
  parts.input.value = node.props.value;
  parts.input.disabled = parts.disabled;
  setFlag(root, "data-disabled", parts.disabled);
  parts.indicator.className = node.slot("indicator");
  parts.label.className = node.slot("label");
  parts.label.textContent = node.props.label;
  return root;
}

export const domButton = implement(Button, drawButton);
export const domRadio = implement(Radio, drawRadio);

/** `starter.ui@2` bindings for the control kinds whose definitions v2 narrows. */
export const domControlsV2Entries: readonly (readonly [DomImplementation, DomImplementation])[] = [
  [
    domButton,
    implement(ButtonV2, drawButton as unknown as (n: DomNode<typeof ButtonV2>, e: Element | undefined) => Element),
  ],
  [
    domRadio,
    implement(RadioV2, drawRadio as unknown as (n: DomNode<typeof RadioV2>, e: Element | undefined) => Element),
  ],
];

type TextFieldState = {
  readonly label: HTMLLabelElement;
  field: HTMLInputElement | HTMLTextAreaElement;
  readonly value: ReturnType<typeof hostValue<string>>;
  maxLength: number | undefined;
  multiline: boolean;
};
const textFieldStates = new WeakMap<Element, TextFieldState>();

function bindTextFieldInput(
  field: HTMLInputElement | HTMLTextAreaElement,
  state: TextFieldState,
  emit: DomNode<typeof TextField>["emit"],
): void {
  const enforce = () => {
    if (state.maxLength !== undefined && Array.from(field.value).length > state.maxLength) {
      field.value = state.value.get();
      return;
    }
    state.value.set(field.value);
  };
  field.addEventListener("input", (event) => {
    if (!(event as InputEvent).isComposing) enforce();
  });
  field.addEventListener("compositionend", enforce);
  field.addEventListener("blur", () => void emit("onChange", field.value));
  field.addEventListener("keydown", (event) => {
    const key = event as KeyboardEvent;
    if (key.key === "Enter" && !key.isComposing && (!state.multiline || key.ctrlKey || key.metaKey)) {
      void emit("onChange", field.value);
      void emit("onCommit", field.value);
    }
  });
}

type CheckState = {
  readonly input: HTMLInputElement;
  readonly indicator: HTMLSpanElement;
  readonly label: HTMLSpanElement;
  readonly value: ReturnType<typeof hostValue<boolean>>;
};
const checkboxStates = new WeakMap<Element, CheckState>();

type SwitchState = {
  readonly input: HTMLInputElement;
  readonly track: HTMLSpanElement;
  readonly thumb: HTMLSpanElement;
  readonly label: HTMLSpanElement;
  readonly value: ReturnType<typeof hostValue<boolean>>;
};
const switchStates = new WeakMap<Element, SwitchState>();

type RadioGroupState = {
  readonly label: HTMLSpanElement;
  readonly value: ReturnType<typeof hostValue<string | null>>;
  items: readonly Element[];
};
const radioGroupStates = new WeakMap<Element, RadioGroupState>();

type SliderState = {
  readonly label: HTMLLabelElement;
  readonly output: HTMLOutputElement;
  readonly track: HTMLDivElement;
  readonly fill: HTMLSpanElement;
  readonly thumb: HTMLSpanElement;
  readonly input: HTMLInputElement;
  readonly value: ReturnType<typeof hostValue<number>>;
  minimum: number;
  maximum: number;
  step: number;
  disabled: boolean;
  valueText: string | undefined;
  renderVisual(): void;
};
const sliderStates = new WeakMap<Element, SliderState>();

type ProgressParts = {
  readonly label: HTMLLabelElement;
  readonly progress: HTMLProgressElement;
  readonly track: HTMLSpanElement;
  readonly fill: HTMLSpanElement;
};
const progressParts = new WeakMap<Element, ProgressParts>();

type MeterParts = {
  readonly label: HTMLLabelElement;
  readonly output: HTMLOutputElement;
  readonly meter: HTMLMeterElement;
  readonly track: HTMLSpanElement;
  readonly fill: HTMLSpanElement;
};
const meterParts = new WeakMap<Element, MeterParts>();

type UploadState = {
  readonly input: HTMLInputElement;
  readonly trigger: HTMLButtonElement;
  hint: HTMLSpanElement | undefined;
  readonly status: HTMLSpanElement;
  resource: string;
  maxBytes: number | undefined;
};
const uploadStates = new WeakMap<Element, UploadState>();

type SegmentKind = "year" | "month" | "day";
type DateFieldState = {
  readonly label: HTMLLabelElement;
  readonly input: HTMLDivElement;
  readonly segments: Readonly<Record<SegmentKind, HTMLSpanElement>>;
  readonly value: ReturnType<typeof hostValue<string | null>>;
  parts: { year: number | null; month: number | null; day: number | null };
  typed: Partial<Record<SegmentKind, string>>;
  lastEmitted: string;
  minimum: string | null;
  maximum: string | null;
  disabled: boolean;
  readOnly: boolean;
  syncVisual(): void;
};
const dateFieldStates = new WeakMap<Element, DateFieldState>();

/** Control primitives for `/dom`: `button`, `textField`, `checkbox`, `switch`, `radioGroup`, `radio`, `slider`, `progress`, `meter`, `upload`, `dateField`. */
export const domControls: DomImplementation[] = [
  domButton,
  implement(TextField, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let state = textFieldStates.get(root);
    const multiline = node.props.multiline ?? false;
    const tag = multiline ? "textarea" : "input";
    if (!state) {
      const label = doc.createElement("label");
      const field = doc.createElement(tag);
      if (field instanceof HTMLInputElement) field.type = "text";
      const cell = hostValue(node.props.value ?? "");
      field.value = cell.get();
      root.append(label, field);
      state = { label, field, value: cell, maxLength: node.props.maxLength, multiline };
      bindTextFieldInput(field, state, node.emit);
      textFieldStates.set(root, state);
    } else {
      state.maxLength = node.props.maxLength;
      state.multiline = multiline;
      const [next, changed] = state.value.sync(node.props.value ?? "");
      if (state.field.localName !== tag) {
        const replacement = doc.createElement(tag);
        if (replacement instanceof HTMLInputElement) replacement.type = "text";
        replacement.value = next;
        bindTextFieldInput(replacement, state, node.emit);
        state.field.replaceWith(replacement);
        state.field = replacement;
      } else if (changed) {
        state.field.value = next;
      }
    }
    root.className = node.slot("root");
    applyStyle(root, node.style);
    state.label.className = node.slot("label");
    state.label.htmlFor = node.domId;
    state.label.textContent = node.props.label;
    state.field.id = node.domId;
    state.field.className = node.slot("input");
    if (node.props.placeholder === undefined) state.field.removeAttribute("placeholder");
    else state.field.placeholder = node.props.placeholder;
    state.field.disabled = node.props.disabled ?? false;
    state.field.readOnly = node.props.readOnly ?? false;
    setAttr(state.field, "aria-describedby", node.props.describedBy);
    return root;
  }),
  implement(Checkbox, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLLabelElement | undefined) ?? doc.createElement("label");
    let state = checkboxStates.get(root);
    if (!state) {
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.className = "starter-sr-only";
      const indicator = doc.createElement("span");
      indicator.setAttribute("aria-hidden", "true");
      const label = doc.createElement("span");
      root.append(input, indicator, label);
      const value = hostValue(node.props.checked ?? false);
      state = { input, indicator, label, value };
      input.addEventListener("change", () => {
        const checked = input.checked;
        value.set(checked);
        setFlag(root, "data-selected", checked);
        indicator.textContent = checked ? glyph("check") : "";
        void node.emit("onChange", checked);
      });
      checkboxStates.set(root, state);
    }
    const [checked] = state.value.sync(node.props.checked ?? false);
    const disabled = node.props.disabled ?? false;
    root.className = node.slot("root");
    applyStyle(root, node.style);
    setFlag(root, "data-selected", checked);
    setFlag(root, "data-disabled", disabled);
    state.input.id = node.domId;
    state.input.checked = checked;
    state.input.disabled = disabled;
    state.indicator.className = node.slot("indicator");
    state.indicator.textContent = checked ? glyph("check") : "";
    state.label.className = node.slot("label");
    state.label.textContent = node.props.label;
    return root;
  }),
  implement(Switch, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLLabelElement | undefined) ?? doc.createElement("label");
    let state = switchStates.get(root);
    if (!state) {
      const input = doc.createElement("input");
      input.type = "checkbox";
      input.setAttribute("role", "switch");
      input.className = "starter-sr-only";
      const track = doc.createElement("span");
      track.setAttribute("aria-hidden", "true");
      const thumb = doc.createElement("span");
      track.append(thumb);
      const label = doc.createElement("span");
      root.append(input, track, label);
      const value = hostValue(node.props.checked ?? false);
      state = { input, track, thumb, label, value };
      input.addEventListener("change", () => {
        const checked = input.checked;
        value.set(checked);
        setFlag(root, "data-selected", checked);
        void node.emit("onChange", checked);
      });
      switchStates.set(root, state);
    }
    const [checked] = state.value.sync(node.props.checked ?? false);
    const disabled = node.props.disabled ?? false;
    root.className = node.slot("root");
    applyStyle(root, node.style);
    setFlag(root, "data-selected", checked);
    setFlag(root, "data-disabled", disabled);
    state.input.id = node.domId;
    state.input.checked = checked;
    state.input.disabled = disabled;
    state.track.className = node.slot("track");
    state.thumb.className = node.slot("thumb");
    state.label.className = node.slot("label");
    state.label.textContent = node.props.label;
    return root;
  }),
  implement(RadioGroup, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let state = radioGroupStates.get(root);
    if (!state) {
      const label = doc.createElement("span");
      const value = hostValue<string | null>(node.props.value ?? null);
      state = { label, value, items: [] };
      root.setAttribute("role", "radiogroup");
      root.addEventListener("change", (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== "radio" || !target.checked) return;
        const next = target.value;
        value.set(next);
        for (const child of state?.items ?? []) {
          const parts = radioParts.get(child);
          if (parts) setFlag(child, "data-selected", parts.value === next);
        }
        void node.emit("onChange", next);
      });
      radioGroupStates.set(root, state);
    }
    const [selected] = state.value.sync(node.props.value ?? null);
    const groupDisabled = node.props.disabled ?? false;
    const labelId = `${node.domId}-label`;
    root.className = node.slot("root");
    applyStyle(root, node.style);
    root.setAttribute("aria-labelledby", labelId);
    setAttr(root, "aria-describedby", node.props.describedBy);
    root.setAttribute("data-orientation", node.props.orientation ?? "vertical");
    setFlag(root, "data-disabled", groupDisabled);
    setAttr(root, "aria-disabled", groupDisabled ? "true" : undefined);
    state.label.id = labelId;
    state.label.className = node.slot("label");
    state.label.textContent = node.props.label;
    state.items = node.children;
    for (const child of node.children) {
      const parts = radioParts.get(child);
      if (!parts) continue;
      const isSelected = parts.value === selected;
      const isDisabled = groupDisabled || parts.disabled;
      parts.input.name = node.domId;
      parts.input.checked = isSelected;
      parts.input.disabled = isDisabled;
      setFlag(child, "data-selected", isSelected);
      setFlag(child, "data-disabled", isDisabled);
    }
    place(root, [state.label, ...node.children]);
    return root;
  }),
  domRadio,
  implement(Slider, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    const bounds = range(node.props.minimum, node.props.maximum, node.props.value);
    const step = node.props.step ?? 1;
    const disabled = (node.props.disabled ?? false) || bounds.empty;
    let state = sliderStates.get(root);
    if (!state) {
      const label = doc.createElement("label");
      const output = doc.createElement("output");
      const track = doc.createElement("div");
      const fill = doc.createElement("span");
      const thumb = doc.createElement("span");
      const input = doc.createElement("input");
      input.type = "range";
      input.className = "starter-sr-only";
      thumb.append(input);
      track.append(fill, thumb);
      root.append(label, output, track);
      const value = hostValue(bounds.value ?? bounds.minimum);
      const entry: SliderState = {
        label,
        output,
        track,
        fill,
        thumb,
        input,
        value,
        minimum: bounds.minimum,
        maximum: bounds.maximum,
        step,
        disabled,
        valueText: node.props.valueText,
        renderVisual() {
          const current = entry.value.get();
          const span = entry.maximum - entry.minimum;
          const percent = span > 0 ? ((current - entry.minimum) / span) * 100 : 0;
          entry.input.value = String(current);
          entry.output.textContent = entry.valueText ?? String(current);
          entry.fill.style.insetInlineEnd = fillEnd(entry.minimum, entry.maximum, current);
          entry.thumb.style.insetInlineStart = `${percent}%`;
        },
      };
      // Keyboard steps fire `input` then `change` on the native range input.
      input.addEventListener("input", () => {
        entry.value.set(Number(input.value));
        entry.renderVisual();
      });
      input.addEventListener("change", () => void node.emit("onChange", Number(input.value)));

      // Pointer drag on the visible track or thumb stays local (Tier 1) and emits once on release.
      let activePointer: number | undefined;
      const updateFromPointer = (clientX: number) => {
        const rect = track.getBoundingClientRect();
        if (!(rect.width > 0)) return;
        const rtl = getComputedStyle(track).direction === "rtl";
        const ratio = Math.min(
          1,
          Math.max(0, rtl ? (rect.right - clientX) / rect.width : (clientX - rect.left) / rect.width),
        );
        const raw = entry.minimum + ratio * (entry.maximum - entry.minimum);
        const snapped = entry.minimum + Math.round((raw - entry.minimum) / entry.step) * entry.step;
        const clamped = Number(Math.min(entry.maximum, Math.max(entry.minimum, snapped)).toPrecision(12));
        entry.value.set(clamped);
        entry.renderVisual();
      };
      track.addEventListener("pointerdown", (event) => {
        if (entry.disabled || !event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        activePointer = event.pointerId;
        try {
          track.setPointerCapture(event.pointerId);
        } catch {}
        thumb.setAttribute("data-pressed", "");
        input.focus({ preventScroll: true });
        updateFromPointer(event.clientX);
      });
      track.addEventListener("pointermove", (event) => {
        if (activePointer !== event.pointerId) return;
        updateFromPointer(event.clientX);
      });
      const endDrag = (event: PointerEvent, commit: boolean) => {
        if (activePointer !== event.pointerId) return;
        activePointer = undefined;
        thumb.removeAttribute("data-pressed");
        if (commit) void node.emit("onChange", entry.value.get());
      };
      track.addEventListener("pointerup", (event) => endDrag(event, true));
      track.addEventListener("pointercancel", (event) => endDrag(event, false));

      state = entry;
      sliderStates.set(root, state);
    }
    state.minimum = bounds.minimum;
    state.maximum = bounds.maximum;
    state.step = step;
    state.disabled = disabled;
    state.valueText = node.props.valueText;
    state.value.sync(bounds.value ?? bounds.minimum);

    root.className = node.slot("root");
    applyStyle(root, node.style);
    setFlag(root, "data-disabled", disabled);
    state.label.className = node.slot("label");
    state.label.htmlFor = node.domId;
    state.label.textContent = node.props.label;
    state.output.className = node.slot("output");
    state.output.setAttribute("for", node.domId);
    state.track.className = node.slot("track");
    setFlag(state.track, "data-disabled", disabled);
    state.fill.className = node.slot("fill");
    setFlag(state.fill, "data-disabled", disabled);
    state.thumb.className = node.slot("thumb");
    setFlag(state.thumb, "data-disabled", disabled);
    state.input.id = node.domId;
    state.input.min = String(bounds.minimum);
    state.input.max = String(bounds.empty ? bounds.minimum + 1 : bounds.maximum);
    state.input.step = String(step);
    state.input.disabled = disabled;
    setAttr(state.input, "aria-valuetext", node.props.valueText);
    state.renderVisual();
    return root;
  }),
  implement(Progress, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let parts = progressParts.get(root);
    if (!parts) {
      const label = doc.createElement("label");
      const progress = doc.createElement("progress");
      progress.className = "starter-sr-only";
      const track = doc.createElement("span");
      track.setAttribute("aria-hidden", "true");
      const fill = doc.createElement("span");
      track.append(fill);
      root.append(label, progress, track);
      parts = { label, progress, track, fill };
      progressParts.set(root, parts);
    }
    const bounds = range(node.props.minimum, node.props.maximum, node.props.value);
    root.className = node.slot("root");
    applyStyle(root, node.style);
    setFlag(root, "data-mixed", bounds.value === undefined);
    parts.label.className = node.slot("label");
    parts.label.htmlFor = node.domId;
    parts.label.textContent = node.props.label;
    parts.progress.id = node.domId;
    parts.progress.max = bounds.empty ? 1 : bounds.maximum - bounds.minimum;
    parts.progress.setAttribute("aria-valuemin", String(bounds.minimum));
    parts.progress.setAttribute("aria-valuemax", String(bounds.maximum));
    if (bounds.value === undefined) {
      parts.progress.removeAttribute("value");
      parts.progress.removeAttribute("aria-valuenow");
      parts.fill.style.removeProperty("inset-inline-end");
    } else {
      parts.progress.value = bounds.value - bounds.minimum;
      parts.progress.setAttribute("aria-valuenow", String(bounds.value));
      parts.fill.style.insetInlineEnd = fillEnd(bounds.minimum, bounds.maximum, bounds.value);
    }
    setAttr(parts.progress, "aria-valuetext", node.props.valueText);
    parts.track.className = node.slot("track");
    parts.fill.className = node.slot("fill");
    return root;
  }),
  implement(Meter, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let parts = meterParts.get(root);
    if (!parts) {
      const label = doc.createElement("label");
      const output = doc.createElement("output");
      const meter = doc.createElement("meter");
      meter.setAttribute("role", "meter");
      meter.className = "starter-sr-only";
      const track = doc.createElement("span");
      track.setAttribute("aria-hidden", "true");
      const fill = doc.createElement("span");
      track.append(fill);
      root.append(label, output, meter, track);
      parts = { label, output, meter, track, fill };
      meterParts.set(root, parts);
    }
    const bounds = range(node.props.minimum, node.props.maximum, node.props.value);
    const value = bounds.value ?? bounds.minimum;
    const max = bounds.empty ? bounds.minimum + 1 : bounds.maximum;
    const percent = bounds.empty ? 0 : Math.round(((value - bounds.minimum) / (bounds.maximum - bounds.minimum)) * 100);
    root.className = node.slot("root");
    applyStyle(root, node.style);
    parts.label.className = node.slot("label");
    parts.label.htmlFor = node.domId;
    parts.label.textContent = node.props.label;
    parts.output.className = node.slot("output");
    parts.output.setAttribute("for", node.domId);
    parts.output.textContent = node.props.valueText ?? `${percent}%`;
    parts.meter.id = node.domId;
    parts.meter.min = bounds.minimum;
    parts.meter.max = max;
    parts.meter.value = value;
    setAttr(parts.meter, "low", node.props.low === undefined ? undefined : String(node.props.low));
    setAttr(parts.meter, "high", node.props.high === undefined ? undefined : String(node.props.high));
    setAttr(parts.meter, "optimum", node.props.optimum === undefined ? undefined : String(node.props.optimum));
    parts.meter.setAttribute("aria-valuemin", String(bounds.minimum));
    parts.meter.setAttribute("aria-valuemax", String(max));
    parts.meter.setAttribute("aria-valuenow", String(value));
    setAttr(parts.meter, "aria-valuetext", node.props.valueText);
    parts.track.className = node.slot("track");
    parts.fill.className = node.slot("fill");
    setFlag(parts.fill, "data-invalid", outsideOptimum(value, node.props));
    parts.fill.style.insetInlineEnd = fillEnd(bounds.minimum, bounds.maximum, value);
    return root;
  }),
  implement(Upload, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLFieldSetElement | undefined) ?? doc.createElement("fieldset");
    let state = uploadStates.get(root);
    if (!state) {
      const input = doc.createElement("input");
      input.type = "file";
      input.className = "starter-sr-only";
      const trigger = doc.createElement("button");
      trigger.type = "button";
      const status = doc.createElement("span");
      status.setAttribute("role", "status");
      const entry: UploadState = {
        input,
        trigger,
        hint: undefined,
        status,
        resource: node.props.resource,
        maxBytes: node.props.maxBytes,
      };
      trigger.addEventListener("click", () => input.click());
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        input.value = "";
        if (!file) return;
        if (entry.maxBytes !== undefined && file.size > entry.maxBytes) {
          status.textContent = `${file.name} is larger than ${byteSize(entry.maxBytes)}.`;
          return;
        }
        status.textContent = `Uploading ${file.name}…`;
        void node.upload(file, { resource: entry.resource }).then(
          (handle) => {
            status.textContent = `Uploaded ${file.name}.`;
            void node.emit("onUpload", handle);
          },
          () => {
            status.textContent = `${file.name} could not be uploaded.`;
          },
        );
      });
      state = entry;
      uploadStates.set(root, state);
    }
    state.resource = node.props.resource;
    state.maxBytes = node.props.maxBytes;
    const disabled = node.props.disabled ?? false;
    root.className = node.slot("root");
    applyStyle(root, node.style);
    root.setAttribute("aria-label", node.props.label);
    setAttr(state.input, "accept", node.props.accept?.join(","));
    state.input.disabled = disabled;
    state.trigger.id = node.domId;
    state.trigger.className = `${node.slot("trigger")} starter-button`;
    state.trigger.textContent = node.props.label;
    state.trigger.disabled = disabled;
    setFlag(state.trigger, "data-disabled", disabled);
    const hintText = uploadHint(node.props.accept, node.props.maxBytes);
    if (hintText) {
      if (!state.hint) state.hint = doc.createElement("span");
      state.hint.className = node.slot("hint");
      state.hint.textContent = hintText;
    } else {
      state.hint = undefined;
    }
    state.status.className = node.slot("status");
    place(
      root,
      state.hint ? [state.input, state.trigger, state.hint, state.status] : [state.input, state.trigger, state.status],
    );
    return root;
  }),
  implement(DateField, (node, element) => {
    const doc = node.portal.ownerDocument;
    const root = (element as HTMLDivElement | undefined) ?? doc.createElement("div");
    let state = dateFieldStates.get(root);
    const order: readonly SegmentKind[] = ["year", "month", "day"];
    const meta: Record<
      SegmentKind,
      {
        readonly label: string;
        readonly placeholder: string;
        readonly width: number;
        readonly min: number;
        readonly max: (y: number | null, m: number | null) => number;
        readonly fallback: number;
      }
    > = {
      year: { label: "Year", placeholder: "yyyy", width: 4, min: 1, max: () => 9999, fallback: 2026 },
      month: { label: "Month", placeholder: "mm", width: 2, min: 1, max: () => 12, fallback: 1 },
      day: {
        label: "Day",
        placeholder: "dd",
        width: 2,
        min: 1,
        max: (y, m) => (m ? daysInMonth(y, m) : 31),
        fallback: 1,
      },
    };
    if (!state) {
      const label = doc.createElement("label");
      const input = doc.createElement("div");
      input.setAttribute("role", "group");
      const makeSegment = (kind: SegmentKind) => {
        const span = doc.createElement("span");
        span.setAttribute("role", "spinbutton");
        span.setAttribute("aria-label", meta[kind].label);
        span.setAttribute("aria-valuemin", String(meta[kind].min));
        return span;
      };
      const segments: Record<SegmentKind, HTMLSpanElement> = {
        year: makeSegment("year"),
        month: makeSegment("month"),
        day: makeSegment("day"),
      };
      const dash = () => {
        const sep = doc.createElement("span");
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "-";
        return sep;
      };
      input.append(segments.year, dash(), segments.month, dash(), segments.day);
      root.append(label, input);
      const initial = parseIsoDate(node.props.value);
      const cell = hostValue<string | null>(node.props.value ?? null);
      const entry: DateFieldState = {
        label,
        input,
        segments,
        value: cell,
        parts: initial
          ? { year: initial.year, month: initial.month, day: initial.day }
          : { year: null, month: null, day: null },
        typed: {},
        lastEmitted: initial ? initial.iso : "",
        minimum: parseIsoDate(node.props.minimum)?.iso ?? null,
        maximum: parseIsoDate(node.props.maximum)?.iso ?? null,
        disabled: node.props.disabled ?? false,
        readOnly: node.props.readOnly ?? false,
        syncVisual() {
          const { year, month, day } = entry.parts;
          const iso = year !== null && month !== null && day !== null ? formatIsoDate(year, month, day) : null;
          const invalid =
            iso !== null &&
            ((entry.minimum !== null && iso < entry.minimum) || (entry.maximum !== null && iso > entry.maximum));
          setFlag(root, "data-disabled", entry.disabled);
          setFlag(root, "data-readonly", entry.readOnly);
          setFlag(root, "data-invalid", invalid);
          setFlag(input, "data-disabled", entry.disabled);
          setFlag(input, "data-readonly", entry.readOnly);
          setFlag(input, "data-invalid", invalid);
          setAttr(input, "aria-disabled", entry.disabled ? "true" : undefined);
          setAttr(input, "aria-readonly", entry.readOnly ? "true" : undefined);
          setAttr(input, "aria-invalid", invalid ? "true" : undefined);
          for (const kind of order) {
            const seg = segments[kind];
            const info = meta[kind];
            const val = entry.parts[kind];
            const max = info.max(year, month);
            seg.tabIndex = entry.disabled ? -1 : 0;
            seg.setAttribute("aria-valuemax", String(max));
            setAttr(seg, "aria-disabled", entry.disabled ? "true" : undefined);
            setAttr(seg, "aria-readonly", entry.readOnly ? "true" : undefined);
            if (val === null) {
              seg.removeAttribute("aria-valuenow");
              seg.setAttribute("data-placeholder", "");
              seg.textContent = info.placeholder;
            } else {
              seg.setAttribute("aria-valuenow", String(val));
              seg.removeAttribute("data-placeholder");
              seg.textContent = String(val).padStart(info.width, "0");
            }
          }
        },
      };
      const commit = () => {
        const { year, month, day } = entry.parts;
        if (year !== null && month !== null && day !== null) {
          const clampedDay = Math.min(day, daysInMonth(year, month));
          entry.parts.day = clampedDay;
          const iso = formatIsoDate(year, month, clampedDay);
          entry.value.set(iso);
          entry.syncVisual();
          if (iso !== entry.lastEmitted) {
            entry.lastEmitted = iso;
            void node.emit("onChange", iso);
          }
        } else if (year === null && month === null && day === null) {
          entry.value.set(null);
          entry.syncVisual();
          if (entry.lastEmitted !== "") {
            entry.lastEmitted = "";
            void node.emit("onChange", "");
          }
        } else {
          entry.syncVisual();
        }
      };
      label.addEventListener("click", () => {
        if (!entry.disabled) segments.year.focus();
      });
      for (const [index, kind] of order.entries()) {
        const seg = segments[kind];
        seg.addEventListener("blur", () => {
          delete entry.typed[kind];
        });
        seg.addEventListener("keydown", (event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            segments[order[Math.max(0, index - 1)] as SegmentKind].focus();
            return;
          }
          if (event.key === "ArrowRight") {
            event.preventDefault();
            segments[order[Math.min(order.length - 1, index + 1)] as SegmentKind].focus();
            return;
          }
          if (entry.disabled || entry.readOnly) return;
          const info = meta[kind];
          const max = info.max(entry.parts.year, entry.parts.month);
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            delete entry.typed[kind];
            const current = entry.parts[kind];
            const delta = event.key === "ArrowUp" ? 1 : -1;
            const next =
              current === null
                ? info.fallback
                : current + delta > max
                  ? info.min
                  : current + delta < info.min
                    ? max
                    : current + delta;
            entry.parts[kind] = next;
            if (kind !== "day" && entry.parts.day !== null && entry.parts.month !== null) {
              entry.parts.day = Math.min(entry.parts.day, daysInMonth(entry.parts.year, entry.parts.month));
            }
            commit();
            return;
          }
          if (event.key === "Backspace" || event.key === "Delete") {
            event.preventDefault();
            delete entry.typed[kind];
            const current = entry.parts[kind];
            if (current !== null) {
              const shortened = event.key === "Backspace" ? Math.floor(current / 10) : 0;
              entry.parts[kind] = shortened >= info.min ? shortened : null;
              commit();
            }
            return;
          }
          if (/^[0-9]$/.test(event.key)) {
            event.preventDefault();
            const combined = (entry.typed[kind] ?? "") + event.key;
            const parsed = Number(combined);
            const use = combined.length <= info.width && parsed <= max ? combined : event.key;
            const num = Number(use);
            entry.typed[kind] = use.length >= info.width ? "" : use;
            entry.parts[kind] = num >= info.min ? Math.min(num, max) : info.min;
            commit();
            if (use.length >= info.width || num * 10 > max) {
              delete entry.typed[kind];
              if (index < order.length - 1) segments[order[index + 1] as SegmentKind].focus();
            }
          }
        });
      }
      state = entry;
      dateFieldStates.set(root, state);
    }
    const [synced, changed] = state.value.sync(node.props.value ?? null);
    if (changed) {
      const parsed = parseIsoDate(synced);
      state.parts = parsed
        ? { year: parsed.year, month: parsed.month, day: parsed.day }
        : { year: null, month: null, day: null };
      state.typed = {};
      state.lastEmitted = parsed ? parsed.iso : "";
    }
    state.minimum = parseIsoDate(node.props.minimum)?.iso ?? null;
    state.maximum = parseIsoDate(node.props.maximum)?.iso ?? null;
    state.disabled = node.props.disabled ?? false;
    state.readOnly = node.props.readOnly ?? false;

    const labelId = `${node.domId}-label`;
    root.className = node.slot("root");
    applyStyle(root, node.style);
    state.label.id = labelId;
    state.label.className = node.slot("label");
    state.label.textContent = node.props.label;
    state.input.className = node.slot("input");
    state.input.setAttribute("aria-labelledby", labelId);
    setAttr(state.input, "aria-describedby", node.props.describedBy);
    state.segments.year.id = node.domId;
    for (const kind of order) state.segments[kind].className = node.slot("segment");
    state.syncVisual();
    return root;
  }),
];

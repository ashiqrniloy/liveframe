import { type Implementation, type ImplementationProps, implement } from "@arnilo/liveframe/react";
import { parseDate } from "@internationalized/date";
import { useContext, useEffect, useRef, useState } from "react";
import * as Aria from "react-aria-components";
import { DateField, Meter, Progress, Radio, RadioGroup, Slider, Upload } from "./ui.definitions.gen.ts";
import { useValue } from "./use-value.ts";

/**
 * The bounds a slider or progress bar draws with. A `maximum` at or below `minimum` cannot be checked by a schema, so it
 * collapses onto `minimum`, and the value is clamped into the range.
 */
export function range(minimum = 0, maximum = 100, value?: number | null) {
  const high = Math.max(minimum, maximum);
  const clamped = value == null ? undefined : Math.min(high, Math.max(minimum, value));
  return { minimum, maximum: high, value: clamped, empty: high === minimum };
}

/** The fill is the one geometry these controls compute: a position, never a colour (law 3). */
const fillEnd = (minimum: number, maximum: number, value: number) =>
  `${maximum > minimum ? 100 - ((value - minimum) / (maximum - minimum)) * 100 : 100}%`;

/** A calendar date for an ISO `YYYY-MM-DD` string, or null when it names no real day (such as `2026-02-30`). */
export function calendarDate(value: string | null | undefined) {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

/**
 * Whether a meter's value lies outside the region its `optimum` is in, as `<meter>` defines the regions: below `low`,
 * between `low` and `high`, above `high`. Without an `optimum`, or with neither bound, no value is out of it.
 */
export function outsideOptimum(
  value: number,
  bounds: {
    readonly low?: number | undefined;
    readonly high?: number | undefined;
    readonly optimum?: number | undefined;
  },
) {
  const { low, high, optimum } = bounds;
  if (optimum === undefined || (low === undefined && high === undefined)) return false;
  const region = (n: number) => (low !== undefined && n < low ? 0 : high !== undefined && n > high ? 2 : 1);
  return region(value) !== region(optimum);
}

/** A byte count as a person reads it: `512 B`, `2 KB`, `1.5 MB`, in powers of 1,024. */
export function byteSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(value < 10 && unit > 0 ? 1 : 0))} ${units[unit]}`;
}

/** What an upload shows before a file is picked: the types it takes and the largest size, as its props give them. */
export function uploadHint(accept: readonly string[] | undefined, maxBytes: number | undefined): string {
  return [accept?.length ? `Accepts ${accept.join(", ")}` : "", maxBytes ? `Up to ${byteSize(maxBytes)}` : ""]
    .filter(Boolean)
    .join(" · ");
}

/** One radio; `starter.ui@2` binds the same view to its narrowed definition. */
export function RadioView({ props, slot, style }: ImplementationProps<typeof Radio>) {
  // `Radio`, not `RadioButton`: the `^1.22.0` peer floor is the API this binds to.
  // `starter.ui@1` has no parent rules, so a radio can be placed outside a group: the node's error boundary contains it.
  // `starter.ui@2` declares `parents`, so the validator refuses such a tree first.
  if (!useContext(Aria.RadioGroupStateContext)) throw new Error("A radio is drawn only inside a radioGroup.");
  return (
    <Aria.Radio value={props.value} isDisabled={props.disabled ?? false} className={slot("root")} style={style}>
      <span aria-hidden="true" className={slot("indicator")} />
      <span className={slot("label")}>{props.label}</span>
    </Aria.Radio>
  );
}
export const radio = implement(Radio, RadioView);

/** The four form controls of the starter catalog beyond the 0.3 set, built on React Aria Components. */
export const controls: Implementation[] = [
  implement(RadioGroup, function RadioGroupImplementation({ props, slot, style, emit, children }) {
    const [value, setValue] = useValue<string | null>(props.value ?? null);
    return (
      <Aria.RadioGroup
        className={slot("root")}
        style={style}
        value={value}
        orientation={props.orientation ?? "vertical"}
        isDisabled={props.disabled ?? false}
        {...(props.describedBy === undefined ? {} : { "aria-describedby": props.describedBy })}
        onChange={(next) => {
          setValue(next);
          emit("onChange", next);
        }}
      >
        <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
        {children}
      </Aria.RadioGroup>
    );
  }),
  radio,
  implement(Slider, function SliderImplementation({ props, slot, style, emit }) {
    const bounds = range(props.minimum, props.maximum, props.value);
    const [value, setValue] = useValue(bounds.value ?? bounds.minimum);
    const input = useRef<HTMLInputElement>(null);
    // React Aria derives `aria-valuetext` from number formatting only; a supplied text replaces it after each commit.
    useEffect(() => {
      if (props.valueText !== undefined) input.current?.setAttribute("aria-valuetext", props.valueText);
    });
    return (
      <Aria.Slider
        className={slot("root")}
        style={style}
        value={value}
        minValue={bounds.minimum}
        // A collapsed range still needs a span to draw; it is disabled, so the value never leaves `minimum`.
        maxValue={bounds.empty ? bounds.minimum + 1 : bounds.maximum}
        step={props.step ?? 1}
        isDisabled={(props.disabled ?? false) || bounds.empty}
        onChange={setValue}
        // Tier 1: the drag stays local, and the host hears the value it ends on.
        onChangeEnd={(next) => emit("onChange", next)}
      >
        {({ state }) => (
          <>
            <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
            <Aria.SliderOutput className={slot("output")}>
              {props.valueText ?? state.getThumbValueLabel(0)}
            </Aria.SliderOutput>
            <Aria.SliderTrack className={slot("track")}>
              <span
                className={slot("fill")}
                style={{ insetInlineEnd: fillEnd(bounds.minimum, bounds.maximum, value) }}
              />
              <Aria.SliderThumb
                inputRef={input}
                className={slot("thumb")}
                // The library's `active` state reads `data-pressed`; React Aria marks a dragged thumb `data-dragging`.
                {...(state.isThumbDragging(0) ? { "data-pressed": "" } : {})}
              />
            </Aria.SliderTrack>
          </>
        )}
      </Aria.Slider>
    );
  }),
  implement(Progress, ({ props, slot, style }) => {
    const bounds = range(props.minimum, props.maximum, props.value);
    return (
      <Aria.ProgressBar
        className={slot("root")}
        style={style}
        minValue={bounds.minimum}
        maxValue={bounds.maximum}
        isIndeterminate={bounds.value === undefined}
        {...(bounds.value === undefined ? { "data-mixed": "" } : { value: bounds.value })}
        {...(props.valueText === undefined ? {} : { valueLabel: props.valueText })}
      >
        <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
        <span aria-hidden="true" className={slot("track")}>
          <span
            className={slot("fill")}
            style={
              bounds.value === undefined
                ? {}
                : { insetInlineEnd: fillEnd(bounds.minimum, bounds.maximum, bounds.value) }
            }
          />
        </span>
      </Aria.ProgressBar>
    );
  }),
  implement(Meter, ({ props, slot, style }) => {
    const bounds = range(props.minimum, props.maximum, props.value);
    const value = bounds.value ?? bounds.minimum;
    return (
      <Aria.Meter
        className={slot("root")}
        style={style}
        minValue={bounds.minimum}
        // A collapsed range still needs a span for the meter's percentage; its fill stays empty.
        maxValue={bounds.empty ? bounds.minimum + 1 : bounds.maximum}
        value={value}
        {...(props.valueText === undefined ? {} : { valueLabel: props.valueText })}
      >
        {({ valueText }) => (
          <>
            <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
            <span className={slot("output")}>{valueText}</span>
            <span aria-hidden="true" className={slot("track")}>
              <span
                className={slot("fill")}
                // The region `low`, `high` and `optimum` mark is look, not meaning: the fill's `invalid` recipe draws it.
                {...(outsideOptimum(value, props) ? { "data-invalid": "" } : {})}
                style={{ insetInlineEnd: fillEnd(bounds.minimum, bounds.maximum, value) }}
              />
            </span>
          </>
        )}
      </Aria.Meter>
    );
  }),
  implement(Upload, function UploadImplementation({ props, slot, style, emit, upload }) {
    const [status, setStatus] = useState("");
    const hint = uploadHint(props.accept, props.maxBytes);
    const send = (files: FileList | null) => {
      const file = files?.[0];
      if (!file) return;
      // The app enforces type and size where the bytes arrive; this only spares the user a doomed upload.
      if (props.maxBytes !== undefined && file.size > props.maxBytes) {
        setStatus(`${file.name} is larger than ${byteSize(props.maxBytes)}.`);
        return;
      }
      setStatus(`Uploading ${file.name}…`);
      upload(file, { resource: props.resource }).then(
        (handle) => {
          setStatus(`Uploaded ${file.name}.`);
          emit("onUpload", handle);
        },
        () => setStatus(`${file.name} could not be uploaded.`),
      );
    };
    return (
      <fieldset aria-label={props.label} className={slot("root")} style={style}>
        <Aria.FileTrigger {...(props.accept ? { acceptedFileTypes: props.accept } : {})} onSelect={send}>
          <Aria.Button className={`${slot("trigger")} starter-button`} isDisabled={props.disabled ?? false}>
            {props.label}
          </Aria.Button>
        </Aria.FileTrigger>
        {hint ? <span className={slot("hint")}>{hint}</span> : null}
        <span role="status" className={slot("status")}>
          {status}
        </span>
      </fieldset>
    );
  }),
  implement(DateField, function DateFieldImplementation({ props, slot, style, emit }) {
    const [value, setValue] = useValue(props.value ?? null);
    const minimum = calendarDate(props.minimum);
    const maximum = calendarDate(props.maximum);
    return (
      <Aria.DateField
        className={slot("root")}
        style={style}
        // A value that names no real day draws an empty field, never a guessed one.
        value={calendarDate(value)}
        granularity="day"
        {...(minimum ? { minValue: minimum } : {})}
        {...(maximum ? { maxValue: maximum } : {})}
        // Range errors show as the value arrives, not only after a form submits.
        validationBehavior="aria"
        isDisabled={props.disabled ?? false}
        isReadOnly={props.readOnly ?? false}
        {...(props.describedBy === undefined ? {} : { "aria-describedby": props.describedBy })}
        // React Aria raises a change only for a complete date, or null once every segment is cleared.
        onChange={(next) => {
          const text = next === null ? "" : next.toString();
          setValue(next === null ? null : text);
          emit("onChange", text);
        }}
      >
        <Aria.Label className={slot("label")}>{props.label}</Aria.Label>
        <Aria.DateInput className={slot("input")}>
          {(segment) => <Aria.DateSegment segment={segment} className={slot("segment")} />}
        </Aria.DateInput>
      </Aria.DateField>
    );
  }),
];

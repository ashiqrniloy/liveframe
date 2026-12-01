import { isRecord } from "../formats/capabilities.ts";
import { styleProps } from "../formats/fixed.ts";
import type { Vocabulary } from "../formats/vocabulary.ts";
import { pointerSegment } from "../internal.ts";
import { field, reject } from "./checks.ts";
import type { SchemaCheck, SchemaSink } from "./schema.ts";

type StyleProp = (typeof styleProps)[number];
function choices(values: readonly string[]): SchemaCheck {
  const names = new Set(values);
  const expected = `one of: ${values.join(", ") || "no declared values"}`;
  return (value, at, sink) => (typeof value === "string" && names.has(value)) || reject(sink, at, expected);
}

/** A responsive value: `base` first, then only declared breakpoints, each checked by `check`. */
function checkBreakpointMap(
  value: Record<string, unknown>,
  check: SchemaCheck,
  at: string,
  breakpoints: ReadonlySet<string>,
  expected: string,
  sink: SchemaSink,
): boolean {
  let first = true;
  let valid = Object.hasOwn(value, "base") || reject(sink, at, expected);
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (first && key !== "base") valid = reject(sink, at, expected);
    first = false;
    if (!breakpoints.has(key)) valid = reject(sink, `${at}/${pointerSegment(key)}`, expected);
    else if (!field(check, value[key], sink, key)) valid = false;
    if (!valid && sink.errors.length >= sink.maxErrors) break;
  }
  return valid;
}

export function compileStyles(vocabulary: Vocabulary): ReadonlyMap<StyleProp, SchemaCheck> {
  const space = choices(vocabulary.space);
  const lengths = new Set([...vocabulary.space, ...vocabulary.size]);
  const lengthExpected = `a declared space or size (${[...lengths].join(", ")}), or a fraction from 0fr to 12fr`;
  const measure = /^(\d+(?:\.\d+)?)(ch|%)$/;
  const isDimension = (value: unknown, allowFit: boolean): boolean => {
    if (typeof value !== "string") return false;
    if (lengths.has(value) || value === "fill" || (allowFit && value === "fit")) return true;
    const match = measure.exec(value);
    return Boolean(match && Number(match[1]) <= 100);
  };
  const dimension: SchemaCheck = (value, at, sink) =>
    isDimension(value, true) ||
    reject(sink, at, `a declared space or size (${[...lengths].join(", ")}), fill, fit, or a ch/% value from 0 to 100`);
  const fraction = /^(\d+(?:\.\d+)?)fr$/;
  const track: SchemaCheck = (value, at, sink) => {
    if (typeof value === "string") {
      if (lengths.has(value)) return true;
      const match = fraction.exec(value);
      if (match && Number(match[1]) <= 12) return true;
    }
    return reject(sink, at, lengthExpected);
  };
  const tracks: SchemaCheck = (value, at, sink) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > 12)
      return reject(sink, at, "a list of 1 to 12 tracks");
    let valid = true;
    for (let i = 0; i < value.length; i++) {
      if (!field(track, value[i], sink, i)) valid = false;
      if (!valid && sink.errors.length >= sink.maxErrors) break;
    }
    return valid;
  };
  const areaName = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
  const reservedAreaNames = new Set([
    "auto",
    "span",
    "inherit",
    "initial",
    "unset",
    "revert",
    "revert-layer",
    "default",
  ]);
  const areaRow = /^(?:[a-zA-Z][a-zA-Z0-9_-]*|\.)(?: (?:[a-zA-Z][a-zA-Z0-9_-]*|\.)){0,11}$/;
  const area: SchemaCheck = (value, at, sink) =>
    (Array.isArray(value) &&
      value.length > 0 &&
      value.length <= 12 &&
      value.every((row) => typeof row === "string" && row.length <= 256 && areaRow.test(row))) ||
    reject(sink, at, "1 to 12 grid area rows, each at most 256 characters and 12 area names or dots");
  const placeArea: SchemaCheck = (value, at, sink) =>
    (typeof value === "string" &&
      value.length <= 64 &&
      areaName.test(value) &&
      !reservedAreaNames.has(value.toLowerCase())) ||
    reject(sink, at, "an area name matching ^[a-zA-Z][a-zA-Z0-9_-]*$ (at most 64 characters, not a CSS keyword)");
  const span: SchemaCheck = (value, at, sink) =>
    (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12) ||
    reject(sink, at, "an integer from 1 to 12");
  const number: SchemaCheck = (value, at, sink) =>
    (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100) ||
    reject(sink, at, "a finite number from 0 to 100");
  const basis: SchemaCheck = (value, at, sink) => {
    if (typeof value === "number") return number(value, at, sink);
    if (isDimension(value, false)) return true;
    return reject(
      sink,
      at,
      `a finite number from 0 to 100, a declared space or size (${[...lengths].join(", ")}), fill, or a ch/% value from 0 to 100`,
    );
  };
  const scalar = {
    padding: space,
    paddingX: space,
    paddingY: space,
    paddingTop: space,
    paddingRight: space,
    paddingBottom: space,
    paddingLeft: space,
    margin: space,
    marginX: space,
    marginY: space,
    marginTop: space,
    marginRight: space,
    marginBottom: space,
    marginLeft: space,
    gap: space,
    insetTop: space,
    insetBottom: space,
    insetLeft: space,
    insetRight: space,
    layer: choices(vocabulary.layers ?? []),
    overflow: choices(["visible", "clip"]),
    container: choices(["none", "inline"]),
    deferOffscreen: choices([...vocabulary.space, ...vocabulary.size]),
    direction: choices(["horizontal", "vertical"]),
    align: choices(["start", "center", "end", "stretch", "baseline"]),
    justify: choices(["start", "center", "end", "between", "around", "evenly"]),
    wrap: choices(["nowrap", "wrap"]),
    textAlign: choices(["start", "center", "end"]),
    position: choices(["static", "relative", "sticky"]),
    width: dimension,
    height: dimension,
    minWidth: dimension,
    maxWidth: dimension,
    minHeight: dimension,
    maxHeight: dimension,
    grow: number,
    shrink: number,
    basis,
    columns: tracks,
    rows: tracks,
    area,
    placeArea,
    columnSpan: span,
    rowSpan: span,
    surface: choices(vocabulary.surfaceRoles),
    fill: choices(vocabulary.fillableRoles),
    radius: choices([...vocabulary.radius, "full"]),
    textStyle: choices(vocabulary.typographyRoles),
    tone: choices(Object.keys(vocabulary.tones)),
  } satisfies Record<StyleProp, SchemaCheck>;
  const breakpoints = new Set(["base", ...vocabulary.breakpoints]);
  const breakpointExpected = `base first, followed by declared breakpoints: ${vocabulary.breakpoints.join(", ") || "none"}`;
  return new Map(
    styleProps.map((prop) => {
      const check = scalar[prop];
      const responsive: SchemaCheck = (value, at, sink) =>
        isRecord(value)
          ? checkBreakpointMap(value, check, at, breakpoints, breakpointExpected, sink)
          : check(value, at, sink);
      return [prop, responsive];
    }),
  );
}

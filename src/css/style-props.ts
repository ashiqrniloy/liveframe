import { type LiveframeError, LiveframeFailure } from "../errors.ts";
import { isRecord } from "../formats/capabilities.ts";
import type { Catalog } from "../formats/catalog.ts";
import { styleProps } from "../formats/fixed.ts";
import { compileStyles } from "../validate/style.ts";
import { colourVar, cssString, typographyVar, valueVar } from "./names.ts";

type StyleProp = (typeof styleProps)[number];
const typography = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "textTransform",
  "fontStretch",
  "fontSizeAdjust",
] as const;
const dimension = (value: unknown): string => {
  const text = String(value);
  if (text.startsWith("space.") || text.startsWith("size.")) return `var(${valueVar(text)})`;
  if (text === "fill") return "100%";
  if (text === "fit") return "fit-content";
  return text;
};
const token = (value: unknown) => `var(${valueVar(String(value))})`;
const colour = (value: unknown) => `var(${colourVar(String(value))})`;
const identity = (value: unknown) => String(value);
const tracks = (value: unknown) =>
  (value as string[])
    .map((track) => {
      const text = dimension(track);
      return text.endsWith("fr") ? `minmax(0, ${text})` : text;
    })
    .join(" ");
type Mapping = {
  readonly properties: readonly string[];
  readonly value: (value: unknown, catalog: Catalog, property: string) => string;
  readonly className?: string;
  /** The longhands an inline style is written as: no two props set one side, so an update may write one alone. */
  readonly inline?: readonly string[];
};
const single = (property: string, value: Mapping["value"] = identity, className?: string): Mapping => ({
  properties: [property],
  value,
  ...(className ? { className } : {}),
});

/** Padding or margin on `property`, written inline as the logical sides it sets. */
const sides = (property: string, ...inline: readonly string[]): Mapping => ({ ...single(property, token), inline });
/** A grid child's `span N`, written inline as its two grid lines. */
const span = (property: string): Mapping => ({
  properties: [property],
  value: (value, _catalog, key) => (key.endsWith("End") ? "auto" : `span ${value}`),
  inline: [`${property}Start`, `${property}End`],
});

const mappings = {
  padding: sides("padding", "paddingBlockStart", "paddingBlockEnd", "paddingInlineStart", "paddingInlineEnd"),
  paddingX: sides("paddingInline", "paddingInlineStart", "paddingInlineEnd"),
  paddingY: sides("paddingBlock", "paddingBlockStart", "paddingBlockEnd"),
  paddingTop: sides("paddingTop", "paddingBlockStart"),
  paddingRight: single("paddingInlineEnd", token),
  paddingBottom: sides("paddingBottom", "paddingBlockEnd"),
  paddingLeft: single("paddingInlineStart", token),
  margin: sides("margin", "marginBlockStart", "marginBlockEnd", "marginInlineStart", "marginInlineEnd"),
  marginX: sides("marginInline", "marginInlineStart", "marginInlineEnd"),
  marginY: sides("marginBlock", "marginBlockStart", "marginBlockEnd"),
  marginTop: sides("marginTop", "marginBlockStart"),
  marginRight: single("marginInlineEnd", token),
  marginBottom: sides("marginBottom", "marginBlockEnd"),
  marginLeft: single("marginInlineStart", token),
  gap: single("gap", token),
  direction: single("flexDirection", (value) => (value === "horizontal" ? "row" : "column")),
  align: single("alignItems"),
  justify: single(
    "justifyContent",
    (value) =>
      ({ between: "space-between", around: "space-around", evenly: "space-evenly" })[value as "between"] ??
      String(value),
  ),
  wrap: single("flexWrap"),
  width: single("width", dimension),
  height: single("height", dimension),
  minWidth: single("minWidth", dimension),
  maxWidth: single("maxWidth", dimension),
  minHeight: single("minHeight", dimension),
  maxHeight: single("maxHeight", dimension),
  grow: single("flexGrow"),
  shrink: single("flexShrink"),
  basis: single("flexBasis", (value) => (typeof value === "number" ? `${value}px` : dimension(value))),
  columns: single("gridTemplateColumns", tracks),
  rows: single("gridTemplateRows", tracks),
  area: single("gridTemplateAreas", (value) => (value as string[]).map(cssString).join(" ")),
  placeArea: { ...single("gridArea"), inline: ["gridRowStart", "gridColumnStart", "gridRowEnd", "gridColumnEnd"] },
  columnSpan: span("gridColumn"),
  rowSpan: span("gridRow"),
  surface: single("backgroundColor", colour),
  fill: single("backgroundColor", colour, "lf_fill"),
  radius: single("borderRadius", (value) => (value === "full" ? "9999px" : token(value))),
  position: single("position"),
  insetTop: single("top", token),
  insetBottom: single("bottom", token),
  insetLeft: single("insetInlineStart", token),
  insetRight: single("insetInlineEnd", token),
  // The name's 1-based place in the declared ladder; no tree text reaches `z-index` (spec §6.3).
  layer: single("zIndex", (value, catalog) => String((catalog.vocabulary.layers ?? []).indexOf(String(value)) + 1)),
  overflow: single("overflow"),
  // Marks a nested query container for descendants; `lf_query` also lets portal rules exclude it (spec §6.3).
  container: {
    properties: ["containerType", "containerName"],
    value: (value, _catalog, property) =>
      property === "containerType"
        ? value === "inline"
          ? "inline-size"
          : "normal"
        : value === "inline"
          ? "lf"
          : "none",
    className: "lf_query",
  },
  // Skips offscreen layout and paint until needed; the token is the placeholder block size (spec §6.3).
  deferOffscreen: {
    properties: ["contentVisibility", "containIntrinsicBlockSize"],
    value: (value, _catalog, property) => (property === "contentVisibility" ? "auto" : `auto ${token(value)}`),
  },
  textAlign: single("textAlign"),
  textStyle: {
    properties: typography,
    value: (value, _catalog, property) => `var(${typographyVar(String(value), property)})`,
  },
  tone: single("color", (value, catalog) => colour(catalog.vocabulary.tones[String(value)])),
} satisfies Record<StyleProp, Mapping>;

const checks = new WeakMap<Catalog, ReturnType<typeof compileStyles>>();
const responsiveVar = (prop: string, breakpoint: string, property: string) =>
  `--lf-r-${prop}__${breakpoint.replaceAll(".", "_")}__${property}`;

/** Names the property and the expected rule; the check leaves its pointer at the value. */
function reportedStyle(errors: readonly LiveframeError[], prop: string): readonly LiveframeError[] {
  const pointer = `/style/${prop}`;
  if (errors.length === 0)
    return [
      { kind: "invalid-prop", pointer, message: `Undeclared style prop: ${prop}`, expected: "a declared style prop" },
    ];
  return errors.map((error) => ({ ...error, pointer: pointer + error.pointer }));
}

/** Maps a validated node's style; invalid props or values throw before any output is returned. */
export function styleDeclarations(
  input: Readonly<Record<string, unknown>>,
  catalog: Catalog,
): { style: Record<string, string>; classes: readonly string[] } {
  let validators = checks.get(catalog);
  if (!validators) {
    validators = compileStyles(catalog.vocabulary);
    checks.set(catalog, validators);
  }
  const style: Record<string, string> = {};
  const classes: string[] = [];
  for (const prop in input) {
    if (!Object.hasOwn(input, prop)) continue;
    const key = prop as StyleProp;
    const check = validators.get(key);
    const value = input[prop];
    const errors: LiveframeError[] = [];
    const valid = check ? check(value, "", { errors, maxErrors: 1 }) : false;
    if (!valid) throw new LiveframeFailure(reportedStyle(errors, prop));
    const mapping: Mapping = mappings[key];
    if (mapping.className) classes.push(mapping.className);
    if (isRecord(value)) {
      classes.push(`lf_r_${prop}`);
      for (const breakpoint of Object.keys(value)) {
        for (const property of mapping.properties)
          style[responsiveVar(prop, breakpoint, property)] = mapping.value(value[breakpoint], catalog, property);
      }
    } else {
      for (const property of mapping.inline ?? mapping.properties)
        style[property] = mapping.value(value, catalog, property);
    }
  }
  return { style, classes };
}

/**
 * Shared fallback chaining for every responsive prop, ordered by installed container width. Each non-base block is
 * repeated for portal content, keyed by the breakpoint names the adapter writes to the portal's `data-lf-bp`, so an
 * overlay follows the surface's width and not the viewport's (spec §6.4). A descendant of a nested query container
 * keeps `@container` resolution there. The copy comes after the `@container` blocks, so it wins in the portal.
 */
export function responsiveRules(dsAttr: string, breakpoints: readonly { name: string; value: string }[]): string {
  const scope = `:where(${dsAttr})`;
  const chains = new Map<string, string>();
  const blocks = [{ name: "base", value: "" }, ...breakpoints].map((breakpoint) =>
    styleProps.map((prop) => {
      const mapping: Mapping = mappings[prop];
      const declarations = mapping.properties.map((property) => {
        const key = `${prop}:${property}`;
        const previous = chains.get(key);
        const chain = `var(${responsiveVar(prop, breakpoint.name, property)}${previous ? `,${previous}` : ""})`;
        chains.set(key, chain);
        return `${property.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}:${chain}`;
      });
      return { prop, declarations: declarations.join(";") };
    }),
  );
  const [base = [], ...ranged] = blocks;
  // Per-node values must not inherit an ancestor's responsive overrides.
  const resets = (prop: StyleProp) =>
    ["base", ...breakpoints.map((entry) => entry.name)]
      .flatMap((name) => mappings[prop].properties.map((property) => `${responsiveVar(prop, name, property)}:initial;`))
      .reverse()
      .join("");
  return [
    base.map(({ prop, declarations }) => `${scope} .lf_r_${prop}{${resets(prop)}${declarations}}`).join("\n"),
    ...ranged.map(
      (rules, i) =>
        `@container lf (min-width: ${breakpoints[i]?.value}){${rules.map(({ prop, declarations }) => `${scope} .lf_r_${prop}{${declarations}}`).join("\n")}}`,
    ),
    // One nested block per breakpoint states the portal prelude once; `&` adds no specificity to `.lf_r_<prop>`.
    ...ranged.map((rules, i) => {
      const portal = `:where(${dsAttr}[data-lf-portal][data-lf-bp~=${cssString(breakpoints[i]?.name ?? "")}])`;
      const nested = rules.map(({ prop, declarations }) => `&.lf_r_${prop}{${declarations}}`).join("\n");
      return `${portal} :not(:where(.lf_query *)){${nested}}`;
    }),
  ].join("\n");
}

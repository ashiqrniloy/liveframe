import { arr, bool, type Infer, int, num, obj, str } from "../schema.ts";

export const colourFields = obj(
  {
    colorSpace: str({
      maxLength: 16,
      enum: [
        "srgb",
        "srgb-linear",
        "hsl",
        "hwb",
        "lab",
        "lch",
        "oklab",
        "oklch",
        "display-p3",
        "a98-rgb",
        "prophoto-rgb",
        "rec2020",
        "xyz-d65",
        "xyz-d50",
      ],
    }),
    components: bool(),
  },
  { alpha: num({ minimum: 0, maximum: 1 }), hex: str({ maxLength: 7, pattern: "^#[0-9a-fA-F]{6}$" }) },
);
export type Colour = Omit<Infer<typeof colourFields>, "components"> & {
  readonly components: readonly [number | "none", number | "none", number | "none"];
};

export const dimension = obj({
  value: num({ minimum: 0, maximum: 4096 }),
  unit: str({ maxLength: 3, enum: ["px", "rem"] }),
});
const letterSpacing = obj({
  value: num({ minimum: -1024, maximum: 1024 }),
  unit: str({ maxLength: 3, enum: ["px", "rem", "em"] }),
});
export const fontName = str({
  maxLength: 128,
  pattern: "^(?!.*[uU][rR][lL]\\s*\\()[^;{}\\\\\\u0000-\\u001f\\u007f]+$",
});
export const fontList = arr(fontName, { maxItems: 8 });
export const fontWeightNumber = num({ minimum: 1, maximum: 1000 });
export const fontWeightAlias = str({
  maxLength: 11,
  enum: [
    "thin",
    "hairline",
    "extra-light",
    "ultra-light",
    "light",
    "normal",
    "regular",
    "book",
    "medium",
    "semi-bold",
    "demi-bold",
    "bold",
    "extra-bold",
    "ultra-bold",
    "black",
    "heavy",
    "extra-black",
    "ultra-black",
  ],
});
export const typographyFields = obj(
  { fontFamily: bool(), fontSize: dimension, fontWeight: bool(), lineHeight: num({ minimum: 0, maximum: 10 }) },
  {
    letterSpacing,
    textTransform: str({ maxLength: 9, enum: ["none", "uppercase"] }),
    fontStretch: num({ minimum: 50, maximum: 200 }),
    fontSizeAdjust: num({ minimum: 0, maximum: 10 }),
  },
);
export type Typography = Omit<Infer<typeof typographyFields>, "fontFamily" | "fontWeight"> & {
  readonly fontFamily: string | readonly string[];
  readonly fontWeight: number | Infer<typeof fontWeightAlias>;
};
/** The CSS numeric weight of each typography alias (CSS Fonts 4 weight names). */
export const fontWeights = {
  thin: 100,
  hairline: 100,
  "extra-light": 200,
  "ultra-light": 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  "semi-bold": 600,
  "demi-bold": 600,
  bold: 700,
  "extra-bold": 800,
  "ultra-bold": 800,
  black: 900,
  heavy: 900,
  "extra-black": 950,
  "ultra-black": 950,
} satisfies Record<Exclude<Typography["fontWeight"], number>, number>;
export const typographySchema = {
  ...typographyFields,
  properties: {
    ...typographyFields.properties,
    fontFamily: { oneOf: [fontName, { ...fontList, minItems: 1 }] },
    fontWeight: { oneOf: [fontWeightNumber, fontWeightAlias] },
  },
};

// Geometry/motion bounds are Liveframe limits on the DTCG value shapes.
export const designDimension = obj({ value: num({ minimum: 0, maximum: 16384 }), unit: dimension.properties.unit });
export const signedDimension = obj({
  value: num({ minimum: -16384, maximum: 16384 }),
  unit: dimension.properties.unit,
});
export const duration = obj({
  value: num({ minimum: 0, maximum: 60000 }),
  unit: str({ maxLength: 2, enum: ["ms", "s"] }),
});
export const bezierCoordinate = num({ minimum: -100, maximum: 100 });
export const cubicBezier = {
  type: "array",
  minItems: 4,
  maxItems: 4,
  prefixItems: [num({ minimum: 0, maximum: 1 }), bezierCoordinate, num({ minimum: 0, maximum: 1 }), bezierCoordinate],
  items: false,
} as const;
export const roleName = str({ maxLength: 64, pattern: "^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)*$" });
export type ColourValue<Alpha = number | string> = string | { readonly role: string; readonly alpha: Alpha };
export const alphaModifier = obj({ role: roleName, alpha: bool() });
export const colourReference = {
  oneOf: [
    roleName,
    {
      ...alphaModifier,
      properties: {
        role: roleName,
        alpha: { oneOf: [roleName, { type: "number", minimum: 0, maximum: 1, multipleOf: 0.0001 }] },
      },
    },
  ],
};
export const shadowLayer = obj(
  {
    color: bool(),
    offsetX: signedDimension,
    offsetY: signedDimension,
    blur: designDimension,
    spread: signedDimension,
  },
  { inset: bool() },
);
const shadowLayers = arr(shadowLayer, { maxItems: 16 });
export type ShadowLayer<Alpha = number | string> = Omit<Infer<typeof shadowLayer>, "color"> & {
  readonly color: ColourValue<Alpha>;
};
const shadowLayerSchema = { ...shadowLayer, properties: { ...shadowLayer.properties, color: colourReference } };
export const shadow = { oneOf: [shadowLayerSchema, { ...shadowLayers, items: shadowLayerSchema }] };
export const gradientStop = obj({
  color: bool(),
  at: num({ minimum: 0, maximum: 100 }),
});
export type GradientStop<Alpha = number | string> = Omit<Infer<typeof gradientStop>, "color"> & {
  readonly color: ColourValue<Alpha>;
};
const gradientStopSchema = { ...gradientStop, properties: { ...gradientStop.properties, color: colourReference } };
const gradientFields = obj({
  type: str({ maxLength: 6, enum: ["linear"] }),
  angle: num({ minimum: 0, maximum: 360 }),
  stops: bool(),
});
export type LinearGradient<Alpha = number | string> = Omit<Infer<typeof gradientFields>, "stops"> & {
  readonly stops: readonly GradientStop<Alpha>[];
};
export const gradient = {
  ...gradientFields,
  properties: {
    ...gradientFields.properties,
    stops: { ...arr(gradientStop, { minItems: 2, maxItems: 8 }), items: gradientStopSchema },
  },
};
export const motionName = str({ maxLength: 32, pattern: "^[a-z][a-zA-Z0-9]{0,31}$" });
export const motionKeyframe = obj(
  { at: num({ minimum: 0, maximum: 100 }) },
  {
    opacity: num({ minimum: 0, maximum: 1 }),
    translateX: signedDimension,
    translateY: signedDimension,
    scale: num({ minimum: 0, maximum: 4 }),
    rotate: num({ minimum: -360, maximum: 360 }),
  },
);
export type MotionKeyframe = Infer<typeof motionKeyframe>;
const motionFields = obj({
  keyframes: arr(motionKeyframe, { minItems: 2, maxItems: 8 }),
  duration: bool(),
  easing: bool(),
  iterations: bool(),
});
export type MotionDefinition = {
  readonly keyframes: readonly MotionKeyframe[];
  readonly duration: string | Infer<typeof duration>;
  readonly easing: string | CubicBezier;
  readonly iterations: number | "infinite";
};
export const motionDefinition = {
  ...motionFields,
  properties: {
    ...motionFields.properties,
    duration: { oneOf: [roleName, duration] },
    easing: { oneOf: [roleName, cubicBezier] },
    iterations: { oneOf: [int({ minimum: 1, maximum: 16 }), str({ maxLength: 8, enum: ["infinite"] })] },
  },
};
export type CubicBezier = readonly [number, number, number, number];

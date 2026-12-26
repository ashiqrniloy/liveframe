import type { LiveframeError, Result } from "../errors.ts";
import { at } from "../internal.ts";
import { arr, type Infer, int, num, obj, record, str } from "../schema.ts";
import { checkFormat } from "./check.ts";
import { ariaRoles, extensionKinds, libraryStateAttributes, noPaint, semantics, states } from "./fixed.ts";
import { validateJson } from "./json.ts";

const name = str({ maxLength: 64, pattern: "^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)*$" });
const namePattern = new RegExp(name.pattern);
/** Whether `value` fits the vocabulary name grammar (spec §6.5). */
export function isVocabularyName(value: string): boolean {
  return value.length <= name.maxLength && namePattern.test(value);
}
function names(prefix = "") {
  return {
    ...arr(prefix ? str({ ...name, pattern: `^${prefix}\\.[a-z0-9-]+(\\.[a-z0-9-]+)*$` }) : name, { maxItems: 256 }),
    uniqueItems: true,
  };
}
const lists = {
  colourRoles: { ...names(), items: str({ ...name, pattern: `^(?!${noPaint}$)${name.pattern.slice(1)}` }) },
  surfaceRoles: names(),
  fillableRoles: names(),
  typographyRoles: names(),
  space: names("space"),
  radius: names("radius"),
  size: names("size"),
  breakpoints: names("bp"),
} as const;
const pair = obj(
  { foreground: name, background: name, minimum: num({ minimum: 1, maximum: 21 }) },
  {
    maximum: num({ minimum: 1, maximum: 21 }),
    lessThan: int({ minimum: 0, maximum: 255 }),
    description: str({ maxLength: 500 }),
  },
);
const contrast = arr(pair, { maxItems: 256 });
/** The stacking ladder, lowest first; `layer` projects a name's 1-based place (spec §6.5). */
const layers = { ...arr(name, { minItems: 1, maxItems: 8 }), uniqueItems: true } as const;
/** Surface density names, default first; a design system may overlay any non-default name (spec §6.5). */
const densities = { ...arr(name, { minItems: 2, maxItems: 4 }), uniqueItems: true } as const;
/** The app's icon names; a definition prop with `icon: true` takes one of them (spec §6.5). */
const icons = {
  ...arr(str({ maxLength: 128, pattern: "^[a-zA-Z0-9][a-zA-Z0-9._-]*$" }), { minItems: 1, maxItems: 1024 }),
  uniqueItems: true,
} as const;

export const extensionName = str({ maxLength: 64, pattern: "^[a-z][A-Za-z0-9-]*$" });
const extensionDescription = { description: str({ maxLength: 500 }) };
/** An app's recipe property: a theme colour, or a typed design value of one kind. */
const extension = {
  oneOf: [
    obj({ type: str({ maxLength: 6, enum: ["colour"] }) }, extensionDescription),
    obj(
      { type: str({ maxLength: 5, enum: ["value"] }), kind: str({ maxLength: 16, enum: extensionKinds }) },
      extensionDescription,
    ),
  ],
};
export type Extension = {
  readonly type: "colour" | "value";
  readonly kind?: (typeof extensionKinds)[number];
  readonly description?: string;
};

const appName = str({ maxLength: 32, pattern: "^[a-z][a-zA-Z0-9]*$" });
const appStateFields = obj({
  attribute: str({ maxLength: 64, pattern: "^data-[a-z][a-z0-9-]*$" }),
  description: str({ maxLength: 500 }),
});
const appSemanticFields = obj({
  role: str({ maxLength: 16, enum: ariaRoles }),
  description: str({ maxLength: 500 }),
});
/** An app state a recipe may key; the projection selects on `attribute` alone (spec §6.4). */
export type AppState = Infer<typeof appStateFields>;
/** An app `semantics` value and the ARIA role it stands for (spec §5). */
export type AppSemantic = Infer<typeof appSemanticFields>;
const maxAppNames = 16;

/** `dragOver` → `data-drag-over`, the attribute `element.dataset.dragOver` writes. */
export function stateAttribute(name: string): string {
  return `data-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

export type Vocabulary = { readonly [K in keyof typeof lists]: Infer<(typeof lists)[K]> } & {
  readonly tones: Readonly<Record<string, string>>;
  readonly surfaceTypography: string;
  readonly contrast?: Infer<typeof contrast>;
  readonly layers?: Infer<typeof layers>;
  readonly densities?: Infer<typeof densities>;
  readonly icons?: Infer<typeof icons>;
  readonly contrastBase?: string;
  readonly extensions?: Readonly<Record<string, Extension>>;
  readonly states?: Readonly<Record<string, AppState>>;
  readonly semantics?: Readonly<Record<string, AppSemantic>>;
};

export function isCatalogState(vocabulary: Pick<Vocabulary, "states">, state: string): boolean {
  return (states as readonly string[]).includes(state) || Object.hasOwn(vocabulary.states ?? {}, state);
}

/** The library states followed by the app's own in declared order (spec §6.2); one list for every consumer. */
export function catalogStates(vocabulary: Pick<Vocabulary, "states">): readonly string[] {
  return vocabulary.states ? [...states, ...Object.keys(vocabulary.states)] : states;
}

/** The library states in the order a later one wins (spec §6.4). */
const cascade: readonly (typeof states)[number][] = [
  "rest",
  "alternate",
  "hover",
  "focus",
  "active",
  "open",
  "selected",
  "current",
  "mixed",
  "pending",
  "readonly",
  "invalid",
  "disabled",
];

/** Every state in the order a later one wins: the app's own sit between `invalid` and `disabled`, as declared. */
export function cascadeStates(vocabulary: Pick<Vocabulary, "states">): readonly string[] {
  return vocabulary.states ? [...cascade.slice(0, -1), ...Object.keys(vocabulary.states), "disabled"] : cascade;
}

/** A part in one of these states answers neither hover nor press. */
export const cancelling: readonly ("disabled" | "pending")[] = ["disabled", "pending"];

/** Why a surface cannot take `density`; undefined for a declared one. */
export function densityError(
  vocabulary: Pick<Vocabulary, "densities"> | undefined,
  density: string,
): LiveframeError | undefined {
  const declared = vocabulary?.densities;
  if (declared?.includes(density)) return undefined;
  return {
    kind: "unknown-name",
    pointer: "/density",
    message: `Undeclared density: ${density}`,
    expected: declared ? `one of: ${declared.join(", ")}` : "no declared densities",
  };
}

/** Embedded in the catalog schema; cross-references are checked on install. */
export const vocabularySchema = {
  type: "object",
  properties: {
    ...lists,
    tones: { ...record(name.pattern, name, 256), propertyNames: name },
    surfaceTypography: name,
    contrast,
    contrastBase: name,
    layers,
    densities,
    icons,
    extensions: { ...record(extensionName.pattern, extension, 64), propertyNames: extensionName },
    states: { ...record(appName.pattern, appStateFields, maxAppNames), propertyNames: appName },
    semantics: { ...record(appName.pattern, appSemanticFields, maxAppNames), propertyNames: appName },
  },
  required: [...Object.keys(lists), "tones", "surfaceTypography"],
  additionalProperties: false,
} as const;

type Checks = {
  readonly errors: LiveframeError[];
  readonly reject: (kind: "invalid-document" | "unknown-name", pointer: string, message: string) => void;
};

/** Cross-references: every role a surface, fill or tone names must be declared. */
function checkReferences(value: Vocabulary, pointer: (key: string) => string, c: Checks): void {
  const colours = new Set(value.colourRoles);
  for (const key of ["surfaceRoles", "fillableRoles"] as const)
    for (const [i, role] of value[key].entries())
      if (!colours.has(role)) c.reject("unknown-name", `/${key}/${i}`, `Undeclared colour role: ${role}`);
  for (const [tone, role] of Object.entries(value.tones))
    if (!colours.has(role)) c.reject("unknown-name", `/tones${pointer(tone)}`, `Undeclared colour role: ${role}`);
  if (!value.typographyRoles.includes(value.surfaceTypography))
    c.reject("unknown-name", "/surfaceTypography", `Undeclared typography role: ${value.surfaceTypography}`);
  checkContrastReferences(value, colours, c);
  checkAppNames(value, pointer, c);
}

/** App states and semantics values extend the library lists; they never redefine one (spec §5). */
function checkAppNames(value: Vocabulary, pointer: (key: string) => string, c: Checks): void {
  for (const [name, state] of Object.entries(value.states ?? {})) {
    const where = `/states${pointer(name)}`;
    if ((states as readonly string[]).includes(name)) c.reject("invalid-document", where, `Library state: ${name}`);
    else if (state.attribute !== stateAttribute(name))
      c.reject("invalid-document", `${where}/attribute`, `Expected ${stateAttribute(name)}`);
    else if (libraryStateAttributes.includes(state.attribute))
      c.reject("invalid-document", `${where}/attribute`, `Library state attribute: ${state.attribute}`);
  }
  for (const name of Object.keys(value.semantics ?? {}))
    if ((semantics as readonly string[]).includes(name))
      c.reject("invalid-document", `/semantics${pointer(name)}`, `Library semantics value: ${name}`);
}

function checkContrastReferences(value: Vocabulary, colours: ReadonlySet<string>, c: Checks): void {
  if (value.contrastBase !== undefined && !value.surfaceRoles.includes(value.contrastBase))
    c.reject("unknown-name", "/contrastBase", `Expected a declared surface role: ${value.contrastBase}`);
  const pairs = value.contrast ?? [];
  for (const [i, pair] of pairs.entries()) {
    for (const key of ["foreground", "background"] as const)
      if (!colours.has(pair[key]))
        c.reject("unknown-name", `/contrast/${i}/${key}`, `Undeclared colour role: ${pair[key]}`);
    if (pair.maximum !== undefined && pair.maximum < pair.minimum)
      c.reject("invalid-document", `/contrast/${i}/maximum`, "Maximum must be at least minimum");
    if (pair.lessThan !== undefined && (pair.lessThan >= pairs.length || pair.lessThan === i))
      c.reject("invalid-document", `/contrast/${i}/lessThan`, "Expected another contrast pair index");
  }
  // Each node has at most one outgoing edge; visiting each once keeps cycle detection linear.
  const done = new Set<number>();
  for (let i = 0; i < pairs.length; i++) {
    const path = new Set<number>();
    let next: number | undefined = i;
    while (next !== undefined && next < pairs.length && !done.has(next)) {
      if (path.has(next)) {
        c.reject("invalid-document", `/contrast/${next}/lessThan`, "Cyclic contrast ordering");
        break;
      }
      path.add(next);
      next = pairs[next]?.lessThan;
    }
    for (const index of path) done.add(index);
  }
}

/** Checks the closed vocabulary and collects at most 20 pointed failures. */
export function validateVocabulary(doc: unknown): Result<Vocabulary> {
  const json = validateJson(doc, true);
  if (!json.ok) return json;
  const shape = checkFormat(vocabularySchema, doc);
  if (!shape.ok) return shape;
  const errors: LiveframeError[] = [];
  const c: Checks = {
    errors,
    reject: (kind, pointer, message) => {
      if (errors.length < 20) errors.push({ kind, pointer, message });
    },
  };
  const pointer = (key: string) => at("", key);
  const value = doc as Vocabulary;
  checkReferences(value, pointer, c);
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

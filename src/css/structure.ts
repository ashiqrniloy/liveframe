import type { Result } from "../errors.ts";
import { type Catalog, validateCatalog } from "../formats/catalog.ts";
import { resolveStructure, type StructureEntry, type StructurePart, together } from "../formats/structure.ts";
import { cancelling } from "../formats/vocabulary.ts";
import { selector, stateSelectors, stateSelectorsFor } from "./design-system.ts";
import { slotClass, valueVar } from "./names.ts";
import { nestedRules } from "./scope.ts";

/** Any surface: every design system of an app shares its catalog's table. */
const scope = ":where([data-lf-ds])";
/** The share an element holds, as a percentage its implementation sets; unset, the element holds nothing. */
const shareVar = "--lf-value";
/** A disabled or pending control answers neither hover nor press. */
const guard = cancelling.map((state) => stateSelectors[state]);

type Declarations = Readonly<Record<string, string>>;
type Word = keyof StructureEntry;

const text = (value: unknown) => String(value);
const size = (value: unknown) =>
  ({ fit: "fit-content", fill: "100%", value: `var(${shareVar},0%)` })[value as "fit"] ?? String(value);
const tracks = (value: unknown) => (value as string[]).map((track) => (track === "fit" ? "auto" : track)).join(" ");
const span = (value: unknown) => (value === "all" ? "1/-1" : `span ${value}`);
const distribution = (value: unknown) =>
  ({ between: "space-between", around: "space-around", evenly: "space-evenly" })[value as "between"] ?? String(value);
const space = (value: unknown) => `var(${valueVar(String(value))})`;

/** Words that are one property each. One that needs another word is written anyway: CSS ignores it too. */
const single = {
  align: ["align-items", text],
  justify: ["justify-content", distribution],
  wrap: ["flex-wrap", text],
  textAlign: ["text-align", text],
  width: ["width", size],
  height: ["height", size],
  minWidth: ["min-width", size],
  maxWidth: ["max-width", size],
  minHeight: ["min-height", size],
  maxHeight: ["max-height", size],
  columns: ["grid-template-columns", tracks],
  rows: ["grid-template-rows", tracks],
  spanColumns: ["grid-column", span],
  spanRows: ["grid-row", span],
  grow: ["flex-grow", text],
  shrink: ["flex-shrink", text],
  basis: ["flex-basis", text],
  bar: ["scrollbar-width", () => "none"],
  // The longhand: the `text-wrap` shorthand would also allow a line that `lines` forbids to wrap.
  balance: ["text-wrap-style", () => "balance"],
  marginTop: ["margin-top", space],
  marginBottom: ["margin-bottom", space],
} as const satisfies Partial<Record<Word, readonly [string, (value: unknown) => string]>>;

/** `left` and `right` are inline start and end, as in recipes and style props. */
const edges = { top: "top", right: "inset-inline-end", bottom: "bottom", left: "inset-inline-start" } as const;
const insets = Object.values(edges);

/** The properties the words of one group decide together. */
const decided: Readonly<Record<keyof typeof together, readonly string[]>> = {
  arrangement: ["display", "flex-direction", "align-content", "grid-template-rows"],
  placement: ["position", ...insets],
  clipping: ["white-space", "overflow", "text-overflow"],
};
/** The properties a word decides together with others, so a state that names it states them all again. */
const shared: Partial<Record<Word, readonly string[]>> = Object.fromEntries(
  Object.entries(together).flatMap(([group, words]) =>
    words.map((word) => [word, decided[group as keyof typeof together]]),
  ),
);
/** What a shared property goes back to when a state no longer needs it. */
const resets: Declarations = {
  "align-content": "normal",
  "grid-template-rows": "none",
  ...Object.fromEntries(insets.map((inset) => [inset, "auto"])),
  "white-space": "inherit",
  overflow: "visible",
  "text-overflow": "clip",
};

const displays = {
  row: ["flex", "inline-flex"],
  column: ["flex", "inline-flex"],
  grid: ["grid", "inline-grid"],
  flow: ["block", "inline-block"],
  text: ["inline", "inline"],
} as const;
const overflows = { visible: "visible", clip: "hidden", scroll: "auto", scrollX: "auto hidden" } as const;

function arrange({ arrange, hug, rows }: StructureEntry): Record<string, string> {
  if (!arrange) return {};
  return {
    display: displays[arrange][hug ? 1 : 0],
    ...(arrange === "row" || arrange === "column" ? { "flex-direction": arrange } : {}),
    ...(arrange === "grid" && !rows ? { "align-content": "start" } : {}),
  };
}

function place(entry: StructureEntry): Record<string, string> {
  if (entry.cover) return { position: "fixed", ...Object.fromEntries(insets.map((inset) => [inset, "0"])) };
  if (!entry.place) return entry.holds ? { position: "relative" } : {};
  const placed: Record<string, string> = { position: entry.place === "over" ? "absolute" : "sticky" };
  for (const [word, inset] of Object.entries(edges)) {
    const value = entry[word as keyof typeof edges];
    if (value !== undefined) placed[inset] = size(value);
  }
  return placed;
}

function clip({ lines, overflow }: StructureEntry): Record<string, string> {
  return {
    ...(lines ? { "white-space": "nowrap" } : {}),
    ...(lines === "cut"
      ? { overflow: "hidden", "text-overflow": "ellipsis" }
      : overflow
        ? { overflow: overflows[overflow] }
        : {}),
  };
}

/** The declarations of one entry; a test projects combined words through it. */
export function declarations(entry: StructureEntry): Declarations {
  const result: Record<string, string> = { ...arrange(entry), ...place(entry), ...clip(entry) };
  for (const [word, [property, value]] of Object.entries(single)) {
    const stated = entry[word as keyof typeof single];
    if (stated !== undefined) result[property] = value(stated);
  }
  return result;
}

const propertiesOf = (entry: StructureEntry): Set<string> =>
  new Set((Object.keys(entry) as Word[]).flatMap((word) => shared[word] ?? [single[word as keyof typeof single][0]]));

const body = (stated: Declarations) =>
  Object.entries(stated)
    .map(([property, value]) => `${property}:${value}`)
    .join(";");

/**
 * The body of each state of one part. A state writes the properties of the words it names, so states that hold at
 * once combine and the later one wins; words that share a property are written together (`combineStates`). A value equal to `rest` is left out only when no other state sets the property.
 */
function stateBodies(part: StructurePart): ReadonlyMap<string, string> {
  const rest = declarations(part.rest);
  const named = Object.entries(part.states).map(([state, entry]) => ({
    state,
    properties: propertiesOf(entry),
    stated: declarations({ ...part.rest, ...entry }),
  }));
  const bodies = new Map<string, string>();
  for (const { state, properties, stated } of named) {
    const others = named.filter((other) => other.state !== state);
    const result: Record<string, string> = {};
    for (const property of [...properties].sort()) {
      // Another state sets the property to its own value, or back when `rest` has one.
      const contested = others.some(
        (other) =>
          other.properties.has(property) && (Object.hasOwn(other.stated, property) || Object.hasOwn(rest, property)),
      );
      const value = stated[property] ?? (contested || Object.hasOwn(rest, property) ? resets[property] : undefined);
      if (value !== undefined && (contested || value !== rest[property])) result[property] = value;
    }
    if (Object.keys(result).length) bodies.set(state, body(result));
  }
  return bodies;
}

type Named = { readonly cls: string; readonly root: string; readonly part: StructurePart };

/** Writes one rule per distinct body of a kind's slot, naming every variant that shares it. */
function grouped(
  parts: readonly Named[],
  bodyOf: (named: Named) => string | undefined,
  write: (group: readonly Named[], body: string) => void,
): void {
  const groups = new Map<string, Named[]>();
  for (const named of parts) {
    const stated = bodyOf(named);
    if (!stated) continue;
    const key = `${named.part.kind}.${named.part.slot}{${stated}`;
    groups.set(key, [...(groups.get(key) ?? []), named]);
  }
  for (const [key, group] of groups) write(group, key.slice(key.indexOf("{") + 1));
}

const holdsShare = ({ rest, states }: StructurePart): boolean =>
  [rest, ...Object.values(states)].some((entry) => Object.values(entry).includes("value"));
const isText = ({ rest, states }: StructurePart): boolean =>
  [rest, ...Object.values(states)].some((entry) => entry.arrange === "text");

/** The share starts unset at each surface, and at each element that reads it, so no page or outer element leaks in. */
function shareRules(parts: readonly Named[]): string[] {
  const roots = new Set(parts.filter(({ part }) => holdsShare(part)).map(({ root }) => `${scope} ${root}`));
  return roots.size ? [`${scope}{${shareVar}:initial}`, `${[...roots].join(",")}{${shareVar}:initial}`] : [];
}

/** A hidden part stays hidden whatever `arrange` says; `until-found` keeps its box, so find-in-page can reveal it. */
function hiddenRules(parts: readonly Named[]): string[] {
  const untilFound = '[hidden="until-found" i]';
  // `content-visibility` ignores an inline box.
  const inline = parts.filter(({ part }) => isText(part)).map(({ cls }) => `${scope} ${cls}${untilFound}`);
  return [
    ...(inline.length ? [`${inline.join(",")}{display:block}`] : []),
    `${scope} ${untilFound}{content-visibility:hidden}`,
    `${scope} [hidden]:not(${untilFound}){display:none}`,
    `@supports not (content-visibility:hidden){${scope} [hidden][hidden]{display:none}}`,
  ];
}

const byName = (a: StructurePart, b: StructurePart): number => {
  const [left, right] = [a, b].map(({ kind, slot, variant }) => `${kind}.${slot}.${variant}`) as [string, string];
  return left < right ? -1 : left > right ? 1 : 0;
};

/**
 * Projects the catalog's `structure` table (spec §5, §6.4); empty for a catalog without one. The sheet loads after the
 * base sheet and before app primitive CSS. `nested` scopes the state rules, which can match through an outer element's
 * root, so they stop at a surface nested in a slot. A `rest` rule names only its own class and stays unscoped, because
 * scope proximity would let it win over app CSS.
 */
export function structureCss(catalog: Catalog, options: { readonly nested?: boolean } = {}): Result<string> {
  const checked = validateCatalog(catalog);
  if (!checked.ok) return checked;
  const parts = [...resolveStructure(checked.value)].sort(byName).map((part) => ({
    cls: `.${slotClass(part.kind, part.variant, part.slot)}`,
    root: `.${slotClass(part.kind, part.variant, "root")}`,
    part,
  }));
  if (!parts.length) return { ok: true, value: "" };
  const rest = shareRules(parts);
  grouped(
    parts,
    ({ part }) => body(declarations(part.rest)),
    (group, stated) => rest.push(`${group.map(({ cls }) => `${scope} ${cls}`).join(",")}{${stated}}`),
  );
  const states: string[] = [];
  const bodies = new Map(parts.map(({ part }) => [part, stateBodies(part)]));
  for (const [state, condition] of Object.entries(stateSelectorsFor(checked.value.vocabulary)))
    grouped(
      parts,
      ({ part }) => bodies.get(part)?.get(state),
      (group, stated) => {
        const suppressing = state === "hover" || state === "active" ? guard : [];
        const rule = (when: string) =>
          `${group.map(({ cls, root }) => selector(scope, cls, root, when, suppressing, "", state === "alternate")).join(",")}{${stated}}`;
        states.push(rule(condition));
        if (state === "hover") states.push(`@media (hover:hover){${rule(":hover")}}`);
      },
    );
  return {
    ok: true,
    value: [...rest, ...(options.nested ? states.map(nestedRules) : states), ...hiddenRules(parts)].join("\n"),
  };
}

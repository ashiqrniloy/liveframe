import type { Page } from "playwright";
import { selector, stateSelectorsFor } from "../../css/design-system.ts";
import { slotClass } from "../../css/names.ts";
import { combineStates, resolveStructure, type StructureEntry } from "../../formats/structure.ts";
import { type UiTree, validateCatalog } from "../../index.ts";
import { check } from "../case.ts";
import type { LifecycleFixtures } from "./overlays.ts";
import type { Styles, SuiteOptions } from "./page.ts";
import type { StateFixtures } from "./states.ts";

/** One part with an entry, as the page looks it up. */
interface Part {
  readonly name: string;
  /** The kind and the slot, whatever the variant: what an implementation draws or forgets. */
  readonly slot: string;
  readonly kind: string;
  readonly cls: string;
  readonly rest: StructureEntry;
  /** In the order in which a later state wins. */
  readonly states: readonly { readonly selector: string; readonly live: boolean; readonly words: StructureEntry }[];
}

/** What the page says about one drawn part. */
interface Drawn {
  /** Index into the parts. */
  readonly part: number;
  readonly hidden: boolean;
  /** False for `until-found`, and inside something that is not shown: there a part has no layout to compare. */
  readonly laidOut: boolean;
  /** Per state of the part, whether the structure sheet's selector for it matches. */
  readonly states: readonly boolean[];
  /** The properties a style prop or the implementation sets inline, which win over the table by design. */
  readonly own: readonly string[];
  readonly style: Readonly<Record<string, string>>;
  readonly parentDisplay: string;
}

/** Style prop names, by the property the case reads. */
const PROPERTIES = {
  display: "display",
  "flex-direction": "direction",
  position: "position",
  "min-width": "minWidth",
  "max-width": "maxWidth",
  "min-height": "minHeight",
  "max-height": "maxHeight",
  width: "width",
  height: "height",
  "flex-grow": "grow",
  "flex-basis": "basis",
};
type Property = keyof typeof PROPERTIES;
const box = (sides: readonly string[]) => sides.flatMap((side) => [`padding-${side}`, `border-${side}-width`]);
/** The recipe's padding and borders, below which a `border-box` size does not go. */
const FLOORS = { width: box(["left", "right"]), height: box(["top", "bottom"]) };
/** What the judging needs besides. */
const OTHERS = ["font-size", "float", ...FLOORS.width, ...FLOORS.height];

/** Runs in the page: reads every drawn part, and judges nothing. */
function readParts({
  parts,
  properties,
  others,
}: {
  parts: readonly Part[];
  properties: Record<string, string>;
  others: readonly string[];
}) {
  const host = document.querySelector("[data-lf-conformance]");
  const page = host?.shadowRoot ?? host;
  const parentDisplay = (element: Element) => {
    let parent = element.parentElement;
    while (parent && getComputedStyle(parent).display === "contents") parent = parent.parentElement;
    return parent ? getComputedStyle(parent).display : "";
  };
  const read = (element: HTMLElement, part: Part, index: number): Drawn => {
    const style = getComputedStyle(element);
    const names = Object.keys(properties);
    return {
      part: index,
      hidden: element.hasAttribute("hidden") && element.getAttribute("hidden")?.toLowerCase() !== "until-found",
      laidOut: style.display === "none" || (element.checkVisibility() && !element.hasAttribute("hidden")),
      states: part.states.map(({ selector }) => element.matches(selector)),
      own: names.filter(
        (name) => element.style.getPropertyValue(name) !== "" || element.classList.contains(`lf_r_${properties[name]}`),
      ),
      style: Object.fromEntries([...names, ...others].map((name) => [name, style.getPropertyValue(name)])),
      parentDisplay: parentDisplay(element),
    };
  };
  return {
    rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
    drawn: parts.flatMap((part, index) =>
      [...(page?.querySelectorAll<HTMLElement>(part.cls) ?? [])].map((element) => read(element, part, index)),
    ),
  };
}

const DISPLAYS = { row: "flex", column: "flex", grid: "grid", flow: "block", text: "inline" } as const;

/** The entry's `arrange` and `hug` against the display form. */
function arrangeDifference(words: StructureEntry, { own, style, parentDisplay }: Drawn): string | undefined {
  if (!words.arrange || own.includes("display")) return;
  const display = DISPLAYS[words.arrange];
  // A flex or grid parent, and a place out of the flow, turn `inline-*` into its block form.
  const blockified =
    /flex|grid/.test(parentDisplay) || /absolute|fixed/.test(style.position ?? "") || style.float !== "none";
  const hugs = words.hug === true && !blockified && display !== "inline";
  const wanted = hugs ? `inline-${display}` : blockified && display === "inline" ? "block" : display;
  const name = `"arrange" is ${words.arrange}${words.hug ? " with hug" : ""} in the catalog`;
  if (style.display !== wanted) return `${name}, display ${style.display} on the page`;
  if (display === "flex" && !own.includes("flex-direction") && style["flex-direction"] !== words.arrange)
    return `${name}, flex-direction ${style["flex-direction"]} on the page`;
  return undefined;
}

/** The entry's `cover`, `place` and `holds` against the position. */
function placeDifference(words: StructureEntry, { own, style }: Drawn): string | undefined {
  if (own.includes("position")) return;
  // Anything but `static` holds: an open modal dialog that holds computes to `absolute`.
  const [word, value, wanted] = words.cover
    ? ["cover", "true", /fixed/]
    : words.place
      ? ["place", words.place, words.place === "over" ? /absolute/ : /sticky/]
      : words.holds
        ? ["holds", "true", /relative|absolute|fixed|sticky/]
        : [];
  if (!wanted || wanted.test(style.position ?? "")) return;
  return `"${word}" is ${value} in the catalog, position ${style.position} on the page`;
}

const BOUNDS = ["min-width", "max-width", "min-height", "max-height"] as const;
/**
 * The entry's fixed sizes. A computed width or height is the used one, so it is compared only on a part nothing can
 * stretch or squeeze.
 */
function sizeDifferences(words: StructureEntry, { own, style }: Drawn, rem: number): string[] {
  const flexible = [...BOUNDS, "flex-grow", "flex-basis"] as const;
  const free = flexible.every(
    (property) => !words[PROPERTIES[property] as keyof StructureEntry] && !own.includes(property),
  );
  const rigid = free && (words.shrink === 0 || words.place === "over");
  const checked: readonly Property[] = rigid ? [...BOUNDS, "width", "height"] : BOUNDS;
  return checked.flatMap((property) => {
    const word = PROPERTIES[property] as keyof StructureEntry;
    const [, amount, unit] = /^([\d.]+)(px|rem|em)$/.exec(String(words[word])) ?? [];
    const found = style[property] ?? "";
    if (!amount || own.includes(property) || found === "auto") return [];
    const scale = unit === "px" ? 1 : unit === "rem" ? rem : Number.parseFloat(style["font-size"] ?? "");
    const sides = property === "width" || property === "height" ? FLOORS[property] : [];
    const floor = sides.reduce((sum, side) => sum + (Number.parseFloat(style[side] ?? "") || 0), 0);
    if (Math.abs(Number.parseFloat(found) - Math.max(Number(amount) * scale, floor)) <= 0.1) return [];
    return [`"${word}" is ${words[word]} in the catalog, ${found} on the page`];
  });
}

/**
 * One drawn part against its entry. Only facts that follow from the table alone are compared, so a font or a text
 * cannot change the answer.
 */
function partDifferences(part: Part, drawn: Drawn, rem: number): string[] {
  if (drawn.hidden)
    return drawn.style.display === "none" ? [] : [`a hidden part is shown, with display ${drawn.style.display}`];
  const states = part.states.filter((_, index) => drawn.states[index]);
  // Where the pointer rests is not the fixture's to say.
  if (!drawn.laidOut || states.some(({ live }) => live)) return [];
  const words = combineStates(
    part.rest,
    states.map((state) => state.words),
  );
  return [arrangeDifference(words, drawn), placeDifference(words, drawn), ...sizeDifferences(words, drawn, rem)].filter(
    (difference) => difference !== undefined,
  );
}

/** The kinds a tree draws: a node behind `when` may not be drawn, nor what is in it. */
function kindsOf(tree: unknown): string[] {
  const pending = [(tree as UiTree).root];
  for (const node of pending) pending.push(...(node.children ?? []).filter((child) => child.when === undefined));
  return pending.map((node) => node.kind);
}

type Fixtures = Pick<LifecycleFixtures, "overlays"> & {
  readonly states?: StateFixtures;
  readonly survival: { readonly tree: UiTree };
};

/** The case that holds a page to its catalog's `structure` table (spec §5, §13); none for a catalog without one. */
export function partCases(
  options: SuiteOptions & { readonly examples: readonly unknown[]; readonly fixtures: Fixtures },
  page: {
    open(page: Page): Promise<void>;
    mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
    settle(page: Page): Promise<void>;
  },
): Record<string, (page: Page, styles: Styles, rule: string) => Promise<void>> {
  const checked = validateCatalog(options.catalog);
  if (!checked.ok || !Object.keys(checked.value.structure ?? {}).length) return {};
  const order = Object.entries(stateSelectorsFor(checked.value.vocabulary));
  const parts: Part[] = resolveStructure(checked.value).map(({ kind, variant, slot, rest, states }) => {
    const [cls, root] = [slot, "root"].map((name) => `.${slotClass(kind, variant, name)}`) as [string, string];
    return {
      name: `${kind}.${variant}.${slot}`,
      slot: `${kind}.${slot}`,
      kind,
      cls,
      rest,
      states: order.flatMap(([state, condition]) => {
        const words = states[state];
        if (!words) return [];
        const live = state === "hover" || state === "active";
        // The sheet also answers a real pointer.
        const conditions = live ? [condition, `:${state}`] : [condition];
        const selectors = conditions.map((when) => selector("", cls, root, when, [], "", state === "alternate"));
        return [{ selector: selectors.join(","), live, words }];
      }),
    };
  });
  const { overlays = [], states = {}, survival } = options.fixtures;
  const fixtures = Object.entries(states);
  const trees = [...options.examples, survival.tree, ...fixtures.map(([, { tree }]) => tree)];
  const kinds = new Set([...trees, ...overlays.map(({ tree }) => tree)].flatMap(kindsOf));

  return {
    async parts_are_built_as_the_catalog_says(target, styles, rule) {
      // Structure does not depend on the theme.
      if (styles.theme.id !== options.themes[0]?.id || styles.theme.version !== options.themes[0].version) return;
      const differences = new Set<string>();
      const drawn = new Set<string>();
      const read = async () => {
        const found = await target.evaluate(readParts, { parts, properties: PROPERTIES, others: OTHERS });
        for (const element of found.drawn) {
          const part = parts[element.part] as Part;
          drawn.add(part.slot);
          for (const difference of partDifferences(part, element, found.rem))
            differences.add(`${part.name}: ${difference}`);
        }
      };
      for (const tree of trees) {
        await page.mount(target, tree, styles);
        await read();
      }
      // A part of a kind that was drawn, whose class was not seen: an open menu may hold it, or no one draws it.
      const missing = () => parts.filter((part) => kinds.has(part.kind) && !drawn.has(part.slot));
      const driven = [
        ...fixtures.flatMap(([, { tree, drive }]) => (drive ? [{ tree, drive }] : [])),
        ...overlays.map(({ tree, open }) => ({ tree, drive: open })),
      ];
      for (const { tree, drive } of driven) {
        const inside = new Set(kindsOf(tree));
        if (!missing().some((part) => inside.has(part.kind))) continue;
        await page.open(target);
        await page.mount(target, tree, styles);
        await drive(target);
        await page.settle(target);
        await read();
      }
      for (const slot of new Set(missing().map((part) => part.slot)))
        differences.add(`${slot}: no element carries its slot class in any example or fixture`);
      check(!differences.size, rule, "§5", [...differences]);
    },
  };
}

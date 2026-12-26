/**
 * Draws a host's trees under two versions of its structural CSS and compares every element: its box and all its
 * computed styles. Both versions are applied to one unchanged page, so a difference can only come from the sheets.
 *
 * bun proof/scripts/compare-structure.ts
 */
import type { UiTree } from "@arnilo/liveframe";
import { type Browser, chromium, type Page } from "playwright";
import { browserHost } from "../../src/__tests__/fixtures/conformance-browser-host.ts";

export interface Drawing {
  readonly name: string;
  readonly tree: UiTree;
  /** Puts the page in the state to compare, such as an open menu. */
  readonly drive?: ((page: Page) => Promise<void>) | undefined;
}
interface Identity {
  readonly id: string;
  readonly version: string;
}
export interface Styles {
  readonly theme: Identity;
  readonly designSystem: Identity;
}
export interface Subject {
  /** A page entry that calls `conformancePage` or `domConformancePage`. */
  readonly client: string;
  readonly query?: string;
  readonly drawings: readonly Drawing[];
  readonly styles: readonly Styles[];
  readonly before: string;
  readonly after: string;
}
/** One changed value: `box` for a rectangle, or a computed style property. */
export interface Difference {
  readonly property: string;
  readonly element: string;
  readonly before: string;
  readonly after: string;
}
export interface Found extends Difference {
  readonly where: string;
}

/** The library's state attributes, forced on every slot in turn, for states no drawing reaches. */
const FORCED = ["", "open", "data-selected", "data-disabled", "data-hovered"] as const;
export const WIDTHS = [1000, 600, 360] as const;
const TOLERANCE = 0.1;

/** Runs in the page. Synchronous, so no observer, timer or render can run between the two versions. */
function compareInPage({
  before,
  after,
  forced,
  tolerance,
}: {
  before: string;
  after: readonly string[];
  forced: readonly string[];
  tolerance: number;
}) {
  const sheet = document.getElementById("structure") as HTMLStyleElement;
  const elements = [...document.querySelectorAll<HTMLElement>("[data-lf-ds], [data-lf-ds] *")];
  const slots = elements.filter((element) => /\blf_\w+_\w+_/.test(element.getAttribute("class") ?? ""));
  const all = [...getComputedStyle(document.body)];
  // One version is read in full. Of many planted versions, only what the sheets write is read, and the boxes.
  const written = new Set([before, ...after].flatMap((css) => css.match(/[a-z-]+(?=:)/g) ?? []));
  const properties =
    after.length === 1
      ? all
      : all.filter((name) => [...written].some((word) => name === word || name.startsWith(`${word}-`)));
  const read = (css: string) => {
    sheet.textContent = css;
    return elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { box: [x, y, width, height], values: properties.map((property) => style.getPropertyValue(property)) };
    });
  };
  const found = after.map(() => [] as { property: string; element: string; before: string; after: string }[]);
  // A state rule depends on the kind, not on how many rows repeat it, so a long page is read as it stands.
  for (const attribute of elements.length > 150 ? forced.slice(0, 1) : forced) {
    const changed = attribute ? slots.filter((element) => !element.hasAttribute(attribute)) : [];
    for (const element of changed) element.setAttribute(attribute, "");
    const old = read(before);
    after.forEach((css, version) => {
      read(css).forEach((now, i) => {
        const was = old[i] as (typeof old)[number];
        const element = `${elements[i]?.tagName.toLowerCase()}.${(elements[i]?.getAttribute("class") ?? "").split(" ").join(".")}${attribute && `[${attribute}]`}`;
        if (now.box.some((side, j) => Math.abs(side - (was.box[j] as number)) > tolerance))
          found[version]?.push({ property: "box", element, before: was.box.join(" "), after: now.box.join(" ") });
        now.values.forEach((value, j) => {
          if (value !== was.values[j])
            found[version]?.push({
              property: properties[j] as string,
              element,
              before: was.values[j] as string,
              after: value,
            });
        });
      });
    });
    for (const element of changed) element.removeAttribute(attribute);
  }
  sheet.textContent = after[0] ?? before;
  return { elements: elements.length, found };
}

/** The sheet under test goes first in the document, as every host loads it. Motion would blur the reading. */
function prepare(css: string) {
  for (const own of document.querySelectorAll("style[data-lf-structure]")) own.remove();
  const sheet = Object.assign(document.createElement("style"), { id: "structure", textContent: css });
  const still = document.createElement("style");
  still.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}";
  document.head.prepend(sheet);
  document.head.append(still);
}

/** Each version of `after` against `before`: the differences of every drawing, theme pair and width. */
export async function compareSheets(
  browser: Browser,
  subject: Omit<Subject, "after"> & { readonly after: readonly string[] },
  widths: readonly number[] = WIDTHS,
  workers = 6,
) {
  const server = await browserHost(subject.client);
  const jobs = subject.drawings.flatMap((drawing) => subject.styles.map((styles) => ({ drawing, styles })));
  const found: Found[][] = subject.after.map(() => []);
  let elements = 0;
  const run = async () => {
    const page = await browser.newPage();
    page.setDefaultTimeout(20_000);
    try {
      let fresh = false;
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const { drawing, styles } = job;
        // A driven page keeps its focus, pointer and open menus, so the next drawing gets a new one.
        if (!fresh) {
          await page.goto(`${server.url.href}${subject.query ?? ""}`);
          await page.waitForFunction(() => window.liveframeConformance);
          await page.evaluate(prepare, subject.after[0] as string);
        }
        fresh = !drawing.drive;
        for (const width of widths) {
          await page.setViewportSize({ width, height: 800 });
          await page.evaluate(
            ({ tree, theme, designSystem }) =>
              window.liveframeConformance.mount(JSON.parse(tree), { theme, designSystem }),
            {
              tree: JSON.stringify(drawing.tree),
              theme: { ...styles.theme },
              designSystem: { ...styles.designSystem },
            },
          );
          if (width === widths[0]) await drawing.drive?.(page);
          const result = await page.evaluate(compareInPage, {
            before: subject.before,
            after: subject.after,
            // Every state at one width; the others add no state rule.
            forced: width === widths[0] ? FORCED : [""],
            tolerance: TOLERANCE,
          });
          if (result.elements < 2) throw new Error(`${drawing.name} drew nothing`);
          elements += result.elements;
          result.found.forEach((differences, version) => {
            for (const difference of differences)
              found[version]?.push({
                ...difference,
                where: `${drawing.name}, ${styles.designSystem.id}, ${width}px`,
              });
          });
        }
      }
    } finally {
      await page.close();
    }
  };
  try {
    const done = await Promise.allSettled(Array.from({ length: workers }, run));
    for (const worker of done) if (worker.status === "rejected") throw worker.reason;
  } finally {
    await server.stop(true);
  }
  return { elements, found };
}

/** Differences grouped by property, element and values, with how often each occurs and one place it does. */
export function summary(found: readonly Found[]): string[] {
  const groups = new Map<string, { count: number; where: string }>();
  for (const { property, element, before, after, where } of found) {
    const key = property === "box" ? `box ${element}` : `${property} ${element}: ${before} -> ${after}`;
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { count: 1, where: property === "box" ? `${where}: ${before} -> ${after}` : where });
  }
  return [...groups].map(([key, { count, where }]) => `${key} (${count}; ${where})`);
}

if (import.meta.main) {
  const { proofSubject } = await import("../tests/fixtures/structure-subject.ts");
  const browser = await chromium.launch();
  let failed = false;
  try {
    for (const [name, subject] of Object.entries({ proof: await proofSubject() })) {
      const start = performance.now();
      const { elements, found } = await compareSheets(browser, { ...subject, after: [subject.after] });
      const lines = summary(found[0] ?? []);
      console.log(
        `${name}: ${subject.drawings.length} drawings, ${subject.styles.length} design systems, ${WIDTHS.join("/")} px, ${elements} elements, ${lines.length} kinds of difference, ${((performance.now() - start) / 1000).toFixed(1)} s`,
      );
      for (const line of lines) console.log(`  ${line}`);
      failed ||= (found[0] ?? []).some(({ property }) => property === "box");
    }
  } finally {
    await browser.close();
  }
  if (failed) process.exitCode = 1;
}

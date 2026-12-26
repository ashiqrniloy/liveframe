import type { Page } from "playwright";
import { resolveDesign, type UiTree, validateCatalog } from "../../index.ts";
import { check } from "../case.ts";
import { pixels } from "../shared.ts";
import type { Styles, SuiteOptions } from "./page.ts";
import { rootClass } from "./structure.ts";

/** The four computed paddings of the first element with `className`; undefined when nothing carries it. */
const paddings = (page: Page, className: string) =>
  page.evaluate((className) => {
    const host = document.querySelector("[data-lf-conformance]");
    const element = (host?.shadowRoot ?? host)?.querySelector(`.${className}`);
    if (!element) return undefined;
    const style = getComputedStyle(element);
    return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].join(" ");
  }, className);

/**
 * The case that updates one of two style props that set the same side (spec §6.3, §13); none when the survival tree's
 * root does not take both or the catalog has fewer than two space names.
 */
export function styleUpdateCases(
  options: SuiteOptions & { readonly fixtures: { readonly survival: { readonly tree: UiTree } } },
  page: {
    open(page: Page): Promise<void>;
    mount(page: Page, tree: unknown, styles: Styles): Promise<void>;
  },
): Record<string, (page: Page, styles: Styles, rule: string) => Promise<void>> {
  const checked = validateCatalog(options.catalog);
  if (!checked.ok) return {};
  const catalog = checked.value;
  const { tree } = options.fixtures.survival;
  const definition = catalog.definitions.find(({ kind }) => kind === tree.root.kind);
  const { space } = catalog.vocabulary;
  const both = definition?.styleProps.includes("padding") && definition.styleProps.includes("paddingTop");
  if (!both || space.length < 2) return {};
  const registry = Object.fromEntries(
    options.designSystems.map((system) => [`${system.id}@${system.version}`, system]),
  );
  const className = rootClass(definition, tree.root);
  const others = Object.fromEntries(Object.entries(tree.root.style ?? {}).filter(([prop]) => !/^padding/.test(prop)));
  const padded = (revision: number, padding: string, paddingTop: string) => ({
    ...tree,
    revision,
    root: { ...tree.root, style: { ...others, padding, paddingTop } },
  });

  return {
    async a_style_update_draws_what_a_fresh_mount_draws(target, styles, rule) {
      const system = registry[`${styles.designSystem.id}@${styles.designSystem.version}`];
      check(system, rule, "§6.2", ["Missing design system"]);
      const { values } = resolveDesign(system, { catalog, registry });
      const rem = await target.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
      const length = (name: string) => pixels(`${values[name]?.value}${values[name]?.unit}`, rem, rem);
      const [first] = space as [string, ...string[]];
      const second = space.find((name) => length(name) !== length(first));
      if (second === undefined) return;

      const next = padded(tree.revision + 1, second, first);
      await page.mount(target, padded(tree.revision, first, first), styles);
      await page.mount(target, next, styles);
      const updated = await paddings(target, className);
      await page.open(target);
      await page.mount(target, next, styles);
      const fresh = await paddings(target, className);
      check(updated !== undefined && fresh !== undefined, rule, "§11", [
        `No element carries ${className}, the root slot class of the survival tree's root`,
      ]);
      check(updated === fresh, rule, "§6.3", [
        `Padding is ${updated} after an update of padding beside paddingTop, and ${fresh} on a fresh mount`,
      ]);
    },
  };
}

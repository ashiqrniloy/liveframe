import { expect, test } from "bun:test";
import { designSystemSuite } from "@arnilo/liveframe/conformance";
import { baseCss, designSystemCss, structureCss, themeCss } from "@arnilo/liveframe/css";
import { nestedRules } from "../css/scope.ts";
import type { Catalog, DesignSystem, Result, Theme } from "../index.ts";
import { structureCatalog } from "./fixtures/structure.ts";

const read = (name: string) => Bun.file(new URL(`./fixtures/proof/${name}.json`, import.meta.url)).json();
const catalog: Catalog = await read("catalog");
const corpusSlotCatalog: Catalog = await Bun.file(
  new URL("../../conformance/corpus/common/slot-catalog.json", import.meta.url),
).json();
// The proof catalog with the corpus slot kind, so the proof systems install against it.
const slotCatalog: Catalog = {
  ...catalog,
  definitions: [...catalog.definitions, ...corpusSlotCatalog.definitions.filter((definition) => definition.slot)],
};
const themes: Theme[] = await Promise.all([read("certified.theme"), read("rack.theme")]);
const systems: DesignSystem[] = await Promise.all([read("certified.design-system"), read("rack.design-system")]);
function css(result: Result<string>) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
function projection(nested?: boolean) {
  const options = nested === undefined ? {} : { nested };
  return [
    css(baseCss(catalog, options)),
    ...themes.flatMap((theme, i) => [
      css(themeCss(theme, catalog)),
      css(designSystemCss(systems[i] as DesignSystem, { catalog, registry: {}, ...options })),
    ]),
  ].join("\n");
}

test("sibling_output_is_byte_identical_without_isolation", () => {
  // The digest of the proof projection at 74a2e2f, before the nested option existed.
  const digest = (text: string) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
  expect(digest(projection())).toBe("e6b48bf4e05297fabb785f14cdfc239e4a42604cc313eb0e1276d33bdf90ec07");
  expect(projection(false)).toBe(projection());
});

test("nested_projection_scopes_every_descendant_rule_and_only_those", () => {
  const nested = projection(true);
  // A fixed point: no descendant rule is left for the builder, and the root rules are kept as they were.
  expect(nestedRules(nested)).toBe(nested);
  expect(nested).toContain(':where([data-lf-ds="rack@1.0.0"]){--lf-v-bp_md:720px');
  expect(nested).toContain(":where([data-lf-ds]){--lf-alpha:initial;--lf-motion:initial}");
  expect(nested).toContain("@scope ([data-lf-ds]) to ([data-lf-ds]){*{box-sizing:border-box;margin:0;border:0 solid}}");
  expect(nested).toContain('@scope ([data-lf-ds="rack@1.0.0"]) to ([data-lf-ds]){.lf_dialog_default_backdrop{');
  expect(nested).not.toMatch(/(?:^|[},])\s*:where\(\[data-lf-[^)]*\]\) /m);
});

test("nested_structure_scopes_state_rules_and_leaves_rest_rules", () => {
  const catalog = structureCatalog({
    "box.*.root.rest": { arrange: "row" },
    "box.*.a.open": { width: "1px" },
    "box.*.a.hover": { width: "2px" },
  });
  const plain = css(structureCss(catalog)).split("\n");
  const nested = css(structureCss(catalog, { nested: true })).split("\n");
  expect(nested).toHaveLength(plain.length);
  for (const [i, rule] of nested.entries()) {
    const state = /\{width:[12]px\}/.test(rule);
    // A scoped rest rule would win over app CSS by proximity; only a state rule can cross a nested root.
    expect(rule.includes("@scope ([data-lf-ds]) to ([data-lf-ds])")).toBe(state);
    if (!state) expect(rule).toBe(plain[i] as string);
  }
});

test("scope_builder_splits_root_and_descendant_items_and_leaves_keyframes", () => {
  expect(nestedRules(":where([a]),:where([a]) *{x:1}")).toBe(":where([a]){x:1}@scope ([a]) to ([data-lf-ds]){*{x:1}}");
  expect(nestedRules("@media (m){:where([a]) .b:is(.c,.d){x:1}}\n@keyframes k{0%{x:0}}")).toBe(
    "@media (m){@scope ([a]) to ([data-lf-ds]){.b:is(.c,.d){x:1}}}\n@keyframes k{0%{x:0}}",
  );
  // A version may hold any text: quoted parentheses, braces and commas stay inside the root.
  const root = '[data-lf-ds="s@1.0)\\"{,"]';
  expect(nestedRules(`:where(${root}) .a,:where(${root}) .b{x:1}`)).toBe(
    `@scope (${root}) to ([data-lf-ds]){.a,.b{x:1}}`,
  );
  expect(nestedRules(":where([p]) :not(.q){&.r{x:1}}")).toBe("@scope ([p]) to ([data-lf-ds]){:not(.q){&.r{x:1}}}");
});

test("nested_isolation_rule_runs_only_for_a_catalog_with_a_slot_kind", async () => {
  expect(designSystemSuite({ themes, designSystems: systems, catalog }).map((c) => c.name)).not.toContain(
    "nested_projection_isolates",
  );
  // The slot kind needs a rest recipe like any kind; an empty one draws a plain box.
  const designSystems = systems.map((system) => ({
    ...system,
    recipes: { ...system.recipes, "region.default.root.rest": {} },
  }));
  const nested = designSystemSuite({ themes, designSystems, catalog: slotCatalog }).find(
    (c) => c.name === "nested_projection_isolates",
  );
  expect(nested).toBeDefined();
  await nested?.run();
});

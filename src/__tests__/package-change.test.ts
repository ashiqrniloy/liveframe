import { expect, test } from "bun:test";
import type { Capabilities } from "../formats/capabilities.ts";
import type { WidgetPackage } from "../formats/package.ts";
import { canonicalJson, classifyPackageChange, type PackageChange } from "../pack/index.ts";

const corpus = new URL("../../conformance/corpus/", import.meta.url);
const base = (await Bun.file(new URL("package-change/docs/unchanged.prev.json", corpus)).json()) as WidgetPackage;
const capabilities = (await Bun.file(
  new URL("common/package-change-capabilities.json", corpus),
).json()) as Capabilities;
type Manifest = WidgetPackage["manifest"];

const upgrade = (manifest: Partial<Manifest>, body: Partial<WidgetPackage> = {}): WidgetPackage => ({
  ...base,
  ...body,
  manifest: { ...base.manifest, version: "2.0.0", ...manifest },
});

function classify(next: WidgetPackage, prev: WidgetPackage = base, caps: Capabilities = capabilities): PackageChange {
  const result = classifyPackageChange(prev, next, caps);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

test("every_added_action_and_source_is_reported", () => {
  let seed = 7;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const actionNames = Array.from({ length: 12 }, (_, i) => `act.a${i}`);
  const sourceNames = Array.from({ length: 6 }, (_, i) => `src.s${i}`);
  const args = { type: "object", properties: {}, required: [], additionalProperties: false } as const;
  const caps: Capabilities = {
    format: "liveframe-capabilities/1",
    actions: Object.fromEntries(
      actionNames.map((name, i) => [
        name,
        { description: name, args, confirm: i % 3 === 0, irreversible: i % 4 === 0 },
      ]),
    ),
    sources: Object.fromEntries(sourceNames.map((name) => [name, { description: name, params: args, result: args }])),
  };
  const pick = <T>(from: readonly T[]) => from.filter(() => random(2) === 0);
  const sources = () =>
    Object.fromEntries(
      pick(Array.from({ length: 10 }, (_, i) => `alias${i}`)).map((alias) => [
        alias,
        { source: sourceNames[random(sourceNames.length)] as string, params: random(2) ? {} : { n: random(3) } },
      ]),
    );
  for (let run = 0; run < 300; run++) {
    const prev = upgrade({ actions: pick(actionNames), sources: sources() });
    const next = upgrade({ actions: pick(actionNames), sources: sources(), version: "3.0.0" });
    const { privilege } = classify(next, prev, caps);
    const added = new Set(privilege.actionsAdded.map((action) => action.name));
    for (const name of next.manifest.actions) {
      if (prev.manifest.actions.includes(name)) continue;
      expect(added.has(name)).toBe(true);
      const declared = caps.actions[name];
      expect(privilege.actionsAdded.find((action) => action.name === name)).toEqual({
        name,
        confirm: declared?.confirm === true,
        irreversible: declared?.irreversible === true,
      });
    }
    expect(added.size).toBe(next.manifest.actions.filter((name) => !prev.manifest.actions.includes(name)).length);
    const addedAliases = new Set(privilege.sourcesAdded.map((source) => source.alias));
    for (const alias of Object.keys(next.manifest.sources))
      expect(addedAliases.has(alias)).toBe(!Object.hasOwn(prev.manifest.sources, alias));
    for (const { alias, before, after, paramsChanged } of privilege.sourcesRebound) {
      expect(prev.manifest.sources[alias]?.source).toBe(before);
      expect(next.manifest.sources[alias]?.source).toBe(after);
      expect(before !== after || paramsChanged).toBe(true);
    }
  }
});

test("added_irreversible_action_carries_its_flags", () => {
  const { privilege } = classify(upgrade({ actions: ["records.read", "records.archive", "records.delete"] }));
  expect(privilege.actionsAdded).toEqual([{ name: "records.delete", confirm: true, irreversible: true }]);
  expect(privilege.actionsRemoved).toEqual([]);
});

test("rebound_source_alias_is_a_privilege_change", () => {
  const rebound = classify(upgrade({ sources: { rows: { source: "rows.search", params: { query: "x" } } } }));
  expect(rebound.privilege.sourcesRebound).toEqual([
    { alias: "rows", before: "rows.list", after: "rows.search", paramsChanged: true },
  ]);
  const reparam = classify(upgrade({ sources: { rows: { source: "rows.list", params: { limit: 5 } } } }));
  expect(reparam.privilege.sourcesRebound).toEqual([
    { alias: "rows", before: "rows.list", after: "rows.list", paramsChanged: true },
  ]);
  expect(classify(upgrade({})).privilege.sourcesRebound).toEqual([]);
});

test("narrowed_params_schema_is_breaking_and_widened_is_compatible", () => {
  const title = (maxLength: number) => ({
    type: "object" as const,
    properties: { title: { type: "string" as const, maxLength } },
    required: ["title"],
    additionalProperties: false as const,
  });
  expect(classify(upgrade({ params: title(40) })).contract.params).toEqual({
    level: "breaking",
    reasons: ["params.title maxLength changed"],
  });
  expect(classify(upgrade({ params: title(200) })).contract.params).toEqual({
    level: "compatible",
    reasons: ["params.title maxLength changed"],
  });
  // A change the comparison has no rule for (a description) is still a change, never `none`.
  const described = {
    ...title(80),
    properties: { title: { type: "string" as const, maxLength: 80, description: "x" } },
  };
  expect(classify(upgrade({ params: described })).contract.params.level).toBe("compatible");
  expect(classify(upgrade({})).contract.params).toEqual({ level: "none", reasons: [] });
});

test("state_break_reports_whether_migrate_state_is_declared", () => {
  const state = {
    type: "object" as const,
    properties: { query: { type: "string" as const, maxLength: 16 } },
    required: [],
    additionalProperties: false as const,
  };
  const absent = classify(upgrade({ state, initialState: {} })).contract.state;
  expect(absent.level).toBe("breaking");
  expect(absent.migrateState).toBe("absent");
  const declared = classify(
    upgrade({ state, initialState: {}, migrateState: { query: { $path: "previous.filter" } } }),
  );
  expect(declared.contract.state.migrateState).toBe("declared");
  expect(declared.contract.state.reasons).toContain("state prop filter removed");
});

test("removed_export_is_a_breaking_contract_change", () => {
  const { contract } = classify(upgrade({ exports: ["Board", "Cell"] }), upgrade({ exports: ["Board", "Row"] }));
  expect(contract.exports).toEqual({ added: ["Cell"], removed: ["Row"] });
});

test("navigate_opt_in_and_url_state_changes_are_reported", () => {
  const prev = upgrade({ urlState: ["filter", "page"] });
  const change = classify(upgrade({ navigate: true, urlState: ["filter"] }), prev);
  expect(change.privilege.navigate).toBe("added");
  expect(change.contract.urlState).toEqual({ added: [], removed: ["page"] });
  expect(classify(prev, upgrade({ navigate: true })).privilege.navigate).toBe("removed");
});

test("copy_only_change_reports_content_and_no_privilege_or_contract_delta", () => {
  const change = classify(
    upgrade(
      { description: "Grouped.", meta: { secret: "never-in-report" } },
      {
        code: "export default () => null; // v2",
        scenarios: [{ ...(base.scenarios[0] as WidgetPackage["scenarios"][number]), name: "two" }],
      },
    ),
  );
  expect(change.content).toEqual({
    code: true,
    scenarios: true,
    description: true,
    meta: true,
    initialState: false,
    initialLocal: false,
  });
  expect({ ...change, content: undefined }).toEqual({ ...classify(upgrade({})), content: undefined });
  expect(canonicalJson(change)).not.toContain("never-in-report");
});

test("report_is_byte_identical_for_equal_inputs", () => {
  const next = upgrade({ actions: ["records.delete", "records.read"], urlState: ["page", "filter"] });
  const reordered = upgrade({ actions: ["records.read", "records.delete"], urlState: ["filter", "page"] });
  expect(canonicalJson(classify(next))).toBe(canonicalJson(classify(structuredClone(next))));
  expect(canonicalJson(classify(reordered).privilege)).toBe(canonicalJson(classify(next).privilege));
});

test("package_change_corpus_matches", async () => {
  const { checkCase, loadCases } = await import("./corpus-cases.ts");
  const cases = (await loadCases()).filter((c) => c.format === "package-change");
  expect(cases.length).toBeGreaterThanOrEqual(10);
  for (const corpusCase of cases) checkCase(corpusCase);
});

test("packages_with_different_ids_are_rejected", () => {
  const result = classifyPackageChange(base, upgrade({ id: "other", catalogId: "other.ui@1" }), capabilities);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.errors.map(({ kind, pointer }) => ({ kind, pointer }))).toEqual([
    { kind: "invalid-document", pointer: "/manifest/id" },
    { kind: "invalid-document", pointer: "/manifest/catalogId" },
  ]);
  const undeclared = classifyPackageChange(
    base,
    upgrade({ actions: ["records.purge"], sources: { "a/b": { source: "rows.export", params: {} } } }),
    capabilities,
  );
  expect(undeclared.ok ? [] : undeclared.errors.map(({ kind, pointer }) => ({ kind, pointer }))).toEqual([
    { kind: "undeclared-action", pointer: "/manifest/actions/0" },
    { kind: "unknown-name", pointer: "/manifest/sources/a~1b/source" },
  ]);
});

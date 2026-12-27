// 0.6.x compares the checkout against the 0.6.0 baselines through the additive-only 0.6.1 registers.
// The earlier baselines and registers remain as release history, checked baseline to baseline.
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import baseline030Json from "../../scripts/release/api/0.3.0.json" with { type: "json" };
import baselineJson from "../../scripts/release/api/0.4.0.json" with { type: "json" };
import a2uiBaselineJson from "../../scripts/release/api/0.4.0-a2ui.json" with { type: "json" };
import runnerBaselineJson from "../../scripts/release/api/0.4.0-runner-quickjs.json" with { type: "json" };
import starterBaselineJson from "../../scripts/release/api/0.4.0-starter.json" with { type: "json" };
import baseline041Json from "../../scripts/release/api/0.4.1.json" with { type: "json" };
import a2uiBaseline041Json from "../../scripts/release/api/0.4.1-a2ui.json" with { type: "json" };
import runnerBaseline041Json from "../../scripts/release/api/0.4.1-runner-quickjs.json" with { type: "json" };
import starterBaseline041Json from "../../scripts/release/api/0.4.1-starter.json" with { type: "json" };
import baseline050Json from "../../scripts/release/api/0.5.0.json" with { type: "json" };
import a2uiBaseline050Json from "../../scripts/release/api/0.5.0-a2ui.json" with { type: "json" };
import runnerBaseline050Json from "../../scripts/release/api/0.5.0-runner-quickjs.json" with { type: "json" };
import starterBaseline050Json from "../../scripts/release/api/0.5.0-starter.json" with { type: "json" };
import baseline060Json from "../../scripts/release/api/0.6.0.json" with { type: "json" };
import a2uiBaseline060Json from "../../scripts/release/api/0.6.0-a2ui.json" with { type: "json" };
import runnerBaseline060Json from "../../scripts/release/api/0.6.0-runner-quickjs.json" with { type: "json" };
import starterBaseline060Json from "../../scripts/release/api/0.6.0-starter.json" with { type: "json" };
import register030Json from "../../scripts/release/api/register-0.3.0.json" with { type: "json" };
import registerJson from "../../scripts/release/api/register-0.3.1.json" with { type: "json" };
import register040Json from "../../scripts/release/api/register-0.4.0.json" with { type: "json" };
import register041Json from "../../scripts/release/api/register-0.4.1.json" with { type: "json" };
import starterRegister041Json from "../../scripts/release/api/register-0.4.1-starter.json" with { type: "json" };
import register050Json from "../../scripts/release/api/register-0.5.0.json" with { type: "json" };
import a2uiRegister050Json from "../../scripts/release/api/register-0.5.0-a2ui.json" with { type: "json" };
import runnerRegister050Json from "../../scripts/release/api/register-0.5.0-runner-quickjs.json" with { type: "json" };
import starterRegister050Json from "../../scripts/release/api/register-0.5.0-starter.json" with { type: "json" };
import register060Json from "../../scripts/release/api/register-0.6.0.json" with { type: "json" };
import a2uiRegister060Json from "../../scripts/release/api/register-0.6.0-a2ui.json" with { type: "json" };
import runnerRegister060Json from "../../scripts/release/api/register-0.6.0-runner-quickjs.json" with { type: "json" };
import starterRegister060Json from "../../scripts/release/api/register-0.6.0-starter.json" with { type: "json" };
import register061Json from "../../scripts/release/api/register-0.6.1.json" with { type: "json" };
import a2uiRegister061Json from "../../scripts/release/api/register-0.6.1-a2ui.json" with { type: "json" };
import runnerRegister061Json from "../../scripts/release/api/register-0.6.1-runner-quickjs.json" with { type: "json" };
import starterRegister061Json from "../../scripts/release/api/register-0.6.1-starter.json" with { type: "json" };
import {
  type ApiSurface,
  compareApiSurface,
  type RegisterEntry,
  readApiSurface,
} from "../../scripts/release/api-surface.ts";

const root = resolve(import.meta.dir, "../..");
const baseline = baselineJson as unknown as ApiSurface;
const register = registerJson as unknown as readonly RegisterEntry[];
const register030 = register030Json as unknown as readonly RegisterEntry[];
const register040 = register040Json as unknown as readonly RegisterEntry[];
const register041 = register041Json as readonly RegisterEntry[];
const starterRegister041 = starterRegister041Json as readonly RegisterEntry[];
const baseline041 = baseline041Json as unknown as ApiSurface;
const register050 = register050Json as unknown as readonly RegisterEntry[];
const starterRegister050 = starterRegister050Json as unknown as readonly RegisterEntry[];
const runnerRegister050 = runnerRegister050Json as unknown as readonly RegisterEntry[];
const a2uiRegister050 = a2uiRegister050Json as unknown as readonly RegisterEntry[];
const registers050 = [...register050, ...starterRegister050, ...runnerRegister050, ...a2uiRegister050];
const baseline050 = baseline050Json as unknown as ApiSurface;
const register060 = register060Json as unknown as readonly RegisterEntry[];
const starterRegister060 = starterRegister060Json as unknown as readonly RegisterEntry[];
const runnerRegister060 = runnerRegister060Json as unknown as readonly RegisterEntry[];
const a2uiRegister060 = a2uiRegister060Json as unknown as readonly RegisterEntry[];
const register061 = register061Json as unknown as readonly RegisterEntry[];
const starterRegister061 = starterRegister061Json as unknown as readonly RegisterEntry[];
const runnerRegister061 = runnerRegister061Json as unknown as readonly RegisterEntry[];
const a2uiRegister061 = a2uiRegister061Json as unknown as readonly RegisterEntry[];
const migration050 = await Bun.file(resolve(root, "docs/migration-0.5.md")).text();
const migrationGuides = await Promise.all(
  ["migration-0.3.md", "migration-0.4.md"].map((name) => Bun.file(resolve(root, "docs", name)).text()),
);
const releaseMigration = migrationGuides.join("\n");

/** Layers the 0.4.0 register over the 0.3.1 patch register to verify the recorded changes between release baselines. */
function combineRegisters(patch: readonly RegisterEntry[], minor: readonly RegisterEntry[]): readonly RegisterEntry[] {
  const merged = new Map<string, RegisterEntry>();
  for (const entry of patch) merged.set(`${entry.subpath}\0${entry.name}`, entry);
  for (const entry of minor) merged.set(`${entry.subpath}\0${entry.name}`, entry);
  return [...merged.values()];
}

const fixture: ApiSurface = {
  exports: {
    ".": {
      states: 'states: readonly [ "rest", "hover" ]',
      validateCatalog: "export declare function validateCatalog(doc: unknown): Result<Catalog>;",
    },
    "./react": {
      createRenderer: "export declare function createRenderer(): { Surface: (props: SurfaceProps) => Element };",
    },
  },
  schemas: {
    "schemas/design-system.json": "aaa111",
    "schemas/ui-tree.json": "bbb222",
  },
  corpus: {
    "conformance/corpus/ui-tree/valid.json": "ccc333",
  },
  hash: {
    "conformance/hash/numbers.json": "ddd444",
  },
  patch: {
    "conformance/patch/diff.json": "eee555",
  },
};

test("baseline_0_3_0_matches_the_checkout_through_the_0_3_1_register", () => {
  // Historical acceptance maps use this test name to verify the 0.3.0 to 0.4.0 transition.
  const previous = baseline030Json as unknown as ApiSurface;
  expect(compareApiSurface(previous, baseline, combineRegisters(register, register040), releaseMigration)).toEqual([]);
});

test("baseline_0_4_0_matches_the_checkout_through_the_0_4_1_register", () => {
  // Historical acceptance maps use this test name; it now verifies the 0.4.0 to 0.4.1 transition between baselines.
  expect(baseline.generatedFrom).toContain("v0.4.0");
  expect(compareApiSurface(baseline, baseline041, register041)).toEqual([]);
});

test("register_0_4_1_holds_only_additive_entries", () => {
  for (const entry of [...register041, ...starterRegister041]) {
    expect(entry.change === "added" || entry.change === "widened").toBe(true);
  }
});

test("baseline_0_4_0_matches_the_companion_packages", () => {
  for (const [json, json041, entries] of [
    [runnerBaselineJson, runnerBaseline041Json, []],
    [starterBaselineJson, starterBaseline041Json, starterRegister041],
  ] as const) {
    const baseline = json as unknown as ApiSurface;
    expect(baseline.generatedFrom).toContain("v0.4.0");
    expect(compareApiSurface(baseline, json041 as unknown as ApiSurface, entries)).toEqual([]);
  }
});

test("a2ui_baseline_0_4_0_matches_the_checkout", () => {
  const baseline = a2uiBaselineJson as unknown as ApiSurface;
  expect(baseline.generatedFrom).toContain("v0.4.0");
  expect(compareApiSurface(baseline, a2uiBaseline041Json as unknown as ApiSurface, [])).toEqual([]);
});

test("baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register", () => {
  // Historical acceptance maps use this test name; it now verifies the 0.4.1 to 0.5.0 transition between baselines.
  expect(baseline041.generatedFrom).toContain("v0.4.1");
  expect(compareApiSurface(baseline041, baseline050, register050, migration050)).toEqual([]);
});

test("baseline_0_4_1_matches_the_companion_packages_through_the_0_5_0_registers", () => {
  // Historical acceptance maps use this test name; it now verifies the companions' 0.4.1 to 0.5.0 transition.
  for (const [json041, json050, entries] of [
    [runnerBaseline041Json, runnerBaseline050Json, runnerRegister050],
    [starterBaseline041Json, starterBaseline050Json, starterRegister050],
    [a2uiBaseline041Json, a2uiBaseline050Json, a2uiRegister050],
  ] as const) {
    const baseline = json041 as unknown as ApiSurface;
    expect(baseline.generatedFrom).toContain("v0.4.1");
    expect(compareApiSurface(baseline, json050 as unknown as ApiSurface, entries, migration050)).toEqual([]);
  }
});

/** Each package's 0.5.0 to 0.6.0 transition between baselines through its 0.6.0 register. */
function matches050To060(json050: unknown, json060: unknown, entries: readonly RegisterEntry[]): void {
  const baseline = json050 as ApiSurface;
  expect(baseline.generatedFrom).toContain("v0.5.0");
  expect(compareApiSurface(baseline, json060 as ApiSurface, entries)).toEqual([]);
}

test("baseline_0_5_0_matches_the_checkout_through_the_0_6_0_register", () =>
  matches050To060(baseline050Json, baseline060Json, register060));

test("baseline_0_5_0_matches_the_checkout_through_the_0_6_0_register_runner_quickjs", () =>
  matches050To060(runnerBaseline050Json, runnerBaseline060Json, runnerRegister060));

test("baseline_0_5_0_matches_the_checkout_through_the_0_6_0_register_starter", () =>
  matches050To060(starterBaseline050Json, starterBaseline060Json, starterRegister060));

test("baseline_0_5_0_matches_the_checkout_through_the_0_6_0_register_a2ui", () =>
  matches050To060(a2uiBaseline050Json, a2uiBaseline060Json, a2uiRegister060));

test("register_0_6_0_holds_only_additive_entries", () => {
  for (const entry of [...register060, ...starterRegister060, ...runnerRegister060, ...a2uiRegister060]) {
    expect(entry.change === "added" || entry.change === "widened").toBe(true);
  }
});

/** Each package's checkout against its 0.6.0 baseline through its 0.6.1 register. */
async function matches060(dir: string, json: unknown, entries: readonly RegisterEntry[]): Promise<void> {
  const baseline = json as ApiSurface;
  expect(baseline.generatedFrom).toContain("v0.6.0");
  expect(compareApiSurface(baseline, await readApiSurface(resolve(root, dir)), entries)).toEqual([]);
}

test(
  "baseline_0_6_0_matches_the_checkout_through_the_0_6_1_register",
  () => matches060(".", baseline060Json, register061),
  20_000,
);

test(
  "baseline_0_6_0_matches_the_checkout_through_the_0_6_1_register_runner_quickjs",
  () => matches060("packages/runner-quickjs", runnerBaseline060Json, runnerRegister061),
  20_000,
);

test(
  "baseline_0_6_0_matches_the_checkout_through_the_0_6_1_register_starter",
  () => matches060("packages/starter", starterBaseline060Json, starterRegister061),
  20_000,
);

test(
  "baseline_0_6_0_matches_the_checkout_through_the_0_6_1_register_a2ui",
  () => matches060("packages/a2ui", a2uiBaseline060Json, a2uiRegister061),
  20_000,
);

test("register_0_6_1_holds_only_additive_entries", () => {
  for (const entry of [...register061, ...starterRegister061, ...runnerRegister061, ...a2uiRegister061]) {
    expect(entry.change === "added" || entry.change === "widened").toBe(true);
  }
});

test("register_0_5_0_break_needs_a_migration_0_5_heading", () => {
  const entry: RegisterEntry = {
    subpath: ".",
    name: "validateCatalog",
    change: "removed",
    reason: "fixture removal",
    hostAction: "use the replacement",
    task: "043 T1",
    migration: "No such 0.5 heading",
  };
  const current: ApiSurface = {
    ...fixture,
    exports: { ...fixture.exports, ".": { states: fixture.exports["."]?.states as string } },
  };
  expect(compareApiSurface(fixture, current, [entry], migration050)).toEqual([
    "Migration heading not found: . validateCatalog (No such 0.5 heading)",
  ]);
});

test("removed_export_fails", () => {
  const current: ApiSurface = {
    ...fixture,
    exports: {
      ...fixture.exports,
      ".": { states: 'states: readonly [ "rest", "hover" ]' },
    },
  };
  expect(compareApiSurface(fixture, current, [])).toEqual(["Removed export: . validateCatalog"]);
});

test("changed_declaration_without_entry_fails", () => {
  const current: ApiSurface = {
    ...fixture,
    exports: {
      ...fixture.exports,
      ".": {
        ...fixture.exports["."],
        states: 'states: readonly [ "rest", "hover", "pending" ]',
      },
    },
  };
  expect(compareApiSurface(fixture, current, [])).toEqual(["Declaration changed without a register entry: . states"]);
  expect(
    compareApiSurface(fixture, current, [
      {
        subpath: ".",
        name: "states",
        change: "widened",
        reason: "adds pending",
        hostAction: "none",
        task: 8,
      },
    ]),
  ).toEqual([]);
});

test("stale_register_entry_fails", () => {
  expect(
    compareApiSurface(fixture, fixture, [
      {
        subpath: ".",
        name: "states",
        change: "widened",
        reason: "adds pending",
        hostAction: "none",
        task: 8,
      },
    ]),
  ).toEqual(["Stale register entry (declaration did not change): . states"]);

  expect(
    compareApiSurface(fixture, fixture, [
      {
        subpath: ".",
        name: "bindSources",
        change: "added",
        reason: "new helper",
        hostAction: "none",
        task: 5,
      },
    ]),
  ).toEqual(["Stale register entry (target not found or unchanged): . bindSources"]);

  expect(
    compareApiSurface(
      fixture,
      {
        ...fixture,
        schemas: { ...fixture.schemas, "schemas/design-system.json": "changed" },
      },
      [],
    ),
  ).toEqual(["Schema changed without a register entry: schemas/design-system.json"]);
});

test("changed_corpus_file_fails", () => {
  const changedCorpus: ApiSurface = {
    ...fixture,
    corpus: { "conformance/corpus/ui-tree/valid.json": "tampered" },
  };
  expect(compareApiSurface(fixture, changedCorpus, [])).toEqual([
    "Changed corpus file: conformance/corpus/ui-tree/valid.json",
  ]);

  const changedHash: ApiSurface = {
    ...fixture,
    hash: { "conformance/hash/numbers.json": "tampered" },
  };
  expect(compareApiSurface(fixture, changedHash, [])).toEqual(["Changed hash file: conformance/hash/numbers.json"]);

  const changedPatch: ApiSurface = {
    ...fixture,
    patch: { "conformance/patch/diff.json": "tampered" },
  };
  expect(compareApiSurface(fixture, changedPatch, [])).toEqual(["Changed patch file: conformance/patch/diff.json"]);
});

test("deferred_entry_with_shipped_change_fails", () => {
  const deferredExisting: RegisterEntry = {
    subpath: ".",
    name: "states",
    change: "deferred",
    reason: "moved to 0.3.0",
    hostAction: "none",
    task: 8,
  };
  // Unchanged declaration with a deferred entry is allowed.
  expect(compareApiSurface(fixture, fixture, [deferredExisting])).toEqual([]);

  // Changed declaration with a deferred entry fails.
  const changedExisting: ApiSurface = {
    ...fixture,
    exports: {
      ...fixture.exports,
      ".": { ...fixture.exports["."], states: 'states: readonly [ "rest" ]' },
    },
  };
  expect(compareApiSurface(fixture, changedExisting, [deferredExisting])).toEqual([
    "Deferred register entry shipped a declaration change: . states (task 8)",
  ]);

  // Added export with a deferred entry fails if it actually shipped.
  const deferredNew: RegisterEntry = {
    subpath: ".",
    name: "nodeRef",
    change: "deferred",
    reason: "moved to 0.3.0",
    hostAction: "none",
    task: 10,
  };
  expect(compareApiSurface(fixture, fixture, [deferredNew])).toEqual([]);
  const shippedNew: ApiSurface = {
    ...fixture,
    exports: {
      ...fixture.exports,
      ".": { ...fixture.exports["."], nodeRef: "export declare function nodeRef(): LanguageSchema;" },
    },
  };
  expect(compareApiSurface(fixture, shippedNew, [deferredNew])).toEqual([
    "Deferred register entry shipped a new export: . nodeRef (task 10)",
  ]);
});

test("register_host_actions_appear_in_adopter_notes", async () => {
  const adopters = await Bun.file(resolve(root, "docs/migration-0.3.md")).text();
  for (const entry of register030) {
    expect(adopters).toContain(entry.hostAction);
  }
  const adopters04 = await Bun.file(resolve(root, "docs/adopters-0.4.md")).text();
  for (const entry of [...register041, ...starterRegister041]) {
    if (entry.hostAction !== "None.") expect(adopters04).toContain(entry.hostAction);
  }
  const adopters05 = await Bun.file(resolve(root, "docs/adopters-0.5.md")).text();
  for (const entry of registers050) {
    if (entry.hostAction !== "None.") expect(adopters05).toContain(entry.hostAction);
  }
  const adopters06 = await Bun.file(resolve(root, "docs/adopters-0.6.md")).text();
  for (const entry of [...register060, ...starterRegister060, ...runnerRegister060, ...a2uiRegister060]) {
    if (entry.hostAction !== "None.") expect(adopters06).toContain(entry.hostAction);
  }
});

const breaking: RegisterEntry = {
  subpath: ".",
  name: "validateCatalog",
  change: "removed",
  reason: "fixture removal",
  hostAction: "use the replacement",
  task: "026 T1",
  migration: "Removed validator",
};
const migration = "# Migrating\n\n## Breaking changes\n\n### Removed validator\n";
const removed: ApiSurface = {
  ...fixture,
  exports: { ...fixture.exports, ".": { states: fixture.exports["."]?.states as string } },
};

test("register_break_without_migration_heading_fails", () => {
  const { migration: _, ...withoutMigration } = breaking;
  expect(compareApiSurface(fixture, removed, [withoutMigration], migration).join("\n")).toContain(
    "Migration heading not found",
  );
  for (const heading of ["", "   ", "Unknown heading"]) {
    expect(compareApiSurface(fixture, removed, [{ ...breaking, migration: heading }], migration).join("\n")).toContain(
      "Migration heading not found",
    );
  }
  expect(compareApiSurface(fixture, removed, [breaking], `Example: ${breaking.migration}`)).not.toEqual([]);
  expect(compareApiSurface(fixture, removed, [breaking], `\`\`\`md\n${migration}\`\`\`\n`)).not.toEqual([]);
  expect(compareApiSurface(fixture, removed, [breaking], migration)).toEqual([]);
});

test("register_removed_entry_for_existing_export_fails", () => {
  expect(compareApiSurface(fixture, fixture, [breaking], migration)).toEqual([
    "Stale register entry (declaration did not change): . validateCatalog",
  ]);
});

test("register_changed_requires_a_changed_declaration_and_heading", () => {
  const entry: RegisterEntry = { ...breaking, change: "changed" };
  const current: ApiSurface = {
    ...fixture,
    exports: { ...fixture.exports, ".": { ...fixture.exports["."], validateCatalog: "changed declaration" } },
  };
  expect(compareApiSurface(fixture, current, [entry], migration)).toEqual([]);
  expect(compareApiSurface(fixture, current, [entry], "").join("\n")).toContain("Migration heading not found");
  expect(compareApiSurface(fixture, fixture, [entry], migration)).toEqual([
    "Stale register entry (declaration did not change): . validateCatalog",
  ]);
  expect(compareApiSurface(fixture, current, [breaking], migration)).not.toEqual([]);
  expect(compareApiSurface(fixture, removed, [entry], migration)).not.toEqual([]);
});

test("registered_removal_of_a_whole_subpath_passes", () => {
  const current = { ...fixture, exports: { ".": fixture.exports["."] as Record<string, string> } };
  const entry = { ...breaking, subpath: "./react", name: "createRenderer" };
  expect(compareApiSurface(fixture, current, [entry], migration)).toEqual([]);
  expect(compareApiSurface(fixture, current, [], migration)).not.toEqual([]);
});

test("schemas_and_vectors_require_matching_break_entries", () => {
  for (const group of ["schemas", "corpus", "hash", "patch"] as const) {
    const file = Object.keys(fixture[group])[0] as string;
    const subpath = group === "schemas" ? "./schemas/*" : `./conformance/${group}/*`;
    const entry = { ...breaking, subpath, name: file, change: "changed" as const };
    const current = { ...fixture, [group]: { ...fixture[group], [file]: "changed" } };
    expect(compareApiSurface(fixture, current, [entry], migration)).toEqual([]);
    expect(compareApiSurface(fixture, current, [entry], "")).not.toEqual([]);
    expect(compareApiSurface(fixture, current, [{ ...entry, change: "removed" }], migration)).not.toEqual([]);
    const remaining = { ...fixture[group] };
    delete remaining[file];
    expect(
      compareApiSurface(fixture, { ...fixture, [group]: remaining }, [{ ...entry, change: "removed" }], migration),
    ).toEqual([]);
  }
});

test("behavior_break_requires_existing_regression_evidence", () => {
  const entry: RegisterEntry = {
    subpath: ".",
    name: "validateCatalog",
    change: "changed",
    task: "026 T3",
    reason: "ownership",
    hostAction: "migrate",
    migration: "Ownership",
    behavior: { file: "src/__tests__/pack.test.ts", test: "packed_and_verified_packages_are_deeply_frozen" },
  };
  expect(compareApiSurface(fixture, fixture, [entry], "### Ownership")).toEqual([]);
  expect(
    compareApiSurface(
      fixture,
      fixture,
      [{ ...entry, behavior: { ...entry.behavior!, test: "missing_test" } }],
      "### Ownership",
    ),
  ).not.toEqual([]);
});

test("new_corpus_case_accepts_only_an_added_register_entry", () => {
  const name = "conformance/corpus/ui-tree/dimension-fraction-rejected.json";
  const current = { ...fixture, corpus: { ...fixture.corpus, [name]: "new" } };
  const entry: RegisterEntry = { ...breaking, subpath: "./conformance/corpus/*", name, change: "added" };
  expect(compareApiSurface(fixture, current, [entry], migration)).toEqual([]);
  expect(compareApiSurface(fixture, current, [{ ...entry, change: "changed" }], migration)).not.toEqual([]);
  expect(compareApiSurface(fixture, fixture, [entry], migration)).not.toEqual([]);
});

/**
 * LF-63's rule at each release since its first (plan 056 Task 3, plan 060 Task 6): what the published packages of a
 * release stored is valid, with the same meaning, under the checkout, and no `liveframe migrate` step applies to it.
 * The fixtures are written by the published packages themselves
 * (`scripts/release/fixtures/stored-documents.ts --version <version>`). Test names are literal, so an acceptance map
 * can cite them.
 */
import { expect, test } from "bun:test";
import { join } from "node:path";
import { checkDirectory, readBreaks } from "../cli/check.ts";
import { migrateDirectory } from "../cli/migrate.ts";
import { reviveServed, toServedRecord } from "../host/index.ts";
import { type Result, validateCapabilities, validateCatalog } from "../index.ts";
import { fileStore } from "../store/fs/index.ts";
import { loadPlacement } from "../store/index.ts";

type Version = "0.4.1" | "0.5.0";
const fixture = (version: Version) => join(import.meta.dir, `fixtures/stored-${version}`);
const stored = (version: Version, file: string) => Bun.file(join(fixture(version), file)).json();

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const install = async (version: Version) => ({
  catalog: value(validateCatalog(await stored(version, "catalog.json"))),
  capabilities: value(validateCapabilities(await stored(version, "capabilities.json"))),
});

/** Every document of the fixture passes `liveframe check`, and each of `formats` was checked, not skipped. */
async function passesCheck(version: Version, formats: readonly string[]) {
  const breaks = await readBreaks(new URL("../../scripts/release/api/", import.meta.url));
  const report = await checkDirectory(fixture(version), { install: await install(version), breaks });
  expect(report.filter((entry) => "ok" in entry && !entry.ok)).toEqual([]);
  const checked = new Set(report.flatMap((entry) => ("ok" in entry ? [entry.format] : [])));
  for (const format of formats) expect(checked).toContain(format);
  expect(report.filter((entry) => "skipped" in entry).map((entry) => entry.file)).toEqual(["widget/scenarios.json"]);
}

/** The checkout's `fileStore` reads back the records that every fixture holds. */
async function readsUnchanged(version: Version) {
  const store = fileStore(fixture(version));
  expect(await store.getPackage("hello", "1.0.0")).toEqual(await stored(version, "packages/hello/1%2E0%2E0.json"));
  expect(await store.getPlacement("hello")).toEqual(await stored(version, "placements/hello.json"));
  expect(await store.getState("hello", "")).toEqual({ count: 0 });
  expect(await store.getState("hello", "grace")).toEqual({ count: 3 });
  expect(await store.getStyle("theme", "starter-light", "1.0.0")).toEqual(
    await stored(version, "styles/theme/starter-light/1%2E0%2E0.json"),
  );
  expect(await store.getStyle("designSystem", "starter", "1.0.0")).toEqual(
    await stored(version, "styles/design%53ystem/starter/1%2E0%2E0.json"),
  );
  return store;
}

async function nothingToMigrate(version: Version, to: string) {
  expect(await migrateDirectory(fixture(version), { to, install: await install(version) })).toEqual({
    code: 0,
    nothing: true,
  });
}

/** The replay exceptions that name a tag of one minor release. */
async function exceptionsFor(minor: string) {
  const exceptions: { tag: string }[] = await Bun.file(
    new URL("../../scripts/release/corpus-replay.exceptions.json", import.meta.url),
  ).json();
  return exceptions.filter((entry) => entry.tag.startsWith(`v${minor}.`));
}

const formats = ["liveframe-package/1", "liveframe-manifest/1", "liveframe-template/1", "placement", "state", "style"];

test("documents_stored_by_0_4_1_pass_check_under_the_checkout", () => passesCheck("0.4.1", formats));

test("documents_stored_by_0_5_0_pass_check_under_the_checkout", () =>
  passesCheck("0.5.0", [...formats, "placement-override", "liveframe-served/1"]));

test("checkout_file_store_reads_a_0_4_1_directory_unchanged", async () => {
  await readsUnchanged("0.4.1");
});

test("checkout_file_store_reads_a_0_5_0_directory_unchanged", async () => {
  const store = await readsUnchanged("0.5.0");
  const file = (name: string) => stored("0.5.0", name);
  const { hash } = await file("packages/hello/1%2E0%2E0.json");
  const widget = { id: "hello", version: "1.0.0", hash };
  const { bind, ...summary } = (await store.getPlacement("summary")) ?? {};
  expect(await store.getPlacement("hello")).toMatchObject({ widget, order: 1, revision: 2 });
  expect(await store.getPackage("summary", "1.0.0")).toEqual(await file("packages/summary/1%2E0%2E0.json"));
  expect({ ...summary, bind }).toEqual(await file("placements/summary.json"));
  expect(bind).toEqual({ count: { placement: "hello", state: "count", default: 0 } });
  expect((await store.placementHistory?.("hello"))?.items).toEqual([
    await file("history/hello/1.json"),
    await file("history/hello/0.json"),
  ]);
  expect(await store.getOverrides?.("hello", ["team"])).toEqual([await file("overrides/hello/team.json")]);

  // The same meaning: the pin, the binding and the override still resolve, and the served record still revives.
  const options = await install("0.5.0");
  const load = async (id: string, inputs: Parameters<typeof loadPlacement>[3]) =>
    value(await loadPlacement(store, id, options, inputs)).params;
  expect(await load("hello", {})).toEqual({ name: "Grace" });
  expect(await load("hello", { chain: ["team"] })).toEqual({ name: "Team" });
  expect(await load("summary", { scope: "grace" })).toEqual({ count: 3 });
  const record = await file("served/hello.json");
  const revived = value(await reviveServed(record, { store, installs: { [options.catalog.catalogId]: options } }));
  expect(toServedRecord(revived)).toEqual(record);
});

test("migrate_finds_nothing_to_do_on_a_0_4_1_store", () => nothingToMigrate("0.4.1", "0.5.0"));

test("migrate_finds_nothing_to_do_on_a_0_5_0_store", () => nothingToMigrate("0.5.0", "0.6.0"));

test("replay_exceptions_name_no_0_4_tag", async () => {
  // The 0.5.0 scope decision allows no stored-document break against 0.4.x.
  expect(await exceptionsFor("0.4")).toEqual([]);
});

test("replay_exceptions_name_no_0_5_tag", async () => {
  // 0.6.0 breaks no stored document (plan 060 Task 6).
  expect(await exceptionsFor("0.5")).toEqual([]);
});

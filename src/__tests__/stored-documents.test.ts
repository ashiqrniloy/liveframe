/**
 * LF-63's rule at its first release (plan 056 Task 3): what the published 0.4.1 packages stored is valid, with the
 * same meaning, under the checkout, and no `liveframe migrate` step applies to it. The fixture is written by the
 * published packages themselves (`scripts/release/fixtures/stored-documents.ts --version 0.4.1`).
 */
import { expect, test } from "bun:test";
import { join } from "node:path";
import { checkDirectory, readBreaks } from "../cli/check.ts";
import { migrateDirectory } from "../cli/migrate.ts";
import { type Result, validateCapabilities, validateCatalog } from "../index.ts";
import { fileStore } from "../store/fs/index.ts";

const fixture = join(import.meta.dir, "fixtures/stored-0.4.1");

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const install = async () => ({
  catalog: value(validateCatalog(await Bun.file(join(fixture, "catalog.json")).json())),
  capabilities: value(validateCapabilities(await Bun.file(join(fixture, "capabilities.json")).json())),
});

test("documents_stored_by_0_4_1_pass_check_under_the_checkout", async () => {
  const breaks = await readBreaks(new URL("../../scripts/release/api/", import.meta.url));
  const report = await checkDirectory(fixture, { install: await install(), breaks });
  expect(report.filter((entry) => "ok" in entry && !entry.ok)).toEqual([]);
  // Every stored format of the fixture was checked, not skipped.
  const checked = new Set(report.flatMap((entry) => ("ok" in entry ? [entry.format] : [])));
  for (const format of [
    "liveframe-package/1",
    "liveframe-manifest/1",
    "liveframe-template/1",
    "placement",
    "state",
    "style",
  ])
    expect(checked).toContain(format);
  expect(report.filter((entry) => "skipped" in entry).map((entry) => entry.file)).toEqual(["widget/scenarios.json"]);
});

test("checkout_file_store_reads_a_0_4_1_directory_unchanged", async () => {
  const store = fileStore(fixture);
  const stored = (file: string) => Bun.file(join(fixture, file)).json();
  expect(await store.getPackage("hello", "1.0.0")).toEqual(await stored("packages/hello/1%2E0%2E0.json"));
  expect(await store.getPlacement("hello")).toEqual(await stored("placements/hello.json"));
  expect(await store.getState("hello", "")).toEqual({ count: 0 });
  expect(await store.getState("hello", "grace")).toEqual({ count: 3 });
  expect(await store.getStyle("theme", "starter-light", "1.0.0")).toEqual(
    await stored("styles/theme/starter-light/1%2E0%2E0.json"),
  );
  expect(await store.getStyle("designSystem", "starter", "1.0.0")).toEqual(
    await stored("styles/design%53ystem/starter/1%2E0%2E0.json"),
  );
});

test("migrate_finds_nothing_to_do_on_a_0_4_1_store", async () => {
  expect(await migrateDirectory(fixture, { to: "0.5.0", install: await install() })).toEqual({
    code: 0,
    nothing: true,
  });
});

test("replay_exceptions_name_no_0_4_tag", async () => {
  const exceptions: { tag: string }[] = await Bun.file(
    new URL("../../scripts/release/corpus-replay.exceptions.json", import.meta.url),
  ).json();
  // The 0.5.0 scope decision allows no stored-document break against 0.4.x.
  expect(exceptions.filter((entry) => entry.tag.startsWith("v0.4."))).toEqual([]);
});

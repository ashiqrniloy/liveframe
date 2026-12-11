import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrateDirectory } from "../cli/migrate.ts";
import { type Result, validateCapabilities, validateCatalog } from "../index.ts";
import { pack } from "../pack/index.ts";
import { isRecord } from "../schema.ts";
import { fileStore } from "../store/fs/index.ts";
import { type RecordMigration, recordMigrations } from "../store/index.ts";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };
import capabilitiesDoc from "./fixtures/widgets/capabilities.json" with { type: "json" };
import { drafts } from "./fixtures/widgets/drafts.ts";

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const install = {
  catalog: value(validateCatalog(catalogDoc)),
  capabilities: value(validateCapabilities(capabilitiesDoc)),
};

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** A `fileStore` with one placement in slot `main`. */
async function store(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-migrate-"));
  dirs.push(dir);
  await fileStore(dir).putPlacement({ id: "home", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} });
  return dir;
}

/** Every file under `dir` with its bytes. */
async function snapshot(dir: string): Promise<Record<string, string>> {
  const files = (await readdir(dir, { recursive: true })).filter(
    (file) => file.endsWith(".json") || file.includes(".tmp"),
  );
  return Object.fromEntries(await Promise.all(files.sort().map(async (f) => [f, await Bun.file(join(dir, f)).text()])));
}

/** A fixture migration that renames slot `main` to `home.main`; idempotent. */
const renameSlot: RecordMigration = {
  heading: "Slots are namespaced",
  release: "0.6.0",
  format: "placement",
  migrate: (doc) => (isRecord(doc) && doc.slot === "main" ? { ...doc, slot: "home.main" } : undefined),
};

async function cli(...args: string[]) {
  const proc = Bun.spawn(["bun", "src/cli/liveframe.ts", "migrate", ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return { out, code };
}

test("migrate_dry_run_changes_nothing_and_exits_1_when_work_exists", async () => {
  const dir = await store();
  const before = await snapshot(dir);
  const result = await migrateDirectory(dir, { to: "0.6.0", migrations: [renameSlot] });
  expect(result).toEqual({
    code: 1,
    changes: [{ file: "placements/home.json", format: "placement", headings: ["Slots are namespaced"] }],
    packages: [],
  });
  expect(await snapshot(dir)).toEqual(before);
  // A migration registered after `--to` does not apply.
  expect(await migrateDirectory(dir, { to: "0.5.9", migrations: [renameSlot] })).toEqual({ code: 0, nothing: true });
});

test("migrate_write_rewrites_then_checks_and_is_idempotent", async () => {
  const dir = await store();
  const result = await migrateDirectory(dir, { to: "0.6.0", write: true, migrations: [renameSlot] });
  expect(result).toMatchObject({
    code: 0,
    changes: [{ file: "placements/home.json" }],
    check: [{ file: "placements/home.json", format: "placement", ok: true }],
  });
  expect(await fileStore(dir).getPlacement("home")).toMatchObject({ slot: "home.main" });
  expect(Object.keys(await snapshot(dir))).toEqual(["placements/home.json"]);
  expect(await migrateDirectory(dir, { to: "0.6.0", write: true, migrations: [renameSlot] })).toEqual({
    code: 0,
    nothing: true,
  });
});

test("migrate_write_validates_before_it_writes", async () => {
  const dir = await store();
  await fileStore(dir).putPlacement({ id: "other", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} });
  const before = await snapshot(dir);
  // Breaks only `other`; `home` is rewritten validly, but one failure writes nothing at all.
  const breaking: RecordMigration = {
    ...renameSlot,
    migrate: (doc) => {
      if (!isRecord(doc)) return undefined;
      if (doc.id === "other") return { id: "other" };
      return renameSlot.migrate(doc);
    },
  };
  const result = await migrateDirectory(dir, { to: "0.6.0", write: true, migrations: [breaking] });
  expect(result.code).toBe(1);
  expect(result).toMatchObject({ invalid: [{ file: "placements/other.json", ok: false }] });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_never_rewrites_a_package", async () => {
  const dir = await store();
  const draft = drafts[1] as NonNullable<(typeof drafts)[number]>;
  const pkg = value(pack(draft, install));
  await fileStore(dir).putPackage(pkg);
  const before = await snapshot(dir);
  const touchPackage: RecordMigration = {
    heading: "Manifests carry a summary",
    release: "0.6.0",
    format: "liveframe-package/1",
    migrate: (doc) => ({ ...(doc as Record<string, never>), summary: "x" }),
  };
  const result = await migrateDirectory(dir, { to: "0.6.0", write: true, install, migrations: [touchPackage] });
  const file = `packages/${pkg.manifest.id}/${pkg.manifest.version.replaceAll(".", "%2E")}.json`;
  expect(result).toEqual({
    code: 1,
    changes: [],
    packages: [{ file, format: "liveframe-package/1", headings: ["Manifests carry a summary"] }],
  });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_with_no_registered_migration_exits_0", async () => {
  expect(recordMigrations).toEqual([]);
  const dir = await store();
  const before = await snapshot(dir);
  expect(await cli(dir, "--to", "0.5.0")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await cli(dir, "--to", "0.5.0", "--write")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_reports_nothing_to_do_for_placements_with_and_without_order", async () => {
  // `order` is optional (plan 053 Task 4): a 0.4.1 placement and an ordered one both stay as they are.
  const dir = await store();
  await fileStore(dir).putPlacement({
    id: "side",
    slot: "main",
    widget: { id: "w", version: "1.0.0" },
    params: {},
    order: 2,
  });
  const before = await snapshot(dir);
  expect(await cli(dir, "--to", "0.5.0", "--write")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await snapshot(dir)).toEqual(before);
});

test("store_of_0_4_1_placements_checks_and_migrates_with_nothing_to_do", async () => {
  // `bind` is optional (plan 053 Task 5): a 0.4.1 placement and a bound one both stay as they are.
  const dir = await store();
  await fileStore(dir).putPlacement({
    id: "side",
    slot: "main",
    widget: { id: "w", version: "1.0.0" },
    params: {},
    bind: { taskId: { placement: "home", state: "selection.id", default: null } },
  });
  const before = await snapshot(dir);
  expect(await cli(dir, "--to", "0.5.0", "--write")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_reports_nothing_to_do_for_a_store_with_revisions_and_history", async () => {
  // `revision` is optional and history is a new directory (plan 053 Task 6): nothing is rewritten.
  const dir = await store();
  const placement = { id: "side", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} };
  const files = fileStore(dir);
  await files.putPlacement(placement);
  await files.putPlacementIf?.({ ...placement, revision: 1 }, 0);
  await files.putPlacementIf?.({ ...placement, params: { n: 2 }, revision: 2 }, 1);
  const before = await snapshot(dir);
  expect(await cli(dir, "--to", "0.5.0", "--write")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_reports_nothing_to_do_for_a_store_with_overrides", async () => {
  // Overrides are a new directory and `hidden` is optional (plan 053 Task 7): nothing is rewritten.
  const dir = await store();
  const placement = { id: "side", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {}, hidden: false };
  const files = fileStore(dir);
  await files.putPlacement(placement);
  await files.putOverrideIf?.(
    { placementId: "side", scope: "org:acme", revision: 1, set: { hidden: true } },
    undefined,
  );
  const before = await snapshot(dir);
  expect(Object.keys(before)).toContain("overrides/side/org%3Aacme.json");
  expect(await cli(dir, "--to", "0.5.0", "--write")).toEqual({ out: "nothing to migrate\n", code: 0 });
  expect(await snapshot(dir)).toEqual(before);
});

test("migrate_usage_errors_exit_2", async () => {
  const dir = await store();
  for (const args of [
    [dir],
    [dir, "--to"],
    [dir, "--to", "next"],
    [dir, "--to", "0.5.0", "--to", "0.6.0"],
    ["--to", "0.5.0"],
  ])
    expect((await cli(...args)).code).toBe(2);
});

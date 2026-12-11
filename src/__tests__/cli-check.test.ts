import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blocks } from "../../scripts/getting-started-test.ts";
import { checkDirectory, type DocumentBreak, type DocumentCheck, readBreaks } from "../cli/check.ts";
import { type Result, validateCapabilities, validateCatalog } from "../index.ts";
import { pack } from "../pack/index.ts";
import { fileStore } from "../store/fs/index.ts";
import catalogDoc from "./fixtures/proof/catalog.json" with { type: "json" };
import themeDoc from "./fixtures/proof/rack.theme.json" with { type: "json" };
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
const badTheme = { ...themeDoc, colours: { ...themeDoc.colours, "bogus.role": themeDoc.colours["surface.case"] } };

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

/** A fresh directory holding `files` (path → JSON value). */
async function directory(files: Record<string, unknown>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "liveframe-check-"));
  dirs.push(dir);
  for (const [file, doc] of Object.entries(files)) await Bun.write(join(dir, file), JSON.stringify(doc));
  return dir;
}

async function cli(...args: string[]) {
  const proc = Bun.spawn(["bun", "src/cli/liveframe.ts", "check", ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { out, err, code };
}

const find = (report: readonly DocumentCheck[], file: string) => report.find((entry) => entry.file === file);

test("check_reports_each_invalid_document_with_its_pointer", async () => {
  const dir = await directory({
    "themes/rack.json": themeDoc,
    "themes/bad.json": badTheme,
    "catalog.json": catalogDoc,
    "capabilities.json": capabilitiesDoc,
  });
  const flags = ["--catalog", join(dir, "catalog.json"), "--capabilities", join(dir, "capabilities.json")];
  const { out, err, code } = await cli(dir, ...flags);
  expect(code).toBe(1);
  const report = JSON.parse(out) as DocumentCheck[];
  expect(report.map((entry) => entry.file)).toEqual([
    "capabilities.json",
    "catalog.json",
    "themes/bad.json",
    "themes/rack.json",
  ]);
  expect(find(report, "themes/rack.json")).toMatchObject({ format: "liveframe-theme/1", ok: true, errors: [] });
  expect(find(report, "themes/bad.json")).toMatchObject({
    format: "liveframe-theme/1",
    ok: false,
    errors: [{ kind: "unknown-name", pointer: "/colours/bogus.role" }],
  });
  // Errors name the file relative to the directory, never the host path.
  expect(out).not.toContain(dir);
  expect(err).toContain("1 failed");

  // Without the install a theme cannot be decided, so it fails rather than passes.
  const bare = await checkDirectory(dir);
  expect(find(bare, "themes/rack.json")).toMatchObject({ ok: false, errors: [{ kind: "invalid-document" }] });
  expect(find(bare, "catalog.json")).toMatchObject({ ok: true });

  const good = await directory({ "themes/rack.json": themeDoc });
  expect((await cli(good, ...flags)).code).toBe(0);
});

/** `docs/packages.md` "Upgrading the catalog": the files a host that builds its catalog in code writes for `check`. */
test("a_catalog_and_capabilities_built_in_code_are_written_for_check", async () => {
  const dir = await directory({ "themes/rack.json": themeDoc, "themes/bad.json": badTheme });
  const files = await directory({
    "catalog.json": install.catalog,
    "capabilities.json": install.capabilities,
    "empty.json": { format: "liveframe-capabilities/1", sources: {}, actions: {} },
  });
  const catalog = ["--catalog", join(files, "catalog.json")];
  for (const capabilities of ["capabilities.json", "empty.json"]) {
    const { out, code } = await cli(dir, ...catalog, "--capabilities", join(files, capabilities));
    expect(code).toBe(1);
    expect(JSON.parse(out).map((entry: DocumentCheck) => "ok" in entry && entry.ok)).toEqual([false, true]);
  }

  // Without the flags a style record's own fields are checked, and its body is not.
  const stored = await directory({});
  await fileStore(stored).putStyle({ kind: "theme", id: "bad", version: "1.0.0", body: badTheme });
  expect(await checkDirectory(stored)).toMatchObject([{ format: "style", ok: true }]);
  expect(await checkDirectory(stored, { install })).toMatchObject([{ format: "style", ok: false }]);
});

test("check_usage_errors_exit_2", async () => {
  const dir = await directory({ "catalog.json": catalogDoc });
  expect((await cli()).code).toBe(2);
  expect((await cli(dir, "--catalog", join(dir, "catalog.json"))).code).toBe(2);
  expect((await cli(dir, "--bogus", "x")).code).toBe(2);
  const broken = await directory({ "catalog.json": { format: "liveframe-catalog/1" }, "caps.json": capabilitiesDoc });
  expect(
    (await cli(broken, "--catalog", join(broken, "catalog.json"), "--capabilities", join(broken, "caps.json"))).code,
  ).toBe(2);
});

test("check_names_the_migration_heading_for_a_registered_break", async () => {
  const registers = await directory({
    "register-0.5.0.json": [
      {
        subpath: "./schemas/*",
        name: "theme.json",
        change: "changed",
        reason: "fixture",
        hostAction: "fixture",
        task: "fixture",
        migration: "Theme roles follow the vocabulary",
        documents: [{ format: "liveframe-theme/1", kind: "unknown-name", pointer: "/colours" }],
      },
    ],
    "register-0.4.1.json": [{ subpath: ".", name: "x", change: "added", reason: "", hostAction: "", task: "" }],
    "notes.json": [
      { migration: "Not a register", documents: [{ format: "liveframe-theme/1", kind: "unknown-name", pointer: "" }] },
    ],
  });
  const breaks = await readBreaks(new URL(`file://${registers}/`));
  expect(breaks).toEqual([
    {
      format: "liveframe-theme/1",
      kind: "unknown-name",
      pointer: "/colours",
      migration: "docs/migration-0.5.md: Theme roles follow the vocabulary",
    },
  ]);
  const dir = await directory({ "bad.json": badTheme, "good.json": themeDoc });
  const report = await checkDirectory(dir, { install, breaks });
  expect(find(report, "bad.json")).toMatchObject({ ok: false, migration: breaks[0]?.migration });
  expect(find(report, "good.json")).not.toHaveProperty("migration");
  // An error under a different pointer is not explained by the break.
  const other = await checkDirectory(dir, {
    install,
    breaks: [{ ...(breaks[0] as DocumentBreak), pointer: "/typography" }],
  });
  expect(find(other, "bad.json")).not.toHaveProperty("migration");
});

test("check_skips_unknown_documents_and_never_calls_them_valid", async () => {
  const dir = await directory({
    "scenarios.json": [{ name: "a" }],
    "settings.json": { format: "liveframe-nonsense/1" },
    "notes.json": { hello: "world" },
  });
  await Bun.write(join(dir, "broken.json"), "{ not json");
  const { out, code } = await cli(dir);
  const report = JSON.parse(out) as DocumentCheck[];
  expect(find(report, "broken.json")).toMatchObject({ ok: false, errors: [{ kind: "invalid-document" }] });
  expect(code).toBe(1);
  for (const file of ["scenarios.json", "settings.json", "notes.json"]) {
    expect(find(report, file)).toEqual({ file, format: null, skipped: true });
    expect(find(report, file)).not.toHaveProperty("ok");
  }
  await rm(join(dir, "broken.json"));
  expect((await cli(dir)).code).toBe(0);
});

test("check_validates_a_file_store_layout", async () => {
  const dir = await directory({});
  const store = fileStore(dir);
  const draft = drafts[1] as NonNullable<(typeof drafts)[number]>;
  const pkg = value(pack(draft, install));
  await store.putPackage(pkg);
  await store.putPlacement({
    id: "home",
    slot: "main",
    widget: { id: pkg.manifest.id, version: pkg.manifest.version },
    params: {},
  });
  await store.putState("home", "", { count: 1 });
  await store.putStyle({ kind: "theme", id: "rack", version: "1.0.0", body: themeDoc });
  await store.putStyle({ kind: "theme", id: "bad", version: "1.0.0", body: badTheme });
  await Bun.write(join(dir, "placements/broken.json"), JSON.stringify({ id: "broken" }));
  const report = await checkDirectory(dir, { install });
  const byFormat = (format: string) => report.filter((entry) => entry.format === format);
  expect(byFormat("liveframe-package/1").map((entry) => "ok" in entry && entry.ok)).toEqual([true]);
  expect(byFormat("placement").map((entry) => [entry.file, "ok" in entry && entry.ok])).toEqual([
    ["placements/broken.json", false],
    ["placements/home.json", true],
  ]);
  expect(byFormat("state").map((entry) => "ok" in entry && entry.ok)).toEqual([true]);
  expect(find(report, "styles/theme/bad/1%2E0%2E0.json")).toMatchObject({
    ok: false,
    errors: [{ kind: "unknown-name", pointer: "/body/colours/bogus.role" }],
  });
  expect(find(report, "styles/theme/rack/1%2E0%2E0.json")).toMatchObject({ ok: true });
});

test("check_accepts_a_placement_order_and_names_a_bad_one", async () => {
  const placement = { id: "home", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} };
  const dir = await directory({
    "placements/home.json": placement,
    "placements/ordered.json": { ...placement, id: "ordered", order: 3 },
    "placements/bad.json": { ...placement, id: "bad", order: -1 },
  });
  const report = await checkDirectory(dir, { install });
  expect(find(report, "placements/home.json")).toMatchObject({ ok: true });
  expect(find(report, "placements/ordered.json")).toMatchObject({ ok: true });
  expect(find(report, "placements/bad.json")).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/order" }],
  });
});

test("check_accepts_a_placement_bind_and_names_a_bad_one", async () => {
  // `bind` is optional (plan 053 Task 5): a 0.4.1 placement and a bound one both check.
  const placement = { id: "home", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} };
  const bind = { taskId: { placement: "home", state: "selection.id", default: null } };
  const dir = await directory({
    "placements/home.json": placement,
    "placements/bound.json": { ...placement, id: "bound", bind },
    "placements/self.json": { ...placement, id: "self", bind: { taskId: { placement: "self", state: "x" } } },
  });
  const report = await checkDirectory(dir, { install });
  expect(find(report, "placements/home.json")).toMatchObject({ ok: true });
  expect(find(report, "placements/bound.json")).toMatchObject({ ok: true });
  expect(find(report, "placements/self.json")).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/bind/taskId/placement" }],
  });
});

test("check_validates_placement_revisions_and_history", async () => {
  // `revision` is optional and `fileStore` keeps history at `history/<id>/<revision>.json` (plan 053 Task 6).
  const placement = { id: "home", slot: "main", widget: { id: "w", version: "1.0.0" }, params: {} };
  const dir = await directory({
    "placements/home.json": { ...placement, revision: 2 },
    "history/home/1.json": { ...placement, revision: 1 },
    "history/home/0.json": placement,
    "history/home/3.json": { ...placement, revision: 0 },
  });
  const report = await checkDirectory(dir, { install });
  expect(find(report, "placements/home.json")).toMatchObject({ ok: true, format: "placement" });
  expect(find(report, "history/home/1.json")).toMatchObject({ ok: true, format: "placement" });
  expect(find(report, "history/home/0.json")).toMatchObject({ ok: true, format: "placement" });
  expect(find(report, "history/home/3.json")).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/revision" }],
  });
});

test("check_validates_placement_overrides", async () => {
  // `fileStore` keeps an override at `overrides/<id>/<scope>.json` (plan 053 Task 7).
  const override = { placementId: "home", scope: "org:acme", revision: 1, set: { order: 2 } };
  const dir = await directory({
    "overrides/home/org%3Aacme.json": override,
    "overrides/home/user%3A17.json": { ...override, scope: "user:17", set: { id: "other" } },
  });
  const report = await checkDirectory(dir, { install });
  expect(find(report, "overrides/home/org%3Aacme.json")).toMatchObject({ ok: true, format: "placement-override" });
  expect(find(report, "overrides/home/user%3A17.json")).toMatchObject({
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/set/id" }],
  });
});

/**
 * `docs/packages.md` and `docs/compatibility.md` say no 0.5.0 break reaches a stored document, so a failure names no
 * heading, and that a pin is the package's own `hash`. A register entry that lists `documents` changes those docs.
 */
test("a_hand_typed_pin_fails_at_its_pointer_with_no_heading_and_the_package_hash_fixes_it", async () => {
  const breaks = await readBreaks(new URL("../../scripts/release/api/", import.meta.url));
  expect(breaks).toEqual([]);
  const dir = await directory({});
  const store = fileStore(dir);
  const pkg = value(pack(drafts[1] as NonNullable<(typeof drafts)[number]>, install));
  await store.putPackage(pkg);
  const widget = { id: pkg.manifest.id, version: pkg.manifest.version };
  const placement = { id: "pinned", slot: "main", widget: { ...widget, hash: "sha256-PINNED-BY-HAND" }, params: {} };
  await Bun.write(join(dir, "placements/pinned.json"), JSON.stringify(placement));
  const before = find(await checkDirectory(dir, { install, breaks }), "placements/pinned.json");
  expect(before).toMatchObject({ ok: false, errors: [{ kind: "invalid-document", pointer: "/widget/hash" }] });
  expect(before).not.toHaveProperty("migration");

  const stored = await store.getPackage(widget.id, widget.version);
  await store.putPlacement({ ...placement, widget: { ...widget, hash: stored?.hash as string } });
  expect(find(await checkDirectory(dir, { install, breaks }), "placements/pinned.json")).toMatchObject({ ok: true });
});

test("check_validates_a_template_against_the_manifest_beside_it", async () => {
  const draft = drafts[0] as NonNullable<(typeof drafts)[number]>;
  const { agentHomeTemplate } = await import("./fixtures/templates/agent-home.ts");
  const dir = await directory({
    "widget/manifest.json": draft.manifest,
    "widget/template.json": agentHomeTemplate,
    "lonely/template.json": agentHomeTemplate,
  });
  const report = await checkDirectory(dir, { install });
  expect(find(report, "widget/manifest.json")).toMatchObject({ format: "liveframe-manifest/1", ok: true });
  expect(find(report, "widget/template.json")).toMatchObject({ format: "liveframe-template/1", ok: true });
  expect(find(report, "lonely/template.json")).toMatchObject({ ok: false, errors: [{ kind: "invalid-document" }] });
});

test("check_never_executes_package_code", async () => {
  const draft = drafts[1] as NonNullable<(typeof drafts)[number]>;
  const throwing = value(
    pack(
      {
        ...draft,
        files: { ...draft.files, "entry.ts": 'throw new Error("ran at load");\nexport default () => null;' },
      },
      install,
    ),
  );
  const dir = await directory({});
  await fileStore(dir).putPackage(throwing);
  const before = (await readdir(dir, { recursive: true })).sort();
  const report = await checkDirectory(dir, { install });
  expect(report).toEqual([
    {
      file: `packages/${throwing.manifest.id}/${throwing.manifest.version.replaceAll(".", "%2E")}.json`,
      format: "liveframe-package/1",
      ok: true,
      errors: [],
    },
  ]);
  // It never writes either.
  expect((await readdir(dir, { recursive: true })).sort()).toEqual(before);
});

test("getting_started_guide_runs_liveframe_check", async () => {
  const guide = blocks(await Bun.file(join(import.meta.dir, "../../docs/getting-started.md")).text());
  const check = guide.find((block) => block.lang === "sh" && /\bliveframe check \.data\b/.test(block.body));
  expect(check?.expect).toBe("0 failed");
  expect(guide.some((block) => block.file === "capabilities.json")).toBe(true);
});

test("check_validates_a_served_record_without_the_install", async () => {
  const doc = await Bun.file(join(import.meta.dir, "../../conformance/corpus/served/docs/valid.json")).json();
  const dir = await directory({ "served/ok.json": doc, "served/bad.json": { ...doc, revision: -1 } });
  const report = await checkDirectory(dir);
  expect(find(report, "served/ok.json")).toMatchObject({ format: "liveframe-served/1", ok: true });
  expect(find(report, "served/bad.json")).toMatchObject({
    format: "liveframe-served/1",
    ok: false,
    errors: [{ kind: "invalid-document", pointer: "/revision" }],
  });
});

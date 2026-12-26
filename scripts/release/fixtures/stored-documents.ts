#!/usr/bin/env bun
/**
 * Writes the documents a published release stores, so a later release can prove it still reads them (LF-63, plan 056
 * Task 3). In a fresh directory it installs the release's packages from the registry, writes the getting-started
 * guide's files as that release's tag has them, and runs a writer against the installed packages: it packs the
 * guide's widget and stores it in a `fileStore` with a placement, two states and two style records. For a release
 * that has them (0.5.0 on), it adds a revision history, a scoped override, a placement with a hash pin, an order and
 * a binding, and a served record. The output directory receives the store, the guide's widget documents and the
 * catalog and capabilities to check them with.
 * Nothing from this checkout runs in the writer: every stored document is the release's own.
 *
 *   timeout 600s bun scripts/release/fixtures/stored-documents.ts [--version 0.4.1] [--out <dir>]
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { blocks } from "../../getting-started-test.ts";
import { root } from "../packages.ts";

// The writer runs inside the scratch directory, against the installed release.
const writer = `
import { pack, verifyPackage } from "@arnilo/liveframe/pack";
import { validatePlacement, validateState, validateStyleRecord } from "@arnilo/liveframe/store";
import { fileStore } from "@arnilo/liveframe/store/fs";
import { designSystem, themes } from "@arnilo/liveframe-starter";
import * as host from "@arnilo/liveframe/host";
import { templateRunner } from "@arnilo/liveframe/preview";
import { capabilities, catalog } from "./app.ts";
import { readWidget } from "./widget.ts";

function valid(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const out = process.argv[2];
const store = fileStore(out);
const install = { catalog, capabilities };
const draft = await readWidget("widget");
const pkg = valid(verifyPackage(valid(pack(draft, install)), install));
await store.putPackage(pkg);
await store.putPlacement(
  valid(validatePlacement({ id: "hello", slot: "home.main", widget: { id: "hello", version: "1.0.0" }, params: { name: "Ada" } })),
);
await store.putState("hello", "", valid(validateState(pkg.manifest.initialState)));
await store.putState("hello", "grace", valid(validateState({ count: 3 })));
const [theme] = themes;
await store.putStyle(valid(validateStyleRecord({ kind: "theme", id: theme.id, version: "1.0.0", body: theme })));
await store.putStyle(valid(validateStyleRecord({ kind: "designSystem", id: "starter", version: "1.0.0", body: designSystem })));
if (host.toServedRecord) await storeWhat050Added();
await Bun.write(\`\${out}/catalog.json\`, JSON.stringify(catalog, null, 2));
await Bun.write(\`\${out}/capabilities.json\`, JSON.stringify(capabilities, null, 2));

async function storeWhat050Added() {
  const put = async (next, expected) => {
    if (!(await store.putPlacementIf(next, expected))) throw new Error("Lost a write of " + next.id);
  };
  // Two revisions over the placement stored above, so the history holds revisions 0 and 1.
  const widget = { id: "hello", version: "1.0.0", hash: pkg.hash };
  const hello = { id: "hello", slot: "home.main", widget, order: 1 };
  await put({ ...hello, params: { name: "Ada" }, revision: 1 }, 0);
  await put({ ...hello, params: { name: "Grace" }, revision: 2 }, 1);
  const override = { placementId: "hello", scope: "team", revision: 1, set: { params: { name: "Team" }, order: 3 } };
  if (!(await store.putOverrideIf(override, undefined))) throw new Error("Lost the override write");

  // A second widget whose only param is bound to the first one's state.
  const count = { type: "integer", minimum: 0, maximum: 1000000 };
  const object = (properties) => ({
    type: "object", properties, required: Object.keys(properties), additionalProperties: false,
  });
  const summary = valid(verifyPackage(valid(pack({
    manifest: {
      ...draft.manifest, id: "summary", params: object({ count }), state: object({}), initialState: {}, actions: [],
    },
    template: {
      format: "liveframe-template/1",
      root: { kind: "text", props: { text: { $concat: ["Pressed ", { $text: { $path: "params.count" } }] } } },
    },
    scenarios: [{ name: "none", params: { count: 0 }, context: {}, data: {} }],
  }, install)), install));
  await store.putPackage(summary);
  await put({
    id: "summary", slot: "home.main", widget: { id: "summary", version: "1.0.0", hash: summary.hash }, params: {},
    order: 2, bind: { count: { placement: "hello", state: "count", default: 0 } }, revision: 1,
  }, undefined);

  // A template widget holds no author code, so the release's own runner may draw it here.
  const { served } = valid(await host.renderPlacement({
    store, runner: templateRunner(), installs: { [catalog.catalogId]: install }, resolve: async () => ({}),
    placementId: "hello", catalogId: catalog.catalogId, scope: "grace", viewer: "grace", context: {}, revision: 1,
  }));
  await Bun.write(\`\${out}/served/hello.json\`, JSON.stringify(host.toServedRecord(served)));
}
`;

const flag = (name: string) => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};
const version = flag("--version") ?? "0.4.1";
const out = resolve(flag("--out") ?? join(root, `src/__tests__/fixtures/stored-${version}`));

const sh = (command: string[], cwd: string) => {
  const proc = Bun.spawnSync(command, { cwd, stdout: "pipe", stderr: "pipe", timeout: 300_000 });
  if (proc.exitCode !== 0)
    throw new Error(`${command.join(" ")} exited ${proc.exitCode}\n${proc.stdout.toString()}${proc.stderr.toString()}`);
  return proc.stdout.toString();
};

const work = await mkdtemp(join(tmpdir(), "liveframe-stored-"));
try {
  const guide = blocks(sh(["git", "show", `v${version}:docs/getting-started.md`], root));
  // The guide's own install line, with each of this repository's packages pinned to the release.
  const install = guide.find((block) => block.lang === "sh" && /^bun add @arnilo\//m.test(block.body));
  const add = install?.body.split("\n").find((line) => line.startsWith("bun add @arnilo/"));
  if (!add) throw new Error(`The v${version} guide installs no @arnilo package`);
  await Bun.write(join(work, "package.json"), JSON.stringify({ name: "stored", private: true, type: "module" }));
  sh(
    add.split(/\s+/).map((word) => (word.startsWith("@arnilo/") ? `${word}@${version}` : word)),
    work,
  );

  // `capabilities.json` is a block of its own since the 0.5.0 guide, which `app.ts` imports.
  const files = guide.filter(
    (block) =>
      ["app.ts", "capabilities.json", "widget.ts"].includes(block.file ?? "") || block.file?.startsWith("widget/"),
  );
  for (const block of files) await Bun.write(join(work, block.file ?? ""), block.body);
  await Bun.write(join(work, "write.ts"), writer);

  await rm(out, { recursive: true, force: true });
  sh(["bun", "write.ts", out], work);
  for (const block of files.filter((entry) => entry.file?.startsWith("widget/")))
    await Bun.write(join(out, block.file ?? ""), block.body);
  const stored = await Array.fromAsync(new Bun.Glob("**/*.json").scan({ cwd: out }));
  console.log(`wrote ${stored.length} documents of ${version} to ${out}:\n${stored.sort().join("\n")}`);
} finally {
  await rm(work, { recursive: true, force: true });
}

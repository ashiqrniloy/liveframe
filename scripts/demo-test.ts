#!/usr/bin/env bun
/**
 * Run the demo host against the packed archive, never the checkout:
 * build, pack into the demo's .pack/, install it as a file: dependency, type-check, test.
 *
 *   timeout 900s bun scripts/demo-test.ts [--registry]
 *
 * `--registry` installs the published version instead of the checkout's archive.
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { stagePackage } from "./release/publish-manifest.ts";

const root = new URL("../", import.meta.url).pathname;
const demo = join(root, "examples/demo-host");
const pack = join(demo, ".pack");

function run(args: string[], cwd: string) {
  const proc = Bun.spawnSync(args, { cwd, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) throw new Error(`${args.join(" ")} exited ${proc.exitCode}`);
}

await rm(pack, { recursive: true, force: true });
const registry = process.argv.includes("--registry");
const staging = join(pack, "staging");
if (!registry) {
  await mkdir(pack, { recursive: true });
  run(["bun", "run", "build"], root);
  await stagePackage(staging);
  run(["bun", "pm", "pack", "--destination", pack], staging);
  await rm(staging, { recursive: true, force: true });
}
// `bun pm pack` names the tarball `<name>-<version>.tgz`; keep the name it produced instead of pinning one.
async function archive() {
  const [file] = (await readdir(pack)).filter((entry) => entry.endsWith(".tgz"));
  if (!file) throw new Error("bun pm pack produced no tarball");
  return join(pack, file);
}
// A repacked tarball keeps its path, so drop the lockfile and the installed copy to avoid a stale install.
// The demo's dependency points at the tarball (or the publication) for the run only; `bun add --no-save` kept the
// registry copy on Bun 1.4.2.
const manifestPath = join(demo, "package.json");
const manifest = await Bun.file(manifestPath).text();
await rm(join(demo, "bun.lock"), { force: true });
await rm(join(demo, "node_modules/@arnilo"), { recursive: true, force: true });
const json = JSON.parse(manifest);
const version = (JSON.parse(await Bun.file(join(root, "package.json")).text()) as { version: string }).version;
json.dependencies["@arnilo/liveframe"] = registry ? version : `file:${await archive()}`;
try {
  await Bun.write(manifestPath, JSON.stringify(json, null, 2));
  run(["bun", "install"], demo);
} finally {
  await Bun.write(manifestPath, manifest);
  await rm(join(demo, "bun.lock"), { force: true });
}
// Each widget's `ui.gen.ts` is what the packed `liveframe gen` writes for the demo's catalog. A published
// version may generate older text, so only the checkout's archive is held to it.
if (!registry) {
  const widgets = join(demo, "widgets");
  for (const name of (await readdir(widgets)).sort()) {
    const out = join(widgets, name, "ui.gen.ts");
    if (await Bun.file(out).exists())
      run(["bun", "node_modules/.bin/liveframe", "gen", "catalog.json", "--out", out, "--check"], demo);
  }
}
run(["bun", "run", "typecheck"], demo);
run(["bun", "run", "test", ...process.argv.slice(2).filter((arg) => arg !== "--registry")], demo);

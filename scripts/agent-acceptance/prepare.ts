#!/usr/bin/env bun
/**
 * Plan 032 Task 4, operator side: build the host an agent works against, outside the repository, from the packed
 * archives of all four packages (what a registry install gives it), and leave the agent nothing but the installed
 * README and docs, the running host and the `liveframe mcp` tools.
 *
 * The host is the demo host (`examples/demo-host`, the `/host` pipeline, the `tasks.*` and `selection.*`
 * capabilities). The copy uses `starter.ui@2` plus an app-owned multi-select and bulk-selection primitive, renders
 * with `quickjsRunner()`, and previews the getting-started guide's template widget.
 *
 * Plan 049 Task 11 adds the 0.5.0 paths: a confirm-required, irreversible `tasks.archive` action that takes a
 * selection; an operator log (`GET /debug/log`: every `dispatch` call, every runner call, the host events); an MCP
 * config with no runner, for the agent to complete (LF-26); a directory of stored documents with one deliberate
 * failure, for `liveframe check` (LF-63); and no browser client: the agent writes `client.tsx` and `view.tsx` with
 * `createTransport` (LF-62).
 *
 *   timeout 900s bun scripts/agent-acceptance/prepare.ts --out <empty dir outside the repo>
 */
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { themes } from "../../packages/starter/src/themes.ts";
import { streamLoopDocument } from "../../src/__tests__/fixtures/stream-loop.ts";
import { selectionSchema, str } from "../../src/index.ts";
import { packageDirs, readManifest, root } from "../release/packages.ts";
import { stagePackage } from "../release/publish-manifest.ts";

const flag = process.argv.indexOf("--out");
const out = flag > 0 ? resolve(process.argv[flag + 1] ?? "") : "";
if (!out || out.startsWith(root)) throw new Error("--out must name a directory outside the repository");

const run = (args: string[], cwd: string) => {
  const proc = Bun.spawnSync(args, { cwd, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) throw new Error(`${args.join(" ")} exited ${proc.exitCode}`);
};
const read = (path: string) => Bun.file(path).text();

await rm(out, { recursive: true, force: true });
const host = join(out, "host");
await mkdir(join(host, "widgets"), { recursive: true });

// 1. The four archives, exactly as published.
run(["bun", "run", "build"], root);
const archives: Record<string, string> = {};
for (const dir of await packageDirs()) {
  const { name } = await readManifest(dir);
  const staging = join(out, "staging");
  const destination = join(out, "archives", name.replace(/\W+/g, "-"));
  await stagePackage(staging, dir);
  await mkdir(destination, { recursive: true });
  run(["bun", "pm", "pack", "--destination", destination], staging);
  const [tarball] = (await readdir(destination)).filter((file) => file.endsWith(".tgz"));
  if (!tarball) throw new Error(`bun pm pack produced no tarball for ${name}`);
  archives[name] = join(destination, tarball);
  await rm(staging, { recursive: true, force: true });
}

// 2. The demo host's own files, without its widgets, tests or documents.
const demo = join(root, "examples/demo-host");
for (const name of [
  "server.ts",
  "served-store.ts",
  "preview.ts",
  "preview.html",
  "preview-client.tsx",
  "page.html",
  "tsconfig.json",
]) {
  await cp(join(demo, name), join(host, name));
}
/** Every acceptance fixture's widget targets the host's catalog. */
const hostCatalogId = "starter.ui@2";
const retarget = (text: string) => text.replaceAll('"catalogId": "starter.ui@1"', `"catalogId": "${hostCatalogId}"`);
async function copyRetargeted(from: string, to: string) {
  await Bun.write(to, retarget(await read(from)));
}

// The demo's capabilities plus one confirm-required, irreversible bulk action that takes a selection (LF-22, LF-43).
const capabilitiesDocument = JSON.parse(await read(join(demo, "capabilities.json")));
capabilitiesDocument.actions["tasks.archive"] = {
  description: "Archive the selected tasks for everyone. It cannot be undone. The result says how many were archived.",
  args: {
    type: "object",
    properties: { rows: selectionSchema(str({ maxLength: 32 }), 16) },
    required: ["rows"],
    additionalProperties: false,
  },
  result: {
    type: "object",
    properties: { archived: { type: "integer", minimum: 0, maximum: 64 } },
    required: ["archived"],
    additionalProperties: false,
  },
  confirm: true,
  irreversible: true,
};
await Bun.write(join(host, "capabilities.json"), `${JSON.stringify(capabilitiesDocument, null, 2)}\n`);

// The browser side is the agent's to write (LF-62): the page loads /client.js, built from client.tsx at start-up.
await Bun.write(
  join(host, "client.tsx"),
  `// Write the browser client here: draw each placement named by ?placement=<id> into #app, and send its intents to
// the host. The host rebuilds /client.js from this file when it starts.
const status = document.getElementById("status");
if (status) status.textContent = "No client yet";
`,
);
await cp(new URL("./mcp-session.ts", import.meta.url).pathname, join(host, "mcp-session.ts"));
await cp(
  new URL("./fixtures/task-summary.a2ui.jsonl", import.meta.url).pathname,
  join(host, "task-summary.a2ui.jsonl"),
);
await cp(join(demo, "install-widget.ts"), join(host, "install-widget.ts"));
await cp(join(demo, "widgets/draft.ts"), join(host, "widgets/draft.ts"));
await cp(join(demo, "widgets/libraries.d.ts"), join(host, "widgets/libraries.d.ts"));

// 3. The starter replaces the demo's catalog, themes, design system and primitives.
await Bun.write(
  join(host, "app.ts"),
  `import {
  type CompiledValidator,
  compileValidator,
  type Manifest,
  type Result,
  validateCapabilities,
  validateCatalog,
} from "@arnilo/liveframe";
import { catalogV2 as starterCatalog, designSystem, themes } from "@arnilo/liveframe-starter";
import capabilitiesDocument from "./capabilities.json" with { type: "json" };
import { multiSelect } from "./primitives/multi-select.tsx";
import { rowPicker } from "./primitives/row-picker.tsx";

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

export { designSystem, themes };
export const catalog = valid(validateCatalog({
  ...starterCatalog,
  definitions: [...starterCatalog.definitions, multiSelect, rowPicker],
}));
export const capabilities = valid(validateCapabilities(capabilitiesDocument));
export const theme = themes[0];
export const designSystems = [designSystem] as const;

const validators = new WeakMap<Manifest, CompiledValidator>();
/** One validator per manifest object, compiled once. */
export function validatorFor(manifest: Manifest): CompiledValidator {
  let validator = validators.get(manifest);
  if (!validator) {
    validator = compileValidator({ catalog, capabilities, manifest });
    validators.set(manifest, validator);
  }
  return validator;
}
`,
);
await Bun.write(
  join(host, "styles.ts"),
  `import { styles } from "@arnilo/liveframe-starter";

const css = styles();
/** The four sheets the pages load, in order. */
export const sheets: Record<string, string> = {
  "/styles/base.css": css.base,
  "/styles/primitives.css": css.primitives,
  "/styles/theme.css": css.themes,
  "/styles/design-system.css": css.designSystem,
};
`,
);
await mkdir(join(host, "primitives"), { recursive: true });
for (const name of ["multi-select.tsx", "row-picker.tsx"])
  await cp(new URL(`./fixtures/${name}`, import.meta.url).pathname, join(host, "primitives", name));
await Bun.write(
  join(host, "primitives/index.tsx"),
  `import { implementationsV2 as starterImplementations } from "@arnilo/liveframe-starter";
import { multiSelectImplementation } from "./multi-select.tsx";
import { rowPickerImplementation } from "./row-picker.tsx";

export const implementations = [...starterImplementations, multiSelectImplementation, rowPickerImplementation];
`,
);

// 4. Render with the isolated runner, and preview a template widget the starter catalog accepts.
let server = await read(join(host, "server.ts"));
const patches: [string, string][] = [
  [
    `const runner = workerRunner();`,
    // The operator counts every runner call, so the transcript shows that a refused package ran no code (law 4).
    `const quickjs = await quickjsRunner();
  const runnerCalls: { id: string; version: string; hash: string }[] = [];
  const runner = {
    render: (...args: Parameters<typeof quickjs.render>) => {
      const [pkg] = args;
      runnerCalls.push({ id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash });
      return quickjs.render(...args);
    },
    close: () => quickjs.close(),
  };`,
  ],
  [
    `may: new Set(["demo.notify", "tasks.claim", "selection.select"])`,
    `may: new Set(["demo.notify", "tasks.claim", "selection.select", "tasks.archive"])`,
  ],
  [
    `"selection.select": ["selection.current"],\n};`,
    `"selection.select": ["selection.current"],\n  "tasks.archive": ["tasks.page", "selection.current", "tasks.digest"],\n};`,
  ],
  [
    `  const owners = new Map<string, string>();`,
    `  const owners = new Map<string, string>();\n  const archived = new Set<string>();`,
  ],
  [
    `return { items: tasks.slice(start, end).map(withOwner), more: end < tasks.length };`,
    `const open = tasks.filter((task) => !archived.has(task.id));
      return { items: open.slice(start, end).map(withOwner), more: end < open.length };`,
  ],
  [
    `  const dispatch = async (intent: Intent, who: Viewer, { placementId }: IntentContext): Promise<DispatchResult> => {
    started++;`,
    `  const dispatchCalls: { placement: string; intent: Intent }[] = [];
  const dispatch = async (intent: Intent, who: Viewer, { placementId }: IntentContext): Promise<DispatchResult> => {
    started++;
    dispatchCalls.push({ placement: placementId, intent });`,
  ],
  [
    `    } else return { ok: false };
    actions.push`,
    `    } else if (intent.name === "tasks.archive") {
      // A selection names rows by omission too: resolve it against the rows this viewer may act on, here.
      if (latencyMs) await Bun.sleep(latencyMs);
      const { mode, keys } = intent.args.rows as { mode: string; keys: string[] };
      const chosen = tasks.filter((task) => !archived.has(task.id) && keys.includes(task.id) === (mode === "include"));
      for (const task of chosen) archived.add(task.id);
      actions.push({ placement: placementId, name: intent.name, args: intent.args });
      return { ok: true, value: { archived: chosen.length } };
    } else return { ok: false };
    actions.push`,
  ],
  [
    `      "/client.js": () => new Response(bundle, { headers: { "Content-Type": "text/javascript" } }),`,
    `      "/client.js": () => new Response(bundle, { headers: { "Content-Type": "text/javascript" } }),
      // The operator's log: every dispatch call, every runner call and the host events, oldest first.
      "/debug/log": () => Response.json({ dispatchCalls, runnerCalls, events }),`,
  ],
  [
    `readDraft(new URL("./widgets/hello/", import.meta.url).pathname)`,
    `readWidget(new URL("./widgets/hello/", import.meta.url).pathname)`,
  ],
  [`import { readDraft } from "./widgets/draft.ts";`, `import { readWidget } from "./widgets/draft.ts";`],
];
for (const [before, after] of patches) {
  if (!server.includes(before)) throw new Error(`server.ts no longer contains: ${before}`);
  server = server.replace(before, after);
}
server = `import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";\n${server}`;
await Bun.write(join(host, "server.ts"), server);

const guide = await read(join(root, "docs/getting-started.md"));
for (const name of ["manifest", "template", "scenarios"]) {
  const block = new RegExp(`\`\`\`json file=widget/${name}\\.json\\n([\\s\\S]*?)\`\`\``).exec(guide);
  if (!block) throw new Error(`docs/getting-started.md has no widget/${name}.json block`);
  await Bun.write(join(host, "widgets/hello", `${name}.json`), retarget(block[1] ?? ""));
}

// 5. The MCP config the agent registers: the host's catalog and capabilities, the isolated runner, its own preview,
// and the shared library the operator supplies (`libraries/rows`, also installed on the running host: see the brief).
await cp(new URL("./library/rows", import.meta.url).pathname, join(host, "libraries/rows"), { recursive: true });
await copyRetargeted(
  new URL("./library/rows/manifest.json", import.meta.url).pathname,
  join(host, "libraries/rows/manifest.json"),
);
// The agent completes this config: as prepared, `liveframe mcp` refuses it (LF-26).
await Bun.write(
  join(host, "mcp.config.ts"),
  `import { pack } from "@arnilo/liveframe/pack";
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { capabilities, catalog } from "./app.ts";
import { previewRoutes } from "./preview.ts";
import { readDraft } from "./widgets/draft.ts";

const rows = pack(await readDraft(new URL("./libraries/rows/", import.meta.url).pathname), {
  catalog,
  capabilities,
});
if (!rows.ok) throw new Error(JSON.stringify(rows.errors));

const config: AuthoringConfig = {
  catalog,
  capabilities,
  libraries: [rows.value],
  async preview(binding) {
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, routes: await previewRoutes(binding) });
    return { url: new URL("/preview", server.url).href, close: () => server.stop(true) };
  },
};

export default config;
`,
);

// 6. Plan 042 Task 8's inputs: a 1,003-node element document to stream (the stream-loop bench's own document),
// and a template draft whose scenarios carry about 1.2 MB of sample notes, over the 1 MiB inline draft bound.
await Bun.write(join(host, "stream/session.elements.json"), JSON.stringify(streamLoopDocument(1_000)));
const notes = join(host, "drafts/notes");
for (const name of ["manifest.json", "template.json"])
  await copyRetargeted(new URL(`./fixtures/notes-draft/${name}`, import.meta.url).pathname, join(notes, name));
const note = (i: number) => ({
  id: `n${i}`,
  text: `Note ${i}: ${"follow up with the team about the rollout. ".repeat(9)}`,
});
await Bun.write(
  join(notes, "scenarios.json"),
  `${JSON.stringify(
    [
      { name: "few", params: { title: "Today", notes: [note(1), note(2)] }, context: {}, data: {} },
      {
        name: "many",
        params: { title: "Backlog", notes: Array.from({ length: 3_000 }, (_, i) => note(i)) },
        context: {},
        data: {},
      },
    ],
    null,
    2,
  )}\n`,
);

// 7. Plan 049 Task 11's stored documents for `liveframe check` (LF-63): two placements and a theme, all valid except
// one placement whose pin is not a package hash.
const stored = join(host, "stored");
const placement = (id: string, hash?: string) => ({
  id,
  slot: "home.main",
  widget: { id: "hello", version: "1.0.0", ...(hash ? { hash } : {}) },
  params: { name: "Ada" },
});
await Bun.write(join(stored, "placements/home.json"), `${JSON.stringify(placement("home"), null, 2)}\n`);
await Bun.write(
  join(stored, "placements/pinned.json"),
  `${JSON.stringify(placement("pinned", "sha256-PINNED-BY-HAND"), null, 2)}\n`,
);
await Bun.write(join(stored, "theme.json"), `${JSON.stringify(themes[0], null, 2)}\n`);

// 8. Install from the archives.
const demoManifest = JSON.parse(await read(join(demo, "package.json")));
await Bun.write(
  join(host, "package.json"),
  `${JSON.stringify(
    {
      name: "liveframe-agent-acceptance-host",
      private: true,
      type: "module",
      scripts: { start: "bun server.ts", typecheck: "tsc --noEmit" },
      dependencies: {
        ...Object.fromEntries(Object.entries(archives).map(([name, path]) => [name, `file:${path}`])),
        react: demoManifest.dependencies.react,
        "react-dom": demoManifest.dependencies["react-dom"],
        "react-aria-components": demoManifest.dependencies["react-aria-components"],
      },
      devDependencies: {
        "@modelcontextprotocol/client": demoManifest.devDependencies["@modelcontextprotocol/client"],
        "@modelcontextprotocol/server": demoManifest.devDependencies["@modelcontextprotocol/server"],
        "@types/bun": demoManifest.devDependencies["@types/bun"],
        "@types/react": demoManifest.devDependencies["@types/react"],
        "@types/react-dom": demoManifest.devDependencies["@types/react-dom"],
        playwright: demoManifest.devDependencies.playwright,
        typescript: demoManifest.devDependencies.typescript,
      },
    },
    null,
    2,
  )}\n`,
);
run(["bun", "install"], host);
run(["bun", "run", "typecheck"], host);

console.log(
  `Host ready: ${host}\nStart it: cd ${host} && bun server.ts   (http://127.0.0.1:3300)\nThen install the library: bun install-widget.ts libraries/rows`,
);

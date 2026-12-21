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
 * Plan 056 Task 7 extends the host for the 0.5.0 acceptance paths: `region` (the slot kind, LF-52), the two layout
 * widgets, an installed status-card template package and MCP configs with and without the authoring hooks (LF-57,
 * LF-56), a live source route and resolver (LF-61), the bound stream fixture and `digest-run.ts` (LF-54, LF-58,
 * LF-59), and the demo client page, so the layout page can be rearranged.
 *
 *   timeout 900s bun scripts/agent-acceptance/prepare.ts --out <empty dir outside the repo>
 */
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import catalogV2Json from "../../packages/starter/src/catalog.v2.json" with { type: "json" };
import { themes } from "../../packages/starter/src/themes.ts";
import { streamLoopDocument } from "../../src/__tests__/fixtures/stream-loop.ts";
import {
  type Result,
  selectionSchema,
  str,
  validateCapabilities,
  validateCatalog,
  validateManifest,
} from "../../src/index.ts";
import { pack } from "../../src/pack/index.ts";
import { packageDirs, readManifest, root } from "../release/packages.ts";
import { stagePackage } from "../release/publish-manifest.ts";
import editManifestJson from "./fixtures/edit-template/manifest.json" with { type: "json" };
import editScenariosJson from "./fixtures/edit-template/scenarios.json" with { type: "json" };
import editTemplateJson from "./fixtures/edit-template/template.json" with { type: "json" };
import boundManifestJson from "./fixtures/bound/ephemeral.manifest.json" with { type: "json" };
import boundBadJson from "./fixtures/bound/bad-bound.json" with { type: "json" };

const flag = process.argv.indexOf("--out");
const out = flag > 0 ? resolve(process.argv[flag + 1] ?? "") : "";
if (!out || out.startsWith(root)) throw new Error("--out must name a directory outside the repository");

const run = (args: string[], cwd: string) => {
  const proc = Bun.spawnSync(args, { cwd, stdout: "inherit", stderr: "inherit" });
  if (proc.exitCode !== 0) throw new Error(`${args.join(" ")} exited ${proc.exitCode}`);
};
const read = (path: string) => Bun.file(path).text();
const valid = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
};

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
  "client.tsx",
  "view.tsx",
  "tsconfig.json",
]) {
  await cp(join(demo, name), join(host, name));
}
// The embed route is outside the 0.5.0 acceptance paths; an empty page keeps the demo server self-contained.
await Bun.write(join(host, "embed.html"), "<!doctype html><html><body></body></html>\n");
await Bun.write(join(host, "embed-client.ts"), "export {};\n");
/** Every acceptance fixture's widget targets the host's catalog. */
const hostCatalogId = "starter.ui@2";
const retarget = (text: string) =>
  text
    .replaceAll('"catalogId": "starter.ui@1"', `"catalogId": "${hostCatalogId}"`)
    .replaceAll('"catalogId": "demo.ui@1"', `"catalogId": "${hostCatalogId}"`);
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

// The page loads /client.js, built from client.tsx at start-up (the demo's page and transport).
await cp(new URL("./mcp-session.ts", import.meta.url).pathname, join(host, "mcp-session.ts"));
await cp(new URL("./digest-run.ts", import.meta.url).pathname, join(host, "digest-run.ts"));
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
import { region } from "./primitives/region.tsx";
import { rowPicker } from "./primitives/row-picker.tsx";

function valid<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

export { designSystem, themes };
export const catalog = valid(validateCatalog({
  ...starterCatalog,
  definitions: [...starterCatalog.definitions, multiSelect, rowPicker, region],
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
for (const name of ["multi-select.tsx", "row-picker.tsx", "region.tsx"])
  await cp(new URL(`./fixtures/${name}`, import.meta.url).pathname, join(host, "primitives", name));
await Bun.write(
  join(host, "primitives/index.tsx"),
  `import { implementationsV2 as starterImplementations } from "@arnilo/liveframe-starter";
import { multiSelectImplementation } from "./multi-select.tsx";
import { regionImplementation } from "./region.tsx";
import { rowPickerImplementation } from "./row-picker.tsx";

export const implementations = [...starterImplementations, multiSelectImplementation, rowPickerImplementation, regionImplementation];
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
    `may: new Set(["demo.notify", "tasks.claim", "selection.select", "tasks.export"])`,
    `may: new Set(["demo.notify", "tasks.claim", "selection.select", "tasks.export", "tasks.archive"])`,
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
    `  const dispatch = (intent: Intent, who: Viewer, context: IntentContext): Promise<DispatchResult> => {`,
    `  const dispatchCalls: { placement: string; intent: Intent }[] = [];
  const dispatch = (intent: Intent, who: Viewer, context: IntentContext): Promise<DispatchResult> => {
    dispatchCalls.push({ placement: context.placementId, intent });`,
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
    `      "/resources": {
        POST: readPage,
      },`,
    `      "/resources": {
        POST: readPage,
      },
      // Read-only live preview source resolution for the authoring MCP server and digest-run (LF-61).
      "/preview-source": {
        POST: async (request: Request<"/preview-source">) => {
          const body: unknown = await request.json().catch(() => undefined);
          if (!isRecord(body) || typeof body.source !== "string" || !isRecord(body.params))
            return error("Expected { source, params }", 400);
          const read = reads[body.source];
          if (!read) return error("Source unavailable", 404);
          return Response.json(read(body.params, viewer));
        },
      },`,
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

// Two layout widgets with three slots each, for the LF-52/LF-55/LF-56 acceptance path.
for (const name of ["layout-stacked", "layout-columns"]) {
  const dir = join(host, "widgets", name);
  await mkdir(dir, { recursive: true });
  for (const file of ["manifest.json", "template.json", "scenarios.json"])
    await copyRetargeted(join(demo, "widgets", name, file), join(dir, file));
}

// 5. The MCP config the agent registers: the host's catalog and capabilities, the isolated runner, its own preview,
// and the shared library the operator supplies (`libraries/rows`, also installed on the running host: see the brief).
await cp(new URL("./library/rows", import.meta.url).pathname, join(host, "libraries/rows"), { recursive: true });
await copyRetargeted(
  new URL("./library/rows/manifest.json", import.meta.url).pathname,
  join(host, "libraries/rows/manifest.json"),
);

// The installed status-card template package (LF-57, LF-56) and the two hosts: with hooks, and without them.
const installed = join(host, "installed/status-card");
await mkdir(installed, { recursive: true });
const statusCatalog = valid(validateCatalog(catalogV2Json));
const statusCapabilities = valid(validateCapabilities(capabilitiesDocument));
const statusManifest = valid(
  validateManifest(
    { ...editManifestJson, catalogId: hostCatalogId },
    { catalog: statusCatalog, capabilities: statusCapabilities },
  ),
);
const statusPackage = valid(
  pack(
    { template: editTemplateJson, manifest: statusManifest, scenarios: editScenariosJson },
    { catalog: statusCatalog, capabilities: statusCapabilities },
  ),
);
await Bun.write(join(installed, "package.json"), `${JSON.stringify(statusPackage, null, 2)}\n`);
await Bun.write(
  join(installed, "ref.json"),
  `${JSON.stringify(
    { id: statusPackage.manifest.id, version: statusPackage.manifest.version, hash: statusPackage.hash },
    null,
    2,
  )}\n`,
);

await Bun.write(
  join(host, "mcp.base.ts"),
  `import { pack } from "@arnilo/liveframe/pack";
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import { quickjsRunner } from "@arnilo/liveframe-runner-quickjs";
import { capabilities, catalog } from "./app.ts";
import { previewRoutes } from "./preview.ts";
import { readDraft } from "./widgets/draft.ts";

const rows = pack(await readDraft(new URL("./libraries/rows/", import.meta.url).pathname), {
  catalog,
  capabilities,
});
if (!rows.ok) throw new Error(JSON.stringify(rows.errors));

export const base: AuthoringConfig = {
  catalog,
  capabilities,
  runner: await quickjsRunner(),
  libraries: [rows.value],
  async preview(binding) {
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, routes: await previewRoutes(binding) });
    return { url: new URL("/preview", server.url).href, close: () => server.stop(true) };
  },
};
`,
);
await Bun.write(
  join(host, "mcp.config.ts"),
  `import { appendFileSync } from "node:fs";
import type { AuthoringConfig } from "@arnilo/liveframe/preview";
import ref from "./installed/status-card/ref.json" with { type: "json" };
import installed from "./installed/status-card/package.json" with { type: "json" };
import { base } from "./mcp.base.ts";

const proposalsLog = new URL("./proposals.jsonl", import.meta.url).pathname;
let seq = 0;

const config: AuthoringConfig = {
  ...base,
  async loadPackage(request) {
    if (request.id === ref.id && request.version === ref.version && request.hash === ref.hash)
      return { package: installed };
    return undefined;
  },
  async proposeInstall(pkg) {
    const proposalId = \`prop-install-\${++seq}\`;
    appendFileSync(proposalsLog, \`\${JSON.stringify({ kind: "install", proposalId, id: pkg.manifest.id, version: pkg.manifest.version, hash: pkg.hash })}\n\`);
    return { proposalId };
  },
  async proposePlacement(input) {
    const proposalId = \`prop-placement-\${++seq}\`;
    appendFileSync(proposalsLog, \`\${JSON.stringify({ kind: "placement", proposalId, ...input })}\n\`);
    return { proposalId };
  },
  async resolvePreviewSource({ source, params }) {
    const response = await fetch("http://127.0.0.1:3300/preview-source", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, params }),
    });
    if (!response.ok) throw new Error("Preview source unavailable");
    return response.json();
  },
};

export default config;
`,
);
await Bun.write(
  join(host, "mcp.bare.config.ts"),
  `import { base } from "./mcp.base.ts";

// The same host without loadPackage, proposeInstall, proposePlacement or resolvePreviewSource (LF-57, LF-61).
export default base;
`,
);

// 6. Plan 042 Task 8's inputs: a 1,003-node element document to stream (the stream-loop bench's own document),
// and a template draft whose scenarios carry about 1.2 MB of sample notes, over the 1 MiB inline draft bound.
await mkdir(join(host, "stream"), { recursive: true });
await Bun.write(join(host, "stream/session.elements.json"), JSON.stringify(streamLoopDocument(1_000)));
await Bun.write(join(host, "stream/ephemeral.manifest.json"), `${JSON.stringify(boundManifestJson, null, 2)}\n`);
await Bun.write(join(host, "stream/bad-bound.json"), `${JSON.stringify(boundBadJson, null, 2)}\n`);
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
  `Host ready: ${host}\nStart it: cd ${host} && bun server.ts   (http://127.0.0.1:3300)\nInstall a library: bun install-widget.ts libraries/rows\nThe bound stream fixture is stream/bad-bound.json; use bun digest-run.ts stream <file>.`,
);

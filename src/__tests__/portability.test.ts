import { expect, test } from "bun:test";
import { tokenizer } from "acorn";

// Per-subpath exceptions from spec §13 and plan 006 Tasks 4, 7–9.
// Store reaches the packer through loadPlacement → verifyPackage.
const subpaths = [
  { path: ".", dependencies: false, loader: false, host: "none", globals: [] },
  { path: "sdk", dependencies: false, loader: false, host: "none", globals: [] },
  { path: "css", dependencies: false, loader: false, host: "none", globals: [] },
  {
    path: "authoring",
    dependencies: true,
    loader: false,
    host: "none",
    globals: ["TextEncoder", "TextDecoder", "URL", "console"],
  },
  { path: "runner-kit", dependencies: false, loader: false, host: "none", globals: [] },
  { path: "template", dependencies: false, loader: false, host: "none", globals: [] },
  { path: "surface", dependencies: false, loader: false, host: "none", globals: [] },
  { path: "host", dependencies: true, loader: false, host: "none", globals: ["setTimeout", "clearTimeout", "console"] },
  {
    path: "preview/capture",
    dependencies: false,
    loader: false,
    host: "none",
    globals: ["TextEncoder", "TextDecoder", "URL"],
  },
  { path: "conformance/react", dependencies: false, loader: false, host: "DOM", globals: [] },
  // The DOM adapter's suite, and the internal renderer cases it shares with `/conformance/react`: no framework.
  { path: "conformance/dom", dependencies: false, loader: false, host: "DOM", globals: [] },
  { path: "conformance/renderer", dependencies: false, loader: false, host: "DOM", globals: [] },
  {
    path: "conformance",
    dependencies: true,
    loader: true,
    host: "none",
    globals: ["setTimeout", "clearTimeout", "TextDecoder", "console"],
  },
  { path: "pack", dependencies: true, loader: false, host: "none", globals: ["TextDecoder", "console"] },
  { path: "store", dependencies: true, loader: false, host: "none", globals: ["console"] },
  { path: "store/fs", dependencies: false, loader: false, host: "filesystem", globals: [] },
  {
    path: "preview",
    dependencies: true,
    loader: true,
    host: "none",
    globals: ["setTimeout", "clearTimeout", "TextDecoder", "console"],
  },
  { path: "preview/worker", dependencies: false, loader: true, host: "Worker/self", globals: [] },
  { path: "preview/react", dependencies: false, loader: false, host: "DOM", globals: [] },
  { path: "react", dependencies: false, loader: false, host: "DOM", globals: [] },
  // The plain DOM adapter and its `<lf-surface>` element (`/dom`, `/dom/element`), whose modules `/react` also imports;
  // neither imports a framework (checked below).
  { path: "dom", dependencies: false, loader: false, host: "DOM", globals: [] },
] as const;

/** DOM subpaths that may import no framework. */
const frameworkFree = new Set<string>(["dom", "conformance/dom", "conformance/renderer"]);

const nonEcmascriptGlobals = new Set([
  "structuredClone",
  "TextEncoder",
  "TextDecoder",
  "URL",
  "URLSearchParams",
  "setTimeout",
  "setInterval",
  "clearTimeout",
  "queueMicrotask",
  "crypto",
  "atob",
  "btoa",
  "performance",
  "AbortController",
  "console",
]);

const globalObjects = new Set(["globalThis", "self", "window", "global"]);

function matrixGlobals(source: string): string[] {
  const tokens = [...tokenizer(source, { ecmaVersion: "latest", sourceType: "module" })];
  return [
    ...new Set(
      tokens
        // A property access such as `timers.setTimeout` reads a member, not the global; one on a global object does.
        .filter(
          (token, i) =>
            token.type.label === "name" &&
            (!/^\??\.$/.test(tokens[i - 1]?.type.label ?? "") ||
              globalObjects.has(source.slice(tokens[i - 2]?.start, tokens[i - 2]?.end))),
        )
        .map((token) => source.slice(token.start, token.end))
        .filter((name) => nonEcmascriptGlobals.has(name)),
    ),
  ].sort();
}

function checkMatrixGlobals(source: string, allowed: readonly string[], path: string): void {
  expect(
    matrixGlobals(source).filter((name) => !allowed.includes(name)),
    path,
  ).toEqual([]);
}

test("runtime_matrix_names_every_allowlisted_global", async () => {
  const expected = subpaths
    .filter(({ host }) => host === "none")
    .map(({ path, globals }) => [path, [...globals].sort()]);
  for (const file of ["README.md", "docs/spec.md"]) {
    const doc = await Bun.file(new URL(`../../${file}`, import.meta.url)).text();
    const matrix = doc.split("| Host-API-free subpath | Non-ECMAScript globals |")[1]?.split("\n\n")[0] ?? "";
    const rows = [...matrix.matchAll(/^\s*\| `([^`]+)` \| (none|`[^|]+) \|$/gm)].map(([, path, globals]) => [
      path,
      globals === "none" ? [] : [...(globals ?? "").matchAll(/`([^`]+)`/g)].map((match) => match[1]).sort(),
    ]);
    expect(rows, file).toEqual(expected);
  }
});

test("matrix_global_scan_rejects_unlisted_identifiers", () => {
  for (const name of nonEcmascriptGlobals) {
    expect(matrixGlobals(`${name};`)).toEqual([name]);
    expect(matrixGlobals(`${name}();`)).toEqual([name]);
  }
  expect(matrixGlobals(`/* URL */ "console"; \`URL \${TextEncoder}\``)).toEqual(["TextEncoder"]);
  expect(matrixGlobals("timers.setTimeout(run, 1); timers?.clearTimeout(handle);")).toEqual([]);
  expect(matrixGlobals("globalThis.setTimeout(run); new self.TextEncoder();")).toEqual(["TextEncoder", "setTimeout"]);
});

test("sdk_bundles_for_browser_without_host_apis", async () => {
  const bundle = await Bun.build({
    entrypoints: ["../sdk/index.ts", "../sdk/gen.ts", "../sdk/jsx-runtime.ts", "../sdk/jsx-dev-runtime.ts"].map(
      (path) => new URL(path, import.meta.url).pathname,
    ),
    target: "browser",
  });
  expect(bundle.success).toBe(true);
  expect(bundle.outputs).toHaveLength(4);
  for (const output of bundle.outputs) {
    // Relative filenames in bundle comments (`// src/template/document.ts`) are not DOM member access.
    const source = (await output.text()).replace(/^\/\/ .*$/gm, "");
    expect(source, output.path).not.toMatch(
      /\b(?:node|bun):[a-z/]|\b(?:require|eval|Function|Worker|fetch|XMLHttpRequest)\s*\(|\bimport\s*\(/,
    );
    expect(source, output.path).not.toMatch(
      /\b(?:document|window|process|Bun|Buffer|navigator|localStorage|sessionStorage|globalThis|self)\s*[.[]/,
    );
  }
});

test("css_bundles_for_browser_without_host_apis", async () => {
  const bundle = await Bun.build({
    entrypoints: [new URL("../css/index.ts", import.meta.url).pathname],
    target: "browser",
  });
  expect(bundle.success).toBe(true);
  expect(bundle.outputs).toHaveLength(1);
  for (const output of bundle.outputs) {
    const source = await output.text();
    expect(source, output.path).not.toMatch(
      /\b(?:node|bun):|\b(?:require|eval|Function|Worker|fetch|XMLHttpRequest)\s*\(|\bimport\s*\(/,
    );
    expect(source, output.path).not.toMatch(
      /\b(?:document|window|process|Bun|Buffer|navigator|localStorage|sessionStorage|globalThis|self)\s*[.[]/,
    );
  }
});

// Exact pinned-dependency snippets: two Buffer paths (one guarded, one in an
// unused type checker), plus text emitted by transforms we never enable.
const pinnedSnippets = [
  "return Buffer.isBuffer(v);",
  'typeof Buffer !== "undefined" ? {\n  decode(buf) {\n    const out = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);',
  'this.tokens.appendCode("__reactstandin__regenerateByEval(key, code) {this[key] = eval(code);}");',
  'this.raiseRecoverable(errorPos, "Trailing comma is not allowed in import()");',
  `prefix += \`var \${resolvedName} = require("\${path}");\`;`,
  `this.importsToReplace.set(path, \`require('\${path}');\`);`,
  `let requireCode = \`var \${primaryImportName} = require('\${path}');\`;`,
  "this.tokens.appendCode(' = require(\"flow-enums-runtime\")');",
  "var enterModule = require('react-hot-loader').enterModule;",
  "var reactHotLoader = require('react-hot-loader').default;",
  "var leaveModule = require('react-hot-loader').leaveModule;",
];

async function scanHostApiFree(root: string): Promise<void> {
  const forbidden =
    /\b(?:require|eval|Function|Worker|fetch|XMLHttpRequest)\s*\(|\b(?:document|window|process|Bun|Buffer|navigator|localStorage|sessionStorage|globalThis|self)\s*[.[]/;
  const transpiler = new Bun.Transpiler({ loader: "tsx" });
  for await (const path of new Bun.Glob("**/*.{ts,tsx,js,jsx}").scan(root)) {
    if (path.split("/").includes("__tests__")) continue;
    // Declarations hold types only, including `import("...")` type references.
    if (path.endsWith(".d.ts")) continue;
    // Only the CLI reads catalogs and writes generated modules; the SDK emitter remains host-free.
    if (path.startsWith("cli/")) continue;
    // The file-store subpath is the explicit filesystem exception in spec §13.
    const subpath = subpaths
      .filter((entry) => path.startsWith(`${entry.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0];
    if (subpath?.host === "filesystem") continue;
    // The backend worker subpath is the explicit Worker/self exception in spec §13.
    const workerSubpath = subpath?.host === "Worker/self";
    const source = await Bun.file(`${root}${path}`).text();
    if (!subpath || subpath.host === "none")
      checkMatrixGlobals(transpiler.transformSync(source), subpath?.globals ?? [], path);
    // Relative specifiers such as "./in-process.ts" are not process member access.
    let executable = source.replace(/\bfrom\s+(["'])\.\.?\/[^"'\n]+\1/g, 'from ""');
    // dist/pack/sucrase.js is the bundled sucrase transform: pinned third-party code, so its known
    // generated-code strings are removed and the rest is scanned. The bundle may import nothing.
    if (path === "pack/sucrase.js") {
      expect(transpiler.scanImports(source), path).toEqual([]);
      for (const snippet of pinnedSnippets) executable = executable.replaceAll(snippet, "");
    }
    const checked = workerSubpath
      ? executable.replace(/\b(?:Worker|self)\b/g, "workerScope")
      : subpath?.host === "DOM"
        ? executable.replace(/\b(?:document|window|navigator|localStorage|sessionStorage)\b/g, "domScope")
        : executable;
    expect(checked, path).not.toMatch(forbidden);
    // Spec §7.5 permits dynamic imports only in the backend package loader.
    if (!path.startsWith("preview/load.")) expect(source, path).not.toMatch(/\bimport\s*\(/);
    // Only the packer's syntax tools may be external; their browser bundle is checked below.
    for (const dependency of transpiler.scanImports(source)) {
      if (
        subpath?.host === "DOM" &&
        !frameworkFree.has(subpath.path) &&
        [
          "react",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "react-dom",
          "react-dom/client",
          "react-dom/server",
        ].includes(dependency.path)
      )
        continue;
      if (path.startsWith("pack/bundle.") && ["sucrase", "acorn"].includes(dependency.path)) continue;
      expect(dependency.path, path).toMatch(/^\.\.?\//);
      expect(dependency.path, path).not.toContain("proof/");
    }
  }
}

test("src_is_host_api_free", async () => {
  await scanHostApiFree(new URL("../", import.meta.url).pathname);
  const bundle = await Bun.build({
    entrypoints: [new URL("../index.ts", import.meta.url).pathname],
    target: "browser",
  });
  expect(bundle.success).toBe(true);
});

test("compiled_output_is_host_api_free", async () => {
  const root = new URL("../../dist/", import.meta.url).pathname;
  if (!(await Bun.file(`${root}index.js`).exists())) throw new Error("dist/ is missing: run `bun run build`");
  await scanHostApiFree(root);
});

test("portability_scan_excludes_only_dom_subpaths", async () => {
  const manifest = (await Bun.file(new URL("../../package.json", import.meta.url)).json()) as {
    exports: Record<string, unknown>;
  };
  const codeSubpaths = Object.keys(manifest.exports)
    .filter((key) => !key.includes("*") && !key.endsWith(".json") && !key.endsWith(".bundle.js"))
    .map((key) => (key === "." ? "." : key.slice(2)));
  const domOwned = subpaths.filter(({ host }) => host === "DOM").map(({ path }) => path);
  expect(domOwned.sort()).toEqual([
    "conformance/dom",
    "conformance/react",
    "conformance/renderer",
    "dom",
    "preview/react",
    "react",
  ]);
  // `/dom/element` is covered under the framework-free `dom` entry.
  expect(codeSubpaths).toContain("dom/element");
  expect(frameworkFree.has("dom")).toBe(true);
});

test.each(subpaths.filter(({ host }) => host === "none"))(
  "host_api_free_subpaths_bundle_clean: $path",
  async ({ path, dependencies, loader, globals }) => {
    const bundle = await Bun.build({
      entrypoints: [new URL(path === "." ? "../index.ts" : `../${path}/index.ts`, import.meta.url).pathname],
      target: "browser",
      metafile: true,
    });
    expect(bundle.success).toBe(true);
    if (!bundle.metafile) throw new Error("Missing pack bundle metafile");
    for (const input of Object.keys(bundle.metafile.inputs)) {
      expect(input).not.toMatch(/node_modules\/(?:commander|tinyglobby|mz|pirates)\//);
    }
    expect(bundle.outputs).toHaveLength(1);
    const output = bundle.outputs[0];
    if (!output) throw new Error("Missing pack bundle output");
    let source = await output.text();
    checkMatrixGlobals(source, globals, path);
    // Exact pinned-dependency snippets, see `pinnedSnippets`.
    const knownSnippets = pinnedSnippets;
    for (const snippet of dependencies ? knownSnippets : []) {
      // Verification tree-shakes the source-map codec used only during packing.
      if ((path === "store" || path === "host") && ![knownSnippets[0], knownSnippets[3]].includes(snippet)) continue;
      expect(source.includes(snippet), snippet).toBe(true);
      source = source.replace(snippet, "");
    }
    if (loader) {
      // Exactly one dynamic import, in the approved backend loader; never called in this browser scan.
      const dynamicImport = `import(\`data:text/javascript,\${encodeURIComponent(rewritten).replaceAll(".", "%2E")}\`)`;
      expect(source.split(dynamicImport)).toHaveLength(2);
      source = source.replace(dynamicImport, "");
    }
    // Relative filenames in bundle comments are not process member access.
    source = source.replace(/^\/\/ .*$/gm, "");
    expect(
      source.match(
        // Match host specifiers without mistaking the JSON Schema's `node: {` property for an import.
        /\b(?:node|bun):[a-z]|\b(?:require|eval|Function|Worker|fetch|XMLHttpRequest)\s*\(|\bimport\s*\(/,
      ),
    ).toBeNull();
    expect(
      source.match(
        /\b(?:document|window|process|Bun|Buffer|navigator|localStorage|sessionStorage|globalThis|self)\s*[.[]/,
      ),
    ).toBeNull();
  },
);

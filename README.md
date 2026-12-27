# Liveframe

[![CI](https://github.com/ashiqrniloy/liveframe/actions/workflows/ci.yml/badge.svg)](https://github.com/ashiqrniloy/liveframe/actions/workflows/ci.yml)

Runtime-composable UI for apps: people and AI agents install TSX widgets at runtime and the app's UI changes, with no deployment.

An app ships a small set of trusted **primitive components** and a **design system**. Widgets are ordinary TSX written against those primitives. Widget code runs on the app's backend; the browser only draws a validated tree with the app's own components, so the UI looks native and no widget code runs in the page.

Four rules, none of them optional:

1. Widget code never runs in the browser. Only the app's compiled primitives run there.
2. The UI tree is data, and it is validated before the renderer reads it.
3. Widget code never sets colours or raw CSS. Look comes from the design system; layout comes from token-constrained style props.
4. A widget never holds authority. Data is resolved and actions are run by the app, as the viewer.

[Getting started](docs/getting-started.md) · [Specification](docs/spec.md) · [How a surface is built](docs/model.md) · [Security model](docs/security.md) · [Compatibility](docs/compatibility.md) · [Changelog](CHANGELOG.md)

## Install

```bash
bun add @arnilo/liveframe
```

The workspace has four packages. The three optional companions share the core version and peer on `@arnilo/liveframe`. The A2UI converter joined the workspace in 0.4.0.

```bash
bun add @arnilo/liveframe-runner-quickjs   # an isolated runner for widget code you do not trust
bun add @arnilo/liveframe-starter          # a conforming catalog, React and DOM (/dom) primitives, themes and styles; React peers optional
bun add @arnilo/liveframe-a2ui             # convert an A2UI v0.9/v0.9.1 surface to element JSON
```

The [A2UI converter's guide](https://github.com/ashiqrniloy/liveframe/tree/main/packages/a2ui#readme) has the mapping and what it refuses.

Each peer is optional and only the subpaths that need it use it:

| Peer | Range | Needed by |
|---|---|---|
| `react`, `react-dom` | `^19.0.0` | `/react`, `/preview/react`, `/conformance/react` |
| `playwright` | `^1.49.0` | `liveframe preview capture`, the MCP server's `capture_preview` |
| `@modelcontextprotocol/server` | `^2.0.0` | `liveframe mcp` |

The backend subpaths (`/store/fs`, `/preview/worker`, the in-process package loader and the CLI) need Bun ≥ 1.4.2. The host-API-free subpaths need ES2022 plus only the globals listed below. The browser subpaths (`/css`, `/react`, `/dom`, `/dom/element`, `/preview/react`, `/conformance/react`, `/conformance/dom`) need any ESM bundler. The package ships compiled ES2022 JavaScript with `.d.ts` declarations and the published JSON Schemas; [spec §13](docs/spec.md#13-tech-stack-and-packages) has the runtime matrix and package contents.

| Host-API-free subpath | Non-ECMAScript globals |
|---|---|
| `.` | none |
| `sdk` | none |
| `css` | none |
| `authoring` | `TextEncoder`, `TextDecoder`, `URL`, `console` |
| `runner-kit` | none |
| `template` | none |
| `surface` | none |
| `host` | `setTimeout`, `clearTimeout`, `console` |
| `preview/capture` | `TextEncoder`, `TextDecoder`, `URL` |
| `conformance` | `setTimeout`, `clearTimeout`, `TextDecoder`, `console` |
| `pack` | `TextDecoder`, `console` |
| `store` | `console` |
| `preview` | `setTimeout`, `clearTimeout`, `TextDecoder`, `console` |

Paths are relative to `@arnilo/liveframe`; `.` is the root export. The `sdk` row includes `/sdk/gen` and both JSX runtimes; `/runner-kit.bundle.js`, `/validator.bundle.js` and `/surface.bundle.js` also need no non-ECMAScript globals. Entries include bundled dependencies: Acorn guards its unused `console` warning, and the packer's source-map codec optionally uses `TextDecoder` with a pure JavaScript fallback. Preview timers bound module loading, and the runner conformance cases reach them through the reference renderers; capture needs the Encoding and URL APIs. Authoring reaches capture. Source, compiled output and browser bundles are checked against this table in CI.

## Quickstart

A catalog, its React implementations and a validator are all a surface needs. `compileValidator` takes the validated catalog, capabilities and manifest for one widget; `createRenderer` returns the `<Surface>` that draws a tree it has validated.

```tsx
import { type Catalog, compileValidator, defineComponent, obj, str, type UiTree } from "@arnilo/liveframe";
import { createRenderer, implement } from "@arnilo/liveframe/react";

const text = defineComponent({
  kind: "text",
  description: "One line of text.",
  props: obj({ value: str({ maxLength: 200 }) }),
  children: "none",
  variants: ["default"],
  defaultVariant: "default",
  slots: ["root"],
  events: {},
  styleProps: [],
  a11y: { role: "paragraph" },
});

const catalog = {
  format: "liveframe-catalog/1",
  catalogId: "acme.ui@1",
  description: "The app's primitives.",
  vocabulary: {
    colourRoles: ["text.primary", "surface.base", "accent.primary"],
    surfaceRoles: ["surface.base"],
    fillableRoles: ["accent.primary"],
    typographyRoles: ["body"],
    space: ["space.1"],
    radius: ["radius.control"],
    size: ["size.glyph"],
    breakpoints: ["bp.sm"],
    tones: { default: "text.primary" },
    surfaceTypography: "body",
  },
  definitions: [text],
} as const satisfies Catalog;

const capabilities = { format: "liveframe-capabilities/1", sources: {}, actions: {} };
const manifest = {
  format: "liveframe-manifest/1",
  id: "hello",
  version: "1.0.0",
  catalogId: catalog.catalogId,
  params: obj({}),
  state: obj({}),
  context: obj({}),
  initialState: {},
  sources: {},
  actions: [],
};

const Text = implement(text, ({ props, slot, style }) => (
  <p className={slot("root")} style={style}>
    {props.value}
  </p>
));
const { Surface } = createRenderer({ catalog, implementations: [Text] });
export const validator = compileValidator({ catalog, capabilities, manifest });
const identity = { id: "acme", version: "1.0.0" };

/** Draw a validated tree that the app's backend rendered. */
export function Hello({
  tree,
  onIntent,
}: {
  tree: unknown;
  onIntent: (intent: { type: "setState" | "action" }) => void;
}) {
  return (
    <Surface
      tree={tree}
      validator={validator}
      theme={identity}
      designSystem={identity}
      onIntent={onIntent}
      fallback={null}
    />
  );
}

export const tree: UiTree = {
  format: "liveframe/1",
  catalogId: catalog.catalogId,
  surfaceId: "hello",
  revision: 1,
  root: { id: "root", kind: "text", props: { value: "Hello from Liveframe" } },
};
```

Widgets are authored separately with the [SDK](docs/sdk.md), which exports `render()` and the JSX runtime and emits the tree `Hello` receives. The [preview guide](docs/preview.md) shows the backend runners that execute widget code, and the [package guide](docs/packages.md) shows how a rendered widget becomes an immutable package a host stores and places.

For streaming updates, `diffTrees(prev, next)` emits an optional `liveframe/tree-patch/1` patch on the backend. The browser host accepts it with `validatePatched(base, patch, validator)`, which returns what `applyPatch` followed by a whole validation returns. When the base is a tree the same validator accepted, it checks only what the patch touched, and `<Surface>` does not walk the result again:

```ts
import { diffTrees, validatePatched } from "@arnilo/liveframe";

const next = {
  ...tree,
  revision: 2,
  root: { id: "root", kind: "text", props: { value: "Hello again" } },
};
const patch = diffTrees(tree, next);
if (patch.ok) {
  const updated = validatePatched(tree, patch.value, validator);
  if (updated.ok) Hello({ tree: updated.value, onIntent: () => {} });
}
```

## What is in the package

| Import | Holds |
|---|---|
| `@arnilo/liveframe` | Definition, catalog, theme, design-system, UI-tree and tree-patch formats; `validateTreePatch`, `diffTrees` (with `{ fine: true }`, per-prop and array-splice operations), `applyPatch` and `validatePatched`; the validator; the recipe resolver; `LiveframeFailure` and `LiveframeError`; the schema builders, including `handle()`, a form for host-issued handles to the collections and files `capabilities.resources` declares; `localeRecordSchema`, the locale record templates format from |
| `@arnilo/liveframe/sdk` | The JSX runtime (`/sdk/jsx-runtime`, `/sdk/jsx-dev-runtime`), intent helpers, `render()`, `renderElements()`, `renderBound()` (an agent's surface bound to host data) and `streamElements()` |
| `@arnilo/liveframe/sdk/gen` | The host-side emitters behind `liveframe gen`: `generate()`, `generateDefinitions()`, `generateElementsSchema()`, `generateTemplateSchema()` and `generateDigest()` (the agent digest, `liveframe gen --digest`) |
| `@arnilo/liveframe/react` | The renderer: `createRenderer()`, `<Surface>`, `implement()` (with `{ portal: true }` / `PortalProps`) and the re-exported drag helpers (`reorderable`, `dragSource`, `dropTarget`, `childKey`); `<Surface>` takes `resources`, `viewState`/`onViewState` and `uploads` |
| `@arnilo/liveframe/surface` | The framework-independent surface core under `/react` and `/dom`: `createSurfaceCore()`, node contexts and local state, shortcut dispatch and listing (`snapshot().shortcuts`, `shortcut()`, `ariaKeyShortcuts`), drag/drop context checks, validated page reads (`resource(prop)`), view state, uploads and `createTransport()` |
| `@arnilo/liveframe/css` | The scoped CSS projection (`baseCss`, `structureCss`, `themeCss`, `designSystemCss`), `registeredProperties` and the class, style, scope and variable helpers; the host inserts sheets |
| `@arnilo/liveframe/pack` | Package and scenario formats, structural validators, `pack()`, `verifyPackage()`, `checkPackages()`, `classifyPackageChange()` (what an upgrade asks for), `canonicalJson()` and `packageHash()` |
| `@arnilo/liveframe/store` | Record formats, the `Store` interface with its paged listing and optional `load`, `memoryStore()`, `loadPlacement()`, the customization helpers `resolvePlacement()`, `diffPlacement()` and `rebasePlacement()`, and `recordMigrations` (what `liveframe migrate` applies) |
| `@arnilo/liveframe/host` | `renderPlacement()`, `renderPlacements()`, `handleIntent()`, `dependents()` and `linked()`: the ordered, stateless request-time render and intent pipeline (with `verifyHandle`, the app's check of every handle in an action's arguments), and which placements a change touches; `renderCache()`, which runs a widget once for viewers with equal inputs; `toServedRecord()`, `reviveServed()`, `memoryServedStore()` and `createSession()`, which keep a served surface across replicas |
| `@arnilo/liveframe/store/fs` | `fileStore(dir)`, which reads and writes the file system |
| `@arnilo/liveframe/preview` | The `Runner` interface and its optional `renderMany`, `renderAll()`, `inProcessRunner()`, `templateRunner()` and `createPreview()` |
| `@arnilo/liveframe/authoring` | Fifteen typed authoring operations without MCP; the host supplies its runner and any optional hooks |
| `@arnilo/liveframe/runner-kit` | `renderModule()` and `linkPackage()`, the in-sandbox half of a runner, and `validatorFor()`, the one validator per package that the host and the reference runners share |
| `@arnilo/liveframe/template` | `validateTemplate()`, `renderTemplate()` and the expression language of template widgets |
| `@arnilo/liveframe/runner-kit.bundle.js` | The kit, SDK and validator as one import-free ES module for isolates |
| `@arnilo/liveframe/validator.bundle.js` | The root exports as one import-free ES module for hosts that validate without rendering |
| `@arnilo/liveframe/surface.bundle.js` | The root exports and `/surface` as one import-free ES module for clients that draw without a browser |
| `@arnilo/liveframe/preview/capture` | Capture as bytes with a pluggable backend |
| `@arnilo/liveframe/dom` | The plain DOM adapter: `createDomRenderer()` (with `isolation: "shadow"` and `sheets`), `implement()`, `place()`, `openOverlay()`, `chordOf()`, `applePlatform()`, and the drag helpers (`reorderable`, `dragSource`, `dropTarget`, `childKey`), with no framework |
| `@arnilo/liveframe/dom/element` | The `<lf-surface>` custom element over `/dom`: `defineSurfaceElement()` (registers only when called; shadow mode by default) |
| `@arnilo/liveframe/preview/worker` | `workerRunner()`, which needs the `Worker` global |
| `@arnilo/liveframe/preview/react` | `<Preview>` |
| `@arnilo/liveframe/conformance` | Host-API-free catalog, design-system, store, served-store, runner, intent-endpoint and native-renderer suites |
| `@arnilo/liveframe/conformance/react` | The renderer suites and `conformancePage()` |
| `@arnilo/liveframe/conformance/dom` | The same renderer cases against `/dom` implementations, and `domConformancePage()` |
| `@arnilo/liveframe/schemas/<format>.json` | The JSON Schema for every format |

The [spec](docs/spec.md#13-tech-stack-and-packages) defines each subpath's contract.

## Use it with a coding agent

`liveframe mcp` is an [MCP](https://modelcontextprotocol.io) server over stdio that lets a coding agent read your catalog, write a draft widget and look at its renders. It is authoring only: no tool installs, places or approves a widget, or runs an action.

1. Install the optional peers: `bun add -d @modelcontextprotocol/server`, and `bunx playwright install chromium` if the agent should capture screenshots.
2. Write a config module that default-exports an `AuthoringConfig` (your `catalog`, `capabilities`, `runner` and, for captures, a `preview(binding)` that starts your `<Preview>` page). [`examples/demo-host/mcp.config.ts`](https://github.com/ashiqrniloy/liveframe/blob/main/examples/demo-host/mcp.config.ts) is a working one.
3. Register it with the agent. For Claude Code, put this in `.mcp.json` in your app; Claude Desktop and other clients use the same `mcpServers` shape in their own config file:

```json
{ "mcpServers": { "liveframe": { "command": "bunx", "args": ["liveframe", "mcp", "./mcp.config.ts"] } } }
```

The client starts the server itself. The [MCP guide](docs/mcp.md) covers the fifteen tools, captures and errors.

## Guides

- [The model](docs/model.md) — what runs where, and who owns each step
- [Formats and validation](docs/formats.md) — catalogs, themes, design systems, capabilities, manifests, trees
- [Writing widgets](docs/sdk.md) — the TSX SDK, intent helpers and `liveframe gen`
- [The renderer](docs/renderer.md) — primitives, implementations, `<Surface>` and intent handling
- [Styling](docs/styling.md) — recipes, the three sheets and scoped CSS
- [Localisation](docs/localisation.md) — locale through `context`, host-formatted text and what stays deterministic
- [Template widgets](docs/templates.md) — data-bound widgets as JSON, installable without a sandbox
- [The host pipeline](docs/host.md) — one ordered, stateless pipeline: load, resolve as the viewer, render, validate, diff; then check the intent, authorise, dispatch, record, re-render
- [Packages, stores and runners](docs/packages.md) — `pack()`, `fileStore`, choosing among `inProcessRunner`, `workerRunner`, `templateRunner` and `quickjsRunner`
- [Preview and capture](docs/preview.md) — preview sessions, `<Preview>` and `liveframe preview capture`
- [Conformance](docs/conformance.md) — the test kit for an app's catalog, styling, renderer, store and intent endpoint
- [Agent authoring over MCP](docs/mcp.md) — `liveframe mcp` and its fifteen tools
- [Agent walkthrough for the demo](docs/demo-agent.md) — author, capture, install and place a draft
- [Security model](docs/security.md) — what is validated where, and what is not a sandbox
- [Security checklist](docs/security-checklist.md) — what the library checks and what your app must do, row by row
- [Compatibility](docs/compatibility.md) — what a version bump may change
- [Migrating to 0.3.0](docs/migration-0.3.md) — each break with before, after and a checklist
- [What 0.3.0 gives adopters](docs/adopters-0.3.md) — each adopter request, its shipped API and its limit
- [Migrating to 0.5.0](docs/migration-0.5.md) — each break with before, after and a checklist, and how to check stored documents
- [What 0.5.0 gives adopters](docs/adopters-0.5.md) — each adopter request, its API and its limit
- [Migrating to 0.6.0](docs/migration-0.6.md) — who must act, and what is new
- [What 0.6.0 gives adopters](docs/adopters-0.6.md) — each addition and repair, its API and its limit

## Status

Liveframe is pre-1.0. The latest published release is `0.6.0` (2026-12-28). See the [release notes](CHANGELOG.md), [migration guide](docs/migration-0.6.md), [adopter notes](docs/adopters-0.6.md) and [what 0.6.0 changes](docs/compatibility.md#060). The [compatibility policy](docs/compatibility.md) covers the public API, formats and on-disk `fileStore` layout.

## Development

```bash
bun install
bun run check   # build, generated output, typecheck, lint, format, tests
```

Repository layout, roadmap and plans: [`roadmap.md`](https://github.com/ashiqrniloy/liveframe/blob/main/roadmap.md), [`plans/`](https://github.com/ashiqrniloy/liveframe/blob/main/plans/README.md). Contributing with agents: [`AGENTS.md`](https://github.com/ashiqrniloy/liveframe/blob/main/AGENTS.md). Security reports: [`SECURITY.md`](SECURITY.md).

## License

MIT — see [`LICENSE`](LICENSE).

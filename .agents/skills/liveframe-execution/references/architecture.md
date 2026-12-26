# Architecture and placement

## Target

Spec §2 (the model), §3 (library vs app), §13 (packages).

```
widget TSX ──(app backend, app's sandbox)──► render() ──► validate ──► UI tree (JSON)
                                                                         │
browser: <Surface> draws it with the app's primitives, styled by recipes ◄┘
interactions: local · setState (re-run) · action (app operation)
```

One npm package with subpath exports:

| Subpath | Owns | Host APIs allowed |
| --- | --- | --- |
| `@arnilo/liveframe` | Formats, types, JSON Schemas, validator, recipe resolver | No |
| `/sdk` | JSX runtime, intents, `render()`, `liveframe gen` | No (the CLI entry may read files) |
| `/sdk/gen` | `generate()`, `generateDefinitions()` (the `liveframe gen` emitters) | No |
| `/pack` | `pack()`, `verifyPackage()`, `checkPackages()`, `rebindDependencies()` | No |
| `/store` | Record formats, `Store` interface (optional `load`, paged `listPlacements`), `Page`, `memoryStore()`, `loadPlacement()` | No |
| `/host` | `renderPlacement()`, `renderPlacements()`, `handleIntent()`, `dependents()`: the ordered, stateless request-time pipeline over injected effects; `toServedRecord()`, `reviveServed()`, `ServedStore`, `memoryServedStore()` and `createSession()` over them (spec §7.7) | No |
| `/store/fs` | `fileStore(dir)` | File system |
| `/preview` | `Runner` interface, `inProcessRunner()`, `createPreview()` | No |
| `/runner-kit` | `renderModule()`, `linkPackage()` (the in-sandbox half of a runner) | No |
| `/runner-kit.bundle.js` | The kit plus SDK and validator as one self-contained ES module | No |
| `/validator.bundle.js` | The root exports as one self-contained ES module | No |
| `/surface.bundle.js` | The root exports and `/surface` as one self-contained ES module, for a client without a browser | No |
| `/preview/capture` | `capture()`, `CaptureBackend`, `playwrightBackend(playwright)` | No |
| `/authoring` | `createAuthoring()`: the fifteen authoring operations (runner required; optional `loadPackage`, `proposeInstall`, `proposePlacement` and `resolvePreviewSource` hooks) | No |
| `/preview/worker` | `workerRunner()` | `Worker` global |
| `/preview/react` | `<Preview>` | Yes (React, DOM) |
| `/css` | Theme and design system → CSS custom properties and classes | No |
| `/surface` | `createSurfaceCore()`: arrival validation, revision rules, node contexts, intent completion, confirmation, local state, `when`/`bind`; validated page reads of handle props, view state, uploads through the app; `SurfaceFrame` and `createTransport()`, the client half of a host session | No |
| `/react` | `createRenderer()`, `<Surface>`, `implement()`, error boundaries, portals, focus continuity: an adapter over `/surface` | Yes (React, DOM) |
| `/dom` | `createDomRenderer()`, `implement()`, `place()`: the plain DOM adapter over `/surface`; client-only | Yes (DOM; no framework) |
| `/dom/element` | `defineSurfaceElement()`: packaged `<lf-surface>` custom element over `/dom`; importing registers nothing; client-only | Yes (DOM; no framework) |
| `/conformance` | `catalogSuite()`, `designSystemSuite()`, `storeSuite()`, `servedSuite()`, `runnerSuite()`, `hostSuite()`, `nativeRendererSuite()`, `ConformanceCase`, `ConformanceFailure` | No |
| `/conformance/react` | `rendererSuite()`, `rendererBrowserSuite()`, `conformancePage()` | Yes (React, DOM) |
| `/conformance/dom` | `domRendererBrowserSuite()`, `domConformancePage()` | Yes (DOM, no framework) |

Since 0.3.0 the repository is a Bun workspace: `packages/runner-quickjs` (`@arnilo/liveframe-runner-quickjs`) and `packages/starter` (`@arnilo/liveframe-starter`) release in lockstep with the core and peer on it; `packages/a2ui` (`@arnilo/liveframe-a2ui`, `fromA2ui()`, A2UI → element JSON, no dependency) joins them for 0.4.0. The core stays host-API-free and WebAssembly-free; the archive gate enforces it (`scripts/release/packages.ts`).

Placement rules:
- The library never ships a primitive implementation, a design system or a product component. Those live in apps, a demo host, or `proof/`.
- `src/` never imports `proof/`.
- A capability an app can supply through a hook (isolation sandbox, data, actions, storage backend, auth) is the app's, never the library's. The app's sandbox plugs in as a `Runner`; the reference runners are not isolation boundaries (spec §7.5). Liveframe ships the record formats, the `Store` interface and two reference stores; the backend, tenancy and approval stay the app's (spec §7.4).

## Today

- `src/index.ts` exports the formats, schema language, install validators, compiled tree validator, catalog change classifier and recipe resolver. A catalog's slot kind and a tree's slot nodes are checked in `src/validate/slots.ts`; adapters draw a slot through `fill`. Core modules live in `src/formats/`, `src/validate/`, `src/schema.ts`, `src/schema-json.ts` (the one schema-language → JSON Schema converter, shared by the root registry and `/sdk/gen`), `src/errors.ts` and `src/resolve.ts`. In `/template`, `src/template/format.ts` holds `localeRecordSchema` and the pure number and date formatting, and `src/template/link.ts` copies a template library's reached components into the dependent's table. `src/template/patch.ts` applies a bounded JSON-pointer patch (`set`, `insert`, `remove`) to a template and knows nothing of authoring. In `/sdk`, `src/sdk/strict-schema.ts` emits the strict structured-output form and `src/sdk/strict.ts` normalises its output before validation. In `/authoring`, `src/authoring/diff.ts` compares two versions with `classifyPackageChange` and `diffTrees`. `src/preview/local.ts` checks capture-time `local`. The agent evaluation harness is repository tooling in `scripts/agent-eval/`, never imported by `src/`.
- `package.json` exports `.`, `./schemas/*`, `./sdk`, `./sdk/jsx-runtime`, `./sdk/jsx-dev-runtime`, `./pack`, `./store`, `./store/fs`, `./preview`, `./preview/worker`, `./css`, `./surface`, `./react`, `./dom`, `./dom/element`, `./runner-kit.bundle.js`, `./validator.bundle.js`, `./surface.bundle.js`, `./preview/react`, `./conformance`, `./conformance/react` and `./conformance/dom`. `src/sdk/` owns elements, intents, the single-pass renderer and typed component generation; `src/cli/liveframe.ts` provides the Bun `liveframe gen` entry. The SDK has no host APIs or runtime dependencies.
- `src/pack/` ships inert packing and verification, and `change.ts` holds `classifyPackageChange`; `src/store/` ships record formats, `Store`, `memoryStore()` and `loadPlacement()`, with `fileStore(dir)` in `/store/fs`. Customization records live beside them: `revision.ts` (compare-and-set and history rules) and `customize.ts` (`resolvePlacement`, `diffPlacement`, `rebasePlacement`). `src/preview/` ships `Runner`, `RunnerOptions` and `inProcessRunner()`; `/preview/worker` ships `workerRunner()` with `close()`. Neither runner is a sandbox. Only `preview/load.ts` may dynamically import, for backend package loading. Sucrase 3.35.1 and Acorn 8.19.0 are runtime dependencies imported only by `pack/bundle.ts`.
- `src/css/` projects base/structure/theme/design-system sheets and provides slot, style, scope and variable helpers; `scope.ts` rewrites a sheet for `nested: true`, so a surface in a slot takes no rule from the surface around it. It has no host APIs or runtime dependencies; hosts insert/cache sheets and manage scope attributes. `docs/styling.md` covers loading, CSP, switching, preferences and the renderer contract. The proof host consumes `/css` through a thin adapter, with structural CSS owned by its app primitives; parity and warm-switch budgets are re-proved in plan 007.
- `src/surface/` is the framework-independent core (`createSurfaceCore`, node sharing, binding evaluation), plus the internal registry check (`registry.ts`) and implementation prop types (`implementation.ts`) both adapters share. `src/dom/` ships `/dom` (`createDomRenderer`, `implement`, `place`) and holds DOM rules `/react` also imports (`focus.ts`, `motion.ts`, `switching.ts`, `live.ts`, `breakpoints.ts`, and `overlay.ts`, whose `openOverlay` it exports); it imports no framework. `src/react/` ships `createRenderer()` and `implement()` as an adapter over it: the factory's `Surface` subscribes to a core per validator, keyed by node id, and adds error boundaries, scoped overlays, focus continuity and style switching. SSR/hydration are supported; app implementations own overlay behaviour, which `openOverlay` can pay for them. The proof host draws package-backed SDK widgets through `inProcessRunner()` and `/react`; the old proof renderer is removed. See `docs/renderer.md` and the renderer reference.
- `/conformance` ships runner-independent catalog, design-system, store, runner, host and native-renderer cases; `/conformance/react` ships server/browser renderer cases and the app-owned page host; `/conformance/dom` runs the same cases (defined once in `src/conformance/renderer/`) against `/dom` implementations. Coverage requires kind/variant examples, styled states and fixtures for app-declared overlay/text-input kinds. Both reference stores and the proof host pass; broken subjects fail their named rules. See `docs/conformance.md` and its compiled guide test.
- Preview sessions and `<Preview>` ship in `/preview` and `/preview/react`; see `docs/preview.md`. Other outsider guides are `docs/sdk.md` and `docs/packages.md`; proof widgets using the SDK live only in `src/__tests__/fixtures/widgets/`.
- Graft is the source of truth for file locations once code exists.

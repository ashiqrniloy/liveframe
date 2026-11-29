# Renderer and conformance

## Target

Spec §11 (renderer), §8 (interaction tiers). Roadmap Phase 4 (renderer) and Phase 5 (conformance).

- `createRenderer({ catalog, implementations })` runs the startup registry check (missing, duplicate or mismatched kind) and returns `{ Surface }`. `createRenderer({ catalogs: [{ catalog, implementations }, …] })` checks each catalog; a `Surface` uses the catalog its `validator` was compiled with, and a tree naming another catalog is `catalog-mismatch` at `/catalogId`.
- `<Surface tree validator theme designSystem onIntent fallback />` draws one surface. `validator` is the app's `CompiledValidator`; every arriving tree is re-checked with it.
- `implement(definition, Component)` binds a primitive. The component receives:
  - `props`, validated
  - `slot(name)`, the one recipe class for that slot (the root slot adds style-prop classes only)
  - `style`, the root's inline style-prop declarations
  - `emit(event, value?)`
  - `children`, already rendered
  - `items`, child node contexts with `id`, `kind`, `variant`, `props`, `slot(name)`, `style`, rendered `children`, `render()` (through the child's implementation) and `emit(event, value?)`, for collection primitives
  - `portal`, the scoped overlay container or undefined, only for an implementation declared with `implement(definition, Component, { portal: true })` (props type `PortalProps`)
- `<Surface>` renders its own wrapper and sibling portal container, both carrying `surfaceAttributes({ theme, designSystem, tree })`: scope attributes, `lf_surface` and, for responsive trees, `lf_container`. Node slots and parents of responsive nodes gain no scope classes.
- Arrival order: validate before reading any tree field, then compare revisions. A lower `revision` for the same `surfaceId` is ignored; a different `surfaceId` replaces the tree. Nodes render keyed by `id`, so focus, scroll and local state survive re-renders.
- An invalid tree renders `fallback` for the whole surface (never part of an invalid tree). An implementation that throws renders `fallback` at that node through an error boundary.
- `emit()` checks values against the definition's `carries`; a mismatch throws and raises no intent. `onIntent` receives complete intents: fill a missing `setState.value`, or fill action `args[bind]` / the `bindAll` object and remove the marker; apply an intent's `local` writes first (after confirmation), then fill `fromLocal` from local state, and strip both (`complete()`). `until: "revision"` writes revert on the next accepted revision. Preserve explicit state values; the host re-checks the filled intent.
- A tree's `focus` mark moves focus only on a later accepted revision whose mark changed, never on the first tree, and only inside the surface; a miss raises `focus-missed`. `shown` counts a node's drawn `when`-gated siblings that do not read it.
- Changing `theme` / `designSystem` runs the §6.4 switching sequence on the wrapper and portal together. Overlay exit motion, scroll lock and inert background are delivered by the app's implementations (e.g. React Aria) and proved by browser tests.
- Everything before drawing lives in the framework-free `@arnilo/liveframe/surface` core (`src/surface/`): arrival validation and revision rules, `NodeContext`s, `emit` checks and intent completion, single-flight confirmation, local state (`setLocal` never reaches `onIntent`), `when`/`bind` evaluation and node sharing. `/react` only maps contexts to elements; keep logic in the core.
- Contracts: `decision-logs/2026-10-24-0306-phase-4-renderer-and-preview-contracts.md`.
- Server-side rendering is supported.
- Tier 1 lives inside primitives. `setState` and actions go to `onIntent`, and the app passes the new tree back.
- Conformance: spec §13 defines the runner-independent cases, two subpaths, app-owned browser page and required fixture coverage. `/conformance` holds catalog, design-system and store suites; `/conformance/react` holds `rendererSuite()`, `rendererBrowserSuite()` and `conformancePage()`; `/conformance/dom` holds `domRendererBrowserSuite()` and `domConformancePage()`. The cases live once in `src/conformance/renderer/` and the two subpaths differ only in how they mount. The app supplies trees, locators and a Playwright `Page`, and declares its overlay and text-input kinds. The page records intents without dispatching actions.

Recommended, not required: build interactive primitives on React Aria for accessibility. Check its current API with `find-docs`.

## Today

- `@arnilo/liveframe/dom` (`src/dom/`) ships `createDomRenderer()` → `mount(container, options)` → `{ update, set, dispose }`, `implement(definition, draw, hooks?)` and `place()`: a framework-free, client-only adapter over the core that shares the registry check (`src/surface/registry.ts`) with `/react`. It draws only changed contexts, keyed by id, and carries `<Surface>`'s duties: error containment, focus continuity, the focus mark, keep-last, the switching sequence and motion, through the shared `src/dom/focus.ts`, `switching.ts` and `motion.ts` that `/react` also imports. `bench/dom.bench.ts` holds it to `/react`'s mount and patch cost; `docs/renderer.md` "Render without a framework" is its guide (`dom-guide.test.ts`).
- `@arnilo/liveframe/react` ships `createRenderer()` and `implement()`; `Surface` is returned by the factory. React and React DOM are optional peers. The registry is checked once; arrivals use the host's compiled validator before revision comparison.
- `src/react/` implements id-keyed nodes, complete frozen intents, whole-surface invalid-tree fallback, per-node client error boundaries, scoped portals and prop-driven theme/design-system switching.
- SSR and hydration are supported. `portal` is undefined until mount. Hydration draws each implementation once; after mount only `{ portal: true }` implementations draw again (a module-private context in `src/react/renderer.tsx`). A wrapper that rebuilds bindings (the conformance page and server suite) must keep the declaration. Server implementation errors escape `renderToString`; the host catches them and supplies fallback markup. Hydrating that replacement can recover by client rendering; successful SSR and invalid-tree fallbacks match.
- The proof host consumes packages through `inProcessRunner()` and the published renderer, with app-owned React Aria primitives. Tests cover the three tiers, state/focus/scroll retention, scoped overlays and lifecycle, switching, fallbacks and hydration. Text input bounds count code points rather than native UTF-16 units.
- `docs/renderer.md` is the outsider guide; `src/__tests__/fixtures/renderer-guide.tsx` is its compiled, server-tested example. `/conformance/react` ships `rendererSuite`, `rendererBrowserSuite`, `conformancePage` and the `BrowserFixtures`, `PageOptions` and `Styles` types. `docs/conformance.md` covers SSR-visible examples, development/profiling React, app-owned pages/locators, styled states and explicit overlay/text-input declarations. Proof implementations pass across both themes and design systems; mutants prove rejection. Initially-open proof dialogs remain a plan 010 Task 10 finding; lifecycle fixtures mount closed then open after the portal mounts.

# How a surface gets from code to the browser

This page explains the Liveframe model step by step: what happens between someone writing widget code and a user seeing and clicking it, and who is responsible for each step. It is explanatory. [`spec.md`](spec.md) is the normative design, and each step names its spec section.

The running example is an agent home page that shows a task queue widget, as in the Phase 0 proof.

## The four roles

| Role | Who it is | What it contributes |
|---|---|---|
| **Liveframe (LF)** | This library | Formats, the SDK, the validator, widget packaging, the record formats and reference stores, the style resolver and CSS projection, the React renderer and its interaction plumbing |
| **Host** | The app that adopts Liveframe | Its primitives (definitions and React code), its declared vocabulary, page shell, sandbox, data, state, actions, storage backend, approval and transport |
| **Author** | A person or an AI agent, at runtime | Widget code and manifests. A theme or design system may also come from an author rather than the host |
| **Browser** | The user's browser or webview | Runs only the host's compiled primitives plus Liveframe's renderer, and the projected CSS. It never runs widget code |

## Surfaces, not pages

Liveframe never renders a page. It renders **surfaces**. A surface is one widget placed in one slot of the app. The page itself (routes, header, navigation, the layout shell, which widgets are placed where) belongs to the host. A page is the host's shell plus any number of surfaces. A layout widget is a surface too: its slot nodes are places the host fills with other surfaces.

## The pipeline at a glance

```
 BUILD TIME (deploy)          INSTALL TIME (no deploy)          REQUEST TIME (every render)
 ───────────────────          ────────────────────────          ───────────────────────────
 Host: definitions            Author: widget TSX + manifest     Host: route → placements
       React primitives               + fixture scenarios        LF:   load, verify package + state
       declared vocabulary    LF:     preview via host runner    Host: resolve data, context
 LF:   typed SDK (gen)                ⟲ look, capture, change          → run widget in its runner
                              LF:     pack → package (hashed)    LF:   build tree, validate
                              Host:   approve, place, store      Host: send tree to the browser
                              Author/Host: theme + design system
                              LF:     validate, project 3 sheets
                              Host:   cache and load CSS         LF:   scope, style, draw the tree
                                                                 Browser: host primitives → DOM
                                                                 ⟲ intents back to the host
```

## Phase A — build time (once per deploy)

**A1. Host: define the catalog** (spec §5). One definition per primitive (`box`, `text`, `button`, `menu`…): props schema, children, events, variants, slots, style props and accessibility. Together they form a versioned catalog such as `acme.ui@1`. Liveframe supplies the definition format; the host decides which primitives exist.

**A2. Host: implement each primitive in React** (spec §11). Liveframe's `implement(definition, Component)` binds the primitive. The implementation receives validated `props`, `slot(name)` (one stable class for the slot in its current variant), `emit(event)`, and already-rendered children. The primitive exposes state through native semantics or state attributes and supplies its own structural CSS. This is the only app code that runs in the browser, and it ships compiled with the app.

**A3. LF: generate typed SDK components** (spec §7.2). `liveframe gen catalog.json --out src/widgets/ui.gen.ts` emits a typed component module — `<Button>`, `<Stack>`… — that widgets import by relative path, so `gap="13px"` fails to compile.

**A4. Host: declare the vocabulary** (spec §6.5). These are the colour roles, typography roles, tones and design-value names (`space.*`, `radius.*`, `size.*`, breakpoints) that every theme and design system must provide. The catalog carries it.

**A5. Host: declare its capabilities** (spec §7.1). Each action and data source the host offers, with a description and schemas. Authors and agents read them to learn what a widget may ask for, and the validator checks action arguments against them. They grant nothing: the host still authorises every read and action as the viewer.

Nothing after this point needs a deployment.

## Phase B — install time (runtime, no deploy)

**B1. Author: write the widget** (spec §7.1). A pure function `(params, state, data, context) → element tree`, which may import composed components (`TaskCard`, `QueueRow`) written as plain TSX. Its **manifest** declares the target `catalogId`, schemas for params, state and context, the initial state, the data sources it reads, and the actions it may invoke. The author also writes at least one **fixture scenario** (spec §7.3): named inputs such as `default`, `empty` and `failed`.

**B2. Author: preview and iterate** (spec §7.5). The host runs a Liveframe **preview session** on its backend, wired to the same **runner** (its sandbox) that production uses. Each edit packs a draft and renders it. The host's preview page mounts `<Preview>`, which draws the draft with the host's own primitives and CSS across scenarios, container widths, themes and design systems. `setState` works inside the session. Actions are shown in an intent log and never run. A person watches the page. An agent runs `liveframe preview capture <url>` and reads back screenshots and accessibility snapshots, then changes the code and captures again. The draft's code still never reaches the browser. See the [preview guide](preview.md).

**B3. LF: pack it** (spec §7.3). `pack()` checks the manifest and scenarios, transpiles the TSX, bundles the composed components it imports, and returns an immutable **package** identified by a SHA-256 hash. The package is exactly the last previewed draft, with the same hash. `pack()` never runs the widget.

**B4. Host: approve, place and store it** (spec §7.4). The host decides how widgets arrive (uploaded by a user, proposed by an agent, approved by an admin) and where each one is placed: for example, `queue@3` placed in the agent home's `main` slot with `params: { size: "large" }`. It may require the session's `check()`, which renders every scenario, to pass before approving. It then writes the package and the placement to its **store**: `fileStore(dir)` or `memoryStore()` from Liveframe, or its own database behind the same `Store` interface. Liveframe decides the record shapes and the checks; the host decides the policy and the backend.

**B5. Author or host: supply a theme and a design system** (spec §6.1–§6.2). Both are data. The theme holds colour and typography roles. The design system holds values and recipes, such as `button.ghost.label.hover → { textColor: "text.primary", … }`.
**LF** validates them on install: required roles are present, every `(kind, variant, slot, state)` resolves, value types are correct, and no colour comes from outside the theme. The host stores each one as a style record.

## Phase C — request time (a user opens the page)

**C1. Host: route and lay out the page.** The host's own React shell renders the header, sidebar and one region per placement. Each region needs a UI tree.

**C2. Host: gather the widget's four inputs** (spec §7.1, §8):
- `params` come from the placement;
- `state` is this placement's persisted widget state (for example `{ filter: "all", cursor: null, selected: "t-4812" }`), read from the store;
- `data` is each data source named in the manifest, **resolved as the viewer**. The widget never fetches anything itself;
- `context` holds host-provided facts such as the time and the container size.

**C3. Host: run the widget in its sandbox.** `loadPlacement()` reads the placement, its package and its state from the store and verifies all three (spec §7.4). The host renders the package through its **runner**: its own sandbox (an isolate or a separate process for untrusted code), or Liveframe's in-process or worker runner for trusted code. Inside it, the widget calls the Liveframe SDK.

**C4. LF: `render(widget, inputs, { validator, surfaceId, revision })`** (spec §7.2, §10):
1. calls the widget function. Composed components expand into primitives, so only catalog kinds remain;
2. builds the UI tree. Each node gets a key-path id (`root/queue/row:t-4812/claim`) and holds `kind`, `variant`, `props`, `style` (declared style props only) and `events`. Each event carries an intent as data, such as `{ type: "action", name: "tasks.claim", args: { id: "t-4812" } }`;
3. validates the tree as it builds it: kinds exist, props match their schemas, children are allowed, style props are declared and use tokens, actions are in the manifest, keys are unique and size limits hold;
4. returns `{ ok: true, value: UiTree }`, or `{ ok: false, errors }` — every typed `WidgetError` (`host-element`, `undeclared-action`…), up to a bound of 20.

**C5. Host: transport** (spec §9). The host sends the JSON tree (`format`, `catalogId`, `surfaceId`, `revision`, `root`) to the browser over HTTP, SSE, IPC or embedded in server-side rendering. Liveframe does not define the transport.

## Phase D — in the browser

**D1. LF: project three independent sheets** (spec §6.4). The implemented `/css` subpath provides `baseCss(catalog)`, `themeCss(theme, catalog)` and `designSystemCss(system, { catalog, registry })`, each returning `Result<string>`. Generate them when installed inputs change, on the backend or in the browser, and cache them by input. They contain CSS variables (`--lf-c-text_muted`, `--lf-v-space_3`…) and one stable class per `(kind, variant, slot)`, with state selectors. **Host** loads the sheets and applies `surfaceAttributes({ theme, designSystem, tree })` to each surface root — or, on `/dom` and `<lf-surface>`, passes `sheets` in `isolation: "shadow"` so an open shadow root adopts them with no sheet entering the document and hostile page CSS stays out. Themes and design systems select independent sheets, so N themes and M systems need N + M + 1 sheets for a fixed catalog. Surfaces nest only inside a slot node, through `fill`, with the nested sheets. See the [styling guide](styling.md) for loading, isolation, CSP and the renderer contract.

**D2. LF: `<Surface>` (`/react`), `mount()` (`/dom`) and `<lf-surface>` (`/dom/element`)** (spec §11). `createRenderer({ catalog, implementations })` in `@arnilo/liveframe/react`, `createDomRenderer({ catalog, implementations })` in `@arnilo/liveframe/dom`, and `defineSurfaceElement(renderer)` in `@arnilo/liveframe/dom/element` share one framework-free surface core (`@arnilo/liveframe/surface`). See [the renderer guide](renderer.md) for implementations, shadow isolation and host integration. The host mounts it in the placement's region. The renderer:
- re-checks the tree with the app's compiled validator before reading its fields, then ignores lower revisions for the same surface;
- looks up the host's React implementation for each node's `kind`;
- passes it validated props, `slot()` (recipe and root style-prop classes), `style`, rendered `children`, `emit()`, and a scoped `portal` to implementations declared with `{ portal: true }`; collection `items` expose each child's `id`, `kind`, `variant`, `props`, `slot()`, `style`, rendered `children`, `render()` and `emit()`;
- uses `styleDeclarations(style, catalog)` for token-constrained layout (`gap: var(--lf-v-space_3)`) and responsive classes;
- keys nodes by `id`, so focus, scroll and local state survive re-renders;
- renders a wrapper and sibling portal container with matching `surfaceAttributes({ theme, designSystem, tree })`, including `lf_surface` and `lf_container` for responsive trees; node slots carry no scope classes;
- draws the host's `fallback` for the whole surface if the tree is invalid; an implementation that throws falls back at that node only;
- checks emitted values against `carries` (a mismatch throws without raising an intent), fills missing `setState` values and action `args[bind]`, removes `bind`, then calls `onIntent` with the complete intent for the host to re-check.

**D3. Browser: the host's primitives produce the DOM.** The `button` implementation renders `<button class="lf_button_ghost_root …">`. The final DOM comes from the host's components; the look comes from the recipe classes and variables. Overlays retain the surface's scope through DOM ancestry or a portal container with matching scope attributes and classes; backdrop and content slots are siblings.

**D4. Rows beside the tree** (spec §11). A tree holds at most 5,000 nodes, so a long collection is not drawn into it. A source answers a **handle** instead: `{ $handle, of }`, a token the app's resolver issued for this viewer, naming a collection `capabilities.resources` declares with its `row` schema and `maxPage`. A primitive reads pages through `resource(prop).read({ cursor, limit })`, and the surface calls the app's fetcher (`<Surface resources>`). The fetcher runs with the viewer's own session, and the app's endpoint authorises every page. Before the read resolves, the surface checks every row against `row` and the page against `maxPage` and `pageBytes`. A page that fails never reaches the implementation: the node draws its fallback and the app gets `resource-rejected`. No page read raises an intent, and the widget never sees a row ([renderer guide](renderer.md#read-pages-of-a-handle)).

## Phase E — interaction (spec §8)

**Tier 1, local.** The user opens a menu. The host's `menu` primitive handles it in the browser. Nothing leaves the browser, and the widget does not re-run.

A widget can also declare **local state** in its manifest (`local`, `initialLocal`) and let nodes read it. A `setLocal` event writes one key in the browser, or adds, removes or toggles one member of a local array (a set of expanded rows, say), and the nodes' `when` (show or hide) and `bind` (replace a prop) expressions are evaluated again there, so a live filter over 50 rows makes no round trip and never reaches `onIntent`. The expressions are data from a closed operator list whose only inputs are `local` and the node's own props; the renderer checks every bound value against the prop schema before an implementation reads it (spec §8).

A widget may also offer **navigation**: `{ type: "navigate", to: "/tasks/42" }` on an event goes to the app's own router through `onNavigate`, never to the host, and only to targets the app's `capabilities.navigation` rule allows (spec §8).

**Tier 2, `setState`.** The user clicks the "Mine" tab.
1. **LF:** the renderer sees the event's intent `{ type: "setState", key: "filter", value: "mine" }` and calls `onIntent`.
2. **Host:** checks the intent was offered, authorises the write **as the viewer**, checks the key against the state schema, saves the new state to the store (`putState`), and repeats C2–C4.
3. **LF:** the new tree has `revision + 1`. The renderer reconciles it by `id`, so unchanged nodes keep their DOM, and ignores any older revision.

**Tier 3, action.** The user clicks "Claim".
1. **LF:** passes `{ type: "action", name: "tasks.claim", args: { id: "t-4812" } }` to `onIntent`.
2. **Host:** checks that the action is in the widget's manifest and the args match its schema, authorises it **as the viewer**, asks for confirmation if it is irreversible, and runs it. It then usually re-renders the widget so the data reflects the change.

3. **Host:** reports the outcome back as the `actions` input of the next render (`pending` while it runs, then `ok`, `failed` or `refused`, with an optional reason), so the widget can draw "Claiming…" and "Could not claim: name taken". The library stores none of it (spec §8).

A handle in an action's arguments, such as a collection for a bulk action or a file the user uploaded through the app's `uploads`, is checked by the app's `verifyHandle` before `authorize` (step H4a). Without `verifyHandle`, the action is refused (spec §7.7).

An intent carries no authority. It is a request the host may refuse.

**View state.** A primitive can remember things for the viewer, such as column widths, in the `viewState` its definition declares. The surface validates each write, redraws only that node and hands the whole map to the app's `onViewState`. The app stores it per user and passes it back as `viewState`, where a stored value that no longer fits is dropped. View state never reaches the widget, an intent or the host ([renderer guide](renderer.md#save-view-state-per-user)).

**Keyboard shortcuts, drag, drop and reorder.** None of these adds a fourth tier: each raises one of the node's own offered events through `emit`, so `setLocal` and `navigate` stay in the browser while `setState` and `action` follow confirmation, the emit queue and `checkOffered`. A node's `keys` declares chords from a closed grammar (`snapshot().shortcuts` lists what is on screen); a node's `drag` and `drop` declare typed scalar payloads that `checkOffered` re-checks against the served tree; and a `role: "reorder"` event carries `{ moved, before }` child keys verified against the origin's direct children, driven in primitives by the shared Pointer Events and keyboard helpers (`reorderable`, `dragSource`, `dropTarget`).

**Theme or design-system switch.** The host preloads the sheets, sets `data-lf-switching` on the surface's scope containers, changes `data-lf-theme` and/or `data-lf-ds` together, commits the styles, then removes the marker on the next animation frame. Transitions are suppressed; no widget re-runs, tree changes or slot-class changes occur.

## Phase F — the next launch (spec §7.4)

Nothing that changed at runtime lives in the app's code, so a relaunch only reads the store back:

1. **Host:** loads its active theme and design system from their style records, and LF validates and projects them (B5, D1).
2. **Host:** lists the placements for the page and calls `loadPlacement()` for each.
3. **LF:** verifies each record. The package hash and manifest must match, the params must fit the package's params schema, and the state must fit its state schema. A state that no longer fits, after the placement moved to a new widget version, is reset to the manifest's initial state, and the reset is reported. A tampered or corrupt record is an error, never run.
4. The page renders as in Phase C.

Rolling back a widget means pointing its placement at an older version. Packages never change once stored, so the older version is still there.

## Performance: where the time goes

A local interaction (tier 1) makes no round trip. A `setState` or action makes **one** round trip, the same as a conventional app that calls an API on a click. What Liveframe adds is CPU on the host: running the widget and validating its tree. It also sends UI instead of data. It is slower only than an app that handles the same interaction entirely in the browser. A theme or design-system switch is cheaper than in most apps, because it is CSS only.

Measured in the Phase 0 proof on the artifact-faithful agent home (679 nodes, 50 rows; 2026-10-22, the setup of `proof/tests/agent-home.bench.ts`, each step timed separately; `decision-logs/2026-10-22-1540-typescript-runtime-render-budget.md`):

| Step | Cost |
|---|---|
| `render()`: build and validate | ≈ 5.6 ms (8.3 µs per node) |
| The widget function itself (author TSX) | ≈ 0.12 ms |
| Validation alone | ≈ 3.2 ms |
| Building the tree | ≈ 2.1 ms |
| Checking the input data | ≈ 0.19 ms |
| `JSON.stringify` of the tree | ≈ 0.43 ms |
| Host `setState` round trip over local HTTP (max) | 7.7 ms |
| Design-system switch (max, warm) | 3.8 ms |

The author's code is about 2% of a render. The rest is library work done twice or needlessly, so a compiled language would not help: the tree is born in JavaScript, and moving it into WebAssembly would cost about as much as serialising it. Phase 1 must reach 3 µs per node. The levers, in order of payoff:

1. **One pass, compiled per catalog** (spec §10). Today the build pass checks every prop and the validator walks the whole tree again, interpreting schemas, building regexes per string and stringifying the tree to count its bytes. Generated straight-line checks, run once while the tree is built, remove most of that. Input data is checked once, when it is resolved, not on every render. This belongs in Phases 1 and 2.
2. **Budget against realistic sizes** (spec §7.1). The bench renders 50 rows; the real page shows a few at a time. Cost grows with node count, so widgets page or window their rows. A list longer than the node limit draws only the rows around the visible range ([pattern](sdk.md#lists-longer-than-the-node-limit)): a 20-row range change of a 200-row window is a 41-op patch, 13% of the tree's bytes, and commits in about 4 ms (`bench/streaming.bench.ts --production`).
3. **Skip re-renders when inputs are unchanged** (spec §8). The host caches on widget version plus a hash of the inputs.
4. **Patches or compression only when a measurement calls for them** (spec §9). 75 KB of repetitive JSON gzips small, and the spec already defers patches until measured.

Accepting a patch on the client is gated at 4,900 nodes: a one-row `set` patch, accepted with `validatePatched` against the tree the validator accepted last and then by the surface core (its reuse pass and context build), costs under 1 ms of CPU, against 7 ms with `applyPatch` and a whole walk (`bench/patched.bench.ts`). Only the touched nodes and their parent's children are visited, the children by identity alone; the first patch of a base builds its id index once.

| Step, one-row `set` at 4,900 nodes (Bun 1.4.5, host load 22–24, CPU time) | Cost |
|---|---|
| `applyPatch` then `validateTree` then `createSurfaceCore().accept` | 7.1 ms |
| `validatePatched` then `createSurfaceCore().accept` (gate: under 1 ms) | 0.66–0.73 ms |

A streamed surface is gated end to end: the loop of [Draw agent JSON while it streams](sdk.md#draw-agent-json-while-it-streams) with its client, over a 4,003-node document in 4-character chunks (`bench/stream-e2e.bench.ts`; `plans/evidence/046-stream-e2e.md`). The request's 0.4.0 loop took 16.0 s.

| Row, 4,003 nodes (Bun 1.4.5, host load 16–18, wall time) | Total | Updates | Bytes sent |
|---|---|---|---|
| One take per 1,024 characters (gate: under 500 ms and 1.5 times the document) | 154 ms | 226 | 2.26×; 1.34× with the multi-node `insert` (plan 050 Task 8, load 36) |
| A take after every change (recorded) | 1,018 ms; 965 ms after plan 050 Task 9 (2,682 ms before it at load 22, load 14 after); 239 ms (361 ms CPU) after plan 057 Task 9a, at load 3 | 4,002 | 4.36× |

Since plan 050 Task 9 a patched tree takes over its base's id index and id sets instead of copying them. Each update of a growing list still costs the client work that grows with that list: one copy of its children array and of the contexts drawn for them. The passes of `validatePatched` and of the surface core that compare its children by identity start after the children the patch kept in place at the front. So sending every change still grows with the square of the list, and a take per frame is the way to stream.

Request-time host pipeline measured in Plan 034 on the 204.6 KB `agent-home` code package (171.7 KB scenarios, 679 emitted nodes, `inProcessRunner()`, `verifiedPackages()` with deeply frozen install documents; Linux, Bun 1.4.4 under concurrent host load ~13–17, `bun --conditions liveframe:source bench/host.bench.ts`, CPU time):

| Step | Cost (`memoryStore` / `fileStore`) |
|---|---|
| `renderPlacement`, uncached | 39.6 ms / 29.6 ms |
| `renderPlacement`, `verified` cache hit | 14.0 ms / 15.4 ms |
| `renderPlacement`, skipped (same `renderKey`) | 4.6 ms / 3.9 ms |
| `loadPlacement`, uncached | 16.0 ms / 18.1 ms |
| `loadPlacement`, `verified` cache hit (`sameJson`) | 4.5 ms / 2.4 ms |
| Split: store reads (`getPlacement`, `getPackage`, `getState`) | 1.41 ms / 0.78 ms |
| Split: `verifyStoredPackage` + inputs (`verified` hit / `sameJson`) | 0.47 ms (`sameJson`: 0.26 ms) |
| Split: `bindSources` + fit | 0.43 ms |
| Split: `renderKey` (single-pass streaming SHA-256) | 0.51 ms |
| Split: `inProcessRunner().render` + host `validateTree` + `diffTrees` | 4.45 ms + 2.64 ms + 1.32 ms |

Viewers with equal inputs can share one render ([host guide](host.md#share-a-render-across-viewers)). With `renderCache()` on the wiring, 1,000 viewers of `agent-home` in their own scopes make no runner call after the first, and what each still pays is its own load, reads and `renderKey` (`bench/scale.bench.ts`, `memoryStore`, install documents not frozen; Bun 1.4.5 under host load 17–26, CPU time; `plans/evidence/050-baseline.md` row 2):

| Per viewer, 679 nodes | Cost |
|---|---|
| `renderPlacement`, no cache | 13.1–15.1 ms |
| `renderPlacement`, shared render (gate: under 9 ms) | 5.5–6.3 ms |
| `renderPlacement`, cache miss | 10.7 ms |
| Of a shared render: the lookup, the framing and R9 | about 0.06 ms |

An isolated runner's cost is mostly the sandbox, not the library. Inside the sandbox, the runner kit renders `agent-home` warm in 3.2–5.9 ms of CPU and with a new configuration (parse, compile, render) in 11–13 ms; the single-file bundle costs the same (`bench/runner-kit.bench.ts`). The QuickJS runner's warm render of the same widget is about 50 ms of wall time. Its `concurrency` option spreads renders across child processes: four children gave 2.3 to 4.9 times one child's renders per second (`bench/runner.bench.ts`; Bun 1.4.5, 16 logical CPUs, host load 12–27; both tables are in [Build a runner with the kit](packages.md#build-a-runner-with-the-kit) and [Choosing a runner](packages.md#choosing-a-runner)).

### What a surface costs in the browser

`<Surface>` and `/dom` beside hand-written, memoised React components that draw the same elements, classes and inline styles from the same tree data: the queue of `bench/fixtures/scale.ts` at the realistic size and at the node limit (`bench/surface-cost.bench.ts`, React's production build in headless Chromium; 2026-12-20, Ryzen 9 PRO 7940HS, 16 logical CPUs, host load 3; [record](https://github.com/ashiqrniloy/liveframe/blob/main/plans/evidence/057-surface-cost-final.md)). A mount is charged the style and layout its tree owes; an update to a surface is a `validatePatched` patch, and to the hand-written tree new row data. Ratios are to hand-written React.

| Row | Hand-written React | `<Surface>` | `/dom` |
|---|---:|---:|---:|
| Mount, style and layout included, 675 nodes | 5.6 ms | 9.9 ms (1.8×) | 8.2 ms (1.5×) |
| One-row update, 675 nodes | 0.3 ms | 0.7 ms (2.3×) | 0.6 ms (2.0×) |
| One-row update with focus inside, 675 nodes | 0.3 ms | 0.8 ms (2.7×) | 0.7 ms (2.3×) |
| Heap per node, 675 nodes | 940 B | 2,415 B (2.6×) | 1,304 B (1.4×) |
| Mount, style and layout included, 4,994 nodes | 49.7 ms | 84.0 ms (1.7×) | 71.7 ms (1.4×) |
| One-row update, 4,994 nodes | 1.2 ms | 1.7 ms (1.4×) | 1.6 ms (1.3×) |
| One-row update with focus inside, 4,994 nodes | 1.2 ms | 1.8 ms (1.5×) | 1.8 ms (1.5×) |
| Heap per node, 4,994 nodes | 825 B | 2,142 B (2.6×) | 1,177 B (1.4×) |

The heap per node is where a surface costs most. `/dom` keeps about half of what `<Surface>` keeps, so most of the difference is React's two components per node (the error boundary and the implementation) and their props, not the core: the core itself keeps 940–944 B per node (`bench/surface-core.bench.ts`, Bun). The table predates plan 057 Task 10b, which shares the `emit` and `resource` of a node that cannot use them: in a paired run against the commit before it, the heap per node at 4,994 nodes fell to 2,098 B for `<Surface>` (2.54×) and 1,129 B for `/dom`. A one-row update with focus inside the surface costs about what the same update costs without focus: the snapshot that keeps focus in place when an update removes the focused element walks only to the 32 tabbable elements nearest it on each side ([focus continuity](renderer.md#keep-focus-in-the-surface-when-a-row-disappears)). What an app controls is in [What a surface costs](renderer.md#what-a-surface-costs).

## Who owns what

| Concern | Liveframe | Host | Author | Browser |
|---|---|---|---|---|
| Which primitives exist | Definition format | Definitions and React code | — | Runs the compiled primitives |
| Page, routes, shell, placement | — | All of it | — | — |
| Widget code | SDK, JSX runtime, `render()`, validator, `pack()`, reference runners | Sandbox (its runner), approval | Writes widgets, manifests and scenarios | Never runs it |
| Preview | Sessions, `<Preview>`, `liveframe preview capture` | The preview page and its transport | Iterates on the draft | Draws the draft's trees |
| Data | — | Resolves sources as the viewer | Names sources in the manifest | — |
| State | Carries it as input and intents | Persists it per placement | Declares its schema and initial value | Local primitive state only |
| Persistence | Record formats, `Store` interface, reference stores, verification on load | Backend, tenancy, the active theme and design system | — | — |
| Actions | Carries intents as data | Authorises and executes | Names actions in the manifest | Raises the event |
| Look | Formats, resolver, three-sheet `/css` projection, slot/style/scope helpers | Declared vocabulary, primitive structural CSS, sheet loading and CSP, scope attributes, theme selection and switching | May supply themes and design systems as validated data | Applies scoped CSS, state selectors and environment preferences |
| Transport | — | All of it | — | Receives the tree |

## Where styling expressiveness is controlled

The look of a surface is controlled by four separate dials. Each belongs to a different role.

| Dial | Controls | Owner | Where in the pipeline |
|---|---|---|---|
| **1. Recipe and typography vocabulary** | Which properties a recipe or typography role may set | **Liveframe** (the format, validator and projection) | B5, D1 |
| **2. Recipe addresses** | Which `(kind, variant, slot, state)` keys exist, and that each slot is rendered | **Host** (catalog and primitive code) | A1, A2 |
| **3. Values** | The roles, design values and recipe contents | **Theme and design-system author** | B5 |
| **4. Composition** | Which primitives, variants and style props a widget uses | **Widget author** | B1 |

An author fills dials 3 and 4, and can only express what dials 1 and 2 allow.

The boundary between dials 1 and 4 is fixed (spec §6.2, `decision-logs/2026-10-22-0850-recipes-own-look-style-props-own-structure.md`): **recipes own the look, and style props own the structure.** Colour, borders, radius, padding, typography, shadow and motion are recipe and theme data, and change with the design system. Display mode, flex and grid layout, tracks, content alignment, size and position are style props chosen by the widget, and survive a design-system switch.

The Phase 0 parity work showed what this means in practice. The agent-home artifact's look gaps (`proof/GAPS.md`) were not missing primitives: they were missing look vocabulary (dial 1), or structure the widget had not yet expressed (dial 4).

# Phase 7 Part AM: Shortcuts, Drag and Drop, and Embedding

Depends on: plan [041](041-Phase-7-Part-AB-Request-Scope-And-0-4-1-Security-Hardening.md) Task 1 (the scope decision placed these items in 0.6.0, which now ships as 0.5.0), plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1 (the 0.5.0 scope-extension decision; `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md` exist from plan 043), plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md) (LF-50: the framework-free overlay helpers and the announcement queue that Tasks 5, 8 and 9 use) and plan [044](044-Phase-7-Part-AE-Intent-Boundary.md) (LF-22, LF-23, LF-42: the intent origin and the emit queue that a shortcut and a drop go through). Followed by plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md), whose nested-surface isolation (LF-52) builds on the isolation mode of Task 6. Source: [`requests/synapta-0.4.0-requests.md`](requests/synapta-0.4.0-requests.md), LF-46, LF-47 and LF-40.

## Objectives

- Approve one design for shortcuts, drag and drop, and embedding before any of them is built, and re-check this plan's citations against the tree after plan 049.
- Let a node declare keyboard shortcuts as data, from a closed key grammar, each raising an event the node already offers.
- Let the surface own shortcut dispatch, scope, conflicts and the text-input rule, and expose the list of shortcuts on screen.
- Let a tree declare drag sources, drop targets and reorderable collections as data, with a host check that accepts only payloads the served tree offered.
- Give primitive authors framework-free pointer and keyboard helpers for drag, drop and reorder, so keyboard reordering is never optional.
- Make `/dom` work inside a shadow root, and offer an isolation mode that keeps a host page's CSS out of a surface and a surface's sheets out of the host page.
- Ship a packaged `<lf-surface>` custom element over `/dom`, and a DOM registry for the starter kinds.

## Expected Outcome

- `plans/evidence/052-interaction-embedding-design.md` and an approved decision log fix the wire forms, validation rules, limits, isolation contract and spec text for every item below.
- A button node carries `keys: { "mod+s": { "event": "onPress" } }`. Pressing the chord with focus in the surface raises the same intent a click does, with the same origin, confirmation and host checks.
- A shortcut never fires from a text input without a modifier, during composition, on a disabled or inert node, or for an event that carries a value.
- `snapshot().shortcuts` lists every shortcut on screen, so an app can draw a shortcut sheet.
- A drop raises one intent that carries a payload some drag source in the served tree offered; `checkOffered` refuses any other value. A reorder raises one intent that carries the moved child and its new neighbour.
- Reorder and drop work from the keyboard through helpers the library ships, and `rendererBrowserSuite()` and `domRendererBrowserSuite()` fail a renderer where they do not.
- `defineSurfaceElement()` registers `<lf-surface>`. In shadow mode a page with hostile global CSS draws a conformant surface, and no surface sheet is added to the page's document.
- `@arnilo/liveframe-starter/dom` exports DOM implementations for every starter kind and passes `domRendererBrowserSuite()` inside the element.

This plan implements the keyboard, drag-and-drop and embedding part of the work added to 0.5.0 in roadmap Phase 7. Shortcuts and drag and drop add optional fields to the existing `/1` formats, as 0.4.0's interaction additions did: an older validator rejects them fail-closed. Embedding adds one subpath to the core and one to the starter. The shapes written into Tasks 2–9 are the proposal Task 1 puts to the owner. If the decision changes a shape, the affected task's criteria, files and tests are amended before it starts. Not shipped here: key sequences, drags between surfaces or windows, file drops (LF-49, plan [051](051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md)), server rendering for `/dom`, declarative shadow DOM, and isolation between nested surfaces (LF-52, plan 053). No version is bumped and nothing is published. Spec sections touched: §2 (the "something new" list), §5 (definitions and events), §6.4 (scoping, "Outside this projection"), §7.2 (SDK), §8 (interaction), §9 (wire format), §10 (validation), §11 (renderer), §13 (packages and conformance), §14 (renderers).

## Rules for every task

1. **The four laws bound every design.** A shortcut, a drag payload and a reorder are data the renderer interprets with fixed rules (law 1). Each reaches the host only as an intent for an event the node offered, and the host re-checks it against the served tree (laws 2 and 4). None of them carries colour or CSS (law 3). An isolation mode changes where sheets apply, never what a widget may set.
2. **Format chores.** Each format addition changes its TS type and JSON Schema together, adds corpus cases under `conformance/corpus/`, adds its rejections to the validator with a test each, and updates `generate`, `generateDefinitions`, `generateElementsSchema`, `generateTemplateSchema` and `generateDigest` where the form is authorable there (`src/sdk/gen.ts:298`, `:357`, `:637`, `:1118`, `:1632`).
3. **Register.** Each declaration change has an entry in `scripts/release/api/register-0.5.0.json`, or `register-0.5.0-starter.json` for the starter, both created by plan 050. A break needs a `changed` or `removed` entry, a heading in `docs/migration-0.5.md`, a CHANGELOG line and an adopter checklist in the same task.
4. **Primitives stay the app's.** The library ships data forms, checks and behaviour helpers. It ships no draggable list, no shortcut sheet and no component. The starter is a separate package and holds the only implementations.
5. **Shared browser helpers.** Code that touches the DOM and serves both adapters lives beside `src/dom/focus.ts` and `src/dom/motion.ts`, which `/react` already imports (`src/react/renderer.tsx:17-31`). If plan 048 gave such helpers another home, follow it and say so in the task notes.

## Handoffs from sibling plans

The sixteen plans of this family were drafted in parallel from one request document. These are the points the other plans' surveys raised that bear on this one. Settle each before the task it names starts. Where a sibling plan has changed since, its file wins and this list is amended.

- **One answer on `@scope` for this plan and plan [053](053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md).** Both need to know whether it is inside the spec's Baseline 2024 floor. Task 1 here checks it first and records the answer in its decision log; plan 053 reads it. **Answer (2026-12-08):** `@scope` is Baseline Newly available since 2025-12-09, outside the Baseline 2024 floor; no `scope` mode ships here, and plan 053 gets none unless it raises the floor. Plan 053 isolates nested surfaces in the light DOM and builds on Task 6; the test `nested_surfaces_are_a_recorded_limitation` stays for 053 to replace.
- **Plan [048](048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md)'s overlay helpers and announcement queue are a dependency** of Tasks 5, 8 and 9, and its choice of home for shared DOM helpers binds this plan. Its helpers are written to take the root from the node, so Task 6 changes only the older `ownerDocument` lookups.
- **Plan 048's helpers as delivered (2026-12-02).** `openOverlay(content, options: OverlayOptions): OverlayHandle` and `disposeOverlays(portal)` are in `src/dom/overlay.ts`, exported from `/dom`. `OverlayOptions` is `modal`, `restoreFocus`, `initialFocus`, `dismiss: { escape, outsidePress }` and `onDismiss`, and there is no `portal` option: `content` is the whole layer drawn into the portal, which the helper reads as `content.parentElement`. `close()` resolves after the exit motion. Announcements are each node's `announce(message, { priority })` (`NodeContext`, `DomNode`, `ImplementationProps`), not a surface method. `src/dom/live.ts` and `src/dom/breakpoints.ts` use `ownerDocument` only for `defaultView` and element creation, which a shadow root leaves correct.
- **Use plan [046](046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md)'s `portal` declaration** for the overlay kinds in Task 9's DOM registry.
- **A shortcut and a drop raise a node's own event**, so plan [044](044-Phase-7-Part-AE-Intent-Boundary.md)'s intent id, confirmation rule, emit queue and event rates apply unchanged. Add no second path to the host. An event whose intent is `setLocal` or plan 047's `navigate` stays in the browser: a `navigate` goes to `onNavigate` without confirmation, the queue or rates, so a shortcut or drop that navigates does the same.
- **`keys`, `drag` and `drop` join the reserved names** that the backlog item on `when`, `bind` and `focus` holds (plan 047 added no node field).
- **Tell plan [056](056-Phase-7-Part-AQ-Release-0-5-0.md) what ships.** The element is the subpath `/dom/element` and the registry is `@arnilo/liveframe-starter/dom`: no new package to claim. Task 9 makes the starter's React peers optional, so the release's peer-floor and archive gates need an install with no React.
- **Registers and guides come from plan [050](050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) Task 1.**

## Tasks

- [x] Task 1: Design shortcuts, drag and drop, and embedding, re-check the citations, and record the decision (LF-46, LF-47, LF-40)
  - Acceptance Criteria:
    - Functional:
      - Write `plans/evidence/052-interaction-embedding-design.md`. For each of LF-46, LF-47 and LF-40 it states the problem for any app, the wire form or API, every validation rule with its error kind and pointer, every limit, the spec text to add, and the law table (which law each addition touches and what rejects a violation).
      - It settles the findings recorded below, each with a recommendation, before Task 2 starts:
        1. **Shortcuts in the library at all.** `plans/requests/clay-adoption-requests.md:210` did not defer shortcuts: it records them as "considered and not filed", because an app's own catalog can carry a bounded `keys` prop today. The design says what a per-primitive prop cannot give (one conflict rule across nodes, the text-input rule, the list on screen, one behaviour in both adapters), or declines LF-46 with that page as the owner's answer.
        2. **Drag and drop against spec §2.** `docs/spec.md:25` names drag-and-drop as a reason an app adds a primitive. The design keeps the pointer and keyboard behaviour in the app's primitive (through helpers) and adds only the data forms and the host check, and it rewords §2 to say so.
        3. **Native drag and drop or Pointer Events** for the helpers, with the touch and keyboard consequences of each.
        4. **The custom element reverses a recorded rejection.** `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md` alternative 7 rejected a custom-element wrapper (registration is a global side effect) and starter DOM implementations (re-implementing React Aria behaviour is product work). The new log supersedes that alternative by name and says what changed: registration is an explicit call, and plan 048's overlay helpers exist.
        5. **Isolation modes.** Shadow root is the proposed mode. For `@scope` with a reset, the design records the at-rule's Baseline year against the spec's Baseline 2024 floor (`docs/spec.md:604`), states what a reset can and cannot stop (a hostile `!important` rule in light DOM), and decides whether a `scope` mode ships here, ships with plan 053's nested-surface isolation, or is declined.
        6. **Known leaks in shadow mode:** inherited properties, custom properties set on the host element, `rem` against the page's root font size, and `@property` rules, which a shadow tree ignores (`src/css/design-system.ts:638` emits `@property --lf-m`). Each gets a rule or a documented limit.
      - Re-check every `file:line` in this plan against the tree after plan 049 and amend the tasks. Plans 044, 047 and 048 change the intent origin, the event format, the surface core's emit path and the overlay helpers this plan cites.
      - Record the decision with `create-decision-log` as `decision-logs/<date>-shortcuts-drag-drop-and-embedding-for-0-5-0.md`, created only after the owner approves. A decline of any item is a valid outcome: the log names who owns the problem, and that item's tasks are closed as declined.
    - Performance: the design states the budget each later task gates: no added work on an arrival for a tree with no `keys`, `drag`, `drop` or reorder event; one key lookup per `keydown`; `checkOffered` for a drop within 2× its cost for a scalar-carrying event on the 679-node agent-home tree.
    - Code Quality: one design note and one decision log. No code.
    - Security: the law table is complete, and it names the rejection test each later task writes.
  - Approach:
    - Skills to Use:
      - `create-decision-log` — three format and API decisions that need the owner's explicit approval, one of which supersedes part of an accepted log.
      - `liveframe-execution` — the four laws and the references for formats, the renderer and conformance.
    - Library Documentation to Check Before Implementation:
      - MDN (`/mdn/content` through ctx7, checked 2026-11-22): `@scope (root) to (limit)` has an inclusive upper bound and an exclusive lower bound; `ShadowRoot.adoptedStyleSheets` takes constructed `CSSStyleSheet` objects built with `replaceSync`; `ShadowRoot.activeElement` is the focused element inside the shadow tree or `null`. The lookup did not return `@scope`'s Baseline year: confirm it (MDN compatibility table for `@scope`) before finding 5 is settled.
      - WAI-ARIA Authoring Practices, "Keyboard Shortcuts" and `aria-keyshortcuts` (W3C; read at design time and cite the revision).
    - Documentation Reviewed:
      - `plans/requests/synapta-0.4.0-requests.md` LF-40, LF-46, LF-47; `plans/requests/clay-adoption-requests.md:210`; `docs/adopters-0.4.md:101`; `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md` (F8, alternative 7).
      - `docs/spec.md:25`, `:604-606` (platform floor; "Outside this projection: shadow-DOM isolation"), §14 (`:2089-2111`).
      - `src/formats/tree.ts:80-104` (`IntentOrigin`, `UiNode`); `src/formats/catalog.ts:31-37`, `:71-114`, `:127-200` (the event fields, type and schema); `src/validate/offered.ts:25-74`; `src/surface/core.ts:1128-1175` (`emit`); `src/css/base.ts:24-37` and `src/css/surface.ts:9-51` (attribute scoping); `plans/backlog.md` "Revisit scoping only if nested surfaces become required".
    - Options Considered:
      - Three decision logs, one per item — rejected: the three share one release, one register and the helper placement rule, and plans 037–039 each recorded one log for several additions.
      - Build first and approve after, as plan 037 Task 1 was closed — rejected: its Compromises Made records that as a fault.
    - Chosen Approach:
      - One design note, one decision, then build to it.
    - API Notes and Examples:
      ```jsonc
      // The proposals the design starts from.
      { "id": "root/save", "kind": "button", "props": { "label": "Save" },
        "events": { "onPress": { "type": "action", "name": "doc.save", "args": {} } },
        "keys": { "mod+s": { "event": "onPress", "scope": "surface", "label": "Save" } } }
      { "id": "root/list/a", "kind": "card", "props": {}, "drag": { "type": "task", "value": "a" } }
      { "id": "root/done", "kind": "box", "props": {},
        "events": { "onDrop": { "type": "action", "name": "tasks.complete", "args": {}, "bind": "id" } },
        "drop": { "event": "onDrop", "accepts": ["task"] } }
      ```
    - Files to Create/Edit:
      - `plans/evidence/052-interaction-embedding-design.md`: new.
      - `decision-logs/<date>-shortcuts-drag-drop-and-embedding-for-0-5-0.md`: new, after approval.
      - This plan: amended citations and shapes.
  - Test Cases to Write:
    - n/a — design task. Every rule in the design names the test that a later task writes for it.
  - Notes (executed 2026-12-08):
    - Wrote `plans/evidence/052-interaction-embedding-design.md`: rules K (grammar, `keys`), X (dispatch), D (drag, drop), R (reorder), P (helpers), I (isolation), E (element), G (starter DOM registry), the four-laws table with each rejection test, the budgets and the spec text. The owner approved every recommendation, and the decision is recorded in `decision-logs/2026-12-08-2003-shortcuts-drag-drop-and-embedding-for-0-5-0.md`. It supersedes alternative 7 of the 0.4.0 rendering decision by name.
    - Findings: (1) LF-46 is built; (2) the gesture stays in the primitive, and §2 line 25 is reworded (design §12); (3) Pointer Events, not native drag and drop; (4) the element and the starter's DOM registry are in scope; (5) shadow mode only. `@scope` has been Baseline Newly available only since 2025-12-09, so it is outside the Baseline 2024 floor, and plan 053 reads that answer; (6) inherited properties get a `!important` host reset, `--lf-m` is registered with `CSS.registerProperty` because shadow-tree `@property` is not registered in any engine, and `rem` and `@font-face` are documented limits.
    - Citations re-checked against `a2a4d3e`, and every task's citations amended (design §1). The `validated` cache in `offered.ts` no longer exists: the accepted record in `src/validate/accepted.ts` replaces it.
    - Amendments to later tasks:
      - Tasks 2 and 4: the conflict and payload facts live in the accepted record, so a seeded patch walk (plan 046) needs no re-walk. `mod` and `ctrl` count as one chord. Punctuation chords take no `shift`.
      - Task 3: an absent element fails closed. Keys match on `key`, with a `code` fallback for letters and digits.
      - Task 4: the reason is `invalid-value`, not `not-offered`. The host counts gated sources.
      - Task 5: the helpers take the node, plus a `describe` callback for announcement text.
      - Task 6: `CSS.registerProperty`, and no `scope` mode.
      - Task 7: attributes pick from `options.themes` and `options.designSystems`.
      - Task 8: adds `meter` and `upload`.
      - Task 9: adds `dataTable`, `domImplementationsV2` and React-free re-exports, because the starter root imports React.
    - No code changed. No spec change in this task: each task lands its own spec text (design §12).

- [x] Task 2: Add a closed key grammar and a node `keys` field (LF-46)
  - Acceptance Criteria:
    - Functional:
      - A chord is `[mod+|ctrl+][alt+][shift+]<key>`, in that order only, so one chord has one spelling (design K.1–K.3: the arrows are `up`, `down`, `left`, `right`; the punctuation set is the eleven characters listed in K.2, and takes no `shift`). `<key>` is one of a closed list: `a`–`z`, `0`–`9`, `f1`–`f12`, `enter`, `escape`, `space`, `backspace`, `delete`, `home`, `end`, `pageup`, `pagedown`, the four arrows and a fixed punctuation set. `tab` is not a key. `mod` is Control, or Command on Apple platforms. There are no sequences.
      - A node may carry `keys`: a record of 1 to 8 chords, each `{ event, scope?, label? }`. `event` names an event in the same node's `events`. `scope` is `"surface"` (default) or `"node"`. `label` is a string of at most 80 characters for a shortcut sheet.
      - The validator rejects, at the entry's pointer: a chord outside the grammar (`invalid-prop`); an `event` the node does not offer (`undeclared-event`); an event whose definition `carries` is not `"none"` (`invalid-prop`); more than 64 shortcuts in one tree (`limit-exceeded`); and two nodes, neither with a `when` on it or on an ancestor, that declare the same chord at scope `"surface"` (`invalid-prop`), where `mod+x` and `ctrl+x` count as one chord (design question 8). The surface-scope chords are kept in the walk's accepted record (`src/validate/accepted.ts`), as `references` and `gated` are, so a patched walk seeded by plan 046 checks conflicts without a re-walk (design question 11). A shortcut may name an event of any offered intent type, `setLocal` included.
      - `render()`, `renderElements`, `streamElements` and `renderTemplate` accept the field and produce it unchanged. JSX authors write `keys={{ "mod+s": { event: "onPress" } }}`, typed so `event` must be one of the kind's value-less events.
      - `applyPatch` and `diffTrees` carry `keys` like any other node field.
    - Performance: `bench/validator.bench.ts` on a tree with no `keys` stays within 2% (decided with `bench/ab.ts`); the per-node cost of a present `keys` is recorded.
    - Code Quality: the grammar is one module in `src/formats/` with one parser used by the validator and the renderer; no regular expression is built from tree data.
    - Security: law 2 — a tree with a malformed chord is rejected before any renderer reads it. Law 4 — `keys` names an event and holds no intent of its own, so it cannot widen what the node offers. Each rejection above has a test.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` for the format chores.
      - `typescript-advanced-types` — the JSX `keys` type derived from a definition's value-less events.
    - Library Documentation to Check Before Implementation:
      - MDN `KeyboardEvent.key` and `KeyboardEvent.code` (which one a layout-aware match reads; the design's choice), fetched with `find-docs` at execution time.
    - Documentation Reviewed:
      - `src/formats/tree.ts:91-104` (node fields; `when`, `bind` precedent); `src/validate/tree.ts:144-155` (`totals`, the accepted record), `:227-243` (`checkFocus`: a post-walk check that knows which nodes are gated), `:312-318` (the seeded walk of plan 046), `:486` (`when` marks a node gated); `src/formats/catalog.ts:31-37`, `:71-114`, `:127-200`; plan 037 Tasks 2 and 5 (the last node-field and tree-field additions).
      - `plans/backlog.md` "Reserve `when`, `bind` and `focus` as prop names in catalogs": `keys` joins that list.
    - Options Considered:
      - A `keys` prop declared by each definition (the Clay note's route) — rejected by Task 1 unless finding 1 declines the item: the surface cannot see it, so it cannot apply one conflict rule or build the list.
      - A free-form chord string matched at dispatch — rejected: an agent gets no typed error for a chord that can never fire, and two spellings of one chord hide a conflict.
      - Shortcuts on the definition's event (every `button` shares one key) — rejected: the key belongs to what the widget's node does, not to the kind.
    - Chosen Approach:
      - A canonical grammar and a node field, checked in the tree walk; the certain-conflict check runs after the walk beside the `focus` check, which already has the gated set.
    - API Notes and Examples:
      ```ts
      export type Shortcut = { readonly event: string; readonly scope?: "surface" | "node"; readonly label?: string };
      export function parseChord(text: string): Chord | undefined; // undefined: not in the grammar
      export function ariaKeyShortcuts(chord: Chord, options: { apple: boolean }): string; // "Meta+S" | "Control+S"
      ```
    - Files to Create/Edit:
      - `src/formats/keys.ts`: new — the grammar, `parseChord`, the schema fragment.
      - `src/formats/tree.ts`, `schemas/` (generated): the `keys` node field.
      - `src/validate/tree.ts`: the per-node checks and the post-walk conflict check.
      - `src/sdk/` (the JSX runtime and `element-node.ts`), `src/sdk/elements.ts`, `src/sdk/stream.ts`, `src/template/`: accept and emit the field.
      - `src/sdk/gen.ts`: the five generators.
      - `conformance/corpus/`: valid and invalid cases; `src/__tests__/corpus.test.ts` picks them up.
      - `docs/spec.md` §5, §9, §10; `docs/formats.md`; `docs/sdk.md`; `CHANGELOG.md`; `scripts/release/api/register-0.5.0.json`.
  - Test Cases to Write:
    - `keys_chord_outside_the_grammar_is_invalid_prop`: fails if any string becomes a chord.
    - `keys_chord_has_one_spelling`: `shift+mod+s` is rejected; fails if modifier order is free.
    - `keys_event_must_be_offered_by_the_same_node`: fails if a shortcut can name another node's event or an unoffered one.
    - `keys_event_must_carry_nothing`: fails if a value-carrying event can be raised with no value.
    - `keys_same_surface_chord_on_two_ungated_nodes_is_rejected`, and `keys_same_chord_under_different_when_gates_is_accepted`.
    - `keys_over_the_tree_limit_is_limit_exceeded`.
    - Type test: `keys={{ "mod+s": { event: "onChange" } }}` on a text field fails to compile.
    - Generator drift: `bun run gen:check` covers the new forms.
  - Notes (executed 2026-12-08):
    - `src/formats/keys.ts` holds the grammar as one key table: `parseChord`, `chordText`, `conflictText` (`mod` read as `ctrl`), `ariaKeyShortcuts`, the `Shortcut` type, the `keys` JSON Schema fragment and `CHORD_PATTERN`, a Unicode-mode pattern built from the table for the published schemas only. The parser splits on `+` and walks the modifier order; it builds no pattern. `ChordName` (a template-literal union of every chord), `Shortcut` and `Shortcuts<E>` are exported from `/sdk`. `parseChord` and `ariaKeyShortcuts` stay internal: Task 3 decides their public home with `NodeContext.keys`.
    - `src/validate/keys.ts`: `compileKeys(events)` is the per-node check the compiled node check runs (the chord, the closed entry, `undeclared-event` against the node's own `events`, `invalid-prop` for a carrying event); `checkShortcuts` is the tree-level check (64 per tree, the ungated surface-chord conflict) that the whole walk, `rewalk`, the patched walk and `render()` run over collected entries. The accepted record gains `shortcuts` (`{ nodeId, chord, surface, path }`), seeded like `references` in `validatePatched` and `reframe`, so a patched walk checks conflicts without a re-walk.
    - The field reaches every path: `render()` (JSX attribute, byte count with `KEYS_MEMBER_BYTES`, record built in `seal`), element JSON and `streamElements` (`ELEMENT_KEYS`, reserved section names), templates (`keys` is literal data; `validateTemplate` runs the per-node check, `render()` the tree-level one), `applyPatch`/`diffTrees` (`set` fields and `ownChanged`), and `liveframe gen`: the JSX `keys?: _Shortcuts<…>` member (only on kinds with a value-less event), the element and template schemas, and the digest. `generateDefinitions` needed no change: definitions carry no node fields.
    - Two gaps the tests found beyond the file list: `src/surface/share.ts` reused a node whose `keys` changed (it now compares them), and a streamed snapshot could hold a conflict the walk rejects. A stream only appends, so the build's `tree()` now withholds a snapshot whose shortcuts break the tree's rules, as it withholds one past the byte budget.
    - Tests: `src/__tests__/keys.test.tsx` (15 tests, every case the task names plus byte parity, record parity with `render()`, the template, stream and patched paths, and `ariaKeyShortcuts`), seven `conformance/corpus/ui-tree/keys-*.json` cases, `keys` in `tree-rule-parity.test.ts`'s generated breaks, and `src/formats/keys.ts` in the schema publisher's drift copy. Register: `UiNode` and `TemplateNode` widened, `ChordName`, `Shortcut` and `Shortcuts` added, and the `ui-tree.json`, `tree-patch.json` and `template.json` reasons extended.
    - Spec: §5 (only `none` events take a shortcut), §7.2 (JSX `keys`, element JSON), §9 (the field, grammar and rules), §10 (the rejections and the record). `docs/formats.md`, `docs/sdk.md`, the CHANGELOG and the formats skill reference follow. `plans/backlog.md`'s reserved-names item now lists `keys` (design K.7).
    - Performance: `bench/validator.bench.ts` gains a recorded `keys.*UsPerNode` row (32 nodes with two shortcuts each, the 64 limit; it skips itself on a checkout that rejects `keys`, so `bench/ab.ts` can run it against the base). `bun bench/ab.ts HEAD bench/validator.bench.ts` (7 rounds, threshold 1.02, host load 14–44 on 16 CPUs) is inconclusive: no gated row fails, and every gated head/base interval straddles 1.02 (`agent-home.compiledCpuMs` 1.023 [0.779, 1.106], `core-queue.full.compiledCpuMs` 1.034 [0.934, 1.079], `synthetic-queue.compiledCpuMs` 0.848 [0.785, 1.106]); two rows are `unusable` because their control interval left 1 ± 0.02. The `keys.*UsPerNode` rows exist on head only. Re-run on a quiet host in Task 10's bench sweep.
    - Completed 2026-12-09, before the commit: the full `bun run check` found four gaps in this task. (1) The §10 failing-case matrix had no `keys` rule: `validator-rules.test.ts` gains it with three rows (a chord outside the grammar, an event the node does not offer, a surface chord on two always-rendered nodes), and `validator-baseline.json` gains their errors, additions only. (2) The §9 `keys` paragraph was over the spec's 160-word limit and is now two bullets. (3) The MCP tools' text contract (`mcp-texts.json`) now shows `keys` in the element schema and the generated types, and the harness package's hash, which bundles the SDK runtime. (4) The CHANGELOG line now names `UiNode`, `TemplateNode`, `ChordName`, `Shortcut` and `Shortcuts`, as `every_0_5_break_has_a_migration_heading_and_a_changelog_line` requires.
    - Finding for Task 3: after a patch the record's `shortcuts` hold the kept entries first, then the arrivals, so they are not in tree order and their `path`s may be stale (as `references`' are). Build the on-screen list and the first-wins order from the tree, not from the record.

- [x] Task 3: Dispatch shortcuts from the surface and expose the list (LF-46)
  - Acceptance Criteria:
    - Functional:
      - `SurfaceSnapshot` gains `shortcuts`: one frozen entry per shortcut of a rendered node (`nodeId`, `event`, `key`, `scope`, `label`), in tree order. A node hidden by `when` contributes none. `NodeContext` gains `keys`, so an implementation can set `aria-keyshortcuts` or draw a hint.
      - `SurfaceCore` gains `shortcut(key, focusedNodeId?)`, which picks the target and raises through the node's own `emit`, so the origin, `confirm`, the emit queue and `checkOffered` are exactly a click's. It returns whether a node was picked.
      - Scope and conflict rules, in order: a `"node"` shortcut whose node holds focus, innermost first; then `"surface"` shortcuts in tree order, the first one wins. Tree order comes from the tree, not the accepted record, whose entries a patch reorders (Task 2 notes). When more than one rendered node matched at the winning step, the core raises one `SurfaceEvent` `{ type: "shortcut-conflict", key, nodeIds }` per revision.
      - Both adapters listen for `keydown` on the surface's wrapper and portal only. They call `core.shortcut` unless: the event is composing or a repeat; focus is in a text input, `select` or editable element and the chord has no `mod`, `ctrl` or `alt`; the target node's element (its `domId`, looked up in the wrapper's root node) is disabled, `aria-disabled`, inside an `inert` subtree, or absent (design X.4–X.5: fail closed). A fired shortcut calls `preventDefault()`. Keys match on `KeyboardEvent.key`, with a `code` fallback for letters and digits (design question 7).
      - An app that wants a chord to work with focus outside the surface calls `shortcut()` itself; the library adds no document-level listener.
    - Performance: no listener work for a snapshot whose `shortcuts` is empty; the list is rebuilt only when an accepted tree or a local write changes which nodes render. `bench/selection.bench.ts` and the arrival rows of `bench/render.bench.ts` stay within 2% on a tree with no `keys`.
    - Code Quality: target selection lives in the core and is DOM-free; the DOM guards are one shared helper beside `src/dom/focus.ts` used by `/react` and `/dom`.
    - Security: law 4 — a shortcut cannot raise an event the node does not offer, and it cannot skip confirmation. Law 1 — the chord is matched against parsed data; nothing is evaluated.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - MDN `KeyboardEvent` (`isComposing`, `repeat`, `getModifierState`) and the `inert` attribute; React 19 `onKeyDown` on a wrapper and portal event bubbling (`find-docs`, record the version).
    - Documentation Reviewed:
      - `src/surface/core.ts:62-117` (`NodeContext`), `:121-212` (`SurfaceEvent`), `:215-227` (`SurfaceSnapshot`), `:308-337` (`SurfaceCore`), `:1128-1175` (`emit`), `:1613` (`build`); `src/dom/renderer.ts:186-189` (wrapper and portal), `:239-246` (`emitter`); `src/dom/focus.ts:58-84`; `src/conformance/renderer/browser.ts:23`, `:79` (`BrowserFixtures`, `browserCases`).
    - Options Considered:
      - A document-level listener per surface — rejected: two surfaces on a page would race, and the library would own a page-level keymap, which is the app's.
      - A `reservedKeys` option so the app can block chords — rejected: the app can decline to forward keys, and a listener on its own container can stop propagation before the surface's.
      - Let the adapter click the element — rejected: a primitive's click may mean something else, and a hidden or covered element would still fire.
    - Chosen Approach:
      - The core selects and emits; adapters only translate a `keydown` and apply the DOM guards.
    - API Notes and Examples:
      ```ts
      core.snapshot().shortcuts; // [{ nodeId: "root/save", event: "onPress", key: "mod+s", scope: "surface", label: "Save" }]
      core.shortcut("mod+s");    // true when a node was picked
      ```
    - Files to Create/Edit:
      - `src/surface/core.ts`, `src/surface/index.ts`: `shortcuts`, `keys`, `shortcut()`, the new event.
      - `src/dom/keys.ts`: new — `chordOf(event)`, the text-input and disabled guards.
      - `src/dom/renderer.ts`, `src/react/renderer.tsx`: the listeners.
      - `src/conformance/renderer/browser.ts`: a `shortcuts` fixture and four cases (dispatch, scope, conflict, text input); `src/conformance/dom/suite.ts` and `src/conformance/react/browser.tsx` pick them up.
      - `packages/starter/src/implementations.tsx`: `aria-keyshortcuts` on `button`, `link` and `menuItem`; `examples/demo-host`: the fixture.
      - `docs/spec.md` §8, §11; `docs/renderer.md` (a "Keyboard shortcuts" section with a shortcut-sheet example); `docs/conformance.md`; `CHANGELOG.md`; the register.
  - Test Cases to Write:
    - `shortcut_raises_the_same_intent_and_origin_as_emit`: fails if the path differs from a click's.
    - `shortcut_on_a_confirm_event_waits_for_confirm`: fails if a shortcut skips confirmation.
    - `node_scope_wins_over_surface_scope_when_it_holds_focus`, `surface_scope_takes_the_first_in_tree_order_and_reports_the_conflict`.
    - `hidden_node_is_not_listed_and_does_not_fire`.
    - Conformance, both adapters: `shortcut_dispatches`, `shortcut_scope`, `shortcut_conflict_is_reported`, `shortcut_does_not_fire_in_a_text_input_without_a_modifier` (and does with `mod`).
    - `shortcut_skips_disabled_inert_composing_and_repeat`: one assertion per guard.
  - Notes (executed 2026-12-08):
    - `src/surface/shortcuts.ts` holds the DOM-free half: `ShortcutEntry`, `nodeShortcuts` (a context's frozen `keys`), `drawnShortcuts` (the list, walked from the rendered contexts in tree order, so a patch's reordered record never decides order; a faulted node lists none), `pickShortcut` (node scope by key path, innermost first, then the first surface holder) and `ariaKeyShortcuts(keys, { apple })`. `src/surface/core.ts` adds `NodeContext.keys`, `SurfaceSnapshot.shortcuts`, `SurfaceCore.shortcut(key, focusedNodeId?, allow?)` and `shortcut-conflict` (once per key per accepted tree). The list is rebuilt only when the root context changes, and a tree whose record holds no shortcuts walks nothing: each arrival reads that fact from the accepted record once.
    - Deviation from the API note: `shortcut` takes a third, optional `allow(nodeId)`, so the adapters' element guards (disabled, `aria-disabled`, inert, absent) apply to the node the core picked without a second pick path. A refusal raises nothing and returns false.
    - `src/dom/keys.ts` is the one listener both adapters install on the wrapper and portal (`listenShortcuts`), with `chordOf` and `applePlatform` (exported from `/dom`). Off Apple platforms Control spells `mod`; when `mod+x` picks nothing the listener tries `ctrl+x`, so a `ctrl` chord answers to Control there too. `ariaKeyShortcuts` and `ShortcutEntry` are exported from `/surface`; `ImplementationProps` and `DomNode` gain `keys`.
    - Starter: `button` now puts `domId` on its element (it had none, so its shortcuts failed closed) and sets `aria-keyshortcuts`, as does the `menuItem` its `menu` draws, through a `useSyncExternalStore` platform read whose server value is `false`, so hydration matches. `link` declares no event, so it can carry no shortcut and gets no attribute. A `menuItem`'s shortcut fires only while its menu is open, and React Aria owns the item's DOM id, so it fails closed today: recorded for Task 9's DOM registry and Task 10.
    - Conformance: `src/conformance/renderer/shortcuts.ts` adds `shortcut_dispatches`, `shortcut_scope`, `shortcut_conflict_is_reported` and `shortcut_does_not_fire_in_a_text_input_without_a_modifier` to both suites, on a required `shortcuts` fixture (`{ tree, focus, input, conflict }`); `mod` is pressed as Playwright's `ControlOrMeta`. Fixtures were added for the library's own suites, the proof host, the demo host and the starter; the proof and demo-host buttons gained `domId`. A `no-key-id` mutant (a button with no `domId`) fails `shortcut_dispatches` in both adapters. The required fixture is recorded as a break under the existing migration heading "The renderer suites need a queue fixture" and in the `BrowserFixtures` register entries.
    - Tests: `src/__tests__/surface-shortcuts.test.ts` (8: same intent and origin as `emit`, confirmation, node over surface scope with a key-path ancestor, first-in-tree-order with the conflict once per tree and tree order after a reorder, hidden node, frozen list and `NodeContext.keys`, a refused target, one empty list for a tree with no `keys`); `src/__tests__/dom-keys-browser.test.ts` (4: wrapper and portal dispatch with no document listener, one assertion per guard, the text-input rule, `chordOf` on layouts and keys outside the grammar). `surface-core-work.test.ts` records the added constant work: two record reads, one write and one read per arrival.
    - Spec: §8 (shortcuts raise the node's own event), §11 (`shortcuts`, `shortcut()`, `keys`, `shortcut-conflict`, the keyboard guards in both adapters), §13 (the four cases). `docs/renderer.md` "Keyboard shortcuts", `docs/conformance.md` (the fixture), `docs/migration-0.5.md`, `docs/adopters-0.5.md` (an LF-46 row; LF-46 leaves "Not delivered"), `CHANGELOG.md`, the register and the renderer skill reference follow. The changelog line for Task 2 now names `UiNode`, `TemplateNode`, `ChordName`, `Shortcut` and `Shortcuts`, which `every_0_5_break_has_a_migration_heading_and_a_changelog_line` requires.
    - Performance: `bench/ab.ts HEAD bench/selection.bench.ts` ran 5 rounds on a host at load 37–55 (16 CPUs). The control intervals reached [0.43, 3.69], so no verdict is possible, and the render A/B was stopped. The exact added work is the work-count test's: per arrival, two reads of the accepted record and one write and one read of the "declares `keys`" note; per `keydown` with an empty list, one length test. Re-run both A/Bs on a quiet host in Task 10's bench sweep.
    - Finding for Task 7 and Task 10: `<Surface>` and `/dom`'s `mount` expose no live snapshot, so an app on an adapter can read `shortcuts` only from `/dom`'s `update()` result, which goes stale after a local write. The guide shows the core's `snapshot()`. Exposing it (`DomSurface.snapshot()`, an `onShortcuts` callback, or the element's property in Task 7) is a disposition for the owner.
    - Check (2026-12-09): `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass; the full test run at load 25 to 31 gives 2,941 pass and 1 fail, `stream_patch_matches_diff_trees_in_effect`. That test runs 6.6 s alone against its 5 s limit at that load, and `sdk-stream` passes 26 of 26 with a 60 s limit, the load failure the backlog's flaky-suite entry records. The test also needed `keys.ts` in `dom.test.ts`'s list of `/dom` files.

- [x] Task 4: Declare drag sources and drop targets as data, and accept only offered payloads (LF-47)
  - Acceptance Criteria:
    - Functional:
      - A definition may set `draggable: true`, and may mark an event `role: "drop"`. A drop event's `carries` is a scalar type.
      - A node of a draggable kind may carry `drag: { type, value }`: `type` is a token, `value` a string of at most 256 characters, a number or a boolean. A node may carry `drop: { event, accepts }`: `event` names an offered event with role `drop`, `accepts` is 1 to 8 distinct types.
      - The validator rejects with `invalid-prop`: `drag` on a kind that is not draggable; `drop.event` that is not offered or not a drop event; a drag value in the tree whose type a drop accepts but whose value does not fit that event's `carries`; more than 512 drag sources in one tree.
      - `NodeContext` gains `drag` and `drop` (the node's data, and for a drop the list of payloads it accepts on screen). `emit` on a drop event with a value that no rendered accepted source offers is refused with `emit-rejected`, reason `invalid-value` (design question 9: `not-offered` is already an `emit-dropped` reason with another meaning).
      - `checkOffered` accepts an intent from a drop event only when the event's value equals the `drag.value` of a node in the served tree whose `drag.type` the origin node accepts. Any other value is `invalid-prop` at the value's pointer. This is the request's "accepts only payloads the tree offered". The host cannot evaluate `when`, so any `drag` in the served tree counts, gated or not; the core counts rendered sources only (design question 10). `drag` is static: `bind` cannot override it.
    - Performance: a tree with no `drag` or `drop` pays nothing in `validateTree` or `checkOffered` beyond one property test per node (2% gate on `bench/validator.bench.ts`). The first `checkOffered` for a drop on a served tree builds one payload index from the tree's accepted record and caches it there (design question 11); `bench/host.bench.ts` records the row and holds the Task 1 budget.
    - Code Quality: the payload index is one function used by the validator's fit check, the core's `emit` and `checkOffered`. No second implementation of "what does this tree offer".
    - Security: law 4 — the host never trusts a dropped value: it is data the served tree already contained, re-checked server-side, then checked against the capability schema as any argument is. Law 2 — both fields are validated before a renderer reads them.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/formats.md` and the host pipeline reference.
    - Library Documentation to Check Before Implementation:
      - none; read `src/validate/offered.ts` and `src/validate/complete.ts`.
    - Documentation Reviewed:
      - `src/validate/offered.ts:25-74` (origin, offered event and completion checks), `:110-158` (`extractEventValue`, `checkCompletion`); `src/validate/accepted.ts` (the per-tree accepted record, the model for the payload index); `src/formats/catalog.ts:31-37`, `:71-114`, `:127-200`; `src/surface/core.ts:650` (`rejected`), `:1128-1175` (`emit`'s value check); plan 037 Task 4 (array carries: the last change to `carries` and to `checkOffered`).
    - Options Considered:
      - A drop carries whatever the primitive sends, checked only against `carries` — rejected: a crafted intent could name any id, which the acceptance forbids.
      - The payload is the source's node id, and the widget maps it back — rejected: it leaks tree structure into action arguments and breaks when a key changes between revisions.
      - Object payloads — rejected for now: the request asks for a scalar, and equality on a scalar keeps the host check one lookup.
    - Chosen Approach:
      - Typed scalar payloads declared by sources, accepted by type at targets, indexed once per served tree.
    - API Notes and Examples:
      ```ts
      // checkOffered, for an origin whose event is the node's drop event:
      // ok only if offeredPayloads(tree, node.drop.accepts).has(valueOf(intent))
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`, `src/formats/tree.ts`, `schemas/`: `draggable`, the event `role`, `drag`, `drop`.
      - `src/validate/drag.ts`: new — the payload index.
      - `src/validate/tree.ts`, `src/validate/offered.ts`, `src/surface/core.ts`: the checks.
      - `src/sdk/` (JSX runtime, elements, stream), `src/template/`, `src/sdk/gen.ts`: authoring forms.
      - `conformance/corpus/`: tree and intent cases; `src/__tests__/offered.test.ts`.
      - `docs/spec.md` §2, §5, §8, §9, §10; `docs/formats.md`; `docs/host.md`; `CHANGELOG.md`; the register.
  - Test Cases to Write:
    - `drag_on_a_kind_that_is_not_draggable_is_invalid_prop`.
    - `drop_event_must_be_offered_and_have_the_drop_role`.
    - `accepted_drag_value_must_fit_the_drop_events_carries`.
    - `check_offered_accepts_a_payload_the_tree_offered`, `check_offered_refuses_a_payload_no_source_offered`, `check_offered_refuses_a_payload_of_a_type_the_target_does_not_accept`: the second and third fail if the host trusts the client.
    - `emit_on_a_drop_event_with_an_unoffered_value_is_rejected`.
    - `tree_without_drag_builds_no_payload_index`: a spy on the index function.
  - Notes (executed 2026-12-09):
    - Format: `src/formats/drag.ts` holds `Drag`, `DragValue`, `Drop<E>`, the `drag` and `drop` schema fragments, `isDragValue` and the limits (256 characters, 8 types, 512 sources). `Definition` gains `draggable?` and an event's `role?: "drop"`; `validateCatalog` refuses a drop event that does not carry a scalar (`invalid-document` at its `carries`), and `classifyCatalogChange` calls losing either major and gaining either minor. `UiNode`, `TemplateNode`, the tree, patch and template schemas carry the fields.
    - Validator: `src/validate/drag.ts` holds the per-node check (`compileDrag`, run beside `keys` in the compiled node check), the entry builders, `checkPayloads` (the 512 limit, then the fit join, each offered value checked once per type and carries) and `offeredPayloads`, the one index the fit check, the core and `checkOffered` share. The accepted record gains `drags` and `drops`, seeded like `shortcuts` in `validatePatched` and `reframe`, so a patched walk checks the fit without a re-walk.
    - Deviation: more than 512 sources is `limit-exceeded`, as design D.4 says, not the `invalid-prop` of this task's first bullet; the 64-shortcut limit is the precedent.
    - Host: `checkOffered`, after completion passes, checks a drop's forwarded value against the served tree's index, built on the first drop from the record and cached by it (a tree with no record builds from the tree). A gated source counts.
    - Core: `NodeContext`, `DomNode` and `ImplementationProps` gain `drag` and `drop` (`DropTarget`, exported from `/surface`). `drop.offers` is a getter over an index of the drawn sources, built lazily per root context, so a source's `when` flipping is seen without rebuilding the target's context, and a tree with no drop pays nothing on arrival. `emit` on the drop event with a value not offered raises `emit-rejected`, reason `invalid-value`, and throws.
    - Authoring: JSX attributes and element JSON (`ELEMENT_KEYS`, fragment and reserved names), `render()` (bytes, the tree-level check, the sealed record), `streamElements` (a snapshot whose payloads break the rules is withheld, as for shortcuts), and the five generators (`Drag`, `Drop<…>` members only on kinds that can take them; the digest marks `[drop]` events and draggable kinds). Departure from the `keys` precedent: in a template `drag.value` is a template value, since a list of literal payloads could not offer one per `$each` row; `type` and `drop` stay literal, and `render()` checks the rendered payload.
    - Tests: `src/__tests__/drag.test.tsx` (11: the six named, the source limit, `checkOffered` with a gated source and with two accepted types, every authoring path with record parity and the patched walk, and catalog classification). The index test spies on `offeredPayloads`: a tree with no source builds nothing in the walk, the host or the core, and two drops on one served tree build one index. Corpus: `common/drag-proof-catalog.json`, two catalog cases and six tree cases, which `tree-rule-parity.test.ts` now runs through `render()` and the stream too (its tree-to-element copy carries `drag` and `drop`). The §10 bullet has three failing-case rows in `validator-rules.test.ts` (kind not draggable, a drop event without the role, a payload the drop cannot carry), appended to `validator-baseline.json` with no existing entry changed.
    - Performance: `bench/host.bench.ts` records `code_check_offered_scalar_ms` and `code_check_offered_drop_ms` on the agent-home tree with every `text` a source, and gates drop ≤ 2× scalar: 0.0073 ms against 0.0057 ms (1.29×) at load 14. The two are timed in alternated rounds, each keeping its fastest, because one back-to-back pair measured JIT warm-up (3.2× on the first try). `bench/validator.bench.ts` records `drag.withUsPerNode` against `drag.withoutUsPerNode` (220 sources: 13.4 against 9.1 µs/node at load ~40). A CPU profile puts the drag-specific work at about 1% of the walk: the rest is the byte count of the payload strings (node ids here), which any prop of that size pays. Strings are counted with `codePointsWithin`, which skips the count when the UTF-16 length fits. The 2% gate on a tree with neither field (two property tests per node) could not be judged on this host (load 36 to 67); re-run `bench/ab.ts HEAD bench/validator.bench.ts` in Task 10's bench sweep.
    - Spec: §2 line 25 reworded (design §12), §5 (`draggable`, the drop role), §7.2 (JSX and element JSON), §8 (the host's payload check), §9 (`drag`, `drop`), §10 (the rejections and the record), §11 (`NodeContext.drag`, `drop`, the `emit` refusal). `docs/formats.md`, `docs/sdk.md`, `docs/host.md` ("Accept only offered drops"), the CHANGELOG, the register, the formats skill reference and the backlog's reserved-names item follow. `docs/adopters-0.5.md` waits for Task 5, which delivers the gesture.
    - Check: build, `gen:check`, typecheck, lint and format check pass. The full test run (load 20 to 67, 46 minutes, 2,949 of 2,959 passing) failed only on timeouts and one matrix row since fixed. `capture_returns_png_snapshot_and_errors_per_cell`, `proof_implementations_pass_the_renderer_server_cases` and `stream_patch_matches_diff_trees_in_effect` pass when re-run alone. `conformance-renderer-browser.test.tsx` fails `view_cases_name_a_missing_fixture` and `resource_cases_name_a_missing_fixture` (30 s timeouts) at HEAD too; once, its shared browser closed and the remaining React cases failed with `newPage: … has been closed`, a cascade the full run did not show.
    - For Task 5: the reorder role extends `eventRole` in `src/formats/catalog.ts` (kept on one line beside `debounceMs: rate, throttleMs: rate`, which the acceptance map quotes) and `dropEvents`; the helpers read `DropTarget.offers` and raise through `emit`, which already refuses a value no rendered source offers.

- [x] Task 5: Reorder a collection with one event, by pointer and by keyboard (LF-47)
  - Acceptance Criteria:
    - Functional:
      - A definition may mark an event `role: "reorder"`. Its `carries` is fixed: an object with string properties `moved` and `before`. Both are child keys (the last segment of a child's id, decoded); `before` is the empty string when the child moves to the end. A node that offers a reorder event is reorderable.
      - `checkOffered` accepts a reorder intent only when `moved` and `before` are keys of two different children of the origin node in the served tree, or `before` is empty. The core's `emit` applies the same rule.
      - The library ships framework-free helpers: `reorderable(container, options)`, `dragSource(element, options)` and `dropTarget(element, options)`, built on Pointer Events (design question 3, P.1–P.6). Each takes the node context, handles the pointer (a 4 px threshold, `setPointerCapture`, `touch-action: none` on the handle, hit-testing against registered targets' rects) and the keyboard, and returns a dispose function. Targets register per surface, so a drag never reaches another surface.
      - Keyboard model, as the design fixes it: Space or Enter lifts the focused item, arrow keys move it, Space or Enter drops, Escape cancels and restores the order. A lifted drag source moves between accepting targets with the arrow keys. Each step is announced through `node.announce` (plan 048, LF-50) with text the primitive's `describe(step)` callback returns; the library ships no announcement strings (design question 12). Focus stays on the moved item after the next revision is drawn.
      - Nothing is sent until the drop: one drop is one intent. A cancelled drag sends nothing.
      - The starter's `stack` gains an optional `onReorder` event, its `box` an optional `onDrop` event, and both become `draggable`; their React implementations use the helpers.
      - `rendererBrowserSuite()` and `domRendererBrowserSuite()` gain cases for pointer reorder, keyboard reorder, pointer drop and keyboard drop, driven by optional fixtures.
    - Performance: a helper adds listeners to its own element only and reads layout only while a drag is active. No wall-clock assertion enters `bun run check`; a bench row in `bench/dom.bench.ts` records a 200-item reorder's per-move cost.
    - Code Quality: the helpers hold behaviour and no markup, classes or colour; visual state is exposed as data attributes (`data-drag-lifted`, `data-drag-over`) that a design system styles through app states (spec §6.4). One implementation serves both adapters.
    - Security: law 4 — the helpers call `node.emit`, so the core's and the host's offered checks apply. Law 3 — the helpers set no inline colour or CSS beyond the transform that follows the pointer.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` and the conformance reference.
    - Library Documentation to Check Before Implementation:
      - MDN Pointer Events (`setPointerCapture`, `touch-action`) or the HTML Drag and Drop API, whichever Task 1 chose; WAI-ARIA Authoring Practices on rearrangeable lists (`find-docs`; record the revision).
      - `react-aria-components` 1.22 drag-and-drop hooks, only to confirm the starter does not need them once the helpers exist.
    - Documentation Reviewed:
      - `src/dom/motion.ts` (the reorder FLIP that already moves kept elements, so a reorder animates with no new motion code); `src/dom/focus.ts:84-107` (`restoreFocus`); `docs/spec.md:652` (app states such as `dragOver` project to data attributes); `src/conformance/renderer/browser.ts:20-32`; `packages/starter/src/catalog.json` (`stack`, `box`); `docs/renderer.md:693` ("Enter, exit and reorder motion").
    - Options Considered:
      - The adapter wires drag behaviour onto any node's element by `domId` — rejected: the element, its roles and its focus order belong to the primitive's implementation.
      - Send a move per step and let the host reorder live — rejected: one intent per event (spec §8 rule 1), and a slow link would replay stale moves.
      - Carry the new index — rejected: an index is wrong as soon as another revision inserts a row; a neighbour key stays meaningful.
      - A starter-only implementation with React Aria's hooks — rejected: an app that writes its own primitives, or uses `/dom`, would rebuild the keyboard model, which the request makes mandatory.
    - Chosen Approach:
      - A fixed reorder carry, a host check against the origin's children, and shared helpers that every primitive uses.
    - API Notes and Examples:
      ```ts
      const stop = reorderable(listElement, {
        node, event: "onReorder",
        items: () => node.items.map((item) => ({ key: keyOf(item.id), element: elementOf(item) })),
        describe: (step) => messages[step.type],
      });
      ```
    - Files to Create/Edit:
      - `src/formats/catalog.ts`, `schemas/`: the `reorder` role and its fixed `carries`.
      - `src/validate/offered.ts`, `src/surface/core.ts`: the children check.
      - `src/dom/drag.ts`: new — the three helpers; exported from `/dom` and re-exported from `/react`.
      - `src/conformance/renderer/browser.ts`: `reorder` and `drop` fixtures and four cases.
      - `packages/starter/src/catalog.json`, `implementations.tsx`, `design-system.ts`, generated files, `register-0.5.0-starter.json`.
      - `examples/demo-host`: fixtures; `conformance/corpus/`: intent cases.
      - `docs/spec.md` §5, §8, §11; `docs/renderer.md` ("Drag, drop and reorder"); `docs/conformance.md`; `docs/adopters-0.5.md`; `CHANGELOG.md`; the register.
  - Test Cases to Write:
    - `reorder_carries_must_be_the_fixed_shape`: a catalog whose reorder event carries anything else fails install.
    - `check_offered_refuses_a_reorder_naming_a_child_of_another_node`, `…_naming_the_same_child_twice`.
    - Conformance, both adapters: `reorder_by_pointer_sends_one_intent`, `reorder_by_keyboard_sends_one_intent`, `reorder_cancelled_with_escape_sends_nothing`, `drop_by_pointer_carries_the_source_payload`, `drop_by_keyboard_carries_the_source_payload`.
    - `keyboard_reorder_is_announced_and_keeps_focus_on_the_moved_item`.
    - `starter_catalog_evolution_is_additive`: `checkPackages` against the 0.4.1 starter catalogs reports no break.

  - Notes (executed 2026-12-09):
    - Format: `src/formats/drag.ts` gains `reorderCarries` (`{ moved, before }`, both strings of at most 128, closed), `childKey(id)` (the last id segment, decoded; undefined for `root` or a bad escape) and `reorders(value, children)`, the one rule both checks share. `eventRole` accepts `"reorder"`; `checkRole` in `src/formats/catalog.ts` refuses any other carry (`invalid-document` at `carries`), `required` compared as a set. Adding the role is minor, removing it major. The digest marks `[reorder]`.
    - Host and core: the compiled offered event keeps its `role`; `checkOffered`, after completion, sends a reorder to `checkReorder` against the origin node's served children (gated ones count) and returns `invalid-prop` at the value's pointer. The core's `emit` runs `onScreen` (the drop payload check of Task 4, plus `reorders` against the rendered `items`) and raises `emit-rejected`, `invalid-value`.
    - Helpers: `src/dom/drag.ts`, exported from `/dom` and re-exported from `/react` with its types. Deviation: `childKey` is exported too, so a primitive builds `items` with the rule the host checks. Pointer Events only (`setPointerCapture` once the 4 px threshold is crossed, `touch-action: none` restored on dispose, the click after a drag swallowed); rects are read at lift and a move costs one pass over the items. Targets register per surface under the `domId` prefix. The keyboard model is the design's (Tab or blur also cancels); a lifted source steps through accepting targets in document order, never its own descendants. Visual state is `data-drag-lifted` and `data-drag-over`; no style but `transform` and `touch-action`. Known limit, documented: no auto-scroll at the viewport edge.
    - Starter: `stack` gains `onReorder`, `box` `onDrop`, both `draggable`, in both catalogs; `vocabulary.states` gains `dragLifted` and `dragOver`. `BoxView` and `StackView` call the helpers through `useDragAndDrop` and `useReorder` (English `describe` strings in the starter, none in the library), and the layout kinds now put `id={domId}` on their element. Finding, owner's choice 2026-12-09: an event makes `box` and `stack` interactive (spec §6.2, §6.5), so both gained `focus` recipes, and `box.plate` and `box.rule` borders moved from `border.subtle` (1.5:1) to `border.strong` to meet 3:1. `dragStateFixtures` reach the six new styled states from the keyboard. `starter_catalog_evolution_is_additive` uses the generic test's strip pattern (there is no stored 0.4.1 starter catalog); a one-off `classifyCatalogChange` against `git show v0.4.1:packages/starter/src/catalog.json` also reports minor (0.4.1 had no v2 catalog).
    - Conformance: `src/conformance/renderer/drag.ts` holds five cases (the four named, plus `reorder_cancelled_with_escape_sends_nothing`) on optional `reorder: { tree, items }` and `drop: { tree, source, target }` fixtures, skipped when no catalog event has the role. Both adapters pass, and the `no-reorder` mutant fails `reorder_by_keyboard_sends_one_intent`. The starter's React suite runs them (`reorder` and `drop` in `browser-fixtures.ts`). Deviation: `examples/demo-host` needs no fixtures, because its catalog declares no drag event. Corpus: `common/reorder-proof-catalog.json`, `common/reorder-carries-wrong-catalog.json` and two catalog cases.
    - Tests: `src/__tests__/reorder.test.ts` (6) and `src/__tests__/dom-drag-browser.test.ts` (6, with `fixtures/dom-drag-client.ts`), including `keyboard_reorder_is_announced_and_keeps_focus_on_the_moved_item`, the per-surface target test, the dispose test and the no-style test.
    - Performance: `bench/dom.bench.ts` records `dom.<engine>.reorder.items200.moveMs` (100 moves, 20 runs): Chromium 0.0955 ms, WebKit 0.2600 ms, Firefox 0.1650 ms per move. Listeners sit only on the helper's own elements; layout is read only at lift.
    - Docs reviewed: MDN (`/mdn/content` via Context7, 2026-12-09) on `setPointerCapture` (released at `pointerup`), `touch-action: none` on the dragged element and `aria-live`; announcements reuse the surface's live region (LF-50). `react-aria-components`' drag hooks are not needed: the starter uses the helpers.
    - Spec and docs: §5 (the reorder role), §8 (the host's reorder check), §11 (the helpers and the keyboard model), §13 (the drag cases). `docs/formats.md`, `docs/host.md`, `docs/renderer.md` ("Drag, drop and reorder"), `docs/conformance.md` (the `reorder` and `drop` rows), `docs/adopters-0.5.md` (an LF-47 row; LF-47 leaves "Not delivered"), the CHANGELOG, both registers and the formats and renderer skill references.
    - Check: build, `gen:check`, typecheck, lint and format check pass. The full test run (load 25 to 40, 50 minutes, 2,969 of 2,981 passing, 6 skipped) failed only on load: four 5-second timeouts in `sdk-stream.test.ts` and `stream_patch_matches_diff_trees_in_effect`, plus `every_proof_scenario_draws_at_three_widths_under_both_design_systems` exceeding its 100 ms render budget. Both files pass alone (26 and 7 pass).
    - For later tasks: Task 6, Task 8 and Task 9 are amended above (shadow-root drag, the DOM `box` and `stack` twins, and reuse of the starter's drag fixtures).

- [x] Task 6: Make `/dom` work inside a shadow root and add an isolation mode (LF-40)
  - Acceptance Criteria:
    - Functional:
      - Every lookup the DOM adapter and its shared helpers make resolves through the wrapper's root node, not the document: the focused element (`src/dom/focus.ts:60`, `:94-100`, `:148`), the focus mark's target (`:141-142`) and a motion element by `domId` (`src/dom/motion.ts:75`); `src/dom/live.ts:7` creates its region with `portal.ownerDocument` instead of the global `document`. A surface mounted in a shadow root keeps focus continuity, the focus mark and motion.
      - `mount` gains `isolation`: `"none"` (default, today's behaviour) or `"shadow"`. In shadow mode `mount` attaches an open shadow root to the container, draws the wrapper and the portal inside it, and adopts the sheets the app passes as `sheets` (CSS text or constructed `CSSStyleSheet`s). It adds no sheet to the page's document. Task 1 ruled for `@property` (design I.7): shadow mode calls `CSS.registerProperty({ name: "--lf-m", syntax: "*", inherits: false })` once per document, ignoring `InvalidModificationError`, and `/css` exports the registered list so it cannot drift from the sheet.
      - The shadow host resets inherited properties with `:host{all:initial!important;display:block!important}` so page typography and colour do not reach the surface; the surface's own typography comes from the base sheet as today. A `--lf-` family the projection reads but no sheet sets is reset to `initial` under `[data-lf-ds]` (design I.5). `rem` (the page's root font size) and `@font-face` are documented limits, not isolated (I.6, I.8).
      - Task 1 declined a `"scope"` mode (`@scope` is Baseline 2025, outside the floor): this task adds none and says so in the docs.
      - A browser test loads a page with hostile global CSS (universal `!important` resets, `display: none` on `div`, rules on `[class^="lf_"]` and on `[data-lf-ds]`, a page-level custom property of each `--lf-` family) and proves the surface's computed styles equal those on a clean page, and that `document.styleSheets` and `document.adoptedStyleSheets` hold no surface sheet.
      - Spec §6.4 "Outside this projection" no longer lists shadow-DOM isolation; it states the isolation contract and its limits (finding 6 of Task 1).
      - (Amended by Task 5.) The drag helpers (`src/dom/drag.ts`) keep working inside a shadow root: a surface's targets register under its `domId` prefix, the starter finds reorder items through `getRootNode().getElementById`, and hit-testing reads only `getBoundingClientRect`. A test drags and drops inside a shadow-mode surface and proves that a target in another surface, shadowed or not, never receives the drop.
    - Performance: `"none"` adds no work. `bench/dom.bench.ts` records mount and update for the 679-node tree in shadow mode; the budget is 1.10× the unisolated row for mount and 1.05× for update (design question 15). Sheets are constructed once per renderer and shared by every surface that adopts them.
    - Code Quality: one `rootOf(scope)` helper replaces each `ownerDocument` lookup; no branch on "is shadow" outside `mount`. `/react` gets the same lookups through the shared helpers and its tests still pass.
    - Security: law 3 — isolation changes where sheets apply and adds no styling input; a host class (`wrapperClass`, `portalClass`) still reaches only the wrapper and portal. The hostile-CSS test is the rejection proof for "page styles reach a surface".
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` and the styling reference.
      - `safe-refactor` — the root-node lookups change shared helpers that `/react` uses.
    - Library Documentation to Check Before Implementation:
      - MDN (`/mdn/content`, checked 2026-11-22): `ShadowRoot.adoptedStyleSheets`, `CSSStyleSheet.replaceSync`, `ShadowRoot.activeElement`. At execution time also read `Node.getRootNode`, `DocumentOrShadowRoot.getElementById` and the note that `@property` and `@font-face` are ignored inside a shadow tree.
    - Documentation Reviewed:
      - `src/dom/renderer.ts:140-223` (`mount`, wrapper, portal, `scope()`); `src/dom/focus.ts`; `src/dom/motion.ts:74-80`; `src/dom/overlay.ts:106-112` (already reads `getRootNode()`); `src/dom/breakpoints.ts:29` (reads the document root's font size); `src/css/base.ts:24-37` (every rule hangs off `[data-lf-ds]` or `[data-lf-portal]`, so the sheets work unchanged in a shadow root); `src/css/design-system.ts:638` (`@property --lf-m`); `src/__tests__/css-scope-browser.test.ts:221` (`nested_surfaces_are_a_recorded_limitation`, which stays: nesting is plan 053's); `docs/spec.md:604-606`; `docs/styling.md:99` (inline style attributes and CSP are unchanged by isolation).
    - Options Considered:
      - Isolation only inside the custom element — rejected: an app that calls `mount` directly needs the same guarantee, and the element would then hold logic `/dom` should own.
      - A closed shadow root — rejected: conformance drivers and assistive-technology tooling need to reach in, and "closed" protects nothing against page script.
      - Rewriting the projection with `:host` selectors — rejected: the attribute selectors already match inside a shadow tree.
    - Chosen Approach:
      - Root-node lookups first, as a behaviour-preserving change; then the mode, proved by the hostile page.
    - API Notes and Examples:
      ```ts
      mount(container, { ...options, isolation: "shadow", sheets: [base, theme, designSystem, primitiveCss] });
      ```
    - Files to Create/Edit:
      - `src/dom/focus.ts`, `src/dom/motion.ts`, `src/dom/switching.ts` (tentative — it reads only `defaultView`), `src/dom/renderer.ts`.
      - `src/__tests__/dom-isolation-browser.test.ts`: new — the hostile page and the shadow-root behaviour tests.
      - `bench/dom.bench.ts`: the shadow rows.
      - `docs/spec.md` §6.4, §11; `docs/renderer.md` ("Render without a framework"); `docs/styling.md` (isolation and its limits); `CHANGELOG.md`; the register.
  - Test Cases to Write:
    - `focus_continuity_holds_inside_a_shadow_root`, `focus_mark_moves_focus_inside_a_shadow_root`, `motion_finds_its_element_inside_a_shadow_root`: each fails on today's `ownerDocument` lookup.
    - `hostile_page_css_does_not_change_a_shadow_surface`: fails if any listed rule changes a computed style.
    - `shadow_mode_adds_no_sheet_to_the_document`.
    - `inherited_page_typography_does_not_reach_the_surface`.
    - `isolation_none_is_unchanged`: the existing `/dom` suites pass with no option set.

  - Notes (executed 2026-12-09):
    - Root-node lookups: `rootOf(scope)` in `src/dom/focus.ts` (the wrapper's `getRootNode()` when it is a `Document` or `ShadowRoot`) now serves `focusSnapshot`'s default, `moveFocus` (target and active element) and `motion.ts`'s `find`. `FocusSnapshot` gains `root`, read before the update can disconnect the focused element; `restoreFocus` keeps the document-level "focus was lost" test (in a shadow root the document's active element is the host while focus stays inside, and the body once it is lost) and checks the selection through `root`. `live.ts` already created its regions with `portal.ownerDocument`, `keys.ts` and `overlay.ts` already read `getRootNode()`, and `switching.ts` and `breakpoints.ts` read only `defaultView`: unchanged. `/react` uses the same helpers and its suites pass.
    - Isolation: `MountOptions` gains `isolation?: "none" | "shadow"` and `sheets?: readonly (string | CSSStyleSheet)[]`. Shadow mode attaches an open shadow root once per container (a `WeakMap`, reused by a later mount there), adopts `:host{all:initial!important;display:block!important}` then `sheets`, and appends the wrapper and portal there. CSS text becomes a constructed sheet once per renderer and document (a constructed sheet adopts only in its own document). `CSS.registerProperty` runs for `registeredProperties` once per document, ignoring `InvalidModificationError`. `set` cannot change `isolation` (removed from its type: `DomSurface` gains a `widened` register entry); new `sheets` are re-adopted. Dispose leaves the empty shadow root in place, because a shadow root cannot be detached.
    - `/css` exports `registeredProperties` (`[{ name: "--lf-m", syntax: "*", inherits: false }]`), from which `designSystemCss` now builds its `@property` rule. Design I.5 in practice: the hostile page showed that `--lf-alpha` and `--lf-motion` (and, by the same reasoning, declared `--lf-p-*` extensions) are the families no sheet sets on the scope element, so the base sheet now opens with `:where([data-lf-ds]){--lf-alpha:initial;--lf-motion:initial;--lf-p-<name>:initial…}`, in both modes. The theme and design-system sheets come later at equal specificity and win. `--lf-c-*`, `--lf-v-*` and `--lf-t-*` are set on the scope element, `--lf-r-*` is reset by each `.lf_r_<prop>` rule that reads it, and `--lf-m` no longer inherits once registered.
    - Tests: `src/__tests__/dom-isolation-browser.test.ts` (7, with `fixtures/dom-isolation-client.ts`) holds the seven named cases. The hostile page puts universal `!important` resets on `*`, `display:none`, margins, padding and borders on `div` (which matches the host), rules on `[class^="lf_"]`, `[data-lf-ds]` and `[data-lf-portal]`, and one `:root` property of each `--lf-` family. It compares 23 computed properties plus the families on every drawn element of the agent-home tree with a clean shadow page, and the clean shadow page with the same surface in the light DOM. The three root-node tests fail with the old `ownerDocument` lookups put back (checked). Deviation: the shadow drag test, `drag_and_drop_inside_a_shadow_root_stay_in_its_surface`, lives in `dom-drag-browser.test.ts` on a `?shadow` variant of its fixture (p and q each in a shadow root, r in the light DOM), because it reuses that fixture's stubs. Unit tests: `base_sheet_unsets_the_lf_families_no_sheet_need_set`, the `registeredProperties` check in `css-design-system.test.ts`, and `css_exports_are_pinned`. All pass in Chromium, WebKit and Firefox.
    - Performance: `"none"` adds one `getRootNode()` per lookup and no other work. `bench/dom.bench.ts` gains `dom.<engine>.shadow.{mountMs,patchMs}` and `shadowRatio` rows against the unisolated `/dom` rows, gated in Chromium production at ×1.10 (mount) and ×1.05 (update) with the existing bootstrap verdict. The host was heavily loaded throughout (load average 14 to 64). On the last run Chromium recorded mount ×1.01 (95% 0.89–1.64) and patch ×1.21 (95% 1.01–1.39): inconclusive, not failed. A Chromium-only probe at load 14 gave mount ×1.03 and patch ×0.95. WebKit recorded patch ×1.31 (95% 1.24–1.65) and Firefox ×1.06, ungated. Our per-update code does less in shadow mode (the focus snapshot returns early), so the WebKit difference is the engine's style work for a mutation in a shadow tree with adopted sheets. Re-measure on a quiet host before release (plan 056).
    - Docs reviewed: MDN (via Context7, `/mdn/content`, as recorded at Task 1) on `ShadowRoot.adoptedStyleSheets`, `CSSStyleSheet.replaceSync`, `ShadowRoot.activeElement`, `Node.getRootNode` and `CSS.registerProperty`. The cascade rule that an `!important` declaration from an inner (shadow) context beats an outer one is what the host reset relies on, and the hostile test proves it in all three engines.
    - Spec and docs: §6.4 gains "Isolation" and "Isolation limits", and "Outside this projection" drops shadow-DOM isolation. §11 `mount` lists `isolation` and `sheets`, `set` excludes `isolation`, and a new bullet says every lookup goes through the wrapper's root node. `docs/renderer.md` gains "Keep the page's CSS out" (the custom-element section is left to Task 7), `docs/styling.md` gains "Isolate a surface from the page" with the limits and the declined `@scope` mode. Also updated: the CHANGELOG, `register-0.5.0.json` (`MountOptions` widened, `DomSurface` widened, `./css registeredProperties` added) and the renderer skill reference.
    - Check: build, `gen:check`, typecheck, lint and format check pass. The full test run under load 60 (100 minutes) failed 305 tests, almost all browser and QuickJS timeouts or a closed browser after a timeout. Every affected file touching this change was re-run alone and passes: `api-stability` needed the `DomSurface` entry (its own 20-second limit was raised only for the local run), and `exports` needed the pin. Not caused by this task (they fail the same on `HEAD`): `digest_example_renders_through_render_elements` (`sdk-digest.test.ts`, "Expected a validator compiled by this copy of `compileValidator`") and `oversized_inline_draft_is_refused_before_transpile` (`authoring.test.ts`).
    - For later tasks: Task 7 cannot switch one element from `"shadow"` back to `"none"` in place, because a shadow root cannot be removed and, once attached, the element's light-DOM children are not rendered. The element should mount into a child it owns, or keep shadow mode once chosen. `nested_surfaces_are_a_recorded_limitation` stays for plan 053.

- [x] Task 7: Ship the `<lf-surface>` custom element (LF-40)
  - Acceptance Criteria:
    - Functional:
      - `@arnilo/liveframe/dom/element` exports `defineSurfaceElement(renderer, defaults?)`. It registers a tag (default `lf-surface`) when called and returns the element class. Importing the module registers nothing.
      - Object inputs are properties: `options` (everything `mount` takes, including `onIntent`, `confirm`, `onEvent`, `fallback` and `sheets`) and `tree`. Setting `tree` validates and draws through `update`; setting it before the element is connected is kept and applied on connect. String inputs are also attributes: `theme`, `design-system`, `transparency` and `isolation` (default `"shadow"`). `theme` and `design-system` are `id@version` chosen from optional `options.themes` / `options.designSystems` lists (else the single `theme` / `designSystem`); an unknown value is ignored (design E.3).
      - Connecting mounts, disconnecting disposes, and moving the element in the document re-mounts with local state reset, as a new mount does. A second `defineSurfaceElement` for a tag that is taken throws a typed error.
      - The element exposes `snapshot()` and `shortcut()` from the surface, so an embedding page can build a shortcut sheet.
      - `domConformancePage({ element: true })` mounts through the element in shadow mode, and `domRendererBrowserSuite()` passes against it. The shared browser cases reach the wrapper and the focused element through a helper that pierces an open shadow root (`src/conformance/renderer/browser.ts:149`, `:155`, `:239-240`, `:282`, `:308-309`, `:340` read `document` directly today).
      - `docs/renderer.md` "Wrap it in a custom element" (`:1216-1242`) is replaced by the packaged element; `docs/adopters-0.4.md`'s "Not delivered" row is answered in `docs/adopters-0.5.md`.
    - Performance: the element adds no work per update beyond one property set; no bench gate beyond Task 6's.
    - Code Quality: the element is a thin shell over `mount`: no validation, drawing or styling logic of its own. The subpath is separate so an app that never registers an element bundles none of it.
    - Security: law 2 — `tree` goes through `update`, so the element cannot draw an unvalidated tree. Law 1 — the element sets no `innerHTML` and evaluates nothing. An attribute can select only a theme or design system the app's `options` already installed.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — placement (§2 of the plan reference: `/dom` may import the DOM) and `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - MDN custom elements: `customElements.define`, `connectedCallback`, `disconnectedCallback`, `attributeChangedCallback`, `observedAttributes`, and property upgrade for values set before definition (`find-docs`, `/mdn/content`).
      - Playwright 1.64 locators and open shadow roots (CSS locators pierce; `page.evaluate` does not) — confirm with `find-docs` before changing the cases.
    - Documentation Reviewed:
      - `docs/renderer.md:1216-1242`; `src/dom/renderer.ts:31-93` (`MountOptions`, `DomSurface`); `src/conformance/dom/page.ts:104`, `:107` (the page appends its sheet to `document.head` and its container to `document.body`); `src/conformance/dom/suite.ts:27`; `package.json:57`, `:138` (the `/dom` and `/conformance/dom` exports); `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md` alternative 7.
    - Options Considered:
      - Register on import — rejected: the global side effect is the reason the 0.4.0 decision gave for not shipping an element.
      - Pass options as JSON attributes — rejected: callbacks, validators and sheets are not strings.
      - Report intents as DOM events — rejected as the only route: `onIntent` returns a promise that drives pending state. The design may add a notification event beside the callback; it is not required here.
      - A separate package — rejected: the element is a few dozen lines with no dependency.
    - Chosen Approach:
      - An explicit define function in its own subpath, properties for objects, attributes for the four strings.
    - API Notes and Examples:
      ```ts
      import { createDomRenderer } from "@arnilo/liveframe/dom";
      import { defineSurfaceElement } from "@arnilo/liveframe/dom/element";
      defineSurfaceElement(createDomRenderer({ catalog, implementations }));
      const el = document.createElement("lf-surface");
      el.options = { validator, theme, designSystem, onIntent: send, fallback, sheets };
      el.tree = tree;
      ```
    - Files to Create/Edit:
      - `src/dom/element.ts`: new; `package.json` `exports`; `scripts/build.ts` and the archive gate's subpath list (tentative — only if subpaths are listed there).
      - `src/conformance/dom/page.ts`, `src/conformance/renderer/browser.ts`: the `element` option and shadow-piercing lookups.
      - `src/__tests__/dom-element-browser.test.ts`: new; `src/__tests__/conformance-dom.test.ts` (tentative name — the existing `/conformance/dom` test) runs the suite a second time inside the element.
      - `examples/demo-host`: a page that embeds one surface through the element.
      - `docs/spec.md` §11, §13, §14 (the renderer bullet names the element); `docs/renderer.md`; `docs/conformance.md`; `docs/adopters-0.5.md`; `README.md` subpath table; `CHANGELOG.md`; the register.
  - Test Cases to Write:
    - `importing_the_element_module_registers_nothing`.
    - `tree_set_before_connect_is_drawn_on_connect`, `disconnect_disposes_the_surface`, `attribute_change_runs_the_switching_sequence`.
    - `defining_a_taken_tag_is_a_typed_error`.
    - `invalid_tree_set_on_the_element_draws_the_fallback`: fails if the element bypasses `update`.
    - `dom_renderer_browser_suite_passes_inside_the_element`: the acceptance's suite run.
    - `portability_scan_excludes_only_dom_subpaths`: the host-API-free scan still passes and lists `/dom/element` with `/dom`.
  - Notes (executed 2026-12-09):
    - Element and `/dom`: `src/dom/element.ts` (`@arnilo/liveframe/dom/element`) exports `defineSurfaceElement(renderer, defaults?)`, `RendererError`, `SurfaceElement`, `SurfaceElementConstructor`, `SurfaceElementDefaults` and `SurfaceElementOptions`. Importing the module touches neither `HTMLElement` nor `customElements` (the element class is created inside `defineSurfaceElement`, so Bun imports work with no DOM and importing registers nothing). Default tag `"lf-surface"`, default isolation `"shadow"`; a taken tag throws `RendererError` (`duplicate-key`, `/tag`), an invalid tag throws `RendererError` (`invalid-prop`, `/tag`). Properties: `options` (`MountOptions` plus optional `themes`/`designSystems` lists) and `tree` (goes through `update`, kept until connect; own properties set before upgrade are promoted in the constructor). Attributes: `theme`, `design-system` (`id@version` from the installed list, unknown values ignored and current kept), `transparency`, and `isolation` (re-mounts on change; switching `"shadow"` → `"none"` clears `shadowRoot.adoptedStyleSheets` and puts a `<slot>` in the existing shadow root so light-DOM children render, and switching back removes the `<slot>` before `mount` reuses the root). `DomSurface` gains `snapshot()` and `shortcut(key, focusedNodeId?)` (reusing `usableShortcutTarget` from `src/dom/keys.ts`), and `/dom` exports `DomRenderer`. `<lf-surface>` delegates `snapshot()` and `shortcut()` to its mounted surface.
    - Shadow-DOM fixes surfaced by running the conformance suite inside `<lf-surface>`: (1) `src/dom/drag.ts` (`pressToDrag`) now captures `event.target` during `pointerdown`, because once the event bubbles past a shadow boundary the browser retargets `event.target` to the shadow host, which made `reorderable` miss the pressed item during `pointermove`; (2) `src/dom/overlay.ts` (`background`) now reads `portal.parentNode` instead of `portal.parentElement`, because a `ShadowRoot` is not an `Element`, so `parentElement` was `null` and modal overlays in shadow mode were not inerting the sibling wrapper.
    - Conformance: `DomPageOptions` gains `element?: boolean`; `domConformancePage({ element: true })` registers `<lf-surface>`, mounts in shadow mode with `sheets` (no `<style>` added to `document.head`), switches through `theme` and `design-system` attributes, sets `tree`, and clones `shadowRoot` in `structure()`. `src/conformance/renderer/shadow.ts` (`conformanceHtml`) and shadow-piercing lookups in `browser.ts`, `shortcuts.ts`, `drag.ts`, `overlays.ts` (including adopting `fixture.exitCss` into `shadowRoot.adoptedStyleSheets`, observing `getRootNode()`, and using `root.elementFromPoint`), `resources.ts`, `view-state.ts`, and `conformance-browser.tsx`'s overlay fixture let every shared browser case run identically in light DOM and inside an open shadow root.
    - Demo host: `examples/demo-host` gains `/embed` (`embed.html`, `embed-client.ts`, `primitives/dom.ts` for its 10 kinds, routes in `server.ts`, and `tests/embed.test.ts`), embedding a placement in `<lf-surface>` in shadow mode with no surface sheets in the document, attribute theme switching, and host intents. Verified against the packed tarball (`tsc --noEmit`, `tests/public-exports.test.ts` and `tests/embed.test.ts` pass; `scripts/demo-test.ts`'s `liveframe gen --check` stopped earlier on pre-existing `widgets/cards/ui.gen.ts` drift from Task 2).
    - Tests: `src/__tests__/dom-element-browser.test.ts` (8, with `fixtures/dom-element-client.ts`: no registration on import, taken/invalid tag `RendererError`, tree before connect and pre-upgrade property promotion, disconnect dispose and move local-state reset, attribute switching/unknown-ignored/isolation shadow↔none, invalid tree fallback and recovery, `snapshot()` and `shortcut()`, hostile page CSS isolation); `dom_renderer_browser_suite_passes_inside_the_element` in `src/__tests__/conformance-dom-browser.test.ts`; `element.ts` in `dom.test.ts`'s no-`innerHTML`/framework-free scan; `dom_element_export_surface` in `exports.test.ts`; `portability_scan_excludes_only_dom_subpaths` in `portability.test.ts`; updated `fixtures/dom-guide.ts` and `dom-guide.test.ts` for the packaged element.
    - Docs reviewed: MDN (`/mdn/content` via Context7, 2026-12-09) on `customElements.define`, `connectedCallback`, `disconnectedCallback`, `attributeChangedCallback`, `observedAttributes` and `customElements.upgrade`; Playwright 1.64.1 (`/microsoft/playwright/v1.64.1` via Context7, 2026-12-09) confirming CSS locators pierce open shadow roots while `page.evaluate` does not.
    - Spec and docs: §11 (`DomSurface.snapshot()`/`shortcut()`, `@arnilo/liveframe/dom/element`), §13 (subpath table, browser subpaths, host-API-free sentence, `domConformancePage({ element: true })`), §14 (renderer bullet names `<lf-surface>`). `docs/renderer.md` ("Wrap it in a custom element" replaced with the packaged element), `docs/conformance.md`, `docs/adopters-0.5.md` (LF-40 row answering 0.4.0's "Not delivered" row; LF-46 updated for `DomSurface`/`<lf-surface>`), `README.md`, `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json` (`./dom DomSurface` widened, `./dom DomRenderer` added, six `./dom/element` exports added, `./conformance/dom DomPageOptions` widened), and `.agents/skills/liveframe-execution/references/{architecture,renderer}.md`.
    - Check: `build`, `gen:check`, `typecheck`, `lint` and `format:check` pass. Standalone runs pass for `dom-element-browser.test.ts` (8/8), `conformance-dom-browser.test.ts` (`dom_renderer_browser_suite_passes_inside_the_element` and `dom_fixture_registry_passes_every_shared_case`), `conformance-renderer-browser.test.tsx` (React drag, arrival/interaction and overlay cases), `api-stability.test.ts`, `archive.test.ts`, `portability.test.ts`, `dom.test.ts`, `exports.test.ts`, `dom-guide.test.ts`, `dom-browser.test.ts`, `dom-motion-browser.test.ts`, `surface-dom-parity.test.ts`, `dom-isolation-browser.test.ts`, `dom-overlay-browser.test.ts`, `dom-drag-browser.test.ts`, `dom-keys-browser.test.ts`, `surface-shortcuts.test.ts`, `conformance-guide.test.ts`, `migration-guide.test.ts`, `docs-links.test.ts`, `docs-spec-structure.test.ts`, `docs-wording.test.ts`, `readme-guide.test.tsx`, and `examples/demo-host` (`embed.test.ts`, `public-exports.test.ts`). The full `bun run test` run at load ~20–24 hit 2,973 pass, 6 skip, 22 fail: one real failure (`every_0_5_break_has_a_migration_heading_and_a_changelog_line`, fixed by naming every new type in backticks in `CHANGELOG.md` and re-verified) and 21 load-induced timeouts/cascades (all re-verified standalone, including `cli_prints_report`, `dom-browser`, and both `conformance-dom-browser` suites).

- [x] Task 8: Add DOM implementations for the starter's layout, content and control kinds (LF-40)
  - Acceptance Criteria:
    - Functional:
      - `packages/starter/src/dom/` holds a DOM implementation for each starter kind that needs no overlay or composite keyboard model: `box`, `stack`, `inline`, `grid`, `scroll`, `separator`, `text`, `hint`, `heading`, `icon`, `image`, `link`, `button`, `textField`, `checkbox`, `switch`, `radioGroup`, `radio`, `slider`, `progress`, `dateField`, `richText`, `chart`, `table`, `tableRow`, `tableCell`, and `meter` and `upload` (added by plan 051; design question 14).
      - Each uses a native element where one exists (`button`, `input` of the matching type, `progress`, `table`) and emits the same events with the same carried values as the React implementation. Each takes the same slot classes, so the starter's design system and `primitiveCss` style both registries with no second sheet.
      - Nothing is exported from the package yet: a registry must cover every kind of its catalog, so the public export arrives in Task 9. The tests here mount against a copy of the starter catalog filtered to these kinds.
      - No file under `packages/starter/src/dom/` imports `react`, `react-dom` or `react-aria-components`.
      - (Amended by Task 5.) The DOM `box` and `stack` match their React twins: the element carries `id = node.domId`, a `box` with `drag` or `drop` calls `dragSource` or `dropTarget`, and a `stack` with an `onReorder` handler calls `reorderable` over its children's elements (found by `domId`, made focusable), with the same `describe` strings, so the `dragLifted`, `dragOver` and `focus` recipes style both registries.
    - Performance: n/a for the gate — recorded only: mount of the starter's largest fixture in `bench/starter-content.bench.ts`, DOM beside React.
    - Code Quality: one file per group, mirroring `content.tsx`, `controls.tsx` and `implementations.tsx`; shared event and value handling is reused from framework-free modules (`rich-text.ts`, and `use-value.ts`'s logic lifted out of its hook), not copied.
    - Security: law 1 — no `innerHTML`; `richText` builds nodes from the parsed, validated value as the React implementation does. Law 3 — implementations set only `node.style` and slot classes.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`; primitives only.
    - Library Documentation to Check Before Implementation:
      - none new; `docs/renderer.md:1121-1215` ("Implement each kind", "Mount a surface") is the `/dom` contract. Read the React implementation of each kind before writing its DOM twin.
    - Documentation Reviewed:
      - `packages/starter/src/implementations.tsx:242` (the v1 registry), `:574` (the v2 registry), `content.tsx`, `controls.tsx`, `data-table.tsx`, `rich-text.ts`, `use-value.ts`; `packages/starter/src/catalog.json` (39 kinds after plan 051) and `catalog.v2.json`; `src/dom/implement.ts:7-80` (`DomNode`, `Draw`, `implement`); `src/dom/place.ts`; `packages/starter/package.json:66-76` (required peers on React and React Aria).
    - Options Considered:
      - Generate DOM implementations from the React ones — rejected: the React ones lean on React Aria components that have no DOM output to copy.
      - Ship the DOM registry as a fifth package — rejected: it must stay in step with one catalog and one design system, which live in the starter.
    - Chosen Approach:
      - Hand-written native-element implementations, proved kind by kind, exported once the set is complete.
    - API Notes and Examples:
      ```ts
      export const button = implement(definitions.button, (node, element) => {
        const el = (element as HTMLButtonElement | undefined) ?? document.createElement("button");
        el.id = node.domId; el.className = node.slot("root"); el.textContent = node.props.label;
        el.onclick = () => node.emit("onPress");
        return el;
      });
      ```
    - Files to Create/Edit:
      - `packages/starter/src/dom/layout.ts`, `content.ts`, `controls.ts`: new.
      - `packages/starter/src/use-value.ts`: split the framework-free part out (tentative — only if the DOM controls need it).
      - `packages/starter/src/__tests__/dom-kinds-browser.test.ts`: new.
  - Test Cases to Write:
    - `each_dom_kind_emits_the_same_events_and_values_as_react`: one table-driven case per kind; fails when a DOM control carries a different value.
    - `dom_and_react_kinds_take_the_same_slot_classes`: fails if a recipe would style one registry and not the other.
    - `starter_dom_files_import_no_react`: an import scan.
    - `dom_rich_text_sets_no_inner_html`.
  - Notes (executed 2026-12-09):
    - Shared helpers: extracted the framework-free starter logic into `packages/starter/src/shared.ts` (`syncValue`, `hostValue`, `layoutTags`, `layoutRoles`, `describeDrag`, `glyphs`/`glyph`, `scale`, `describeChart`, `seriesSlots`, `range`, `fillEnd`, `outsideOptimum`, `byteSize`, `uploadHint`, and pure ISO date helpers `parseIsoDate`, `formatIsoDate`, `daysInMonth`), reused by `use-value.ts`, `implementations.tsx`, `content.tsx`, `controls.tsx` and the DOM modules (`content.tsx` and `controls.tsx` re-export their helpers so existing callers stay unchanged). `rich-text.ts` is reused directly.
    - DOM implementations (28 kinds, nothing exported from the package yet):
      - `packages/starter/src/dom/layout.ts` (`domLayout`): `box` (with `rail`, `dragSource`, `dropTarget`, `id = node.domId`), `stack` (with `dragSource`, `reorderable` over child `domId`s using `getRootNode().getElementById` when connected and `querySelector` on detached first draw so `holdTouch` and `tabIndex = 0` apply on first mount), `inline`, `grid`, `scroll` (including fixed-row windowing and `onRange`), and `separator` (`<hr>`). Also exports `applyStyle` (tracks previously applied `node.style` keys in a `WeakMap` so helper-owned `touch-action` and `transform` are never cleared on update), `setAttr`, `setFlag`, and `syncIconGlyph`.
      - `packages/starter/src/dom/content.ts` (`domContent`, `domContentV2Entries`): `text`, `hint`, `heading`, `icon`, `image`, `link`, `richText` (DOM nodes built only via `createElement`/`createTextNode`, never `innerHTML`), `chart` (native SVG via `createElementNS`, preserving `<svg>` in place across updates), `table`, `tableRow`, `tableCell`.
      - `packages/starter/src/dom/controls.ts` (`domControls`, `domControlsV2Entries`): `button` (with `aria-keyshortcuts`, `domId`, `data-disabled`), `textField` (code-point `maxLength` bound, IME composition guard, `onChange` on blur and `onChange`+`onCommit` on Enter / Ctrl+Enter), `checkbox`, `switch`, `radioGroup` + `radio` (native `<input type="radio">` grouped by `node.domId`, updating child state from `radioGroup` since `/dom` draws bottom-up), `slider` (native `<input type="range">` for keyboard plus pointer drag on the track committing once on `pointerup`, clamping inverted bounds), `progress` (native `<progress>` + visual track/fill and `data-mixed`), `meter` (native `<meter>` + `data-invalid` via `outsideOptimum`), `upload` (native `<input type="file">`, `maxBytes` pre-check, `node.upload` → `onUpload`), and `dateField` (segmented `[role=spinbutton]` editor with digit-by-digit Backspace matching React Aria, no partial-date emission, empty placeholders for impossible dates, and `data-invalid`/`data-readonly`/`data-disabled`).
    - Structural CSS: added `.starter-sr-only`, `position: relative` on the native-input wrapper slots, and `position: absolute; transform: translate(-50%, -50%)` on `.lf_slider_default_thumb` in `packages/starter/src/styles.ts` (zero colour declarations; `designSystemSuite` with contrast audit passes unchanged).
    - Tests: `packages/starter/src/__tests__/dom-kinds-browser.test.ts` (with `dom-kinds-client.tsx`): `starter_dom_files_import_no_react` (also verifies v1 and v2 filtered catalogs pass `createDomRenderer`), `dom_rich_text_sets_no_inner_html_static`, `dom_and_react_kinds_take_the_same_slot_classes`, `each_dom_kind_emits_the_same_events_and_values_as_react` (table-driven across all 28 kinds side-by-side against React), `dom_controls_handle_edge_cases_like_react`, and `dom_rich_text_sets_no_inner_html`. All 6 tests (172 assertions) pass in Chromium, WebKit and Firefox.
    - Performance: `bench/starter-content.bench.ts` (with `bench/starter-content-client.tsx`) records `starter.mount.reactMs` and `starter.mount.domMs` for the largest Task-8 fixture (4,000-char `richText`, 4×100 bar `chart`, `meter`, `upload`) in Chromium production: React 10.700 ms → DOM 6.800 ms (×0.64).
    - Check: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `portability`, `exports`, `archive`, and all starter tests (`generic`, `switch`, `suites`, `icons`, `rich-text`, `windowed`, `windowed-browser`, `data-table`, `data-table-browser`, `controls-browser`, `content-browser`, `dom-kinds-browser` in Chromium/WebKit/Firefox, and `browser.test.ts` cases) pass. Under host load ~52, `browser.test.ts` ran slow enough that `bulk_action_sends_the_selection`'s 80-iteration scroll loop timed out at 120 s when run inside the full file; every remaining case in `browser.test.ts` passed standalone (`every_styled_state_is_reachable`, `shortcut_*`, `reorder_*`, `drop_*`, `upload_*`, `overlay_*`, `text_input_*`, `hydration`), and `data_table_select_all_holds_across_a_scroll` passed in `data-table-browser.test.ts`.
    - Findings for Task 9: `domContentV2Entries` and `domControlsV2Entries` already hold the 6 narrowed v2 bindings for Task 8 kinds, leaving only `menuItem` to rebind in Task 9. `dateField`, `radioGroup`/`radio`, `slider`, `checkbox`, `switch`, `progress`, `meter`, `upload`, `box` and `stack` match the selectors in `packages/starter/src/__tests__/browser-fixtures.ts`, so Task 9 can reuse the React fixtures unchanged.

- [x] Task 9: Complete the starter's DOM registry with overlay and composite kinds, and export it (LF-40)
  - Acceptance Criteria:
    - Functional:
      - DOM implementations for `select`, `menu`, `menuItem`, `popover`, `dialog`, `tooltip`, `tabs`, `tab`, `disclosure` and `dataTable` (plan 051's windowed, handle-backed table; design question 14). Overlays are built on plan 048's framework-free helpers (focus trap and restore, scroll lock, inertness, dismissal, exit motion) and draw into `node.portal`; no other library is added.
      - `@arnilo/liveframe-starter/dom` exports `domImplementations` and `domImplementationsV2`, each covering every kind of its catalog (`catalog.json`, `catalog.v2.json`), so `createDomRenderer({ catalog, implementations: domImplementations })` passes the startup registry check. It also re-exports the React-free `catalog`, `catalogV2`, `themes`, `designSystem` and sheets, because the package root imports React (design question 13); no file under `src/dom/` imports the package root.
      - The starter's peers on `react`, `react-dom`, `react-aria-components` and `@internationalized/date` become optional (`peerDependenciesMeta`), because a DOM-only app needs none of them. The root export still needs them, and the README says so.
      - `domRendererBrowserSuite()` passes for the starter with the same fixtures as its React suite, on a plain page and inside `<lf-surface>` in shadow mode; the shortcut, drop and reorder cases of Tasks 3 and 5 run in both. (Amended by Task 5.) The starter's `reorder` and `drop` fixtures and its `dragStateFixtures` (in `packages/starter/src/__tests__/browser-fixtures.ts`) locate elements by id suffix and slot class only, so they are reused unchanged.
      - The getting-started guide gains a short "without React" variant that CI executes.
    - Performance: `bench/starter-content.bench.ts` gains DOM rows; no existing row regresses beyond 2%.
    - Code Quality: overlay behaviour comes only from the shared helpers; the DOM registry holds no copy of a focus trap or a dismiss rule.
    - Security: law 1 and law 3 as in Task 8. Overlay content stays inside the surface's portal, so the scope attributes and, in shadow mode, the shadow root bound it.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md` and the conformance reference.
    - Library Documentation to Check Before Implementation:
      - MDN `<dialog>` (`showModal`), the `popover` attribute and `:popover-open`, both inside the spec's Baseline 2024 floor (`find-docs`, `/mdn/content`); plan 048's helper API as delivered.
    - Documentation Reviewed:
      - `docs/renderer.md:728-822` ("Keep overlays scoped and accessible": what each primitive owes); `src/conformance/renderer/overlays.ts`; `src/dom/overlay.ts` (plan 048's helpers); `packages/starter/src/implementations.tsx:239` (a `menuItem` is drawn by its `menu`); `packages/starter/package.json:31-76`; `scripts/getting-started-test.ts`; `scripts/release/peer-floors.ts`.
    - Options Considered:
      - Keep React Aria as a required peer and render overlays through a hidden React root — rejected: it defeats a framework-free registry.
      - Export a partial registry in Task 8 — rejected: the startup check fails closed on a missing kind, and an app would have to fill the gaps to mount anything.
    - Chosen Approach:
      - Finish on the shared overlay helpers, then export and prove the whole registry with the suite the request names.
    - API Notes and Examples:
      ```ts
      import { catalog, domImplementations } from "@arnilo/liveframe-starter/dom";
      const { mount } = createDomRenderer({ catalog, implementations: domImplementations });
      ```
    - Files to Create/Edit:
      - `packages/starter/src/dom/overlays.ts`, `collections.ts`, `index.ts`: new.
      - `packages/starter/package.json`: the `./dom` export and optional peers; `scripts/release/peer-floors.ts` and the archive gate (tentative — if they enumerate peers or subpaths).
      - `packages/starter/src/__tests__/dom-conformance.test.ts`: new; the starter's conformance page gains a DOM entry.
      - `docs/getting-started.md`, `scripts/getting-started-test.ts`; `packages/starter/README.md`; `docs/adopters-0.5.md`; `docs/migration-0.5.md` (optional peers: what an app that relied on the starter to pull React in must add); `CHANGELOG.md`; `register-0.5.0-starter.json`.
  - Test Cases to Write:
    - `starter_dom_registry_covers_every_catalog_kind`: for both catalogs; fails closed when a kind is added to either catalog without a DOM implementation.
    - `starter_passes_dom_renderer_browser_suite`, and `…_inside_lf_surface_in_shadow_mode`.
    - `dom_dialog_traps_and_restores_focus_through_the_shared_helpers`, `dom_menu_dismisses_on_escape_and_outside_press`.
    - `starter_dom_entry_resolves_without_react_installed`: the archive gate installs the starter with no React peer and imports `/dom`.
    - `getting_started_without_react_runs`: `bun run guide:test`.
  - Notes (executed 2026-12-10):
    - Shared helpers: lifted the framework-free `dataTable` logic (`rowKeyOf`, `cellText`, `windowOf`, `drawnSelection`, `nextSelection`, `columnPixels`, constants and types) into `packages/starter/src/shared.ts` and re-exported them from `packages/starter/src/data-table.tsx` so React and DOM share one implementation.
    - DOM implementations (`packages/starter/src/dom/`):
      - `overlays.ts` (`domOverlays`, `domOverlaysV2Entries`): `select`, `menu`, `menuItem` (plus `MenuItemV2` binding; `domId` and `aria-keyshortcuts` on each drawn item so menuItem shortcuts can resolve when open), `popover`, `dialog` (modal `openOverlay` with focus trap/restore, scroll lock, inert background, scrim dismiss, Escape dismiss and `data-exiting` synced to `openOverlay`'s exit wait), and `tooltip` (portal bubble on hover/focus without stealing focus, dismissed on leave/blur/Escape). All interactive overlays delegate trap, inertness, scroll lock, dismissal and exit motion strictly to `openOverlay` from `@arnilo/liveframe/dom`.
      - `collections.ts` (`domCollections`): `disclosure` (native `<details>`/`<summary>`), `tabs` and `tab` (roving `tabIndex`, ArrowLeft/ArrowRight/Home/End keyboard switching, focusable active `tabpanel`), and `dataTable` (windowed handle-backed `role="grid"` with passive rAF scroll paging, even-index stripe windowing, sortable column headers, pointer + keyboard column resizers saving `viewState` widths and sizing the table to the sum of column widths, row/all selection with `include`/`exclude` across unread pages, and grid row keyboard navigation).
      - `index.ts`: exports `domImplementations` (`starter.ui@1`, all 39 kinds), `domImplementationsV2` (`starter.ui@2`, all 39 kinds), and React-free re-exports of `catalog`, `catalogV2`, `designSystem`, `themes`, `primitiveCss` and `styles`. No file under `packages/starter/src/dom/` imports React, React DOM, React Aria, `@internationalized/date` or the package root.
    - Package exports, optional peers and archive gate: `packages/starter/package.json` adds the `./dom` export and marks `react`, `react-dom`, `react-aria-components` and `@internationalized/date` optional via `peerDependenciesMeta`. `scripts/release/packages.ts` requires `dist/dom/index.js` in the starter archive. `packages/starter/archive-smoke.ts` checks `./dom` beside `.`, and `packages/starter/archive-dom-smoke.ts` runs in `scripts/release/archive-gate.ts` in a clean install directory with zero optional peers (`archive-gate.ts --dir packages/starter` passes all 3 steps in 5.9 s).
    - Conformance prerequisite: `DomPageOptions` (`src/conformance/dom/page.ts`) gains optional `sheets?: readonly string[]`, adopted right after `baseCss` so `domConformancePage({ element: true, sheets: [primitiveCss] })` brings primitive structural CSS into `<lf-surface>`'s shadow root without adding a `<style>` to `document.head`. `packages/starter/src/__tests__/browser-fixtures.ts` updates its two `.lf_surface` scope lookups to pierce `shadowRoot` (`(host?.shadowRoot ?? host)?.querySelector(".lf_surface")`), keeping all fixtures identical between React, plain `/dom` and `<lf-surface>` shadow mode.
    - Tests: `packages/starter/src/__tests__/dom-conformance.test.ts` (with `dom-client.ts`): `starter_dom_registry_covers_every_catalog_kind` (v1, v2 and fail-closed unknown kind), `starter_passes_dom_renderer_browser_suite` (49/49 pass), `starter_passes_dom_renderer_browser_suite_inside_lf_surface_in_shadow_mode` (49/49 pass, including shortcuts, pointer/keyboard drag/drop/reorder, overlays, dataTable selection/view-state/paging, upload and all styled states), `dom_dialog_traps_and_restores_focus_through_the_shared_helpers`, `dom_menu_dismisses_on_escape_and_outside_press` and `starter_dom_entry_resolves_without_react_installed`. Updated `dom-kinds-browser.test.ts`'s file scan list; all 6 tests pass, `data-table-browser.test.ts` (6/6) passes, and the React starter overlay/selection tests pass.
    - Getting started without React: `docs/getting-started.md` adds section 10 ("Draw the same tree without React", `dom-client.ts` embedding `<lf-surface>` via `@arnilo/liveframe-starter/dom`, served at `/dom`), and `scripts/getting-started-test.ts` verifies `/dom` renders `"Hello, Ada"` and round-trips `Press` (`Pressed 1 times` → `Pressed 2 times`); `bun scripts/getting-started-test.ts` passes in 8.5 s.
    - Benchmark (`bench/starter-content.bench.ts` + `bench/starter-content-client.tsx`): uses the exported full `domImplementations` (dropping Task 8's filtered catalog) and adds `starter.dataTable64Mount.{reactMs,domMs}` beside `starter.mount.{reactMs,domMs}`. Chromium production: largest fixture React 10.200 ms → DOM 6.650 ms (×0.65); 64-column `dataTable` React 33.250 ms → DOM 2.250 ms (×0.07); existing server rows unchanged (`richText` 0.341 ms, `chart` 0.957 ms, `dataTable64` 9.894 ms, `meterUpload` 0.304 ms).
    - Docs reviewed: MDN (`/mdn/content` via Context7, 2026-12-10) on `HTMLDialogElement.showModal()` and the `popover` attribute / `:popover-open`; `openOverlay` in `src/dom/overlay.ts` was used directly so modal dialogs stay scoped in the surface portal with counted inertness and scroll lock rather than `showModal()`.
    - Spec and docs: `docs/spec.md` §13 (`@arnilo/liveframe-starter` optional peers and `@arnilo/liveframe-starter/dom`), `packages/starter/README.md`, `docs/conformance.md` (`DomPageOptions.sheets`), `docs/adopters-0.5.md` (LF-40 updated, starter DOM registry removed from "Not delivered"), `docs/migration-0.5.md` ("Other changes to check" optional peers note), `CHANGELOG.md`, `scripts/release/api/register-0.5.0.json` (`DomPageOptions` reason updated), `scripts/release/api/register-0.5.0-starter.json` (8 `./dom` exports added).
    - Check: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability`, `migration-guide`, `docs-spec-structure`, `docs-links`, `docs-wording`, `archive`, `portability`, `exports`, `dom`, `dom-element-browser`, `conformance-dom-browser`, all starter suites and `dom-conformance.test.ts`, `archive-gate --dir packages/starter`, `starter-content.bench.ts` and `getting-started-test.ts` all pass.
    - Finding for Task 10: `packages/starter/src/dom/overlays.ts` puts `domId` on each drawn `menuItem`, so a `menuItem`'s shortcut works in `/dom` while the menu is open (Task 3 noted React Aria owns the item's DOM id and fails closed in `/react`).

- [x] Task 9a: Execute impact findings F1 to F4 (owner's approval 2026-12-10)
  - Acceptance Criteria:
    - Functional:
      - F1: regenerate `examples/demo-host/widgets/{cards,hello,queue,summary,welcome}/ui.gen.ts` so `bun run demo:test` passes `liveframe gen --check` and all demo tests.
      - F2: update `docs/security.md` (0.5.0 audit entries for LF-46, LF-47, LF-40), `docs/model.md` (Phases D and E), `README.md` (subpath and starter descriptions), `CHANGELOG.md` line 7 summary and `.agents/skills/liveframe-execution/references/architecture.md` exports list.
      - F3: in `src/dom/keys.ts`, read `keyboard.composedPath?.()[0]` for the `typesText` guard so bare-letter keystrokes in a text input inside an open shadow root do not fire an outer surface's shortcut; prove with `shortcut_does_not_fire_when_typing_in_a_nested_shadow_text_input`.
      - F4: give each browser test in `src/__tests__/dom-isolation-browser.test.ts` and `src/__tests__/dom-element-browser.test.ts` an explicit `30000` timeout so Firefox and host load do not trip Bun's 5 s default and kill the shared Playwright browser.
    - Performance: no added work on `keydown` beyond one `composedPath?.()[0]` read when a surface has shortcuts.
    - Code Quality: surgical fixes only; no public API changes.
    - Security: F3 strengthens the text-input shortcut guard across open shadow boundaries (law 4); F2 documents every Plan 052 security guarantee and rejection test in `docs/security.md`.
  - Approach:
    - Skills to Use:
      - `surgical-patch` — narrow fixes for each approved `execute` finding.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `plans/evidence/052-impact-analysis.md` (findings F1–F4).
    - Options Considered:
      - Defer F1–F4 to backlog — rejected: F1 breaks `bun run demo:test`, F3 leaves a cross-shadow text-input leak for plan 053, F4 causes Firefox cascades, and F2 leaves `docs/security.md` and `docs/model.md` behind.
    - Chosen Approach:
      - Execute all four in one surgical task above Task 10.
    - API Notes and Examples: n/a.
    - Files to Create/Edit:
      - `examples/demo-host/widgets/{cards,hello,queue,summary,welcome}/ui.gen.ts`
      - `src/dom/keys.ts`, `src/__tests__/fixtures/dom-keys-client.ts`, `src/__tests__/dom-keys-browser.test.ts`
      - `src/__tests__/dom-isolation-browser.test.ts`, `src/__tests__/dom-element-browser.test.ts`
      - `docs/security.md`, `docs/model.md`, `README.md`, `CHANGELOG.md`, `.agents/skills/liveframe-execution/references/architecture.md`
  - Test Cases to Write:
    - `shortcut_does_not_fire_when_typing_in_a_nested_shadow_text_input`: fails if `listenShortcuts` checks only the retargeted `keyboard.target`.
  - Notes (executed 2026-12-10):
    - F1: regenerated all five `examples/demo-host/widgets/*/ui.gen.ts` modules; `bun run demo:test` passes (143/143 across 16 files, including `gen --check`, `typecheck` and `embed.test.ts`).
    - F2: added LF-46, LF-47 and LF-40 rows to `docs/security.md` § "0.5.0 audit", updated `docs/model.md` (Phases D–E), `README.md` (subpath table and starter blurb), `CHANGELOG.md` line 7 and `.agents/skills/liveframe-execution/references/architecture.md`.
    - F3: `listenShortcuts` in `src/dom/keys.ts` checks `typesText(deepTarget)` from `keyboard.composedPath?.()[0]` while keeping `focusedNode` on `keyboard.target`; `shortcut_does_not_fire_when_typing_in_a_nested_shadow_text_input` passes in Chromium, Firefox and WebKit.
    - F4: added explicit `30000` test timeouts in `dom-isolation-browser.test.ts` and `dom-element-browser.test.ts`; all 20 tests across `dom-keys-browser`, `dom-isolation-browser` and `dom-element-browser` pass in Chromium, Firefox and WebKit with no `--timeout` override.
    - Check: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `api-stability` (21/21), `migration-guide` (7/7), `portability` (20/20), `docs-links`, `docs-wording`, `docs-spec-structure`, `dom`, `demo:test` (143/143) and Firefox/WebKit browser runs all pass.

- [x] Task 10: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/052-impact-analysis.md` records each of the twelve impact areas, or `None — <reason>`. Findings go to the owner in one table with a recommended disposition; `execute` findings become tasks above this one, `backlog` findings go to `plans/backlog.md` and Further Actions. It disposes of Task 3's findings (adapters expose no live snapshot for `shortcuts`; a starter `menuItem` shortcut fails closed) and re-runs Task 3's selection and render A/Bs on a quiet host. The sweep also states, for plan 053, what the isolation mode guarantees between a layout surface and the surfaces in its slots, and what it does not.
    - Performance: the sweep lists the validator, arrival, `checkOffered` and `/dom` mount bench rows before and after.
    - Code Quality: the sweep checks that every register entry has a changelog or migration line, that no existing corpus expectation changed, and that the MCP tools (`src/cli/mcp.ts`) and the demo host show the new forms.
    - Security: the sweep states, per addition, the law it touches and the rejection test that holds it.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `references/liveframe.md` §5; Task 1's design and decision.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 9, including the liveframe-execution skill references for formats and the renderer.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench && bun run demo:test && bun run guide:test
      ```
    - Files to Create/Edit:
      - `plans/evidence/052-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan's Compromises Made and Further Actions.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-10):
    - Swept all twelve impact areas in `plans/evidence/052-impact-analysis.md`, covering the 59 core and 11 starter register entries (`api-stability.test.ts` 21/21, `migration-guide.test.ts` 7/7), zero modified corpus files (34 added, `corpus.test.ts` pass), the four-laws rejection table, MCP (`cli-mcp.test.ts` 93/93) and demo-host coverage, before/after benchmarks (`validator.bench.ts`, `selection.bench.ts` A/B, `render.bench.ts`, `host.bench.ts` drop 0.84× ≤ 2×, `dom.bench.ts` shadow and 200-item reorder, `starter-content.bench.ts` DOM ×0.64 / ×0.07 React), and the isolation contract for plan 053.
    - Owner approved the recommended dispositions of F1–F8 on 2026-12-10: F1–F4 executed in Task 9a (`1e876f5`: demo-host `ui.gen.ts` regeneration, `docs/security.md`/`docs/model.md`/`README.md`/`CHANGELOG.md`/`architecture.md` sync, `src/dom/keys.ts` `composedPath()[0]` text-input guard across open shadow boundaries, and explicit `30000` browser test timeouts); F5 (React `<Surface>` live `snapshot()`/`shortcut()` handle) and F6 (starter React `menuItem` shortcut) added to `plans/backlog.md` (P3); F7 (quiet-host 2% A/B and shadow-ratio proofs at host load 11–54) and F8 (starter peer floors) folded into their existing backlog entries.
    - Whole-plan verification: `build`, `gen:check`, `typecheck`, `lint`, `format:check`, `docs-*`, `portability`, `exports`, `api-stability`, `migration-guide`, `corpus`, `offered`, Plan 052 unit/browser suites in Chromium (86/86), WebKit (including 49/49 plain + 51/51 shadow-mode starter conformance) and Firefox (32/32 + Task 9a 20/20), `bun run demo:test` (143/143), `bun run guide:test` (6.8 s), and `bun run release:gate` (all 4 packages including React-free starter DOM install) all pass. Updated `roadmap.md` §3.

## Verification (whole plan)

- `bun run check`
- `bun run bench`
- `bun test --conditions liveframe:source ./src/__tests__/corpus.test.ts ./src/__tests__/offered.test.ts ./src/__tests__/dom-isolation-browser.test.ts ./src/__tests__/dom-element-browser.test.ts`
- `LIVEFRAME_BROWSER=webkit bun run test` and `LIVEFRAME_BROWSER=firefox bun run test`
- `bun run demo:test` and `bun run guide:test`
- `bun run release:gate`

## Compromises Made

- **Quiet-host 2% A/B and shadow-ratio gates remain inconclusive on the loaded workstation (F7).** Host load stayed 11–54 throughout execution and the Task 10 sweep, so `validator`, `selection`, `render` 2% A/Bs and Chromium production shadow-mode mount/patch ratios (1.10× / 1.05×) are carried to plan 056 Task 6's quiet release run. All CPU/count gates and `checkOffered` drop ratio (0.84×–1.29× ≤ 2×) passed.
- **No `@scope` isolation mode.** `@scope` reached Baseline Newly available on 2025-12-09 (outside the Baseline 2024 floor) and cannot stop hostile `!important` light-DOM rules, so only `isolation: "shadow"` ships here; plan 053 owns light-DOM nested-surface isolation.
- **No live `snapshot()`/`shortcut()` on React `<Surface>` (F5).** `DomSurface` and `<lf-surface>` expose both since Task 7, while React `<Surface>` stays unchanged in 0.5.0 and is backlogged (P3).
- **Starter React `menuItem` shortcut fails closed while open (F6).** React Aria owns `MenuItem`'s HTML `id`, so `usableShortcutTarget` cannot locate `node.domId` in the React starter registry (`@arnilo/liveframe-starter/dom` sets `domId` and works while open); backlogged (P3).
- **Documented shadow-mode and drag limits.** `rem`, `@font-face`, `dir` and global `--lf-m` registration cross shadow boundaries by design; drag helpers perform no viewport-edge auto-scroll; no cross-surface drag, key sequences, SSR for `/dom` or declarative shadow DOM ship.

## Further Actions

- **Expose a live snapshot and shortcut handle on React `<Surface>` (P3 — F5):** design an additive `SurfaceHandle` ref or `onShortcuts` callback on `<Surface>` to match `DomSurface` and `<lf-surface>` (`plans/backlog.md`).
- **Support shortcuts on starter React `menuItem` (P3 — F6):** resolve `MenuItem`'s HTML `id` or ancestor `aria-disabled` check so starter React matches starter DOM while a menu is open (`plans/backlog.md`).
- **Re-run the full benchmark suite on a quiet host (P1 — F7, folded):** confirm Plan 052's 2% A/B non-regression gates (`validator`, `selection`, `render`) and Chromium production shadow-mode mount/patch ratios in plan 056 Task 6 (`plans/backlog.md`).
- **Test the starter's peer floors (P3 — F8, folded):** extend `scripts/release/peer-floors.ts` to test `@arnilo/liveframe-starter` at React 19.0.0 / React Aria 1.22.0 and with zero optional peers (`plans/backlog.md`).
- **Plan 053 (LF-52, nested surfaces):** consume the isolation contract in `plans/evidence/052-impact-analysis.md` — decide outer shortcut bubbling across shadow boundaries, exclude nested shadow hosts from outer focus continuity, and replace `nested_surfaces_are_a_recorded_limitation` in light DOM.

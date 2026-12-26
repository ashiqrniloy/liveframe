# Phase 7 Part AT: Renderers Without CSS

Depends on: [plan 058](058-Phase-7-Part-AS-Catalog-Structure.md) complete, including its impact analysis. Builds on [the catalog states how each element is built](../decision-logs/2026-12-26-1302-catalog-states-how-each-element-is-built.md), "the structure decision" below. That decision approves no renderer without CSS and no native API, so **Task 1 asked the owner to approve this plan's public surface before any code**: [approved](../decision-logs/2026-12-26-1819-public-surface-for-renderers-without-css.md) on 2026-12-26.

## Objectives

- Let an app draw a Liveframe tree in a native window from the library's own data, without parsing CSS or class names.
- Ship the surface core as one file that a bare JavaScript engine can load.
- Give such a renderer conformance cases it can run without a browser.

## Expected Outcome

- For any drawn part and any set of active states, a renderer can read the resolved structure and recipe values through public functions. It never rebuilds a recipe key or a state rule.
- `@arnilo/liveframe/surface.bundle.js` loads in QuickJS with no host API and runs a surface: accept, patch, local state, emit.
- A renderer in any language can be checked through a small driver, against cases shipped in `/conformance`.
- One documentation section says what a renderer without CSS must do.
- Web hosts see no change: existing sheets, `/react` and `/dom` behave and measure as before.

This plan implements a gap reported by the evaluation of a native renderer for Clay, in roadmap Phase 7. Spec sections touched: §6.2 and §6.4 (states and structure as values), §11 (node contexts) and §13 (exports and conformance). Every change is additive. No version is bumped; the owner decides which release carries it.

**Out of scope:** a native renderer or native primitives (spec §14; they belong to the app), a Rust core (the [proposal](evidence/rust-core-proposal.md) stays undecided and nothing here depends on it: the TypeScript core remains the only one), any change in Clay or Synapta, and any change to plan 058's text or format.

## Known at planning time

- Clay's GPUI spike ran the 0.4.0 surface core unmodified in embedded QuickJS. It had to build its own bundle, its own recipe key and its own context walk.
- A trial on the Rune toolkit drew one widget from resolved recipes and a structure table. It had to copy the state order and the hover rule by hand.
- Already public, and enough: `resolveRecipes`; `NodeContext.node.style`, the raw style props, beside the projected `style`; the surface core's `timers`, `intentId`, `confirm` and `speak` hooks.
- Not public: `resolveStructure` (written by plan 058 Task 2 in `src/formats/structure.ts`), the variant key a context's slot classes carry (`src/surface/core.ts`, `key` in `context`), and the state order and guards (`src/css/design-system.ts`, `stateSelectors` and `stateRules`).

## Rules for every task

1. **Data, not a toolkit.** Nothing here names Rune, GPUI or Clay, and no value is shaped for one of them.
2. **One definition.** A state order, key or cascade that CSS uses is the one a native renderer reads. No second copy.
3. **The web pays nothing.** Sheets keep their bytes, and the client benches stay within their budgets.
4. **Leave 058 alone.** If 058's delivered code differs from this plan, amend this plan. One exception, approved in Task 1: the group list of combined structure states.
5. **Register.** Each declaration change has an `added` or `widened` entry in the current register, in the task that makes it. A task that needs `changed` or `removed` stops and asks the owner.

## Tasks

- [x] Task 1: Settle the public surface, record the baseline, and get the owner's approval
  - Acceptance Criteria:
    - Functional:
      - `plans/evidence/059-native-renderer-design.md` answers each question, with a reason and the test that will hold it:
        1. **Structure as values.** Export `resolveStructure(catalog)` as 058 left it, or change its shape first? It assumes a valid catalog. Proposed: the export validates first and throws like `resolveRecipes`, and the internal function stays.
        2. **The key.** How a context names its entry in both tables. Proposed: `NodeContext.recipe`, for example `button.primary__critical`, the value the core already computes for `slot()`.
        3. **States together.** Given the active states of a part, which values win? Proposed: one pure function that returns the active states in cascade order after the guards (hover and press are cancelled by `disabled` and `pending`), so both tables use one rule. It covers a state that holds on the root while a renderer draws another slot. The note states how recipe and structure state entries then combine, and proves it matches the sheets.
        4. **Names to values.** How a renderer reads a `space.*` name used by a style prop or a structure entry, a typography role, a theme colour with alpha, and a density, when the design system uses `extends`. List what is public today, and add only what is missing.
        5. **Responsive style props and container widths.** Whether the raw `node.style` and the catalog's breakpoints are enough. Proposed: yes, documented; no new function.
        6. **What a bare engine lacks.** The core's behaviour without timers, `crypto` or `structuredClone`, and the realm rule for JSON input.
        7. **The bundle's exports.** Proposed: the root export plus `/surface`, as one namespace, like `validator.bundle.js`.
        8. **The conformance driver.** The smallest set of calls a native client must answer, and which existing cases depend on a browser and stay there.
      - The owner approves the proposed surface. The approval is recorded with `create-decision-log`. **No later task starts before it.**
      - The note re-checks "Known at planning time" against 058's final code and lists every difference.
    - Performance: the note records `bun run bench --only surface-core,surface-cost,css,validator` and the size of `validator.bundle.js`, with the machine's load, and sets the budgets of Tasks 2 and 3.
    - Code Quality: one evidence file and one decision log; no source change.
    - Security: the note names the check that holds each of the four laws. A renderer without CSS must still draw only validated contexts and send only the core's intents.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`, `references/styling.md`, `references/architecture.md`; `create-decision-log`.
    - Library Documentation to Check Before Implementation:
      - QuickJS-NG and `quickjs-emscripten-core` at the repository's pinned version: modules, pending jobs, missing globals.
    - Documentation Reviewed:
      - `docs/renderer.md` "Writing another renderer"; `docs/packages.md` "Embed the single-file bundle"; [`evidence/058-structure-design.md`](evidence/058-structure-design.md) answers 1, 6 and 7.
    - Options Considered:
      - Add this to plan 058 — rejected by the owner: 058 is being executed.
      - Let each native client derive keys and states itself — rejected: two trials did, and each is a copy that can drift.
      - Return one finished "computed style" per part — left for question 3: simplest for a renderer, but it fixes a larger shape for good.
    - Chosen Approach:
      - Expose what the library already computes, and nothing it does not.
    - API Notes and Examples:
      ```ts
      // Proposed; Task 1 settles the names.
      const structure = resolveStructure(catalog); // one record per kind, variant key and slot
      const recipes = resolveRecipes(system, { catalog, registry });
      context.recipe; // "button.primary__critical"
      activeStates(catalog, ["hover", "disabled"]); // ["disabled"]
      ```
    - Files to Create/Edit:
      - `plans/evidence/059-native-renderer-design.md`; `decision-logs/<date>-<title>.md`; this plan, if an answer changes it.
  - Test Cases to Write:
    - none; each answer names the test a later task writes.
  - Notes (executed 2026-12-26):
    - [Design note](evidence/059-native-renderer-design.md) and [decision](../decision-logs/2026-12-26-1819-public-surface-for-renderers-without-css.md). Four prototypes, each checked by a second reader.
    - **The surface changed from the proposal.** One `resolveDesign` replaces `resolveStructure` and `activeStates`, because one list of states cannot match both tables. Tasks 2 to 5 are amended below.
    - The owner also approved a shared group list for structure states (it amends spec §6.4 and 058's code), documenting the memory growth in Bellard's QuickJS, and a ninth case.
    - Baseline: the validator bench stage fails before any change (`applyPatch`, 3.13 ms CPU against 2).
    - Five defects in what ships today (D1 to D5 in the note) go to Task 6.

- [x] Task 2: Expose structure, keys and states as values
  - Acceptance Criteria:
    - Functional:
      - `resolveDesign` and its types are exported from the root, as the design note states them. A catalog without a table gives an empty structure; an invalid catalog, system, density, part or state is refused.
      - A node context names its recipe key. It is equal to the variant part of its slot classes for every variant and axis combination, and it finds an entry in both tables.
      - `part()` applies the cascade order, guards and combining rules that the sheets use, including the app's own states and a density.
      - `values` and `motions` equal what the design-system sheet writes, through `extends` and a density.
      - The structure sheet and `combineStates` read one group list.
      - Every sheet of the proof, the starter and the demo host, and every existing context field, is byte-identical.
    - Performance: the build and update rows of `bench/surface-core.bench.ts` stay within 2% CPU, interleaved with the parent commit, or within the noise Task 1 recorded. `resolveDesign` and `part()` keep the design note's budgets.
    - Code Quality: `/css` and the new function read one state order and one guard list. Nothing in the root imports `/css` or `/surface`.
    - Security: law 3 — the values are the validated tables' own; no function accepts or returns CSS text.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/styling.md`, `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `src/formats/structure.ts`, `src/formats/vocabulary.ts:100-107`, `src/formats/axes.ts:110`, `src/css/design-system.ts` (`stateSelectors`, `stateSelectorsFor`, `stateRules`), `src/surface/core.ts:1280-1345`; spec §6.2 and §11.
    - Options Considered:
      - Publish the functions from `/css` — rejected: they return values and a native client has no CSS.
      - Parse the key out of `slot()` — rejected: class names are a CSS detail.
    - Chosen Approach:
      - One function over the existing cascade. The state order, the cancelling states and the group list move to the formats layer, and `/css` reads them there.
    - API Notes and Examples:
      ```ts
      import { resolveDesign } from "@arnilo/liveframe";
      const design = resolveDesign(system, { catalog, registry });
      design.part(context.recipe, "label", ["hover"], ["disabled"]); // { recipe, structure }
      ```
    - Files to Create/Edit:
      - `src/design.ts`: new. `src/formats/structure.ts`, `src/formats/vocabulary.ts`, `src/index.ts`, `src/css/design-system.ts`, `src/css/structure.ts`, `src/surface/core.ts`.
      - `docs/spec.md` §6.2, §6.4, §11 and §13; `docs/formats.md`; `docs/renderer.md`.
      - the current release register; `CHANGELOG.md`.
  - Test Cases to Write (tentative file `src/__tests__/native-values.test.ts`):
    - `resolved_structure_matches_the_sheet`: fails if a word reaches the sheet but not the value, or the reverse.
    - `context_recipe_finds_its_entries`: every variant and axis combination of the proof catalog; fails on a wrong join.
    - `part_values_match_the_browser`: for each pair of states, on the part, its root and an enclosing root, the values equal the computed style of the sheets; the proof catalog, random hostile systems and planted density and pending cases. Fails on a wrong order, guard or shorthand.
    - `same_look_equals_same_text`: the "equal to rest" test agrees with the projected text.
    - `names_resolve_as_the_sheet_writes_them`; `responsive_values_match_the_browser` (Task 5's documented rules).
    - `an_undeclared_state_is_refused`, `an_invalid_catalog_is_refused`, `an_undeclared_density_is_refused`.
    - `portability.test.ts`, `exports.test.ts`: cover the new exports.
  - Notes (executed 2026-12-26):
    - `resolveDesign`, `ResolvedDesign`, `ResolvedPart` and `NodeContext.recipe`. The state order, the states that cancel hover and press, and the group list now have one definition, in the formats layer.
    - Structure states that name different words of one group now combine by the wider list the owner approved. The sheets of 106 catalogs and 49 design systems kept their bytes, the proof's, the starter's and the demo host's among them.
    - `responsive_values_match_the_browser` is written in Task 5, with the rules it checks. The browser cases pass in Chromium, Firefox and WebKit.
    - **Budgets.** `resolveDesign` costs 1.21 times `resolveRecipes` (limit 1.5); `part()` 7.0 µs with two states (limit 10). Context build against the parent commit, 20 interleaved rounds at load 10 to 25: 0.946 [0.858, 1.015] on the proof's tree, which passes; 1.032 [0.956, 1.068] on 5,000 nodes, which is inconclusive at 2% and inside the noise (identical code: 0.997 [0.957, 1.073]). Heap a node is unchanged.
    - 13 planted errors in the code: the new tests catch 11, the existing byte tests the other two.
    - `winningStates`, which Task 4's suite shares, is in `src/design.ts` from this task's commit on.

- [x] Task 3: Ship the surface core as one file
  - Acceptance Criteria:
    - Functional:
      - `bun run build` writes `dist/surface.bundle.js`, exported as `@arnilo/liveframe/surface.bundle.js`: one minified ES module with no import and no `node:` or `bun:` reference.
      - Loaded in the repository's QuickJS engine with **no host API**, it compiles a validator, accepts a tree given as JSON text, applies a patch, changes local state, raises an intent and resolves a design. Its results equal those in Bun. The engine runs with a 128 KiB stack.
      - Every `ui-tree` and `tree-patch` corpus case and every `conformance/patch` vector gives the same verdict, error kinds and pointers in that engine.
      - A rated event and an announcement work with timers the host supplies, and behave as documented without them.
    - Performance: the file's raw and gzip size stay within Task 1's budget. Load time, and memory with one proof surface, are recorded in QuickJS.
    - Code Quality: built by the existing `buildBundle` with one new entry file. No second build path.
    - Security: the archive gate runs `assertSelfContained` on it, as it does for the other two. An input object from another realm is refused. Deeply nested text is refused inside the engine, which then accepts a good tree.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/architecture.md`; `find-docs` for the QuickJS wrapper.
    - Library Documentation to Check Before Implementation:
      - `quickjs-emscripten-core` 0.32.0: module loading, `executePendingJobs`, memory use.
    - Documentation Reviewed:
      - `scripts/build.ts:76-93`, `scripts/validator-bundle.ts`, `scripts/release/archive-gate.ts:250-258`, `src/__tests__/validator-bundle.test.ts`, `src/__tests__/archive.test.ts:135`.
    - Options Considered:
      - Let each host bundle `/surface` itself — works today, and rejected: every native host repeats it, and the release checks nothing.
      - Widen `validator.bundle.js` — rejected: server hosts would load a surface core they never use.
      - A JSON-only bridge inside the bundle — rejected for now: its shape depends on the client's language. The guide shows one.
    - Chosen Approach:
      - A third single-file bundle beside the two that exist.
    - API Notes and Examples:
      ```ts
      // scripts/surface-bundle.ts
      export * from "../src/index.ts";
      export * from "../src/surface/index.ts";
      ```
    - Files to Create/Edit:
      - `scripts/surface-bundle.ts`: new. `scripts/build.ts`, `package.json`, `scripts/release/archive-gate.ts`.
      - `docs/packages.md`; `docs/compatibility.md`; `docs/spec.md` §13; the current release register; `CHANGELOG.md`.
  - Test Cases to Write:
    - `surface_bundle_is_self_contained` (`src/__tests__/surface-bundle.test.ts`).
    - `surface_bundle_runs_a_surface_in_a_bare_engine` (tentative: `packages/runner-quickjs/src/__tests__/surface-bundle.test.ts`, where the engine is already installed): fails if any host API is needed.
    - `surface_bundle_agrees_with_the_corpus`: fails on any difference between engines.
    - `archive.test.ts`, `exports.test.ts`: the new subpath.
  - Notes (executed 2026-12-26):
    - The bundle is 249,337 B, 82,096 B gzip (limits 262,144 and 90,112). It has the root exports and `/surface`, without a name collision.
    - In QuickJS with a 128 KiB stack and no host API it gives the same verdicts, error kinds and pointers as Bun for every `ui-tree`, `tree-patch` and `conformance/patch` case.
    - **Cost in that engine**, at load 30, with the proof's 679 nodes: load 229 ms, compile 88 ms, accept 137 ms, a one-node patch 2.0 ms; 2.6 MiB. Memory grows with each patch, as Task 1 found (1.9 to 4.8 MB over 1,000 patches of a small surface), and a new core gives it back.
    - `docs/compatibility.md` is unchanged: its sections are notes of past releases, and the release plan writes the next one. There is no register entry, because the bundle has no declarations; `package.json` and `exports.test.ts` hold the subpath.

- [x] Task 4: Conformance cases that need no browser
  - Acceptance Criteria:
    - Functional:
      - `/conformance` exports a suite for renderers without a browser. The app passes a driver whose async calls are only what Task 1 settled: open a surface, show a tree, report what is drawn, operate a part, and return the intents raised. A driver can sit in front of a separate process.
      - Its cases cover: an invalid arrival shows only the fallback and recovers; a `when: false` node is absent; an event raises exactly one complete intent; `setLocal` redraws and never reaches the host; a confirm-required action without a yes sends nothing; focus and local state survive a revision; every node has the role and name its definition declares; each part with a structure entry reports the sizes, placement and hidden state the table gives; a changed focus mark moves focus once.
      - Failures name the case, the node and the rule. A subject that cannot report something fails; it is never skipped silently.
    - Performance: on the in-repository subject the suite finishes in under 5 seconds.
    - Code Quality: fixtures and expectations are shared with the browser suite where the rule is the same. The browser suite's case list and results do not change. `/conformance` still imports no browser library.
    - Security: a planted subject that draws a rejected tree, and one that sends an intent the core refused, both fail.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `src/conformance/case.ts`, `src/conformance/renderer/browser.ts`, `src/conformance/renderer/intents.ts`, `src/conformance/host.ts`; `docs/conformance.md`; 058 Task 6's case as delivered.
    - Options Considered:
      - Make the browser suite run without a browser — rejected: most of its cases are about DOM focus, scroll and style.
      - Compare exact boxes — rejected: fonts differ, as 058 Task 6 found.
      - Wait for a real native client — considered: the driver would then be proved by its real user. Rejected because the client's own build needs a judge from its first primitive. Clay's first use may still widen the driver.
    - Chosen Approach:
      - A small driver and shared fixtures, proved on a renderer written for the test: it runs `surface.bundle.js` in QuickJS and draws plain records, with no DOM and no CSS.
    - API Notes and Examples:
      ```ts
      // Proposed; Task 1 settles the names.
      for (const c of nativeRendererSuite({ catalog, capabilities, manifest, driver, fixtures })) test(c.name, () => c.run());
      ```
    - Files to Create/Edit:
      - `src/conformance/native.ts`: new (tentative name). `src/conformance/index.ts`.
      - `src/__tests__/fixtures/`: the plain-record renderer (tentative; it stays in tests and is never published).
      - `docs/conformance.md`; `docs/spec.md` §13; the current release register; `CHANGELOG.md`.
  - Test Cases to Write (`src/__tests__/conformance-native.test.ts`):
    - `the_plain_renderer_passes`.
    - `each_case_catches_its_planted_mistake`: one broken subject per case; fails if any case cannot fail.
  - Notes (executed 2026-12-26):
    - `nativeRendererSuite` has nine cases and a driver of five calls. The test renderer passes in Bun and inside QuickJS. A run takes about 0.3 s, against a limit of 5 s.
    - 39 planted mistakes are each caught by the case that should catch them. Among them are a renderer that draws a rejected tree and one that sends an intent the core refused.
    - **A review found eight gaps, all fixed**: overlapping children passed when reported as `over`; an always hidden part counted as drawn; a key for a variant no example draws was skipped; roles behind a true `when`, and visible content of a closed node, went unchecked; an intent without an id passed; and a style prop that beats the table failed an honest client in two ways.
    - **A second review, after this task's commit, found 13 more, fixed in a follow-up commit.** Dishonest reports that passed: one intent id used for everything, the fallback over a drawn tree, an exposed node inside a closed one, a fixed part drawn too large, and a child piled on others under `position: relative`. Honest clients that failed: a part the table lifts out of the line in one state, a style `position` over `cover` or `over`, and a state no step can reach. For the last, the fixtures gained an optional `unreachable` list, which the approved surface did not name.
    - The suite trusts the reports, and `docs/conformance.md` lists what it does not judge.
    - The browser suites share five helpers with it (`src/conformance/shared.ts`). Their case list is unchanged.

- [x] Task 5: Say how to write a renderer without CSS
  - Acceptance Criteria:
    - Functional:
      - `docs/renderer.md` gains a section that takes a reader from the bundle to a drawn, operable part: load the engine, pass JSON text, walk contexts by identity, look up both tables by `recipe`, apply active states, resolve names, emit, supply timers and intent ids, and run the suite.
      - It restates the structure decision's renderer rules by link, and lists what the app must do itself: text shaping, focus order, overlays, scrolling, motion, accessibility roles, images and files.
      - It states plainly that the library ships no native renderer and that `/preview` shows the web drawing, so an author's preview can differ from a native window.
    - Performance: it gives the measured engine memory and update cost of Task 3, with the machine and load, and says when a host may prefer to validate elsewhere.
    - Code Quality: the examples are taken from the test renderer, so they run. The docs checks for links, wording and structure pass.
    - Security: it states that the client must validate what it receives, and what is lost if it does not.
  - Approach:
    - Skills to Use:
      - `liveframe-execution` — `references/renderer.md`.
    - Library Documentation to Check Before Implementation:
      - none beyond Task 3's.
    - Documentation Reviewed:
      - `docs/renderer.md` "Writing another renderer"; spec §14.
    - Options Considered:
      - A new document — rejected: the existing section already covers other renderers.
    - Chosen Approach:
      - Extend that section.
    - API Notes and Examples:
      ```ts
      const core = createSurfaceCore({ catalog, validator, onIntent, timers, intentId });
      ```
    - Files to Create/Edit:
      - `docs/renderer.md`; `README.md` (one line, tentative).
  - Test Cases to Write:
    - none new; the docs tests and Task 4's renderer cover it.
  - Notes (executed 2026-12-26):
    - `docs/renderer.md`, "Draw without a browser". The style-prop rules in it are run by `responsive_values_match_the_browser` (367 comparisons in each of three browsers).
    - Two reviews found 15 errors or omissions, all corrected. The important ones: reduced transparency keeps the theme colour's own alpha; reduced motion shows the recipe and not the last keyframe; a `1fr` structure track does not shrink below its content; and `initialLocal` must be cleared after a core is replaced, or a draft leaks into the next surface. A core may be replaced only while nothing is pending.

- [x] Task 6: Analyze architectural impact and dispose of every finding
  - Acceptance Criteria:
    - Functional: `plans/evidence/059-impact-analysis.md` records all twelve impact areas. It answers by name: can an app now draw a surface without reading CSS; what would a native client still copy by hand; did anything become slower or larger for web hosts; and what must Clay do on its own side. Every finding is put to the owner with a recommended disposition, and the answer is recorded.
    - Performance: every budget of Tasks 2 to 4 is listed with its result and the machine's load.
    - Code Quality: roadmap §3, `plans/README.md`, the backlog, Compromises Made and Further Actions match what was delivered.
    - Security: the sweep names the test that holds each law, and confirms that no existing check was weakened.
  - Approach:
    - Skills to Use:
      - `create-plan` — "Final task: impact analysis".
    - Library Documentation to Check Before Implementation:
      - none.
    - Documentation Reviewed:
      - `.agents/skills/create-plan/references/liveframe.md` §5; Task 1's note and decision.
    - Options Considered:
      - none beyond the standard sweep.
    - Chosen Approach:
      - One sweep after Task 5. It ends by asking the owner which release carries this work.
    - API Notes and Examples:
      ```bash
      bun run check && bun run bench --only surface-core,surface-cost,css,validator
      ```
    - Files to Create/Edit:
      - `plans/evidence/059-impact-analysis.md`; `plans/backlog.md`; `roadmap.md` §3; this plan.
  - Test Cases to Write:
    - none new.
  - Notes (executed 2026-12-26):
    - [`evidence/059-impact-analysis.md`](evidence/059-impact-analysis.md) holds the twelve areas, the four answers, the laws, the budgets with their load, the verification and eight findings. The owner chose **0.6.0** ([decision](../decision-logs/2026-12-26-2314-release-renderers-without-css-in-0-6-0.md)).
    - The full `bun run check` had one failure in 3,525 tests, `stream_patch_matches_diff_trees_in_effect`, which missed bun's 5 s limit. The owner asked to fix such limits now: twelve tests have 30 s, and that file and the seven others changed pass.
    - The standard comparison failed the 2% limit on context build at 4,994 nodes (1.079). A paired one, both versions in one process, gives 0.997 [0.984, 1.012] over 102 runs.
    - The benches and `release:gate` pass.

## Verification (whole plan)

- `bun run check`
- `bun run bench --only surface-core,surface-cost,css,validator` (record the machine's load with the run)
- `bun run build && bun run release:gate`

## Compromises Made

- Every figure comes from a busy machine. The 2% limit on context build rests on a paired measurement, and the release plan confirms it on a quiet host.
- The suite trusts what a client reports, and does not judge text, colours, type or sibling order. No real native client has used it; the proof is a renderer written for the tests.
- The style-prop rules are documented and tested, not exported: a native client copies about 30 lines.
- Memory in Bellard's QuickJS grows with each patch. The guide says how to live with it; the core did not change.
- The fixtures' `unreachable` field was added after the owner approved the surface, and accepted later.

## Further Actions

- **P1, before 0.6.0, backlog:** make the QuickJS runner's memory limit hold for large buffers; keep `paddingTop` when an update in React changes `padding`.
- **0.6.0 release plan:** name the new subpath in `docs/compatibility.md`, and confirm the context-build limit on a quiet host.
- **P2, backlog:** the sheet's defects with unusual densities, and with `container: "none"` inside an overlay.
- **Clay's own work:** use the bundle, `recipe` and `resolveDesign` in place of its own copies, and run the suite. Its first use may widen the driver.

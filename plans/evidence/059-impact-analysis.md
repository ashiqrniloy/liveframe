# Plan 059 impact analysis: renderers without CSS

Swept on 2026-12-26 after Tasks 1 to 5 (commits c7c8371 to e337622; "before" is c7c8371). Nothing is released and no version is bumped.

## Four questions

**1. Can an app now draw a surface without reading CSS?** Yes. `surface.bundle.js` runs in a bare JavaScript engine, `context.recipe` names a node's entry, and `resolveDesign(…).part()` gives the finished recipe and structure for any states. A renderer written for the tests does this inside QuickJS and passes the suite. No real native client has used it yet.

**2. What would a native client still copy by hand?**
- The style-prop rules: which breakpoint applies, and in what order props win. They are about 30 lines in the guide, and a test compares them with the sheets in three browsers.
- What each structure word and recipe property means in its toolkit, and the rules for reduced motion and reduced transparency.
- Which part sits inside which. The table does not say; the app's primitives do.
- Text, layout, overlays, scrolling and accessibility objects, which belong to the app.

**3. Did anything become slower or larger for web hosts?** Slightly larger, not measurably slower. `/react` grows by 112 bytes gzipped (57,911 to 58,023), `/dom` by 127, `/css` by 92. `validator.bundle.js` grows by 1.9% (209,059 to 213,019 B), because the root now exports `resolveDesign`. Every sheet keeps its bytes.

**4. What must Clay do on its side?**
- Load `surface.bundle.js` in place of its own bundle, and drop its own recipe key, state order and context walk.
- Adopt the structure table first ([plan 058](058-impact-analysis.md), question 2); without it `structure` is empty.
- Write a driver of five calls and fixtures for its kinds, and run `nativeRendererSuite`.
- Use QuickJS-NG, or replace the core now and then, because Bellard's QuickJS grows with each patch.

Clay's checkout was not inspected.

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | §6.2, §6.4 (the same rules as values), §11 (`recipe`) and §13 (bundle, suite) describe what was built. |
| 2. Public API and formats | Added: `resolveDesign`, `ResolvedDesign`, `ResolvedPart`, `nativeRendererSuite`, `NativeRendererSuiteOptions`, `NativeRendererDriver`, and the subpath `/surface.bundle.js`. Widened: `NodeContext`. All declarations are in `register-0.5.1.json`, none `changed` or `removed`. No format changed. The suite's fixtures have one optional field the approved surface did not name (F5). |
| 3. The four laws | See below. |
| 4. Validation | `resolveDesign` validates the catalog, the system and the density, and refuses an undeclared part or state. |
| 5. Styling | State order, cancelling states and structure groups have one definition, read by the sheets and by `resolveDesign`. The group list is wider, as approved. |
| 6. Interaction tiers | None: `emit`, `setLocal` and confirmation did not change. |
| 7. Performance | See "Budgets". |
| 8. Portability | `src/design.ts` and the suite import no host API. The bundle runs in QuickJS with none. |
| 9. Agent authoring | None: no file of `src/sdk`, `src/template` or `src/authoring` changed. |
| 10. Docs and examples | `docs/renderer.md`, `conformance.md`, `packages.md`, `formats.md`, `styling.md`, the README, the changelog and three skill references. `docs/compatibility.md` waits for the release plan. |
| 11. Conformance | A new suite of nine cases. The browser suites keep their case list; five helpers are shared. One shared rule became more lenient: a part the table lifts out of the line, and a style prop puts back, is no longer held to a fixed size. |
| 12. Reference hosts | Synapta: nothing to do. A test double that builds a `NodeContext` by hand adds `recipe`. Clay: question 4. |

## The laws

| Law | What could go wrong | Test that holds it |
|---|---|---|
| 1. Widget code never runs in the browser | The bundle carries a runner | `surface_bundle_is_self_contained`; it exports only the root and `/surface` |
| 2. The tree is validated data | A client draws a rejected tree | `each_case_catches_its_planted_mistake` (`draws-rejected`), `surface_bundle_agrees_with_the_corpus` |
| 3. No colours or raw CSS from a widget | `resolveDesign` passes on an unchecked value | `an_invalid_catalog_is_refused` |
| 4. A widget holds no authority | A client sends an intent the core refused | `each_case_catches_its_planted_mistake` (`raw-intent`, `ungated`) |

No existing check was weakened. Two existing tests changed: `archive.test.ts` accepts any `.bundle.js` subpath with the same assertions, and `exports.test.ts` lists the new names.

## Budgets

| Budget | Limit | Result | Load (16 CPUs) |
|---|---|---|---|
| Context build, 675 nodes, against c7c8371 | 1.02× | 0.943 to 1.027 in three runs; one passed, none failed | 10 to 34 |
| Context build, 4,994 nodes | 1.02× | **`bench/ab.ts`: 1.051, 1.032 and 1.079; the last failed** [1.028, 1.109]. Both versions alternated in one process, 102 runs: **0.997 [0.984, 1.012]**, identical code 0.992 [0.971, 1.018] | 10 to 40 |
| Heap a node | none larger | equal | – |
| `resolveDesign`, rack | 1.5× `resolveRecipes` | 1.21× | about 30 |
| `part()`, two states | 10 µs CPU | 7.0 µs | about 30 |
| `surface.bundle.js` | 262,144 B, 90,112 B gzip | 249,337 B, 83,274 B | – |
| The suite on the test renderer | 5 s | about 0.3 s | about 30 |

The paired figure decides the second row, since it exposes both versions to the same load. A quiet host should confirm it (F7).

`bun run bench --only surface-core,surface-cost,css,validator` at load 27 to 33: every stage exited 0. Seven wall-clock rows missed their limits, six in the validator and `validateTree` in Chromium (3.02 µs against 3). No file of `src/validate/` changed.

## Verification

All on 2026-12-26, on a machine busy with other work.

| Check | Result |
|---|---|
| `check:static` | passes, and also on each of the commits of Tasks 2 to 5 alone (types, lint, format) |
| `bun run check` on e337622, load 20 to 40 | **exits 1**: 3,518 pass, 6 skipped, 1 fails. `stream_patch_matches_diff_trees_in_effect` takes 6.6 s against bun's 5 s; it passes with a longer limit, and plan 058 recorded the same miss on 232aef3 |
| `bun run build && bun run release:gate` | passes, the surface bundle included |
| Browser cases of `resolveDesign` and the style-prop rules | pass in Chromium, Firefox and WebKit |
| Reviews | Two rounds by fresh readers, each finding checked by another: 38 confirmed in the suite, the guide and the skill references, all fixed |

## Findings

F1 to F4 are defects in what ships today. None comes from this plan.

| # | Finding | Recommendation |
|---|---|---|
| F1 | **The QuickJS runner's memory limit does not hold for large buffers.** Under the default 32 MiB, one widget render held 2,000 buffers of 256 KiB, and the child process reached 1.6 GB. The engine tests each allocation against the limit and does not add large ones to its total. The spec (§7.5) promises a heap limit, for widgets nobody trusts. The time limit and the kill still work. | **Fix before 0.6.0, P1.** Give each engine instance a WebAssembly memory with a hard maximum. Tried on the bare engine with a 48 MiB maximum: the same allocation ends in an ordinary "out of memory" error, and memory stays at 48 MiB. One later call into that engine trapped, so the runner should drop it after such an error. |
| F2 | **An update in React can lose `paddingTop`.** A node with `padding` and `paddingTop` is drawn right at first. When a later tree changes `padding`, React writes only that, and it overrides the top. Shown through `createRenderer` in Chromium. | **Fix before 0.6.0, P1.** Let the style projection write the four sides and never the shorthand beside a side. |
| F3 | Three defects in the design-system sheet, each only with an unusual density: a density that overrides a breakpoint moves overlays and not the surface; a density recipe with `motion: "none"` does not switch the default's motion off; under reduced transparency a density's colour gives way to the default's. | **Backlog, P2.** Fixing them changes sheet bytes for such systems, and no design system here is one. |
| F4 | Inside an overlay, what is below a node that states `container: "none"` does not see the surface's width. The guide names it. | **Backlog, P2,** with F3. |
| F5 | The suite's fixtures gained an optional `unreachable` list: states no step can bring about, such as a drag. Without it a catalog with such an entry could never pass. | **Accept.** It is optional, unreleased, and the app states it openly. |
| F6 | The suite trusts what a client reports, and does not judge text, colours, type, sibling order or a `generic` node's role. Its driver has no drag or shortcut. | **Accept.** The limits are documented, and more calls can be added when a real client needs them. |
| F7 | The 2% limit on context build was settled by a paired measurement on a busy machine. | **The release plan confirms it** on the quiet runner. |
| F8 | Some tests fail on a busy machine, because of Bun's 5 s limit or a widget's own time limit. One of them fails in most runs here, so `bun run check` exits 1. All pass when rerun later or with a longer limit. | **Backlog, P3:** give those tests longer limits. |

## Disposition

The owner answered on 2026-12-26 ([decision](../../decision-logs/2026-12-26-2314-release-renderers-without-css-in-0-6-0.md)). **0.6.0 carries this work.** F1 and F2 are P1 in the [backlog](../backlog.md) and must be fixed before 0.6.0; F3 and F4 are P2 there. F5 and F6 are accepted, and F7 goes to the release plan. F8 is fixed in this task, by the owner's choice: twelve tests that had bun's 5 s default now have 30 s, and the agent-evaluation tests give a render 5 s. The evaluation itself keeps its 250 ms.

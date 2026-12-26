# Plan 059 Task 1: what a renderer without CSS needs

Date: 2026-12-26, at commit cf5d9f9. No source changed. Four prototypes were built outside the repository, and each was then attacked by a second reader; where they disagreed, this note gives the corrected answer. Browser results are Chromium only.

## The proposed public surface

Everything is additive.

```ts
// Root export
export type ResolvedPart = { readonly recipe: ResolvedRecipe; readonly structure: StructureEntry };
export type ResolvedDesign = {
  /** Every space, radius, size and breakpoint name the catalog declares. */
  readonly values: Readonly<Record<string, { readonly value: number; readonly unit: "px" | "rem" }>>;
  /** Named keyframe motions, with duration and easing names resolved. */
  readonly motions: Readonly<Record<string, { keyframes; duration; easing; iterations }>>;
  /** What one part looks like and how it is built while `states` hold on it and `rootStates` on its root. */
  part(recipe: string, slot: string, states?: readonly string[], rootStates?: readonly string[]): ResolvedPart;
};
export function resolveDesign(
  system: DesignSystem,
  context: DesignSystemContext & { readonly density?: string },
): ResolvedDesign; // validates the catalog and the system; throws LiveframeFailure

// /surface
NodeContext.recipe: string; // "button.primary__critical"

// New file
"@arnilo/liveframe/surface.bundle.js"; // the root export and /surface, one namespace

// /conformance
export function nativeRendererSuite(options: NativeRendererSuiteOptions): ConformanceCase[];
export type NativeRendererSuiteOptions, NativeRendererDriver;
```

**This differs from the plan's proposal**, which exported `resolveStructure` and `activeStates`. Answers 1 and 3 say why.

## Answers

| # | Question | Answer | Why | Held by |
|---|---|---|---|---|
| 1 | Structure as values | `resolveStructure` stays internal, in its 058 shape. `resolveDesign` validates the catalog once, then `part()` gives the structure words beside the recipe. | On its own the table is not enough: its states need the combining rule, so each client would copy it. Unvalidated input passes CSS text through (`width: "1px;color:red"`), so the public function validates. | `resolved_structure_matches_the_sheet`, `an_invalid_catalog_is_refused` |
| 2 | The key | `NodeContext.recipe` is `<kind>.<variant key>`, defaults filled in. | The core computes it for `slot()` already (`src/surface/core.ts:1294`). | `context_recipe_finds_its_entries` |
| 3 | States together | `part()` applies order, guards and combining for both tables. See "States". | One list from `activeStates(catalog, states)` cannot serve both tables. | `part_values_match_the_browser` |
| 4 | Names to values | `values` and `motions` on the same result, for one density. Theme colours, typography roles, tones and layers are plain public data already. | With `extends` or a density, a client gets these today only by copying the library's merge. | `names_resolve_as_the_sheet_writes_them` |
| 5 | Responsive style props | No new function. `context.node.style` is the accepted tree's own object. The guide states the rules. | A 45-line reading of the rules gave 0 differences in five of six setups (10,560 comparisons in all). The sixth is a defect in today's sheet (D1). | `responsive_values_match_the_browser` |
| 6 | A bare engine | Needs ES2022 built-ins and no host API. See "Bare engine". | No host global was read while the bundle loaded and ran. | `surface_bundle_runs_a_surface_in_a_bare_engine` |
| 7 | The bundle's exports | The root export plus `/surface`, flat: 45 names today, no collision. | Same form as `validator.bundle.js`. A hand-picked list saves 14% and must be kept by hand. | `surface_bundle_is_self_contained` |
| 8 | The driver | Five async calls, JSON in and out: `open`, `show`, `report`, `operate`, `intents`. See "Driver". | `open` isolates cases, hands over the catalog and says how the user answers a confirmation. | `the_plain_renderer_passes` |

### States

- **Hover and press.** `disabled` cancels them in both tables. `pending` always cancels them for structure, but for recipes only when the design system has a `pending` recipe. This is why one list cannot serve both.
- **Order.** The cascade order is that of the sheets' selectors. The public `states` list is in another order, although its comment says "cascade order"; the comment is corrected, the list is not.
- **Equal to rest.** A state that projects what `rest` projects writes nothing, so an earlier state shows through. With a density, it takes part if it differs in the default table or in the density's. The placeholder is judged alone.
- **Whole bodies.** A recipe state writes its whole resolved body over earlier ones, with CSS's shorthand rules: `padding` drops an earlier `paddingX`, `borderWidth` drops earlier sides, and so on.
- **Root and part.** Every state counts from the part or its root. `alternate` reaches a part only from its root. For the root itself, `rootStates` are those of enclosing roots with the same recipe, and they only cancel hover and press.

Measured against the sheets:

| Comparison | Cases | Differ |
|---|---|---|
| Recipes and structure, proof catalog, both design systems | 30,214 | 0 |
| Recipes, random hostile systems, `borderStyle` stated in `rest` | 55,563 | 0 |
| Structure, random hostile tables, **058's rule** | 55,563 | 1,137 |
| Structure, random hostile tables, whole groups, `arrange` in `rest` | 67,693 | 0 |

**One recipe form has no value:** borders whose sides differ in style. It needs a state that sets `borderStyle` and a later one that sets one side's width, with no `borderStyle` in `rest`. No proof recipe states `borderStyle`. It is documented and pinned by a test.

**Structure needs a decision (owner, 2).** 058's `combineStates` and its sheet disagree when two states name different words of one group. The fix is one group list read by both: `arrange, hug, rows`; `cover, place, holds` and the four edges; `lines, overflow`. A state that names one word states the group again. The proof, starter and demo-host sheets keep their bytes.

### Names, for the guide

- Left and right are inline start and end.
- Alpha is theme alpha × role alpha × `backgroundOpacity`. Reduced transparency ignores the last two and the backdrop blur.
- Defaults to state: `letterSpacing` 0, `textTransform` none, `fontStretch` 100, `fontSizeAdjust` none, solid borders, `radius: "full"` is 9999px, an `fr` track in a style prop may go below its content.
- `motion` presets play over the recipe's own transition. Reduced motion turns animations off.
- Text colour, typography and extensions reach children by inheritance in CSS; a renderer passes them down itself.

### Bare engine

- **Without timers**, a rated event sends every time and announcements are spoken at once. **Without pending jobs**, an `onIntent` that returns a promise stops after one intent, and `confirm` never sends.
- `confirm` also needs `core.attach()`. The default `intentId` works but is predictable; the client passes its own.
- **Realm:** pass JSON text and parse it inside the engine. An object from another context is refused.
- **Stack:** 128 KiB in the wasm engine. At 192 KiB and above, 100,000 nested arrays overflowed the host's stack. Cap the text's length first.
- **Corpus:** all 124 `ui-tree` and `tree-patch` cases and the 30 `conformance/patch` vectors equal Bun's results.
- **Memory (owner, 3).** In the repository's QuickJS (Bellard's), a surface grows by about 12 KiB per patch and does not give it back: 48 MiB after 4,000. The cause is that engine's `WeakMap`; two lines reproduce it. QuickJS-NG stayed flat at 5.8 MiB. A new core over the same validator frees it.

### Driver

Each operation names a node, a slot and what a user does (`press`, `focus`, `type`), never an event. The suite never sends the client what it expects. The report holds measured boxes, states, roles and names. A missing field fails with its pointer.

Cases: `invalid_arrival_shows_only_the_fallback_and_recovers`, `interactions_raise_one_complete_intent`, `when_false_node_is_not_drawn`, `set_local_redraws_and_never_reaches_the_host`, `confirm_required_action_without_a_yes_sends_nothing`, `focus_and_local_state_survive_a_revision`, `every_node_has_its_declared_role_and_name`, `parts_are_built_as_the_catalog_says`. **Proposed ninth (owner, 4):** `focus_mark_moves_focus_once`; the core only publishes the mark, and it needs no new call.

A definition declares a role, and optionally which prop names the node. It does not declare roles for the library's own `semantics` values, so fixtures give those.

In the prototype the good renderer passed in-process and as a child process, and 25 planted mistakes each failed their case. The second reader found seven more a client could get away with; Task 4 must catch the first five:

1. an ignored `alternate` on a slot;
2. a missing root part;
3. nodes out of order;
4. the wrong winner of two states;
5. a wrong role on a node without a name;
6. swapped siblings (documented limit);
7. a false `floor` (documented limit).

The suite does not judge text, colours or type, and it cannot prove that a report was measured.

**Which browser cases stay.** These depend on a browser: hydration, keep-last marking, switching sheets, styled-state reachability, and the overlay cases (scope, exit, scroll lock, responsive values). The rest apply to a native client but are decided by the core and tested there (queue, rates, local writes, selection, navigation, resources, view state, uploads), or need a gesture the driver does not have yet (shortcuts, drag, code-point limits, announcements). Adding those later is additive.

## "Known at planning time", checked against 058's final code

| Statement | Now |
|---|---|
| `resolveRecipes`, `node.style`, and the `timers`, `intentId`, `confirm` and `speak` hooks are public and enough | True, except that `resolveRecipes` answers only for the default density |
| `resolveStructure`, the variant key and the state order are not public | True. 058 also wrote `combineStates` for readers without CSS, also internal |
| 058 left one rule for combining structure states | It differs from its own sheet when two states contest a group (above) |

## The four laws

| Law | Held by |
|---|---|
| 1. Widget code never runs in the browser | The bundle holds the validator and the core, no runner: `surface_bundle_is_self_contained` |
| 2. The tree is validated data | The core validates each arrival, and the suite plants a renderer that draws a rejected tree: `each_case_catches_its_planted_mistake` |
| 3. No colours or raw CSS from a widget | `resolveDesign` validates first and returns role names and typed values: `an_invalid_catalog_is_refused` |
| 4. A widget holds no authority | `emit` and confirmation stay in the core, and the suite plants a renderer that sends a refused intent |

## Baseline and budgets

`bun run bench --only surface-core,surface-cost,css,validator`, 17:42–17:50, load 35 to 41 on 16 CPUs, from other work. **The validator stage failed before any change of ours**: `applyPatch` of 200 operations on 5,000 rows took 3.13 ms CPU against 2 ms. The other three stages passed. CPU time here also depends on load, so comparisons are interleaved.

| Row | Baseline |
|---|---|
| First context build, 675 and 4,994 nodes | 0.788 and 0.631 µs CPU a node |
| `slot("root")` | 0.026 and 0.014 µs a call |
| Core heap | 940 and 944 B a node |
| `validateDesignSystem` + `resolveRecipes`, rack | 14.6 ms CPU |
| `validator.bundle.js` | 209,059 B, 67,919 B gzip (level 9) |

| Budget | Limit |
|---|---|
| Task 2: context build and update rows | 1.02× the parent commit, interleaved, or within its noise |
| Task 2: `resolveDesign`, rack | 1.5× `resolveRecipes` in the same run |
| Task 2: `part()` with two states | 10 µs CPU (prototype 2.8 to 3.7) |
| Task 3: the bundle (prototype 245,866 and 82,132) | 262,144 B, and 90,112 B gzip at zlib's default level |
| Task 3: load time and memory | Recorded, no limit |
| Task 4: the suite on the in-repository subject | 5 s |

## Defects found in what ships today

None is needed here. Each goes to Task 6 for disposition.

| # | Defect |
|---|---|
| D1 | A density that overrides a breakpoint moves overlay content and not the surface. |
| D2 | A density recipe with `motion: "none"` does not switch the default's motion off. |
| D3 | With reduced transparency, a density's colour is replaced by the default density's. |
| D4 | After an update in React, `padding` can override `paddingTop`, because React writes only the property that changed. Shown on a plain React element, not through `createRenderer`. |
| D5 | The wasm engine's memory limit does not count large buffers. `runner-quickjs` relies on it, and was not itself tested. |

## Not run

Firefox, WebKit, right-to-left, real pointer and focus selectors, a real native toolkit, a surface at 5,000 nodes in QuickJS, and `context.recipe` in the core.

## For the owner

1. Approve the public surface above?
2. Let the structure sheet and `combineStates` share the wider groups? It amends spec §6.4 and 058's code. Recommended now, because the table is not released yet.
3. Is documenting the memory growth enough? Recommended: name QuickJS-NG for long sessions and give the new-core workaround.
4. Add the ninth case? Recommended.

# Plan 058 Task 1: structure design and baseline

Date: 2026-12-26. The [decision](../../decision-logs/2026-12-26-1302-catalog-states-how-each-element-is-built.md) fixes the words. This note settles what it leaves open. **No answer changes a word or a value of the decision**, so none needed a new approval; three points are listed at the end for the owner because the answer has a cost.

A first draft of the projection was checked against all three sheets, their React and `/dom` implementations, and the CSS specifications before any code. That check changed answers 1a, 6, 7 and 8 and the nested form.

## Answers

| # | Question | Answer | Why | Held by |
|---|---|---|---|---|
| 1 | Axis and compound overlays | Accepted, with the recipe grammar and order: `*`, variant, single axes, pairs, triple; then the same layers of the state. Word by word, later wins. | One key language. | `structure_cascade_follows_the_recipe_order` |
| 1a | Where "an edge without `place`" is checked | After the cascade. Every variant and axis combination an entry reaches must have `place` in `rest` or in that state. Otherwise the edge is refused at its own pointer. | `progress.*.fill.mixed { right }` moves an edge that `rest` placed. A per-entry check would refuse it. | `structure_refuses_each_malformed_entry_at_its_pointer` |
| 2 | Edges in right-to-left text | `left` and `right` are inline start and end; `textAlign` is `start`/`end`. `top` and `bottom` are physical. | The same as `insetLeft` and `borderLeftWidth`. | `right_to_left_mirrors_edges` |
| 3 | Two catalog majors on one page | A documented limit. | App primitive CSS has it today, and the approved signature is `structureCss(catalog, { nested? })`. A scoping option can be added later without a break. | `starter_majors_share_one_structure`; `docs/styling.md` |
| 4 | `value` | The implementation sets `--lf-value` on the element or on its root, as a percentage from `0%` to `100%`. Unset means `0%`. The structure sheet itself unsets it on the surface and on the root slot of each kind that uses `value`, so neither a page nor an enclosing element leaks in. | The base sheet then keeps its bytes. A surface-level reset alone would let an outer meter's value reach an inner one, since custom properties inherit. A value without a unit is invalid CSS and becomes `auto`, so the docs tell implementations to write the unit. | `value_is_the_elements_own_share` |
| 5 | Hidden parts | Last in the sheet: `:where([data-lf-ds]) [hidden]:not([hidden="until-found" i]){display:none}`, at (0,2,0). `until-found` gets `content-visibility:hidden`, and a part arranged as `text` also gets `display:block` there, because an inline box ignores `content-visibility`. An engine without `content-visibility` hides it with `display:none`. | Any `display` an author writes beats the browser's own `[hidden]` rule. (0,2,0) also beats a state rule in the nested form. | `hidden_parts_stay_hidden` |
| 6 | States | The selectors and order are the recipes' (`stateSelectorsFor`, `selector`), including app states and both hover forms. Hover and press are always cancelled by `disabled` and `pending`. A state writes the words its own layers name. A declaration equal to `rest` is left out only when no other state of that part sets the same property. | Writing only the difference from `rest` is wrong when two states meet: `rest` 2em, `selected` 3em, `disabled` 2em must give 2em while both hold. Writing the whole body, as recipes do, would cancel the other state. | `states_combine_by_order` |
| 7 | Meaningless combinations | **Ignored**, except the edge without `place`, which the decision refuses. The words that need another word: `hug` needs `arrange` `row`, `column`, `grid` or `flow`; `align` and `justify` need `row`, `column` or `grid`; `wrap` needs `row` or `column`; `columns` and `rows` need `grid`; `bar` needs a scrolling `overflow`. `cover` wins over `place`, `holds` and the edges; `place` wins over `holds`; `lines: "cut"` wins over `overflow`. | A word cannot be unset, so refusing would forbid `button.* { arrange: "row", justify: "center" }` beside `button.ghost { arrange: "flow" }`. CSS ignores the same words, so the sheet writes them and a state that changes `arrange` finds them. | `words_that_need_another_word_are_ignored` |
| 8 | `grid` without `rows` | `align-content:start`. With `rows`, spare height is shared out, so `rows: ["fit"]` says "stretch". A `fit` track is `auto`. | Only `box.plate` packs its rows today; every other grid stretches them. `fit-content(100%)` tracks would not stretch. | `a_grid_packs_rows_it_does_not_state` |
| 9 | Bounds | 4,096 entries. Sizes: `px` below 10,000 and every other unit below 1,000; `fr` below 100; at most four decimals; no sign, exponent, leading zero or bare `0`. An entry has at most 32 words, and one part in one state gets at most 40 declarations. Reach is bounded by the limits recipes already have: 256 variants, 512 axis combinations a catalog. | The numbers follow the design-value dimension limit (4,096) with room for `max-width`. | `structure_bounds` |

### Further rules found while settling these

- **`Nfr` is plain `Nfr`**, that is `minmax(auto, Nfr)`. Renderer rule 3 says a part does not go below its longest word. The style prop `columns` writes `minmax(0, Nfr)`, so the two differ. See "For the owner", 1.
- **`overflow: "clip"` writes `overflow:hidden`.** The replaced sheets use it, and `overflow:clip` does not let a flex item shrink. It also stops a `pinned` part inside from pinning to an outer scroller.
- **`scrollX` writes `overflow:auto hidden`.** `visible` beside `auto` computes to `auto`.
- **`lines: "cut"`** writes `overflow:hidden`, which also lets the part shrink to nothing. It works on a part that holds text itself, not on a `row`, `column`, `grid` or `text`.
- **`balance` writes `text-wrap-style:balance`**, not the `text-wrap` shorthand, which would undo `lines: "one"`.
- **`fill` is `100%`**, as in the style props. For edges only a number or `value` is a size; `fit` and `fill` are refused.
- **`hug` inside a `row`, `column` or `grid`:** the parent's `align` decides, as for every part. A button in a stack fills it today.
- **An element with two slot classes** (`tabs.panel` and `tab.panel`) is described under one of them. Words from two slots do not combine.
- **State rules reach nested parts of the same kind**, as recipes do: a closed disclosure inside an open one matches `[open]` from the outer root. `[open] > summary` cannot be said, so it stays in app CSS.

### The nested form

`nested: true` scopes the state rules and leaves the `rest` and hidden rules unscoped. A `rest` rule names only its own class, and every surface shares one table, so there is nothing to stop. Scoping it would do harm: by the cascade, an `@scope` rule beats an unscoped one of equal specificity whatever the order, so app CSS would lose. An app rule that overrides a **state** in the nested form must be more specific than one class. Held by `nested_structure_stops_at_the_inner_surface`.

### Sheet order in the conformance pages

Both page adapters append library sheets after the host's own `<style>`. Structure would then beat app CSS, the reverse of a host. `structureCss` goes in its own `<style>` before everything in the head (Task 6).

## The four laws

| Law | Held by |
|---|---|
| 1. Widget code never runs in the browser | Unchanged: the table is data and the projection is pure. `portability.test.ts` |
| 2. The UI tree is validated data | Unchanged: tree validation never reads the table. `generated_output_ignores_structure` |
| 3. Widget code never sets colours or raw CSS | A widget cannot write the catalog. Every accepted string is a listed word, a declared `space.*` name or a number with a listed unit, so no free text reaches a sheet. `structure_refuses_each_malformed_entry_at_its_pointer`, with injection attempts; `css-csp-browser.test.ts` |
| 4. A widget never holds authority | Unchanged; nothing here names an action or a capability |

## Baseline, before any source change

`bun run bench --only css,format-install,validator` at commit 232aef3, 2026-12-26 13:41–13:48. **The machine was busy:** load average 39 to 47 on 16 CPUs, from other work. Every stage exited 0. Wall-clock rows are noisy (seven validator wall budgets were missed, before any change of ours); CPU rows are the ones to compare.

| Row | Value |
|---|---|
| `validateCatalog`, proof catalog (median, wall) | 0.496 ms |
| validator CPU: first compile, catalog, vocabulary, manifest | 3.915, 0.769, 0.044, 0.035 ms |
| `validateDesignSystem` + `resolveRecipes`, rack | 18.319 ms CPU |
| base sheet, plain and nested | 0.463 and 0.534 ms; 1,467 and 1,634 bytes |
| certified design-system sheet, plain and nested | 24.9 and 102.3 ms; 172,711 and 178,417 bytes |
| rack design-system sheet, plain and nested | 108.6 and 40.4 ms; 184,549 and 190,551 bytes |

Two runs on this machine differ by far more than 2%, so the 2% rule of Task 2 is judged with interleaved runs of both versions, in CPU time.

**Budgets.**

- Task 2: the proof catalog **without** the field, at most 1.02 times the CPU time of 232aef3, interleaved. **With** it, `validateCatalog` at most 1.5 ms CPU.
- Task 3: `structureCss` for the proof catalog at most 3 ms CPU a sheet, plain or nested, including its catalog validation. The proof sheet at most 16 KB raw.

## Where every declaration goes

One row per selector, with comma groups split by slot. "app CSS" gives the reason the table cannot say it.

### Proof (`proof/renderer/primitives/base.ts`)

81 declarations: 73 to the table, 8 stay in app CSS.

| Selector | Declaration | Goes to |
|---|---|---|
| `.lf_container` | `container-name:lf`, `container-type:inline-size` | app CSS - exact duplicate of `src/css/base.ts:46`; sits on the surface wrapper, not a slot. May be deleted |
| `.lf_stack_default_root` | `display:flex`, `flex-direction:column` | `stack.*.root.rest` `arrange: "column"` |
| `.lf_inline_default_root` | `display:flex`, `flex-direction:row` | `inline.*.root.rest` `arrange: "row"` |
| `.lf_inline_default_root` | `align-items:center` | `inline.*.root.rest` `align: "center"` |
| `.lf_grid_default_root` | `display:grid` | `grid.*.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_scroll_default_viewport` | `overflow:auto` | `scroll.*.viewport.rest` `overflow: "scroll"` - the implementation's inline overflowX/Y always wins |
| `.lf_scroll_default_viewport` | `max-height:100%` | `scroll.*.viewport.rest` `maxHeight: "100%"` |
| `.lf_button_default_root` | `display:inline-flex` | `button.default.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_button_default_root` | `align-items:center` | `button.default.root.rest` `align: "center"` |
| `.lf_button_default_root` | `justify-content:center` | `button.default.root.rest` `justify: "center"` |
| `.lf_button_default_root` | `min-height:1.9rem` | `button.default.root.rest` `minHeight: "1.9rem"` |
| `.lf_button_primary_root` | `display:inline-flex` | `button.primary.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_button_primary_root` | `align-items:center` | `button.primary.root.rest` `align: "center"` |
| `.lf_button_primary_root` | `justify-content:center` | `button.primary.root.rest` `justify: "center"` |
| `.lf_button_primary_root` | `min-height:2.25rem` | `button.primary.root.rest` `minHeight: "2.25rem"` |
| `.lf_button_danger_root` | `display:inline-flex` | `button.danger.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_button_danger_root` | `align-items:center` | `button.danger.root.rest` `align: "center"` |
| `.lf_button_danger_root` | `justify-content:center` | `button.danger.root.rest` `justify: "center"` |
| `.lf_button_danger_root` | `min-height:2.25rem` | `button.danger.root.rest` `minHeight: "2.25rem"` |
| `.lf_button_ghost_root` | `display:inline-block` | `button.ghost.root.rest` `arrange: "flow"`, `hug: true` |
| `.lf_button_ghost_root` | `text-align:left` | `button.ghost.root.rest` `textAlign: "start"` - computed value becomes `start` |
| `.lf_heading_default_root` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_heading_default_root` | `text-wrap:balance` | `heading.*.root.rest` `balance: true` |
| `.lf_dialog_default_title` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_dialog_default_title` | `text-wrap:balance` | `dialog.*.title.rest` `balance: true` |
| `.lf_textField_default_root` | `display:flex`, `flex-direction:column` | `textField.*.root.rest` `arrange: "column"` |
| `.lf_select_default_root` | `display:flex`, `flex-direction:column` | `select.*.root.rest` `arrange: "column"` |
| `.lf_checkbox_default_root` | `display:inline-flex` | `checkbox.*.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_checkbox_default_root` | `align-items:center` | `checkbox.*.root.rest` `align: "center"` |
| `.lf_switch_default_root` | `display:inline-flex` | `switch.*.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_switch_default_root` | `align-items:center` | `switch.*.root.rest` `align: "center"` |
| `.lf_checkbox_default_indicator` | `display:inline-block` | `checkbox.*.indicator.rest` `arrange: "flow"`, `hug: true` |
| `.lf_checkbox_default_indicator` | `width:1em` | `checkbox.*.indicator.rest` `width: "1em"` |
| `.lf_checkbox_default_indicator` | `height:1em` | `checkbox.*.indicator.rest` `height: "1em"` |
| `.lf_switch_default_track` | `display:inline-flex` | `switch.*.track.rest` `arrange: "row"`, `hug: true` |
| `.lf_switch_default_track` | `width:2em` | `switch.*.track.rest` `width: "2em"` |
| `.lf_switch_default_track` | `height:1em` | `switch.*.track.rest` `height: "1em"` |
| `.lf_switch_default_thumb` | `width:1em` | `switch.*.thumb.rest` `width: "1em"` |
| `.lf_switch_default_thumb` | `height:1em` | `switch.*.thumb.rest` `height: "1em"` |
| `[data-selected] .lf_switch_default_thumb` | `transform:translateX(100%)` | app CSS: no word moves a part; `justify: "end"` depends on the track's border |
| `.lf_dialog_default_backdrop` | `position:fixed`, `inset:0` | `dialog.*.backdrop.rest` `cover: true` |
| `.lf_dialog_default_backdrop` | `display:flex` | `dialog.*.backdrop.rest` `arrange: "row"` |
| `.lf_dialog_default_backdrop` | `align-items:center` | `dialog.*.backdrop.rest` `align: "center"` |
| `.lf_dialog_default_backdrop` | `justify-content:center` | `dialog.*.backdrop.rest` `justify: "center"` |
| `.lf_dialog_default_content` | `max-width:90vw` | `dialog.*.content.rest` `maxWidth: "90vw"` |
| `.lf_dialog_default_content` | `max-height:90vh` | `dialog.*.content.rest` `maxHeight: "90vh"` |
| `.lf_dialog_default_content` | `overflow:auto` | `dialog.*.content.rest` `overflow: "scroll"` |
| `.lf_icon_default_root` | `display:inline-flex` | `icon.*.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_icon_default_root` | `flex:none` | `icon.*.root.rest` `shrink: 0` - grow 0 and basis auto are the initial values |
| `.lf_icon_default_root` | `width:1rem` | `icon.*.root.rest` `width: "1rem"` |
| `.lf_icon_default_root` | `height:1rem` | `icon.*.root.rest` `height: "1rem"` |
| `.lf_tabs_default_list` | `display:flex` | `tabs.*.list.rest` `arrange: "row"` |
| `.lf_tabs_default_list` | `flex-wrap:wrap` | `tabs.*.list.rest` `wrap: "wrap"` |
| `.lf_tabs_default_list` | `align-items:center` | `tabs.*.list.rest` `align: "center"` |
| `.lf_tab_default_root` | `display:inline-flex` | `tab.*.root.rest` `arrange: "row"`, `hug: true` |
| `.lf_tab_default_root` | `align-items:center` | `tab.*.root.rest` `align: "center"` |
| `.lf_tab_default_root` | `min-height:2.25rem` | `tab.*.root.rest` `minHeight: "2.25rem"` |
| `.lf_tooltip_default_trigger` | `display:inline-flex` | `tooltip.*.trigger.rest` `arrange: "row"`, `hug: true` |
| `.lf_box_plate_root` | `display:grid` | `box.plate.root.rest` `arrange: "grid"` |
| `.lf_box_plate_root` | `align-content:start` | `box.plate.root.rest` `arrange: "grid"` - implied: grid without `rows` |
| `.lf_box_plate_root` | `min-width:0` | `box.plate.root.rest` `minWidth: "0px"` |
| `.lf_box_callout_root` | `display:grid` | `box.callout.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_box_callout_root` | `grid-template-columns:1px minmax(0,1fr)` | app CSS: `minmax(0,1fr)`; `1fr` in the table keeps the longest word |
| `.lf_box_default_rail` | `display:block` | `box.*.rail.rest` `arrange: "flow"` |
| `.lf_box_default_rail` | `width:1px` | `box.*.rail.rest` `width: "1px"` |
| `.lf_box_plate_rail` | `display:block` | `box.*.rail.rest` `arrange: "flow"` |
| `.lf_box_plate_rail` | `width:1px` | `box.*.rail.rest` `width: "1px"` |
| `.lf_box_rule_rail` | `display:block` | `box.*.rail.rest` `arrange: "flow"` |
| `.lf_box_rule_rail` | `width:1px` | `box.*.rail.rest` `width: "1px"` |
| `.lf_box_callout_rail` | `display:block` | `box.*.rail.rest` `arrange: "flow"` |
| `.lf_box_callout_rail` | `width:1px` | `box.*.rail.rest` `width: "1px"` |
| `.lf_disclosure_default_summary` | `width:fit-content` | `disclosure.*.summary.rest` `width: "fit"` |
| `.lf_disclosure_default_summary` | `min-height:2rem` | `disclosure.*.summary.rest` `minHeight: "2rem"` |
| `.lf_disclosure_default_summary` | `cursor:pointer` | app CSS - pointer shape is behaviour; the decision refuses it |
| `[open] > .lf_disclosure_default_summary` | `margin-bottom:var(--lf-v-space_1)` | app CSS: `[open] >` reaches one level only |

### Starter (`packages/starter/src/styles.ts`)

289 declarations: 171 to the table, 114 stay in app CSS, 4 have no effect today and go.

| Selector | Declaration | Goes to |
|---|---|---|
| `.lf_stack_default_root` | `display:flex`, `flex-direction:column` | `stack.*.root.rest` `arrange: "column"` |
| `.lf_inline_default_root` | `display:flex`, `flex-direction:row` | `inline.*.root.rest` `arrange: "row"` |
| `.lf_inline_default_root` | `align-items:center` | `inline.*.root.rest` `align: "center"` |
| `.lf_grid_default_root` | `display:grid` | `grid.*.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_scroll_default_viewport` | `overflow:auto` | `scroll.*.viewport.rest` `overflow: "scroll"` |
| `.lf_scroll_default_viewport` | `max-height:100%` | `scroll.*.viewport.rest` `maxHeight: "100%"` |
| `.starter-button` | `display:inline-flex` | `button.*.root.rest` `arrange: "row", hug: true` and `upload.*.trigger.rest` `arrange: "row", hug: true` |
| `.starter-button` | `align-items:center` | `button.*.root.rest` `align: "center"` and `upload.*.trigger.rest` `align: "center"` |
| `.starter-button` | `justify-content:center` | `button.*.root.rest` `justify: "center"` and `upload.*.trigger.rest` `justify: "center"` |
| `.starter-button` | `min-height:2.25rem` | `button.*.root.rest` `minHeight: "2.25rem"` and `upload.*.trigger.rest` `minHeight: "2.25rem"` |
| `.starter-button` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.starter-button` | `box-shadow:inset 0 1px 0 var(--lf-p-sheen,transparent)` | app CSS: paint; reads the `sheen` extension |
| `.starter-button[data-disabled]` | `cursor:default` | app CSS: pointer shape: behaviour, no word |
| `.lf_heading_default_root` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_heading_default_root` | `text-wrap:balance` | `heading.*.root.rest` `balance: true` |
| `.lf_dialog_default_title` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_dialog_default_title` | `text-wrap:balance` | `dialog.*.title.rest` `balance: true` |
| `.lf_textField_default_root` | `display:flex`, `flex-direction:column` | `textField.*.root.rest` `arrange: "column"` |
| `.lf_select_default_root` | `display:flex`, `flex-direction:column` | `select.*.root.rest` `arrange: "column"` |
| `.lf_select_default_trigger` | `display:flex` | `select.*.trigger.rest` `arrange: "row"` |
| `.lf_select_default_trigger` | `justify-content:space-between` | `select.*.trigger.rest` `justify: "between"` |
| `.lf_select_default_trigger` | `align-items:center` | `select.*.trigger.rest` `align: "center"` |
| `.lf_select_default_trigger` | `min-height:2.25rem` | `select.*.trigger.rest` `minHeight: "2.25rem"` |
| `.lf_select_default_trigger` | `text-align:left` | `select.*.trigger.rest` `textAlign: "start"` (value becomes `start`; see 5) |
| `.lf_checkbox_default_root` | `position:relative` | `checkbox.*.root.rest` `holds: true` |
| `.lf_checkbox_default_root` | `display:inline-flex` | `checkbox.*.root.rest` `arrange: "row", hug: true` |
| `.lf_checkbox_default_root` | `align-items:center` | `checkbox.*.root.rest` `align: "center"` |
| `.lf_switch_default_root` | `position:relative` | `switch.*.root.rest` `holds: true` |
| `.lf_switch_default_root` | `display:inline-flex` | `switch.*.root.rest` `arrange: "row", hug: true` |
| `.lf_switch_default_root` | `align-items:center` | `switch.*.root.rest` `align: "center"` |
| `.lf_checkbox_default_indicator` | `display:inline-flex` | `checkbox.*.indicator.rest` `arrange: "row", hug: true` |
| `.lf_checkbox_default_indicator` | `align-items:center` | `checkbox.*.indicator.rest` `align: "center"` |
| `.lf_checkbox_default_indicator` | `justify-content:center` | `checkbox.*.indicator.rest` `justify: "center"` |
| `.lf_checkbox_default_indicator` | `width:1.1em` | `checkbox.*.indicator.rest` `width: "1.1em"` |
| `.lf_checkbox_default_indicator` | `height:1.1em` | `checkbox.*.indicator.rest` `height: "1.1em"` |
| `.lf_checkbox_default_indicator` | `line-height:1` | app CSS: typography, no word |
| `.lf_switch_default_track` | `display:inline-flex` | `switch.*.track.rest` `arrange: "row", hug: true` |
| `.lf_switch_default_track` | `align-items:center` | `switch.*.track.rest` `align: "center"` |
| `.lf_switch_default_track` | `width:2.2em` | `switch.*.track.rest` `width: "2.2em"` |
| `.lf_switch_default_track` | `height:1.2em` | `switch.*.track.rest` `height: "1.2em"` |
| `.lf_switch_default_track` | `padding:2px` | app CSS: padding is refused |
| `.lf_switch_default_track` | `box-sizing:border-box` | app CSS: repeats `baseCss`, but beats a page's own element rule |
| `.lf_switch_default_thumb` | `width:calc(1.2em - 6px)`, `height:calc(1.2em - 6px)` | app CSS: `calc()` is refused |
| `[data-selected] .lf_switch_default_thumb` | `transform:translateX(1em)` | app CSS: no word moves a part; `justify: "end"` depends on the track's border |
| `.lf_menu_default_trigger` | `display:inline-flex` | `menu.*.trigger.rest` `arrange: "row", hug: true` |
| `.lf_menu_default_trigger` | `align-items:center` | `menu.*.trigger.rest` `align: "center"` |
| `.lf_menu_default_trigger` | `min-height:2.25rem` | `menu.*.trigger.rest` `minHeight: "2.25rem"` |
| `.lf_menu_default_trigger` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_popover_default_trigger` | `display:inline-flex` | `popover.*.trigger.rest` `arrange: "row", hug: true` |
| `.lf_popover_default_trigger` | `align-items:center` | `popover.*.trigger.rest` `align: "center"` |
| `.lf_popover_default_trigger` | `min-height:2.25rem` | `popover.*.trigger.rest` `minHeight: "2.25rem"` |
| `.lf_popover_default_trigger` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_dialog_default_close` | `display:inline-flex` | `dialog.*.close.rest` `arrange: "row", hug: true` |
| `.lf_dialog_default_close` | `align-items:center` | `dialog.*.close.rest` `align: "center"` |
| `.lf_dialog_default_close` | `min-height:2.25rem` | `dialog.*.close.rest` `minHeight: "2.25rem"` |
| `.lf_dialog_default_close` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_menuItem_default_root` | `display:flex` | `menuItem.*.root.rest` `arrange: "row"` |
| `.lf_menuItem_default_root` | `align-items:center` | `menuItem.*.root.rest` `align: "center"` |
| `.lf_menuItem_default_root` | `cursor:default` | app CSS: pointer shape: behaviour, no word |
| `.lf_menuItem_default_root` | `outline:none` | app CSS: look; the recipe owns the focus ring |
| `.lf_select_default_option` | `display:flex` | `select.*.option.rest` `arrange: "row"` |
| `.lf_select_default_option` | `align-items:center` | `select.*.option.rest` `align: "center"` |
| `.lf_select_default_option` | `cursor:default` | app CSS: pointer shape: behaviour, no word |
| `.lf_select_default_option` | `outline:none` | app CSS: look; the recipe owns the focus ring |
| `.lf_dialog_default_backdrop` | `position:fixed`, `inset:0` | `dialog.*.backdrop.rest` `cover: true` |
| `.lf_dialog_default_backdrop` | `display:flex` | `dialog.*.backdrop.rest` `arrange: "row"` |
| `.lf_dialog_default_backdrop` | `align-items:center` | `dialog.*.backdrop.rest` `align: "center"` |
| `.lf_dialog_default_backdrop` | `justify-content:center` | `dialog.*.backdrop.rest` `justify: "center"` |
| `.lf_dialog_default_content` | `max-width:90vw` | `dialog.*.content.rest` `maxWidth: "90vw"` |
| `.lf_dialog_default_content` | `max-height:90vh` | `dialog.*.content.rest` `maxHeight: "90vh"` |
| `.lf_dialog_default_content` | `overflow:auto` | `dialog.*.content.rest` `overflow: "scroll"` |
| `.lf_icon_default_root` | `display:inline-flex` | `icon.*.root.rest` `arrange: "row", hug: true` |
| `.lf_icon_default_root` | `align-items:center` | `icon.*.root.rest` `align: "center"` |
| `.lf_icon_default_root` | `justify-content:center` | `icon.*.root.rest` `justify: "center"` |
| `.lf_icon_default_root` | `flex:none` | `icon.*.root.rest` `shrink: 0` (the other two longhands are the initial values) |
| `.lf_icon_default_root` | `width:1rem` | `icon.*.root.rest` `width: "1rem"` |
| `.lf_icon_default_root` | `height:1rem` | `icon.*.root.rest` `height: "1rem"` |
| `.lf_tabs_default_list` | `display:flex` | `tabs.*.list.rest` `arrange: "row"` |
| `.lf_tabs_default_list` | `flex-wrap:wrap` | `tabs.*.list.rest` `wrap: "wrap"` |
| `.lf_tabs_default_list` | `align-items:center` | `tabs.*.list.rest` `align: "center"` |
| `.lf_tab_default_root` | `display:inline-flex` | `tab.*.root.rest` `arrange: "row", hug: true` |
| `.lf_tab_default_root` | `align-items:center` | `tab.*.root.rest` `align: "center"` |
| `.lf_tab_default_root` | `min-height:2.25rem` | `tab.*.root.rest` `minHeight: "2.25rem"` |
| `.lf_tab_default_root` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_tooltip_default_trigger` | `display:inline-flex` | `tooltip.*.trigger.rest` `arrange: "row", hug: true` |
| `.lf_image_default_root` | `max-width:100%` | `image.*.root.rest` `maxWidth: "100%"` |
| `.starter-link` | `text-decoration:underline`, `text-underline-offset:0.15em` | app CSS: look, no word |
| `.lf_box_plate_root` | `display:grid`, `align-content:start` | `box.plate.root.rest` `arrange: "grid"` |
| `.lf_box_plate_root` | `min-width:0` | `box.plate.root.rest` `minWidth: "0px"` |
| `.lf_box_callout_root` | `display:grid` | `box.callout.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_box_callout_root` | `grid-template-columns:3px minmax(0,1fr)` | app CSS: `minmax(0,1fr)`; `1fr` in the table keeps the longest word |
| `.lf_box_default_rail` | `display:none` | app CSS: no word hides a part (the implementation always draws the rail) |
| `.lf_box_plate_rail` | `display:none` | app CSS: no word hides a part (the implementation always draws the rail) |
| `.lf_box_rule_rail` | `display:none` | app CSS: no word hides a part (the implementation always draws the rail) |
| `.lf_box_callout_rail` | `display:block` | `box.callout.rail.rest` `arrange: "flow"` |
| `.lf_box_callout_rail` | `width:3px` | `box.callout.rail.rest` `width: "3px"` |
| `.lf_disclosure_default_summary` | `width:fit-content` | `disclosure.*.summary.rest` `width: "fit"` |
| `.lf_disclosure_default_summary` | `min-height:2rem` | `disclosure.*.summary.rest` `minHeight: "2rem"` |
| `.lf_disclosure_default_summary` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_radioGroup_default_root` | `display:flex`, `flex-direction:column` | `radioGroup.*.root.rest` `arrange: "column"` |
| `.lf_slider_default_root` | `display:flex`, `flex-direction:column` | nothing: dead today; a later rule makes this root a grid (`styles.ts:42`) |
| `.lf_progress_default_root` | `display:flex`, `flex-direction:column` | `progress.*.root.rest` `arrange: "column"` |
| `.lf_dateField_default_root` | `display:flex`, `flex-direction:column` | `dateField.*.root.rest` `arrange: "column"` |
| `.lf_radioGroup_default_root[data-orientation=horizontal]` | `flex-direction:row`, `flex-wrap:wrap`, `align-items:center` | app CSS: depends on the `orientation` prop; no such state |
| `.lf_radio_default_root` | `position:relative` | `radio.*.root.rest` `holds: true` |
| `.lf_radio_default_root` | `display:inline-flex` | `radio.*.root.rest` `arrange: "row", hug: true` |
| `.lf_radio_default_root` | `align-items:center` | `radio.*.root.rest` `align: "center"` |
| `.lf_radio_default_root` | `min-height:2rem` | `radio.*.root.rest` `minHeight: "2rem"` |
| `.lf_radio_default_root` | `cursor:pointer` | app CSS: pointer shape: behaviour, no word |
| `.lf_radio_default_indicator` | `display:inline-block` | `radio.*.indicator.rest` `arrange: "flow", hug: true` |
| `.lf_radio_default_indicator` | `flex:none` | `radio.*.indicator.rest` `shrink: 0` (the other two longhands are the initial values) |
| `.lf_radio_default_indicator` | `width:1.1em` | `radio.*.indicator.rest` `width: "1.1em"` |
| `.lf_radio_default_indicator` | `height:1.1em` | `radio.*.indicator.rest` `height: "1.1em"` |
| `.lf_radio_default_indicator` | `box-sizing:border-box` | app CSS: repeats `baseCss`, but beats a page's own element rule |
| `.lf_slider_default_root` | `display:grid` | `slider.*.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_slider_default_root` | `grid-template-columns:1fr auto` | `slider.*.root.rest` `columns: ["1fr", "fit"]` (value becomes `minmax(0,1fr) auto`; see 5) |
| `.lf_slider_default_track` | `grid-column:1/-1` | `slider.*.track.rest` `spanColumns: "all"` |
| `.lf_slider_default_track` | `position:relative` | `slider.*.track.rest` `holds: true` |
| `.lf_slider_default_track` | `height:0.375rem` | `slider.*.track.rest` `height: "0.375rem"` |
| `.lf_slider_default_track` | `margin-block:0.6rem` | app CSS: 0.6rem is no `space.*` step (space.2 is 8px, space.3 is 12px) |
| `.lf_slider_default_fill` | `position:absolute` | `slider.*.fill.rest` `place: "over"` |
| `.lf_slider_default_fill` | `inset-block:0` | `slider.*.fill.rest` `top: "0px"`, `bottom: "0px"` |
| `.lf_slider_default_fill` | `inset-inline-start:0` | `slider.*.fill.rest` `left: "0px"` |
| `.lf_slider_default_thumb` | `position:absolute` | `slider.*.thumb.rest` `place: "over"` |
| `.lf_slider_default_thumb` | `width:1.1rem` | `slider.*.thumb.rest` `width: "1.1rem"` |
| `.lf_slider_default_thumb` | `height:1.1rem` | `slider.*.thumb.rest` `height: "1.1rem"` |
| `.lf_slider_default_thumb` | `top:50%` | `slider.*.thumb.rest` `top: "50%"` |
| `.lf_slider_default_thumb` | `transform:translate(-50%,-50%)` | app CSS: no word for transforms |
| `.lf_slider_default_thumb` | `box-sizing:border-box` | app CSS: repeats `baseCss`, but beats a page's own element rule |
| `.lf_slider_default_thumb` | `cursor:grab` | app CSS: pointer shape: behaviour, no word |
| `.lf_progress_default_root` | `position:relative` | `progress.*.root.rest` `holds: true` |
| `.lf_progress_default_track` | `display:block` | `progress.*.track.rest` `arrange: "flow"` |
| `.lf_progress_default_track` | `position:relative` | `progress.*.track.rest` `holds: true` |
| `.lf_progress_default_track` | `height:0.375rem` | `progress.*.track.rest` `height: "0.375rem"` |
| `.lf_progress_default_track` | `overflow:hidden` | `progress.*.track.rest` `overflow: "clip"` |
| `.lf_progress_default_fill` | `position:absolute` | `progress.*.fill.rest` `place: "over"` |
| `.lf_progress_default_fill` | `inset-block:0` | `progress.*.fill.rest` `top: "0px"`, `bottom: "0px"` |
| `.lf_progress_default_fill` | `inset-inline-start:0` | `progress.*.fill.rest` `left: "0px"` |
| `.lf_progress_default_root[data-mixed] .lf_progress_default_fill` | `inset-inline-end:0` | `progress.*.fill.mixed` `right: "0px"` |
| `.lf_dateField_default_input` | `display:inline-flex` | `dateField.*.input.rest` `arrange: "row", hug: true` |
| `.lf_dateField_default_input` | `align-items:center` | `dateField.*.input.rest` `align: "center"` |
| `.lf_dateField_default_input` | `width:fit-content` | `dateField.*.input.rest` `width: "fit"` |
| `.lf_dateField_default_input` | `min-height:2.25rem` | `dateField.*.input.rest` `minHeight: "2.25rem"` |
| `.lf_dateField_default_input` | `box-sizing:border-box` | app CSS: repeats `baseCss`, but beats a page's own element rule |
| `.lf_dateField_default_segment` | `padding-inline:0.1em` | app CSS: padding is refused |
| `.lf_dateField_default_segment` | `font-variant-numeric:tabular-nums` | app CSS: no word |
| `.lf_richText_default_root` | `display:flex`, `flex-direction:column` | `richText.*.root.rest` `arrange: "column"` |
| `.lf_richText_default_paragraph` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_richText_default_heading` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_richText_default_list` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_richText_default_heading` | `text-wrap:balance` | `richText.*.heading.rest` `balance: true` |
| `.lf_richText_default_link` | `text-decoration:underline`, `text-underline-offset:0.15em` | app CSS: look, no word |
| `.starter-chart` | `display:flex`, `flex-direction:column` | `chart.*.root.rest` `arrange: "column"` |
| `.starter-chart` | `height:16rem` | `chart.*.root.rest` `height: "16rem"` |
| `.starter-chart-area` | `flex:1`, `min-height:0`, `display:grid`, `grid-template-columns:auto 1fr`, `grid-template-rows:1fr auto`, `column-gap:0.5rem` | app CSS: no slot |
| `.starter-chart-ticks` | `position:relative`, `min-width:2ch`, `text-align:end` | app CSS: no slot of its own: ticks and labels both carry the `axis` slot class |
| `.starter-chart-ticks>span` | `position:absolute`, `inset-inline-end:0` | app CSS: no slot: an unnamed child |
| `.starter-chart-ticks>span` | `transform:translateY(-50%)` | app CSS: no word for transforms |
| `.starter-chart-ticks>span` | `line-height:1` | app CSS: no slot: an unnamed child |
| `.lf_chart_default_plot` | `width:100%` | `chart.*.plot.rest` `width: "100%"` |
| `.lf_chart_default_plot` | `height:100%` | `chart.*.plot.rest` `height: "100%"` |
| `.lf_chart_default_plot` | `overflow:visible` | `chart.*.plot.rest` `overflow: "visible"` |
| `.starter-chart-labels` | `grid-column:2`, `display:flex` | app CSS: no slot of its own: ticks and labels both carry the `axis` slot class |
| `.starter-chart-labels>span` | `flex:1 1 0`, `min-width:0`, `text-align:center`, `overflow:hidden`, `text-overflow:ellipsis`, `white-space:nowrap` | app CSS: no slot: an unnamed child |
| `.starter-chart-legend` | `display:flex` | `chart.*.legend.rest` `arrange: "row"` |
| `.starter-chart-legend` | `flex-wrap:wrap` | `chart.*.legend.rest` `wrap: "wrap"` |
| `.starter-chart-legend` | `list-style:none` | app CSS: marker, no word |
| `.starter-chart-legend` | `padding:0` | app CSS: padding is refused |
| `.starter-chart-legend` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.starter-chart-legend>li` | `display:inline-flex`, `align-items:center`, `gap:0.35em` | app CSS: no slot |
| `.starter-swatch` | `display:inline-block`, `width:0.75em`, `height:0.75em`, `background:currentColor` | app CSS: no slot of its own: it carries a `seriesN` slot class that an svg `<g>` also carries |
| `.lf_table_default_root` | `border-collapse:collapse` | app CSS: table layout, no word |
| `.lf_table_default_root` | `width:100%` | `table.*.root.rest` `width: "100%"` |
| `.lf_table_default_caption` | `text-align:start` | `table.*.caption.rest` `textAlign: "start"` |
| `.lf_tableCell_default_root` | `text-align:start` | `tableCell.*.root.rest` `textAlign: "start"` |
| `.lf_tableCell_default_root` | `vertical-align:top` | app CSS: table layout, no word |
| `.lf_dataTable_default_root` | `display:flex`, `flex-direction:column` | `dataTable.*.root.rest` `arrange: "column"` |
| `.lf_dataTable_default_root` | `max-height:24rem` | `dataTable.*.root.rest` `maxHeight: "24rem"` |
| `.lf_dataTable_default_root` | `min-height:0` | `dataTable.*.root.rest` `minHeight: "0px"` |
| `.lf_dataTable_default_viewport` | `flex:1 1 auto` | `dataTable.*.viewport.rest` `grow: 1` (the other two longhands are the initial values) |
| `.lf_dataTable_default_viewport` | `min-height:0` | `dataTable.*.viewport.rest` `minHeight: "0px"` |
| `.lf_dataTable_default_viewport` | `overflow:auto` | `dataTable.*.viewport.rest` `overflow: "scroll"` |
| `.lf_dataTable_default_viewport` | `overflow-anchor:none` | app CSS: no word |
| `.lf_dataTable_default_viewport table` | `border-collapse:separate`, `border-spacing:0`, `width:100%`, `table-layout:fixed` | app CSS: no slot for the `<table>` |
| `.lf_dataTable_default_column` | `position:sticky` | `dataTable.*.column.rest` `place: "pinned"` |
| `.lf_dataTable_default_column` | `top:0` | `dataTable.*.column.rest` `top: "0px"` |
| `.lf_dataTable_default_column` | `z-index:2` | app CSS: order of layers, no word |
| `.lf_dataTable_default_column` | `text-align:start` | `dataTable.*.column.rest` `textAlign: "start"` |
| `.lf_dataTable_default_column` | `white-space:nowrap` | `dataTable.*.column.rest` `lines: "one"` |
| `.lf_dataTable_default_cell` | `white-space:nowrap`, `overflow:hidden`, `text-overflow:ellipsis` | `dataTable.*.cell.rest` `lines: "cut"` |
| `.lf_dataTable_default_cell` | `outline:none` | app CSS: look; the recipe owns the focus ring |
| `.lf_dataTable_default_row` | `outline:none` | app CSS: look; the recipe owns the focus ring |
| `.lf_dataTable_default_row` | `cursor:default` | app CSS: pointer shape: behaviour, no word |
| `[data-pinned] .lf_dataTable_default_column:first-child` | `inset-inline-start:0`, `z-index:3` | app CSS: depends on `pinned` and `:first-child`; neither is a state |
| `[data-pinned] .lf_dataTable_default_cell:first-child` | `position:sticky`, `inset-inline-start:0`, `z-index:1`, `background-color:inherit` | app CSS: depends on `pinned` and `:first-child`; neither is a state |
| `.starter-data-column` | `display:flex`, `align-items:center`, `gap:0.35em`, `min-width:0` | app CSS: no slot |
| `.starter-data-label` | `flex:1 1 auto`, `min-width:0`, `overflow:hidden`, `text-overflow:ellipsis` | app CSS: no slot |
| `.lf_dataTable_default_resizer` | `flex:none` | `dataTable.*.resizer.rest` `shrink: 0` (the other two longhands are the initial values) |
| `.lf_dataTable_default_resizer` | `width:2px` | `dataTable.*.resizer.rest` `width: "2px"` |
| `.lf_dataTable_default_resizer` | `align-self:stretch` | app CSS: no word for one part's own alignment |
| `.lf_dataTable_default_resizer` | `cursor:col-resize` | app CSS: pointer shape: behaviour, no word |
| `.lf_dataTable_default_resizer` | `touch-action:none` | app CSS: behaviour, no word |
| `.lf_dataTable_default_check` | `display:inline-flex` | `dataTable.*.check.rest` `arrange: "row", hug: true` |
| `.lf_dataTable_default_check` | `align-items:center` | `dataTable.*.check.rest` `align: "center"` |
| `.lf_dataTable_default_check` | `justify-content:center` | `dataTable.*.check.rest` `justify: "center"` |
| `.lf_dataTable_default_check` | `width:1.1em` | `dataTable.*.check.rest` `width: "1.1em"` |
| `.lf_dataTable_default_check` | `height:1.1em` | `dataTable.*.check.rest` `height: "1.1em"` |
| `.lf_dataTable_default_check` | `line-height:1` | app CSS: typography, no word |
| `.lf_dataTable_default_status:empty` | `display:none` | app CSS: `:empty` is no state, and no word hides a part |
| `.lf_meter_default_root` | `position:relative` | `meter.*.root.rest` `holds: true` |
| `.lf_meter_default_root` | `display:flex`, `flex-direction:column` | nothing: dead today; a later rule makes this root a grid (`styles.ts:83`) |
| `.lf_upload_default_root` | `position:relative` | `upload.*.root.rest` `holds: true` |
| `.lf_upload_default_root` | `display:flex`, `flex-direction:column` | `upload.*.root.rest` `arrange: "column"` |
| `.lf_meter_default_root` | `display:grid` | `meter.*.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_meter_default_root` | `grid-template-columns:1fr auto` | `meter.*.root.rest` `columns: ["1fr", "fit"]` (value becomes `minmax(0,1fr) auto`; see 5) |
| `.lf_meter_default_track` | `grid-column:1/-1` | `meter.*.track.rest` `spanColumns: "all"` |
| `.lf_meter_default_track` | `display:block` | `meter.*.track.rest` `arrange: "flow"` |
| `.lf_meter_default_track` | `position:relative` | `meter.*.track.rest` `holds: true` |
| `.lf_meter_default_track` | `height:0.375rem` | `meter.*.track.rest` `height: "0.375rem"` |
| `.lf_meter_default_track` | `overflow:hidden` | `meter.*.track.rest` `overflow: "clip"` |
| `.lf_meter_default_fill` | `position:absolute` | `meter.*.fill.rest` `place: "over"` |
| `.lf_meter_default_fill` | `inset-block:0` | `meter.*.fill.rest` `top: "0px"`, `bottom: "0px"` |
| `.lf_meter_default_fill` | `inset-inline-start:0` | `meter.*.fill.rest` `left: "0px"` |
| `.lf_upload_default_root` | `align-items:flex-start` | `upload.*.root.rest` `align: "start"` (value becomes `start`; see 5) |
| `.lf_upload_default_root` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_upload_default_root` | `padding:0` | app CSS: padding is refused |
| `.lf_upload_default_root` | `border:0` | app CSS: repeats `baseCss`, but beats a page's own element rule |
| `.lf_upload_default_root` | `min-inline-size:0` | `upload.*.root.rest` `minWidth: "0px"` |
| `.lf_upload_default_status:empty` | `display:none` | app CSS: `:empty` is no state, and no word hides a part |
| `.starter-sr-only` | `position:absolute`, `width:1px`, `height:1px`, `overflow:hidden`, `clip-path:inset(50%)`, `white-space:nowrap` | app CSS: text no one sees; no slot |

### Demo host (`examples/demo-host/primitives/css.ts`)

46 declarations: 43 to the table, 3 stay in app CSS.

| Selector | Declaration | Goes to |
|---|---|---|
| `.lf_stack_default_root` | `display:flex`, `flex-direction:column` | `stack.*.root.rest` `arrange:"column"` |
| `.lf_inline_default_root` | `display:flex`, `flex-direction:row` | `inline.*.root.rest` `arrange:"row"` |
| `.lf_inline_default_root` | `align-items:center` | `inline.*.root.rest` `align:"center"` |
| `.lf_button_default_root` | `display:inline-flex` | `button.default.root.rest` `arrange:"row"` + `hug:true` |
| `.lf_button_default_root` | `align-items:center` | `button.default.root.rest` `align:"center"` |
| `.lf_button_default_root` | `justify-content:center` | `button.default.root.rest` `justify:"center"` |
| `.lf_button_default_root` | `min-height:2rem` | `button.default.root.rest` `minHeight:"2rem"` |
| `.lf_button_primary_root` | `display:inline-flex` | `button.primary.root.rest` `arrange:"row"` + `hug:true` |
| `.lf_button_primary_root` | `align-items:center` | `button.primary.root.rest` `align:"center"` |
| `.lf_button_primary_root` | `justify-content:center` | `button.primary.root.rest` `justify:"center"` |
| `.lf_button_primary_root` | `min-height:2rem` | `button.primary.root.rest` `minHeight:"2rem"` |
| `.lf_button_danger_root` | `display:inline-flex` | `button.danger.root.rest` `arrange:"row"` + `hug:true` |
| `.lf_button_danger_root` | `align-items:center` | `button.danger.root.rest` `align:"center"` |
| `.lf_button_danger_root` | `justify-content:center` | `button.danger.root.rest` `justify:"center"` |
| `.lf_button_danger_root` | `min-height:2rem` | `button.danger.root.rest` `minHeight:"2rem"` |
| `.lf_button_ghost_root` | `display:inline-block` | `button.ghost.root.rest` `arrange:"flow"` + `hug:true` |
| `.lf_button_ghost_root` | `text-align:left` | `button.ghost.root.rest` `textAlign:"start"` (computed value `left` becomes `start`; same in LTR) |
| `.lf_heading_default_root` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_heading_default_root` | `text-wrap:balance` | `heading.*.root.rest` `balance:true` |
| `.lf_dialog_default_title` | `margin:0` | app CSS: zero margin on every side, against a page's own element rule |
| `.lf_dialog_default_title` | `text-wrap:balance` | `dialog.*.title.rest` `balance:true` |
| `.lf_textField_default_root` | `display:flex`, `flex-direction:column` | `textField.*.root.rest` `arrange:"column"` |
| `.lf_dialog_default_backdrop` | `position:fixed`, `inset:0` | `dialog.*.backdrop.rest` `cover:true` |
| `.lf_dialog_default_backdrop` | `display:flex` | `dialog.*.backdrop.rest` `arrange:"row"` |
| `.lf_dialog_default_backdrop` | `align-items:center` | `dialog.*.backdrop.rest` `align:"center"` |
| `.lf_dialog_default_backdrop` | `justify-content:center` | `dialog.*.backdrop.rest` `justify:"center"` |
| `.lf_dialog_default_content` | `max-width:90vw` | `dialog.*.content.rest` `maxWidth:"90vw"` |
| `.lf_dialog_default_content` | `max-height:90vh` | `dialog.*.content.rest` `maxHeight:"90vh"` |
| `.lf_dialog_default_content` | `overflow:auto` | `dialog.*.content.rest` `overflow:"scroll"` |
| `.lf_box_plate_root` | `display:grid` | `box.plate.root.rest` `arrange:"grid"` |
| `.lf_box_plate_root` | `align-content:start` | `box.plate.root.rest` `arrange:"grid"` without `rows` |
| `.lf_box_plate_root` | `min-width:0` | `box.plate.root.rest` `minWidth:"0px"` |
| `.lf_box_callout_root` | `display:grid` | `box.callout.root.rest` `arrange: "grid"`, `rows: ["fit"]` |
| `.lf_box_callout_root` | `grid-template-columns:1px minmax(0,1fr)` | app CSS: `minmax(0,1fr)`; `1fr` in the table keeps the longest word |
| `.lf_box_default_rail` | `display:block` | `box.*.rail.rest` `arrange:"flow"` |
| `.lf_box_default_rail` | `width:1px` | `box.*.rail.rest` `width:"1px"` |
| `.lf_box_plate_rail` | `display:block` | `box.*.rail.rest` `arrange:"flow"` |
| `.lf_box_plate_rail` | `width:1px` | `box.*.rail.rest` `width:"1px"` |
| `.lf_box_rule_rail` | `display:block` | `box.*.rail.rest` `arrange:"flow"` |
| `.lf_box_rule_rail` | `width:1px` | `box.*.rail.rest` `width:"1px"` |
| `.lf_box_callout_rail` | `display:block` | `box.*.rail.rest` `arrange:"flow"` |
| `.lf_box_callout_rail` | `width:1px` | `box.*.rail.rest` `width:"1px"` |

This replaces the decision's approximate count of 60 of 65 and 196 of 257, which counted unsplit selectors.

The proof also states five parts that its CSS leaves to the browser (`text.root`, `menu.trigger`, `popover.trigger`, `select.trigger`, `dialog.close`), because renderer rule 8 asks for them.

## For the owner

None of these blocks the work. Each keeps the decision's text and has a cost.

1. **`1fr` means two things.** In the table it keeps a part's longest word (renderer rule 3). In the style prop `columns` it may go below it. So all three `box.callout` tracks stay in app CSS. Alternative: `minmax(0, Nfr)` in the table too, with rule 3 amended; then the callouts move into the table and the starter's slider and meter tracks move out.
2. **The switch's thumb stays in app CSS** in the proof and the starter. `justify: "end"` on the track is off by 2 px in the proof, and in the starter it depends on the width of the design system's border.
3. **`value` is in the format, but no catalog in this repository uses it yet**; its own browser test holds it.
4. **Words that share a CSS property are stated together by a state** (added after the Task 6 review): `arrange` and `hug`; `cover`, `place` and `holds`; `lines` and `overflow`. With `selected: { arrange: "column" }` and `disabled: { hug: true }`, a part that is both goes back to the `arrange` of `rest`. To keep the column, `disabled` says it too. Combining them word by word needs a rule for each combination of states. No table in this repository has the case. Spec §6.4 states the rule; `combineStates` in `src/formats/structure.ts` is its one definition for readers that are not CSS.

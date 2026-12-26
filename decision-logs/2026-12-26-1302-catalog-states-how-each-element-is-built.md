---
date: 2026-12-26 13:02
status: approved
decision_about: "Structural defaults of primitives become an optional, closed table in the catalog"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: The catalog states how each element is built

## Decision

1. A catalog may carry an optional, closed `structure` table. It says how each part of a primitive is built: arrangement, size, alignment, placement, overflow and line handling.
2. `@arnilo/liveframe/css` gains `structureCss(catalog)`, which writes the CSS for that table under today's slot classes. Implementations do not change.
3. The order of authority is: structure, then the design system's recipe, then the node's own style props. The last one to say something wins.
4. Recipes still never gain a structural field. This amends one clause of [recipes own the look](2026-10-22-0850-recipes-own-look-style-props-own-structure.md) as spec §6.2 states it: "structural defaults belong to app primitives" becomes "structural defaults belong to the catalog, and app CSS may add what the table cannot say".

This approves the format. It does not approve a release, a renderer without CSS, or any change in Clay or Synapta.

### Keys

Recipe keys: `<kind>.<variant>.<slot>.<state>`, with `*` for every variant. A variant's own entry wins over `*`, word by word. A state adds to `rest`.

### Words

| Word | Values |
|---|---|
| `arrange` | `row`, `column`, `grid`, `flow`, `text` |
| `hug` | `true`: only as wide as its content |
| `align` | `start`, `center`, `end`, `stretch`, `baseline` |
| `justify` | `start`, `center`, `end`, `between`, `around`, `evenly` |
| `wrap` | `wrap`, `nowrap` |
| `textAlign` | `start`, `center`, `end` |
| `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight` | A number with `px`, `rem`, `em`, `%`, `vw` or `vh`; `fit`; `fill`. `width` and `height` also take `value`: the share the element itself holds, such as a meter's fill |
| `columns`, `rows` | 1 to 12 tracks of `px`, `rem`, `em`, `fr` or `fit` |
| `spanColumns`, `spanRows` | 1 to 12, or `all` |
| `grow`, `shrink` | 0 to 100 |
| `basis` | `px`: what `grow` starts from; without it, the part's content |
| `place` | `over`: on top of the part around it, out of its line; `pinned`: stays put while that part scrolls |
| `top`, `right`, `bottom`, `left` | A size or `value`, only with `place` |
| `holds` | `true`: parts placed `over` are measured from this one |
| `lines` | `one`: never wraps; `cut`: one line, ending in "…" when it runs out of room |
| `overflow` | `visible`, `clip`, `scroll`, `scrollX` |
| `bar` | `false`: scrolls without showing a bar |
| `cover` | `true`: over the whole window, above the page |
| `balance` | `true`: lines of about equal length |
| `marginTop`, `marginBottom` | `space.*` |

Refused: colour, padding and gap (they are the recipe's), `calc()`, URLs, selectors, any other CSS text, a negative size, an edge without `place`, and an unknown kind, variant, slot or state.

### What a renderer must keep

1. A gap counts only in a `row`, `column` or `grid`.
2. In a `flow`, parts that hug, and text, share a line. Any other part takes its own line.
3. A part gives way when space is short, but not below its longest word. A part whose text is `cut` may shrink to nothing.
4. A percentage of a parent that has no height of its own means nothing.
5. A part the element hides stays hidden, whatever its `arrange` says.
6. Something that opens over the page is drawn after the page.
7. A field's single line of text sits in the middle of its height.
8. What a browser does by itself is stated too: a menu's trigger is a `flow` that hugs.

## Context

How a primitive is built is said only in each app's trusted CSS: `proof/renderer/primitives/base.ts`, `packages/starter/src/styles.ts`, `examples/demo-host/primitives/css.ts`, and Clay's component stylesheets. The validator cannot check it, an agent cannot read it, and a renderer that has no CSS must copy it by hand. While a native renderer (Rune) was being evaluated for Clay, those copies were the one part of the model that was neither data nor shared.

## Approval

- Proposed by: agent, on 2026-12-26, with a written proposal and a trial built outside both repositories.
- Approved by user: Yes
- Approval evidence: the agent asked "Do you approve the proposal, and should I write that decision log and plan in the Liveframe repository?" The owner replied: "yes approved, write the decision log and plan".

## Alternatives Considered

1. **Leave structure in app CSS (today).** Rejected: every renderer without CSS keeps a hand copy, and nothing detects drift.
2. **Put structure in recipes.** Rejected on 2026-10-22 and still rejected: a design-system switch could then move things.
3. **Put the table in the design system, beside recipes.** Rejected for the same reason, and each design system would repeat it. The app writes the catalog, and all its design systems share it.
4. **Accept CSS text in the catalog.** Rejected: only a browser can read it, and installed data must not carry raw CSS (spec §6.2 rule 1).
5. **Emit structure from `designSystemCss`, which already takes the catalog.** Not chosen: the design-system sheet loads after app CSS and would win over it, and every design system's sheet would repeat the rules.

## Rationale and Evidence

All of this was measured in a trial on 2026-12-26, on one Linux machine, with Chromium for the browser side. The trial code is not in this repository.

- **It is enough for the proof catalog.** The proof's structure CSS was replaced by a table ([starting table](../plans/evidence/058-structure-proof-table.json)). The React checks on the core scenarios passed under both design systems. In the gallery of primitives one difference remained, measured before the last words were added: the switch's thumb, by 2 px.
- **It is enough for five of Clay's own components** (tab strip, list row, dropdown, text field, meter), as a widget uses them. 125 declarations were deleted from Clay's CSS, in memory, and rebuilt from a table. All 316 elements (334 with a list open) kept the same box in 7 views. Five mistakes planted in the table were all caught.
- **A second renderer can follow it.** Rune, reading the same table, placed 154 of 156 parts within 2 px of the browser at three widths. The other two are inline text, which browsers measure as the text alone. A change made only in the table moved both renderers.
- **It is closed.** The trial refused 40 malformed or hostile entries, including CSS injection, `calc()`, URLs and unknown names.
- **Coverage, by an approximate count of declarations:** 60 of 65 in the proof's sheet, 196 of 257 in the starter's, 37 of 61 in Clay's Liveframe sheet, and 478 of 542 layout declarations in Clay's component stylesheets. Outside the trials above, this is a count and not a rebuild.

Assumption, not evidence: that the benefit to React alone (validation, one source for several hosts, a readable catalog) justifies the format even if no renderer without CSS ships.

## Not covered

- **Layers.** Which of two placed parts is on top is their order, never a number.
- **Layouts that change with the width of the part around them** (container queries).
- **Behaviour:** the pointer's shape, an overlay's distance from its trigger, a disclosure's marker, windowed lists.
- **Text no one sees**, such as a hidden label.

App CSS keeps all of these.

## References

- `docs/spec.md` §5, §6.2 and §6.4: the catalog, the look and structure boundary, and the sheets.
- [Recipes own the look, style props own the structure](2026-10-22-0850-recipes-own-look-style-props-own-structure.md): amended in one clause, as Decision item 4 states.
- [Plan 058](../plans/058-Phase-7-Part-AS-Catalog-Structure.md): implements this decision.

## Consequences

- The field is optional. A catalog without it validates and projects as today. A 0.5.0 validator refuses a catalog that has it, because the format is closed.
- No stored tree or package becomes invalid. `classifyCatalogChange` calls a structure change minor, and the look of installed widgets should be checked again.
- Hosts that adopt the table load one more sheet, between the base sheet and their own primitive CSS.
- A catalog must name every part it wants to describe. Clay's catalog leaves out four that the trial needed: the tab strip's band, an option's label, and a meter's track and reading. Some of Clay's look also lives only in component CSS. Both are Clay's work.
- **A Rust core is a separate, undecided question.** The agent had recommended one earlier for the half of Liveframe that receives trees. This decision neither approves nor rejects it ([proposal](../plans/evidence/rust-core-proposal.md)). The table is needed either way.
- **Revisit** if a real primitive needs a word that cannot be stated without CSS, or if a density needs different structure. Either needs a new decision.

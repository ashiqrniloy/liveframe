---
date: 2026-12-26 18:19
status: approved
decision_about: "The public surface a renderer without CSS uses, and one shared rule for combining structure states"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: What the library gives a renderer without CSS

## Decision

1. **`resolveDesign(system, { catalog, registry, density? })`** joins the root export. It validates, then returns `values`, `motions` and `part(recipe, slot, states, rootStates)`, the finished recipe and structure values of one part. `resolveStructure` and `combineStates` stay internal.
2. **`NodeContext.recipe`** names a node's entry, such as `button.primary__critical`.
3. **`@arnilo/liveframe/surface.bundle.js`** ships the root export and `/surface` as one file.
4. **`nativeRendererSuite`** joins `/conformance`, with nine cases. The ninth is `focus_mark_moves_focus_once`.
5. **Structure states share one group list** between the sheet and `combineStates`: `arrange, hug, rows`; `cover, place, holds` and the four edges; `lines, overflow`. A state that names one word of a group states the group again. This widens item 3 of [the 0.6.0 decision](2026-12-26-1739-release-the-structure-table-as-0-6-0.md).
6. **The memory growth in Bellard's QuickJS is documented, not fixed.** The guide names QuickJS-NG for long sessions and explains replacing the core.

This does not approve a native renderer in the library, a Rust core, a release, or a change in Clay or Synapta.

## Context

[Plan 059](../plans/059-Phase-7-Part-AT-Renderers-Without-CSS.md) asks for approval before any code. Two trials of native renderers had each copied the state order, the recipe key and the hover rule by hand.

## Approval

- Proposed by: agent, on 2026-12-26, in four questions with a recommendation each.
- Approved by user: Yes
- Approval evidence: the owner chose "Approve (Recommended)", "Fix both (Recommended)", "Document it (Recommended)" and "Add it (Recommended)".

## Alternatives Considered

1. **Export `resolveStructure` and `activeStates`, as the plan proposed.** Not chosen: recipes and structure cancel hover differently while a control is pending, so one list of states cannot serve both, and each client would still write the combining rules.
2. **`resolveDesign` and also the raw structure table.** Not chosen: more to keep stable, and the table alone misleads without the combining rule.
3. **Leave 058's rule and document the differences.** Not chosen: the table is unreleased, so changing it now costs no one.
4. **Keep node records without `WeakMap`.** Not chosen: it touches a hot path of every web host for the sake of one engine.
5. **Eight conformance cases.** Not chosen: a client that passed eight could fail when the ninth came later.

## Rationale and Evidence

[Design note](../plans/evidence/059-native-renderer-design.md). In a prototype, in Chromium only:

- The proposed function matched the sheets in 30,214 of 30,214 cases of the proof catalog.
- 058's combining rule differed from its own sheet in 1,137 of 55,563 random hostile cases; the shared list differed in none when `rest` states `arrange`. The proof, starter and demo-host sheets keep their bytes.
- The bundle ran in QuickJS with no host API and agreed with Bun on 124 corpus cases.

## References

- [The catalog states how each element is built](2026-12-26-1302-catalog-states-how-each-element-is-built.md).
- `docs/spec.md` §6.2, §6.4, §11 and §13.

## Consequences

- Every change is additive, except that a table whose states contest a group projects different CSS. No released version has the table.
- A renderer still owns text shaping, inheritance, focus order, overlays, scrolling, motion and accessibility roles.
- A state that names `hug` or `rows` needs `arrange` in `rest`, or the web can differ from the values. Borders whose sides differ in style have no value.
- **Revisit** when a real native client uses the driver, or if a client must run long sessions on Bellard's QuickJS.

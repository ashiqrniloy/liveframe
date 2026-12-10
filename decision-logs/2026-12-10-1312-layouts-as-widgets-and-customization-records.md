---
date: 2026-12-10 13:12
status: approved
decision_about: "Plan 053: slot kinds and layout widgets, nested-surface isolation, placement links, revisions, history and overrides (LF-52, LF-55), the package change classifier and placement rebase (LF-56), and the partial lift of the spec §14 non-goal 'layout shells'"
proposed_by: "agent (plan 053 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Layouts as widgets and customization records for 0.5.0

## Decision

0.5.0 builds plan 053 to the [design note](../plans/evidence/053-layout-and-customization-design.md) as written. A catalog may declare one slot kind (`slot: true`), so a page layout is an ordinary widget. Nested surfaces are isolated by an opt-in `@scope` projection. Placements gain the optional fields `order`, `hidden`, `revision` and `bind`, with an optional compare-and-set write, history and scoped overrides. `/pack` gains `classifyPackageChange` and `/store` gains `rebasePlacement`. The spec §14 non-goal "layout shells" is lifted in part, with the exact wording below.

## Context

LF-52 asks for layouts that can be validated, versioned, previewed and replaced at runtime like widgets, with isolated nested surfaces and host-mediated links between surfaces. LF-55 asks for placement revisions, history and scoped overrides. LF-56 asks for a deterministic privilege and contract report for a package upgrade, and a check of each placement against the new version. Before this decision, the spec said "Surfaces do not nest" (§6.4 rule 3). A test pinned the leak of unset properties into a nested surface. And `@scope`, the backlog's candidate, sits outside the spec's Baseline 2024 floor (plan 052 question 5).

## Approval

- Proposed by: agent, in plan 053 Task 1.
- Approved by user: Yes, on 2026-12-10, through four separate answers.
- Approval evidence:
  - The design: "Approve (Recommended)", meaning write the decision log and amend Tasks 2–9 to match.
  - The §14 partial lift: "Confirm (Recommended)", with exactly the wording below.
  - Isolation: "Opt-in @scope (Recommended)".
  - Links: "Treat as no state (Recommended)".

## The decision, point by point

1. **Slot kind.** A definition flag `slot: true`. The kind has `children: "none"` and `events: {}`, and its props are exactly `{ name }`: a required string, 1–128 characters. A catalog has at most one slot kind. A tree has at most 32 slot nodes, with unique names. `slotNames(tree, catalog)` lists them.
2. **Filling.** The app fills a slot in a `fill({ name })` callback on each adapter. Slot names are local to the layout, and the app maps each one to the placement `slot` strings it lists. There is no `parent` field. An optional placement `order` (0 to 2,147,483,647) sorts one slot's placements by `(order ?? 0, id)`.
3. **Isolation.** `baseCss` and `designSystemCss` take an opt-in `nested: true`. It wraps each descendant rule in `@scope (<root>) to ([data-lf-ds])`; root rules and the theme sheet are unchanged. Default output is byte-identical. The nested output needs Baseline 2025. No new variable reset is needed, because themes and design systems already set every vocabulary variable on the root.
4. **Links.** Optional `bind: { <params key>: { placement, state, default? } }`. The source state is read in the reader's scope, with one `getState` per distinct source. A missing state, a missing path or a missing source placement gives `default`, or else leaves the key out. The merged params are checked against the reader's params schema (`invalid-prop`). `linked()` is a pure scan.
5. **Revisions.** The caller assigns them. `putPlacementIf(next, expected)` compares the stored `revision` (absent reads as 0). History keeps each record a `putPlacementIf` replaced, newest first, in pages of at most 100. `putPlacement` adds no history. `deletePlacement` removes the history.
6. **Overrides.** The record is `{ placementId, scope, revision, set }`. `set` may hold only `params`, `widget`, `slot`, `order` and `hidden`, and the scope must be non-empty. `params` merges by top-level key replacement along an app-supplied chain of at most 16 scopes. A placement gains an optional `hidden`. `diffPlacement` gives a pointer-sorted structural diff with no revision and no state.
7. **Classifier.** The report has three parts: privilege, contract and content. An escalation is an added action whose capabilities entry sets `confirm` or `irreversible`. A flag changed in the capabilities document is the host's own change and is not reported. `migrateState` is reported as `declared` or `absent`, never as "covers". Library `exports` count as contract.
8. **Rebase.** `rebasePlacement` is pure. It returns `fits` with the next widget reference and its hash, or a review of at most 20 errors with pointers. "Fits" is not approval.
9. **Error kinds.** The plan's `unknown-kind`, `invalid-params` and `undeclared-source` become the existing `unknown-component`, `invalid-prop` and `unknown-name`. No new kind is added.

### Spec §14, exact words (owner-confirmed)

The existing bullet stays. A new bullet follows it:

> - Layout shells stay the app's. A catalog may declare one slot kind (§5), so a page layout can be an ordinary widget whose tree names slots and nothing else; the library ships no layout. Routes, the shell, which placements exist and which placement fills which slot stay the app's.

§3 rule 1 ("no layout shell") is unchanged. §6.4 rule 3 becomes: "Surfaces nest only inside a slot node (§5). Isolation between a surface and the surfaces nested in it needs the nested projection, which uses `@scope` (Baseline 2025)."

## Alternatives Considered

1. **No library change: the app nests `<Surface>` in its own region primitive.** Not chosen: the outer design system's rules reach the inner surface, slot names are not validated, and a host cannot list a layout's slots.
2. **A separate layout document format.** Not chosen: it would need its own validator, preview and package rules.
3. **A layout that passes params to its slots.** Not chosen: a widget would then steer another widget (law 4).
4. **A reserved kind name `slot`, or `children: "slot"`.** Not chosen: kind names are the app's, and `children: "slot"` lets one kind be both a container and a slot.
5. **A `:not()` selector filter on the 2024 floor.** Not chosen: depending on its form, it leaves a nested surface with the same design system unstyled, or gets A > B > A nesting wrong.
6. **`@scope` for every host.** Not chosen: it would drop the 2024 floor for hosts that never nest.
7. **Shadow DOM only.** Not chosen as the library route: it is `/dom` only. It stays documented as the 2024-floor route for a host that must isolate.
8. **`not-found` for a missing bind source.** Not chosen: it costs a `getPlacement` per source per load, and a deleted placement already has no state.
9. **Store-assigned revisions, or comparing whole placements by canonical JSON.** Not chosen: the caller could not validate the exact record it writes, and a revision number is what a proposal and an audit name.
10. **RFC 7396 merge of params.** Not chosen: its nested and `null` rules need vectors that every other implementation must copy. The cost: an override cannot remove a params key.
11. **One `level` for a package change, or two capabilities documents.** Not chosen: privilege and contract go to different reviewers, and the capabilities are the host's own document.

## Rationale and Evidence

- `@scope` is the only light-DOM form that is right at every nesting depth (design note §4 table). It became Baseline on 2025-12-09 (Firefox 146), which is recorded in plan 052's design, question 5. The Playwright 1.64.1 engines (Chromium 156, Firefox 157, current WebKit) all support it.
- MDN `@scope` (`/mdn/content`, checked 2026-12-10): a scoped rule without `:scope` adds no specificity. Scoping proximity ranks after specificity and before order of appearance, so a host that opts in sees one cascade change: a scoped rule beats an unscoped host rule of equal specificity.
- A theme must set every role (`src/formats/theme.ts:85-95`). A design system must set every vocabulary value (`checkDeclaredVocabulary`, `src/formats/design-system.ts:487-501`). Theme rules match only the root (`src/css/theme.ts:109`).
- Every stored-record addition is optional, so plan 043's stability rule holds and `liveframe migrate` has nothing to do on a 0.4.1 store.
- The error kinds come from `src/errors.ts:4-31`.

## References

- `plans/evidence/053-layout-and-customization-design.md`: the full design, citation corrections, limits, security table and benches.
- `plans/053-Phase-7-Part-AN-Layouts-As-Widgets-And-Customization-Records.md`: the plan, amended to match.
- `plans/evidence/052-interaction-embedding-design.md:17`: `@scope` and the platform floor.
- `plans/requests/synapta-0.4.0-requests.md:640-728`: LF-52, LF-55 and LF-56.
- `decision-logs/2026-12-05-1641-release-0-5-0-scope-extension.md`: the scope extension this plan belongs to.

## Consequences

- Tasks 2–9 build to the design note. The plan's task text is amended where the design changed a shape.
- Hosts that nest surfaces need Baseline 2025 browsers, or `/dom` shadow mode.
- `fileStore` gains `history/` and `overrides/` directories. `docs/compatibility.md` records them.
- Revisit this decision if `@scope` support regresses in a supported engine, if an adopter needs key deletion in overrides (RFC 7396), or if dangling links prove common enough to warrant `not-found`.

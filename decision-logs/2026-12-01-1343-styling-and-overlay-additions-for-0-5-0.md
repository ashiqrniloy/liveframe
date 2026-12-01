---
date: 2026-12-01 13:43
status: approved
decision_about: "The 0.5.0 styling and overlay additions: layout props, layers, overflow, grid placement, basis, query containers, density, gradients, zebra rows, keyframe motions, compound overlays, icon sets, overlay helpers, announcements and portal breakpoints"
proposed_by: agent
explicitly_approved_by_user: true
supersedes_in_part: "2026-11-02-2208-multiple-variant-axes-for-0-3-0.md (the clause 'Compound variants are not offered')"
---

# Decision: Styling and overlay additions for 0.5.0

## Decision

Plan 048 builds the design in [`plans/evidence/048-styling-and-overlay-design.md`](../plans/evidence/048-styling-and-overlay-design.md). Its rules `L.*`, `G.*`, `Q.*`, `D.*`, `T.*`, `R.*`, `Z.*`, `K.*`, `X.*`, `I.*`, `O.*`, `A.*` and `P.*` are the contract for Tasks 2–11. Every item is **approved**, and none is declined:

1. **Position, insets, layers, overflow (L, Task 2): approved, with one change from the draft.**
   - `position` gains `relative`.
   - `insetLeft` and `insetRight` take `space.*` and project to logical inline insets.
   - `vocabulary.layers` holds 1–8 names, and `layer` projects to their 1-based position as `z-index`. A catalog that declares layers isolates the surface.
   - The change: `overflow` is `visible | clip` only, because `hidden` creates a scroll container.
2. **Grid placement and `basis` (G, Task 3): approved.**
   - `placeArea` takes an area name, rejecting `auto`, `span` and CSS-wide keywords.
   - `columnSpan` and `rowSpan` take 1–12.
   - `basis` also accepts `space.*`, `size.*`, `fill`, `ch` and `%`, but not `fit`. A bare number keeps its px bytes and its 0–100 range.
3. **Query containers (Q, Task 4): approved.** `container: none | inline` is a mapping with a generic `className` marker (`lf_query`). `fill`'s `lf_fill` moves onto the same field. Responsive maps stay min-width only.
4. **Density (D, Task 4): approved as values plus recipe overlays.**
   - `vocabulary.densities` holds 2–4 names, and the first is the default.
   - Design-system `densities` overlays may carry `values` and `recipes`. The projection emits a variable block and only the differing `(class, state)` rules.
   - The surface sets `data-lf-density` on the wrapper and the portal.
   - Density adds no class and does not count against the 512-combination limit.
5. **Pinned column (T, Task 5): approved.**
   - `tableCell` gains `insetLeft`, `insetRight`, `layer` and `surface`.
   - The pinned cell is made opaque with the `surface` style prop, not a recipe.
   - The starter declares `layers: ["layer.pinned"]`.
6. **Typed gradient (R, Task 6): approved.**
   - `backgroundGradient` is linear, with an angle from 0 to 360 and 2–8 stops of theme roles.
   - It is dropped under forced colours.
   - The contrast audit checks every stop.
7. **Zebra rows (Z, Task 6): approved.**
   - A structural state `alternate` follows `rest`. It is `:nth-child(even)` on the kind's root, with parity by DOM position.
   - Windowed collections start their window at an even index and draw no leading spacer sibling. That rule is handed to plan 051.
8. **Keyframe motions (K, Task 7): approved.**
   - A design system may declare up to 16 `motions` with closed keyframe fields: opacity, translate, scale and rotate.
   - The `animation` recipe property names a motion.
   - Keyframe names are generated from a digest of the design-system identity.
   - The reduced-motion rule goes in the design-system sheet only when a motion is used.
9. **Compound overlays (X, Task 8): approved. This reverses the 0.3.0 refusal for overlays only.**
   - Keys take 2–3 axis parts in declared order.
   - They are applied after the single-axis layer at rest and at each state, and may carry `roles`.
   - They add no class, no combination and no completeness rule.
10. **Icon sets (I, Task 9): approved.**
    - `vocabulary.icons` holds 1–1,024 names.
    - The `icon: true` string keyword is allowed in definition props only.
    - A name outside the set is `invalid-prop`, with up to three nearest names in `expected`.
    - Adding a name is minor and removing one is major.
    - The starter adopts it on `starter.ui@2` only (settled 2026-11-24).
11. **Overlay helpers (O, Task 10): approved.**
    - `openOverlay` lives in `src/dom/overlay.ts` and is exported from `/dom`, with no new subpath.
    - It finds its root with `getRootNode()`.
    - It provides the stack, the focus trap through `tabbableNow`, restore through `focusSnapshot`, a CSSOM scroll lock and reference-counted `inert` on the portal's siblings.
    - Exit waits on finite animations.
12. **Announcements (A, Task 11): approved.**
    - The `announce` queue lives in the surface core, with at most 8 messages of at most 256 code points each.
    - When the queue is full the oldest message is dropped and `announcement-dropped` is raised.
    - The live regions are in the portal, so a modal's inert background does not silence them. The server draws none.
13. **Portal breakpoints (P, Task 11): approved as the attribute route, a behaviour change.**
    - The portal stops being a query container.
    - One `ResizeObserver` on the wrapper writes `data-lf-bp` to the portal.
    - The projection repeats the non-base responsive blocks for portal content, excluding descendants of `.lf_query`.

## Context

The Synapta 0.4.0 requests LF-45, LF-50 and LF-51 ask for layout vocabulary for dense product UI, overlay behaviour without a behaviour library, and recipe expressiveness with an icon-set contract. Each item grows a closed list (style props, recipe properties, vocabulary fields) or revisits an earlier decision, so plan 048 Task 1 fixed every shape before any code, as plan 037 Task 1 and plan 047 Task 1 did.

## Approval

- Proposed by: agent (design note `plans/evidence/048-styling-and-overlay-design.md`).
- Approved by user: Yes.
- Approval evidence: on 2026-12-01 the owner chose the recommended answer to four questions: reverse compound variants for overlays only; take the attribute route for portal breakpoints at the measured cost; density overlays of values and recipes; `overflow` as `visible | clip`. The owner then answered "Approve and log" to approving the rest of the note as written.

## Alternatives Considered

1. **Keep refusing compound variants.** Not chosen. Role aliases cover colour pairs only, and a pair that differs in border, shadow or padding would need a product variant for each pair.
2. **Keep overlay responsive values on the viewport.** Not chosen. LF-50 asks for the surface's width. The cost (+18,463 B raw, +1,902 B gzip on the starter sheet) was accepted.
3. **Density as a variant axis (LF-45's proposal).** Not chosen. It multiplies every kind's combinations and puts a page-level choice into each node.
4. **Density as value overlays only.** Not chosen. Recipes project resolved literal dimensions (`src/css/recipe.ts:43-45`), so value overlays would not reach recipe padding.
5. **`overflow: hidden`.** Not chosen. It creates a scroll container, which captures sticky descendants and scrolls without a keyboard affordance.
6. **Overlay helpers in `/surface`, as LF-50 words it.** Not chosen. `/surface` is host-API-free.
7. **A new `/dom/overlay` subpath.** Not chosen. `/dom` tree-shakes, because only the preview worker entry has side effects.
8. **Zebra parity from a renderer-written row index.** Not chosen. It is per-node work for a case the windowing primitive can avoid itself.
9. **Native `showModal()` as the whole overlay answer.** Not chosen. It gives no scroll lock, no exit wait, no outside-press dismissal and no restore to a surviving neighbour, and it inerts the whole document.
10. **More motion presets, or free `@keyframes` text.** Not chosen. Presets push look into the library, and free text is raw CSS (law 3).

## Rationale and Evidence

- Every combination already has its own class (`joinVariant`, `variantKeys`, `src/formats/axes.ts:26-46`), so a compound overlay only changes which resolved entries a key reaches.
- The responsive layer on a two-breakpoint system measures 26,871 B: base 11,212, `sm` 6,812, `md` 8,827, about 655 B per prop. The starter sheet is 205,811 B (10,163 B gzip). Certified is 152,457 B and rack is 164,425 B.
- The portal is a sibling of the wrapper and carries `lf_container` through `surfaceAttributes` (`src/css/surface.ts:29-35`; `src/dom/renderer.ts:138-165`; `src/react/renderer.tsx:449`), so overlay content queries the viewport-sized portal today (`docs/renderer.md:749-753`).
- MDN `overflow` (`/mdn/content`, checked 2026-12-01): `clip` does not create a scroll container and is skipped when looking for a scrolling ancestor; `hidden` does create one.
- A modal makes the wrapper inert, and inert content is hidden from assistive technology, so live regions must sit outside the wrapper.
- Security: each item's law and injection or rejection test is tabled in the design note's §15.

## References

- `plans/evidence/048-styling-and-overlay-design.md`: the full design, budgets and amendments.
- `plans/048-Phase-7-Part-AI-Layout-Recipes-Icons-And-Overlays.md`: the plan, amended for this decision.
- `plans/requests/synapta-0.4.0-requests.md`: LF-45, LF-50 and LF-51.
- `decision-logs/2026-11-02-2208-multiple-variant-axes-for-0-3-0.md`: superseded in part (compound variants).
- `decision-logs/2026-11-07-0108-catalog-wide-axis-combination-limit.md`: unchanged. Neither density nor compound overlays count against it.
- `decision-logs/2026-11-24-2209-release-0-5-0-scope.md`: the icon set on `starter.ui@2`.
- `docs/spec.md` §6.2 (variant axes, `:327`) and §6.4 (exclusions, `:571`).

## Consequences

- Spec §6.2's sentence refusing compound rules is replaced in Task 8. §6.4's exclusion list loses `:nth-child` (Task 6), "keyframes" (Task 7) and "compound variants" (Task 8).
- Two behaviour changes need migration headings and CHANGELOG lines: the icon set on `starter.ui@2` (Task 9) and overlay responsive values (Task 11, with regression evidence).
- Plan 051 inherits the windowing parity rule. Plan 052 inherits helpers that already resolve their root with `getRootNode()`.
- Revisit portal breakpoints if adopter sheets show the portal copy dominating transfer size. Revisit density if per-density projection time exceeds the CSS bench budget.

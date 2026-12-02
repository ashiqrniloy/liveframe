# 048 Styling and overlay design: layout props, density, gradients, zebra rows, keyframe motions, compound overlays, icon sets, overlay helpers and announcements

Design for plan 048 Task 1 (`0.5.0`). Extends `docs/spec.md` §5, §6.2, §6.3, §6.4, §6.5, §10, §11 and §13. It follows the [0.5.0 scope decision](../../decision-logs/2026-11-24-2209-release-0-5-0-scope.md), which already settled question 6: the icon set goes on `starter.ui@2` only. Rules are numbered per item so Tasks 2–11 can cite them: `L.*` position, insets, layers and overflow (Task 2); `G.*` grid placement and `basis` (Task 3); `Q.*` query containers and `D.*` density (Task 4); `T.*` the pinned column (Task 5); `R.*` gradients and `Z.*` zebra rows (Task 6); `K.*` keyframe motions (Task 7); `X.*` compound overlays (Task 8); `I.*` icon sets (Task 9); `O.*` overlay helpers (Task 10); `A.*` announcements and `P.*` portal breakpoints (Task 11).

Tasks 2–9 add optional fields and values to `/1` formats. A 0.4.x validator rejects a document that uses one, so stored documents fail closed, as 0.4.0's additions did. Only the icon set (on `starter.ui@2`) can invalidate a stored tree. Two changes alter existing behaviour: the starter's icon names (Task 9, a new catalog major) and overlay responsive values (Task 11).

Measurements below were taken on 2026-12-01 at `f8226cc` with the scratch scripts described in §13. Byte counts are UTF-8 bytes of the projected sheet.

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Compound variants: does LF-51 reverse "Compound variants are not offered"? | **Yes, reversed for overlays only.** A recipe key may name 2 or 3 axis values of one kind. It applies after every single-axis overlay of the same layer (rest or state). It adds no class, no combination and no completeness rule. The 512-combination limit is unchanged. The new decision log supersedes that clause of `2026-11-02-2208` and the matching sentence of spec §6.2. | Every combination already has its own class, `lf_<kind>_<variant>__<v1>__<v2>_<slot>` (`joinVariant`, `src/formats/axes.ts:26-28`; `variantKeys`, `:42-46`). The resolver already writes one entry per combination, so a compound overlay changes only which entries a key reaches. The 0.3.0 reasons were: another cascade layer (now one ordered layer, X.3), a completeness question per pair (none: overlays stay optional, X.4) and "no reference host has asked" (LF-51 asks). Role aliases cover colour pairs. They do not cover a pair that differs in border width, shadow or padding, and today that needs a product variant for each pair. That is the duplication axes were added to remove. |
| 2 | Where do the overlay helpers live? | **`/dom`**: `openOverlay` in `src/dom/overlay.ts`, exported from `src/dom/index.ts`. No new subpath. The announcement queue's state is in the surface core (`/surface`, host-API-free). The live regions are drawn by each adapter. | `/surface` imports no DOM (`src/surface/index.ts:1`, `portability.test.ts`). Focus, `inert` and scroll lock need the DOM. `src/dom/` already holds the DOM code both adapters share (`focus.ts`, `motion.ts`, `switching.ts`), and `/react` already imports it. `package.json` `sideEffects` lists only the preview worker entry, so a React app that imports `openOverlay` from `/dom` bundles `overlay.ts` and `focus.ts`, not the DOM renderer. A subpath would add a published entry and give nothing in return. |
| 3 | Density: what it resolves through, and does it count against the 512 limit? | **A surface attribute the app declares (`vocabulary.densities`, at most 4, the first is the default). A design system gives per-density overlays of both `values` and `recipes`.** The projection emits one variable block per density and, for each `(class, state)` whose resolved declarations differ under that density, one rule placed directly after the default rule. **It does not count against the 512 limit and adds no class.** | Values alone would not reach recipes. A recipe's padding, gap and radius are projected as resolved literals (`padding:${dimension(value)}`, `src/css/recipe.ts:43-45`), not as `var()` references. Only style props read the value variables (`tokenVariables`, `src/css/design-system.ts:86-97`). Density in dense product UI is mostly recipe padding, such as cell and control padding. LF-45 proposes a variant axis. That was rejected because it multiplies every kind's combinations and puts a page-level choice into each node's props. |
| 4 | Zebra parity under windowing | **DOM position: `:nth-child(even)` on the kind's root element.** A windowed collection keeps the pattern by starting its drawn window at an even index and drawing no leading spacer as a sibling of the rows. Plan 051 owns that rule for its `dataTable`. | A row index needs a renderer-written attribute on every row, which is per-node work and one more thing the core knows about collections, to fix a case the windowing primitive can avoid on its own. `:nth-child(even of S)` was considered and rejected: rows of different variants carry different slot classes, so no single `S` names "a row of this kind". |
| 5 | May `overflow` create a scroll container outside `scroll`? | **No. `overflow` is `visible` or `clip` only.** `hidden`, `auto` and `scroll` stay `invalid-prop`. | `overflow: hidden` creates a scroll container. It can be scrolled by focus or by script, has no keyboard affordance, and catches `position: sticky` descendants, so a pinned cell would stick to the wrong box. `clip` clips without creating a scroll container, and sticky lookups skip it (MDN `overflow`, `/mdn/content`, checked 2026-12-01). `clip` is Baseline 2022. The `scroll` kind keeps sole ownership of keyboard access and the range event. This **amends Task 2**, whose draft allowed `hidden`. |
| 6 | The starter's icon names | **Settled by plan 043 Task 1 (2026-11-24):** the icon set goes on `starter.ui@2`, and `starter.ui@1` stays exported and unchanged. | `docs/compatibility.md`: changing a prop type needs a catalog major. |
| 7 | How do overlay responsive values follow the surface? | **The portal stops being a query container. The adapter observes the wrapper's inline size and writes the matched breakpoint names to `data-lf-bp` on the portal. The projection repeats the non-base responsive blocks for portal content, keyed by that attribute.** Measured cost on the starter system: **+18,463 bytes raw (+9.0%), +1,902 bytes gzip (+18.7%)**. Fallback if the owner declines that cost: keep viewport sizing and document it, as today. | The portal must stay viewport-sized for fixed positioning and backdrops (`docs/renderer.md:749-753`), so it cannot take the wrapper's width. Container style queries (`@container style(--x)`) are outside the Baseline 2024 floor. An attribute selector is the only Baseline route that does not resize the portal. See P.1–P.7. |

---

## 1. L — Relative position, inline insets, layers and overflow (LF-45, Task 2)

### Wire form
| Prop | Values | Projects to |
| --- | --- | --- |
| `position` | `static`, `sticky`, **`relative`** | `position` |
| `insetLeft` | `space.*` | `inset-inline-start: var(--lf-v-…)` |
| `insetRight` | `space.*` | `inset-inline-end: var(--lf-v-…)` |
| `layer` | a name in `vocabulary.layers` | `z-index: <1-based position in the list>` |
| `overflow` | `visible`, `clip` | `overflow` |

`vocabulary.layers` is optional: 1 to 8 unique names in the vocabulary name grammar, listed from lowest to highest.

### Rules
- **L.1** `insetLeft` and `insetRight` take `space.*`, as `insetTop` and `insetBottom` already do (`src/validate/style.ts:99-100`). `Left` and `Right` mean inline start and end (§6.3), so the edge flips under `dir="rtl"`.
- **L.2** `layer` is checked by `choices(vocabulary.layers ?? [])`. An undeclared name is `invalid-prop` at `/style/layer`, with `expected` listing the declared names. The mapping uses `catalog.vocabulary.layers.indexOf(value) + 1`, so the projected `z-index` is an integer from 1 to 8 that the library computed. Text from the tree never reaches it.
- **L.3** A catalog that declares `layers` gets one more base-sheet rule, `:where([data-lf-ds]).lf_surface{isolation:isolate}`. The ladder then stacks only inside the surface and cannot paint over host chrome. A catalog without `layers` gets a byte-identical base sheet (rule 5). The portal is not isolated by this rule: overlay stacking is the portal's own, as today.
- **L.4** `overflow` takes `visible` or `clip` (question 5).
- **L.5** Every new prop accepts a responsive map, through the existing chain. Each has a `mappings` entry and a `scalar` entry, with no per-prop branch in `styleDeclarations`. A prop a definition does not list stays `invalid-prop`.
- **L.6** `generate*` narrows `layer` to the declared names, and the element and template schemas emit an `enum`.

### Spec text (§6.3 rows, §6.5)
- §6.3: `position` | `static`, `relative` or `sticky`. `insetLeft` / `insetRight` | `space.*`, logical inline start and end. `layer` | a declared layer name; it stacks within the surface. `overflow` | `visible` or `clip`; it never creates a scroll container (use the `scroll` kind for that).
- §6.5: `layers` (optional): 1 to 8 names, lowest first. Declaring them isolates the surface's stacking context.

### Classification
`position`: **widened**. `insetLeft`, `insetRight`, `layer`, `overflow`, `vocabulary.layers`: **added**.

---

## 2. G — Grid child placement and `basis` (LF-45, Task 3)

### Wire form
| Prop | Values | Projects to |
| --- | --- | --- |
| `placeArea` | one area name: `^[a-zA-Z][a-zA-Z0-9_-]*$`, at most 64 characters | `grid-area: <name>` |
| `columnSpan` | integer 1–12 | `grid-column: span N` |
| `rowSpan` | integer 1–12 | `grid-row: span N` |
| `basis` | a number 0–100 (px, unchanged), **or** `space.*`, `size.*`, `fill`, or a `ch` or `%` value from 0 to 100 | `flex-basis` |

### Rules
- **G.1** `placeArea` uses the name grammar of the `area` rows (`areaRow`, `src/validate/style.ts:73`) and also rejects `auto`, `span` and the CSS-wide keywords (`inherit`, `initial`, `unset`, `revert`, `revert-layer`, `default`), case-insensitively. As a `grid-area` value each of those means something other than an area name. The value is emitted as an identifier, never as quoted text.
- **G.2** `columnSpan` and `rowSpan` are checked with `Number.isInteger` in the range 1 to 12, the bound `columns` already uses. `0`, `1.5` and `13` are `invalid-prop`.
- **G.3** `basis` is the union of the existing `number` check and the `dimension` check, without `fit`. A bare number keeps its `${value}px` bytes. `fit` is excluded because `flex-basis` has no portable fit-content form: the default `auto` already sizes to content unless a width is set. `fr` stays `invalid-prop`.
- **G.4** **Finding:** `basis` accepts numbers only from 0 to 100 today (`number`, `src/validate/style.ts:79-81`). Task 3's byte test therefore uses `basis: 80`, not `basis: 240`, which is invalid now and stays invalid. This **amends Task 3**.
- **G.5** Line-based placement (`columnStart`, `columnEnd`) is not added. Areas and spans cover the dashboards and forms raised.

### Classification
`placeArea`, `columnSpan`, `rowSpan`: **added**. `basis`: **widened**.

---

## 3. Q — Query containers below the surface (LF-45, Task 4)

### Wire form
`container`: `none` or `inline`. It projects to `container-type` (`normal` or `inline-size`) and `container-name` (`none` or `lf`), through one mapping with two properties, like `deferOffscreen`.

### Rules
- **Q.1** A node with `container: "inline"` becomes the nearest `lf` container for its descendants. A container query matches the nearest ancestor container with the queried name (MDN, checked 2026-11-22), so responsive values below it follow its width with no change to the responsive chain. The chain already resets every responsive variable to `initial` per node (`src/css/style-props.ts:166-171`), so nothing leaks from an ancestor.
- **Q.2** **Amends Task 4:** the prop is an ordinary mapping, not a reuse of the `lf_container` class. A class cannot take a responsive map. `Mapping` gains an optional `className`, which `styleDeclarations` adds whenever the prop is present. `fill` moves onto it (`lf_fill`, the same bytes), replacing today's `if (prop === "fill")` branch (`src/css/style-props.ts:133`), and `container` uses `lf_query`. One generic field replaces one per-prop branch.
- **Q.3** `container` accepts a responsive map. A node's `container-type` depends on its ancestor container's width, never on its own, so a responsive value creates no cycle.
- **Q.4** `inline-size` containment means the node's inline size does not depend on its content. §6.3 states this: a `container` node needs a width from its parent (stretch, `fill`, a track or `basis`). With `width: "fit"` it collapses.
- **Q.5** Responsive maps stay keyed by minimum width only. A value set at a breakpoint already holds at every wider one, so a maximum width is expressed by setting the narrower value at the next breakpoint. Block-size queries need `container-type: size`, which removes intrinsic height. Not added.

### Classification
`container`: **added**.

## 4. D — Density (LF-45, Task 4)

### Wire form
- Catalog: `vocabulary.densities`, 2 to 4 unique names in the name grammar. The first is the default.
- Design system: `densities?: { "<name>": { values?: { … }, recipes?: { … } } }`. Keys must be declared densities other than the default. Each `values` entry has the same shape as a top-level `values` entry. Each `recipes` entry has the same shape as a top-level recipe key and recipe.
- Surface: `<Surface density="compact">` and `MountOptions.density` in `/dom`. They set `data-lf-density` on the wrapper and on the portal. With no density, or the default one, no attribute is written.

### Rules
- **D.1** A density overlay is resolved as one more source on top of the design system, after `extends`: values first, then recipes, as if written in the design system itself. The projection resolves the table once per covered density.
- **D.2** It emits `:where([data-lf-ds=<id>][data-lf-density=<name>]){<value variables>}` for every `space.*`, `radius.*` and `size.*` variable the overlay changes. For every `(class, state)` whose resolved declarations differ from the default's, it emits one rule scoped by the same attribute, placed directly after the default rule for that `(class, state)`. Rules use the existing zero-specificity `:where` form, so source order decides. A density rest rule placed after the default rest rule loses to every later default state rule, which is correct because each state that differs also gets its own density rule.
- **D.3** A density name in `densities` that the vocabulary does not declare is `unknown-name` at `/densities/<name>`. An overlay for the default density is `invalid-document` at the same pointer. An overlay value of the wrong kind fails the same literal schemas as `values`. An overlay recipe is checked by `checkRecipe`.
- **D.4** A declared density that a design system does not cover draws the default values and recipes.
- **D.5** The adapter checks `density` against `catalog.vocabulary.densities` and throws `RendererError` for an undeclared name, as for other invalid surface props. `surfaceAttributes` takes `density?: string` and writes it only after the name grammar check, because the value lands in an attribute.
- **D.6** A density switch is an attribute switch. It goes through the existing switching sequence (`data-lf-switching`, transitions suppressed) and renders no widget.
- **D.7** Density adds no class and no combination. It does not count against the 512-combination limit. A system with no `densities` projects byte-identical output.

### Performance budget
Projection cost grows by one `resolveRecipes` per covered density. Sheet bytes grow only by the differing declarations. Task 4 records both on the starter system with a two-density fixture. The switch stays within the 16.67 ms warm budget.

### Classification
`vocabulary.densities`, design-system `densities`, the `density` surface prop and option: **added**.

---

## 5. T — Pin a column in the starter's table (Task 5)

- **T.1** The starter's `tableCell` currently lists `position`, `insetTop` and `insetBottom` but not `surface` (`catalog.v2.json`). It gains `insetLeft`, `insetRight`, `layer` and `surface` on both `starter.ui@1` and `@2`. Adding style props is minor (`docs/compatibility.md`).
- **T.2** **Amends Task 5:** the pinned cell is made opaque with the existing `surface` style prop (`surface: "surface.raised"`), not through a recipe. `tableCell`'s recipe has no background (`packages/starter/src/design-system.ts:327`). Giving every cell one would change the starter's bytes and hide a row's zebra background. The starter has **one** design system, not two as Task 5 says.
- **T.3** The starter vocabulary declares `layers: ["layer.pinned"]`, the one layer it uses.
- **T.4** A pinned cell's background does not follow the row's `alternate` look. The guide example says so. A design that needs it uses a recipe on its own kind.

---

## 6. R — Typed gradient (LF-51, Task 6)

### Wire form
Recipe property `backgroundGradient`: `{ type: "linear", angle: 0–360, stops: [{ color, at }] }`, with 2 to 8 stops. `color` is a theme role, `none` or `{ role, alpha }`. `at` is a number from 0 to 100. Stops are non-decreasing in `at`; two equal stops make a hard edge.

### Rules
- **R.1** `color` is checked by the existing `checkColour` (`src/formats/design-system.ts`), modelled on `checkShadowRoles`. A literal (`"red"`, `"#fff"`), `url(...)`, `var(...)` or any CSS text is `invalid-document` at `/recipes/<key>/backgroundGradient/stops/<i>/color`. `angle` and `at` are bounded finite numbers. Any other field is `invalid-document`.
- **R.2** Projection: `background-image:linear-gradient(<angle>deg,<c1> <at1>%,…)`. Each colour comes from `colourValue`: `var(--lf-c-…)`, `transparent`, or `color-mix(in oklab, var(…) N%, transparent)`. The sheet contains no colour literal and no text from the document.
- **R.3** Under `forced-colors: active` the projection emits `background-image:none` for the slot. Its `backgroundColor` rule stays, so the forced background is the system colour.
- **R.4** `auditContrast` checks the slot's text against every stop. A translucent stop is composited over the contrast base, as a translucent background is today (`src/formats/audit.ts:59-84`). Each failing stop names the recipe key and the stop index.
- **R.5** Role aliases rewrite stop roles like any other colour role.
- **R.6** `backgroundOpacity` does not apply to gradient stops. A stop's opacity is its own `alpha`.

### Classification
`backgroundGradient`: **added**. §6.4's exclusion list keeps "background images": only typed gradients are lifted.

## 7. Z — Zebra rows (LF-51, Task 6)

### Rules
- **Z.1** A library structural state, `alternate`, is ordered directly after `rest` in `states` and in the state-selector table. Every interactive, app and `disabled` state therefore beats it.
- **Z.2** Its condition is `:nth-child(even)`, evaluated on the kind's **root** element. A root-slot recipe selects `.<root>:where(:nth-child(even))`. A non-root slot is reached only through the root (`:where(<root>:is(:nth-child(even))) <slot>`), never by its own position among its siblings.
- **Z.3** Parity comes from DOM position among all siblings (question 4). A windowed collection starts its drawn window at an even index and draws no leading spacer as a sibling of the rows. This is handed to plan 051.
- **Z.4** `alternate` is exempt from the `/conformance/react` styled-state fixture requirement. The library's own suite reaches it by drawing two siblings of the kind.
- **Z.5** `alternate` is valid on any kind. It adds no completeness rule.

### Classification
`alternate` state: **added**. §6.4's exclusion list drops `:nth-child`.

---

## 8. K — Named keyframe motions (LF-51, Task 7)

### Wire form
```json
{ "motions": { "working": {
    "keyframes": [{ "at": 0, "opacity": 0.4 }, { "at": 100, "opacity": 1 }],
    "duration": "duration.slow", "easing": "easing.standard", "iterations": "infinite" } },
  "recipes": { "progress.default.indicator.pending": { "animation": "working" } } }
```

### Rules
- **K.1** `motions`: at most 16, keyed by names matching `^[a-z][a-zA-Z0-9]{0,31}$`. A motion has 2 to 8 keyframes with strictly increasing `at` from 0 to 100. The first keyframe is at 0 and the last at 100. Each keyframe may set `opacity` (0–1), `translateX` and `translateY` (signed dimension, the `translateY` recipe schema, `src/formats/design-system.ts:140`), `scale` (0–4) and `rotate` (−360 to 360, in degrees). Any other field is `invalid-document`, so no colour or layout property is possible.
- **K.2** `duration` and `easing` take the same forms as `transitionDuration` and `transitionTiming`. `iterations` is an integer from 1 to 16, or `"infinite"`.
- **K.3** Recipe property `animation` names a motion. It is valid in any slot and state. An undeclared name is `unknown-name` at `/recipes/<key>/animation`. `extends` merges motions by name, and the child wins.
- **K.4** A resolved root `rest` recipe that sets both `animation` and a `motion` other than `none` is `invalid-document`: both would drive `opacity` and `translate`.
- **K.5** Projection: one `@keyframes` rule per used motion, sorted by name, named `lf_k_<digest>_<i>`. `<digest>` is a short hash of `id@version` and `<i>` is the motion's sorted index, so `@keyframes` names (which are document-global) never collide between two loaded systems and never contain author text. The recipe projects `animation:<name> <duration> cubic-bezier(…) <iterations|infinite>`. An unused motion emits nothing.
- **K.6** Reduced motion: when any motion is used, the design-system sheet adds `@media (prefers-reduced-motion:reduce){:where([data-lf-ds=<id>]) *{animation:none !important}}`. **Amends Task 7:** the base sheet stays unchanged, so systems without motions keep their bytes (rule 5).
- **K.7** The four `motion` presets keep their meaning and bytes.

### Classification
`motions`, `animation`: **added**. §6.4's exclusion list drops "keyframes".

---

## 9. X — Compound overlays (LF-51, Task 8)

### Wire form
`<kind>.<axis>:<value>+<axis>:<value>[+<axis>:<value>].<slot>.<state>`, for example `button.emphasis:ghost+intent:critical.root.hover`.

### Rules
- **X.1** 2 or 3 parts, each naming a declared axis and one of its values, with no axis repeated and axes in the definition's declared order. Otherwise it is `invalid-document` at `/recipes/<key>` (`unknown-name` for an undeclared axis or value, matching single-axis keys). The key is parsed by an anchored grammar in `src/formats/axes.ts`.
- **X.2** A compound overlay applies to every variant key whose axis values include all of its parts.
- **X.3** Cascade: (1) `*` rest, (2) variant rest, (3) single-axis rest overlays in declared order, **(3c) compound rest overlays, two-part before three-part, then by declared axis order of the parts**, (4) `*` state, (5) variant state, (6) single-axis state overlays, **(6c) compound state overlays, same order**.
- **X.4** Compound overlays are optional. They add no completeness rule, no class and no combination. A system without them resolves and projects byte-identical output.
- **X.5** A compound overlay may carry `roles`. Its map merges after the single-axis maps of the same layer, under the existing alias rules.
- **X.6** `RecipeKey`'s template-literal type gains the form.

### Classification
Compound overlay keys: **added**. The spec §6.2 sentence "compound rules … are not offered" is replaced, and §6.4's exclusion list drops "compound variants".

---

## 10. I — Icon sets (LF-51, G26, Task 9)

### Wire form
- Vocabulary: `icons`, 1 to 1,024 unique names matching `^[a-zA-Z0-9][a-zA-Z0-9._-]*$`, each at most 128 characters (the starter's current `icon.name` pattern).
- Schema language: `{ "type": "string", "maxLength": n, "icon": true }`, and `str({ icon: true })` in the SDK, added as `url` was.

### Rules
- **I.1** `icon: true` is allowed only in catalog definition props. Anywhere else it is `invalid-document`. It cannot be combined with `enum`, `pattern` or `url`.
- **I.2** A catalog whose definitions use the form without declaring `vocabulary.icons` is `invalid-document` at the prop's pointer.
- **I.3** A tree value outside the set is `invalid-prop` at the prop. `expected` names up to three nearest declared names by edit distance, or "a declared icon name" when none is near.
- **I.4** The form compiles to one `Set` per vocabulary. Validation is one lookup, with no pattern run.
- **I.5** `generate` narrows the prop to a union of the names. The element and template schemas emit an `enum`. The digest lists the names within its budget, and over budget it gives the count and the first names.
- **I.6** `classifyCatalogChange`: adding a name is **minor** and removing one is **major**. Adding the form to an existing prop is **major**.
- **I.7** Starter: `starter.ui@2` declares its eleven glyph names. `icon.name`, `button.icon` and `menuItem.icon` use the form, so `implementationsV2` never reaches the `◇` fallback (`packages/starter/src/implementations.tsx:98`). `starter.ui@1` is unchanged. The migration heading tells an app that drew its own names through the starter to declare them in its own catalog built from `@2`.
- **I.8** The library ships no icons and no registry.

### Classification
`vocabulary.icons` and the `icon` keyword: **added**. The starter on `@2`: **changed** (a new catalog major).

---

## 11. O — Overlay helpers (LF-50, Task 10)

### API
```ts
import { openOverlay } from "@arnilo/liveframe/dom";
const overlay = openOverlay(content, {
  modal: true,                 // focus trap, scroll lock, inert background
  restoreFocus: trigger,       // HTMLElement to return to; default: the focused element at open
  initialFocus?: element,      // default: first [autofocus], else first tabbable, else content (tabindex -1)
  dismiss?: { escape?: boolean; outsidePress?: boolean }, // both default true
  onDismiss: () => emit("onClose"),
});
await overlay.close(); // resolves after exit animations; the caller then removes `content`
```

### Rules
- **O.1** Root lookup is `content.getRootNode()` for event listeners and `activeElement`, so the helper works in a shadow root (plan 052). It never reads `ownerDocument.activeElement` directly.
- **O.2** Stack: one stack per root node (`WeakMap`). Escape and outside press dismiss only the top overlay. Dismissal calls `onDismiss` and never emits or closes on its own (law 4).
- **O.3** Focus trap (modal): Tab and Shift+Tab cycle among candidates from `tabbableNow` (`src/dom/focus.ts:25-35`). There is no second tabbable query.
- **O.4** Restore: at open, the helper takes a `focusSnapshot` around `restoreFocus`. On close it focuses `restoreFocus` if still connected, else the nearest surviving neighbour through `restoreFocus(snapshot, wrapper)` (`src/dom/focus.ts:84-107`).
- **O.5** Scroll lock (modal): `overflow: hidden` on the root's document element, written through CSSOM (`style.overflow`), never through a `style` attribute. It is reference-counted per document, and the previous inline value is restored when the last lock goes.
- **O.6** Inert (modal): `inert` is set on the portal's siblings and on the portal's other children, except `[data-lf-live]` (A.4). It is reference-counted per element, and an element that was already inert stays inert. The cost is proportional to the sibling count, never to the page.
- **O.7** Exit: `close()` marks `content` with `data-lf-exiting`, waits one frame, then awaits `finished` for `content.getAnimations({ subtree: true })`. Animations with infinite iterations are excluded, because they would never finish. Under `prefers-reduced-motion: reduce` it resolves at once. Cleanup (trap, lock, inert, listeners, focus restore) always runs, including when the surface unmounts with an overlay open. The adapters call a `disposeOverlays(root)` on unmount.
- **O.8** **Amends Task 10's reasoning on native `<dialog>`:** a top-layer element keeps its DOM ancestors, so it does not lose the surface's theme or design-system scope, and `overlay_keeps_surface_scope` checks DOM ancestry. Native `showModal()` alone is still not enough. It gives no scroll lock, no exit wait, no outside-press dismissal, no stack across non-dialog overlays, and no restore to a surviving neighbour, and it inerts the whole document. The helper works on any element. An implementation may put a `<dialog>` inside `content`, but the helper does not call `showModal()`.
- **O.9** It imports nothing from React and evaluates no tree data (law 1).

### Classification
`openOverlay`, `OverlayOptions`, `OverlayHandle`: **added** to `/dom`.

---

## 12. A — Announcements (LF-50, Task 11)

### Rules
- **A.1** `NodeContext` gains `announce(message: string, options?: { priority?: "polite" | "assertive" })`. A message has at most 256 code points. A longer or empty message throws `RendererError`, like an invalid `emit` value.
- **A.2** The queue lives in the surface core and holds at most 8 messages. When it is full the oldest is dropped, and `SurfaceEvent` `{ type: "announcement-dropped", nodeId, reason: "queue-full" }` is raised, with no message text (events carry no user data).
- **A.3** Each adapter draws one visually hidden region pair, `aria-live="polite"` and `aria-live="assertive"`, each `[data-lf-live]` with `aria-atomic="true"`. Messages are written as `textContent` in order. The region is cleared and the next message written after a fixed gap (proposal: 150 ms through `SurfaceCoreOptions.timers`), so a repeated message is spoken again.
- **A.4** **Amends Task 11:** the regions are the first children of the **portal**, not of the wrapper. A modal overlay inerts the wrapper (O.6), and inert content is hidden from assistive technology, so a region inside the wrapper would go silent exactly while a dialog is open. The helper exempts `[data-lf-live]`.
- **A.5** **Amends Task 11's server criterion:** the server draws no portal, so it draws no regions. Regions are created when the portal mounts. Messages queued before that, or before the first frame after insertion, wait, because a live region must exist before its text changes.
- **A.6** The library ships no toast. Without a mounted portal, `announce` queues, and server rendering never speaks.

### Classification
`NodeContext.announce`, the `announcement-dropped` event: **added**.

## 13. P — Overlay responsive values follow the surface (LF-50, Task 11)

### Rules
- **P.1** The portal no longer takes `lf_container`. `surfaceAttributes` gains a `portal` variant of its class, or the adapters drop the class on the portal, whichever Task 11 finds simpler. `@container lf` rules then never match portal content through the portal.
- **P.2** For a responsive tree, the adapter observes the wrapper with one `ResizeObserver`. It compares the observed `inlineSize` with the design system's breakpoint widths, in the same order and units as `breakpoints()` (`src/css/design-system.ts:288-304`), and writes the matched names, space-separated, to `data-lf-bp` on the portal. It writes only when the set changes.
- **P.3** The projection repeats each non-base responsive block for the portal: `:where([data-lf-ds=<id>][data-lf-portal][data-lf-bp~=<name>]) .lf_r_<prop>{<the same chain>}`, ordered by breakpoint width after the `@container` blocks.
- **P.4** Inside the portal, a descendant of a nested `container` node (Q.1) keeps `@container` resolution. Each portal rule's selector ends `:not(:where(.lf_query *))`. The limit, stated in §6.4: inside the portal, below a node whose responsive `container` is `none` at the current width, responsive values draw their base value.
- **P.5** `ResizeObserver` delivers observations before paint in the frame they are gathered, so portal content drawn in the same frame paints once, with the right values.
- **P.6** The portal's fixed, viewport-sized box is unchanged, so overlay positioning is unaffected.
- **P.7** Measured cost: today the responsive layer on a two-breakpoint system is 26,871 bytes. Base, `sm` and `md` blocks are 11,212, 6,812 and 8,827 bytes, about 655 bytes per prop over 41 props. The portal copy of the `sm` and `md` blocks on the starter sheet (205,811 bytes, 10,163 gzip) adds **18,463 bytes raw and 1,902 gzip**. The 8 new style props of Tasks 2–4 add about 5.2 KB raw to every two-breakpoint sheet, and about 3 KB more once the portal copy exists.

### Classification
Overlay responsive values: **changed** (behaviour-only). Migration heading, CHANGELOG line and the regression test `overlay_responsive_values_follow_the_surface`.

---

## 14. Performance budgets (every task)

| Measure | Today (2026-12-01, `f8226cc`) | Budget |
| --- | --- | --- |
| Starter design-system sheet (`starter.ui@2`) | 205,811 B / 10,163 B gzip | ≤ +6 KB raw for Tasks 2–4. Task 11's portal copy is recorded separately (≤ +24 KB raw / +2.5 KB gzip including the new props). Byte-identical for a system using none of the additions, except L.3 and P.1–P.3 |
| Certified / rack sheets | 152,457 B / 164,425 B | Same rules as the starter |
| `bench/css.bench.ts` `styleDeclarations` and sheet rows | as recorded by the bench | no regression beyond its stated budget |
| `bench/validator.bench.ts` | ≤ 1.5 µs per node | held. Icon check is one `Set` lookup |
| `bench/motion.bench.ts` | existing motion budget | a new row with an infinite motion on 70 rows stays within it |
| `bench/dom.bench.ts` | n/a | a new open/close row for `openOverlay` |
| Warm switch | ≤ 16.67 ms | a density switch is held to it |

## 15. Security (laws 1–4) and the test that holds each item

| Item | Law | How it holds | Injection or rejection test |
| --- | --- | --- | --- |
| L, G, Q | 3, 2 | Enums, declared names and bounded integers. No text from the tree reaches CSS except identifiers matched by anchored patterns. The validator re-checks the output tree | `overflow_rejects_values_outside_the_enum`, `layer_rejects_an_undeclared_name`, `place_area_rejects_a_name_outside_the_pattern` |
| D | 3 | Overlays use the `values` literal schemas and `checkRecipe`. Colours stay roles | `density_overlay_rejects_a_value_of_the_wrong_kind` |
| R.1 | A literal colour or CSS text in a stop is `colour-outside-theme` at the stop (as for `backgroundColor`, `shadow` and colour extensions), not `invalid-document`; a stop may also be `none`. Raw gradient strings, a bad `type`, out-of-range numbers and unordered stops stay `invalid-document`. | One error kind for every colour that is not a theme role (Task 6). |
| Z | 3 | A fixed selector. No author selector text | covered by the state-table tests |
| K | 3, 1 | Closed keyframe fields, generated names, bounded numbers | `motion_name_and_values_never_reach_css_as_text` |
| X | 3 | Ordinary recipes under `checkRecipe`. Anchored key grammar | `compound_overlay_with_an_undeclared_value_or_misordered_axes_is_rejected` |
| I | 2 | A closed set checked before render | `unknown_icon_name_fails_validation` |
| O | 1, 4 | Library code an app primitive calls. Dismissal calls the implementation's callback and never emits | `escape_dismisses_only_the_top_overlay` |
| A | 4, 2 | Bounded text written as `textContent`. Not an intent, and it reaches no host | `announcement_text_is_never_parsed_as_markup` |

No helper gives a widget authority (law 4) or runs widget code in the browser (law 1).

## 16. Amendments to Tasks 2–11 if this design is approved

1. **Task 2:** `overflow` is `visible | clip` (L.4). `layer` projects its 1-based position, and a catalog with `layers` isolates the surface (L.3, base sheet changes only for such catalogs). Add `isolation_applies_only_when_layers_are_declared`.
2. **Task 3:** the byte test uses `basis: 80` (G.4). `basis` excludes `fit` (G.3). `placeArea` rejects `auto`, `span` and CSS-wide keywords (G.1).
3. **Task 4:** `container` is a `none | inline` mapping, not the `lf_container` class (Q.2). Density overlays carry `values` and `recipes` (D.1–D.2). The adapter checks the name (D.5).
4. **Task 5:** one starter design system. The pinned cell uses the `surface` style prop (T.2). `tableCell` gains `surface`.
5. **Task 6:** `alternate` is a root-evaluated `:nth-child(even)` state after `rest` (Z.1–Z.4). The windowing rule (Z.3) goes to plan 051.
6. **Task 7:** the reduced-motion rule is emitted in the design-system sheet only when used (K.6). `animation` together with a preset `motion` on a root rest recipe is rejected (K.4). Add `animation_with_preset_motion_on_root_rest_is_rejected`.
7. **Task 8:** runs. Cascade per X.3, `roles` allowed per X.5.
8. **Task 9:** the `icon` keyword is restricted to definition props (I.1). Change classification per I.6. `button.icon` and `menuItem.icon` also use it on `@2`.
9. **Task 10:** the native-dialog option text is corrected (O.8). Exit waits exclude infinite animations (O.7). `[data-lf-live]` is never inerted (O.6).
10. **Task 11:** live regions go in the portal and are not server-drawn (A.4–A.5). The portal drops `lf_container` (P.1). Portal rules exclude nested containers (P.4).

## 17. Spec sections to update (in the task that delivers each item)

§5 (`icon` keyword: Task 9), §6.2 (gradient, `alternate`, motions, compound overlays, density overlays: Tasks 4, 6, 7, 8), §6.3 (new rows: Tasks 2–4), §6.4 (exclusion list: `:nth-child` Task 6, "keyframes" Task 7, "compound variants" Task 8; portal breakpoints Task 11; `layers` isolation Task 2), §6.5 (`layers`, `densities`, `icons`: Tasks 2, 4, 9), §10 (icon rejection: Task 9), §11 (density prop, `announce`, overlay helper, portal width: Tasks 4, 10, 11), §13 (conformance cases: Tasks 10, 11).

## 18. How the measurements were taken

Two scratch scripts (not committed) were run with `bun --conditions liveframe:source`:
- one calls `designSystemCss` on `src/__tests__/fixtures/proof/{certified,rack}.design-system.json` with the proof catalog, and on the starter `designSystem` with `catalog` and `catalogV2`, and prints total bytes;
- one calls `responsiveRules(':where([data-lf-ds="starter@1.0.0"])', [{ name: "bp.sm", value: "384px" }, { name: "bp.md", value: "768px" }])`, splits it at `@container`, and builds the portal copy by replacing each block's prelude with `:where([data-lf-ds="starter@1.0.0"][data-lf-portal][data-lf-bp~=…])`. It then compares `Bun.gzipSync` sizes of the sheet with and without the copy.

Task 11 re-measures with the real projection.

## 19. As shipped (recorded by Task 13)

Tasks 2–12 followed this design except where listed here. Each departure is explained in its task's notes in the plan.

| Rule | Shipped | Why |
| --- | --- | --- |
| L.6 | The TS types and the digest narrow `layer`. The element and template schemas emit no `enum` for it. | Those schemas give no style prop a value schema (`{}` or `expr`), so one `enum` would be an exception; the validator still refuses an undeclared name (Task 2). |
| R.1 | A literal colour or CSS text in a stop is `colour-outside-theme` at the stop, as for `backgroundColor`, `shadow` and colour extensions, not `invalid-document`. A stop may also be `none`. Raw gradient strings, a bad `type`, out-of-range numbers and unordered stops stay `invalid-document`. | One error kind for every colour that is not a theme role (Task 6). |
| O API | No `portal` option. The helper takes the portal from `content.parentElement` and the wrapper from the portal's previous sibling. `content` is the whole layer, backdrop included. | Both adapters draw the portal right after the wrapper, and the exit wait must cover the backdrop's animation (Task 10). |
| O.4 | Focus returns in a microtask after the closing commit, through `focusNearest` (the candidate loop of `restoreFocus`, now exported inside `src/dom/focus.ts`), and success is checked with `:focus`, not `document.activeElement`. | The commit that closes an overlay may also remove its opener, and `:focus` holds under a shadow root (Task 10). |
| A.3 | The regions carry `data-live-announcer="true"`. | React Aria's `ariaHideOutside` hides everything outside its modal except elements with that attribute; without it the regions went silent under the starter's dialogs (Task 11). |
| P.2 | `designSystemCss` declares each breakpoint width as `--lf-v-<name>` on the scope, and the observer reads it from the wrapper's computed style, converting `rem` with the root font size. | The adapter holds only the design system's id, not its values (Task 11). |
| P.3 | Each breakpoint's portal copy is one nested block, `:where([data-lf-ds=…][data-lf-portal][data-lf-bp~="<name>"]) :not(:where(.lf_query *)){&.lf_r_<prop>{…}…}`. CSS nesting (inside the Baseline 2024 floor) is named in spec §6.4. | The per-rule form cost 29.6 KB raw against the 24 KB budget; `&` and `:where` add no specificity (Task 11). |
| §14 | The starter sheet grew 205,811 → 226,013 B (+1,088 B gzip), inside both budgets. | Measured in the impact analysis. |
| Task 12 | Nothing shipped. The owner chose to build the atomic-class route against the "not now" recommendation, so the build is a backlog entry for a later plan. | `plans/evidence/048-strict-csp-evaluation.md` |

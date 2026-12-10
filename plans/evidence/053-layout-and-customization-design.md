# 053 Layout and customization design: slot kinds, nested surfaces, links, revisions, overrides and the package change classifier

Design for plan 053 Task 1 (`0.5.0`, 2026-12-10). It answers the seven open points of Task 1, fixes the shapes of Tasks 2–9, records the spec §14 change in exact words, and corrects the plan's citations against the tree at `74a2e2f` (after plans 049 Tasks 1–11h, 050, 051 and 052). Rules are numbered per item (`S.*` slot kind, `F.*` filling slots, `I.*` isolation, `L.*` links, `R.*` revisions and history, `O.*` overrides and the diff, `C.*` the classifier, `B.*` rebase), so the tasks can cite them.

Every stored-record addition is an optional field on a `/1` format, and every `Store` addition is an optional method. A `/1` placement that is valid in 0.4.1 stays valid and keeps its meaning (plan 043's stability rule). A 0.4.x validator rejects a record that uses an addition (`obj()` closes the shape), so stored records fail closed on a downgrade. The default CSS projection is byte-identical; nested isolation is opt-in. Extends `docs/spec.md` §3, §4, §5, §6.4, §7.3, §7.4, §7.7, §9, §10, §11, §13 and §14. One §14 non-goal ("layout shells") is lifted in part (§3 below).

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | How does a catalog mark a slot kind? | **A definition flag `slot: true`.** The kind has `children: "none"`, `events: {}`, and props that are exactly `{ name }`: a required string with `minLength` ≥ 1 and `maxLength` ≤ 128. At most one slot kind per catalog. Names are unique in one tree. A tree has at most 32 slot nodes. | Kind names are the app's (spec §15), so a reserved name `slot` is out. A flag is how `draggable` and `viewState` were added. "Exactly `{ name }`" is the "a name and nothing else" rule in one place. `minLength: 1` keeps every name a legal placement `slot` (`^.+$`, `src/formats/records.ts:7`). The flag shares a word with the definition's style `slots` list. That is accepted: a slot node's `name` matches a placement's `slot`, which is the meaning that matters to a host. |
| 2 | Who fills a slot, and how are a layout placement and the placements in its slots told apart? | **The app, in a `fill({ name })` callback. The slot node's `name` is local to the layout. The app maps it to the placement `slot` strings it lists, for example `home/main`. No `parent` field. A placement gains an optional `order` (integer, 0 to 2,147,483,647), and a host draws one slot's placements by `(order ?? 0, id)`.** | A name local to the layout lets two layouts both say `main`. A second layout package with the same names in another arrangement then rearranges the page with only a placement write. A `parent` field would put page structure into the record format, and the library would then own which placements exist, which is the host's (spec §3). LF-52 says a slot has "no order". But Task 7 overrides and diffs `order`, and two placements in one slot need a stable order that is not their id. **Amends Task 4** (it adds `order`). |
| 3 | Isolation: `@scope` or a selector form on the Baseline 2024 floor? Default or opt-in? | **`@scope (<surface root>) to ([data-lf-ds])` around every descendant rule of the base and design-system sheets, behind an opt-in `nested: true` option on `baseCss` and `designSystemCss`. Default output is byte-identical. The nested output needs Baseline 2025 (`@scope`). The theme sheet does not change.** | See §4. No Baseline 2024 selector can say "the nearest surface root": the `:not()` form gets the same-design-system case wrong, and a fixed form breaks on A > B > A nesting. `@scope` became Baseline on 2025-12-09 (Firefox 146; plan 052 question 5). An opt-in keeps every host that does not nest on the 2024 floor. All three engines the suites run support it: Chromium 156, Firefox 157 and the current WebKit build at Playwright 1.64.1. Theme rules match only the scope element, and a theme must set every role (`src/formats/theme.ts:85-95`), so theme rules cannot leak. **Amends Task 3** (theme sheet unchanged; no per-surface variable reset needed, see I.6). |
| 4 | Links: binding form, source scope, value when the source has none, who reads the store | **`bind: { <params key>: { placement, state, default? } }` beside `params`. The source state is read in the reader's scope. When no state is stored, or the path yields nothing, the value is `default`. Without a `default`, the key is left out and the params schema decides. A missing source placement reads as "no state". `loadPlacement` reads the store with one `getState` per distinct source.** | Reading only state costs one read per source. A `not-found` for a missing source placement would need a `getPlacement` per source on every load. A deleted placement already has no state (its state is removed with it), so "no state" is the true answer. A dangling link shows up in `rebasePlacement` and in the host's own listing. **Amends Task 5** (drops `not-found` at `/bind/<key>/placement`; uses the params check's real error kind, `invalid-prop`). |
| 5 | Revisions: who assigns, what `putPlacementIf` compares, history on delete, page bound | **The caller assigns. `putPlacementIf(next, expected)` compares the stored `revision` (absent reads as 0; `expected: undefined` matches only "no placement stored"). `next.revision` must be `(expected ?? 0) + 1`. History holds each record that a `putPlacementIf` replaced, newest first. `putPlacement` adds no history. `deletePlacement` removes the history. `placementHistory` returns a `Page<Placement>`. `limit` is 1–100, default 100.** | A caller-assigned revision lets the caller validate the exact record it writes, and every store numbers the same way. Only the conditional write keeps revisions strictly decreasing in history, so "out of order" is detectable. Deleting the history with the placement matches how state and claims are deleted (spec §7.4). A host that needs an audit trail past deletion keeps its own (spec §14, no storage backend). |
| 6 | Overrides: record, settable fields, params merge | **`{ placementId, scope, revision, set }`, with `set` ⊆ `{ params, widget, slot, order, hidden }` and `scope` a non-empty string of at most 128 code points. `params` merges by top-level key replacement. The placement gains an optional `hidden: boolean`.** | Top-level replacement has no array or `null` rules that another language must copy. The cost: an override cannot remove a params key, only replace it. An RFC 7396 merge patch would add deletion and nested merge, and each nested rule then needs vectors. `hidden` in `set` needs a placement field to merge into. An empty scope would be a second base. **Amends Task 7.** |
| 7 | Classifier: report shape, and what "a `confirm` or `irreversible` escalation" means | **A three-part report (C.2). An escalation is an added action whose capabilities entry sets `confirm` or `irreversible`. Both flags live in the one capabilities document (`src/formats/capabilities.ts:25-28`), so an action that both packages request always has the same flags. A flag changed in the capabilities document is the host's own change and is not reported.** | One capabilities document is what the request names. Comparing two would mix the host's change with the package's. |
| 8 | Error kinds the plan names that do not exist | **`unknown-kind` → `unknown-component`. `invalid-params` → `invalid-prop` (the kind the params schema check emits). `undeclared-source` → `unknown-name` at `/manifest/sources/<alias>/source`, as `verifyPackage` reports it (`src/formats/manifest.ts:284`).** | `LiveframeError["kind"]` (`src/errors.ts:4-31`) has none of the three. No new kind is added. **Amends Tasks 2, 5 and 8.** |
| 9 | Does the classifier say whether `migrateState` "covers" a breaking state change? | **No. It reports `migrateState: "declared" \| "absent"` next to a breaking `state` level.** | Whether a mapping recovers a given stored state is known only by running it on that state. A claim of coverage would be wrong for some stored values. **Amends Task 8** (test renamed). |
| 10 | Library exports (`exports`): content or contract? | **Contract.** An export removed is `breaking`; an export added is `compatible`. | A dependent package pins a library and imports its exports (spec §7.3). Removing one breaks the dependent. The plan's list left it out. **Amends Task 8.** |

---

## 1. Tree facts the shapes rest on

From the re-check of 2026-12-10 against `74a2e2f`. Each plan citation that moved is listed in §11 and corrected in the plan.

- **Placement record.** `placementFields` `src/formats/records.ts:11`, type `:12`, `placementSchema` `:20-24`, `validatePlacement` `:32-36`. `name` (1–128, `^.+$`) `:7`; the hash form `:10`.
- **Store.** `Store` `src/store/index.ts:15-76`. `memoryStore`: `putPlacement` `src/store/memory.ts:79`, `deletePlacement` `:85`, `putStateIf` `:104-115`. `fileStore`: the single-writer note `src/store/fs/index.ts:138`, `putPlacement` `:235`, `deletePlacement` `:237`, `putStateIf` `:277`.
- **Load.** `verifyPlacementInputs` `src/store/load.ts:167-192` (the params check `:175`); `loadPlacements` `:236-271`; `loadPlacement` `:274-282`; `check` `:285-348`; `validScope` `:222-229`.
- **Host.** `dependents` `src/host/dependents.ts:12-28`; `renderPlacement` `src/host/render.ts:323`, `renderPlacements` `:358`; `renderKey` `src/pack/hash.ts:483` (it keys on the loaded `params`, so resolved bound params change the key with no new code).
- **Catalog.** `definitionFields` `src/formats/catalog.ts:46-70`; `Definition` `:80-122`; `checkDefinitionReferences` `:349-371`; `checkParents` `:374-385`; `checkEvents` `:388-410`; `validateCatalog` `:451-488`; `compareSchemas` `:577-596`; `compareDefinition` `:637-671`; `classifyCatalogChange` `:775-799`.
- **Manifest.** The binding path pattern `src/formats/manifest.ts:34-37`; `dependency` `:39-43`; fields `:47-70` (`navigate` `:68`, `urlState` `:69`, `exports` `:66`); undeclared source `:284`.
- **Capabilities.** `actionFields` with `confirm` and `irreversible` `src/formats/capabilities.ts:25-28`; `sourceFields` `:29`.
- **Pack.** `checkPackages` `src/pack/check.ts:58-80`.
- **Validator.** `checkFocus` is called at `src/validate/tree.ts:157`; the walk's totals `:169-178`.
- **CSS.** `baseCss` `src/css/base.ts:6-56` (root resets `:38`, descendant rules `:39-40`, `:49-53`); `designSystemCss` `src/css/design-system.ts:600-673` (`dsAttr` `:606`, root variables `:641`); `motionRules` `:478-502`; `tokenVariables` `:116-128` (one variable per vocabulary value); the theme rule `src/css/theme.ts:109` (root only). The pinned test `nested_surfaces_are_a_recorded_limitation` `src/__tests__/css-scope-browser.test.ts:221-233`.
- **Adapters.** `ImplementationProps` `src/react/implement.ts:17-59`; `DomNode` `src/dom/implement.ts:10-64`; the React portal `src/react/renderer.tsx:469` (rendered inside the surface's own output, so a nested surface's portal sits inside the outer surface's DOM).
- **Errors.** `LiveframeError["kind"]` `src/errors.ts:4-31`.
- **Docs.** Spec §3 rule 1 `docs/spec.md:65`; §6.4 rule 3 "Surfaces do not nest" `:514`; the platform floor `:606`; isolation limits `:610`; §7.4 `:963-1049`, placement row `:978`, compare-and-set `:1013`, state scopes `:1041`; §7.7 `:1259-1319`; §14 `:2126-2146`. `docs/model.md:18`; `docs/packages.md:180-185` (rollback). `plans/liveframe-evaluation.md:148-153` (Tier B item 5) and `:173-178` (Tier C item 9); `plans/backlog.md:171-178`.

---

## 2. S — Slot kinds (LF-52, Task 2)

- **S.1** A definition may set `slot: true`. The definition must then have `children: "none"` and `events: {}`. Its `props` must be exactly `{ type: "object", properties: { name: <string form> }, required: ["name"], additionalProperties: false }`, and the string form must have `minLength` ≥ 1 and `maxLength` ≤ 128. It may have `enum`. It may not set `refProps`, `viewState` or `draggable`. It may set `parents`, `styleProps`, `slots`, `variants` and `a11y` as any kind does. Each violation is `invalid-document` at the definition's pointer for that field.
- **S.2** A second definition with `slot: true` is `invalid-document` at `/definitions/<i>/slot`.
- **S.3** Tree rule, compiled only for a catalog that has a slot kind, run in the walk beside `checkFocus`: a second slot node with an equal `name` is `invalid-prop` at that node's `/props/name`. A 33rd slot node is `limit-exceeded` at that node. A slot node under a `when`-gated subtree counts.
- **S.4** `slotNames(tree, catalog): readonly string[]`, root export, takes a tree the validator accepted and returns the names in document order (pre-order, children in order).
- **S.5** Element JSON (`renderElements`, `streamElements`) rejects a slot kind as `unknown-component`: an ephemeral surface has no placements.
- **S.6** `classifyCatalogChange`: adding a slot kind is `minor`; removing one, or flipping `slot` on a kind, is `major`.

## 3. F — Filling slots (LF-52, Task 4)

- **F.1** `<Surface fill>` and `/dom` `mount(..., { fill })` take `fill(slot: { name: string }) => ReactNode` (React) or `=> Node | null` (DOM). The slot kind's implementation receives it as `fill` and draws `fill?.({ name: props.name })`. Without a filler, the implementation draws its empty box.
- **F.2** The app writes each nested surface itself: `<Surface>` (or `mount`) with that placement's own `Served`, validator and `onIntent`. The library adds no layout component and no per-slot transport (spec §7.7 rule 1).
- **F.3** Optional placement field `order`: an integer from 0 to 2,147,483,647. A host draws one slot's placements sorted by `(order ?? 0, id)`. `listPlacements` keeps sorting by id: the order is the host's to apply.
- **F.4** A slot node's id is a key-path id. When a new layout moves a slot node to another path, React and `/dom` remount the nested surfaces under it. Widget state (stored) survives; renderer-local state does not. `docs/renderer.md` says so.
- **F.5** `<Preview>` draws a slot node with no filler, labelled with its name.

## 4. I — Isolation of nested surfaces (LF-52, Task 3)

### Why `@scope`, and why opt-in

Today every descendant rule is `:where(<scope attr>) <selector>`. A nested surface's element matches the outer surface's rules through the outer root. The inner system's rules win only where they set the same property later in source order, and every property the inner system leaves unset leaks in (the pinned test: Rack's backdrop filter reaches a Certified backdrop).

The CSS selectors on the Baseline 2024 floor have no "nearest surface root". The candidates:

| Form | Same design system nested | A > B nested | A > B > A nested | Floor |
| --- | --- | --- | --- | --- |
| Today's `:where(S) C` | correct | leaks | leaks | 2024 |
| `S C:not(:where(S [data-lf-ds] C))` | **wrong** (inner unstyled) | correct | correct | 2024 |
| `S C:not(:where(S [data-lf-ds]:not(S) C))` | correct | correct | **wrong** | 2024 |
| `@scope (S) to ([data-lf-ds]) { C }` | correct | correct | correct | **2025** |
| Shadow root per nested surface (`/dom` `isolation: "shadow"`, plan 052) | correct | correct | correct | 2024, `/dom` only |

`@scope` is the only light-DOM form that is right at every depth. It is Baseline 2025 (Firefox 146, 2025-12-09). Raising the floor for every host would drop older browsers for hosts that never nest. So the nested projection is opt-in, and a host that draws a slot kind turns it on. A host that must stay on the 2024 floor can still isolate a nested surface by mounting it with `/dom`'s shadow mode in the slot. The docs name that route; the library adds nothing for it.

### Rules

- **I.1** `baseCss(catalog, { nested: true })` and `designSystemCss(system, { catalog, registry, nested: true })`. Without `nested`, both return today's bytes (a test pins it). `themeCss` takes no option.
- **I.2** With `nested`, each **descendant** rule `:where(<root>) <selector>{…}` becomes `@scope (<root>) to ([data-lf-ds]){<selector>{…}}`. `<root>` is the rule's current scope prelude unchanged: `[data-lf-ds=…]`, `[data-lf-ds=…][data-lf-density=…]`, `[data-lf-ds=…][data-lf-motion]`, `[data-lf-ds=…][data-lf-transparency=reduced]`, `[data-lf-ds=…][data-lf-portal][data-lf-bp~=…]`, and the base sheet's `[data-lf-ds]`, `[data-lf-transparency=reduced]` and `[data-lf-ds][data-lf-switching]`. Rules inside `@media`, `@container` and `@starting-style` blocks are wrapped the same way, inside their block. One builder in `src/css/` does it for both sheets.
- **I.3** **Root rules stay unscoped**: the reset `:where([data-lf-ds]){--lf-alpha:initial;…}`, the surface typography and container rules, the design system's variable block, the density variable blocks and the theme rule. Each matches only the scope element, so none can reach a nested surface. Wrapping them would need `:scope`, which adds (0,1,0) and changes the cascade.
- **I.4** Specificity is unchanged: a scoped style rule with no `:scope` or `&` is matched as if prefixed by `:where(:scope)`, which adds nothing. Scoping proximity ranks after specificity and before order of appearance (MDN `@scope`, "How @scope conflicts are resolved"). Within one sheet every rule for an element has the same root, so the state order by source order holds. Against an unscoped host rule of equal specificity, a scoped rule now wins regardless of order. This is the one cascade change a host that opts in sees; `docs/styling.md` says so.
- **I.5** The limit `[data-lf-ds]` is exclusive: a nested surface's root and everything under it leave the outer scope. The nested root then starts its own scope. This holds for its portal too, because a portal carries the scope attributes (spec §11).
- **I.6** **No new variable reset.** A theme sets every colour and typography role (`src/formats/theme.ts:85-95`), and a design system sets one variable per vocabulary value (`checkDeclaredVocabulary` rejects a missing one with `unknown-name`, `src/formats/design-system.ts:487-501`; `tokenVariables` emits them, `src/css/design-system.ts:116-128`). The nested root therefore sets every `--lf-c-*`, `--lf-t-*` and `--lf-v-*` its own sheets read. `--lf-alpha`, `--lf-motion` and the extension variables are already reset to `initial` on every scope element (`src/css/base.ts:23-38`). A variable that only the outer catalog declares is never read by the inner sheets. The plan's "explicit reset at each surface root" is therefore not needed, and `nested_surface_does_not_inherit_an_unset_variable` stays as the test that proves it. **Amends Task 3.**
- **I.7** State attributes: `data-lf-transparency`, `data-lf-motion`, `data-lf-density`, `data-lf-switching` and `data-lf-bp` sit in the root selector, so the limit stops each of them at a nested root (the `--lf-alpha:1 !important` transparency rule no longer reaches the nested root).
- **I.8** Containers: a nested responsive surface has its own `lf` container (spec §6.4), and a nested non-responsive surface has no `lf_r_*` class to match. No change.
- **I.9** Overlays: a nested surface's portal is drawn inside the outer surface's DOM (`src/react/renderer.tsx:469`). Its own scope attributes make it a limit for the outer scope. The overlays use the top layer (`popover`, `<dialog>`), so containment on the outer surface does not clip them. Task 3's `nested_overlay_keeps_the_nested_scope` checks both.
- **I.10** Spec §6.4 rule 3 becomes: "**Surfaces nest only inside a slot node (§5).** Isolation between a surface and the surfaces nested in it needs the nested projection, which uses `@scope` (Baseline 2025)." The isolation-limits paragraph replaces "There is no `@scope` mode … Nested surfaces are not isolated from each other" with the nested projection's contract and floor.
- **I.11** `src/conformance/design-system.ts` gains a nested-isolation rule, run when the host's catalog has a slot kind.

## 5. L — Links between placements (LF-52, Task 5)

```json
{ "id": "inspector", "slot": "home/inspector", "widget": { "id": "task-inspector", "version": "1.2.0" },
  "params": {}, "bind": { "taskId": { "placement": "queue", "state": "selectedId", "default": null } } }
```

- **L.1** Optional `bind`: 1–16 entries. Each key is a top-level params key (1–128 characters). Each entry is `{ placement: <placement id>, state: <binding path>, default?: <Json> }`, with `state` matching the manifest binding path (`src/formats/manifest.ts:36`). With `bind`, `params` must be an object. A key present in both is `invalid-document` at `/bind/<key>`, and `placement` equal to the record's own `id` is `invalid-document` at `/bind/<key>/placement`. `validatePlacement` runs both checks.
- **L.2** `loadPlacement` reads, in parallel with the package read, one `getState(source, scope)` per distinct source, where `scope` is the reader's. Each value is untrusted (§7.4 rule 1) and goes through `validateState`. The path walks object members only. A stored state that is absent or not JSON, or a path that yields nothing, gives `default` when present. Otherwise the key is left out.
- **L.3** The merged params (stored `params` plus the bound keys) then go through `verifyPlacementInputs` as today. A value that misses the schema is `invalid-prop` at `/params/<key>…`, the params check's own kind and pointer. A required key with no value is the schema's `invalid-prop` at `/params`. A load never falls back to the unbound params.
- **L.4** With an explicit `state` input or a `Store.load` answer, the bound reads are still separate `getState` calls. `Store.load` is not extended.
- **L.5** `linked(placements: readonly { id: string; bind?: Placement["bind"] }[], { placementId })`: the ids of the placements with an entry whose `placement` equals `placementId`, in input order, each once. Pure, from `/host` beside `dependents`.
- **L.6** No cycle exists: a binding reads stored state, and stored state is never derived from params. A reader gets no write path to the source: `setState` and `handleIntent` still address only the reader's own placement.

## 6. R — Revisions and history (LF-55, Task 6)

- **R.1** Optional placement field `revision`: an integer from 1 to 2⁵³−1. Absent reads as 0.
- **R.2** `putPlacementIf?(next: Placement, expected: number | undefined): Promise<boolean>`. The store validates `next` (`invalid-document`, as `putPlacement` does) and requires `next.revision === (expected ?? 0) + 1`, else it rejects with `invalid-document` at `/revision`. Then, atomically within `next.id`, it compares: `undefined` matches only when no placement is stored; a number matches a stored placement whose `revision ?? 0` equals it. On a match it writes and resolves `true`; otherwise it writes nothing and resolves `false`.
- **R.3** `placementHistory?(id, { cursor?, limit? }): Promise<Page<Placement>>`. When a `putPlacementIf` replaces a stored record, a store that implements history keeps the replaced record. Pages are newest first. `limit` is 1–100 (default 100), else `invalid-document` at `/limit`. Cursors follow the listing rules (opaque; a foreign one is `invalid-document` at `/cursor`). `putPlacement` replaces without adding history: it is the unconditional write, outside the revision protocol.
- **R.4** Every history record read back goes through `validatePlacement`. A record whose `id` differs, or whose revision is not strictly below the one before it on the page, is `invalid-document` at `/history/<i>`.
- **R.5** `deletePlacement` removes the placement's history, as it removes its state and claims.
- **R.6** Rollback is `putPlacementIf({ ...earlier, revision: current + 1 }, current)`. No state is read or written.
- **R.7** `fileStore` keeps history at `history/<encoded-id>/<revision>.json`, with the existing name encoding. A 0.4.1 directory has no `history/` and loads unchanged. `docs/compatibility.md` records the addition.
- **R.8** `docs/packages.md:180-185` is rewritten: a rollback names a revision and restores the earlier record as a new one; loading an older widget version may still reset state that no longer fits.

## 7. O — Overrides and the structural diff (LF-55, Task 7)

```json
{ "placementId": "queue", "scope": "org:acme", "revision": 3, "set": { "params": { "columns": ["title", "owner"] }, "order": 2 } }
```

- **O.1** Override record `liveframe` shape: `placementId` (a placement id), `scope` (1–128 code points; `""` is `invalid-document` at `/scope`), `revision` (R.1 range), `set` (an object with at least one of `params` (an object), `widget` (`{ id, version, hash? }`), `slot`, `order`, `hidden`). Any other key in `set` is `invalid-document` at `/set/<key>`.
- **O.2** Optional placement field `hidden: boolean`. A host does not draw a hidden placement. `loadPlacement` ignores the field.
- **O.3** `resolvePlacement(base, overrides, chain): Result<Placement>`. `chain` holds 0–16 distinct scopes, most general first; a repeat is `invalid-document` at `/chain/<i>`. Only overrides with `placementId === base.id` and a scope in `chain` apply, in chain order. A later scope wins per field. For `params`, it wins per top-level key: the base's keys, then each override's keys replace. `id`, `revision` and `bind` always come from the base. The result goes through `validatePlacement`. The same inputs give the same canonical JSON.
- **O.4** `loadPlacement(..., { chain })`: with a chain and a store that has `getOverrides`, it reads the overrides in one call together with the placement's other reads, merges, and then runs the usual checks on the merged record. A merged params value that misses the resolved widget's schema is the load's error. The load never falls back to the base.
- **O.5** Optional `Store.putOverrideIf(override, expected)` (R.2's protocol, keyed by `(placementId, scope)`), `getOverrides(placementId, scopes)` (returns the stored overrides for those scopes), and `deleteOverride(placementId, scope)`. `deletePlacement` removes every override of the placement. `fileStore` keeps them at `overrides/<encoded-id>/<encoded-scope>.json`.
- **O.6** `diffPlacement(a, b): readonly { pointer: string; before?: Json; after?: Json }[]`, sorted by pointer (code unit order). It compares `id`, `slot`, `order`, `hidden`, `widget` (one entry, `/widget`, whole objects with `hash`), each `bind` key (`/bind/<key>`), and `params`: objects are walked member by member to the leaves, and an array or scalar that differs is one entry. `revision` is not compared. Equal placements give `[]`. A missing side is an absent `before` or `after`.
- **O.7** Vectors `conformance/override/*.json` hold `{ base, overrides, chain, resolved }`. Corpus cases `conformance/corpus/placement-override/` hold valid and invalid records.

## 8. C — The package change classifier (LF-56, Task 8)

- **C.1** `classifyPackageChange(prev, next, capabilities): Result<PackageChange>` from `/pack`. Both packages are `WidgetPackage` values the caller verified. A different `manifest.id` or `catalogId` is `invalid-document` at `/manifest/id` or `/manifest/catalogId`. An action `next` requests that the capabilities do not declare is `undeclared-action` at `/manifest/actions/<i>`. A source alias bound to an undeclared source is `unknown-name` at `/manifest/sources/<alias>/source`.
- **C.2** Report:

```ts
type Level = "none" | "compatible" | "breaking";
type PackageChange = {
  privilege: {
    actionsAdded: readonly { name: string; confirm: boolean; irreversible: boolean }[];
    actionsRemoved: readonly string[];
    sourcesAdded: readonly { alias: string; source: string }[];
    sourcesRemoved: readonly { alias: string; source: string }[];
    sourcesRebound: readonly { alias: string; before: string; after: string; paramsChanged: boolean }[];
    navigate: "unchanged" | "added" | "removed";
    dependenciesAdded: readonly { id: string; version: string; hash: string }[];
    dependenciesRemoved: readonly { id: string; version: string; hash: string }[];
    dependenciesRepinned: readonly { id: string; before: { version: string; hash: string }; after: { version: string; hash: string } }[];
  };
  contract: {
    params: { level: Level; reasons: readonly string[] };
    state: { level: Level; reasons: readonly string[]; migrateState: "declared" | "absent" };
    context: { level: Level; reasons: readonly string[] };
    local: { level: Level; reasons: readonly string[] };
    urlState: { added: readonly string[]; removed: readonly string[] };
    exports: { added: readonly string[]; removed: readonly string[] };
  };
  content: { code: boolean; scenarios: boolean; description: boolean; meta: boolean; initialState: boolean; initialLocal: boolean };
};
```

- **C.3** "Breaking" means a value valid under `prev` may be invalid under `next`, through the same comparison `classifyCatalogChange` runs for props (`compareSchemas`, `src/formats/catalog.ts:577-596`, exported internally). `none` means equal canonical JSON. Any other difference is `compatible`. An absent `local` on one side compares as `{}`. A removed `urlState` key or export makes `contract` breaking for that member (C.2 lists them).
- **C.4** Every list is sorted by its first field, by code unit. The report holds names, flags, ids, versions, hashes, levels and reasons, never values from `meta`, scenarios, code or schemas. The same inputs give the same canonical JSON.
- **C.5** A property test generates manifest pairs and checks that each action in `next` but not `prev` is in `actionsAdded`, and each alias in `next` but not `prev` is in `sourcesAdded`.
- **C.6** Corpus cases `conformance/corpus/package-change/` hold `{ prev, next, capabilities, expected }`.

## 9. B — Rebase (LF-56, Task 9)

- **B.1** `rebasePlacement(placement, nextPackage, { overrides?, readers? })` from `/store`: `{ fits: true, placement }` with `placement.widget = { id, version, hash }` of `nextPackage` and every other field unchanged (`revision` too: the caller bumps it in `putPlacementIf`), or `{ fits: false, review }` with at most 20 typed errors.
- **B.2** Checks, in this order: the stored params against the new params schema (`/params/…`); each override merged on its own over the base (`resolvePlacement(base, [override], [scope])`) against it (`/overrides/<scope>/set/params/…`); each `bind` key the new params schema does not declare (`/bind/<key>`); and, for each reader in `readers` (placements whose `bind` names this placement), each bound path the new state schema does not declare (`/readers/<readerId>/bind/<key>/state`).
- **B.3** A `nextPackage` with another `manifest.id` is `invalid-document` at `/widget/id`. No store, runner or I/O. Corpus cases `conformance/corpus/placement-rebase/`.
- **B.4** "Fits" is not approval. The upgrade loop in `docs/packages.md`: `classifyPackageChange`, `rebasePlacement` per placement, the app's own approval, then `putPlacementIf`.
- **B.5** A layout package's slot names can change across versions, and only a render shows them (`slotNames`). Plan 055's `diff` reports that. `rebasePlacement` does not render.

---

## 10. Spec text

### §14, exact words

The bullet "Shipping components, a design system, an isolation sandbox … authorisation, approval flows or layout shells." stays unchanged. A new bullet follows it:

> - Layout shells stay the app's. A catalog may declare one slot kind (§5), so a page layout can be an ordinary widget whose tree names slots and nothing else; the library ships no layout. Routes, the shell, which placements exist and which placement fills which slot stay the app's.

§3 rule 1 is unchanged ("no layout shell" still holds). `docs/model.md:18` ("Surfaces, not pages") gains one sentence: "A layout widget is a surface too: its slot nodes are places the host fills with other surfaces."

### Other sections

- §5: the `slot` flag and S.1–S.2. §9: the slot node in the tree. §10: S.3 and its error kinds.
- §6.4: I.10's rule 3 and the nested projection's contract and floor.
- §7.3: the classifier (C.*).
- §7.4: the placement row gains `order?`, `hidden?`, `revision?` and `bind?`; the override record row; R.*, O.*, L.2–L.4; and next to the override row: "An override grants nothing; who may write one is the app's (rule 3)."
- §7.7: `linked` and the bound-params loop.
- §11: `fill`, F.1–F.4. §13: the new conformance data paths and suite cases.

## 11. Citation corrections

| Plan citation | Now |
| --- | --- |
| `docs/spec.md:556` (Baseline 2024 floor) | `:606` |
| `docs/spec.md:879-943` (§7.4), `:894` (placement row) | `:963-1049`, `:978` |
| `docs/spec.md:916` (`putStateIf`), `:936` (state scopes) | `:1013`, `:1041` |
| `docs/spec.md:1143-1148` (§7.7 rules) | `:1263-1270` |
| `docs/spec.md:1850-1866` (§14) | `:2126-2146` |
| `docs/spec.md:463-560`, `:478-480`, `:558` (§6.4) | `:508-617`, sheets table `:521-525`, "Outside this projection" `:612` |
| `docs/spec.md:116-260` (§5) | `:116-289` |
| `docs/packages.md:179-184` | `:180-185` |
| `plans/liveframe-evaluation.md:152-158`, `:174-177` | `:148-153`, `:173-178` |
| `plans/backlog.md:162-168` | `:171-178` |
| `src/formats/capabilities.ts:23-26` | `:25-28` |
| `src/formats/manifest.ts:23-26` (binding path), `:24-78` | `:34-37`, `:34-120` |
| `src/formats/catalog.ts:32-50` (definition) | `:46-70` (fields), `:80-122` (type) |
| `src/formats/catalog.ts:182-195`, `:446-470`, `:523-547` | `checkDefinitionReferences` `:349-371`, `validateCatalog` `:451-488`, `compareDefinition` `:637-671` |
| `src/formats/catalog.ts:310-547`, `:315-400`, `:381` | `compareSchemas` `:577-596` through `classifyCatalogChange` `:775-799` |
| `src/store/index.ts:14-31` | `:15-76` |
| `src/store/memory.ts:40-75`, `:65` | `:79-115`, `putStateIf` `:104` |
| `src/store/fs/index.ts:76-150`, `:140` | `:138-290`, `putStateIf` `:277` |
| `src/store/load.ts:97-122` (`verifyPlacementInputs`), `:97-196`, `:125-196` | `:167-192`, `:167-348`, `loadPlacements` `:236-271` and `check` `:285-348` |
| `src/host/dependents.ts:8-29`, `:12-29` | `:12-28` |
| `src/host/render.ts:188-260` | `renderPlacement` `:323`, `renderPlacements` `:358` |
| `src/css/design-system.ts:307-339` (the scope selector) | `designSystemCss` `:600-673` (`dsAttr` `:606`); `motionRules` `:478-502` |
| `src/__tests__/css-scope-browser.test.ts:221-234`, `:84-234` | `:221-233`, `:84-233` |
| `src/react/implement.ts:12-27`, `:1-45` | `ImplementationProps` `:17-59` |
| `src/pack/check.ts:58-80` | unchanged |
| `docs/spec.md:65`, `docs/model.md:18` | unchanged |
| `docs/renderer.md:354`, `:848-889` | checked by Task 4 at execution (the renderer guide is reorganised by plan 052) |

## 12. Limits

| Item | Limit | Over the limit |
| --- | --- | --- |
| Slot kinds per catalog | 1 | `invalid-document` |
| Slot nodes per tree | 32 | `limit-exceeded` |
| Slot name | 1–128 characters (definition's `maxLength` ≤ 128) | `invalid-document` (definition), `invalid-prop` (node) |
| `bind` entries | 1–16 | `invalid-document` at `/bind` |
| `bind` state path | the binding path: ≤ 512 characters, ≤ 8 segments | `invalid-document` |
| `order` | integer 0 to 2,147,483,647 | `invalid-document` at `/order` |
| `revision` | integer 1 to 2⁵³−1 | `invalid-document` at `/revision` |
| History page | `limit` 1–100, default 100 | `invalid-document` at `/limit` |
| Override scope | 1–128 code points | `invalid-document` at `/scope` |
| Scope chain | 0–16 distinct scopes | `invalid-document` at `/chain/<i>` |
| Rebase review | 20 errors | truncated, as every error list (spec §10) |

## 13. Security

| Addition | Law | What holds it, and the test |
| --- | --- | --- |
| Slot kind | 4 | A slot node has a name only: no events, no children, no other props (S.1). `slot_kind_with_children_or_events_is_rejected`. |
| Slot nodes in a tree | 2 | Duplicates and the count fail validation before a renderer reads the tree (S.3). `duplicate_slot_name_is_invalid_prop`, `too_many_slot_nodes_is_limit_exceeded`. |
| Filling slots | 2, 4 | Each nested surface has its own validator and `onIntent`; the layout's tree cannot name a placement (F.1–F.2). `layout_with_three_slots_draws_three_independent_surfaces`, `intent_in_a_slotted_surface_never_reaches_the_layout`. |
| Nested projection | 3 | A layout's design system cannot style a nested surface (I.2–I.7); the colour check runs on the nested output. `nested_surface_takes_no_rule_from_the_outer_design_system`. |
| `bind` | 2, 4 | The record is the host's; the bound value is untrusted, read through `validateState`, and checked against the reader's params schema (L.2–L.3). `bound_value_that_misses_the_params_schema_is_invalid_params`. |
| `revision`, history | 4 | A revision grants nothing; history records are validated on read (R.4). `history_entry_with_a_wrong_id_is_invalid_document`. |
| Overrides | 2, 4 | The chain is the app's; the merged params are checked; `set` cannot touch `id`, `bind` or state (O.1, O.3–O.4). `merged_params_that_miss_the_schema_fail_the_load`, `override_with_an_unknown_set_key_is_invalid_document`. |
| Classifier | 4 | Every added action and source is reported, so an escalation can be held for review (C.5). `every_added_action_and_source_is_reported`. Runs no widget code (law 1). |
| Rebase | 2, 4 | The load's own checks run before the write; "fits" is not approval (B.2, B.4). `params_that_miss_the_new_schema_need_review_with_pointers`. |

## 14. Benches each task adds

| Task | Row |
| --- | --- |
| 2 | `bench/validator.bench.ts`: a tree with 32 slot nodes, within 1.5 µs per node. |
| 3 | `bench/css.bench.ts`: theme and design-system switch with three nested surfaces against 16.67 ms; style recalculation against three siblings; sheet size with and without `nested`. |
| 4 | `bench/dom.bench.ts` and the React mount bench: a three-slot layout against three sibling surfaces. |
| 5 | `bench/host.bench.ts`: a load with two bindings. |
| 6 | the `fileStore` write cost with history. |
| 7 | `bench/host.bench.ts`: a load with a three-scope chain. |
| 8 | `bench/host.bench.ts`: `classifyPackageChange` beside `checkPackages`. `rebasePlacement` shares the row (one schema check per placement and override). |

## 15. Stored records, `liveframe migrate` and `liveframe check`

Every field (`order`, `hidden`, `revision`, `bind`) is optional, and every `Store` method is optional. The 0.5.0 `migrate` step for each task reports "nothing to do" on a 0.4.1 store. `fileStore` gains `history/` and `overrides/` beside the existing directories, and a 0.4.1 directory loads unchanged. `check` gains fixtures: a 0.4.1 store, a store with history, and a store with overrides.

## 16. Out of scope

A layout component or route in the library; a `parent` field on placements; draft or live status and audiences on placements (the scope chain is the app's audience); signatures and approval; RFC 7396 merge of params; a second capabilities document in the classifier; rendering inside `rebasePlacement`; Shadow DOM isolation for nested React surfaces.

## 17. Sources

- MDN `@scope` (`/mdn/content`, checked 2026-12-10): scope root and limit, implicit `:where(:scope)`, scoping proximity after specificity and before order of appearance.
- `@scope` Baseline Newly available 2025-12-09: plan 052 design, question 5 (`plans/evidence/052-interaction-embedding-design.md:17`, sources `:270`).
- Playwright 1.64.1 browsers (`node_modules/playwright-core/browsers.json`): Chromium 156.0.8078.4, Firefox 157.0, WebKit revision 2370.
- Requests LF-52, LF-55, LF-56 (`plans/requests/synapta-0.4.0-requests.md:640-728`).

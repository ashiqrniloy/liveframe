# 052 Interaction and embedding design: shortcuts, drag and drop, isolation and the custom element

Design for plan 052 Task 1 (`0.5.0`, 2026-12-08). It settles the six findings the plan lists, fixes the shapes of Tasks 2–9, and re-checks the plan's citations against `a2a4d3e` (after plans 044–051). Rules are numbered per item so tasks can cite them: `K.*` the key grammar and the `keys` field, `X.*` shortcut dispatch, `D.*` drag sources and drop targets, `R.*` reorder, `P.*` the pointer and keyboard helpers, `I.*` isolation, `E.*` the custom element, `G.*` the starter's DOM registry.

Every format addition is an optional field on a `/1` format or an optional member of an API type. No 0.4.1 stored document changes validity or meaning. A 0.4.x validator rejects a document that uses an addition, so stored documents fail closed. Extends `docs/spec.md` §2, §5, §6.4, §7.2, §8, §9, §10, §11, §13 and §14.

---

## Summary of open questions (with proposed answers and reasons)

| # | Question | Proposed answer | Reason |
| --- | --- | --- | --- |
| 1 | Shortcuts in the library at all? (finding 1) | **Yes: build LF-46.** | A per-primitive `keys` prop (`plans/requests/clay-adoption-requests.md:210`) cannot give: one conflict rule across nodes (each primitive sees only itself); a validator error for a chord that can never fire or for two nodes that claim one chord; one text-input and composition rule (each primitive would re-decide it); the list of shortcuts on screen for a sheet; and the same behaviour in `/react` and `/dom`. Synapta's operators work queues from the keyboard, which is the problem class (a queue of rows any app has), not a Synapta quirk. The Clay note stays true for Clay: an app may still carry its own prop. |
| 2 | Drag and drop against spec §2 (finding 2) | **The library adds data forms, the host check and behaviour helpers. The pointer and keyboard behaviour stays in the app's primitive, which calls the helpers.** §2 line 25 is reworded (§12 below). | `docs/spec.md:25` names drag-and-drop as a reason to add a primitive. That stays true: a primitive still draws the list. What the library adds is what a primitive cannot do alone: declare payloads as validated data, and let the host refuse a payload the tree never offered (law 4). |
| 3 | Native HTML drag and drop or Pointer Events? (finding 3) | **Pointer Events, with a separate keyboard model.** | Native DnD has no keyboard path at all, needs a long-press on touch and behaves differently per engine there, puts the payload on `dataTransfer` where other windows and apps can read it, accepts drops from outside the page (files, other tabs: out of scope, LF-49 owns files), and draws a ghost image the design system cannot style. Pointer Events (Baseline since 2020) cover mouse, touch and pen with one code path, `setPointerCapture` keeps the drag on the element, and `touch-action: none` on the drag handle stops the page scrolling. The cost: the helper does its own hit-testing (against the rects of the registered targets, which also works inside a shadow root and the portal) and its own edge auto-scroll. |
| 4 | The custom element reverses a recorded rejection (finding 4) | **Supersede alternative 7 of `decision-logs/2026-11-19-1143-rendering-additions-for-0-4-0.md` by name.** | Both reasons changed. Registration was a global side effect; here it is an explicit `defineSurfaceElement()` call and importing the subpath registers nothing. Starter DOM implementations meant re-implementing React Aria by hand; plan 048 has since shipped framework-free overlay helpers (`openOverlay`, focus trap and restore, dismissal, scroll lock, exit motion) in `src/dom/overlay.ts`, so the starter's DOM overlays reuse them. A third thing changed: LF-40 is an adopter's embedding need, not a speculative wrapper. |
| 5 | Isolation modes (finding 5) | **Shadow root only. No `scope` mode in 0.5.0; plan 053 does not get one either unless it raises the platform floor.** | `@scope` became Baseline Newly available on 2025-12-09 (Firefox 146), so it is **Baseline 2025, outside the spec's Baseline 2024 floor** (`docs/spec.md:604`). And a reset cannot stop a light-DOM rule with `!important` or with higher specificity in an earlier layer: `div { display: none !important }` on the page beats any surface reset that is not itself `!important` with higher specificity, and a reset that is `!important` everywhere breaks the design system's own cascade. Shadow mode does stop them (I.4). Plan 053 reads this answer. |
| 6 | Known leaks in shadow mode (finding 6) | **A rule or a documented limit for each:** inherited properties are reset on the host (I.4); `--lf-` custom properties set on or above the host are overridden by the surface's own sheets, and a family the sheets leave unset is reset (I.5); `rem` follows the page's root font size, a documented limit (I.6); `@property` is registered through `CSS.registerProperty` (I.7); `@font-face` stays the app's in the document (I.8). | Details in §7. |
| 7 | Key matching: `KeyboardEvent.key` or `.code`? | **`key` (layout-aware), with a `code` fallback for letters and digits only when `key` is not one** (Alt on macOS, non-Latin layouts). Punctuation chords may not use `shift`. | A user expects `mod+z` to be the key labelled Z on their layout. `code` alone would put `mod+z` on AZERTY's W. Alt on macOS turns `key` into `Ω` for `alt+z`, so the physical letter is the fallback. Shift changes the punctuation character, so `shift+/` has no stable meaning; the grammar refuses it (K.3). |
| 8 | `mod` and `ctrl` on non-Apple platforms | **`mod+x` and `ctrl+x` are the same chord for the conflict check.** | On Windows and Linux both are Control. Two nodes holding `mod+s` and `ctrl+s` conflict on those platforms, so the validator treats them as one. |
| 9 | A drop whose value no rendered source offers: which `SurfaceEvent`? | **`emit-rejected`, reason `invalid-value`** (the value does not fit what the event accepts on screen), not a new `not-offered` reason. | `not-offered` is already a reason of `emit-dropped` with another meaning (`src/surface/core.ts:146-153`). `invalid-value` already means "this value is not one this event takes". **Amends Task 4.** |
| 10 | Does the host's payload check see `when`? | **No. The host accepts a payload offered by any `drag` node in the served tree, gated or not; the core accepts only rendered sources.** | The host cannot evaluate `when` (local state is the browser's, spec §8). Every value in the served tree is a value the widget put there, which is the request's bar ("payloads the tree offered"). |
| 11 | Where the shortcut and payload facts live for patched trees | **In the walk's `Accepted` record** (`src/validate/accepted.ts`), as `references` and `gated` already are. | Plan 046 seeds a patched walk from the previous record (`src/validate/tree.ts:312-318`). A post-walk check that re-walked the tree would undo that. **Amends Tasks 2 and 4.** |
| 12 | Announcement text for drag steps | **The primitive supplies it.** The helpers report each step to a callback and speak only what it returns. | The library ships no user-facing English strings; a primitive already owns its labels. |
| 13 | The starter's v2 catalog and its React-free entry | **`@arnilo/liveframe-starter/dom` exports `domImplementations` and `domImplementationsV2`, and re-exports the React-free `catalog`, `catalogV2`, themes, design system and sheets.** | The starter has two catalogs (`packages/starter/src/implementations.tsx:242`, `:574`), and its root export imports React, so a DOM-only app must not import the root (Task 9's example did). **Amends Task 9.** |
| 14 | Starter kinds added since 0.4.0 | **`meter` and `upload` join Task 8; `dataTable` joins Task 9** (it is a composite with windowing and a page reader). | Plan 051 added them (39 kinds now). |
| 15 | Shadow-mode bench margin | **Mount within 1.10× and update within 1.05× of the unisolated `/dom` row on the 679-node tree**, judged as ratio budgets under the 2026-12-04 gate rule. | Adopting constructed sheets is one assignment per mount; the remaining cost is style recalculation in a new tree scope. |

---

## 1. Tree facts the shapes rest on

From the re-check of 2026-12-08 against `a2a4d3e`. The plan's citations are amended to these.

- **Node and origin.** `IntentOrigin` `src/formats/tree.ts:80-89`; `nodeFields` and `UiNode` `:91-104` (`when`, `bind` are the precedent node fields); `UiTree.focus` `:106-121`.
- **Catalog events.** `event` fields (`carries`, `description`, `debounceMs`, `throttleMs`) `src/formats/catalog.ts:31-37`; `definitionFields` `:40-62` (`viewState`, `parents` the last additions); the `Definition` type with every `carries` form `:71-114`; the event JSON Schema `:127-200`; the carries checks `:383-399`; carries comparison `:620-626`.
- **Offered check.** `checkOffered` `src/validate/offered.ts:25-74`; `checkOrigin` `:77-87`; `extractEventValue` `:110-131`; `checkCompletion` `:133-158`. The per-tree cache is now the accepted record (`acceptedBy`, `src/validate/accepted.ts`), not a `validated` set: the payload index follows that model.
- **Tree walk.** `totals` (the record) `src/validate/tree.ts:144-155`; `checkReferences` `:205-224`; `checkFocus` `:227-243`; the seeded context `:312-318`; `when` marks a node gated at `:486`.
- **Surface core.** `EventMeta` `src/surface/core.ts:55-59`; `NodeContext` `:62-117`; `SurfaceEvent` `:121-212` (`emit-rejected` `:129-140`, `emit-dropped` `:144-154`); `SurfaceSnapshot` `:215-227`; `SurfaceCore` `:308-337`; `rejected` `:650`; `context()` and its `emit` `:1086-1175`; `build` `:1613`.
- **Generators.** `generate` `src/sdk/gen.ts:298`, `generateDefinitions` `:357`, `generateElementsSchema` `:637`, `generateTemplateSchema` `:1118`, `generateDigest` `:1632`.
- **DOM adapter.** `MountOptions` `src/dom/renderer.ts:31-84`; `DomSurface` `:86-93`; `mount` `:140`, the `ownerDocument` read `:141`, wrapper and portal `:186-189`, `scope()` `:195-223`, `emitter` `:239-246`. `DomNode` `src/dom/implement.ts:7`, `implement` `:80`.
- **`ownerDocument` lookups to move to the root node** (Task 6): `src/dom/focus.ts:60` (`focusSnapshot` default), `:94-100` (`restoreFocus`), `:141-148` (`moveFocus`); `src/dom/motion.ts:75` (`find`). Reads of `defaultView` stay (`focus.ts:28`, `motion.ts:312`, `switching.ts:16`, `live.ts:22`, `breakpoints.ts:20`). `src/dom/overlay.ts:106-112` already reads `getRootNode()`. `src/dom/live.ts:7` creates with the global `document`; it becomes `portal.ownerDocument` (an iframe mount would otherwise be wrong too).
- **Shared DOM helpers `/react` imports.** `src/react/renderer.tsx:17-31` (`breakpoints`, `focus`, `intent-id`, `live`, `motion`, `overlay`, `switching`, `timers`). Plan 048 kept the home beside `focus.ts`, so rule 5 of the plan holds unchanged.
- **CSS.** Base rules hang off `:where([data-lf-ds])` (`src/css/base.ts:26-31`); `surfaceAttributes` `src/css/surface.ts:9-51`; `@property --lf-m` `src/css/design-system.ts:638`; the `rem`-as-16px breakpoint order `:582-583`; `breakpoints.ts:29` reads the document root's font size.
- **Conformance.** `BrowserFixtures` `src/conformance/renderer/browser.ts:23`, `browserCases` `:79`; direct `document` reads `:149`, `:155`, `:239-240`, `:282`, `:308-309`, `:340`. `domConformancePage` appends its sheet and container at `src/conformance/dom/page.ts:104`, `:107`. `domRendererBrowserSuite` `src/conformance/dom/suite.ts:27`. `nested_surfaces_are_a_recorded_limitation` `src/__tests__/css-scope-browser.test.ts:221`.
- **Package.** `package.json` `./dom` `:57`, `./surface` `:67`, `./conformance/dom` `:138`. Starter exports `packages/starter/package.json:31-61`, peers `:66-76`; `stack` `packages/starter/src/catalog.json:218`, `box` `:135`; React registry `implementations.tsx:242` (v1) and `:574` (v2), `menuItem` drawn by `menu` `:239`.
- **Docs.** `docs/spec.md:25` (§2), `:604` (platform floor), `:606` ("Outside this projection: shadow-DOM isolation"), `:652` (app states → data attributes), §14 `:2089-2111` (renderer bullet `:2104`). `docs/renderer.md` motion `:693`, overlays `:728-822`, "Render without a framework" `:1115`, "Implement each kind" `:1121`, "Mount a surface" `:1175`, "Wrap it in a custom element" `:1216-1242`. `docs/styling.md:99` (inline styles and CSP). `docs/adopters-0.4.md:97`, `:101` ("Not delivered"). `plans/requests/clay-adoption-requests.md:210`. `plans/backlog.md:1068` (reserved prop names), `:171` (scoping and nested surfaces).

---

## 2. K — The key grammar and the `keys` field (LF-46, Task 2)

### Wire form

```jsonc
{ "id": "root/save", "kind": "button", "props": { "label": "Save" },
  "events": { "onPress": { "type": "action", "name": "doc.save", "args": {} } },
  "keys": { "mod+s": { "event": "onPress", "scope": "surface", "label": "Save" } } }
```

- **K.1** A chord is `[mod+|ctrl+][alt+][shift+]<key>`, modifiers in that order only, so one chord has one spelling. `mod` is Command on Apple platforms and Control elsewhere; `ctrl` is Control everywhere. There is no `meta` and no sequence.
- **K.2** `<key>` is one of: `a`–`z`; `0`–`9`; `f1`–`f12`; `enter`, `escape`, `space`, `backspace`, `delete`, `home`, `end`, `pageup`, `pagedown`, `up`, `down`, `left`, `right`; and the punctuation `,` `.` `/` `;` `'` `[` `]` `-` `=` `` ` `` `\`. `tab` is not a key (focus order is the user's). `+` is not a key (it is the separator).
- **K.3** A punctuation key takes no `shift` (question 7). A letter or digit with no modifier, or with `shift` only, is valid; X.4 keeps it from firing in a text input.
- **K.4** A node may carry `keys`: a record of 1 to 8 chords, each `{ event, scope?, label? }`. `event` names an event in the same node's `events`; `scope` is `"surface"` (default) or `"node"`; `label` is a string of 1–80 characters.

### Rules

- **K.5** Rejections, each at the entry's pointer (`/…/keys/<chord>` or below):
  - a chord outside K.1–K.3: `invalid-prop`;
  - `event` not in the node's `events`: `undeclared-event`;
  - `event` whose catalog definition `carries` is not `"none"`: `invalid-prop` (a key cannot supply a value);
  - more than 64 shortcuts in one tree: `limit-exceeded` at the 65th;
  - two nodes with the same chord at scope `"surface"`, neither gated (no `when` on it or an ancestor): `invalid-prop` at the later node's entry. `mod+x` and `ctrl+x` are the same chord for this check (question 8).
- **K.6** A shortcut may name an event of any intent type, `setLocal` and `navigate` included: those stay in the browser as a click's would.
- **K.7** `keys` joins `when`, `bind` and `focus` as a reserved name (`plans/backlog.md:1068`).
- **K.8** The walk records `{ nodeId, chord, scope }` for each surface-scope entry in the accepted record (question 11); the conflict check runs after the walk beside `checkFocus`, with the gated set it already has.
- **K.9** `src/formats/keys.ts` holds the grammar as one table and one parser, `parseChord(text): Chord | undefined`, used by the validator, the core and the adapters. No regular expression is built from tree data. It also exports `ariaKeyShortcuts(chord, { apple })` (`mod+s` → `Meta+S` or `Control+S`) for implementations that set `aria-keyshortcuts`.
- **K.10** `render()`, `renderElements`, `streamElements`, `renderTemplate`, `applyPatch` and `diffTrees` carry `keys` unchanged. The JSX type limits `event` to the kind's events whose `carries` is `"none"`.

### Performance

- A tree with no `keys` pays one own-property test per node (2% gate on `bench/validator.bench.ts`).

---

## 3. X — Shortcut dispatch and the list (LF-46, Task 3)

### API

```ts
type ShortcutEntry = { readonly nodeId: string; readonly event: string; readonly key: string;
                       readonly scope: "surface" | "node"; readonly label?: string };
SurfaceSnapshot.shortcuts: readonly ShortcutEntry[];           // frozen, tree order, rendered nodes only
NodeContext.keys: readonly ShortcutEntry[];                     // this node's entries; [] when none
SurfaceCore.shortcut(key: string, focusedNodeId?: string): boolean;
SurfaceEvent: { type: "shortcut-conflict"; key: string; nodeIds: readonly string[] };
```

### Rules

- **X.1** `shortcut` parses `key` with K.9 (an unparsable key picks nothing). It picks, in order: a `"node"` shortcut of the focused node or one of its ancestors, innermost first (ancestors come from the id's key path); then the first `"surface"` shortcut in tree order among rendered nodes. It raises through the picked node's own `emit`, so the origin, `intentId`, `confirm`, the emit queue, rates and `checkOffered` are exactly a click's. It returns whether a node was picked.
- **X.2** When more than one rendered node matched at the winning step, the core raises one `shortcut-conflict` per key per accepted revision. A conflict the validator could not see (both gated) is the only kind that reaches here.
- **X.3** Both adapters listen for `keydown` on their wrapper and portal only, and no document-level listener is added. An app that wants a chord with focus outside the surface calls `shortcut()` itself.
- **X.4** The adapter calls `core.shortcut` unless: `event.isComposing` or `event.repeat`; focus is in a text `input`, `textarea`, `select` or an editable element and the chord has none of `mod`, `ctrl`, `alt`; or the target node's element (`domId`, looked up in the wrapper's root node) is `disabled`, `aria-disabled="true"`, inside an `inert` subtree, or absent. A fired shortcut calls `preventDefault()`.
- **X.5** An implementation of a node with `keys` puts `domId` on its focusable element, as the focus mark already requires; X.4's "absent" guard fails closed otherwise.
- **X.6** `chordOf(event, { apple })` in `src/dom/keys.ts` maps a `KeyboardEvent` to a chord string by question 7 (`key`, then `code` for `Key*`/`Digit*` when `key` is not a letter or digit). The Apple test reads `navigator.userAgentData?.platform`, then `navigator.platform`.
- **X.7** The list is rebuilt only when an accepted tree or a local write changes which nodes render; a snapshot with no shortcuts installs no listener work beyond one length test.

---

## 4. D — Drag sources and drop targets (LF-47, Task 4)

### Wire form

```jsonc
// catalog: "draggable": true on card and box; box.events.onDrop = { "carries": "string", "role": "drop" }
{ "id": "root/list/a", "kind": "card", "props": {}, "drag": { "type": "task", "value": "a" } }
{ "id": "root/done", "kind": "box", "props": {},
  "events": { "onDrop": { "type": "action", "name": "tasks.complete", "args": {}, "bind": "id" } },
  "drop": { "event": "onDrop", "accepts": ["task"] } }
```

- **D.1** A definition may set `draggable: true`. An event may set `role: "drop"` (its `carries` must be `string`, `number`, `integer` or `boolean`, else `invalid-document` at install) or `role: "reorder"` (R.1).
- **D.2** A node of a draggable kind may carry `drag: { type, value }`: `type` a token (`^[a-z][A-Za-z0-9-]*$`, ≤ 64), `value` a string of at most 256 characters, a finite number or a boolean. `drag` is static: `bind` cannot override it (the host must see the value).
- **D.3** A node may carry `drop: { event, accepts }`: `event` names one of the node's offered events whose role is `drop`; `accepts` is 1 to 8 distinct type tokens.

### Rules

- **D.4** Rejections, `invalid-prop` at the field's pointer: `drag` on a kind that is not draggable; `drop.event` not offered or not a drop event; a `drag` whose type some `drop` in the tree accepts but whose value does not fit that drop event's `carries` (a post-walk join over the record); more than 512 drag sources in one tree (`limit-exceeded`).
- **D.5** `NodeContext.drag` is the node's `drag` data or undefined. `NodeContext.drop` is `{ event, accepts, offers }`, where `offers` is the payloads of rendered sources whose type it accepts, or undefined.
- **D.6** `emit` on a drop event with a value that no rendered accepted source offers throws `RendererError` and raises `emit-rejected` with reason `invalid-value` (question 9).
- **D.7** `checkOffered`, when the origin event is the node's `drop.event` and the offered intent carries the event value to the host (`bind`, `bindAll` or a value-less `setState`): the value must equal the `drag.value` of some node in the served tree whose `drag.type` is in the origin node's `accepts` (question 10). Otherwise `invalid-prop` at the value's pointer. An offered intent that does not forward the value has nothing to check.
- **D.8** `offeredPayloads(tree, record)` in `src/validate/drag.ts` builds `Map<type, Set<scalar>>` once per accepted tree from the record (question 11). It is the only implementation of "what this tree offers", used by D.4, D.5–D.6 and D.7. A tree with no `drag` builds nothing.

### Performance

- `checkOffered` for a drop within 2× its cost for a scalar-carrying event on the 679-node agent-home tree (`bench/host.bench.ts`), after the first call builds the index.

---

## 5. R — Reorder (LF-47, Task 5)

- **R.1** An event with `role: "reorder"` must carry exactly `{ object: { type: "object", properties: { moved: <string>, before: <string> }, required: ["moved", "before"] } }`, both strings with the node-key length bound; anything else is `invalid-document` at install. A node that offers a reorder event is reorderable.
- **R.2** `moved` and `before` are child keys: the last segment of a direct child's id, decoded. `before` is `""` when the child moves to the end.
- **R.3** `checkOffered` accepts a reorder intent only when `moved` is the key of a direct child of the origin node in the served tree, and `before` is `""` or the key of a different direct child. The core's `emit` applies the same rule against rendered children and rejects with `invalid-value`.
- **R.4** Index-free: a neighbour key stays meaningful when another revision inserts a row; an index does not.

---

## 6. P — The pointer and keyboard helpers (LF-47, Task 5)

### API (`src/dom/drag.ts`, exported from `/dom`, re-exported from `/react`)

```ts
type DragStep =
  | { type: "lifted"; key: string } | { type: "moved"; key: string; before: string }
  | { type: "over"; target: string | undefined } | { type: "dropped" } | { type: "cancelled" };
reorderable(container: HTMLElement, options: {
  node: NodeContext; event: string;                                   // the reorder event
  items: () => readonly { key: string; element: HTMLElement }[];
  describe: (step: DragStep) => string | undefined;                   // the primitive's announcement text
}): () => void;
dragSource(element: HTMLElement, options: { node: NodeContext; describe: …; handle?: HTMLElement }): () => void;
dropTarget(element: HTMLElement, options: { node: NodeContext }): () => void;
```

- **P.1** Pointer: a drag starts after 4 CSS pixels of movement (touch, mouse and pen alike), with `setPointerCapture`; the handle gets `touch-action: none`. The lifted element follows the pointer by `transform` only. Hit-testing reads the bounding rects of the surface's registered targets, only while a drag is active.
- **P.2** Keyboard (the WAI-ARIA rearrangeable-list pattern): Space or Enter lifts the focused item; arrow keys move it (reorder) or move between accepting targets (drop); Space or Enter drops; Escape cancels and restores the order. Each step is spoken through `node.announce(describe(step))` (question 12); `undefined` speaks nothing.
- **P.3** One drop is one intent: `node.emit(event, value)` once, at the drop. A cancelled drag sends nothing. Focus stays on the moved item after the next revision is drawn (the existing focus continuity keeps the element when its id is kept).
- **P.4** Targets register in a per-surface registry keyed by the node's surface (the core's context identity), so a drag never reaches another surface's target.
- **P.5** Visual state is data attributes only: `data-drag-lifted` on the lifted item and `data-drag-over` on the hovered target, which a design system styles as app states `dragLifted` and `dragOver` (`docs/spec.md:652`). No class, colour or CSS beyond the transform.
- **P.6** Each helper adds listeners to its own element only and returns a dispose function.
- **P.7** The starter's `stack` gains optional `onReorder` (role `reorder`) and `box` optional `onDrop` (role `drop`, carries `string`); both become `draggable`. `checkPackages` against the 0.4.1 starter catalogs reports no break.

---

## 7. I — Isolation (LF-40, Task 6)

- **I.1** Every adapter lookup resolves through the wrapper's root node (`rootOf(scope)` returns `getRootNode()` as `Document | ShadowRoot`): the focused element, the focus mark's target and a motion element by `domId` (the list in §1). No branch on "is shadow" outside `mount`.
- **I.2** `MountOptions.isolation?: "none" | "shadow"` (default `"none"`, today's behaviour) and `sheets?: readonly (string | CSSStyleSheet)[]`. In shadow mode `mount` attaches an **open** shadow root to the container (or reuses one it attached before), draws the wrapper and the portal inside it, and sets `adoptedStyleSheets` to the isolation sheet followed by `sheets`. CSS text is turned into a constructed sheet once per renderer and text, and shared by every surface. `sheets` is ignored with `"none"` (the app inserts sheets as today).
- **I.3** Shadow mode adds no sheet to the document: `document.styleSheets` and `document.adoptedStyleSheets` are unchanged. Its only document-level effect is I.7.
- **I.4** The isolation sheet is `:host{all:initial!important;display:block!important}`. For `!important` declarations the inner (shadow) context wins over the page, so a page's `div{display:none!important}` or `*{color:red!important}` cannot reach the host or, through inheritance, the surface. Selectors on the page cannot match elements inside the shadow tree, so rules on `[class^="lf_"]` and `[data-lf-ds]` do nothing. `all` leaves `direction` and `unicode-bidi` alone, so the page's `dir` still reaches the surface, as the spec expects ("Text direction is the host's", `docs/spec.md:806`).
- **I.5** `all` does not reset custom properties, so a page's `--lf-*` on `:root` or the host inherits into the shadow tree. The theme and design-system sheets set every token variable on `[data-lf-ds]`, which overrides an inherited one. Task 6's hostile page sets one property of each `--lf-` family; a family the projection reads but no sheet sets is set to `initial` by the base sheet under `[data-lf-ds]`.
- **I.6** **Limit:** `rem` resolves against the document's root font size, inside a shadow tree too, and `breakpoints.ts:29` reads it. A page that sets `html{font-size}` scales a surface's `rem` tokens. This is kept: it is how a user's font-size preference reaches the surface. The hostile page leaves `html{font-size}` alone, and `docs/styling.md` says a design system that must ignore it uses `px`.
- **I.7** `@property` rules in a shadow tree are not registered (every engine fails the `at-property-shadow` test). In shadow mode `mount` calls `CSS.registerProperty({ name: "--lf-m", syntax: "*", inherits: false })` once per document and ignores `InvalidModificationError` (already registered by a light-DOM sheet or another surface). The registration is global, as the light-DOM `@property` already is; it adds no sheet. `/css` exports the list (`registeredProperties`) so the two never drift. `CSS.registerProperty` is Baseline 2024.
- **I.8** **Limit:** `@font-face` is ignored inside a shadow tree. Fonts stay the app's, loaded in the document, as today.
- **I.9** No `scope` mode (question 5). The nested-surface limitation test stays for plan 053.
- **I.10** A closed shadow root is not offered: conformance drivers and assistive-technology tooling need to reach in, and "closed" protects nothing against page script.

### Spec text

§6.4 "Outside this projection" drops shadow-DOM isolation and gains: "**Isolation.** `mount` with `isolation: "shadow"` draws a surface in an open shadow root with adopted sheets. Page selectors do not match inside it, inherited properties are reset on the host with `!important`, and no surface sheet enters the document. Not isolated: `rem` (the page's root font size), `@font-face` (the document's), `dir`, and the registration of `--lf-m`."

---

## 8. E — The `<lf-surface>` element (LF-40, Task 7)

```ts
// @arnilo/liveframe/dom/element
defineSurfaceElement(renderer: DomRenderer, defaults?: { tag?: string; isolation?: "shadow" | "none" }):
  CustomElementConstructor;
```

- **E.1** Calling it registers the tag (default `lf-surface`) and returns the class; importing the module registers nothing. A taken tag throws `RendererError`.
- **E.2** Properties: `options` (`MountOptions`, plus optional `themes` and `designSystems` lists the attributes choose from) and `tree`. Setting `tree` calls `update`, or is kept and applied on connect. A property set before the element was upgraded is re-applied in the constructor (the standard upgrade pattern).
- **E.3** Attributes: `theme` and `design-system` (`id@version`, chosen from `options.themes` / `options.designSystems`, else from `options.theme` / `options.designSystem`; an unknown value is ignored and the current one stays), `transparency`, and `isolation` (default `"shadow"`). A change runs `set()`, so the switching sequence applies; an `isolation` change re-mounts.
- **E.4** Connect mounts; disconnect disposes; a move re-mounts with local state reset, as a new mount does.
- **E.5** The element exposes `snapshot()` and `shortcut()`. Intents go only through `options.onIntent` (its promise drives pending state); no intent DOM event is added.
- **E.6** `domConformancePage({ element: true })` mounts through the element in shadow mode, and the shared browser cases reach the wrapper and the focused element through one helper that pierces an open shadow root (the `document` reads in §1).
- **E.7** Law 2: `tree` goes through `update`. Law 1: no `innerHTML`, nothing evaluated.

---

## 9. G — The starter's DOM registry (LF-40, Tasks 8–9)

- **G.1** Task 8: layout, content and control kinds, including `meter` and `upload` (question 14), as native elements, with the React implementations' events, carried values and slot classes. Nothing exported yet; tests mount a filtered catalog copy.
- **G.2** Task 9: overlay and composite kinds (`select`, `menu`, `menuItem`, `popover`, `dialog`, `tooltip`, `tabs`, `tab`, `disclosure`, `dataTable`), overlays on `openOverlay` and drawing into `node.portal` (plan 046's `portal` declaration), with no other library.
- **G.3** `@arnilo/liveframe-starter/dom` exports `domImplementations` (v1 catalog) and `domImplementationsV2`, each covering every kind of its catalog, and re-exports the React-free modules: `catalog`, `catalogV2`, `themes`, `designSystem` and the sheets (question 13). No file under `packages/starter/src/dom/` imports `react`, `react-dom`, `react-aria-components` or `@internationalized/date`, nor the package root.
- **G.4** The four peers become optional (`peerDependenciesMeta`); the root export still needs them, and the migration guide says so.

---

## 10. Security: each addition against the four laws

| Addition | Law | How it holds | Rejection test (task) |
| --- | --- | --- | --- |
| `keys` grammar | 1, 2 | Chords are parsed against a closed table before any renderer reads them; nothing is evaluated. | `keys_chord_outside_the_grammar_is_invalid_prop`, `keys_chord_has_one_spelling` (T2) |
| `keys` target | 4 | A chord names one of the same node's offered, value-less events; it holds no intent. | `keys_event_must_be_offered_by_the_same_node`, `keys_event_must_carry_nothing` (T2) |
| Shortcut dispatch | 4 | Goes through the node's `emit`: origin, confirmation, queue and `checkOffered` unchanged. | `shortcut_raises_the_same_intent_and_origin_as_emit`, `shortcut_on_a_confirm_event_waits_for_confirm` (T3) |
| Shortcut guards | 4 | Never fires from a text input without a modifier, while composing, on repeat, or on a disabled, inert or absent element. | `shortcut_does_not_fire_in_a_text_input_without_a_modifier`, `shortcut_skips_disabled_inert_composing_and_repeat` (T3) |
| `drag` / `drop` | 2 | Validated fields; a source on a non-draggable kind or a dead pairing is refused. | `drag_on_a_kind_that_is_not_draggable_is_invalid_prop`, `drop_event_must_be_offered_and_have_the_drop_role`, `accepted_drag_value_must_fit_the_drop_events_carries` (T4) |
| Drop payload | 4 | The host accepts only a value some `drag` in the served tree offered, of an accepted type. | `check_offered_refuses_a_payload_no_source_offered`, `check_offered_refuses_a_payload_of_a_type_the_target_does_not_accept` (T4) |
| Drop in the browser | 4 | The core refuses an unoffered payload before any intent. | `emit_on_a_drop_event_with_an_unoffered_value_is_rejected` (T4) |
| Reorder | 4 | `moved` and `before` must be two different children of the origin node. | `check_offered_refuses_a_reorder_naming_a_child_of_another_node`, `…_naming_the_same_child_twice` (T5) |
| Helpers | 3, 4 | Data attributes and a transform only; they call `node.emit`. | `reorder_cancelled_with_escape_sends_nothing`, a scan that the helpers set no `style` beyond `transform` and `touch-action` (T5) |
| Isolation | 3 | Changes where sheets apply; adds no styling input. Host classes still reach only the wrapper and portal. | `hostile_page_css_does_not_change_a_shadow_surface`, `shadow_mode_adds_no_sheet_to_the_document` (T6) |
| Element | 1, 2 | `tree` goes through `update`; no `innerHTML`; attributes pick only installed themes. | `invalid_tree_set_on_the_element_draws_the_fallback`, `importing_the_element_module_registers_nothing` (T7) |
| Starter DOM | 1, 3 | No `innerHTML` (`richText` builds nodes); only `node.style` and slot classes. | `dom_rich_text_sets_no_inner_html`, `starter_dom_files_import_no_react` (T8) |

---

## 11. Budgets each task gates

- **T2, T4:** `bench/validator.bench.ts` on a tree with no `keys`, `drag` or `drop` within 2% (`bench/ab.ts`); the per-node cost of present fields recorded.
- **T3:** one chord parse and one map lookup per `keydown`; `bench/selection.bench.ts` and the arrival rows of `bench/render.bench.ts` within 2% on a tree with no `keys`.
- **T4:** `checkOffered` for a drop ≤ 2× a scalar-carrying event on the 679-node tree (`bench/host.bench.ts`).
- **T5:** a 200-item reorder's per-move cost recorded in `bench/dom.bench.ts`; no wall-clock assertion in `bun run check`.
- **T6:** `"none"` adds no work; shadow mount ≤ 1.10× and update ≤ 1.05× the unisolated row (question 15).
- **T9:** `bench/starter-content.bench.ts` DOM rows recorded; no existing row regresses beyond 2%.

## 12. Spec text (to land with each task)

- **§2 line 25** becomes: "That happens only when the browser must *do* something new (a code editor, a chart engine). Drag and drop, reorder and shortcuts are data the tree declares (§5, §9) and the host re-checks (§8); the gesture itself stays in the app's primitive, built on the library's helpers (§11)."
- **§5:** `draggable`; the event `role` (`drop`, `reorder`) and the fixed reorder carry.
- **§6.4:** the isolation paragraph (§7 above); "Outside this projection" drops shadow-DOM isolation.
- **§7.2:** the JSX `keys`, `drag` and `drop` attributes.
- **§8:** shortcuts raise a node's own event (X.1); a drop's payload and a reorder's keys are checked against the served tree (D.7, R.3).
- **§9:** the `keys`, `drag` and `drop` node fields and the chord grammar (K.1–K.4, D.2–D.3).
- **§10:** K.5, D.4 and the record facts (question 11).
- **§11:** `shortcuts`, `shortcut()`, `shortcut-conflict`, the keyboard guards (X.3–X.5), `NodeContext.keys`, `drag`, `drop`, the helpers (P.1–P.6), `isolation` and `sheets` (I.2), the element (E.1–E.5).
- **§13:** the `/dom/element` subpath; the starter's `/dom` entry and optional peers; the new conformance cases.
- **§14:** the renderer bullet names `<lf-surface>` as part of `/dom`.

## 13. Out of scope

Key sequences; drags between surfaces, windows or apps; file drops (plan 051 owns upload); server rendering for `/dom`; declarative shadow DOM; isolation between nested surfaces (plan 053); a `scope` isolation mode (question 5).

## Sources

- `@scope` Baseline Newly available 2025-12-09: [web-features explorer](https://web-platform-dx.github.io/web-features-explorer/features/scope), [web.dev, December 2025](https://web.dev/blog/web-platform-12-2025).
- `@property` in shadow trees and `CSS.registerProperty`: [MDN `@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40property), [Mozilla bug 1884872](https://bugzilla.mozilla.org/show_bug.cgi?id=1884872), [Adobe shadow-DOM CSS compatibility](https://shadow-dom-css.adobe.com/features/at-property).
- MDN (`/mdn/content`, checked 2026-11-22 and 2026-12-08): `ShadowRoot.adoptedStyleSheets`, `CSSStyleSheet.replaceSync`, `ShadowRoot.activeElement`, `@supports at-rule(@scope)`.

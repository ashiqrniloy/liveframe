---
date: 2026-12-08 20:03
status: approved
decision_about: "Plan 052: keyboard shortcuts (LF-46), drag and drop with reorder (LF-47), shadow-root isolation, the <lf-surface> element and a starter DOM registry (LF-40)"
proposed_by: "agent (plan 052 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Shortcuts, drag and drop, and embedding for 0.5.0

## Decision

Plan 052 builds the shapes in [`plans/evidence/052-interaction-embedding-design.md`](../plans/evidence/052-interaction-embedding-design.md) as written:

- **Shortcuts (LF-46).**
  - A node may carry `keys`: 1–8 chords from a closed grammar `[mod+|ctrl+][alt+][shift+]<key>`, with one spelling per chord, no `tab` and no sequences. Each chord names one of the node's own events that carries no value.
  - The validator rejects a malformed chord, an unoffered event, a value-carrying event, more than 64 shortcuts in a tree, and a surface-scope chord on two ungated nodes. `mod` and `ctrl` count as the same chord in that check.
  - The surface core picks the target: node scope innermost first, then surface scope in tree order. It raises through the node's own `emit` and reports a runtime conflict as `shortcut-conflict`.
  - `snapshot().shortcuts` lists every shortcut on screen.
  - The adapters listen on the wrapper and portal only. They match on `KeyboardEvent.key`, falling back to `code` for letters and digits. A shortcut never fires from a text input without `mod`, `ctrl` or `alt`, while composing, on a key repeat, or on a disabled, inert or absent element.
- **Drag and drop (LF-47).**
  - A definition may set `draggable`, and an event may take `role: "drop"` (with a scalar carry) or `role: "reorder"` (with the fixed carry `{ moved, before }` of child keys).
  - Nodes may carry `drag: { type, value }` and `drop: { event, accepts }`.
  - `checkOffered` accepts a drop only with a payload that some `drag` in the served tree offered, of an accepted type. It accepts a reorder only when it names two different children of the origin node.
  - The core refuses an unoffered payload with `emit-rejected`, reason `invalid-value`.
  - The library ships framework-free helpers built on Pointer Events, with a WAI-ARIA keyboard model: `reorderable`, `dragSource` and `dropTarget`. Their visual state is data attributes only, and the primitive supplies the announcement text. The gesture stays in the app's primitive, and spec §2 is reworded to say so.
- **Embedding (LF-40).**
  - `mount` gains `isolation: "shadow"` and `sheets`. It uses an open shadow root with adopted sheets and the reset `:host{all:initial!important;display:block!important}`, and registers `--lf-m` with `CSS.registerProperty`.
  - Shadow mode adds no sheet to the document. `rem` and `@font-face` are documented limits.
  - No `@scope` mode ships.
  - `@arnilo/liveframe/dom/element` exports `defineSurfaceElement()`. Calling it registers `<lf-surface>`; importing the module does not.
  - `@arnilo/liveframe-starter/dom` exports `domImplementations` and `domImplementationsV2`, and re-exports the React-free catalogs, themes, design system and sheets. The starter's React peers become optional.

## Context

LF-40, LF-46 and LF-47 of [`plans/requests/synapta-0.4.0-requests.md`](../plans/requests/synapta-0.4.0-requests.md) ask for an embeddable surface with style isolation, keyboard shortcuts, and drag and drop with keyboard reordering. The [scope-extension decision](2026-12-05-1641-release-0-5-0-scope-extension.md) placed them in 0.5.0. Plan 052 Task 1 had to settle six findings before any build. Two of them question earlier records: the Clay note, which did not file shortcuts (`plans/requests/clay-adoption-requests.md:210`), and alternative 7 of the [0.4.0 rendering decision](2026-11-19-1143-rendering-additions-for-0-4-0.md), which rejected a custom element and starter DOM implementations.

## Approval

- Proposed by: the agent, in plan 052 Task 1.
- Approved by user: Yes, on 2026-12-08.
- Approval evidence: the owner chose the recommended option to each question:
  - shortcuts: "Build LF-46 (Recommended)";
  - drag and drop: "Pointer Events (Recommended)";
  - embedding: "Shadow only, no @scope (Recommended)";
  - the rest of the note: "Approve as written (Recommended)".

## Alternatives Considered

1. **Decline LF-46 and keep a per-primitive `keys` prop** (the Clay note). Offered and not chosen. A prop that each primitive reads cannot apply one conflict rule across nodes, one text-input and composition rule, or a list of shortcuts on screen. It cannot behave the same in both adapters, and an agent gets no validator error for a chord that can never fire.
2. **Free-form chord strings, or shortcuts on the definition's event.** Not selected. The first hides conflicts behind two spellings of one chord. With the second, every node of a kind shares one key.
3. **Native HTML drag and drop.** Offered and not chosen. It has no keyboard path, needs a long-press on touch and differs between engines there, exposes the payload on `dataTransfer` to other windows and apps, accepts drops from outside the page, and draws a ghost image no design system can style.
4. **A drop carrying whatever the primitive sends, a node-id payload, an index-based reorder, or object payloads.** Not selected:
   - the first lets a crafted intent name any value;
   - a node-id payload leaks tree structure into action arguments;
   - an index is wrong once another revision inserts a row;
   - an object payload makes the host check more than one lookup.
5. **Declining LF-47.** Offered and not chosen.
6. **An `@scope` isolation mode.** Offered and not chosen. `@scope` became Baseline Newly available on 2025-12-09, outside the spec's Baseline 2024 floor. A light-DOM reset cannot stop a page rule with `!important`.
7. **A closed shadow root, or isolation only inside the custom element.** Not selected. Conformance drivers and assistive-technology tooling need to reach in, and an app that calls `mount` directly needs the same guarantee.
8. **Isolation only, without the element and the starter DOM registry.** Offered and not chosen.
9. **Register the element on import, pass options as JSON attributes, or ship the element as its own package.** Not selected. Registering on import is the global side effect the 0.4.0 decision objected to. Callbacks and sheets are not strings. The element is a few dozen lines with no dependency.

**Supersedes:** alternative 7 of [`2026-11-19-1143-rendering-additions-for-0-4-0.md`](2026-11-19-1143-rendering-additions-for-0-4-0.md), "A custom-element wrapper and starter DOM implementations for `/dom`". Both of its reasons have changed:

- Registration is now an explicit call, and importing the module registers nothing.
- Plan 048 shipped framework-free overlay helpers (`src/dom/overlay.ts`: focus trap and restore, dismissal, scroll lock, exit motion), so the starter's DOM overlays reuse them instead of re-implementing React Aria.
- LF-40 is now an adopter's embedding need.

## Rationale and Evidence

- **`@scope` Baseline.** The web-features explorer lists it as Baseline Newly available since 2025-12-09 (Firefox 146), which puts it outside the Baseline 2024 floor at `docs/spec.md:604`.
- **`@property` in shadow trees.** It is not registered in any engine: the `at-property-shadow` web-platform test fails everywhere. `CSS.registerProperty` from script registers globally. `src/css/design-system.ts:638` emits `@property --lf-m{syntax:"*";inherits:false}`, and without it `--lf-m` would inherit to children that set no motion.
- **`!important` across shadow boundaries.** For `!important` declarations the inner (shadow) context wins over the page. That is why the host reset uses `!important`, and why a light-DOM reset cannot do the same.
- **Incremental acceptance.** Plan 046 seeds a patched walk from the previous accepted record (`src/validate/tree.ts:312-318`). Surface-scope chords and drag payloads therefore live in that record, like `references` and `gated`, so a patch does not force a re-walk.
- **The host and `when`.** The host cannot evaluate `when`, so it accepts a payload from any `drag` in the served tree. The core accepts only rendered sources. Every value in the served tree is one the widget put there, which is the request's bar.
- **Citations.** The design note's §1 lists the tree facts re-checked against `a2a4d3e`, and plan 052's citations are amended to match.

## References

- [`plans/evidence/052-interaction-embedding-design.md`](../plans/evidence/052-interaction-embedding-design.md): the rules K/X/D/R/P/I/E/G, the four-laws table, the budgets and the spec text.
- [`plans/052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md`](../plans/052-Phase-7-Part-AM-Shortcuts-Drag-And-Drop-And-Embedding.md).
- [web-features explorer: `@scope`](https://web-platform-dx.github.io/web-features-explorer/features/scope); [web.dev, December 2025](https://web.dev/blog/web-platform-12-2025).
- [MDN `@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40property); [Mozilla bug 1884872](https://bugzilla.mozilla.org/show_bug.cgi?id=1884872); [Adobe shadow-DOM CSS compatibility, `@property`](https://shadow-dom-css.adobe.com/features/at-property).
- [Scope-extension decision](2026-12-05-1641-release-0-5-0-scope-extension.md); [styling and overlay decision](2026-12-01-1343-styling-and-overlay-additions-for-0-5-0.md) (plan 048's helpers).
- `plans/requests/clay-adoption-requests.md:210`; `docs/spec.md:25`, `:604`, `:606`, `:652`.

## Consequences

- **Plan 052 Tasks 2–9 proceed with these amendments:**
  - Tasks 2 and 4: the conflict and payload facts are kept in the accepted record.
  - Task 4: an unoffered drop is `emit-rejected` with reason `invalid-value`.
  - Task 6: `CSS.registerProperty` for `--lf-m`; `rem` and `@font-face` are documented limits; no `scope` mode.
  - Task 8: gains `meter` and `upload`.
  - Task 9: gains `dataTable`, `domImplementationsV2` and the React-free re-exports.
- **Plan 053** reads: no `@scope` mode within the Baseline 2024 floor, and the nested-surface limitation test stays for it.
- Every format addition is optional. No 0.4.1 stored document changes, and a 0.4.x validator rejects a document that uses an addition (fail closed).
- **New API members, each with a register entry in its task:**
  - `SurfaceSnapshot.shortcuts`;
  - `SurfaceCore.shortcut`;
  - `NodeContext.keys`, `drag` and `drop`;
  - the `SurfaceEvent` `shortcut-conflict`;
  - `MountOptions.isolation` and `sheets`;
  - the `/dom/element` subpath;
  - the starter's `/dom` entry and its optional peers.
- **Revisit if:**
  - an adopter needs key sequences or drags between surfaces;
  - the platform floor moves to Baseline 2025, which would make an `@scope` mode possible;
  - engines start registering `@property` from shadow trees;
  - the shadow-mode bench exceeds 1.10× for mount.

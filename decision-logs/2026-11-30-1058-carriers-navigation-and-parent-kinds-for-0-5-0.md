---
date: 2026-11-30 10:58
status: approved
decision_about: "The 0.5.0 carriers, navigation, URL-bound state and parent rule: local arrays, membership writes, object-carry arrays, the selection carry, navigate, urlState and parents"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: Carriers, navigation and parent kinds for 0.5.0

## Decision

Plan 047 builds the design in [`plans/evidence/047-carriers-navigation-design.md`](../plans/evidence/047-carriers-navigation-design.md). Its rules `A.*`, `M.*`, `C.*`, `S.*`, `N.*`, `U.*` and `P.*` are the contract for Tasks 2–8. Every item is **approved**:

1. **Local arrays (A, Task 2): approved.**
   - Items are non-nullable scalars, and string items are at most 256 characters.
   - `maxItems` is 1–256, and `uniqueItems: true` is required.
   - A new local capacity bound of 65,536 characters applies.
   - The schema language gains `uniqueItems: true` on arrays of scalars, so capabilities, state, carries and the host's re-check all enforce uniqueness.
   - No new tree operator: `$contains`, `$len` and `$at` already read arrays.
2. **Membership writes (M, Task 3): approved.**
   - `op?: "set" | "add" | "remove" | "toggle"` goes on `setLocal` and on `LocalWrite`.
   - An `add` at `maxItems` fails as `emit-rejected` with `invalid-local`, and nothing changes.
   - Ops are refused on scalar and selection keys.
3. **Wider carries (C, Task 4): approved.**
   - An object carry's properties may be bounded scalar arrays, and `bindAll` spreads them.
   - An array carry may set a local array.
   - `bindAll` on an array carry stays invalid.
4. **Selection carry (S, Task 5): approved.**
   - `carries: { selection: { items, maxItems } }` takes string or integer items.
   - The value is `{ mode: "include" | "exclude", keys }` with unique keys, and "select all" is `{ mode: "exclude", keys: [] }`.
   - The root export's `selectionSchema(items, maxItems)` builds the form, and targets are recognised by structure.
   - `local` may hold a selection, written whole.
5. **Navigation (N, Task 6): approved.**
   - `{ type: "navigate", to }` is renderer-delivered to `onNavigate(to, origin)` and never to `onIntent`.
   - The rule is `capabilities.navigation` (a `UrlRule`). Absent means no navigation, and `urlHosts` narrows it.
   - The manifest opts in with `navigate: true`.
   - With no `onNavigate`, `onEvent` gets `emit-rejected` with the new reason `no-navigate`.
   - Spec §8 Rule 1 is restated as in the design note.
6. **URL-bound state (U, Task 7): approved.**
   - A manifest `urlState` lists top-level state keys holding scalars or arrays of scalars.
   - `encodeUrlState` and `decodeUrlState` exchange unescaped string pairs, and the app's query serialiser percent-encodes them.
   - A bound key absent from the URL decodes to its `initialState` value, not `current`'s.
   - The whole decoded state is validated, and `options.prefix` keeps placements apart.
7. **Parent rule (P, Task 8): approved.**
   - A definition's `parents` lists its allowed direct parents.
   - A root node or a `when`-gated node is checked against its tree parent.
   - Adding `parents` to a kind, or removing an entry, is a major catalog change, and removing `parents` or adding an entry is minor.
   - The starter adopts it on `starter.ui@2` only.

The design names the manifest fields `navigate` and `urlState` and the catalog field `parents` for plan 053 (LF-56).

## Context

Synapta's 0.4.0 requests LF-43 (wider carriers) and LF-48 (navigation and URL-bound state), and the P2 backlog entry "Let definitions declare their parent kinds", were placed in 0.5.0 by the [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md). The carry list, the intent union and the catalog format are closed lists the spec fixes, so plan 047 Task 1 puts one design to the owner before any code. That scope decision had already settled two questions: per-deployment URL narrowing lives only on `compileValidator({ urlHosts })`, and the starter's narrowings go on `starter.ui@2`.

## Approval

- Proposed by: agent.
- Approved by user: Yes, on 2026-11-30.
- Approval evidence: the owner answered four questions.
  - Uniqueness: "Language keyword (Recommended)".
  - Absent URL key: "initialState (Recommended)".
  - Local selection: "Yes, written whole (Recommended)".
  - Everything else: "Approve all items".

## Alternatives Considered

1. **Uniqueness as a renderer-only rule.** Not selected: the host's schema re-check could not see duplicate selection keys or set members.
2. **An absent URL key keeps `current`'s value.** Not selected: going back from a filtered URL to the clean one would leave the filter set.
3. **No selection in `local`.** Not selected: every selection change would cost a host round trip before a bulk action.
4. **`navigate` as a host intent dispatched by `handleIntent`.** Not selected: the router is in the browser, and `Intent` must stay "what a host can dispatch".
5. **An app action such as `app.open` for navigation.** Not selected as the general form: it costs a round trip and an agent cannot learn it from the catalog. It stays available.
6. **Three new intent types for membership writes.** Not selected: one optional `op` field leaves every `setLocal` site unchanged.
7. **A higher array-carry ceiling instead of a selection carry.** Not selected: the value would still grow with the collection.
8. **Ancestor rules, or child rules only, for placement.** Not selected: a direct-parent list covers the known kinds with one lookup per node.

## Rationale and Evidence

- `$contains` already tests array membership (`src/template/expr/operators.ts:131-150`). 256 members cost 64 of the 256 evaluation steps (`RATE.arraySearch`, `src/template/expr/types.ts:28`; `FUEL`, `src/surface/bindings.ts:15`), so 256 is a safe ceiling.
- Local state today is 32 scalars with strings up to 256 characters (`src/formats/manifest.ts:123-162`). Without a capacity bound, 32 arrays would allow 2 Mi characters.
- The schema language's array form has no uniqueness keyword (`src/formats/language.ts:76`, `src/validate/schema.ts:168-186`), so a host could not re-check a set without one.
- A missing `confirm` already drops the emit and reports `emit-rejected` with `no-confirm` (`src/surface/core.ts:734-738`). `no-navigate` follows the same pattern.
- `checkUrl` and `narrowUrl` (`src/url.ts`) already validate URLs without the `URL` global and apply `urlHosts`, so navigation needs no second parser.
- `CompiledStructure` (`src/validate/structure.ts:28-47`) is the shared structure table every walk uses, which gives the parent rule one owner.
- Per law (spec §2):
  - nothing new runs code in the browser (law 1);
  - every new form is bounded before a renderer reads it (law 2);
  - no form reaches style (law 3);
  - local writes and navigation never reach the host as authority, and the host re-checks every value it receives (law 4).

## References

- [`plans/evidence/047-carriers-navigation-design.md`](../plans/evidence/047-carriers-navigation-design.md): the full design and its law tables.
- [`plans/evidence/037-interaction-design.md`](../plans/evidence/037-interaction-design.md): the 0.4.0 local-write, `fromLocal` and array-carry rules this design extends.
- [`plans/requests/synapta-0.4.0-requests.md`](../plans/requests/synapta-0.4.0-requests.md): LF-43, LF-48.
- [`decision-logs/2026-11-24-2209-release-0-5-0-scope.md`](2026-11-24-2209-release-0-5-0-scope.md); [`decision-logs/2026-11-26-0037-intent-boundary-for-0-5-0.md`](2026-11-26-0037-intent-boundary-for-0-5-0.md).
- `plans/backlog.md`: "Let definitions declare their parent kinds".

## Consequences

- Tasks 2–8 are amended as the design's §9 lists before they start:
  - Task 2 adds `uniqueItems` and the capacity bound;
  - Task 5 takes the helper name and the local selection;
  - Task 6 takes the field names and the `no-navigate` reason;
  - Task 7 uses `initialState` for absent keys and unescaped pairs;
  - Task 8 takes the finer catalog-change classification.
- `uniqueItems` is a schema-language addition. Every format that embeds the language accepts it, and a 0.4.x validator rejects a document that uses it.
- `SurfaceEvent`'s `emit-rejected` reasons grow by `no-navigate`, which the union's documented minor-release growth allows.
- This decision is revisited if a request needs a selection or local array above 256 members, a navigation target computed in the browser, or object or union state in the URL.

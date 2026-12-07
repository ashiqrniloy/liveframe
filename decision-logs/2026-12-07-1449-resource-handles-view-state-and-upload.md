---
date: 2026-12-07 14:49
status: approved
decision_about: "Plan 051: typed resource handles and a validated page path (LF-37), declared view state (LF-44), upload through the app (LF-49), and the starter's dataTable"
proposed_by: "agent (plan 051 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Resource handles, view state and upload for 0.5.0

## Decision

Plan 051 builds the shapes in [`plans/evidence/051-resource-design.md`](../plans/evidence/051-resource-design.md) as written:

- **Declared resources.** The capabilities document gains an optional `resources` map: `collection` entries hold a `row` object schema and `maxPage` (1–1,000), `file` entries hold `accept` and `maxBytes`.
- **The handle form and value.** The schema language gains `{ type: "handle", resource, of? }`. A handle value is exactly `{ "$handle": <1–512 characters>, "of": <resource name> }`. A capability form (source `result`, action `args`) must name `of`. A catalog definition must not (`invalid-document`), so a catalog stays independent of any deployment. The form is refused in manifest `params`, `state`, `context` and `local`, in a `row`, in an action `result` and in `viewState`. A wrong-kind or undeclared handle in a tree prop is `invalid-prop`.
- **Pages.** `/surface` validates every page the app's fetcher returns against the declared `row` schema, `maxPage` and a byte bound before it resolves the implementation's read. A failed page draws the node fallback and raises `resource-rejected`. No page read raises an intent.
- **View state.** A definition may declare `viewState` under plan 047's local-state bounds, except that arrays may repeat members. The surface validates writes and stored values, and `<Surface viewState onViewState>` lets the app persist it. It never reaches an intent, a tree or the host.
- **Upload.** An app-supplied uploader turns bytes into a `file` handle. An event may carry `{ handle: "file" }`. `handleIntent` takes `verifyHandle`, which runs immediately before `authorize`. Anything but `true` refuses the intent with reason `handle`, and without the hook an intent whose action declares a handle argument is refused (fail closed).
- **The starter.** A new `dataTable` kind with a `rowKey` prop, plus `meter` and `upload`. `table`, `tableRow` and `tableCell` are unchanged.
- **Budget.** Validating one 200 × 8 page is gated at 0.5 ms CPU.

## Context

LF-37, LF-44 and LF-49 of [`plans/requests/synapta-0.4.0-requests.md`](../plans/requests/synapta-0.4.0-requests.md) ask for a data path beside the tree, remembered primitive layout, and file upload. The [scope-extension decision](2026-12-05-1641-release-0-5-0-scope-extension.md) included all three in 0.5.0 and left two boundary questions to plan 051 Task 1: how law 2 holds on a second data path, and why the pieces are not product-shaped under spec §5 rule 3.

**Law 2.** The surface core, shared by both adapters, is the only route by which an implementation gets rows. It reads the handle from the node's validated props, calls the app's fetcher, and checks the answer with the compiled row check from the validator's facts. Only then does it resolve the read. A failed page rejects with pointer errors only, and the implementation never sees a row of it.

**Spec §5 rule 3.** The library adds a schema form, a validated read, a per-node value and an uploader hook. None of them names a product. The library still ships no grid. `dataTable` lives in the starter package, an example catalog. The rule stands unchanged.

## Approval

- Proposed by: the agent, in plan 051 Task 1.
- Approved by user: Yes, on 2026-12-07.
- Approval evidence: the owner chose the recommended option to each question:
  - handle form: "resources map (Recommended)";
  - starter kind: "New `dataTable` (Recommended)";
  - the rest of the note: "Approve as written (Recommended)".

## Alternatives Considered

1. **Row schema and page bound inline on the keyword** (the request's wording). Not selected: a handle value in a tree would not say which row schema its pages follow, so the wrong-kind check would need a digest stamped by the host.
2. **A `resources` map, with `of` allowed on catalog definitions.** Not selected: it ties a catalog to one deployment and needs a second check at `compileValidator`.
3. **Untyped string handles and host context only** (`plans/requests/clay-adoption-requests.md:209`). Not selected as the only answer: it has no schema, no page validation and no visibility to the widget or an agent. It stays legal for live primitives that read no rows through the library.
4. **Raising the node and byte limits.** Not selected: the cost stays linear in rows on the host, the wire and the browser.
5. **A grid kind in the library.** Not selected: spec §5 rule 3.
6. **The library fetching pages from a URL in the tree.** Not selected: the library would hold a network client and credentials (law 4).
7. **Changing `table` to accept a handle.** Not selected: `table` takes `tableRow` children with `min: 1`, and the catalog format has no rule that makes children depend on a prop.
8. **A page-validation helper an implementation calls.** Not selected: law 2 would depend on every primitive remembering to call it.
9. **Leaving the handle check to `authorize`.** Not selected: an app that forgets it dispatches a forged token. A dedicated hook can fail closed when it is absent.
10. **Declining LF-44 or LF-49.** Offered and not chosen.

## Rationale and Evidence

- **A widget can write a handle in `render()`.** The library cannot tell that handle from one a resolver issued, and plan 051 rule 2 forbids it from parsing or signing tokens. Such a handle grants nothing: the app's fetcher authorises every page as the viewer, and `verifyHandle` checks every handle in an intent. This corrects the plan's earlier claim that a handle in a tree always traces to a source answer.
- **View-state arrays may repeat members.** Column widths such as `[120, 120, 200]` repeat. Plan 047 required `uniqueItems` on local arrays so that `toggle` is its own inverse, and view state has no membership operations.
- **First measurement, 2026-12-07.** Bun on a Ryzen 9 PRO 7940HS at load average 35, using a scratch script over `compileSchema`. The compiled row check validates 200 × 8 rows in 66 µs, and a `JSON.stringify` size count takes 67 µs. 0.5 ms is about four times the sum.
- **No fetch cancellation.** `/surface` needs no non-ECMAScript globals (README runtime matrix), so it takes no `AbortSignal`.
- **The tree facts.** The design note's §1 lists them from the re-check against `f004f6b`, and plan 051's citations are amended to match.

## References

- [`plans/evidence/051-resource-design.md`](../plans/evidence/051-resource-design.md): the shapes, rules H/S/P/V/U/T/B, the four-laws table and the spec text.
- [`plans/051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md`](../plans/051-Phase-7-Part-AL-Resource-Handles-View-State-And-Upload.md).
- [Scope-extension decision](2026-12-05-1641-release-0-5-0-scope-extension.md), which included the rows and left the boundary questions to this task.
- [Carriers and navigation decision](2026-11-30-1058-carriers-navigation-and-parent-kinds-for-0-5-0.md), for the selection carry and the local bounds that view state reuses.
- [Styling and overlay decision](2026-12-01-1343-styling-and-overlay-additions-for-0-5-0.md), for zebra parity and the pinned column on `dataTable`.
- `docs/spec.md` §2 (the laws), §5 rule 3 (line 122), §14.
- `plans/liveframe-evaluation.md:169-171` (Tier C item 8, typed handles).

## Consequences

- Plan 051 Tasks 2–8 proceed with the amended shapes:
  - Task 2: `of` is required on capability forms and refused on definitions.
  - Task 5: view-state arrays drop uniqueness.
  - Task 6: `verifyHandle` runs after H7a and before `authorize`.
  - Task 7: `dataTable` gains `rowKey`.
  - Task 8: the gate is 0.5 ms.
- Every addition is optional. No 0.4.1 stored document changes, and a 0.4.x validator rejects a document that uses an addition (fail closed).
- **New API members:**
  - `SurfaceEvent` gains `resource-rejected`, `resource-failed`, `view-rejected`, `view-dropped` and `upload-rejected`;
  - `HostEvent`'s `intent-refused` reasons gain `handle`;
  - `<Surface>` and the DOM renderer gain `resources`, `pageBytes`, `viewState`, `onViewState` and `uploads`;
  - `IntentArgs` gains `verifyHandle`.

  Each gets a register entry in its task.
- **Revisit if:**
  - React Aria's virtualizer cannot drive a cursor chain with no total (Task 7 falls back to hand windowing);
  - the page-validation gate fails on a realistic page;
  - an adopter needs a handle in an action result or in widget state.

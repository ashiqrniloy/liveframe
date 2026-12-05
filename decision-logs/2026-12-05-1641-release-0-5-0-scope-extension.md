---
date: 2026-12-05 16:41
status: approved
decision_about: "The 0.5.0 scope extension: the request rows first scheduled for 0.6.0, the 2026-12-04 performance audit, the allowed breaks and plan 050's host-throughput design"
proposed_by: "agent (plan 050 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Extend 0.5.0 with the 0.6.0 rows and the performance audit

## Decision

This decision amends the [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md). The [hold decision](2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md) moved the 0.6.0 work into 0.5.0, and this log fixes its contents:

- **Rows.** All 20 request rows first scheduled for 0.6.0 ship in 0.5.0, each in the plan named below. Every row is `include`. None is deferred or declined.
- **Audit items.** Every item of the owner's 2026-12-04 performance audit is `include`.
- **Design note.** Plan 050's [host-throughput design note](../plans/evidence/050-host-throughput-design.md) is approved as written.
- **Baseline.** The [baseline](../plans/evidence/050-baseline.md) is the "before" figure for every plan 050 task.
- **Release.** Plan [056](../plans/056-Phase-7-Part-AQ-Release-0-5-0.md) releases all of plans 043–057 as one 0.5.0.

## Rows

| Row | Title | Plan | Disposition |
|---|---|---|---|
| LF-29 | Share one render across viewers with identical inputs | 050 (Task 3) | include |
| LF-31 | One tree is validated three or four times per request | 050 (Task 2) | include, reframed (see below) |
| LF-32 | Isolated-runner throughput | 050 (Tasks 4–7) | include |
| LF-37 | A data channel beside the tree: typed resource handles | 051 | include |
| LF-38 | Finer patch operations | 050 (Tasks 8–9) | include |
| LF-40 | Embedding: a custom element, a DOM starter registry, style isolation | 052 | include |
| LF-44 | Declared view state for primitives | 051 | include |
| LF-46 | Keyboard shortcuts | 052 | include |
| LF-47 | Drag and drop | 052 | include |
| LF-49 | File upload | 051 | include |
| LF-52 | Layouts as widgets: slot nodes, nested surfaces, cross-surface links | 053 | include |
| LF-53 | Template language: sort, group, aggregate, format, dependencies | 054 | include |
| LF-54 | Data-bound ephemeral surfaces | 054 | include |
| LF-55 | Customization records: placement revisions, scoped overrides, history | 053 | include |
| LF-56 | `classifyPackageChange` and placement rebase on upgrade | 053 | include |
| LF-57 | Editing an installed widget: read, patch, diff, propose | 055 | include |
| LF-58 | Repair during a stream, not after it | 054 | include |
| LF-59 | Agent context: a digest by kind, strict-mode schemas, an element check | 055 | include |
| LF-60 | An agent evaluation harness with published success rates | 055 | include |
| LF-61 | Live-data preview | 055 | include |

**LF-31 is reframed.** The request recorded validation at 65–77% of render time. The baseline measures it at 13–27% of `renderPlacement`'s main-thread CPU on `agent-home`. The plan's rule therefore put the row to the owner as `defer` or `decline`. The baseline also found another cost: without `previous`, R9 compiles a fresh validator on every call (1.07 ms CPU), and every new viewer pays it. That compile plus the repeated walk is about 2.2 ms of 11.6 ms. Task 2 is kept as one shared validator per `(install, package hash)` plus the record-based R9 skip, and it is measured against these figures, not against the request's.

## Performance audit of 2026-12-04

The owner's instruction of that day: "All of the changes and improvements should ship with 0.6.0". None of these items is a request row.

| Item | Plan and task | Disposition | Baseline evidence |
|---|---|---|---|
| Surface cost beside hand-written React, the context build, the core's heap per node, the responsive walk, the pass-through component, motion diff and style pass, the focus snapshot, the validator in V8 | 057, Tasks 1–10 | include | Plan 057 Task 1 re-measures these |
| Per-patch copies of the id index and id sets | 050, Task 9 | include | Copies are about 78% of a one-row `validatePatched` at 4,994 nodes |
| Fixed per-node costs of `render()` (`encodeSegment`, redundant freezes) | 050, Task 9a | include | `encodeSegment` 8.1%, `Object.freeze` 10.3% of `render()` |

An item may still move to `decline`, but only by the measurement rule of its plan, and only with the owner's word.

## Boundary decisions not settled here

| Boundary | Requests | Settled in |
|---|---|---|
| Spec §14 "layout shells" and nested surfaces | LF-52 | Plan 053 Task 1 |
| Spec §14 rule 2 (tools that install, place or approve stay the app's) | LF-57 | Plan 055 Task 1 |
| Law 2 and a second data path | LF-37 | Plan 051 Task 1 |
| Spec §5 "no product-shaped components" | LF-37, LF-44 | Plan 051 Task 1 |

## Breaks

- **Stored documents.** No stored document breaks. The hold decision's rule binds the extension: every 0.4.1 document stays valid with the same meaning. A change to a stored format is additive. A task that would need a break, even one a `liveframe migrate` step could carry, finds an additive form or goes back to the owner. Plan 056 fails the release otherwise.
- **API.** The extension may break the same groups as 0.5.0: host contracts, the runner contract, the renderer and emit ordering. Each break needs:
  - a `changed` or `removed` entry in `scripts/release/api/register-0.5.0*.json`;
  - a heading under "Breaking changes" in `docs/migration-0.5.md`;
  - a CHANGELOG line;
  - an adopter checklist, in the task that makes the break.
- **Additive shapes first.** The owning plan's Task 1 picks an additive shape wherever one holds.
- **Plan 050 makes no break.** Its additions are optional members (`HostWiring.renderCache`, `Runner.renderMany`, `QuickJsRunnerOptions.concurrency`), new exports (`renderCache`, `renderAll`, `RenderJob`, the `/runner-kit` validator accessor), a widened `HostEvent` and widened `PatchOp` and `diffTrees` signatures. The new patch operations (`prop`, `splice`, and a multi-node `insert`) are optional additions to `liveframe/tree-patch/1`. A client older than 0.5.0 rejects them, so a host opts in to them.

## Alternatives Considered

1. **Decline or defer LF-31 on the measured share.** Not selected. The per-call validator compile is a cost the request did not see, and Task 2's shared accessor is what removes it. Task 3's render cache also needs that accessor.
2. **An additive-only extension.** Not selected. Plans 053 and 054 may need a `changed` entry where no additive shape holds. The 0.5.0 break groups already cover those contracts.
3. **A separate decision log per plan 050 item.** Not selected. None of plan 050's items crosses a spec boundary, so one design note under this log is enough.
4. **Re-scope in plan 041's request decision.** Not selected. Plans 043–049 changed the tree and the measurements after that decision, so the scope is re-checked here against the current tree.

## Rationale and Evidence

- [`plans/evidence/050-baseline.md`](../plans/evidence/050-baseline.md) holds the seven rows. It was generated by `bun --conditions liveframe:source plans/evidence/050-baseline.ts` at load average 7.6 to 10.2 on a 16-thread Ryzen 9 PRO 7940HS. An earlier run at load 19 to 36 gave the same shares.
- [`plans/evidence/050-host-throughput-design.md`](../plans/evidence/050-host-throughput-design.md) holds the shapes. For each one it names the law it touches and the rejection test that holds it, and it lists the tree facts from the re-check of plan 050's citations.
- The request's Summary table (`plans/requests/synapta-0.4.0-requests.md`) and the [request scope decision](2026-11-22-1929-synapta-0-4-0-requests-scope.md) assign the rows to plans.

## Approval

- Proposed by: the agent, in plan 050 Task 1.
- Approved by the owner: yes, on 2026-12-05.
- Approval evidence: the owner chose each recommended option:
  - LF-31: "Include, reframed";
  - every other row: "Include all as planned";
  - API breaks: "Same groups as 0.5.0";
  - design note: "Approve as written".

## References

- [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md), which this log amends.
- [Hold 0.5.0](2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md).
- [Incremental acceptance](2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md), which handed on the multi-node insert and the every-change stream row.
- Plans [050](../plans/050-Phase-7-Part-AK-Scope-Extension-And-Host-Throughput.md) to [057](../plans/057-Phase-7-Part-AR-Client-Renderer-Cost-And-Memory.md).
- `docs/compatibility.md` § 0.5.0.

## Consequences

- Plans 051–055 and 057 may start their Task 1 once plan 049 Task 14 is done. Plan 057 Task 1 depends on this log.
- Plan 056's readiness review checks each row of this table against its plan's outcome.
- Revisit if a task finds that its row needs a stored-document break, or if a measurement shows an item no longer pays for itself.

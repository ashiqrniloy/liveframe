---
date: 2026-12-26 23:14
status: approved
decision_about: "The release that carries plan 059, and its open findings"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: Release the work for renderers without CSS in 0.6.0

## Decision

1. Plan 059 (`resolveDesign`, `NodeContext.recipe`, `surface.bundle.js`, `nativeRendererSuite`) ships in **0.6.0**, with the structure table it builds on. This does not start the release.
2. Two defects in what ships today are **fixed before 0.6.0**: the QuickJS runner's memory limit, which large buffers pass (F1), and the `paddingTop` an update in React can lose (F2).
3. The sheet defects F3 and F4 go to the backlog as P2.
4. The tests that fail on a busy machine get longer limits now (F8).
5. The suite's `unreachable` fixture field stays (F5), its documented limits stay (F6), and the release plan confirms the 2% limit on context build on a quiet host (F7).

## Context

Plan 059's impact analysis put eight findings to the owner and asked which release carries the work.

## Approval

- Proposed by: agent, on 2026-12-26, in four questions with a recommendation each.
- Approved by user: Yes
- Approval evidence: the owner chose "0.6.0 (Recommended)", "Before 0.6.0 (Recommended)", "Fix F8 now too" (the recommendation was to backlog F8 with F3 and F4) and "Accept all (Recommended)".

## Alternatives Considered

1. **A later release.** Not chosen: the structure table would ship without the functions that read it as values.
2. **Release 0.6.0 with F1 or F2 open.** Not chosen: F1 weakens the isolation promised for widgets nobody trusts.
3. **Remove `unreachable`.** Not chosen: a catalog with an entry for a drag state could then never pass.

## Rationale and Evidence

[Impact analysis](../plans/evidence/059-impact-analysis.md).

## Consequences

- F1 and F2 need a plan of their own before the 0.6.0 release plan can finish.
- The release plan names the new subpath in `docs/compatibility.md`.

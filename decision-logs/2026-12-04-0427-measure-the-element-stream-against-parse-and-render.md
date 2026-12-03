---
date: 2026-12-04 04:27
status: approved
decision_about: "What the streamElements 3× budget compares against"
proposed_by: agent
explicitly_approved_by_user: true
---

# Decision: Measure the element stream against `JSON.parse` + `renderElements`

## Decision

The two `streamElements` budgets in `bench/stream-elements.bench.ts` (a take per push, and one take) stay at 3×. They now divide the stream's total time by one `JSON.parse` of the same text plus one `renderElements`, paired in the same batch, instead of by `renderElements` alone. The expression row's stream ratio is unchanged.

## Context

Plan 049 Task 10 found `streamElements, a take per push` at 3.04× and 3.09× `renderElements` on two GitHub-hosted runner CPUs, and 3.05× on the owner's workstation, against a 3× limit. Plan 049 Task 10a profiled it (`bun --cpu-prof`, 3,000 streams). `push` was 78% of the time and `take` 18%. About 30% of the total was reading JSON text in JavaScript: `JSON.parse` of non-element containers, the reader's `feed`, `setMember`, `scanRaw` and `scanString`. The bench handed `renderElements` an already-parsed document, so it paid none of that. The per-take work that could be removed came to about 7%, short of the 13% needed for margin.

## Approval

- Proposed by: agent, as one of three options.
- Approved by user: Yes
- Approval evidence (2026-12-04): the owner chose "Compare to parse+render (Recommended)". The option read: "Keep 3×, but divide by JSON.parse + renderElements, which is what a host that waits for the whole text pays. That reads about 2.6× today. The budget's meaning changes, recorded in a decision log, the spec and the bench."

## Alternatives Considered

1. **Raise the limit to 3.5×.** Not selected: it relaxes a budget and keeps a comparison that charges the stream for reading text while the reference reads none.
2. **Remove the repeated per-take work and keep the comparison.** Not selected: it saves at most about 7%, so the budget would still miss on some runner CPUs.
3. **Parse an element object natively when it closes inside one chunk.** Not selected: it helps only large chunks. A model's stream arrives a few characters at a time, so it would move the bench and not the product.

## Rationale and Evidence

- A host that does not stream reads the text with `JSON.parse` and then calls `renderElements`. That is the work streaming replaces, so it is the fair reference.
- The bench already printed this floor ("JSON.parse + renderElements"). Now it is paired with the stream in the same batch, as `renderElements` was.
- Workstation, load average about 4: a take per push 2.48× and one take 1.83×. Before the change, the same host read 3.05× and 2.15×.

## References

- `bench/stream-elements.bench.ts`; `plans/evidence/049-scale-baseline.md` (class table).
- `plans/049-Phase-7-Part-AJ-Release-0-5-0.md` Tasks 10 and 10a; `plans/046-Phase-7-Part-AG-Incremental-Validation-Streaming-And-Hydration.md` Task 5.
- `plans/evidence/049-bench-attempt-1.md`, `049-bench-attempt-4.md`.

## Consequences

- The budget figures before and after this change are not comparable. Earlier records' "× renderElements" figures stay as they were recorded.
- Neither the spec nor the public docs state this ratio, so no doc changes. The spec's §7.2 contract is unchanged.
- The stream's own speed is unchanged. A regression in the reader or the take path still moves the new ratio.

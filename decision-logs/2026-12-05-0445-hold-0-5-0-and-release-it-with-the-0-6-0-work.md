---
date: 2026-12-05 04:45
status: approved
decision_about: "Release timing and scope of 0.5.0"
proposed_by: "user"
explicitly_approved_by_user: true
---

# Decision: Hold 0.5.0 and release it with the work planned for 0.6.0

## Decision

0.5.0 is not published now. The work of plans 043–049 is joined by everything planned for 0.6.0 (plans 050–055 and 057), and all of it ships as one 0.5.0. Plan 056 becomes that release. No 0.6.0 is planned.

## Context

Plan 049 Task 12 prepared `0.5.0-rc.1`. The bump commit `2428b0a` and the fix `7b9c74a` (plan 049 Task 11h) were pushed to `main`. CI failed once in the peer-floors step, which Task 11h fixed. The rerun passed every gating step but was cancelled at the job's 75-minute limit. No tag was pushed and nothing was published: npm's `latest` and `next` are `0.4.1` for all four packages. The owner then stopped the run and halted the release, because no host is waiting for 0.5.0.

## Approval

- Proposed by: the owner.
- Approved by the owner: yes.
- Approval evidence: "Stop the run. I think what I will do is I will halt 0.5.0 release entirely and publish 0.5.0 after all work for 0.6.0 as planned today is first done and then publish all of these as 0.5.0 as there is no host pressure at the moment. Update the plans accordingly as well". The owner then chose the three recommended options below.

## Details the owner chose

1. **The rc.1 bump is reverted.** All four packages return to `0.4.1`. The `0.5.0*.json` baselines and the `register-0.5.1*.json` registers generated from the rc checkout are deleted. The API gate goes back to comparing the checkout against the `0.4.1*.json` baselines through `register-0.5.0*.json`. Plans 050–055 and 057 record their changes in `register-0.5.0*.json`, `docs/migration-0.5.md` and `docs/adopters-0.5.md`. So the released 0.5.0 is described against what hosts run today, 0.4.1. The Task 11h peer-floor fix stays.
2. **Plan 056 releases 0.5.0.** Plan 049 closes after its Task 14 impact analysis. Its Tasks 12 and 13 (candidate and publish) move to plan 056, which becomes "Release 0.5.0". Plans 050 and 056 lose `0-6-0` from their file names.
3. **No stored-document break.** The [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md) still binds the combined release: every 0.4.1 document stays valid with the same meaning. The 0.6.0 plans allowed a stored-format break carried by a tested `liveframe migrate` step. That allowance is withdrawn. A task of plans 050–057 that would need such a break must find an additive form or return to the owner.

## Alternatives Considered

1. **Publish `0.5.0-rc.1` now and 0.5.0 after review, as plan 049 planned** — not selected. No host is waiting for it, and a second minor release follows soon.
2. **Keep the rc baselines as an internal checkpoint** — not selected. The release notes would then be built from two register sets, and the gate would compare against an API no host ever installed.
3. **Keep plan 049 open until everything is done** — not selected. Plan 049's own work is complete, and plan 056 already holds the release machinery.
4. **Allow stored breaks carried by `liveframe migrate`** — not selected. The 0.5.0 promise, that every 0.4.1 document stays valid, is simpler for hosts, and no planned 0.6.0 item needs to break it.

## Rationale and Evidence

- `plans/evidence/049-release-candidate.md` records the local candidate, the two CI runs and the cancellation.
- `gh run view 47408255345` failed at `peer-floors.ts` and was fixed by `7b9c74a`. `gh run view 47422496813` passed every gating step but was cancelled at the 75-minute `timeout-minutes` of `.github/workflows/ci.yml`.
- `npm view <package> dist-tags` reported `latest` `0.4.1` and `next` `0.4.1` for all four packages on 2026-12-05. Nothing at 0.5.0 exists on the registry, so no host has the rc API.

## References

- [0.5.0 scope decision](2026-11-24-2209-release-0-5-0-scope.md): the no-stored-break rule, which still binds.
- [Synapta request scope](2026-11-22-1929-synapta-0-4-0-requests-scope.md): it scheduled the 0.5.0 and 0.6.0 releases that this decision joins.
- `plans/049-Phase-7-Part-AJ-Release-0-5-0.md`, `plans/050-…`–`plans/057-…`, `roadmap.md` §2 Phase 7 and §3.

## Consequences

- The Synapta adoption gate is checked once, at the combined 0.5.0.
- The release is larger. Plan 056's readiness review, acceptance run and benchmark pass cover plans 043–055 and 057 together.
- The CI `check` job is near its 75-minute limit (72.5 to 75.8 minutes). The combined release adds suites, so plan 056 must handle it: raising `timeout-minutes` or splitting the job.
- Revisit if a host needs plans 043–049's work before plans 050–057 finish. 0.5.0 could then be cut from an earlier commit under the original plan 049 Tasks 12–13.

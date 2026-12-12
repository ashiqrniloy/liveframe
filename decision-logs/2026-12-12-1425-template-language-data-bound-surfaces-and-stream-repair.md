---
date: 2026-12-12 14:25
status: approved
decision_about: "Plan 054: template collection operators, case-insensitive matching, deterministic number and date formatting, template libraries (LF-53), data-bound ephemeral surfaces (LF-54), and stream error reporting with progressive references and fragments (LF-58)"
proposed_by: "agent (plan 054 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Template language, data-bound surfaces and stream repair for 0.5.0

## Decision

The design in `plans/evidence/054-template-data-stream-design.md` is approved. Each item was approved, changed or declined as follows:

1. **Collection operators: approved.** `$sort: { in, as?, by?, order? }` (number or string keys; strings by code point; stable; the library's own bottom-up merge sort with at most `n·⌈log₂ n⌉` comparisons, charged up front). `$groupBy: { in, as, index?, key }` returns `[{ key, items }]` in first-seen order. `$min` and `$max` take an array of numbers and return nothing when it is empty.
2. **`$count`: declined.** `{ "$len": { "$filter": … } }` gives the same result at the same step order. The digest teaches the idiom. LF-53's request for a counting form is answered by that idiom, and the template language owns it.
3. **Case-insensitive matching: approved.** One operator, `$lower`, in the template table and in `TREE_OPERATORS`. Its rule is ECMA-262 `String.prototype.toLowerCase` (Unicode default lowercase mapping, not case folding). The spec records the residual risk: results agree for characters encoded with the same case mapping in every engine's Unicode version. Charge: ASCII at 1/6 step a unit, the rest at 1/2.
4. **Formatting: approved, as records in source data.** `$formatNumber` and `$formatDate` take `[value, options, record]`. The library ships the arithmetic and `localeRecordSchema` and never calls `Intl`, `toLocaleString` or `Date`. The app declares a source whose result is that schema, binds its `locale` param to `context.locale`, and the host answers the record, with its own fallback, as the viewer. Dates are `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS[.fff]Z`, formatted in UTC or at an offset in minutes. IANA zones, plurals, messages and currency stay with the host.
5. **Template libraries: approved.** A template package may declare `exports` and `dependencies`. `$use: "<libraryId>/<Component>"` names an export of the library pinned by hash. Code and template libraries do not mix. 64 components per package and per root's reachable set; 16 `$use` hops across packages; graph bounds 32 packages and depth 4.
6. **Data-bound surfaces: approved.** The bound form is a template node (no `components`, no `$use`), rendered through `renderTemplate` by a new `/sdk` `renderBound(input, { data, state?, context? }, options)` against `ephemeralManifest({ sources })`. The caller declares the sources; a document cannot. A read of an undeclared source is `unknown-name` at the `$path`, with no new error kind. The streamed form is `streamElements({ …, bound })`, and the generators emit it with `generateTemplateSchema(…, { bound: true })` and `generateDigest(…, { bound: true })`.
7. **Stream repair: approved, default `"continue"`.** `push()` returns `{ changed, errors?, lateMember? }`. `errors` holds the dropped nodes' errors with `renderElements`' kinds, pointers and node ids, at most `maxErrors` over the stream. `onInvalid: "continue" | "stop"` defaults to `"continue"`, and `end()` is unchanged under it.
8. **Progressive references and fragments: approved.** A referencing node draws once its targets, and their ancestors that it does not share, have been accepted. Until then it holds its later siblings. Fragments under an element draw their children as they close. A member after `children` still ends progressive drawing, and `push()` says so with `lateMember`.

## Context

Plan 054 Task 1 required one design for LF-53, LF-54 and LF-58 before any build, because the operators, the bound form and the stream share one expression engine and one schema generator. Every change had to stay additive under the existing format ids (plan 043's stability rule, amended 2026-12-05: no stored-document break against 0.4.1). The design checks the plan's citations against `9bf6528` and corrects them.

## Approval

- Proposed by: agent (plan 054 Task 1 design note).
- Approved by user: Yes
- Approval evidence: on 2026-12-12 the owner answered the four approval questions with "Approve all (Recommended)" for items 1, 3 and 5–8, "Records as source data (Recommended)" for formatting, "Decline $count (Recommended)", and "\"continue\" (Recommended)" for the `onInvalid` default.

## Alternatives Considered

1. **Format with `Intl`**: rejected. ECMA-402 leaves locale data implementation-defined, so the same tree in every engine is impossible.
2. **Ship CLDR data**: rejected. Megabytes of data in a library that ships no formatter, on its own update cadence.
3. **Locale records in the capabilities document**: rejected. `renderKey` covers only the package hash and the inputs, so a changed record would serve stale cached trees.
4. **Locale records in each manifest**: rejected. Every package would duplicate locale data that belongs to the host.
5. **Engine `Array.prototype.sort`**: rejected. Its algorithm is implementation-defined (QuickJS's is not a merge sort), so step counts and the `limit-exceeded` point would differ between engines.
6. **A new `undeclared-source` error kind**: rejected. `resolvePath` already reports `unknown-name` at the `$path`, and plan 053 made the same choice.
7. **Element JSON with expression values**: rejected. It would need a second evaluator, and a `$`-key object prop already means something in element JSON.
8. **Default `onInvalid: "stop"`**: rejected. It would change today's behaviour.
9. **Recover an opened shell after a late member**: rejected. The build has already numbered the children under the shell's kind and key.

## Rationale and Evidence

- Measured worst renders (`plans/evidence/054-template-data-stream-cost.ts`): at the proposed rates, `$sort` (2.9–8 ns/step), `$groupBy` (≈7 ns/step), `$min`/`$max` and `$lower` cost no more per step than the nested-map baseline (6–10 ns/step). The default 1,000,000 steps therefore stays near 10 ms, inside plan 041's 50 ms gate.
- `plans/evidence/054-template-data-stream-probe.js`: Bun 1.4.5, Node 26.13.1 and QuickJS (quickjs-emscripten 0.32.0) give byte-identical `toLowerCase`, `toFixed` and code-point sort output on the Task 3 table.
- Unicode Stability Policies: Case Pair Stability (5.0+) holds. No policy freezes every lowercase mapping, hence the recorded residual risk.

## References

- `plans/evidence/054-template-data-stream-design.md`: the full design, the law table, the limits and the citation corrections.
- `plans/054-Phase-7-Part-AO-Template-Language-Data-Bound-Surfaces-And-Stream-Repair.md`: Tasks 2–9 amended to this decision.
- `requests/synapta-0.4.0-requests.md` LF-53, LF-54 and LF-58; `plans/backlog.md` "Give live filters a case-insensitive match" and "Draw `$ref` and fragment documents progressively in `streamElements`".
- `decision-logs/2026-11-29-0216-incremental-acceptance-pull-stream-and-hydration.md`: the `push()` object this widens.
- `plans/evidence/041-template-cost.md`; `plans/evidence/053-layout-and-customization-design.md` question 8.

## Consequences

- The closed operator table grows by seven rows (`$sort`, `$groupBy`, `$min`, `$max`, `$lower`, `$formatNumber`, `$formatDate`), and the tree allow-list by one. Every new form fails closed on a 0.4.x validator.
- The library takes on formatting arithmetic but still ships no locale data, and still resolves no source.
- Risks: an engine on an older Unicode version may lower a newly encoded character differently. A host must send a correct offset per instant, or format in the source across daylight-saving changes.
- Revisit if an adopter needs currency, plurals or IANA zones in templates, or if the stream-elements ratio passes 2.5× (bracket matching, P.7).

---
date: 2026-12-26 17:39
status: approved
decision_about: "The release that carries the catalog's structure table, and the open findings of plan 058"
proposed_by: "agent"
explicitly_approved_by_user: true
---

# Decision: Release the structure table as 0.6.0

## Decision

1. The catalog's `structure` table (plan 058) ships in **0.6.0**. This does not start the release: a release plan sets its scope, versions and gates.
2. The starter's larger `primitiveCss` is accepted (1,818 to 2,153 bytes gzipped, 18%, over the plan's 10% line).
3. Words that share a CSS property (`arrange` and `hug`; `cover`, `place` and `holds`; `lines` and `overflow`) are stated together by a state. Two states do not combine them.
4. The callout's tracks and the switch's thumb stay in app CSS, and the word `value` stays in the format.

## Context

Plan 058's impact analysis put eight findings to the owner and asked which release carries the work.

## Approval

- Proposed by: agent, on 2026-12-26, in four questions with a recommendation each.
- Approved by user: Yes
- Approval evidence: the owner chose "0.6.0 (Recommended)", "Accept (Recommended)", "Keep it (Recommended)" and "Accept all (Recommended)".

## Alternatives Considered

1. **0.5.1.** Not chosen: a host that takes a kind, variant or slot out of the starter's catalog must trim the table on upgrade, and 0.5.0 packages refuse a catalog that has it. A minor version says so.
2. **Group selectors to shrink the sheet.** Not chosen: it saves about 300 bytes once per page and changes the sheet's one form.
3. **A rule for each combination of states.** Not chosen: no catalog here has the case, and a state can name both words.

## Rationale and Evidence

[Impact analysis](../plans/evidence/058-impact-analysis.md) and [comparison](../plans/evidence/058-structure-comparison.md).

## Consequences

- The release plan renames `register-0.5.1*.json` to its own version, raises the starter's peer range (`~0.5.0` admits a version without `structureCss`), and writes the adopter and migration notes.
- Plan 059 may export `combineStates` with the resolved table.

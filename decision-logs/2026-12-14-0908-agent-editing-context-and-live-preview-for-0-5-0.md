---
date: 2026-12-14 09:08
status: approved
decision_about: "Plan 055: agent editing (open, patch, diff, propose hooks), catalog digest index and by-kind slice, strict structured-output schemas, check_elements, read-only live-data preview, open-overlay capture, and agent evaluation harness (LF-57, LF-59, LF-60, LF-61)"
proposed_by: "agent (plan 055 Task 1)"
explicitly_approved_by_user: true
---

# Decision: Agent editing, context, live preview and evaluation for 0.5.0

## Decision

The design in `plans/evidence/055-agent-authoring-design.md` is approved in full, with nothing declined:

1. **Spec §13 and roadmap Phase 8 restated; spec §14 rule 2 kept.** The authoring server still holds no store, dispatcher, credentials or data resolver of its own, and no operation or MCP tool installs, places, approves or dispatches. Optional host-supplied hooks (`loadPackage`, `proposeInstall`, `proposePlacement`, `resolvePreviewSource`) let the app decide inside each hook what an agent may see and what happens to a proposal; every returned value is untrusted until validated. Spec §14 rule 2 stands, with a clarifying sentence that `proposeInstall` and `proposePlacement` only hand a draft or placement input to the app's own proposal function and return its opaque `proposalId`.
2. **Missing host hooks: one additive error kind `not-offered`.** All six new MCP tools (`open_package`, `patch_template`, `diff_packages`, `propose_install`, `propose_placement`, `check_elements`) are registered unconditionally alongside the existing nine tools. When a required hook is absent, both `/authoring` and MCP fail closed with `LiveframeError["kind"] = "not-offered"` (`""` for hook-only operations, `/live` for `live: true`, `/a` or `/b` for `diff` with a `PackageRef`). Existing `capture_preview` keeps its 0.4.1 `not-found` for missing `preview()` or `capture`. No other plan should invent a second error kind for "host does not offer this".
3. **Opening installed packages (`open` / `open_package`, LF-57).** `loadPackage(ref)` may return `{ package, files?, entry? }`. The library verifies `package` against `ref: { id, version, hash }` via `verifyPackage` without executing widget code. For a code package, `files` and `entry` are returned (`sourcesAvailable: true`) only if `pack({ files, entry, manifest, scenarios }, ...)` succeeds with the exact same `hash`; otherwise they are omitted (`sourcesAvailable: false`) and unproved files are never returned. `PreviewSession` gains `adopt(pkg)`.
4. **Structural template patch (`patchTemplate` / `patch_template`, LF-57).** Pure host-API-free `patchTemplate(template, operations)` in `src/template/patch.ts` applies `set`, `insert` and `remove` by RFC 6901 JSON Pointer (1–64 operations, ≤ 256 KiB payload checked before work, prototype segments refused), then packs via `session.update()` so every install check runs and a failed patch keeps the previous draft.
5. **Package diff (`diff` / `diff_packages`, LF-57).** Compares `"draft"` or `PackageRef` sides via `classifyPackageChange` (plan 053), per-scenario `diffTrees` (256 KiB patch bound), and optional side-by-side capture pairs whose combined cells fit `maxCaptureCells`. Leaves `state.packed`, `state.current`, and `session.intents()` untouched. `diffPlacement` and `rebasePlacement` stay with the app's proposal hooks (law 4).
6. **Digest index and by-kind slice (`generateDigest`, LF-59).** Adds `{ index?: boolean, kinds?: readonly string[] }` to `DigestOptions`, CLI `--index`/`--kinds`, and MCP `generated_types`. Reuses `digestKind` untouched; unknown kinds throw `LiveframeFailure` (`unknown-component` at `/kinds/<i>`); starter publishes `./catalog.index.md` and `./catalog.v2.index.md`; `gen:check` budgets are 10,000 (proof index), 12,000 (starter index) and 4,000 (3-kind slice).
7. **Strict structured-output schema and normaliser (LF-59 & backlog; amended 2026-12-15 by owner approval).** `generateElementsSchema` and `generateTemplateSchema` gain `{ strict?: boolean, depth?: number }` (`1..12`; default `2` elements / `3` templates). Live testing against Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`, 2026-12-15) proved that per-kind discriminated-union unrolling (`25–38 kinds × depth` and `45` separate operator branches) exceeds Anthropic's compiled-grammar ceiling (`400 The compiled grammar is too large`) even at `depth=1`. With explicit owner approval on 2026-12-15, strict mode uses a cross-provider **flat node-table + uniform-operator** schema (`{ nodes: [{ id, parent, kind, variant, props, style, events, attrs/directives }] }`, `enum`-constrained kind/variant/prop/style/event/operator names, uniform `{ $op, args }` expressions, components via `parent: "@Name"`, arbitrary tree depth, `depth` bounding value/expression nesting `1..12`), enforced against both Anthropic Claude (≤16 union properties, 0 optional parameters) and OpenAI (≤5,000 properties, ≤1,000 enum values, ≤120,000 string chars, ≤10 static nesting levels) limits. `normalizeStrictElements` and `normalizeStrictTemplate` in `src/sdk/strict.ts` reconstruct ordinary nested documents while leaving catalog validation to `renderElements`/`validateTemplate` (law 2). Existing `--structured-subset` is unchanged.
8. **Check element JSON and bound surfaces (`checkElements` / `check_elements`, LF-59).** Validates ordinary element JSON via `ephemeralManifest` + `renderElements`, and plan 054's LF-54 data-bound surfaces (when `sources` is given) via `checkBound` + `validateTemplate` (and `renderBound` when `data` is given). Undeclared sources report `unknown-name` per plan 054's decision (no `undeclared-source` kind).
9. **Read-only live-data preview (`resolvePreviewSource`, LF-61).** Added to `createPreview`, `AuthoringOptions` and `AuthoringConfig`; activated by `live: true` on `render_scenarios` and `capture_preview`. Reuses `bindSources`, validates every returned value against `capabilities.sources[source].result` before the widget sees it (failing closed with typed errors, never leaking thrown hook text), and never dispatches actions.
10. **Open-overlay capture (backlog).** `local` is passed on capture options (`capturePreview`, `capture`, `<Preview local>`, URL param), not on stored `Scenario` records. `<Surface>` / `/dom` gain an optional validated `initialLocal` override, and each preview cell wraps `<Surface>` in a `position: relative; transform: translate(0); isolation: isolate` containing block so `position: fixed` overlays stay scoped to their cell.
11. **Agent evaluation harness (LF-60).** Repository-only under `scripts/agent-eval/` (not published), using Bun's built-in `fetch` with zero new `devDependencies`. Two model families: **Anthropic Claude** and **OpenAI**. TSX tasks run only under isolated `quickjsRunner()`.

## Context

Plan 055 Task 1 required one approved design across LF-57, LF-59, LF-60, LF-61 and two scheduled backlog items before Tasks 2–12 begin, because `open`, `diff`, `propose_*` and `live` share `PackageRef`, `AuthoringHooks`, the missing-hook error kind and the §13/§14 boundary. Every library change remains additive under existing format ids (plan 043's stability rule, amended 2026-12-05). Citations were re-checked against `e93eb0e` after plans 049–054.

## Approval

- Proposed by: agent (`plans/evidence/055-agent-authoring-design.md`).
- Approved by user: Yes.
- Approval evidence: on 2026-12-14 the owner answered all four approval questions:
  - Overall design & restating §13 (keeping §14 rule 2): `(Recommended) Approve full design and restate §13 (keep §14 rule 2)`.
  - Missing host hooks: `(Recommended) Register every tool and add one additive error kind: not-offered`.
  - Eval harness provider dependencies: `(Recommended) Use Bun's built-in fetch with zero new devDependencies`.
  - Two model families for Tasks 7 & 12: `(Recommended) Anthropic Claude + OpenAI`.

## Alternatives Considered

1. **Give authoring a `Store` directly.** Rejected: a store read has no viewer identity or policy, and spec §13 keeps the server storeless (law 4).
2. **Store `.ts`/`.tsx` source files inside `liveframe-package/1`.** Rejected: changes what package hashes cover and enlarges every stored package for an authoring-only need.
3. **Return the bundled module (`pkg.code`) as "source" in `open`.** Rejected: bundled output cannot be re-packed cleanly as a draft.
4. **Decline `resolvePreviewSource` or all host hooks to keep §13 strictly fixture-only.** Not selected: hosts need agents to edit installed packages, preview real edge-case data read-only, and hand over the exact previewed hash as a proposal, all under host-enforced policy inside the hooks.
5. **Hide unconfigured MCP tools from `tools/list`, or reuse `not-found` for missing hooks.** Rejected: breaks "one surface, two faces", leaves `live: true` and `diff` needing a typed error anyway, and conflates "host does not offer `loadPackage`" (`not-offered`) with "package missing" (`not-found`).
6. **Add a `local` field to stored `Scenario` records for open-overlay capture.** Rejected: changes `liveframe-package/1` for a capture-only need.
7. **Add official provider SDKs as `devDependencies` for `scripts/agent-eval/`.** Rejected: Bun's built-in `fetch` avoids new dependencies and lockfile churn for repository-only evaluation scripts.
8. **Add a new `undeclared-source` error kind in `check_elements`.** Rejected: plan 054 (`2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md`) already settled `unknown-name` for undeclared sources.

## Rationale and Evidence

- `src/formats/package.ts:44`: `WidgetPackage` holds `code?: string` or `template?: Template`, confirming code packages have no source files.
- `docs/spec.md:1736` and `docs/compatibility.md:251`: `LiveframeError["kind"]` is an open union where minor releases may add kinds (`not-admitted` in plan 043, `stale-patch` in 0.2.0).
- Measured digest sizes at `e93eb0e`: `packages/starter/src/catalog.digest.md` is 23,801 chars (99.2% of 24,000) and `catalog.v2.digest.md` is 23,992 chars (99.97%), whereas 1-line index entries for all 38 starter kinds total 3,562 chars (~7,100 chars full index).
- `src/react/renderer.tsx:571-603`: each `<Surface>` already mounts its own `<div data-lf-portal="" />` inside `<section data-lf-cell>`, so per-cell CSS containment (`position: relative; transform: translate(0); isolation: isolate`) isolates `position: fixed` overlays without a second portal architecture.
- `src/__tests__/api-stability.test.ts:117` (`baseline_0_4_1_matches_the_checkout_through_the_0_5_0_register`) passes at `e93eb0e`.

## References

- `plans/evidence/055-agent-authoring-design.md` — full design (`A.*`, `O.*`, `P.*`, `D.*`, `R.*`, `G.*`, `S.*`, `C.*`, `L.*`, `V.*`, `E.*`), bounds table, security matrix, spec wording and `e93eb0e` citation audit.
- `plans/055-Phase-7-Part-AP-Agent-Editing-Context-And-Evaluation.md` — Tasks 2–12 amended to this decision.
- `plans/requests/synapta-0.4.0-requests.md` — LF-57, LF-59, LF-60, LF-61; `plans/backlog.md` — strict template schema and open-overlay capture.
- `decision-logs/2026-10-22-0902-authoring-mcp-server-for-coding-agents.md`, `decision-logs/2026-10-24-2330-authoring-mcp-server-contract.md`, `decision-logs/2026-11-19-2034-agent-ui-additions-for-0-4-0.md`.
- `decision-logs/2026-12-12-1425-template-language-data-bound-surfaces-and-stream-repair.md` — `unknown-name` for undeclared sources, bound surfaces.

## Consequences

- `LiveframeError["kind"]` grows by one additive kind (`not-offered`); `/authoring` grows from 9 to 15 operations, mirrored by 6 new MCP tools.
- Spec §7.2, §7.5, §10, §13, §14 and roadmap Phase 8 update in the tasks that ship each feature; §14 rule 2 remains in force.
- `package.json` takes zero new dependencies or `devDependencies` for plan 055.
- Tasks 7, 11 and 12 look up current Anthropic Claude and OpenAI API endpoints, model ids and structured-output rules via `find-docs` before writing code (no `claude-api` skill is installed in this environment).
- Revisit if an adopter needs open overlays stored directly on `Scenario` records or needs a third provider adapter in `scripts/agent-eval/`.

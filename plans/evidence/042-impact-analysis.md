# Plan 042 impact analysis — 0.4.1

Swept on 2026-11-24 after Tasks 1–10. The sweep covers the whole 0.4.1 release: plans 041 and 042, the four packages published at `0.4.1` ([release record](042-release.md)), their registry archives, and the outsider docs. Plan 041's own sweep is [041-impact-analysis.md](041-impact-analysis.md); this one does not repeat its per-task law table. It checks what plan 042 added (docs, one bench, tests, the release scripts and the peer-floor rule) and what the release as a whole now promises adopters. "0.4.0" is the `v0.4.0` tag and "0.4.1" the `v0.4.1` tag (`1079399`).

## Twelve impact areas

| Area | Impact and evidence |
|---|---|
| 1. Spec | Plan 041's spec changes (§7.5 widget exceptions and `debug`, §7.6 step and node charges and the install minimum expansion) are in the `v0.4.0..v0.4.1` diff of `docs/spec.md`. Plan 042 changed one sentence: §13's companion peer range is now `~<own version>` (`~X.Y.Z`, `~X.Y.Z-0` for a prerelease; `docs/spec.md:1710`), from the [peer-floor decision](../../decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md). The streaming guide changed docs only, and `streamElements` is unchanged (§7.2). No spec sentence describes behaviour that shipped differently. |
| 2. Public API and formats | `register-0.4.1.json` holds 16 entries, all `added` or `widened`; `register-0.4.1-starter.json` is empty. The installed API of all four `0.4.1` archives matched the 0.4.0 baselines through the registers with zero differences ([release record](042-release.md)). Every register entry has a CHANGELOG line (`CHANGELOG.md:9-46`): `limits.nodes` on `validateTemplate`, `pack` and `VerifyOptions`, the eight corpus files, and `debug` on `LiveframeError`, `RunnerOptions`, `RenderModuleOptions`, `RenderOptions` and `HostWiring`. Formats keep `liveframe/1`; no schema under `schemas/` changed. The one contract change is the companion peer floor (`~0.4.1`), a `Changed:` entry with an action. It leaves one npm-admitted pairing unproved: 0.4.0 companions peer on `~0.4.0`, which admits core 0.4.1, and the 0.4.0 QuickJS runner misreports two limits on it (F2, F3). |
| 3. Four laws | See the table below. Plan 042 changed no runtime code under `src/` or `packages/*/src`, so it adds no path for widget code, colour, raw CSS or authority. The release's law changes are plan 041's and are reviewed there. |
| 4. Validation | No new input. The documented streaming loop validates every update in the client (`docs/sdk.md:281`), and its test runs the loop as written (`src/__tests__/sdk-guide.test.ts`). `versions.ts` now refuses a companion peer range that is not the release's own patch (`version_problems_require_the_release_patch_as_the_peer_floor`). |
| 5. Styling | None — neither plan touched themes, recipes, design systems or CSS projection. |
| 6. Interaction tiers | None from plan 042. Plan 041 Task 9's refused-intent fix is the release's only change, reviewed in its sweep. |
| 7. Performance | The patch is proved by Task 7's [loaded-host record](042-bench-attempt-loaded.md), accepted as partial by [owner decision](../../decision-logs/2026-11-24-0103-close-plan-042-task-7-on-partial-benchmark-evidence.md). Both new gates held under load 15–33: LF-18's worst render 5.192 ms against 50 ms, the worst operator 9.38 ns/step against 25, and LF-34's 64 pairs all hitting at 0.4114 ms. The five wall-clock stages that failed under load passed on single reruns, and no threshold changed. The [stream-loop baseline](042-stream-loop-baseline.md) records the 0.4.0 loop at 822 ms (1,003 nodes) and 17.7 s (4,003 nodes) against the coalescing loop's 11 ms and 120 ms; it is the figure plan 046 must beat. The quiet-host rerun stays open in the backlog (LF-41, plan 049). |
| 8. Portability | Plan 042 added no runtime import. The core stays host-API-free. `bench/stream-loop.bench.ts` and the test fixture live outside the published `src` entry points. CI on the release commit passed all three engines ([run 45395673647](https://github.com/ashiqrniloy/liveframe/actions/runs/45395673647)), and the protected publish job ran `bun run check` before it published ([run 45395673978](https://github.com/ashiqrniloy/liveframe/actions/runs/45395673978)). |
| 9. Agent authoring | Task 8's fresh agent completed all four 0.4.1 paths from the installed docs and MCP tools ([agent acceptance](042-agent-acceptance.md)). Its findings are disposed: A1–A3 in the P2 [streaming-guide entry](../backlog.md#make-the-streaming-guides-loop-self-contained-and-exact) (plan 046), A4–A6 in the P3 [limit-error entry](../backlog.md#give-limit-errors-the-size-that-tripped-them), A7–A8 no action. |
| 10. Docs and examples | `docs/security.md`, `docs/security-checklist.md`, `docs/sdk.md`, `CHANGELOG.md` § 0.4.1, `docs/compatibility.md` § 0.4.1 and `docs/adopters-0.4.md` § 0.4.1 shipped in the archive. The registry guide and the registry demo (78 of 78) passed. Three gaps: the checklist leaves out two text channels that plan 041 handed to it (F1); the upgrade notes say a companion needs the new core but not that the new core needs the new companions, and the adopter notes do not mention the peer change (F2); and one CHANGELOG sentence lacks its full stop (F4). |
| 11. Conformance | `git diff --name-status v0.4.0 v0.4.1 -- conformance` lists eight files, all `A` (plan 041 Task 5's four template cases with their documents). No existing corpus, hash or patch file changed. Each addition is registered as `added`. |
| 12. Reference hosts | Synapta's 0.4.0 evaluation is the source of every 0.4.1 item. `docs/adopters-0.4.md` § 0.4.1 lists each request, and its "Not delivered" table schedules the rest for 0.5.0 and 0.6.0. The checklist names the app's duty for each security request not delivered (LF-19, -20, -22, -23, -28, -33). Clay is unaffected: no styling or renderer change. |

## Four laws across plan 042's changes

| Change | Laws | Result |
|---|---|---|
| `docs/security.md` corrections and the `0.4.1 audit` (Task 2) | 2, 4 | Every corrected statement cites a test, and `security_guide_corrections_each_cite_a_test` and `security_guide_citations_name_existing_tests` fail if a citation is lost or renamed. |
| `docs/security-checklist.md` (Task 3) | 1–4 | Re-read against what shipped; see below. |
| The streaming guide's loop and `bench/stream-loop.bench.ts` (Task 4) | 2 | The client still validates every update before it draws. The loop changes how often the host sends, not what the client accepts. |
| `scripts/release/versions.ts` and `archive-gate.ts` peer rule (Task 9) | — | Release tooling. The peer floor keeps a 0.4.1 runner off core 0.4.0, where its limit classification would fall back to `render-failed`. The rule does not reach the opposite pairing (F2, F3). |
| `scripts/release/acceptance.ts`, `scripts/agent-acceptance/` (Tasks 6, 8) | — | Repository tooling, not in any archive. Law 4 in Task 8: the 13 MCP calls were all `pack_draft` or `render_scenarios`. |

## The checklist against what shipped

Each row of `docs/security-checklist.md` was re-read against the `v0.4.1` source. `checklist_rows_each_link_a_test_or_a_request` and `security_guide_citations_name_existing_tests` passed on the release commit, so every cited test exists.

- No row claims a check the release does not make. The checked claims include: `templateRunner()` has no wall-clock timeout (`src/preview/template.ts:38-61`); `hash-mismatch` does not catch a recomputed hash (`hash_mismatch_detects_a_stale_hash_and_not_a_recomputed_one`); `quickjsRunner()` bounds time, memory and stack; `HostEvent`s carry no thrown text (`thrown_widget_text_never_reaches_a_host_event`).
- Two text channels that reach an MCP client are missing (F1):
  - Authoring and the MCP tools request `debug`, so up to 1,000 characters of thrown widget text, which can hold render inputs, reach the MCP client. `docs/mcp.md:40-42` says so; the checklist's "Agent drafts under `liveframe mcp`" row (`docs/security-checklist.md:23`) does not.
  - `capturePreview` returns the message of an error thrown by the config's own `preview()` as `not-found` (`src/authoring/index.ts:497`). Plan 041's impact analysis handed this to plan 042's checklist ("should list it as operator text that reaches an MCP client"), and the checklist does not list it.

## Old companions on the new core

`~0.4.0`, the peer range of every 0.4.0 companion, admits core 0.4.1, so npm and Bun install that pairing without a warning. Run on 2026-11-24 in a scratch worktree of `v0.4.1` with each companion's `src` reset to `v0.4.0` (`git checkout v0.4.0 -- packages/<name>/src`, then `bun test --conditions liveframe:source packages/<name>`), load 10–11:

| Companion 0.4.0 on core 0.4.1 | Result |
|---|---|
| `@arnilo/liveframe-runner-quickjs` | 36 pass, 3 fail: `quickjs_memory_bomb_limit_exceeded`, `quickjs_stack_overflow_limit_exceeded` and `runner_isolation_deep_recursion` return `render-failed` (`Widget threw InternalError`) instead of `limit-exceeded`. The control run (0.4.1 runner, same worktree) passed 40 of 40. |
| `@arnilo/liveframe-a2ui`, `@arnilo/liveframe-starter` | 98 pass, 0 fail. |

The cause mirrors the rc.1 finding. Core 0.4.1's runner kit replaces a thrown widget's message with the fixed `Widget threw <name>`, and the 0.4.0 runner still reads its limit from the message text (`packages/runner-quickjs/src/result.ts` at `v0.4.0`). The render is still refused, so no law is broken, but a host that upgrades only the core gets the wrong error kind for two limits. A 0.4.0 runner also keeps 0.4.0's handling of thrown text, and a 0.4.0 A2UI converter keeps 0.4.0's unbounded data writes, because those LF-21 and LF-25 fixes ship in the companions. The 0.4.0 ranges are published and cannot change, so the remedy is the upgrade notes (F2) and a gate for later patches (F3).

## Findings and dispositions

| ID | Finding | Disposition |
|---|---|---|
| F1 | The checklist's "Agent drafts under `liveframe mcp`" row (`docs/security-checklist.md:23`) leaves out two text channels to an MCP client: widget exception text in `LiveframeError.debug`, which authoring requests (`docs/mcp.md:40-42`), and the operator's `preview()` error message (`src/authoring/index.ts:497`), which plan 041 handed to this checklist. | Executed in Task 11a: the row names both, with a test for each. |
| F2 | `docs/compatibility.md:25` says a companion upgraded to 0.4.1 needs core 0.4.1, but not the reverse. `docs/adopters-0.4.md:72` does not mention the peer change at all. A host that upgrades only the core keeps 0.4.0's QuickJS thrown-text handling and A2UI write bounds, and its 0.4.0 QuickJS runner reports memory and stack limits as `render-failed` (table above). | Executed in Task 11a: the compatibility notes, the adopter notes and the CHANGELOG `Changed:` entry say to upgrade all four packages together, and why. |
| F3 | No release gate runs the previous patch's companions on the new core, the pairing an old `~X.Y.Z` range admits. `scripts/release/peer-floors.ts` and `archive-gate.ts --package` test each companion with its own core version only. | Backlog P3: add the pairing to a release gate, or record that an old companion on a new core is unsupported. |
| F4 | `CHANGELOG.md:35`: "See the [corpus guide](…) Each case" lacks a full stop. | Executed in Task 11a. |

The owner approved every recommended disposition on 2026-11-24: “Approve all (Recommended)”. F1, F2 and F4 were executed in Task 11a. F3 is the P3 backlog entry [Run the previous patch's companions on the new core in a release gate](../backlog.md#run-the-previous-patchs-companions-on-the-new-core-in-a-release-gate).

## Verification

- `git diff --name-status v0.4.0 v0.4.1 -- conformance`: eight additions, nothing modified.
- `timeout 600 bun scripts/release/acceptance.ts --plans 041-042 …` to a scratch file before this task's evidence existed: 156 pass, 27 pending, 12 n/a, 0 fail, 0 unmapped.
- The companion pairing runs above.
- After Task 11a, the regenerated [acceptance log](042-acceptance.md) has 199 rows: 166 pass, 20 pending (bench rows only, on `042-bench.md`), 13 n/a, 0 fail and 0 unmapped.

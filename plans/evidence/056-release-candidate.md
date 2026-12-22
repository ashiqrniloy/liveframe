# 0.5.0-rc.1 release verification

## Local candidate

All four packages are at `0.5.0-rc.1`. The three companions peer on `~0.5.0-0`, the release patch's prerelease range under the [companion peer-floor decision](../../decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md). The four `0.5.0*.json` baselines are generated from the bump checkout. The four `register-0.5.1*.json` registers are `[]`.

```sh
bun install --lockfile-only
bun run build
for pair in .: packages/runner-quickjs:-runner-quickjs packages/starter:-starter packages/a2ui:-a2ui; do
  bun scripts/release/api-surface.ts "${pair%:*}" \
    --out "scripts/release/api/0.5.0${pair#*:}.json" --from "v0.5.0-rc.1 checkout"
done
```

| Baseline | Exported declarations |
| --- | --- |
| `0.5.0.json` | 415 |
| `0.5.0-starter.json` | 168 |
| `0.5.0-a2ui.json` | 6 |
| `0.5.0-runner-quickjs.json` | 3 |

| Command | Result |
| --- | --- |
| `bun run release:versions --tag v0.5.0-rc.1` | `4 packages at 0.5.0-rc.1` |
| `bun test --conditions liveframe:source src/__tests__/api-stability.test.ts src/__tests__/workspace.test.ts` | 35 passed, zero failures. All four checkouts match their 0.5.0 baselines through the 0.5.1 registers. The 0.4.1 baselines match the 0.5.0 baselines through the 0.5.0 registers. |
| `bun run check:static` | Passed: build, generated-file checks, typecheck, lint and format check (13 lint infos, no fixes). |

A local `bun run check` did not pass on the workstation while other projects' Rust builds held load average at 16–110: its browser suites timed out and then reported a closed browser (`proof_host_passes_the_renderer_browser_cases` hit the 120 s limit). The tag's protected Publish workflow ran `bun run check` on a clean GitHub-hosted runner and passed: 3,440 passed, 6 skipped, 0 failed across 3,446 tests in 253 files.

## Registry preflight

On 2026-12-22, `npm view <package> dist-tags --json --prefer-online` returned `latest` `0.4.1` and `next` `0.4.1` for all four packages, and `npm view <package>@0.5.0-rc.1 version` returned `E404 No match found for version 0.5.0-rc.1` for each.

There is no new package to claim: the [gates decision](../../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) lists the four packages of `packageDirs()`, and LF-40 shipped as subpaths, so no `0.0.0-stage` claim and no new trusted publisher are needed. npm trusted publishing was re-checked with Context7 on 2026-12-22 against `/npm/cli/v12.2.1` and `/websites/npmjs`: `npm publish` and `npm dist-tag` are independent permissions, a new publisher configuration must complete its first publish within two days, and dist-tag operations over OIDC need npm ≥ 11.21.0 or ≥ 12.2.0; `publish.yml` still pins `npm@12.2.1` for `npm dist-tag add`. The four packages' trusted publishers were confirmed by the owner on 2026-12-05 (recorded in plan 049 Task 12 and the plan 056 Task 1 handoff), with both **Allow npm publish** and **Allow npm dist-tag**. `npm trust list` requires an interactive npm login and returned `401 Unauthorized`, so the settings cannot be read non-interactively; the owner's confirmation stands and the candidate's Publish workflow verified `npm publish` through OIDC with provenance.

## Publish workflow

Tag `v0.5.0-rc.1` was pushed at candidate commit `785564b` (the tag was moved to include two prerequisite fixes below before any package was published). The protected `release` deployment was approved with the owner's Task 9 go, and [Publish run 51022206621](https://github.com/ashiqrniloy/liveframe/actions/runs/51022206621) passed.

Two earlier attempts on the same candidate did not publish anything:

1. [Run 51004292141](https://github.com/ashiqrniloy/liveframe/actions/runs/51004292141) at `a63ebc9` was cancelled by the job's 45-minute `timeout-minutes` during `bun run check`, after the full check step had run past 44 minutes; the full suite now runs about 44 minutes in the publish job before the other release gates. Commit `5713a1d` raised the publish job timeout to 75 minutes (the CI `check` job split of Task 2 is unchanged; no test or gate is skipped).
2. [Run 51012887417](https://github.com/ashiqrniloy/liveframe/actions/runs/51012887417) at `5713a1d` failed `acceptance_map_covers_every_bullet_of_plans_050_to_055_and_057` on a clean runner: `plans/evidence/056-acceptance-map.json` cited three proof paths under `.claude/skills/liveframe-execution/references/`, the repository's absolute symlink, which is absent on a clean checkout. Commit `785564b` pointed them at the tracked `.agents/skills/liveframe-execution/references/` files; locally `bun test --conditions liveframe:source src/__tests__/acceptance-script.test.ts` passed 11 tests.

The successful run's steps:

| Step | Result |
| --- | --- |
| `bun run check` | 3,440 passed, 6 skipped, 0 failed (3,446 tests, 253 files; 2,962 s). |
| Corpus replay, bundled audit, SBOM, archive gate | Passed; core gate 16 steps (8.5 s), A2UI 2 (3.3 s), QuickJS runner 2 (7.3 s), starter 3 (4.8 s). |
| `scripts/release/peer-floors.ts` | Passed: React 19.0.0 / react-dom 19.0.0 225 pass, Playwright 1.49.0 26 pass, `@modelcontextprotocol/server` 2.0.0 105 pass; zero failures. |
| `bun run demo:test` | 158 passed, zero failures (77.53 s). |
| Publish | All four packages published under `next` with a signed provenance statement from GitHub Actions; each npm notice reported a provenance log index. |

## Registry verification

npm reported each publish as processing; the tags, provenance and companions appeared first, and the core tarball became available about ten minutes after publish. The checks below were run after the core was available.

| Command or check | Result |
| --- | --- |
| `npm view <package> dist-tags --json --prefer-online` | All four `next` tags read `0.5.0-rc.1`; all four `latest` tags read `0.4.1`. |
| `bun scripts/release/archive-gate.ts --dir . --package @arnilo/liveframe@0.5.0-rc.1` | All 16 steps passed in 6.4 s. |
| `bun scripts/release/archive-gate.ts --dir packages/a2ui --package @arnilo/liveframe-a2ui@0.5.0-rc.1` | Two steps passed in 1.6 s. |
| `bun scripts/release/archive-gate.ts --dir packages/runner-quickjs --package @arnilo/liveframe-runner-quickjs@0.5.0-rc.1` | Two steps passed in 5.7 s. |
| `bun scripts/release/archive-gate.ts --dir packages/starter --package @arnilo/liveframe-starter@0.5.0-rc.1` | Three steps passed in 3.8 s. |
| Fresh consumer with four exact `0.5.0-rc.1` dependencies, `bun install`, `readApiSurface` and `compareApiSurface` | Installed manifests all reported `0.5.0-rc.1`; all four API comparisons against the matching `0.5.0*.json` baselines returned zero differences. |
| Installed `liveframe check` on `src/__tests__/fixtures/stored-0.4.1` with `--catalog fixtures/stored-0.4.1/catalog.json --capabilities fixtures/stored-0.4.1/capabilities.json` | `liveframe check: 11 files, 0 failed, 1 skipped`, exit 0. |
| `bun scripts/getting-started-test.ts --registry` | Passed in 3.0 s. |
| `bun scripts/demo-test.ts --registry` | 158 passed, zero failures in 119.88 s. |
| `npm ci --ignore-scripts`, then `npm audit signatures --json --include-attestations --cache <empty-directory>` | `invalid: []`, `missing: []`; all four exact versions verified with two attestation bundles each (npm publish attestation and SLSA provenance). |
| npm registry provenance payloads | Each `https://slsa.dev/provenance/v1` statement names `https://github.com/ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.5.0-rc.1` and commit `785564bc216f8312d0ed660897bb860f3a75916f`. |

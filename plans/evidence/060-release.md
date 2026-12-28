# 0.6.0 release verification

The owner confirmed readiness verbatim on 2026-12-28: "owner readiness has been confirmed. your job is to publish and verify. update the plan once done". The answer and every deferral past 0.6.0 are recorded in the [go decision log](../../decision-logs/2026-12-28-0401-go-on-0-6-0.md). See the [readiness review](060-release-readiness-review.md) for Task 1's answers, both fixes, the findings of plans 058 and 059, the open P1s, Tasks 6/8/9/10, the twelve-area first pass and the four laws.

## Release commit

- Tag `v0.6.0` at commit `ec36e1034ce70d54e58d4d484d0e875db683f991` (`Plan 060 T11: Prepare the 0.6.0 release`), pushed to `origin/main`.
- All four packages are at `0.6.0`; the three companions peer on `@arnilo/liveframe` `~0.6.0`. `CHANGELOG.md` is dated 2026-12-28. `bun.lock`, the companion READMEs, `README.md`, `SECURITY.md`, `docs/migration-0.6.md`, `docs/adopters-0.6.md` and `docs/compatibility.md` carry the release text, and the `042`/`049` acceptance maps moved their release needles to it.
- No declaration changed since `0.6.0-rc.1`, so the four `scripts/release/api/0.6.0*.json` baselines and `register-0.6.1*.json` registers are unchanged. A fresh installed consumer matches all four baselines with zero differences.
- Same source as measured: `git diff --stat f7f14ed ec36e10` and `git diff --stat 7204c69 ec36e10` over `src schemas conformance scripts bench 'packages/*/src' ':!**/__tests__/**' ':!scripts/release'` both print nothing.
- Local checks on the release tree: `bun run check:static` passed; `bun scripts/release/versions.ts --tag v0.6.0` reported `4 packages at 0.6.0`; corpus replay passed `5 tags, 0 exceptions`; `bun run release:gate` passed all four archive gates; 83 targeted tests (API stability, workspace, docs wording/links, acceptance script, migration guide, schemas) passed.

## CI before the tag

[CI run 52178472265](https://github.com/ashiqrniloy/liveframe/actions/runs/52178472265) on `ec36e10`, green before the tag was pushed:

- Attempt 1: 13/15 jobs passed. `check` failed in `bench/template.bench.ts` (`fanOut16` RSS growth 1,048,576 bytes against the 1 MiB budget), and `Tests (firefox, 1/4)` failed the known scroll case (`focus_scroll_and_local_state_survive_revisions`: `Scroll offset lost: expected 32, received 31, revision 3`), the same load-only failure Task 10 recorded and proved by two passing standalone runs.
- Attempt 2 (`--failed` rerun): Firefox green; `check` failed again in `bench/template.bench.ts`, this time the CPU row (`27.46 ns/step` against 25).
- Diagnosis: the shipped source is byte-identical to `f7f14ed`, whose full `bun run check` passed locally in Task 8 and on the quiet host (`060-bench.md`, 30/30 stages) and in CI run `52106538401`, and to the `0.6.0-rc.1` candidate whose publish run passed the same `check`. The template stage alone passed twice at load 21–23 (`22.86` and `19.91 ns/step` against 25, no RSS assertion). Recorded as load-only hosted-runner variance — the same stage failed the 0.5.0 release commit's CI (`51052269073`) and passed on the next run — with no code or budget change.
- Attempt 3 (`--failed` rerun): all 15/15 jobs passed, including macOS and Windows; `check` ran 06:55–07:27 UTC.

## Publish workflow

Tag `v0.6.0` was set on `ec36e10` and pushed with the owner's go. The protected `release` deployment was approved under that go, and [Publish run 52247976879](https://github.com/ashiqrniloy/liveframe/actions/runs/52247976879) passed (07:28–08:39 UTC):

| Step | Result |
| --- | --- |
| Packages are at one version, tag matches | `4 packages at 0.6.0`. |
| `bun run check` | 3,551 pass, 6 skip, 0 fail (3,557 tests, 265 files, 2,917.58 s). |
| Corpus replay, bundled audit, SBOM | Passed. |
| Archive gate (every package) | Passed: core 17 steps (6.9 s), A2UI 2 (2.4 s), QuickJS runner 2 (5.4 s), starter 3 (3.7 s). |
| `scripts/release/peer-floors.ts` | Passed: React 19.0.0 / react-dom 19.0.0 232 pass (973.57 s), Playwright 1.49.0 26 pass, `@modelcontextprotocol/server` 2.0.0 105 pass; zero failures. |
| `bun run demo:test` | 162 pass, 0 fail (74.70 s). |
| Publish | All four packages published under `latest` with signed GitHub Actions provenance (Sigstore transparency log indices 4612039290 core, 4612039507 A2UI, 4612039646 runner-quickjs, 4612039803 starter); `next` then moved to `0.6.0` with `npm@12.2.1 dist-tag add`. |

## Registry verification

The checks below were run in fresh directories on 2026-12-28, after the archives were available:

| Command or check | Result |
| --- | --- |
| `npm view <package> dist-tags --json --prefer-online` | All four packages read `latest` `0.6.0` and `next` `0.6.0`. |
| `bun scripts/release/archive-gate.ts --dir . --package @arnilo/liveframe@0.6.0` | All 17 steps passed in 7.4 s. |
| `bun scripts/release/archive-gate.ts --dir packages/a2ui --package @arnilo/liveframe-a2ui@0.6.0` | Two steps passed in 1.7 s. |
| `bun scripts/release/archive-gate.ts --dir packages/runner-quickjs --package @arnilo/liveframe-runner-quickjs@0.6.0` | Two steps passed in 6.0 s. |
| `bun scripts/release/archive-gate.ts --dir packages/starter --package @arnilo/liveframe-starter@0.6.0` | Three steps passed in 3.4 s. |
| Fresh consumer with four exact `0.6.0` dependencies, `bun install`, `readApiSurface` and `compareApiSurface` (empty register) | All four API comparisons against the matching `0.6.0*.json` baselines returned zero differences. |
| Core-only consumer (`@arnilo/liveframe@0.6.0` alone), `node -e "import('./node_modules/@arnilo/liveframe/dist/surface.bundle.js')"` | Imported with 46 exports and no other `@arnilo` package installed. |
| Installed `liveframe check` on `src/__tests__/fixtures/stored-0.5.0` with `--catalog src/__tests__/fixtures/stored-0.5.0/catalog.json --capabilities src/__tests__/fixtures/stored-0.5.0/capabilities.json` | `liveframe check: 17 files, 0 failed, 1 skipped`, exit 0. Installed `liveframe migrate ... --to 0.6.0` printed "nothing to migrate". |
| `bun scripts/getting-started-test.ts --registry` | Passed in 4.5 s. |
| `bun scripts/demo-test.ts --registry` | 162 pass, 0 fail in 113.16 s. |
| `npm ci --ignore-scripts`, then `npm audit signatures --json --include-attestations --cache <empty-directory>` | `invalid: []`, `missing: []`; all four exact versions verified with two attestation bundles each (npm publish attestation and SLSA provenance). |
| npm registry provenance payloads | Each `https://slsa.dev/provenance/v1` statement names `https://github.com/ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.6.0` and commit `ec36e1034ce70d54e58d4d484d0e875db683f991`. |

## Release close-out

- `roadmap.md` §3 records 0.6.0 as published, and its plan-056-era bullet no longer says no 0.6.0 is planned.
- `plans/README.md` records plan 060's status with 0.6.0 published; Task 12 (the impact analysis) remains open.
- `plans/backlog.md` keeps the closing status lines the readiness review added for the settled P1s; no existing line was rewritten.

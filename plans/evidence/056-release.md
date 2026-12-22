# 0.5.0 release verification

The owner answered the two Task 10 readiness questions verbatim on 2026-12-22: "Approve all proposed dispositions and go". The answer is recorded in the [go decision log](../../decision-logs/2026-12-22-1720-go-on-0-5-0.md). See the [readiness review](056-release-readiness-review.md) for the scope, dispositions, findings, adoption gate and four-law review.

## Release commit

- Tag `v0.5.0` at commit `caba03589fdf03b573697a93aa4207414ea9776f` (`Plan 056 T10: Prepare the 0.5.0 release`), pushed to `origin/main`.
- All four packages are at `0.5.0`; the three companions peer on `@arnilo/liveframe` `~0.5.0`. `CHANGELOG.md` is dated 2026-12-22. `bun.lock` and the companion READMEs carry the final peers.
- No declaration changed since `0.5.0-rc.1`, so the four `scripts/release/api/0.5.0*.json` baselines and `register-0.5.1*.json` registers are unchanged. A fresh installed consumer matches all four baselines with zero differences.
- Local checks: `bun run check:static` passed; `bun scripts/release/versions.ts --tag v0.5.0` reported `4 packages at 0.5.0`; corpus replay passed `4 tags, 0 exceptions`; `bun run release:gate` passed all four archive gates (core 16 steps, A2UI 2, QuickJS runner 2, starter 3); targeted workspace, API-stability, adoption-gate, docs-wording, docs-links, acceptance-script and stored-document tests passed (65 tests). The clean GitHub runner's `bun run check` was authoritative because the local workstation was under other projects' load.
- `plans/evidence/042-acceptance-map.json` and `plans/evidence/049-acceptance-map.json` moved their release-needle proofs to the final docs (`README.md`, `SECURITY.md`, `CHANGELOG.md`).

## Publish workflow

The protected `release` deployment was approved with the recorded owner go, and [Publish run 51052268968](https://github.com/ashiqrniloy/liveframe/actions/runs/51052268968) passed on `v0.5.0` at `caba035`. Its steps:

| Step | Result |
| --- | --- |
| Packages are at one version, tag matches | `4 packages at 0.5.0`. |
| `bun run check` | 3,440 passed, 6 skipped, 0 failed; 3,446 tests across 253 files (2,760.27 s). |
| Corpus replay, bundled audit, SBOM | Passed. |
| Archive gate (every package) | Passed: core 16 steps (6.5 s), A2UI 2 (2.2 s), QuickJS runner 2 (5.2 s), starter 3 (3.1 s). |
| `scripts/release/peer-floors.ts` | Passed: React 19.0.0 / react-dom 19.0.0 225 pass (961 s), Playwright 1.49.0 26 pass (105 s), `@modelcontextprotocol/server` 2.0.0 105 pass (50 s); zero failures. |
| `bun run demo:test` | 158 passed, zero failures (65.52 s). |
| Publish | All four packages published under `latest` with signed provenance; `next` then moved to `0.5.0` with `npm@12.2.1 dist-tag add`. |

## Registry verification

| Command or check | Result |
| --- | --- |
| `npm view <package> dist-tags --json --prefer-online` | All four packages read `latest` `0.5.0` and `next` `0.5.0`. |
| `bun scripts/release/archive-gate.ts --dir . --package @arnilo/liveframe@0.5.0` | All 16 steps passed in 9.1 s. |
| `bun scripts/release/archive-gate.ts --dir packages/a2ui --package @arnilo/liveframe-a2ui@0.5.0` | Two steps passed in 0.2 s. |
| `bun scripts/release/archive-gate.ts --dir packages/runner-quickjs --package @arnilo/liveframe-runner-quickjs@0.5.0` | Two steps passed in 5.8 s. |
| `bun scripts/release/archive-gate.ts --dir packages/starter --package @arnilo/liveframe-starter@0.5.0` | Three steps passed in 3.1 s. |
| Fresh consumer with four exact `0.5.0` dependencies, `bun install`, `readApiSurface` and `compareApiSurface` | Installed manifests all reported `0.5.0`; all four API comparisons against the matching `0.5.0*.json` baselines returned zero differences. |
| Installed `liveframe check` on `src/__tests__/fixtures/stored-0.4.1` with `--catalog fixtures/stored-0.4.1/catalog.json --capabilities fixtures/stored-0.4.1/capabilities.json` | `liveframe check: 11 files, 0 failed, 1 skipped`, exit 0. |
| `bun scripts/getting-started-test.ts --registry` | Passed in 7.0 s. |
| `bun scripts/demo-test.ts --registry` | 158 passed, zero failures in 100.31 s (19 files). |
| `npm ci --ignore-scripts`, then `npm audit signatures --json --include-attestations --cache <empty-directory>` | `invalid: []`, `missing: []`; all four exact versions verified with two attestation bundles each (npm publish attestation and SLSA provenance). |
| npm registry provenance payloads | Each `https://slsa.dev/provenance/v1` statement names `https://github.com/ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.5.0` and commit `caba03589fdf03b573697a93aa4207414ea9776f`. |

## Release close-out

- `plans/evidence/056-adoption-gate.md` 0.5.0 rows name `0.5.0` (no candidate marker); counts remain 64 delivered, 1 declined, 0 open, so the adoption gate is met.
- `plans/requests/synapta-0.4.0-requests.md` has the Delivery status line linking the gate table and [the 0.5.0 adopter notes](../../docs/adopters-0.5.md).
- `roadmap.md` §3 records Phase 7's 0.5.0 as published and the request adoption gate as met.
- `docs/compatibility.md` records the release and links this record; `docs/adopters-0.5.md` and `docs/migration-0.5.md` no longer call 0.5.0 unreleased.

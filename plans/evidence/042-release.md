# Release 0.4.1

Tag `v0.4.1` points to `10793992e9d59b1ee5985279e79d03719131df9c`. The [readiness review](042-release-readiness-review.md) records the owner's go and the approved deferrals ([decision](../../decision-logs/2026-11-24-2000-go-on-0-4-1.md)).

## Tagged commit verification

| Gate | Result |
| --- | --- |
| `bun scripts/release/versions.ts --tag v0.4.1` | `4 packages at 0.4.1`. The companions peer on `~0.4.1`. |
| `bun run release:gate` | All four local archives passed: 15 core steps and two per companion. |
| `bun scripts/release/peer-floors.ts` | React and React DOM 19.0.0 passed 163 tests, Playwright 1.49.0 passed 23 and MCP server 2.0.0 passed 91. |
| `bun run demo:test` | 78 passed and zero failed. |
| `bun run check` | Build, generation, typecheck, lint and format passed. Tests: 2,183 passed, 6 skipped and 14 failed at a host load of 68 (1,559 s). All 14 were browser or session timeouts in five proof files (`agent-home-browser`, `core-queue-browser`, `switch`, `preview-browser`, `host`), mostly "Target page, context or browser has been closed". Rerun alone at load 26, the five files passed 28 of 28. This is the load failure of plan 041 F7. The publish job's own `bun run check` passed on the tagged commit. |

GitHub [publish run 45395673978](https://github.com/ashiqrniloy/liveframe/actions/runs/45395673978) succeeded on the tag after the owner approved the protected `release` deployment. It ran the check, archive gate, peer floors and demo, then published all four packages through npm trusted publishing and moved each `next` tag. [CI run 45395673647](https://github.com/ashiqrniloy/liveframe/actions/runs/45395673647) ran on the same commit on main.

## Registry verification

The versions were not readable for about a minute after the publish finished (HTTP 404). The checks below ran once they were.

| Package | `latest` and `next` | Peer on the core | Registry tarball SHA-1 |
| --- | --- | --- | --- |
| `@arnilo/liveframe` | `0.4.1` | — | `742b56e4e472be06d1cacb3f109bb836313340b8` |
| `@arnilo/liveframe-a2ui` | `0.4.1` | `~0.4.1` | `2575a3d78f93027a6a064e151dc07eac8e4f512e` |
| `@arnilo/liveframe-runner-quickjs` | `0.4.1` | `~0.4.1` | `b24cfbba7ef00c602389bb95d9653a25b5db6c07` |
| `@arnilo/liveframe-starter` | `0.4.1` | `~0.4.1` | `816cd0e2bbd6d89410cb372f0825b3d0b0b1decd` |

The SHA-1 values match the `npm notice shasum` lines of the publish run.

| Command or check | Result |
| --- | --- |
| `bun scripts/release/archive-gate.ts --dir . --package @arnilo/liveframe@0.4.1` | 15 steps passed in 5.9 s. |
| `… --dir packages/a2ui --package @arnilo/liveframe-a2ui@0.4.1` | Two steps passed in 1.2 s. |
| `… --dir packages/runner-quickjs --package @arnilo/liveframe-runner-quickjs@0.4.1` | Two steps passed in 3.8 s, including the installed runner conformance smoke against core `0.4.1`. |
| `… --dir packages/starter --package @arnilo/liveframe-starter@0.4.1` | Two steps passed in 2.6 s. |
| `bun add` of the four exact versions in a fresh consumer, then `readApiSurface` and `compareApiSurface`: core against `0.4.0.json` with `register-0.4.1.json`, starter against `0.4.0-starter.json` with `register-0.4.1-starter.json`, QuickJS and A2UI against their `0.4.0` baselines with no register | All four installed at `0.4.1` with zero differences. |
| The installed core's `docs/` | Holds `security-checklist.md` and `security.md`. |
| `bun scripts/getting-started-test.ts --registry` | Passed in 2.7 s. |
| `bun scripts/demo-test.ts --registry` | Installed `@arnilo/liveframe@0.4.1`; 78 passed and zero failed in 42 s. |
| `npm install --package-lock-only --ignore-scripts` of the four exact versions (npm 12.2.3), without `--legacy-peer-deps` | Resolved, with zero vulnerabilities. |
| `npm install --ignore-scripts`, then `npm audit signatures --json --include-attestations --cache <empty-directory>` | `invalid: []`, `missing: []`. Each of the four packages has two attestation bundles and an `https://slsa.dev/provenance/v1` provenance. |
| npm registry provenance payloads (`/-/npm/v1/attestations/<package>@0.4.1`) | Each SLSA statement names `https://github.com/ashiqrniloy/liveframe`, `.github/workflows/publish.yml` and `refs/tags/v0.4.1`. |
| `npm install --package-lock-only` of core `0.4.0` with runner `0.4.1` | Refused with `ERESOLVE`, as the peer-floor decision requires. |

`0.4.1-rc.1` stays on npm with its range `~0.4.0-0`; no dist-tag points to it. Plan 043 generates the `0.4.1*.json` API baselines from the `v0.4.1` tag.

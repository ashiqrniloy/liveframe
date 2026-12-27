# 0.6.0-rc.1 release verification

## Local candidate

All four packages are at `0.6.0-rc.1`. The three companions peer on `~0.6.0-0`, the release patch's prerelease range under the [companion peer-floor decision](../../decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md). The four `0.6.0*.json` baselines are generated from the bump checkout. The four `register-0.6.1*.json` registers are `[]`.

```sh
bun install --lockfile-only
bun run build
for pair in .: packages/runner-quickjs:-runner-quickjs packages/starter:-starter packages/a2ui:-a2ui; do
  bun scripts/release/api-surface.ts "${pair%:*}" \
    --out "scripts/release/api/0.6.0${pair#*:}.json" --from "v0.6.0-rc.1 checkout"
done
```

| Baseline | Exported declarations |
| --- | --- |
| `0.6.0.json` | 424 |
| `0.6.0-starter.json` | 168 |
| `0.6.0-a2ui.json` | 6 |
| `0.6.0-runner-quickjs.json` | 3 |

| Command | Result |
| --- | --- |
| `bun run release:versions --tag v0.6.0-rc.1` | `4 packages at 0.6.0-rc.1` |
| `bun test --conditions liveframe:source src/__tests__/api-stability.test.ts src/__tests__/workspace.test.ts src/__tests__/docs-links.test.ts src/__tests__/docs-wording.test.ts src/__tests__/acceptance-script.test.ts src/__tests__/schemas.test.ts` | 75 passed, zero failures. All four checkouts match their 0.6.0 baselines through the empty 0.6.1 registers; all four 0.5.0 baselines match the 0.6.0 baselines through the additive 0.6.0 registers. |
| `bun run check:static` | Passed: build, generated-file checks, typecheck, lint and format check (13 lint infos, no fixes). |
| `bun run release:gate` | Passed: core 17 steps (12.2 s), A2UI 2 (4.6 s), QuickJS runner 2 (10.0 s), starter 3 (8.9 s). |
| `git diff --stat f7f14ed <candidate> -- src schemas conformance scripts bench 'packages/*/src' ':!**/__tests__/**' ':!scripts/release'` | Empty: shipped source matches `f7f14ed` (measured in Task 8) and `7204c69` (evaluated in Task 9). |

## Registry preflight

On 2026-12-27, `npm view <package> dist-tags --json --prefer-online` returned `latest: "0.5.0"` and `next: "0.5.0"` for all four packages, and `npm view <package>@0.6.0-rc.1 version --prefer-online` returned `E404 No match found for version 0.6.0-rc.1` for each.

No package is new; trusted publishing for all four packages was proved by 0.5.0 on 2026-12-22. npm trusted publishing docs were re-checked on 2026-12-27 via Context7 (`/websites/npmjs`): OIDC dist-tag requires npm ≥ 11.21.0 or ≥ 12.2.0 (`publish.yml` pins `npm@12.2.1`) and **Allow npm dist-tag** enabled separately from direct publish.

## CI before the tag

With the owner's push go ("go"), `main` was pushed to `2d78de8` on 2026-12-27 and [CI run 52121606732](https://github.com/ashiqrniloy/liveframe/actions/runs/52121606732) ran there.

- Attempt 1: 14/15 jobs passed; `Tests (firefox, 1/4)` failed once in `starter_passes_dom_renderer_browser_suite_inside_lf_surface_in_shadow_mode (firefox) > focus_scroll_and_local_state_survive_revisions`: `Scroll offset lost: expected 32, received 31, revision 3`. It passed twice alone on the checkout (`LIVEFRAME_BROWSER=firefox bun test --conditions liveframe:source packages/starter/src/__tests__/dom-conformance.test.ts -t focus_scroll_and_local_state_survive_revisions`) at load 83–91 (33.73 s) and 78–87 (24.30 s): recorded as load-only, no code changed.
- Attempt 2 (`gh run rerun 52121606732 --failed`): all 15/15 jobs passed, `Tests (firefox, 1/4)` in 893 s.

Before the tag, `git diff --stat f7f14ed 2d78de8` and `git diff --stat 7204c69 2d78de8` over `src schemas conformance scripts bench 'packages/*/src' ':!**/__tests__/**' ':!scripts/release'` both printed nothing: the candidate's shipped source is the same as the source measured in Task 8 and evaluated in Task 9.

## Publish workflow

Tag `v0.6.0-rc.1` was set on `2d78de8` after the owner's tag go ("go") and pushed on 2026-12-27. The protected `release` deployment was approved by the owner ("approved"), and [Publish run 52129596410](https://github.com/ashiqrniloy/liveframe/actions/runs/52129596410) passed.

| Step | Result |
| --- | --- |
| `bun run check` | 3,551 passed, 6 skipped, 0 failed (3,557 tests, 265 files; 3,128.56 s). |
| Corpus replay, bundled audit, SBOM, archive gate | Passed; core gate 17 steps (8.2 s), A2UI 2 (2.9 s), QuickJS runner 2 (7.0 s), starter 3 (4.2 s). |
| `scripts/release/peer-floors.ts` | Passed: React 19.0.0 / react-dom 19.0.0 232 pass, Playwright 1.49.0 26 pass, `@modelcontextprotocol/server` 2.0.0 105 pass; zero failures. |
| `bun run demo:test` | 162 passed, zero failures (83.36 s). |
| Publish | All four packages published under `next` with a signed provenance statement from GitHub Actions; provenance log indices 4599534768, 4599535794, 4599537012 and 4599537997. |

## Registry verification

The checks below were run in fresh directories on 2026-12-27 UTC, after the archives were available.

| Command or check | Result |
| --- | --- |
| `npm view <package> dist-tags --json --prefer-online` | All four `next` tags read `0.6.0-rc.1`; all four `latest` tags read `0.5.0`. `npm view <package>@0.6.0-rc.1 version` returned `0.6.0-rc.1` for each. |
| `bun scripts/release/archive-gate.ts --dir . --package @arnilo/liveframe@0.6.0-rc.1` | All 17 steps passed in 8.0 s. |
| `bun scripts/release/archive-gate.ts --dir packages/a2ui --package @arnilo/liveframe-a2ui@0.6.0-rc.1` | Two steps passed in 1.4 s. |
| `bun scripts/release/archive-gate.ts --dir packages/runner-quickjs --package @arnilo/liveframe-runner-quickjs@0.6.0-rc.1` | Two steps passed in 6.0 s. |
| `bun scripts/release/archive-gate.ts --dir packages/starter --package @arnilo/liveframe-starter@0.6.0-rc.1` | Three steps passed in 3.5 s. |
| Fresh consumer with four exact `0.6.0-rc.1` dependencies, `bun install`, `readApiSurface` and `compareApiSurface` | Installed manifests all reported `0.6.0-rc.1`; all four API comparisons against the matching `0.6.0*.json` baselines returned zero differences. |
| Core-only consumer (`@arnilo/liveframe@0.6.0-rc.1` alone), `node -e "import('./node_modules/@arnilo/liveframe/dist/surface.bundle.js')"` | Imported with 46 exports and no other `@arnilo` package installed. |
| Installed `liveframe check` on `src/__tests__/fixtures/stored-0.5.0` with `--catalog src/__tests__/fixtures/stored-0.5.0/catalog.json --capabilities src/__tests__/fixtures/stored-0.5.0/capabilities.json` | `liveframe check: 17 files, 0 failed, 1 skipped`, exit 0. Installed `liveframe migrate ... --to 0.6.0` printed "nothing to migrate". |
| `bun scripts/getting-started-test.ts --registry` | Passed in 4.1 s. |
| `bun scripts/demo-test.ts --registry` | 162 passed, zero failures in 89.00 s. |
| `npm ci --ignore-scripts`, then `npm audit signatures --json --include-attestations --cache <empty-directory>` | `invalid: []`, `missing: []`; all four exact versions verified with two attestation bundles each (npm publish attestation and SLSA provenance). |
| npm registry provenance payloads | Each `https://slsa.dev/provenance/v1` statement names `https://github.com/ashiqrniloy/liveframe`, `.github/workflows/publish.yml`, `refs/tags/v0.6.0-rc.1` and commit `2d78de8525be02cfbe16a4b46d8fd2524aa8044e`. |

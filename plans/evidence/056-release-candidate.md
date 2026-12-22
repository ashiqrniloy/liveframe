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

A local `bun run check` was attempted while the workstation's load average was 16–110 from other projects' Rust builds; its browser suite hit the 120 s test limit and then reported a closed browser (`proof_host_passes_the_renderer_browser_cases` timed out), with 85 tests passed and 3 failures before it was stopped. The tag's protected Publish workflow runs `bun run check` on a clean GitHub-hosted runner before publishing; its run and result are recorded below.

## Registry preflight

On 2026-12-22, `npm view <package> dist-tags --json --prefer-online` returned `latest` `0.4.1` and `next` `0.4.1` for all four packages, and `npm view <package>@0.5.0-rc.1 version` returned `E404 No match found for version 0.5.0-rc.1` for each.

There is no new package to claim: the [gates decision](../../decision-logs/2026-12-20-2324-release-0-5-0-gates.md) lists the four packages of `packageDirs()`, and LF-40 shipped as subpaths, so no `0.0.0-stage` claim and no new trusted publisher are needed. npm trusted publishing was re-checked with Context7 on 2026-12-22 against `/npm/cli/v12.2.1` and `/websites/npmjs`: `npm publish` and `npm dist-tag` are independent permissions, a new publisher configuration must complete its first publish within two days, and dist-tag operations over OIDC need npm ≥ 11.21.0 or ≥ 12.2.0; `publish.yml` still pins `npm@12.2.1` for `npm dist-tag add`. The four packages' trusted publishers were confirmed by the owner on 2026-12-05 (recorded in plan 049 Task 12 and the plan 056 Task 1 handoff), with both **Allow npm publish** and **Allow npm dist-tag**. `npm trust list` requires an interactive npm login and returned `401 Unauthorized`, so the settings cannot be read non-interactively; the owner's confirmation stands and the candidate's Publish workflow verifies `npm publish` through OIDC with provenance.

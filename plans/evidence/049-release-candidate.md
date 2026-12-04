# 0.5.0-rc.1 release verification

## Local candidate

All four packages are at `0.5.0-rc.1`. The three companions peer on `~0.5.0-0`, the release patch's prerelease range under the [companion peer-floor decision](../../decision-logs/2026-11-24-1550-companion-peer-floor-is-the-release-patch.md). The four 0.5.0 baselines are generated from the bump checkout. The four `register-0.5.1*.json` registers are `[]`.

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
| `0.5.0.json` | 317 |
| `0.5.0-starter.json` | 148 |
| `0.5.0-a2ui.json` | 6 |
| `0.5.0-runner-quickjs.json` | 3 |

| Command | Result |
| --- | --- |
| `bun run release:versions --tag v0.5.0-rc.1` | `4 packages at 0.5.0-rc.1` |
| `bun test --conditions liveframe:source src/__tests__/api-stability.test.ts src/__tests__/workspace.test.ts` | 35 passed, zero failures. All four checkouts match their 0.5.0 baselines through the 0.5.1 registers. The 0.4.1 baselines match the 0.5.0 baselines through the 0.5.0 registers. |
| `bun run check` | Passed on the third run: 2,719 passed, six skipped, zero failures (load 26 falling to 10). The first run (load 35–43) stopped at its 30-minute limit after eight timeouts, seven in `cli-mcp.test.ts` and `stream_patch_matches_diff_trees_in_effect`. The second (load 19–33) had 13 failures, all timeouts, render limits or "browser has been closed". Every file with a failure passed when rerun alone: 120 + 145 + 32 + 39 tests, and the stream test twice in 2.6 s and 3.0 s against bun's 5 s default. |
| `bun run release:gate` (load 40) | A2UI, QuickJS and starter each passed two steps. The core stopped at `liveframe mcp over stdio`: `render_scenarios` hit its 100 ms render limit. Rerun alone, the core passed all 15 steps in 8.7 s. |
| `bun run guide:test` | Passed in 19.3 s against local archives. |
| `bun run demo:test` | 118 passed, zero failures in 121 s against the local core archive. |

The machine ran other projects' builds throughout (load 35–44). Three `liveframe mcp` processes left over from earlier test runs in this repo were also still running (parent PID 1), one of them using a full core for 22 hours. A test that starts `src/__tests__/fixtures/mcp.config.ts` can leave its server running when its run is cut short. That gap is recorded for Task 14.

## CI on the bump commit, and Task 11h

`2428b0a` was pushed to `main` on 2026-12-05. [CI run 47408255345](https://github.com/ashiqrniloy/liveframe/actions/runs/47408255345) passed on macOS and Windows but failed the `check` job at `bun scripts/release/peer-floors.ts`. `mcp_guide_config_starts_and_lists_the_tools` reported "The QuickJS child process exited before it was ready (code 1)". The floor copy holds the sources but no `dist/`. Since Task 11f, the guide config starts `quickjsRunner()`, whose child loads `@arnilo/liveframe/runner-kit.bundle.js` from the built core. Run by hand in the copy, the child failed with "Cannot find module '@arnilo/liveframe/runner-kit.bundle.js'".

Task 11h builds the copy after install. Locally, `bun scripts/release/peer-floors.ts` then passed all three floors: React 19.0.0 (194 passed in 608 s), Playwright 1.49.0 (24 passed in 184 s) and `@modelcontextprotocol/server` 2.0.0 (97 passed in 96 s). No test imports the script. Typecheck, lint and format passed, and CI runs the full check on the new commit.

## Registry preflight

On 2026-12-05, `npm view <package> dist-tags --json --prefer-online` returned `latest` `0.4.1` and `next` `0.4.1` for all four packages, and `npm view <package>@0.5.0-rc.1 version` returned nothing for each. `publish.yml` still pins `npm@12.2.1` for `npm dist-tag add`, so plan 042's check of trusted publishing (`/npm/cli/v12.2.1`) still applies.

## CI on `7b9c74a`, and the halt

[CI run 47422496813](https://github.com/ashiqrniloy/liveframe/actions/runs/47422496813) ran on `7b9c74a`. The macOS and Windows jobs passed. In the `check` job, every gating step passed: `bun run check` (18.7 min), WebKit (20.4 min), Firefox (22.7 min), the archive gate, peer floors (8.9 min, all three floors), `demo:test` and the guide. Then the job hit its 75-minute `timeout-minutes` during the bench step, and GitHub cancelled it. The last green run, on `5a34577`, took 72.5 minutes. The rerun was cancelled on 2026-12-05 when the owner halted the release ([decision](../../decision-logs/2026-12-05-0445-hold-0-5-0-and-release-it-with-the-0-6-0-work.md)).

No tag was pushed and nothing was published. npm's `latest` and `next` stay `0.4.1` for all four packages. The bump was reverted: the packages are at `0.4.1`, and the gate compares against the `0.4.1*.json` baselines through `register-0.5.0*.json`. The candidate and the publish moved to plan 056, which releases 0.5.0 together with plans 050–055 and 057.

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

# Plan 055 Task 5: agent edit-and-propose acceptance run (LF-57)

A fresh coding agent (a separate subagent with no inherited conversation and no reads under `src/`, `proof/`, `scripts/`, or `docs/`) was given only `/tmp/lf-055-t5-edit-run/installed-ref.json` and the operator runner [`scripts/agent-acceptance/edit-run.ts`](../../scripts/agent-acceptance/edit-run.ts) against `liveframe mcp`. It was asked to change the Claim button's `label` prop from `"Claim"` to `"Claimed"` on the installed `acceptance.status-card@1.0.0` template widget through `open_package`, `patch_template`, `diff_packages`, `propose_install`, and `propose_placement`, without ever calling `pack_draft` or sending the whole template.

Result: **pass (`verify` reported `ok: true`, `usedPackDraft: false`, `sentWholeTemplate: false`).**

## What was run

- Fixture: [`scripts/agent-acceptance/fixtures/edit-template/`](../../scripts/agent-acceptance/fixtures/edit-template/) (`manifest.json`, `template.json`, `scenarios.json`), packed against `starter.ui@1` and `examples/demo-host/capabilities.json`.
- Operator script: [`scripts/agent-acceptance/edit-run.ts`](../../scripts/agent-acceptance/edit-run.ts).
  - `prepare --out <dir>` packs the fixture template as the installed package and writes `<dir>/installed-ref.json` plus `<dir>/mcp.config.ts`, which configures `loadPackage`, `proposeInstall` and `proposePlacement` (logging proposals to `<dir>/proposals.jsonl`, writing no store and installing/placing nothing).
  - `session --dir <dir> --calls <calls.json>` drives `liveframe mcp` in one stdio session and writes `<dir>/transcript.jsonl`.
  - `verify --dir <dir>` checks that the transcript has zero errors, zero `pack_draft` calls, zero arguments containing `"liveframe-template/1"`, uses `open_package`, `patch_template`, `diff_packages` and `propose_install`, produces a new hash, and matches the host's `proposals.jsonl`.

## Transcript summary (2026-12-14)

| # | Tool | Key arguments | Outcome |
| --- | --- | --- | --- |
| 1 | `open_package` | `{ id: "acceptance.status-card", version: "1.0.0", hash: "sha256-d84a1db5…b71c13" }` | ok (`kind: "template"`, 3 children under `/root/children`) |
| 2 | `patch_template` | `{ operations: [{ op: "set", pointer: "/root/children/2/props/label", value: "Claimed" }] }` | ok, new hash `sha256-4c11111a…a8b8ab` |
| 3 | `diff_packages` | `{ a: <installedRef>, b: "draft" }` | ok; `manifest.privilege` & `manifest.contract` unchanged, `manifest.content.code: true`; scenario `ready` patch has 1 `set` op on `root/claim` (`props.label = "Claimed"`) |
| 4 | `propose_install` | `{}` | ok, `{ proposalId: "prop-install-1", package: { id: "acceptance.status-card", version: "1.0.0", hash: "sha256-4c11111a…a8b8ab" } }` |
| 5 | `propose_placement` | `{ package: <proposedPackage>, slot: "main", params: { title: "Incident queue" } }` | ok, `{ proposalId: "prop-placement-2" }` |

## Verification output

- Installed hash: `sha256-d84a1db5249f0101fd37cc005876cd7c2b13e4e18d882f4a760e2ef269b71c13`
- Patched hash: `sha256-4c11111a703ec223ab4570d9cf656c9e849691ee7435e7d2f065b3eb1aa8b8ab`
- `usedPackDraft`: `false`
- `sentWholeTemplate`: `false`
- Host proposal log (`proposals.jsonl`):
  - `{"kind":"install","proposalId":"prop-install-1","id":"acceptance.status-card","version":"1.0.0","hash":"sha256-4c11111a703ec223ab4570d9cf656c9e849691ee7435e7d2f065b3eb1aa8b8ab"}`
  - `{"kind":"placement","proposalId":"prop-placement-2","package":{"id":"acceptance.status-card","version":"1.0.0","hash":"sha256-4c11111a703ec223ab4570d9cf656c9e849691ee7435e7d2f065b3eb1aa8b8ab"},"slot":"main","params":{"title":"Incident queue"}}`
- Installed package unchanged: `loadPackage` still holds `sha256-d84a1db5…b71c13`; no store write, install, placement, or approval occurred.

## Agent guesses and observations

1. **Without `tools/list` schemas**, the agent initially guessed RFC 6902 JSON Patch (`ops` / `replace` / `path`) for `patch_template`. The server's `LiveframeError` diagnostics (`/operations`, `/operations/0/op`) pointed directly to `operations`, `set | insert | remove`, and `pointer`, and the agent converged without reading any docs.
2. `open_package`, `diff_packages`, `propose_install`, and `propose_placement` succeeded on the first call.

## Reproduce

```sh
bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts prepare --out /tmp/lf-055-edit
# drive open_package -> patch_template -> diff_packages -> propose_install -> propose_placement via:
bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts session --dir /tmp/lf-055-edit --calls <calls.json>
bun --conditions liveframe:source scripts/agent-acceptance/edit-run.ts verify --dir /tmp/lf-055-edit
```

Automated regression proof in CI: `proof/tests/mcp-agent-loop.test.ts` (`scripted_agent_edits_one_prop_through_open_patch_and_diff`).

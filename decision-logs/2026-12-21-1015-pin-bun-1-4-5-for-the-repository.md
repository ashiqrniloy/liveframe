---
date: 2026-12-21 10:15
status: approved
decision_about: "The Bun version the repository and its workflows pin, and the public Bun floor"
proposed_by: "agent (plan 056 Task 2)"
explicitly_approved_by_user: true
---

# Decision: Pin Bun 1.4.5 for the repository, and keep the public floor at 1.4.2

## Decision

- The repository's own toolchain pin moves from Bun 1.4.2 to **1.4.5**:
  - `package.json` `packageManager`;
  - `mise.toml`;
  - every `bun-version` in `.github/workflows/ci.yml`, `bench.yml` and `publish.yml`.
- The public floor stays at **Bun ≥ 1.4.2**: `engines.bun`, the README, `docs/getting-started.md` and the roadmap's R2 do not change.

## Why

- **The failure.** The first CI run since 2026-12-05 (run 50696317222, on `14c3d36`) failed at `bun install --frozen-lockfile` in every job. The error was `Workspace dependency "@arnilo/liveframe" not found`.
- **The cause.** A bisect with Bun 1.4.2's install over `a8b42dd..14c3d36` found plan 052 Task 9 (`9d67673`). That commit gave the starter a `peerDependenciesMeta` block that makes its React peers optional. With that block removed, Bun 1.4.2 installs the workspace.
- **Which versions fail.** Bun 1.4.2 and 1.4.3 fail on the workspace; 1.4.4 and 1.4.5 install it.
- **Why 1.4.5.** Every local gate of plan 056 Task 2 ran on 1.4.5.
- **The floor.** Adopters are not affected. Bun 1.4.2 installs the packed `@arnilo/liveframe` and `@arnilo/liveframe-starter` archives outside a workspace, with no React. `@arnilo/liveframe-starter/dom` then loads, and its catalog validates (checked 2026-12-21). The bug is in workspace resolution only.

## Options considered

- **Raise the public floor to Bun ≥ 1.4.4 as well.** Rejected: the bug does not reach an installed package, so this would narrow an adopter claim with no cause.
- **Drop the starter's optional peers.** Rejected: that would undo plan 052's shipped behaviour, a starter that installs with no React.
- **Leave CI red.** Rejected: plan 056 Task 2 needs CI green on the pushed commit.

## Consequences

- Contributors install the workspace with Bun ≥ 1.4.4. `mise.toml` and `packageManager` say 1.4.5.
- The recorded bench dispatch (`bench.yml`) and the publish job run on Bun 1.4.5. The `ab` job builds `v0.4.1` on 1.4.5 too.
- No test reads the pin, so the change needs no test edit.
